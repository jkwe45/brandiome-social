#!/usr/bin/env python3
"""Puts the Brandiome name into user-visible upstream strings.

Safe to run again after merging an upstream release, review the diff afterwards.
"""
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
BRAND = 'Brandiome Social'
LOCALES = ROOT / 'libraries/react-shared-libraries/src/translation/locales'

# Claims about the Postiz company. The screens that showed them are changed or
# hidden, so these values are never rendered and keep their original wording.
UNUSED_KEYS = {
    'join_10000_entrepreneurs_who_use_postiz',
    'billing_postiz_grow_social',
    'billing_entrepreneurs_count',
}
# The upstream CLI and its skill keep their own names
NAMES = re.compile(
    r'(?<![\w./@:#])(?:Postiz|Gitroom)(?!\w|-agent|-app|\.com| CLI| skill)',
    re.ASCII,
)
# The name as some translations spell it in their own script
TRANSLITERATIONS = ['পোস্টিজ', 'פוסטיז', 'জিটরুম', 'গিটরুম', 'جيت روم']
UPSTREAM_REPOSITORY = 'https://github.com/gitroomhq/postiz-app'
SOURCE_URL = 'https://github.com/jkwe45/brandiome-social/tree/brandiome'


def brand(value):
    value = value.replace(UPSTREAM_REPOSITORY, SOURCE_URL)
    value = value.replace('#Postiz', '#BrandiomeSocial')
    for spelling in TRANSLITERATIONS:
        value = value.replace(spelling, BRAND)
    return NAMES.sub(BRAND, value)


for path in sorted(LOCALES.glob('*/translation.json')):
    text = path.read_text(encoding='utf-8')
    for key, value in json.loads(text).items():
        if key in UNUSED_KEYS or not isinstance(value, str):
            continue
        branded = brand(value)
        if branded == value:
            continue
        # Edit the line in place so the rest of the file stays byte-identical
        prefix = json.dumps(key, ensure_ascii=False) + ': '
        for escaped in (False, True):
            old = prefix + json.dumps(value, ensure_ascii=escaped)
            if old in text:
                text = text.replace(
                    old, prefix + json.dumps(branded, ensure_ascii=escaped)
                )
                break
        else:
            raise SystemExit(f'{path}: cannot find the line of {key}')
    path.write_text(text, encoding='utf-8')
