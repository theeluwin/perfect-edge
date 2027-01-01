"""Validate per-session defaults shared by the rink, editor and file codec."""
from content_io import check, read
from tuning import number


def session_settings(tracks, commands):
    data = read("session")
    check(data.keys() == {"defaultTracks", "timing", "workspace", "practice"}, "session.yml: sections")
    by_id = {song["id"]: song for song in tracks}
    defaults = data["defaultTracks"]
    check(defaults.keys() == {"SP", "FS", "EX"} and
          all(by_id.get(key, {}).get("program") == fmt for fmt, key in defaults.items()),
          "session.yml: defaultTracks must match program format")
    # Bounds prevent unbounded files or timers caused by unit errors.
    limits = {
        "timing": dict(readyMs=30000, countFrom=9, countMs=10000, audioErrorMs=30000,
                       previewSeconds=240, bowTicks=3600, lobbyRate=4),
        "workspace": dict(maxElements=500, titleLength=256, undoDepth=200, replayVersion=65535),
    }
    for group, fields in limits.items():
        check(data[group].keys() == fields.keys(), f"session.yml: {group} options")
        for key, maximum in fields.items():
            value = data[group][key]
            check(number(value, 0, maximum, integer=key != "lobbyRate") and value > 0,
                  f"session.yml: {group}.{key}")
    practice = data["practice"]
    check(practice.keys() == {"defaultJump", "defaultTurns", "alternateTicks", "confirmationTicks", "demo"},
          "session.yml: practice fields")
    codes = {row["code"] for rows in commands.values() for row in rows if "code" in row}
    check(practice["defaultJump"] in codes and number(practice["defaultTurns"], 1, 4, integer=True),
          "session.yml: practice default jump")
    check(practice["demo"].keys() == {"leadTicks", "directionTicks", "actionTicks", "spinTicks",
                                      "holdTicks", "exitTicks", "tailTicks"}, "session.yml: demo fields")
    for key, value in {**practice, **practice["demo"]}.items():
        if key.endswith("Ticks"):
            check(number(value, 1, 600, integer=True), f"session.yml: practice.{key}")
    return data
