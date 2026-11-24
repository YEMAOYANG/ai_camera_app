"""Build self-contained, locally vendored Phaser widgets from lesson game data.

The classroom contract remains K.game. No CDN, paid call or backend change is
needed. games.json owns lesson quantities, registered assets and recorded cues.
"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re

KIT = Path(__file__).resolve().parents[1] / 'kit' / 'phaser_preview'


def widget_source(spec, images, *, kit=KIT):
    if spec.get('mode') not in ('ferry', 'arc') or not 3 <= len(spec.get('levels', [])) <= 5:
        raise ValueError('A supported mode and three to five levels are required')
    spec = json.loads(json.dumps(spec))
    for key, registered in spec.get('assets', {}).items():
        if registered not in images:
            raise ValueError('Unregistered image: ' + str(registered))
        spec['assets'][key] = '__IMG:' + registered + '__'
    package = kit / 'node_modules' / 'phaser'
    if json.loads((package / 'package.json').read_text())['version'] != '4.2.1':
        raise ValueError('Install the pinned Phaser dependency with npm ci')
    vendor = (package / 'dist' / 'phaser.min.js').read_text()
    rules = (kit / 'model.mjs').read_text()
    exports = re.findall(r'export function (\w+)\(', rules)
    rules = '(function(){' + rules.replace('export function ', 'function ') + '\nwindow.MiraMath={' + ','.join(exports) + '};})();'
    script = (rules + '\n' + (kit / 'native.js').read_text()
              + '\nMiraPhaser(' + json.dumps(spec, ensure_ascii=False) + ');')
    # Existing classroom harnesses insert before </body>. Keep vendor strings
    # from looking like document boundaries while preserving their JS value.
    script = re.sub(r'</(script|body)', lambda m: '<\\/' + m[1], script, flags=re.I)
    vendor = re.sub(r'</(script|body)', lambda m: '<\\/' + m[1], vendor, flags=re.I)
    arrow = lambda path: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="' + path + '"/></svg>'
    if spec['mode'] == 'ferry':
        controls = ''.join('<button type="button" data-phaser-direction="' + key + '" aria-label="' + label + '">' + arrow(path) + '</button>' for key, label, path in [
            ('left', '向左', 'M45 12 23 32l22 20 M23 32h34'), ('up', '向上', 'M12 44 32 22l20 22 M32 22v34'),
            ('down', '向下', 'M12 20 32 42l20-22 M32 8v34'), ('right', '向右', 'M20 12 42 32 20 52 M8 32h34')])
        action = '放回'
    else:
        controls = '<button type="button" data-phaser-adjust="-1" aria-label="落点向左">' + arrow('M46 12 24 32l22 20') + '</button><button type="button" data-phaser-adjust="1" aria-label="落点向右">' + arrow('M18 12 40 32 18 52') + '</button>'
        action = '送出'
    action_icon = arrow('M18 22h24a12 12 0 0 1 0 24H30 M18 22l12-12 M18 22l12 12') if spec['mode'] == 'ferry' else arrow('M10 48 54 10 40 54 30 34 10 48 M30 34 54 10')
    vendor_digest = sha256(vendor.encode()).hexdigest()
    html = ('<script data-mira-vendor="phaser-4.2.1" data-sha256="' + vendor_digest + '">' + vendor + '</script><div id="phaser-anchors"><div id="phaser-goal"></div><div id="phaser-origin"></div><div id="phaser-target"></div></div>'
            '<div id="phaser-controls" class="phaser-controls">' + controls + '</div><button type="button" class="phaser-action" data-phaser-action aria-label="' + action + '">' + action_icon + '<span>' + action + '</span></button>')
    return html, (kit / 'native.css').read_text(), script, sha256(vendor.encode()).hexdigest()


def bundle(lesson, *, kit=KIT):
    lesson = Path(lesson)
    manuscript = json.loads((lesson / 'lesson.json').read_text())
    games = json.loads((lesson / 'games.json').read_text())
    pages = lesson / 'pages'; pages.mkdir(exist_ok=True)
    digests = {}
    for key, spec in games.items():
        if not re.fullmatch(r'[a-z0-9-]+', key):
            raise ValueError('Invalid page key')
        html, css, script, vendor_digest = widget_source(spec, manuscript['images'], kit=kit)
        for ext, source in [('html', html), ('css', css), ('js', script)]:
            file = pages / f'{key}.{ext}'; file.write_text(source, encoding='utf-8')
            digests[file.name] = sha256(source.encode()).hexdigest()
    lock = {'schemaVersion': 'mira.phaser.widget-build.v1', 'engine': 'phaser', 'version': '4.2.1',
            'engineSha256': vendor_digest, 'sourceUrl': 'https://github.com/phaserjs/phaser/tree/v4.2.1',
            'license': 'MIT', 'runtimeSourceSha256': sha256((kit / 'native.js').read_bytes()).hexdigest(),
            'rulesSha256': sha256((kit / 'model.mjs').read_bytes()).hexdigest(), 'pages': digests}
    (lesson / 'phaser-build.json').write_text(json.dumps(lock, indent=2) + '\n')
    return lock


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--lesson', required=True)
    args = parser.parse_args()
    result = bundle(args.lesson)
    print(f"Phaser {result['version']}: {len(result['pages']) // 3} self-contained widgets")


if __name__ == '__main__':
    main()
