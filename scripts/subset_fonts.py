"""Regenerate the optional regional fallbacks after running scripts/content.mjs."""
import argparse
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont


CLIENT = Path(__file__).resolve().parents[1] / 'client'
REGIONS = {'JP': 'NotoSansCJKjp-Regular', 'SC': 'NotoSansCJKsc-Regular',
           'TC': 'NotoSansCJKtc-Regular'}


def coverage():
    paths = [CLIENT / 'index.html', *CLIENT.glob('*.mjs'),
             *CLIENT.glob('*.css'), *(CLIENT / 'generated').glob('*.mjs')]
    with TTFont(CLIENT.parent / 'node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2') as base:
        primary = set(base.getBestCmap())
    used = {ord(c) for path in paths for c in path.read_text(encoding='utf-8') if ord(c) > 32}
    # Retain the regional forms even if Pretendard has its own glyph.
    # Thai is supplied separately with all of its mark-positioning tables.
    return {u for u in used if not 0x0e00 <= u <= 0x0e7f and
            (u not in primary or 0x3000 <= u < 0xa000)}


def write_font(source, region, letters):
    missing = letters - source.getBestCmap().keys()
    if missing:
        raise ValueError(f'{region} missing ' + ', '.join(f'U+{u:04X}' for u in sorted(missing)))
    options = subset.Options()
    options.layout_features = []
    sub = subset.Subsetter(options=options)
    sub.populate(unicodes=letters)
    sub.subset(source)
    name = 'Edge' + region
    for record in source['name'].names:
        if record.nameID in (1, 3, 4, 6, 16):
            record.string = name.encode(record.getEncoding())
    source.flavor = 'woff2'
    path = CLIENT / 'fonts' / (name + '.woff2')
    source.save(path)
    with TTFont(path) as result:
        if letters - result.getBestCmap().keys():
            raise ValueError(f'Incomplete subset in {path}')
    print(region, len(letters), path.stat().st_size)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('collection', type=Path, help='NotoSansCJK-Regular.ttc')
    args = parser.parse_args()
    letters = coverage()
    # Check face names so that a different TTC ordering cannot silently
    # substitute Chinese forms for Japanese, or vice versa.
    for region, index in [('JP', 0), ('SC', 2), ('TC', 3)]:
        with TTFont(args.collection, fontNumber=index, recalcTimestamp=False) as source:
            if source['name'].getDebugName(6) != REGIONS[region]:
                raise ValueError(f'Expected {REGIONS[region]} at index {index}')
            write_font(source, region, letters)


if __name__ == '__main__':
    main()
