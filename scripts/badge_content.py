"""Compile badge targets, cue sheets and localized goal templates together."""
import math
import re

from content_io import check_motion_end
from language_content import validate_text

# Required fields by judging routine. Typos are errors rather than ignored options.
GOALS = {
    "glide": {"alternate": "pushes minSpeed coastTicks", "flat": "seconds supports", "turn": "changes seconds",
              "edges": "foot edges seconds", "entries": "jumps repetitions seconds"},
    "jump": {"jump": "jump"},
    "spin": {"spin": "pose turns", "spinSpeed": "turns rateDelta", "changeFoot": "turns pose",
             "combination": "sequence turns"},
    "step": {"step": "step"},
    "pose": {"pose": "poses feet seconds", "recovery": "recoveryPerSecond"},
    "link": {"axelSequence": "jumps turns", "jumpChain": "jumps turns", "stepChain": "steps turns",
             "flyingSpin": "sequence turns", "spinJump": "turns jump jumpTurns",
             "free": "threshold"},
}
NUMBERS = {"recoveryPerSecond", "jumpTurns", "threshold", "turns", "seconds", "minSpeed", "aboveSpeed", "pushes", "changes", "repetitions", "rateDelta", "coastTicks"}
CUE = re.compile(r"([↙↓↘←→↖↑↗]+\+)?((?:LK|RK|Pose|Jump|Turn|Arm)(?:\+(?:LK|RK|Pose|Jump|Turn|Arm))*)(?: (Hold|Release))?")


def require(ok, label):
    if not ok:
        raise ValueError(f"Badge content / {label}")


def number(n):
    return type(n) in (float, int) and math.isfinite(n)


def stance(code, label):
    if code == "flat":
        return dict(foot=None, back=False, edge="Flat")
    require(isinstance(code, str) and re.fullmatch("[LR][FB][IO]", code), f"{label}: entry")
    return dict(foot=code[0], back=code[1] == "B", edge="Inside" if code[2] == "I" else "Outside")


def cue_sheet(rows, timing, label, end=None, markers=None):
    require(isinstance(rows, list) and rows, f"{label}: missing demo")
    held, previous, result = set(), -1, []
    for index, row in enumerate(rows):
        where = f"{label}.demo[{index}]"
        require(isinstance(row, list) and len(row) == 2, where)
        at, cmd = row
        if isinstance(at, str) and markers:
            name, _, offset = at.partition("-")
            require(name in markers and (not offset or offset.isdecimal()), f"{where}: unknown marker {at}")
            at = markers[name] - int(offset or 0)
        match = isinstance(cmd, str) and CUE.fullmatch(cmd)
        require(match and type(at) is int, f"{where}: invalid cue {row}")
        check_motion_end(cmd, where)
        path, keys, action = match.groups()
        roles = keys.split("+")
        require(len(set(roles)) == len(roles), f"{where}: repeated key")
        require(not action or len(roles) == 1, f"{where}: hold/release one key")
        start = at - timing["directionTicks"] * (len(path) - 1 if path else 0)
        require(start > previous, f"{where}: overlapping inputs")
        if action == "Release":
            require(not path and keys in held, f"{where}: no matching hold")
            held.remove(keys)
        else:
            require(held.isdisjoint(roles), f"{where}: key held")
            if action == "Hold":
                held.add(keys)
        previous = at if action == "Release" else at + timing["tapTicks"]
        result.append([at, cmd])
    require(not held, f"{label}: missing release for {held}")
    require(end is None or previous <= end, f"{label}: demo ends before the last key")
    return result


def validate_goal(rule, field, label, jumps, steps, poses):
    kind = rule.get("kind")
    require(kind in GOALS[field], f"{label}: unknown goal {kind}")
    keys = {"kind", *GOALS[field][kind].split()}
    if kind == "pose" and "preparation" in rule:
        keys.add("preparation")
        require(rule["preparation"] in poses and rule["preparation"] not in rule.get("poses", []),
                f"{label}: preparation")
    if kind == "step" and rule.get("step") == "twizzle":
        keys.add("turns")
    require(rule.keys() == keys, f"{label}: check goal fields {keys ^ rule.keys()}")
    for key in NUMBERS & keys:
        value = rule[key]
        require(number(value) and value > 0, f"{label}: {key}")
        if key in {"changes", "pushes", "turns", "jumpTurns", "coastTicks", "repetitions"}:
            require(type(value) is int, f"{label}: {key} must be an integer")
        if key in {"minSpeed", "aboveSpeed"}:
            require(value <= 100, f"{label}: {key} out of range")
    if "step" in keys:
        require(rule["step"] in steps, f"{label}: unknown step")
    if "jump" in keys:
        require(rule["jump"] in jumps and rule["jump"] != "Eu", f"{label}: unknown jump")
    if "jumpTurns" in keys:
        require(rule["jumpTurns"] <= len(jumps[rule["jump"]]["base"]), f"{label}: jump turns")
    if "jumps" in keys:
        codes = rule["jumps"]
        require(isinstance(codes, list) and codes and set(codes) <= jumps.keys(), f"{label}: jumps")
        if kind == "axelSequence":
            require(len(codes) == 2 and codes[1] == "A" and jumps[codes[0]]["exitFoot"] == "R" and
                    rule["turns"] == 1, f"{label}: single jump into Axel")
        elif kind == "jumpChain":
            require(2 <= len(codes) <= 3 and "Eu" not in (codes[0], codes[-1]), f"{label}: jump chain")
            require(all(rule["turns"] <= len(jumps[code]["base"]) for code in codes), f"{label}: jump turns")
            for first, second in zip(codes, codes[1:]):
                prev, nxt = jumps[first], jumps[second]
                edge = "Inside" if prev["exitFoot"] == "L" else "Outside"
                require(nxt["back"] and prev["exitFoot"] == nxt["foot"] and edge == nxt["edge"],
                        f"{label}: incompatible jump exits")
        else:
            require(len(codes) == len(set(codes)), f"{label}: duplicate jumps")
            motions = {jumps[code]["seq"] for code in codes}
            require(len(motions) == 1, f"{label}: need a shared takeoff motion")
    if kind == "edges":
        require(rule["foot"] in ("L", "R") and isinstance(rule["edges"], list) and
                rule["edges"] and set(rule["edges"]) <= {"Inside", "Outside"}, f"{label}: edge sequence")
    if kind == "stepChain":
        require(isinstance(rule["steps"], list) and len(rule["steps"]) > 1 and
                set(rule["steps"]) <= steps, f"{label}: step sequence")
    if kind == "combination":
        seq = rule["sequence"]
        require(isinstance(seq, list) and seq.count("changeFoot") == 1 and
                "changeFoot" in seq[1:-1] and set(seq) <= poses | {"changeFoot"} and
                all(a != b for a, b in zip(seq, seq[1:])), f"{label}: combination")
    if kind in ("spin", "changeFoot"):
        require(rule["pose"] in poses, f"{label}: spin pose")
    if kind == "pose":
        require(rule["feet"] in (1, 2) and isinstance(rule["poses"], list) and
                rule["poses"] and set(rule["poses"]) <= poses, f"{label}: skating poses")
    if kind == "flyingSpin":
        seq = rule["sequence"]
        require(isinstance(seq, list) and len(seq) == 2 and len(set(seq)) == 2 and
                seq[0] in {"low", "camel"} and set(seq) <= poses, f"{label}: flying variation")


def entry_name(jump, messages):
    # Keep the same terminology and word order as positionText in i18n.mjs.
    template = "{direction} {foot} {edge}"
    return messages.get(template, template).format(
        direction=messages["Backward Edge" if jump["back"] else "Forward Edge"],
        foot=messages["Left Foot Edge" if jump["foot"] == "L" else "Right Foot Edge"],
        edge=messages[jump["edge"] + " Edge"]).strip()


def curriculum(fields, tasks):
    """Stable IDs own progress. YAML iteration order owns menu order and display numbers."""
    require(fields.keys() == GOALS.keys(), "fields")
    for field, defaults in fields.items():
        check_options(defaults, field)
        ids = [task for task in tasks if re.fullmatch(field + r"[1-9][0-9]*", task)]
        require(ids, f"empty field {field}")
        for ordinal, task in enumerate(ids, 1):
            yield task, field, ordinal


def check_options(spec, label, *, task=False):
    keys = {"required", "start", "guided", "reset", "coastTicks"}
    if task:
        keys.update(("goal", "demo"))
    require(spec.keys() <= keys, f"{label}: unexpected field {spec.keys() - keys}")
    if "reset" in spec:
        require(type(spec["reset"]) is bool, f"{label}: reset")
    if "coastTicks" in spec:
        require(type(spec["coastTicks"]) is int and spec["coastTicks"] > 0, f"{label}: coastTicks")
    if "guided" in spec:
        require(type(spec["guided"]) is int and spec["guided"] >= 0, f"{label}: guided")
    if "required" in spec:
        require(type(spec["required"]) is int and spec["required"] > 0, f"{label}: required")


def recall_rounds(options, goal, required):
    """Zero-based checkpoints where commands are hidden but can be requested."""
    if goal["kind"] == "entries":
        size = goal["repetitions"]
        guided = options.get("guided", 1)
        return [index for index in range(size * len(goal["jumps"])) if index % size >= guided]
    if goal["kind"] == "flat":
        supports = goal["supports"]
        guided = options.get("guided", 1)
        return [index for index, foot in enumerate(supports) if supports[:index].count(foot) >= guided]
    guided = options.get("guided", max(1, min(2, required - 1)))
    return list(range(guided, required))


def compile_badges(data, copy, languages, jumps, steps, choreography, wizard, balance):
    require(data.keys() == {"start", "fields", "tasks", "timing", "jumpDemo", "required", "progressVersion"}, "unknown section")
    version = data["progressVersion"]
    require(type(version) is int and version > 0, "progressVersion")
    fields, tasks, timing = data["fields"], data["tasks"], data["timing"]
    require(type(data["required"]) is int and data["required"] > 0, "required")
    order = list(curriculum(fields, tasks))
    require(tasks.keys() == {task for task, _, _ in order} == copy.keys(), "task IDs")
    require(timing.keys() == {"directionTicks", "tapTicks", "demoTail", "changeFootCueTurns",
                              "checkTicks", "coastExtraTicks", "passDelayMs"}
            and all(type(v) is int and v > 0 for v in timing.values()), "timing")
    jump_demo = data["jumpDemo"]
    rotations = jump_demo["rotations"]
    require(isinstance(rotations, list) and rotations and
            all(type(n) is int and 1 <= n <= 3 for n in rotations) and
            sorted(set(rotations)) == rotations, "jumpDemo.rotations")
    repeat = jump_demo["repeat"]
    require(repeat.keys() == {"settle", "stride", "approach"} and
            all(type(n) is int and n > 0 for n in repeat.values()), "jumpDemo.repeat")
    for side in ("forward", "backward"):
        times = jump_demo[side]
        keys = (["turn"] if side == "backward" else []) + ["edge", "takeoffInput"]
        require(times.keys() == set(keys) and all(type(v) is int and v > 0 for v in times.values())
                and all(times[a] < times[b] for a, b in zip(keys, keys[1:])), f"jumpDemo.{side}")
    markers = {item["name"]: item["frame"] for item in wizard["markers"]}
    rules, localized = {}, {}
    for task, field, ordinal in order:
        spec = tasks[task]
        check_options(spec, task, task=True)
        defaults = fields[field]
        options = {**defaults, **spec}
        initial = {**data["start"], **defaults.get("start", {}), **spec.get("start", {})}
        require(initial.keys() == {"speed", "stamina", "entry", "unlimitedStamina"} and
                all(number(initial[k]) and 0 <= initial[k] <= 100 for k in ("speed", "stamina")) and
                type(initial["unlimitedStamina"]) is bool, f"{task}: start")
        initial.update(stance(initial.pop("entry"), task))
        goal = spec["goal"].copy()
        validate_goal(goal, field, task, jumps, steps, choreography["poseNames"].keys())
        if goal["kind"] == "pose":
            speeds = balance["glide"]["aboveSpeed"]
            default = balance["recovery"]["pose"]["minSpeed"]
            limits = {speeds.get(name, default) for name in goal["poses"]}
            require(len(limits) == 1, f"{task}: mixed pose speed requirements")
            goal["aboveSpeed"] = limits.pop()
        if "coastTicks" in options:
            require(field == "pose" and initial["foot"] is None, f"{task}: coast start")
            goal["coastTicks"] = options["coastTicks"]
        free = goal["kind"] == "free"
        required = options.get("required", data["required"])
        if field == "jump":
            require("required" not in options, f"{task}: required is set by jumpDemo.rotations")
            required = len(rotations)
            goal["rotations"] = rotations
        require(type(required) is int and required > 0 and (not free or required == 1), f"{task}: required")
        if goal["kind"] in {"flat", "entries"}:
            require(initial["foot"] is None, f"{task}: start flat")
        if goal["kind"] == "flat":
            supports = goal["supports"]
            require(isinstance(supports, list) and len(supports) == required and
                    all(foot in ("L", "R") for foot in supports), f"{task}: supports")
        rule = rules[task] = dict(**goal, field=field, ordinal=ordinal, start=initial, required=required,
                                  reset=options.get("reset", False) and required > 1,
                                  recall=recall_rounds(options, goal, required))
        if field != "jump":
            rule["demo"] = cue_sheet(spec["demo"], timing, task, wizard["durationFrames"] if free else None,
                                     markers if free else None)
        else:
            require("demo" not in spec and initial["foot"] is None, f"{task}: jump demo starts flat")
        if free or goal["kind"] == "recovery":
            require(not initial["unlimitedStamina"], f"{task}: stamina locked")
        variables = {k: goal[k] for k in NUMBERS & goal.keys()}
        variables["required"] = required
        if goal["kind"] == "spinJump":
            variables["target"] = f'{goal["jumpTurns"]}{goal["jump"]}'
        if free:
            variables.update(duration=f'{wizard["durationSec"]:g}', song=wizard["title"],
                             threshold=f'{goal["threshold"]:.2f}')
        require(copy[task].keys() == languages.keys(), f"{task}: translations")
        # YAML aliases share untranslated pairs. Resolve each task independently.
        expected = None
        localized[task] = {}
        for language, pair in copy[task].items():
            require(isinstance(pair, list) and len(pair) == 2 and all(isinstance(v, str) and v.strip() for v in pair),
                    f"{task}: incomplete {language} translation")
            for text in pair:
                validate_text(language, text, task)
            if goal["kind"] == "entries":
                messages = languages[language]["messages"]
                names = (jumps[code]["name"] for code in goal["jumps"])
                variables["entries"] = " → ".join(messages.get(name, name) for name in names)
            if field == "jump":
                jump = jumps[goal["jump"]]
                messages = languages[language]["messages"]
                variables["name"] = messages.get(jump["name"], jump["name"])
                variables["entry"] = entry_name(jump, messages)
                variables["ladder"] = " → ".join(f'{n}{goal["jump"]}' for n in rotations)
            params = set(re.findall(r"\{(\w+)\}", " ".join(pair)))
            require(expected is None or params == expected, f"{task}: {language} goal placeholders")
            expected = params
            require(params <= variables.keys(), f"{task}: unknown placeholder {params - variables.keys()}")
            localized[task][language] = [s.format(**variables) for s in pair]
    for special in ("entries", "free"):
        require(sum(r["kind"] == special for r in rules.values()) == 1, f"one {special} task required")
    targets = [r["jump"] for r in rules.values() if r["field"] == "jump"]
    require(len(targets) == len(set(targets)), "distinct jump targets")
    return dict(badgeVersion=version, badgeTasks=localized, badgeRules=rules, badgeTiming=timing, jumpDemo=data["jumpDemo"])


def compile_lessons(cards, rules, commands, jumps, languages):
    """Resolve lesson copy against the technical guide and localization catalog."""
    require(cards.keys() == rules.keys(), "badge-lessons.yml: task IDs")
    hints = {row["name"]: row["hint"] for rows in commands.values() for row in rows}
    notes = {}
    for task, rule in rules.items():
        card = cards[task]
        label = f"badge-lessons.yml: {task}"
        require(card.keys() <= {"guide", "key", "extra", "heading", "live"} and
                not ("guide" in card and "key" in card), f"{label} fields")
        default = jumps[rule["jump"]]["name"] if rule["kind"] == "jump" else None
        element = card.get("guide", default)
        concept = card.get("key", hints.get(element))
        require(concept, f"{label} unknown element {element}")
        extra = card.get("extra", "")
        heading = card.get("heading", "Hint" if extra else "How It Works")
        require(heading in ("Hint", "How It Works"), f"{label} heading")
        # Missing live uses the localized goal. An explicit null hides it.
        note = {"concept": concept, "extra": extra, "heading": heading}
        if "live" in card:
            live = card["live"]
            require(live is None or (isinstance(live, str) and live.strip()), f"{label} live")
            if live == "extra":
                require(extra, f"{label} live missing extra")
                live = extra
            note["live"] = live
        for key in filter(None, note.values()):
            require(key in languages["en"]["messages"], f"{label} missing translation {key}")
            names = set(re.findall(r"\{(\w+)\}", key))
            require(names <= rule.keys(), f"{label} unknown reference {names - rule.keys()}")
        notes[task] = note
    return notes
