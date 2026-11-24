"""Pure extraction and safe build-file lookup for a Next HTML asset audit.

No requests or hashes are made here. Callers still GET each returned URL and
compare the response body with the returned build file. ``build_dir`` is .next.
"""
from html.parser import HTMLParser
from pathlib import Path
import re
from urllib.parse import unquote_to_bytes, urljoin, urlsplit


_BAD_ESCAPE = re.compile(r'%(?![0-9a-fA-F]{2})')
_ENCODED_SEPARATOR = re.compile(r'%(?:2f|5c)', re.I)
_ESCAPE = re.compile(r'%[0-9a-fA-F]{2}')
_EXTENSIONS = {'.js', '.mjs', '.css'}
_PREFIX = '/_next/static/'


def _split(value):
    if not isinstance(value, str) or not value or any(ord(c) <= 32 or ord(c) == 127 for c in value) or '\\' in value:
        raise ValueError('Invalid static asset URL')
    try:
        result = urlsplit(value)
        # Accessing port validates malformed/out-of-range ports too.
        result.port
    except ValueError as error:
        raise ValueError('Invalid static asset URL') from error
    if result.username is not None or result.password is not None:
        raise ValueError('Static asset URL must not contain credentials')
    return result


def _origin(parts):
    if parts.scheme.lower() not in ('http', 'https') or not parts.hostname or '%' in parts.hostname:
        raise ValueError('A valid HTTP(S) document origin is required')
    port = parts.port if parts.port is not None else (443 if parts.scheme.lower() == 'https' else 80)
    return parts.scheme.lower(), parts.hostname.lower(), port


def _decode_path(path):
    if _BAD_ESCAPE.search(path) or _ENCODED_SEPARATOR.search(path):
        raise ValueError('Invalid escape or encoded path separator')
    try:
        decoded = unquote_to_bytes(path).decode('utf-8', errors='strict')
    except UnicodeError as error:
        raise ValueError('Invalid UTF-8 in static asset path') from error
    if '\\' in decoded or any(ord(c) < 32 or ord(c) == 127 for c in decoded) or _ESCAPE.search(decoded):
        raise ValueError('Unsafe or multiply encoded static asset path')
    # A leading ./ is ordinary URL relativity. Dot segments within the asset
    # path, including encoded ones, must not disappear inside urljoin().
    checked = decoded
    while checked.startswith('./'):
        checked = checked[2:]
    if any(part in ('.', '..') for part in checked.split('/')):
        raise ValueError('Static asset path traversal')
    return decoded


def _asset_url(reference, document_url):
    document = _split(document_url)
    origin = _origin(document)
    raw = _split(reference)
    _decode_path(raw.path)
    absolute = urljoin(document_url, reference)
    target = _split(absolute)
    if _origin(target) != origin:
        raise ValueError('Static asset URL has an external origin')
    path = _decode_path(target.path)
    if not path.startswith(_PREFIX):
        raise ValueError('Static asset URL is outside /_next/static/')
    relative = path[len(_PREFIX):]
    if not relative or any(not part for part in relative.split('/')) or Path(relative).suffix.lower() not in _EXTENSIONS:
        raise ValueError('Invalid JS/CSS static asset path')
    # Keep query/fragment in the fetch URL; they never become disk filenames.
    return absolute, relative


class _Assets(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.references = []

    def handle_starttag(self, tag, attrs):
        if tag == 'base' and any(key == 'href' for key, _ in attrs):
            raise ValueError('An HTML base URL must be resolved explicitly by the caller')
        field = 'src' if tag == 'script' else 'href' if tag == 'link' else None
        if field is None:
            return
        values = [value for key, value in attrs if key == field]
        if len(values) > 1:
            raise ValueError('Ambiguous duplicate static asset attribute')
        if not values:
            return
        value = values[0]
        if not isinstance(value, str) or not value:
            raise ValueError('Empty static asset attribute')
        if tag == 'script':
            self.references.append(value)
        else:
            properties = dict(attrs)
            rel = (properties.get('rel') or '').lower().split()
            # Fonts, icons, and image preloads are outside the JS/CSS audit.
            if ('stylesheet' in rel or 'modulepreload' in rel or properties.get('as') == 'script'
                    or Path(urlsplit(value).path).suffix.lower() in _EXTENSIONS):
                self.references.append(value)

    handle_startendtag = handle_starttag


def extract_next_static_urls(html, document_url):
    """Return unique same-origin script/link JS-CSS URLs in document order."""
    if not isinstance(html, str):
        raise TypeError('HTML must be decoded text')
    _origin(_split(document_url))
    parser = _Assets()
    parser.feed(html)
    parser.close()
    return tuple(dict.fromkeys(_asset_url(value, document_url)[0] for value in parser.references))


def resolve_next_static_asset(url, document_url, build_dir):
    """Map one asset URL to an existing file safely contained in .next/static."""
    _, relative = _asset_url(url, document_url)
    root = Path(build_dir).resolve(strict=True)
    if not root.is_dir():
        raise ValueError('Next build root is not a directory')
    static = (root / 'static').resolve(strict=True)
    candidate = (static / relative).resolve(strict=True)
    if not static.is_relative_to(root) or not candidate.is_relative_to(static) or not candidate.is_file():
        raise ValueError('Static asset escapes the build directory or is not a file')
    return candidate
