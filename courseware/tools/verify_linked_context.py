"""V3 bounded, non-executing context for verified cue and quiz-reading links.

V2 remains frozen. Configuration excerpts below are literal authored expressions,
not evaluated JavaScript, runtime mechanics, or evidence of a played demo.
"""
from copy import deepcopy
from hashlib import sha256
from html.parser import HTMLParser
import re

from courseware.tools import verify_playback_context as v2

SCHEMA = 'mira.courseware.playback-review-context.v3'
_TOKEN = re.compile(r'''(?P<space>\s+)|(?P<comment>//[^\n]*|/\*[\s\S]*?\*/)|(?P<string>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(?P<id>[A-Za-z_$][\w$]*)|(?P<other>.)''')
_UNSAFE = {'eval', 'Function', 'fetch', 'XMLHttpRequest', 'require', 'import', 'process', 'document', 'window', 'globalThis', 'localStorage', 'sessionStorage'}


class _Scripts(HTMLParser):
    def __init__(self):
        super().__init__()
        self.active, self.blocks = False, []

    def handle_starttag(self, tag, attrs):
        if tag == 'script':
            attrs = dict(attrs)
            self.active = 'src' not in attrs and attrs.get('type', '') in ('', 'text/javascript', 'application/javascript')

    def handle_endtag(self, tag):
        if tag == 'script':
            self.active = False

    def handle_data(self, data):
        if self.active:
            self.blocks.append(data)


def _tokens(source):
    return [(m.group(), m.start(), m.end(), m.lastgroup) for m in _TOKEN.finditer(source)
            if m.lastgroup not in ('space', 'comment')]


def _end(tokens, start):
    pairs = {'(': ')', '[': ']', '{': '}'}
    stack = []
    for i in range(start, len(tokens)):
        value = tokens[i][0]
        if value in pairs:
            stack.append(pairs[value])
        elif value in (')', ']', '}'):
            if not stack or stack.pop() != value:
                raise ValueError('unbalanced static configuration')
            if not stack:
                return i
    raise ValueError('incomplete static configuration')


def _excerpt(source):
    tokens, declarations, calls = _tokens(source), {}, []
    depth = 0
    for i, token in enumerate(tokens):
        value = token[0]
        if depth == 0 and value in ('const', 'let') and i + 3 < len(tokens):
            if tokens[i + 1][3] == 'id' and tokens[i + 2][0] == '=':
                j, stack = i + 3, []
                while j < len(tokens):
                    ch = tokens[j][0]
                    if ch == ';' and not stack:
                        break
                    if ch in ('(', '[', '{'):
                        stack.append(ch)
                    elif ch in (')', ']', '}'):
                        if not stack:
                            break
                        stack.pop()
                    j += 1
                if j < len(tokens) and tokens[j][0] == ';':
                    declarations[tokens[i + 1][0]] = (i + 3, j)
        # Only literal entry-point calls; no resolving aliases or executing code.
        if (depth == 0 and [t[0] for t in tokens[i:i + 4]] == ['K', '.', 'gameTemplates', '.']
                and i + 5 < len(tokens) and tokens[i + 4][3] == 'id' and tokens[i + 5][0] == '('):
            last = _end(tokens, i + 5)
            calls.append((tokens[i + 4][0], i + 6, last))
        if depth == 0 and value == 'MiraPhaser' and i + 1 < len(tokens) and tokens[i + 1][0] == '(':
            last = _end(tokens, i + 1)
            calls.append(('MiraPhaser', i + 2, last))
        if value == '{':
            depth += 1
        elif value == '}':
            depth -= 1
    result = []
    for entry, start, stop in calls:
        pending, used = [(start, stop)], {}
        while pending:
            begin, end = pending.pop()
            segment = tokens[begin:end]
            identifiers = {t[0] for t in segment if t[3] == 'id'}
            if identifiers & _UNSAFE or any(t[3] == 'string' and t[0].startswith('`') and '${' in t[0] for t in segment):
                raise ValueError('dynamic configuration requires separate evidence')
            for name in identifiers & declarations.keys():
                if name not in used:
                    used[name] = declarations[name]
                    pending.append(declarations[name])
        def literal(bounds):
            a, b = bounds
            return source[tokens[a][1]:tokens[b - 1][2]] if a < b else ''
        result.append({'entryPoint': entry, 'sourceScriptSha256': sha256(source.encode()).hexdigest(),
                       'configurationExpression': literal((start, stop)),
                       'dependencyDeclarations': [{'name': name, 'expression': literal(bounds)}
                                                  for name, bounds in sorted(used.items())]})
    return result


def game_configuration(html):
    parser = _Scripts()
    parser.feed(html)
    try:
        entries = [entry for block in parser.blocks for entry in _excerpt(block)]
    except ValueError as exc:
        return {'status': 'unavailable', 'reason': str(exc), 'executionStatus': 'not_executed'}
    return {'status': 'literal_authored_expressions' if entries else 'unavailable',
            'entryPoints': entries, 'executionStatus': 'not_executed',
            'limitation': 'Expressions are quoted, never evaluated; they do not establish template behavior or actual playback.'}


def scenes(body):
    result = v2.scenes(body)
    for scene, original in zip(result, body.get('scenes', [])):
        scene['schemaVersion'] = SCHEMA
        if scene['type'] == 'interactive':
            scene['screen']['authoredGameConfiguration'] = game_configuration(original.get('content', {}).get('html', ''))
            if any('demoRecording' in action for action in original.get('actions', [])):
                scene['demoRecordingContract'] = {
                    'status': 'declared_contract',
                    'executionStatus': 'not_observed',
                    'description': ('The action binds a registered same-classroom recording by SHA-256. '
                                    'The declared sequence waits for its natural ended event before releasing '
                                    'the first demoAction, then waits for the demonstration result before '
                                    'the following narration. Actual images and playback require separate verification.'),
                }
    return result


def _question(body, number, action_id):
    scene = body['scenes'][number - 1]
    if scene.get('type') != 'quiz':
        return None
    actions = [a for a in scene.get('actions', []) if a.get('id') == action_id and a.get('type') == 'speech']
    if len(actions) != 1:
        return None
    text = actions[0].get('text')
    questions = scene.get('content', {}).get('questions', [])
    matches = [q for q in questions if isinstance(text, str) and text and q.get('question') == text]
    if len(matches) != 1 or sum(q.get('id') == matches[0].get('id') for q in questions) != 1:
        return None
    q = matches[0]
    # Strict allowlist, deliberately excludes answer, analysis, hasAnswer and audio payloads.
    safe = {key: deepcopy(q[key]) for key in ('id', 'type', 'question', 'skill', 'visual') if key in q}
    safe['options'] = [{key: deepcopy(option[key]) for key in ('value', 'label') if key in option}
                       for option in q.get('options', [])]
    safe['optionVisuals'] = {option['value']: deepcopy(q.get('optionVisuals', {})[option['value']])
                             for option in safe['options'] if option.get('value') in q.get('optionVisuals', {})}
    # Visuals are themselves restricted: no hidden arbitrary question fields.
    for visual in [safe.get('visual'), *safe['optionVisuals'].values()]:
        if isinstance(visual, dict):
            for key in list(visual):
                if key not in ('kind', 'src', 'alt', 'count'):
                    del visual[key]
    return {'matchPolicy': 'unique_same_scene_exact_question_text', 'question': safe}


def speech_context(ordered, number, action_id, body):
    context = v2.speech_context(ordered, number, action_id)
    context['schemaVersion'] = SCHEMA
    current = ordered[number - 1]
    targets = {r['targetSceneNumber'] for r in current['cueSpeechReferences']
               if r['sourceSceneNumber'] == number and r['speechId'] == action_id}
    context['linkedGameScenes'] = [v2.without_visuals(ordered[n - 1]) for n in sorted(targets)
                                   if n != number and n != number - 1]
    context['associatedQuestion'] = _question(body, number, action_id)
    return context


def speech_visuals(ordered, number, action_id, body):
    visuals = list(v2.speech_visuals(ordered, number))
    context = speech_context(ordered, number, action_id, body)
    for target in context['linkedGameScenes']:
        visuals.extend(ordered[target['scene'] - 1]['visuals'])
    linked = context['associatedQuestion']
    if linked:
        q = linked['question']
        if q.get('visual'):
            visuals.append(('question ' + q['id'], q['visual']))
        for value, visual in q['optionVisuals'].items():
            visuals.append(('question ' + q['id'] + ' option ' + value, visual))
    return visuals
