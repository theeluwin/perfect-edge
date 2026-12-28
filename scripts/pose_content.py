"""Validate the pose bank, contacts and swept offsets before animation startup."""
import re

from tuning import number


def angles(row, lo, hi, nullable=None):
    return isinstance(row, list) and lo <= len(row) <= hi and all(
        (i == nullable and value is None) or number(value, -360, 360) for i, value in enumerate(row))


def grip(row):
    if not isinstance(row, list) or len(row) not in (3, 4):
        return False
    target, pole, *offset = row
    return (isinstance(target, list) and len(target) == 4
            and target[0] in ('bladeL', 'bladeR', 'Shin.L', 'Shin.R', 'Foot.L', 'Foot.R')
            and angles(target[1:], 3, 3) and angles(pole, 3, 3) and any(pole)
            and angles(offset, 1, 2))


def compile_poses(read, emit, check):
    data = read('poses')
    check(data.keys() == {'poses', 'paths', 'swings'}, 'poses.yml: sections')
    poses = data['poses']
    check(isinstance(poses, dict) and 'rest' in poses, 'poses.yml: missing rest pose')
    for name, row in poses.items():
        label = f'poses.yml / {name}'
        fields = {'support', 'body', 'gaze', 'roll', 'legL', 'legR', 'contact', 'armL', 'armR', 'gripL', 'gripR'}
        check(re.fullmatch('[a-z][a-zA-Z0-9]*', name) and isinstance(row, dict) and row.keys() <= fields
              and row.get('support') in ('L', 'R', 'both', 'air'), label)
        if 'roll' in row:
            # Axial camel rolls drive the entire upper body, including both arms.
            check(row.keys() == {'roll', 'support', 'legL', 'legR'} and angles(row['roll'], 4, 4), label)
        for key, lo, hi in [('body', 2, 6), ('gaze', 2, 3), ('armL', 6, 7), ('armR', 6, 7)]:
            if key in row:
                check(angles(row[key], lo, hi), f'{label}.{key}')
        for side in 'LR':
            leg, arm, hand = 'leg' + side, 'arm' + side, 'grip' + side
            if leg in row or name not in ('rest', 'tpose'):
                check(angles(row.get(leg), 3, 7, nullable=4), f'{label}.{leg}')
            if 'roll' not in row and name != 'rest':
                check((arm in row) != (hand in row), f'{label}: specify either {arm} or {hand}')
            if hand in row:
                check(grip(row[hand]), f'{label}.{hand}')
        if 'contact' in row:
            c = row['contact']
            check(isinstance(c, list) and len(c) == 4 and c[0] in ('L', 'R')
                  and c[1] in ('pitch', 'bank') and angles(c[2:], 2, 2)
                  and c[2] != c[3] and 'legL' in row and 'legR' in row, f'{label}.contact')
    for section in ('paths', 'swings'):
        for segment, row in data[section].items():
            pair = segment.split(':')
            label = f'poses.yml / {section}.{segment}'
            check(len(pair) == 2 and all(k in poses for k in pair) and isinstance(row, list), label)
            if section == 'swings':
                check(len(row) in (3, 4) and row[0] in ('L', 'R') and angles(row[1:], 2, 3), label)
            else:
                check(len(row) in (2, 3, 5, 6) and angles(row[:2], 2, 2)
                      and (len(row) <= 3 or angles(row[3:5], 2, 2))
                      and all(k in (None, 'early', 'late', 'broad') for k in row[2::3]), label)
    emit('poses', **data)
