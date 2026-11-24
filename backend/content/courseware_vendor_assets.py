"""Recognize exact, locally vendored runtime bytes; never trust package claims."""
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re

REGISTRY = json.loads(Path(__file__).with_suffix('.v1.json').read_text(encoding='utf-8'))
_SCRIPT = re.compile(r'(<script\b(?P<attrs>[^>]*)>)(?P<body>[\s\S]*?)(</script\s*>)', re.I)


class _Attributes(HTMLParser):
    def handle_starttag(self, tag, attrs):
        self.attrs = attrs


def without_registered_vendor_bodies(text, *, registry=REGISTRY):
    """Exclude only a known script's exact bytes from authored-media scanning.

    The library contains built-in fallback texture URLs and documentation links.
    All lesson configuration, other scripts, attributes and media remain scanned.
    """
    if 'data-mira-vendor' not in text:
        return text
    known = {item['id']: item for item in registry['items']}

    def replace(match):
        parser = _Attributes(); parser.feed('<script' + match['attrs'] + '>')
        attrs = parser.attrs
        if not any(key == 'data-mira-vendor' for key, _ in attrs):
            return match.group()
        values = dict(attrs)
        if len(attrs) != 2 or set(values) != {'data-mira-vendor', 'data-sha256'}:
            raise ValueError('vendor_script_invalid')
        entry = known.get(values['data-mira-vendor'])
        raw = match['body'].encode('utf-8')
        if (entry is None or values['data-sha256'] != entry['sha256']
                or len(raw) != entry['byteSize'] or sha256(raw).hexdigest() != entry['sha256']):
            raise ValueError('vendor_script_invalid')
        return match.group(1) + match.group(4)

    return _SCRIPT.sub(replace, text)
