"""Validate the shared appearance, control defaults and editor choices."""

import re

from element_content import valid_length
from tuning import number


def compile_interface(read, emit, check, groups, jumps):
    config = read('interface')
    check(config.keys() == {'bindings','audio','camera','families','editor','display'}, 'interface.yml: sections')
    display = config['display']
    check(display.keys() == {'lowStamina'} and number(display['lowStamina']), 'interface.yml: display')
    keys = config['bindings']
    actions = 'LK RK AK Arm Pose Turn Jump Up Down Left Right Help Elements Previous Next'.split()
    check(keys.keys() == set(actions) and len(set(keys.values())) == len(keys), 'interface.yml: bindings')
    allowed = (r'Key[A-Z]|Digit\d|Arrow(Up|Down|Left|Right)|Shift(Left|Right)|'
               r'Numpad(\d|Add|Subtract|Multiply|Divide|Decimal|Enter)|Backquote|Minus|Equal|'
               r'Bracket(Left|Right)|Backslash|Semicolon|Quote|Comma|Period|Slash|Space|'
               r'Insert|Home|PageUp|Delete|End|PageDown|Backspace|Enter')
    for name, code in keys.items():
        check(re.fullmatch(allowed, code), f'interface.yml: unsupported key for {name}')
    audio = config['audio']
    check(audio.keys() == {'music','rink','bed','accent','chimes'}, 'interface.yml: audio')
    for key in ('music', 'rink'):
        check(type(audio[key]) is int and 0 <= audio[key] <= 10, f'interface.yml: audio.{key}')
    for layer, cues in [('bed', 'carve glide spin twizzle air room'),
                         ('accent', 'land pick lift spin turn stroke stop')]:
        levels = audio[layer]
        check(levels.keys() == set(cues.split())
              and all(type(v) in (int, float) and 0 <= v < float('inf') for v in levels.values()),
              f'interface.yml: audio.{layer}')
    effects = audio['chimes']
    check(isinstance(effects, dict) and effects.keys() == set('tap select open back confirm reject hit pass award'.split()),
          'interface.yml: audio.chimes')
    for name, cue in effects.items():
        key = f'interface.yml: audio.chimes.{name}'
        check(isinstance(cue, dict) and cue.keys() == {'ring', 'strikes'} and number(cue['ring'], 200, 1200), key)
        hits = cue['strikes']
        check(isinstance(hits, list) and 1 <= len(hits) <= 3, key)
        for i, hit in enumerate(hits):
            check(isinstance(hit, list) and len(hit) == 3 and number(hit[0], 0, 800)
                  and (hit[0] >= hits[i-1][0] + 50 if i else hit[0] == 0)
                  and number(hit[1], 180, 1200) and number(hit[2], 0, .06), key)
    camera = config['camera']
    check(camera.keys() == {'minPitch','pitch','maxPitch','yaw','maxZoom','dragYaw','dragPitch'}
          and all(number(camera[k], 0, 90, integer=True) for k in ('minPitch','pitch','maxPitch'))
          and camera['minPitch'] <= camera['pitch'] <= camera['maxPitch']
          and number(camera['yaw'], -180, 180) and number(camera['maxZoom'], 1, 4)
          and all(number(camera[k]) and camera[k] > 0 for k in ('dragYaw','dragPitch')), 'interface.yml: camera')
    families = config['families']
    check(families.keys() == {'glide','jump','spin','step','pose','link'}, 'interface.yml: families')
    available = {**groups, 'Jumps': jumps, 'Link': {}}
    check({f['label'] for f in families.values()} == available.keys(), 'interface.yml: family names')
    check(len({spec['id'] for spec in families.values()}) == len(families), 'interface.yml: duplicate icon ID')
    for key, spec in families.items():
        check(spec.keys() == {'id','label','color','path','first'}, f'interface.yml: {key} settings')
        first = spec['first']
        check(isinstance(first, list) and set(first) <= available[spec['label']].keys() and len(first) == len(set(first)),
              f'interface.yml: {key} palette')
        check(re.fullmatch('[a-z]+', spec['id']) and re.fullmatch('#[0-9a-fA-F]{6}', spec['color'])
              and re.fullmatch(r'[Mm][MmLlTtHhVvCcSsQqAaZz\d .,+-]+', spec['path']),
              f'interface.yml: {key} icon')
    editor = config['editor']
    check(editor.keys() == {'defaultJump','stepSeconds','glidingLabels','arms','patterns'}
          and number(editor['defaultJump'], 1, 4, integer=True)
          and valid_length('steps', groups['Steps']['steps'], editor['stepSeconds'])
          and editor['stepSeconds'] > 0, 'interface.yml: editor')
    check(editor['glidingLabels'].keys() <= groups['Skating'].keys()
          and editor['arms'].keys() == {'normal','tanoL','tanoR','rippon'}, 'interface.yml: aliases')
    # A recipe belongs to at most one palette base. Compound sequences and
    # passages keep their own editor. Never let a pattern swap discard them.
    patterns = editor['patterns']
    check(isinstance(patterns, dict) and patterns.keys() <= {'Spins','Steps','Choreo'}, 'interface.yml: patterns')
    seen = set()
    for family, choices in patterns.items():
        check(isinstance(choices, dict), f'interface.yml: patterns / {family}')
        for label, keys in choices.items():
            detail = f'interface.yml: patterns / {family} / {label}'
            check(label.strip() and isinstance(keys, list) and len(keys) >= 2, detail)
            for key in keys:
                check(isinstance(key, str) and key in groups[family] and key not in seen
                      and key not in {'gap','choreo','steps','backflip'}, f'{detail}: duplicate or invalid pattern {key}')
                seen.add(key)
    emit('interface', **config)
    return config
