"""Compile all authored YAML to static ES modules before starting the game."""
import sys

import yaml

from badge_content import compile_badges, compile_lessons
from content_io import Modules, check, read
from element_content import choreography_table, elements, jump_table, practice_commands
from interface_content import compile_interface
from language_content import load_languages, pack_languages
from pose_content import compile_poses
from program_content import check_programs, music_and_programs, wizard_track
from session_content import session_settings
from tuning import validate_balance


def compile_content():
    modules = Modules()
    emit = modules.emit
    balance = validate_balance(read("balance"))
    emit("balance", **balance)
    flip, jumps = jump_table(balance)
    groups, ids, codes = elements(jumps)
    choreography, phrases, steps, spin_poses, spin_basic, flight_poses = choreography_table(groups)
    commands = practice_commands(flip, jumps)
    emit("elements", elementCode=codes, jumps=jumps, backflip=flip, sections=groups, choreography=choreography,
         phraseDefinitions=phrases, commandGroups=commands)
    compile_poses(read, emit, check)
    interface = compile_interface(read, emit, check, groups, jumps)

    tracks, programs = music_and_programs()
    session = session_settings(tracks, commands)
    emit("session", **session)
    presets = check_programs(programs, ids, jumps, groups, interface, phrases, choreography,
                             steps, spin_poses, spin_basic, flight_poses, session["workspace"])
    wizard = wizard_track(programs)
    emit("catalog", wizard=wizard, tracks=tracks, programs=programs, presets=presets)

    langs, locations = load_languages(flip)
    badges = compile_badges(read("badge-rules"), read("badges"), langs, jumps, steps, choreography, wizard, balance)
    lessons = compile_lessons(read("badge-lessons"), badges["badgeRules"], commands, jumps, langs)
    emit("badges", **badges, lessons=lessons)
    emit("locales", **pack_languages(langs), **locations)
    modules.save()
    count = sum(len(group) for group in commands.values())
    print(f"{len(phrases)} phrases, {len(ids)} elements, {count} drills, {len(programs)} programs, {len(langs)} locales")


if __name__ == "__main__":
    try:
        compile_content()
    except (ValueError, KeyError, TypeError, AttributeError, IndexError, OSError, yaml.YAMLError) as error:
        sys.exit(f"Content error: {error}")
