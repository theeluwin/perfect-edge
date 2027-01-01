"""Compile playable inputs and their shared program editor vocabulary."""
from content_io import ARROWS, DIRECTIONS, check, check_motion_end, expand, read
from tuning import validate_jump


def inputs(motion):
    check(isinstance(motion, str) and motion and all(c in DIRECTIONS for c in motion),
          f"Unknown direction in {motion!r}")
    check_motion_end(motion, "motion")
    return "".join(str(DIRECTIONS[c]) for c in motion)


def valid_length(key, spec, value):
    """Timed entries use tenths of a second. A push is a whole stroke."""
    if type(value) not in (int, float):
        return False
    if not spec.get("max") or key == "steps" and value == 0:
        return value == 0
    return (spec.get("min", 1) <= value <= spec["max"]
            and value == round(value, 0 if key == "push" else 1))


def elements(jumps):
    groups = read("elements")
    ids = set(jumps)
    codes = {}
    # The guide searches case-insensitively across jumps and other elements.
    used_codes = {code.lower() for code in jumps}
    changes = set()
    for category, group in groups.items():
        for key, spec in group.items():
            label = f"elements.yml / {category}.{key}"
            check(key not in ids and spec.get("name"), label)
            ids.add(key)
            if "code" in spec:
                code = spec.pop("code")
                check(isinstance(code, str) and code.isascii() and code.isalpha()
                      and code.lower() not in used_codes, f"{label}: invalid or duplicate code")
                used_codes.add(code.lower())
                codes[key] = code
            cap = spec.get("max", 0)
            # Zero is the automatic StSq recipe. Its manual length starts at min.
            check(0 <= spec.get("min", 0) <= cap and valid_length(key, spec, spec.get("default", 0))
                  and all(valid_length(key, spec, spec[field]) for field in ("min", "max") if field in spec),
                  f"{label}: invalid duration range")
            for field in ("entry", "rightEntry", "pose", "hold"):
                if field in spec:
                    check(spec[field] in DIRECTIONS, f"{label}: {field}")
                    spec[field] = DIRECTIONS[spec[field]]
            if category == "Choreo" and key not in ("gap", "backflip", "choreo"):
                check(spec["feet"] in (1, 2) and cap and "entry" in spec, label)
                if spec["feet"] == 2:
                    check("rightEntry" in spec, f"{label}: mirrored entry")
            if "change" in spec:
                change = spec["change"]
                change["seq"] = inputs(change.pop("motion"))
                signature = (category, change["from"], change["seq"])
                check(signature not in changes, f"{label}: duplicate variation")
                changes.add(signature)
            if category != "Spins":
                continue
            check("entry" in spec and spec.get("actions"), label)
            for step in spec["actions"]:
                check(step.get("action") in {"hold", "release", "changeFoot", "pose", "variation"}, label)
                check(("tick" in step) != ("part" in step), f"{label}: choose tick or part")
                check(0 <= step.get("part", 0) <= 1 and step.get("tick", 0) >= 0, label)
                if step["action"] in ("hold", "pose"):
                    step["direction"] = DIRECTIONS[step["direction"]]
                if step["action"] == "variation":
                    check("change" in group.get(step.get("target", key), {}), f"{label}: missing variation target")
    return groups, ids, codes


def jump_table(balance):
    flip = read("backflip")
    check(all(isinstance(flip[k], int) for k in ("minimumSpeed", "minimumStamina")), "backflip.yml: whole units")
    check(0 < flip["speedLoss"] <= flip["minimumSpeed"] <= 100, "backflip.yml: speed")
    check(0 < flip["cost"] <= flip["minimumStamina"] <= 100, "backflip.yml: stamina")
    check(all(isinstance(flip[k], int) and flip[k] > 0 for k in ("prep", "flight", "recovery")), "backflip.yml: timing")
    check(flip["score"] >= 0, "backflip.yml: score")
    flip["seq"] = inputs(flip["motion"])
    jumps = read("jumps")
    jump_inputs = set()
    for code, item in jumps.items():
        validate_jump(code, item, balance)
        item["seq"] = inputs(item.pop("motion"))
        check(item["foot"] in ("L", "R") and item["exitFoot"] in ("L", "R"), code)
        check(item["edge"] in ("Inside", "Outside") and item["rig"] and item["base"], code)
        combo = (item["seq"], item["foot"], item["back"], item["edge"])
        check(item["seq"] != flip["seq"], f"backflip input conflicts with {code}")
        check(combo not in jump_inputs, f"jumps.yml: duplicate entry for {code}")
        jump_inputs.add(combo)
    return flip, jumps


def choreography_table(groups):
    choreography = read("choreography")
    spin = choreography["spinEditor"]
    poses = spin["poses"]
    check(set(poses.values()) == set(ARROWS) - {"·"} and len(poses) == 8, "spinEditor: poses")
    for key, direction in poses.items():
        poses[key] = DIRECTIONS[direction]
    for grip in spin["grips"].values():
        check(grip["from"] in poses and grip["grip"] in "←·→", "spinEditor: grip")
        for k in ("grip", "finish"):
            if k in grip:
                grip[k] = DIRECTIONS[grip[k]]
    spin_poses = set(poses) | spin["grips"].keys()
    for spec in groups["Spins"].values():
        if "change" in spec:
            check(spec["change"]["from"] in poses, "spinEditor: variation")
            spin_poses.add(spec["change"]["pose"])
    flight_poses = set(spin["flying"])
    for grip_pose, grip in spin["grips"].items():
        if grip["from"] in spin["flying"]:
            flight_poses.add(grip_pose)
    for spec in groups["Spins"].values():
        change = spec.get("change")
        if change and change["from"] in spin["flying"]:
            flight_poses.add(change["pose"])
    arranged = [p for group in spin["groups"].values() for p in group]
    check(spin["poseLabels"].keys() <= spin_poses and all(isinstance(label, str) and label.strip()
          for label in spin["poseLabels"].values()), "spinEditor: labels")
    check(len(arranged) == len(spin_poses) and set(arranged) == spin_poses <= choreography["poseNames"].keys(),
          "spinEditor: groups")
    spin_basic = {pose: group for group, variants in choreography["spinFamilies"].items() for pose in variants}
    for group, variants in spin["groups"].items():
        basic = "upright" if group == "lay" else group
        check(all(spin_basic.get(pose, "upright") == basic for pose in variants), "spinEditor: basic position")
    check(0 < spin["defaultTurns"] <= spin["maxTurns"] and spin["maxStages"] >= 2, "spinEditor: limits")
    check(set(spin["flying"]) <= poses.keys() and all(type(n) is int and n > 0 for n in spin["timing"].values()),
          "spinEditor: flying or timing")
    turns = set(groups["Steps"]) - {"steps"}
    step_inputs = set()
    for key in turns - {"twizzle"}:
        spec = groups["Steps"][key]
        check(spec.get("exitEdge", "same") in ("opposite", "same", "outside"), f"{key}: exitEdge")
        check(type(spec.get("reverse", False)) is bool, f"{key}: reverse")
        combo = (spec.get("switchFoot", False), spec["entry"])
        check(combo not in step_inputs, f"elements.yml: duplicate step input for {key}")
        step_inputs.add(combo)
        if spec.get("transfer"):
            check(combo[0] and type(spec.get("ticks")) is int and spec["ticks"] > 3,
                  f"elements.yml: invalid weight transfer for {key}")
        elif "ticks" in spec:
            check(type(spec["ticks"]) is int and spec["ticks"] >= 18, f"elements.yml: invalid turn length for {key}")
    steps = turns | {"curve", "reverseCurve"}
    check(choreography["stepPattern"], "Empty stepPattern")
    check(all(k in turns - {"twizzle"} for k in choreography["defaultSteps"]), "defaultSteps")
    for step in choreography["stepPattern"]:
        check(step["k"] in steps and 0 <= step["glide"] <= choreography["maxGlide"], step)
        if step["k"] == "twizzle":
            check(1 <= step["revs"] <= 8, step)
        if "push" in step:
            step["push"] = DIRECTIONS[step["push"]]
    phrases = read("phrases")
    check(set(choreography["autoPhrases"].values()) <= phrases.keys(), "autoPhrases")
    held = choreography["heldPose"]
    motifs = held["motifs"]
    for key, row in motifs.items():
        check(len(set(row["line"])) == len(row["line"]) == len(row["beats"]) == 3 and set(row["line"]) <= phrases.keys(), key)
        check(all(type(b) is int and b > 0 for b in row["beats"]), key)
        check(len(set(row["next"])) >= 3 and key not in row["next"] and set(row["next"]) <= motifs.keys(), key)
    for key, row in motifs.items():
        for second in row["next"]:
            pair = set(row["line"] + motifs[second]["line"])
            check(len(pair) == 6 and any(pair.isdisjoint(motifs[end]["line"])
                                        for end in motifs[second]["next"]),
                  f"heldPose: no distinct continuation for {key} -> {second}")
    for speed in ("quiet", "glide", "fast"):
        pool = held["openings"][speed]
        check(len(set(pool)) >= 4 and set(pool) <= motifs.keys(), speed)
    check(0 <= held["quietBelow"] < held["fastFrom"] <= 100, "heldPose speeds")
    for key, line in phrases.items():
        check(bool(line["name"] and line["rig"]), f"phrases.yml: {key}")
        for channel in ("gaze", "accent", "gesture"):
            for variant in (line, line.get("held", {})):
                if channel in variant:
                    check(variant[channel] in choreography[channel+"s"], f"{key}: {variant[channel]}")
    return choreography, phrases, steps, spin_poses, spin_basic, flight_poses


def practice_commands(flip, jumps):
    commands = expand(read("commands"), flip)
    for group, rows in commands.items():
        for i, row in enumerate(rows):
            label = f"commands.yml / {group}.{i+1}"
            check(all(row.get(k) for k in ("name", "cmd", "hint")), label)
            practice = row.get("practice", {})
            check_motion_end(row["cmd"], label)
            for command in practice.get("pre", []):
                check_motion_end(command, label)
            check(practice.get("foot", "L") in ("L", "R"), label)
            check(practice.get("edge", "O") in ("I", "O"), label)
            check(practice.get("sign", 1) in (-1, 1), label)
            if "code" in row:
                check(row["code"] in jumps, label)
            check(set(practice.get("jumps", [])) <= (jumps.keys() | {"*"}), label)
    return commands
