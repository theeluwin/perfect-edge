"""Compile sample programs and music metadata."""
import re

from content_io import SOURCE, check, read
from element_content import valid_length


def music_and_programs():
    tracks = read("music")
    for track in tracks:
        check(track["id"].startswith(track["program"]) and track["program"] in ("SP", "FS", "EX"), track["id"])
        check(re.fullmatch(r"audio/[\w.-]+", track["file"]), track["file"])
        check(re.fullmatch(r"[a-f0-9]{64}", track["sha256"]), track["id"])
        if track["program"] == "EX":
            length = track["durationSec"]
            cues = track["cues"]
            check(track.get("useTrackLength") and 0 < length <= 600, f"{track['id']}: duration")
            check(0 <= track["previewSec"] < length and cues and cues == sorted(set(cues)) and
                  all(0 < t < length for t in cues), f"{track['id']}: cues")
    programs = {p.stem: read("programs/" + p.stem) for p in sorted((SOURCE / "programs").glob("*.yml"))}
    check(len(tracks) == len(programs) and {t["id"] for t in tracks} == programs.keys(),
          "Every track must have exactly one program")
    return tracks, programs


def check_programs(programs, ids, jumps, groups, interface, phrases, choreography, steps,
                   spin_poses, spin_basic, flight_poses, workspace):
    spin = choreography["spinEditor"]
    specs = {key: spec for group in groups.values() for key, spec in group.items()}
    for key, items in programs.items():
        name = key + ".yml"
        check(items and (key.startswith("EX") or len(items) <= workspace["maxElements"]), f"{name}: program length")
        for i, item in enumerate(items):
            label = f"{name} / {i+1}"
            check(item["k"] in ids, f"{label}: {item['k']}")
            if "n" in item:
                key, n = item["k"], item["n"]
                if key in jumps:
                    check(type(n) is int and 1 <= n <= (1 if key == "Eu" else 4), f"{label}: jump turns")
                else:
                    check(valid_length(key, specs[key], n), f"{label}: invalid length for {key}")
            if "variant" in item:
                check(item["k"] in jumps and item["variant"] in interface["editor"]["arms"], f"{label}: variant")
            if "link" in item:
                check(item["k"] in jumps and type(item["link"]) is bool and
                      (not item["link"] or (i > 0 and items[i-1]["k"] in jumps)), f"{label}: link")
            if "phrase" in item:
                check(item["k"] == "gap" and item["phrase"] in phrases, f"{label}: {item['phrase']}")
            if "spin" in item:
                spin_label = f"{label}: spin"
                recipe = item["spin"]
                check(item["k"] in groups["Spins"] and type(recipe) is dict and
                      set(recipe) <= {"stages", "flying", "reverse"}, spin_label)
                stages = recipe.get("stages")
                check(type(stages) is list and 0 < len(stages) <= spin["maxStages"], spin_label)
                check(all(type(recipe.get(k, False)) is bool for k in ("flying", "reverse")), spin_label)
                family = next((keys[0] for keys in interface["editor"]["patterns"]["Spins"].values()
                               if item["k"] in keys), None)
                for j, stage in enumerate(stages):
                    check(type(stage) is dict and set(stage) <= {"pose", "turns", "change", "hop", "tight"}, spin_label)
                    pose = stage.get("pose")
                    check(pose in spin["groups"].get(family, spin_poses) and type(stage.get("turns")) is int
                          and 1 <= stage["turns"] <= spin["maxTurns"], spin_label)
                    check(all(type(stage.get(k, False)) is bool for k in ("change", "hop", "tight")), spin_label)
                    check(j or not (stage.get("change") or stage.get("hop")), spin_label)
                    check(not stage.get("tight") or (pose not in spin["grips"] and pose != "scratch"), spin_label)
                    if not j and recipe.get("flying"):
                        check(pose in flight_poses, spin_label)
                if family == "comb":
                    check(len({spin_basic.get(s["pose"], "upright") for s in stages}) >= 2,
                          f"{spin_label}: combination requires two basic positions")
            if "steps" in item:
                check(item["k"] == "steps" and 0 < len(item["steps"]) <= choreography["maxSteps"], label)
                for step in item["steps"]:
                    check(step["k"] in steps and 0 <= step.get("glide", 0) <= choreography["maxGlide"], label)
                    check(1 <= step.get("revs", 2) <= 8, label)
                    if step.get("entry"):
                        check(re.fullmatch("[LR][FB][IO]", step["entry"]), label)
            if "moves" in item:
                check(item["k"] == "choreo" and 2 <= len(item["moves"]) <= choreography["maxMoves"], label)
                for move in item["moves"]:
                    spec = groups["Choreo"][move["k"]]
                    check(spec.get("feet") and 60 <= move["hold"] <= spec["max"] * 60, f"{label}: {move}")
                    check(move.get("join", "flow") in choreography["transitions"], label)
            if item.get("ending") == "beat" or "freeze" in item:
                freeze = item.get("freeze", 0)
                check(item["k"] == "gap" and item.get("ending") == "beat"
                      and 0.3 <= freeze <= 5 and freeze == round(freeze, 1)
                      and round(item["n"] * 10) >= round(freeze * 10) + 9,
                      f"{label}: invalid finish timing")
            for channel in ("gaze", "lead", "join", "accent", "path", "gesture", "ending"):
                if channel in item:
                    check(item[channel] in choreography[channel+"s"], f"{label}: {item[channel]}")


def wizard_track(programs):
    wizard = read("wizard-waltz")
    check(re.fullmatch(r"audio/[\w.-]+", wizard["file"]), "wizard-waltz.yml: file")
    frames = wizard["durationFrames"]
    check(wizard["id"] not in programs and wizard["fps"] == 60 and type(frames) is int
          and frames > 0 and frames == round(wizard["durationSec"] * 60), "wizard-waltz.yml: duration")
    markers = wizard["markers"]
    check(len({m["name"] for m in markers}) == len(markers)
          and all(type(m["frame"]) is int and 0 <= m["frame"] < frames
                  and abs(m["frame"] - m["sec"] * 60) <= 0.501 for m in markers),
          "wizard-waltz.yml: marker timing")
    return wizard
