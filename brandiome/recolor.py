#!/usr/bin/env python3
"""Turns the Postiz purples in upstream code into the Brandiome palette.

Safe to run again after merging an upstream release, review the diff afterwards.
"""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCES = [
    'apps/frontend/src',
    'libraries/react-shared-libraries/src',
    'libraries/nestjs-libraries/src/chat/ui',
]
HEX = {
    # accent and its hover shades
    '612bd3': '3a36f0',
    '612ad5': '3a36f0',
    '622aff': '3a36f0',
    '832ad5': '3a36f0',
    '5520cb': '2f2bd0',
    '5826c2': '2f2bd0',
    '7236f1': '524ff5',
    '7640e0': '524ff5',
    '7950f2': '524ff5',
    '7b3ff2': '524ff5',
    '7c3aff': '524ff5',
    '8b5cf6': '524ff5',
    '9d5cff': '6a67f7',
    '8155dd': '5d5af2',
    '662fda': '3a36f0',
    '622ff6': '3a36f0',
    '8a3ffc': '524ff5',
    '8c66ff': '6a67f7',
    '9d6eff': '6a67f7',
    '5720cb': '2f2bd0',
    '5023b8': '2f2bd0',
    # light accents
    'fc69ff': '8b89ff',
    'b69dec': 'b4b2ff',
    'ae8afc': '8b89ff',
    'a78bfa': 'b4b2ff',
    'c4b5fd': 'b4b2ff',
    'dacbfb': 'cdccff',
    'e7ddfe': 'e6e6ff',
    'cebdf2': 'cdccff',
    # dark shades, halo and night
    '291259': '1c1a6b',
    '3900b2': '1f1cb0',
    'ebe8ff': 'e6e6ff',
    '2d1b57': '0c1018',
}
PATTERN = re.compile(r'#(' + '|'.join(HEX) + r')(?![0-9a-f])', re.I)
RGB = re.compile(r'rgba\(97, ?43, ?211,')

for source in SOURCES:
    for path in (ROOT / source).rglob('*'):
        if path.suffix not in {'.ts', '.tsx', '.scss', '.css', '.cjs', '.js'}:
            continue
        text = path.read_text(encoding='utf-8')
        new = PATTERN.sub(lambda m: '#' + HEX[m.group(1).lower()], text)
        new = RGB.sub('rgba(58, 54, 240,', new)
        if new != text:
            path.write_text(new, encoding='utf-8')
