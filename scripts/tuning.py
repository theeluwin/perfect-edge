"""Validate the shared competition, training and editor rules before bundling."""


def require(valid, key):
    if not valid:
        raise ValueError(f"balance.yml / {key}")


def number(value, low=0, high=100, integer=False):
    return (type(value) in (int, float) and low <= value <= high
            and (not integer or type(value) is int))


def validate_balance(data):
    # Reject misspelled overrides rather than silently falling back to defaults.
    known = {"scoring.repetitions", "jump.lock.triple", "jump.lock.quad"}

    def group(path, fields, low=0, high=100, *, integer=False):
        table = data
        for name in path.split("."):
            require(type(table) is dict and name in table, path)
            table = table[name]
        require(type(table) is dict, path)
        for key in fields.split():
            known.add(f"{path}.{key}")
            require(number(table.get(key), low, high, integer), f"{path}.{key}")
        return table

    group("initial", "practiceSpeed matchSpeed stamina")
    timing = group("input", "chordTicks turnChordTicks diagonalTicks directionTicks historyTicks buttonTicks "
                   "spinButtonTicks trailingTicks armBufferTicks linkTicks programLinkTicks unsteadyLinkTicks "
                   "stepLinkTicks choreographyHoldTicks", 0, 600, integer=True)
    require(timing["turnChordTicks"] >= timing["chordTicks"], "input.turnChordTicks")
    # Leave at least the 14-tick landing check before the next command.
    require(14 <= timing["unsteadyLinkTicks"] <= min(timing["linkTicks"], timing["programLinkTicks"]),
            "input.unsteadyLinkTicks")
    require(timing["trailingTicks"] <= timing["buttonTicks"] <= timing["historyTicks"], "input.buttonTicks")
    require(timing["buttonTicks"] <= timing["spinButtonTicks"] <= timing["historyTicks"], "input.spinButtonTicks")
    score = group("scoring", "secondHalfBonus combinationBonus mixedStepBonus pose")
    group("scoring", "soloRepeat", 0, 1)
    group("scoring", "maxJumpChain", 1, 8, integer=True)
    factors = score.get("repetitions")
    require(type(factors) is list and factors and factors[0] == 1
            and all(number(x, 0, 1) for x in factors), "scoring.repetitions")
    group("scoring.secondHalfSlots", "SP FS", 0, 80, integer=True)
    group("scoring.grade", "perfect good warn bad", -1, 1)
    group("scoring.spin", "turn variation changeFoot hop flying")
    group("scoring.spin", "turnCap variationCap", 0, 100, integer=True)
    group("pcs.factor", "SP FS", 0, 10)
    for component, fields in {
        "CO": "activity continuity links range novelty changes distribution",
        "PR": "finish sustained variation motif contrast changes novelty",
        "SS": "edges edgeDiversity turns turnDiversity feet directions sides flow skating",
    }.items():
        weights = group(f"pcs.{component}", fields, 0, 10)
        require(abs(sum(weights[k] for k in fields.split()) - 10) < 1e-8,
                f"pcs.{component} weights must sum to 10")
    group("pcs.penalties", "CO PR SS", 0, 10)
    group("pcs.penalties", "stumble", 0, 1)
    group("pcs.detection", "minSpeed")
    group("pcs.detection", "poseTicks", 0, 600, integer=True)
    group("pcs.detection", "minEventSeconds paceSeconds bridgeGapSeconds fullBridgeSeconds "
          "motifSeconds edgeSeconds turnSeconds", .001, 60)

    # Only start a connector pattern that can finish inside the user's interval.
    turns = group("connector.turns", "minTicks stroke afterThree afterBracket", 1, 3600, integer=True)
    quick = group("connector.quick", "minTicks count first second", 1, 3600, integer=True)
    arc = group("connector.arc", "minTicks stroke pose release return", 1, 3600, integer=True)
    glide = group("connector.glide", "minTicks doubleEvery coast return", 1, 3600, integer=True)
    require(turns["stroke"] >= 18, "connector.turns.stroke")
    require(turns["minTicks"] >= turns["stroke"] + turns["afterThree"] + turns["afterBracket"] + 44,
            "connector.turns.minTicks")
    require(18 <= min(quick["first"], quick["second"]) <= max(quick["first"], quick["second"])
            <= quick["minTicks"], "connector.quick.minTicks")
    require(arc["stroke"] >= 18 and arc["return"] >= 10, "connector.arc")
    require(arc["minTicks"] >= sum(arc[k] for k in ("stroke", "pose", "release", "return")),
            "connector.arc.minTicks")
    require(glide["return"] >= 10 and glide["minTicks"] >= 36 + glide["coast"] + glide["return"],
            "connector.glide.minTicks")
    group("stroke", "speedGain")
    group("stroke", "fullStamina", 1)
    group("stroke", "exhaustedFraction", 0, 1)
    group("glide", "delayTicks", 0, 3600, integer=True)
    pace = group("recovery", "slow fast")
    require(pace["slow"] < pace["fast"], "recovery.slow < fast")
    for part in ("glide", "recovery.choreography", "recovery.pose"):
        group(part, "fadeTicks", 0, 3600, integer=True)
        group(part, "lateFraction", 0, 1)
        for foot in ("one", "two"):
            group(f"{part}.{foot}", "drag recovery" if part == "glide" else "floor gain")
    group("recovery.choreography", "matchMultiplier", 1, 3)
    group("recovery.choreography", "durationTicks", 1, 14400, integer=True)
    group("recovery.pose", "delayTicks", 0, 3600, integer=True)
    pose = group("recovery.pose", "drag preparationCost minSpeed releaseSpeed")
    require(pose["releaseSpeed"] <= pose["minSpeed"], "recovery.pose.releaseSpeed")
    group("jump", "minimumSpeed", 1, 100, integer=True)
    reach = group("jump.pickReach", "compactSpeed fullSpeed")
    require(reach["compactSpeed"] < reach["fullSpeed"], "jump.pickReach.compactSpeed < fullSpeed")
    group("jump.pickReach", "kneeOut", 0, 1)
    jump = group("jump", "standing full", 1, 1000)
    require(jump["standing"] <= jump["full"], "jump.standing <= full")
    group("jump", "standingFraction rotationRate", 0.001, 1)
    group("jump", "combinationLiftLoss combinationTurnLoss")
    group("jump.axis", "graceTicks", 0, 60, integer=True)
    group("jump.axis", "delayLoss", 0, 1)
    group("jump.axis", "armLoss", 0, .49)
    group("jump.energy", "lift inefficiency radiusCm")
    group("jump.cost", "scale linear quadratic raisedArm difficulty fall")
    group("jump.skid", "perfect good warn bad")
    group("jump.fatigue", "perfect other")
    group("jump.fatigue", "fullStamina", 1)
    lock = group("jump.lock", "double", 2, 60, integer=True)
    for key in ("triple", "quad"):
        rows = lock.get(key)
        label = f"jump.lock.{key}"
        require(type(rows) is list and rows, label)
        previous, limit = 101, lock["double"]
        for row in rows:
            require(type(row) is list and len(row) == 2, label)
            stamina, ticks = row
            require(number(stamina) and stamina < previous and number(ticks, 2, limit, True), label)
            previous, limit = row
        require(previous == 0, label + " requires a zero-stamina row")
    spin = group("spin", "minimumSpeed minimumStamina")
    group("spin", "minimumFlyingSpeed", spin["minimumSpeed"], 100, integer=True)
    group("spin", "flightFraction", 0.01, 1)
    group("spin", "maximumTicks", 1, 14400, integer=True)
    group("spin.cost", "entry flying hop changeFoot open tight")
    group("spin.rotation", "base perSpeed open tight")
    group("spin.rotation", "exhaustedFraction", 0, 1)
    group("spin.rotation", "responseTicks", 0.1)
    group("spin.exit", "base perRate perStamina")
    group("spin.exit", "initialFraction", 0, 1)
    group("spin.exit", "fullTurns", 0.1)
    for kind in ("turn", "oneFoot", "twoFeet", "transfer", "curve", "sequence"):
        group(f"steps.{kind}", "cost drag" if kind in ("turn", "sequence") else "cost drag score")
    group("steps.twizzle", "entryCost costPerTick dragPerTick scorePerTurn")
    group("steps.twizzle", "ticksPerTurn", 2, 120, integer=True)
    group("steps.twizzle", "scoredTurns", 0, 8, integer=True)
    def check_keys(table, prefix=""):
        for key, value in table.items():
            path = prefix + key
            require(key.isidentifier(), path)
            if isinstance(value, dict):
                require(any(k.startswith(path + ".") for k in known), path)
                check_keys(value, path + ".")
            else:
                require(path in known, path)

    # Expand once for the engine, practice hints and medal lessons. The
    # guide uses bauerLay for either lead foot.
    limits = group("glide.aboveSpeed", "eagle bauer hydro", pose["minSpeed"], 95, integer=True)
    check_keys(data)
    data["glide"]["aboveSpeed"] = {
        name: limits[family]
        for family, names in {
            "bauer": ("bauerL", "bauerR", "bauerLay", "bauerLayL", "bauerLayR"),
            "eagle": ("eagleIn", "eagleOut"),
            "hydro": ("hydro",),
        }.items() for name in names
    }
    return data


def validate_jump(code, spec, balance):
    def check(ok, field):
        if not ok:
            raise ValueError(f"jumps.yml / {code}.{field}")

    base = spec["base"]
    check(type(base) is list and len(base) == (1 if code == "Eu" else 4)
          and all(number(score) for score in base), "base")
    check(number(spec.get("efficiency"), 0.001, 1), "efficiency")
    check(number(spec.get("cost")), "cost")
    # Every jump needs a reachable single at full stamina. The editor can
    # then always select a legal fallback when a larger jump cannot land.
    check(spec["cost"] * balance["jump"]["cost"]["scale"] <= 100, "cost exceeds full stamina")
    check(number(spec.get("liftBoost", 0), 0, 100), "liftBoost")
    if "launch" in spec:
        lift = spec["launch"]
        check(type(lift) is dict and number(lift.get("standing"), 1, 1000)
              and number(lift.get("full"), lift["standing"], 1000), "launch")
