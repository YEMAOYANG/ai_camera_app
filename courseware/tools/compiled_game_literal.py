"""Read literal narration declarations from a bound, step-voiced game."""

import re

from courseware.tools.compiled_game_config import CompiledGameConfig, _Parser, _tokens


_STEP_LEAD = re.compile(r'\bstepVoiceLead\s*:\s*true\b')
_CUE = re.compile(r'[a-zA-Z0-9][a-zA-Z0-9_-]*\Z')
_WRITES = {'=', '+=', '-=', '*=', '/=', '%=', '++', '--'}


def _literal(tree, bindings):
    kind, *parts = tree
    if kind == 'value':
        return parts[0]
    if kind == 'name' and parts[0] in bindings:
        return bindings[parts[0]]
    if kind == 'array':
        return tuple(_literal(item, bindings) for item in parts[0])
    if kind == 'object':
        fields = parts[0]
        keys = [key for key, _ in fields]
        if None not in keys and len(set(keys)) == len(keys):
            return {key: _literal(value, bindings) for key, value in fields}
    raise ValueError('Step-voiced game configuration must use static literal bindings')


def _assert_game_binding(tokens, instance, configuration, references):
    terminal = ['K', '.', 'game', '(', instance, ')', ';']
    if tokens[-len(terminal):] != terminal:
        raise ValueError('Step-voiced game factory must be the actual final game')
    tokens = tokens[:-len(terminal)]
    for index, token in enumerate(tokens):
        if token in {'eval', 'Function', 'globalThis', 'constructor', '__proto__'}:
            raise ValueError('Dynamic execution cannot bind a step-voiced game')
        if tokens[index:index + 3] == ['K', '.', 'game']:
            raise ValueError('Ambiguous step-voiced game attachment')
        if token == instance:
            member = tokens[index + 1:index + 3]
            following = tokens[index + 3:index + 4]
            if member not in (['.', 'draw'], ['.', 'reset']) or following not in ([';'], ['=']):
                raise ValueError('Step-voiced game instance escapes its visual wrapper')
        if token == configuration:
            member = tokens[index + 1:index + 3]
            before = tokens[index - 1] if index else None
            if before in ('delete', 'const', 'let', 'var', '++', '--') or not (
                    member in (['.', 'title'], ['.', 'sub'])
                    and tokens[index + 3:index + 4] in ([','], ['}'])
                    or member == ['.', 'levels'] and
                    tokens[index + 3:index + 9] == ['[', 'level', ']', '.', 'facing', '===']):
                raise ValueError('Step-voiced configuration is used outside immutable visual reads')
        if token in references and token != configuration:
            raise ValueError('Literal binding is reused outside the step-voiced configuration')
        if token in _WRITES and tokens[index - 1:index] in ([configuration], [instance]):
            raise ValueError('Step-voiced configuration or instance is reassigned')


def _factory_bindings(tokens):
    depth = 0
    for index, token in enumerate(tokens):
        depth += (token in ('{', '(', '[')) - (token in ('}', ')', ']'))
        row = tokens[index:index + 12]
        if (depth == 0 and token == 'const' and len(row) == 12
                and row[2:7] == ['=', 'K', '.', 'gameTemplates', '.']
                and row[8] == '(' and row[10:12] == [')', ';']):
            yield index, index + 12, row[1], row[7], row[9]


def read_literal_game_roles(html):
    """Return statically bound level roles or None for another configuration form."""
    scripts = re.findall(r'<script(?:\s[^>]*)?>(.*?)</script>', html, re.DOTALL)
    if not scripts or not _STEP_LEAD.search(scripts[-1]):
        return None
    script = scripts[-1]
    tokens = _tokens(script)
    factories = list(_factory_bindings(tokens))
    if not factories:
        return None
    if len(factories) != 1:
        raise ValueError('Ambiguous step-voiced game factory')
    start, end, instance, template, name = factories[0]
    parser = _Parser(tokens)
    bindings = {}
    while parser.accept('const'):
        key = parser.name()
        parser.take('=')
        if key in bindings or key in ('K', instance):
            raise ValueError('Duplicate step-voiced literal binding')
        bindings[key] = _literal(parser.expression(), bindings)
        parser.take(';')
        if key == name:
            break
    configuration = bindings.get(name)
    if not isinstance(configuration, dict) or 'cues' not in configuration:
        raise ValueError('Step-voiced factory does not use its declared literal configuration')
    _assert_game_binding(tokens[parser.index:start] + tokens[end:], instance, name, bindings.keys())
    rows = CompiledGameConfig(template, configuration).roles()
    for row in rows:
        if any(not _CUE.fullmatch(cue) for cue in (row['goal'], row['praise'], *row['steps'])):
            raise ValueError('Invalid step-voiced game cue identifier')
    return rows
