"""Static reader for a bounded subset of authored game configuration.

Only values needed to identify a real factory and its narration are
interpreted. Rendering code and JavaScript itself are never executed.
"""
from dataclasses import dataclass
import json
import math
import re


_NAME = re.compile(r'[A-Za-z_$][A-Za-z0-9_$]*\Z')
_TOKEN = re.compile(
    r"""\s+|//[^\r\n]*|/\*[\s\S]*?\*/|"(?:[^"\\\r\n]|\\.)*"|'(?:[^'\\\r\n]|\\.)*'"""
    r'|(?:0|[1-9]\d*)(?:\.\d+)?|\.\d+|[A-Za-z_$][A-Za-z0-9_$]*'
    r'|\.\.\.|===|!==|==|!=|>=|<=|=>|\+\+|--|[+*/%-]=|[\s\S]')
_SAFE_STRING = re.compile(r"""['"]([^'"\\\r\n]*)['"]\Z""")
_FORBIDDEN_NAMES = {'__proto__', 'constructor', 'prototype', 'eval', 'Function'}
_GLOBALS = {'K', 'Array', 'Object'}
_LIMIT = 64


def _tokens(script):
    if len(script) > 4 * 1024 * 1024:
        raise ValueError('Compiled configuration exceeds the static reader limit')
    tokens = []
    for match in _TOKEN.finditer(script):
        value = match[0]
        if value.isspace() or value.startswith(('//', '/*')):
            continue
        tokens.append(value)
        if len(tokens) > 12000:
            raise ValueError('Too many compiled configuration tokens')
    return tokens


def _literal(token):
    if token[:1] in ("'", '"'):
        if not _SAFE_STRING.fullmatch(token):
            raise ValueError('Unsupported escape in compiled configuration string')
        return token[1:-1]
    if token[:1] == '.' and token[1:].isdigit():
        token = '0' + token
    try:
        value = json.loads(token)
    except ValueError as exc:
        raise ValueError('Unsupported compiled literal') from exc
    if value is None or type(value) in (bool, int) or type(value) is float and math.isfinite(value):
        return value
    raise ValueError('Unsupported compiled literal')


class _Parser:
    def __init__(self, tokens):
        self.tokens = tokens
        self.index = 0

    def peek(self):
        return self.tokens[self.index] if self.index < len(self.tokens) else ''

    def take(self, expected=None):
        token = self.peek()
        if not token or expected is not None and token != expected:
            raise ValueError('Unsupported compiled configuration syntax')
        self.index += 1
        return token

    def accept(self, token):
        if self.peek() == token:
            self.index += 1
            return True
        return False

    def name(self):
        token = self.take()
        if not _NAME.fullmatch(token) or token in _FORBIDDEN_NAMES:
            raise ValueError('Unsafe compiled configuration binding')
        return token

    def items(self, closing, parse):
        results = []
        while not self.accept(closing):
            results.append(parse())
            if len(results) > _LIMIT:
                raise ValueError('Too many items in compiled configuration')
            if not self.accept(','):
                self.take(closing)
                break
        return tuple(results)

    def balanced(self, opening, closing):
        start = self.index
        self.take(opening)
        depth = 1
        while depth:
            token = self.take()
            depth += (token == opening) - (token == closing)
        return self.tokens[start + 1:self.index - 1]

    def params(self):
        if self.accept('{'):
            return self.items('}', self.name)
        return self.name()

    def expression(self, depth=0):
        if depth > 30:
            raise ValueError('Compiled configuration nesting is too deep')
        child = lambda: self.expression(depth + 1)
        value = self.postfix(depth)
        if self.accept('+'):
            value = ('add', value, self.postfix(depth))
        if self.accept('==='):
            value = ('equal', value, child())
        return value

    def postfix(self, depth):
        child = lambda: self.expression(depth + 1)
        value = self.primary(depth)
        links = 0
        while self.peek() in ('.', '[', '('):
            links += 1
            if links > 30:
                raise ValueError('Too many compiled member accesses')
            if self.accept('.'):
                value = ('get', value, ('value', self.name()))
            elif self.accept('['):
                value = ('get', value, child())
                self.take(']')
            else:
                self.take('(')
                value = ('call', value, self.items(')', child))
        return value

    def primary(self, depth):
        child = lambda: self.expression(depth + 1)
        token = self.peek()
        if self.accept('('):
            start = self.index - 1
            self.index = start
            self.balanced('(', ')')
            arrow = self.peek() == '=>'
            self.index = start + 1
            if arrow:
                params = self.items(')', self.params)
                self.take('=>')
                return ('lambda', params, child())
            value = child()
            self.take(')')
            return value
        if self.accept('['):
            return ('array', self.items(']', child))
        if self.accept('{'):
            def field():
                if self.accept('...'):
                    return (None, child())
                raw = self.take()
                key = str(_literal(raw)) if raw[:1] in ("'", '"') or raw.isdecimal() else raw
                if key in _FORBIDDEN_NAMES or not key or not (_NAME.fullmatch(key) or key.isdecimal()):
                    raise ValueError('Unsafe compiled object key')
                return (key, child() if self.accept(':') else ('name', key))
            return ('object', self.items('}', field))
        if self.accept('-'):
            value = _literal(self.take())
            if type(value) not in (int, float):
                raise ValueError('Compiled negative number must be literal')
            return ('value', -value)
        if token in ('true', 'false', 'null') or token[:1] in ("'", '"', '.') or token[:1].isdigit():
            return ('value', _literal(self.take()))
        name = self.name()
        return ('lambda', (name,), child()) if self.accept('=>') else ('name', name)


@dataclass
class _Closure:
    params: tuple
    body: tuple
    scope: dict


def _own(value, key):
    if (type(value) is dict and type(key) is str and key not in _FORBIDDEN_NAMES and key in value
            or type(value) is tuple and type(key) is int and 0 <= key < len(value)):
        return value[key]
    raise ValueError('Unknown compiled own property or index')


def _object(pairs):
    result = {}
    for key, value in pairs:
        if type(key) not in (str, int):
            raise ValueError('Invalid compiled object key')
        key = str(key)
        if key in result or key in _FORBIDDEN_NAMES or len(result) >= _LIMIT:
            raise ValueError('Duplicate or unsafe compiled object key')
        result[key] = value
    return result


def _insert(scope, name, value):
    if name in scope or name in _GLOBALS:
        raise ValueError('Duplicate or reserved compiled binding')
    scope[name] = value


class _Interpreter:
    def __init__(self):
        self.remaining = 20000
        self.call_depth = 0

    def call(self, fn, args):
        if type(fn) is not _Closure or not 0 < len(fn.params) <= len(args):
            raise ValueError('Unsupported compiled helper call')
        bound = {}
        for param, value in zip(fn.params, args):
            if type(param) is tuple:
                for member in param:
                    _insert(bound, member, _own(value, member))
            else:
                _insert(bound, param, value)
        self.call_depth += 1
        if self.call_depth > 30:
            raise ValueError('Compiled helper recursion is outside the static subset')
        try:
            return self.read(fn.body, {**fn.scope, **bound})
        finally:
            self.call_depth -= 1

    def read(self, expr, scope):
        self.remaining -= 1
        if self.remaining < 0:
            raise ValueError('Compiled expression evaluation bound exceeded')
        tag, first, *rest = expr
        value = lambda node: self.read(node, scope)
        if tag == 'value':
            return first
        if tag == 'name':
            return _own(scope, first)
        if tag == 'lambda':
            return _Closure(first, rest[0], dict(scope))
        if tag == 'array':
            return tuple(map(value, first))
        if tag == 'object':
            pairs = []
            for key, item in first:
                resolved = value(item)
                if key is None:
                    if type(resolved) is not dict:
                        raise ValueError('Compiled spread must have a static object source')
                    pairs.extend(resolved.items())
                else:
                    pairs.append((key, resolved))
            return _object(pairs)
        if tag == 'get':
            return _own(value(first), value(rest[0]))
        if tag in ('add', 'equal'):
            a, b = value(first), value(rest[0])
            if tag == 'equal' and type(a) in (str, int, bool, float) and type(b) in (str, int, bool, float):
                return type(a) is type(b) and a == b
            if tag == 'add' and type(a) is int and type(b) is int:
                return a + b
            if tag == 'add' and type(a) is str and type(b) in (str, int) and len(a) + len(str(b)) <= 256:
                return a + str(b)
            raise ValueError('Unsupported compiled operator operands')
        if tag != 'call':
            raise ValueError('Unsupported compiled expression')
        args = tuple(map(value, rest[0]))
        if first == ('get', ('name', 'Array'), ('value', 'from')) and len(args) == 2:
            size = _own(args[0], 'length')
            if set(args[0]) != {'length'} or type(size) is not int or not 0 <= size <= _LIMIT:
                raise ValueError('Invalid compiled Array.from length')
            return tuple(self.call(args[1], (None, index)) for index in range(size))
        if first == ('get', ('name', 'Object'), ('value', 'fromEntries')) and len(args) == 1:
            if type(args[0]) is not tuple or any(type(row) is not tuple or len(row) != 2 for row in args[0]):
                raise ValueError('Invalid compiled Object.fromEntries')
            return _object(args[0])
        if first[0] == 'get' and first[2] == ('value', 'map') and len(args) == 1:
            items = value(first[1])
            if type(items) is not tuple:
                raise ValueError('Compiled map needs a static array')
            return tuple(self.call(args[0], (item, index)) for index, item in enumerate(items))
        if first[0] == 'name':
            return self.call(value(first), args)
        raise ValueError('Arbitrary calls are outside the compiled configuration subset')


_DRAW_ESCAPE_NAMES = _GLOBALS | _FORBIDDEN_NAMES | {
    'globalThis', 'window', 'self', 'this', 'arguments', 'Reflect', 'Proxy', 'import',
    'defaultView', 'ownerDocument', 'parent', 'contentWindow', 'postMessage', 'getOwnPropertyDescriptor',
}
_WRITES = {'=', '+=', '-=', '*=', '/=', '%=', '++', '--'}
_VISUAL_WRITES = {'id', 'hidden', 'width', 'height', 'fillStyle', 'strokeStyle', 'lineWidth',
                  'font', 'textAlign', 'textBaseline'}
_MUTATING_METHODS = {'set', 'delete', 'push', 'pop', 'shift', 'unshift', 'splice', 'reverse',
                     'fill', 'copyWithin', 'start', 'win', 'reset', 'dispatchEvent'}


def _draw_factory(tokens, start):
    parser = _Parser(tokens)
    parser.index = start
    try:
        parser.balanced('(', ')')
        parser.take('=>')
        parser.take('(')
        parser.balanced('{', '}')
        parser.take(')')
        return parser.peek() == ';'
    except ValueError:
        return False


def _audit_draw(tokens, protected, allowed_locals=(), *, visual_parameter=None, strict_sum_draw=False, symbolic_draw=False, falling_draw=False):
    """Validate only isolation of the downstream draw override, without running it."""
    scopes = [dict.fromkeys(allowed_locals)]
    if visual_parameter is not None:
        scopes[0][visual_parameter] = 'visual'
    def role(name):
        return next((scope[name] for scope in reversed(scopes) if name in scope), None)
    for i, token in enumerate(tokens):
        if falling_draw:
            if token in {'document', 'let', 'var', 'function', 'new', 'delete'}:
                raise ValueError('Unsupported statement in falling-tile painter')
            if token in _WRITES and tokens[i - 2:i - 1] != ['.'] and not (
                    token == '=' and tokens[i - 2:i - 1] in (['const'], [','])):
                raise ValueError('Non-local write in falling-tile painter')
        if symbolic_draw and token in _WRITES and tokens[i - 2:i - 1] != ['.']:
            declared = (token == '=' and tokens[i - 2:i - 1] in (['const'], ['let']))
            increment = (token == '++' and any(tokens[j:j + 3] == ['let', tokens[i - 1], '=']
                                                for j in range(i)))
            if not declared and not increment:
                raise ValueError('Non-local write in compiled symbolic visual draw')
        if strict_sum_draw and (token in {'document', 'new', 'delete', 'let', 'var', 'function', '=>'}
                or token in _WRITES and tokens[i - 2:i - 1] != ['.']
                and not (token == '=' and (tokens[i - 2:i - 1] == ['const']
                                          or tokens[i - 1:i] == ['}']))):
            raise ValueError('Unsupported statement in compiled sum visual draw')
        if visual_parameter is not None and token == '(' and i:
            callee = tokens[i - 1]
            falling_calls = {'at', 'entries', 'find', 'strokeText', 'beginPath', 'moveTo', 'lineTo'} if falling_draw else set()
            if _NAME.fullmatch(callee) and callee not in falling_calls and callee not in {
                    'if', 'for', 'String', 'floor', 'isInteger', 'rr', 'circle', 'text', 'fill', 'stroke', 'fillText'
            } and callee not in allowed_locals and role(callee) not in {'factory', 'draw-local'}:
                raise ValueError('Unsupported call in compiled visual draw')
            if callee in {']', ')', '?.'} and not (falling_draw and callee == ')' and tokens[i + 1:i + 2] == [')']):
                raise ValueError('Unsupported computed call in compiled visual draw')
            if i > 2 and tokens[i - 2] == '.' and not (
                    callee in {'rr', 'circle', 'text'} and tokens[i - 5:i - 2] == ['K', '.', 'draw']
                    or callee == 'floor' and tokens[i - 3] == 'Math'
                    or callee == 'isInteger' and tokens[i - 3] == 'Number'
                    or callee in {'fill', 'stroke', 'fillText'} and role(tokens[i - 3]) == 'visual'
                    or falling_draw and (callee in {'at', 'entries', 'find'}
                       or callee in {'strokeText', 'beginPath', 'moveTo', 'lineTo'} and tokens[i - 3] == visual_parameter)):
                raise ValueError('Unsupported method in compiled visual draw')
        if token.startswith(("'", '"')):
            if token[1:-1] in _DRAW_ESCAPE_NAMES:
                raise ValueError('Dynamic global reference in compiled draw')
            continue
        if falling_draw and token == 'K' and tokens[i + 1:i + 3] == ['.', 'FONT']:
            continue
        if (visual_parameter is not None and token == 'K'
                and tokens[i + 1:i + 4] == ['.', 'draw', '.']
                and tokens[i + 4:i + 5] in (['rr'], ['circle'], ['text'])
                and tokens[i + 5:i + 8] == ['(', visual_parameter, ',']
                and role(visual_parameter) == 'visual'):
            continue
        if (token in _DRAW_ESCAPE_NAMES or token in {'\\', '`'}
                or token == 'top' and tokens[i - 1:i] != ['.'] and not any('top' in scope for scope in scopes)):
            raise ValueError('Dynamic global reference in compiled draw')
        if token == '[' and i and (_NAME.fullmatch(tokens[i - 1]) or tokens[i - 1] in (']', ')')) \
                and tokens[i - 1] != 'return':
            subscript = _Parser(tokens)
            subscript.index = i
            if any(item.startswith(("'", '"')) for item in subscript.balanced('[', ']')):
                raise ValueError('Dynamic computed property in compiled draw')
        if token == 'document':
            operation = tokens[i + 1:i + 4]
            if (operation != ['.', 'getElementById', '(']
                    and tokens[i + 1:i + 6] not in (['.', 'createElement', '(', "'canvas'", ')'],
                                                    ['.', 'createElement', '(', '"canvas"', ')'],
                                                    ['.', 'body', '.', 'append', '('])):
                raise ValueError('Unsupported document operation in compiled draw')
        if (token in _MUTATING_METHODS and tokens[i - 1:i] == ['.'] and tokens[i + 1:i + 2] == ['(']
                and not (token == 'fill' and role(tokens[i - 2]) == 'visual')):
            raise ValueError('Compiled draw calls a mutable gameplay operation')
        if token in {'const', 'let'} and i + 1 < len(tokens) and _NAME.fullmatch(tokens[i + 1]):
            name = tokens[i + 1]
            scopes[-1][name] = None
            if tokens[i + 2:i + 7] in (['=', 'document', '.', 'getElementById', '('],
                                       ['=', 'document', '.', 'createElement', '(']):
                scopes[-1][name] = 'visual'
            elif len(tokens[i + 2:i + 7]) == 5 and tokens[i + 2] == '=':
                if role(tokens[i + 3]) == 'visual' and tokens[i + 4:i + 7] == ['.', 'getContext', '(']:
                    scopes[-1][name] = 'visual'
                elif role(tokens[i + 3]) == 'factory' and tokens[i + 4] == '(':
                    scopes[-1][name] = 'fresh'
                elif tokens[i + 3] == '(' and _draw_factory(tokens, i + 3):
                    scopes[-1][name] = 'factory'
                elif visual_parameter is not None and tokens[i + 3] == '(':
                    arrow = _Parser(tokens)
                    arrow.index = i + 3
                    args = arrow.balanced('(', ')')
                    if arrow.peek() == '=>' and name not in args:
                        scopes[-1][name] = 'draw-local'
        if token in protected and not any(token in scope for scope in scopes) and not (
                falling_draw and token == 'board' and tokens[i - 1:i] == ['.']):
            raise ValueError('Compiled draw references a protected configuration binding')
        if token in _WRITES:
            if tokens[i - 1:i] == [']']:
                raise ValueError('Computed write in compiled draw')
            if i >= 3 and tokens[i - 2] == '.':
                receiver, prop = tokens[i - 3], tokens[i - 1]
                if not (role(receiver) == 'visual' and (prop in _VISUAL_WRITES or falling_draw and prop == 'lineJoin')
                        or role(receiver) == 'fresh' and prop in {'x', 'y'}):
                    raise ValueError('Non-render property write in compiled draw')
            if i >= 2 and role(tokens[i - 1]) in {'visual', 'factory', 'fresh'} and tokens[i - 2] not in {'const', 'let', '.'}:
                if tokens[i + 1:i + 5] != ['document', '.', 'createElement', '(']:
                    raise ValueError('Compiled draw replaces an isolated render binding')
        if token == '{':
            scopes.append({})
        elif token == '}':
            scopes.pop()


# The stock proof can admit this bounded, pure visual helper. Identifiers and
# numeric drawing constants are matched by type, never evaluated as JavaScript.
_GLYPH_RENDERER = _tokens("""
(V, X, Y, S, W, ST = 0) => {
  C.save();
  C.font = WEIGHT + S + PX + K.FONT;
  C.textAlign = "center";
  C.textBaseline = "middle";
  C.fillStyle = C.strokeStyle = INK;
  C.lineJoin = "round";
  C.translate(X, Y);
  const G = [...String(V)];
  const A = G.map(B => C.measureText(B).width);
  const T = A.reduce((U, J) => U + J, 0);
  C.scale(Math.min(1, W / T), 1);
  let L = -T / 2;
  G.forEach((B, I) => {
    const J = A[I];
    const D = L + J / 2;
    if (B === GLYPH) {
      const P = Math.min(J * N0, S * N1);
      C.beginPath();
      C.moveTo(D - P, -S * N2);
      C.lineTo(D + S * N3, -S * N4);
      C.lineTo(D + S * N3, S * N5);
      C.moveTo(D - P, S * N5);
      C.lineTo(D + P, S * N5);
      C.lineCap = "round";
      C.lineWidth = S * N6;
      C.stroke();
    } else {
      if (ST > 0) {
        C.lineWidth = ST;
        C.strokeText(B, D, 0);
      }
      C.fillText(B, D, 0);
    }
    L += J;
  });
  C.restore();
}
""")
_GLYPH_NAMES = set("V X Y S W ST G A B T U J L I D P".split())


def _audit_glyph_renderer(draw, canvas, protected):
    # Remove only the fully matched body for the separate, existing caller
    # audit. Retain the declaration and call sites with their actual names.
    for start in range(len(draw) - 3):
        if draw[start] != 'const' or draw[start + 2:start + 4] != ['=', '(']:
            continue
        name = draw[start + 1]
        end = start + 3 + len(_GLYPH_RENDERER)
        if draw[end:end + 1] != [';']:
            continue
        parts = {'C': canvas}
        for literal, actual in zip(_GLYPH_RENDERER, draw[start + 3:end]):
            if literal in parts:
                if parts[literal] != actual:
                    break
            elif literal in _GLYPH_NAMES:
                if not _NAME.fullmatch(actual) or actual in protected or actual in parts.values() or actual == name:
                    break
                parts[literal] = actual
            elif literal in {'WEIGHT', 'PX', 'INK', 'GLYPH'}:
                if not actual.startswith(('"', "'")):
                    break
                value = _literal(actual)
                if not (literal == 'WEIGHT' and re.fullmatch(r'[1-9][0-9]{2} ', value)
                        or literal == 'PX' and value == 'px '
                        or literal == 'INK' and re.fullmatch(r'#[0-9a-fA-F]{6}', value)
                        or literal == 'GLYPH' and len(value) == 1 and value.isprintable()):
                    break
                parts[literal] = actual
            elif re.fullmatch(r'N[0-6]', literal):
                if not re.fullmatch(r'(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)', actual) or not 0 < float(actual) <= 1:
                    break
                parts[literal] = actual
            elif literal.startswith('"'):
                if not actual.startswith(('"', "'")) or _literal(literal) != _literal(actual):
                    break
            elif literal != actual:
                break
        else:
            offset = draw.index('{', start + 3, end)
            default = draw.index('=', start + 4, offset)
            return draw[:default] + draw[default + 2:offset + 1] + draw[end - 1:], {name: _literal(parts['INK'])[1:].lower()}
    return draw, {}


def _symbolic_card_paint(draw, engine, canvas, glyph_renderers):
    """Recognize one literal rounded card and its centered public target value."""
    source = ' '.join(draw)
    name = r'[A-Za-z_$][A-Za-z0-9_$]*'
    literal_color = r"""['"]#([0-9a-fA-F]{6})['"]"""
    canvas = re.escape(canvas)
    engine = re.escape(engine)
    world = re.search(
        fr'const (?P<data>{name}) = {engine} \. data ; const (?P<world>{name}) = (?P=data) \? \. w ;',
        source)
    if world is None:
        return None
    helper = re.search(
        fr'const (?P<f>{name}) = \( (?P<x>{name}) , (?P<y>{name}) , (?P<w>{name}) , (?P<h>{name}) \) => \{{ '
        fr'K \. draw \. rr \( {canvas} , (?P=x) , (?P=y) , (?P=w) , (?P=h) , [0-9]+ \) ; '
        fr'{canvas} \. fillStyle = {literal_color} ; {canvas} \. fill \( \) ; '
        fr'{canvas} \. strokeStyle = {literal_color} ; {canvas} \. lineWidth = [1-9][0-9]* ; '
        fr'{canvas} \. stroke \( \) ; \}} ;',
        source)
    if helper is None:
        return None
    fill, ink = helper.groups()[-2:]
    panel, state = map(re.escape, (helper['f'], world['world']))
    panel_shape = (fr'for \( const (?P<t>{name}) of {state} \. targets \) \{{ if \( (?P=t) \. used \) continue ; '
                   fr'{panel} \( (?P=t) \. x - (\d+) , (\d+) , (\d+) , (\d+) \) ; ')
    painter = (fr'K \. draw \. text \( {canvas} , String \( (?P=t) \. value \) , (?P=t) \. x , '
               fr'(\d+) , (\d+) , {literal_color} \) ; \}}')
    targets = [(match, match.groups()[-1].lower()) for match in re.finditer(panel_shape + painter, source)]
    for helper_name, color in glyph_renderers.items():
        call = (fr'{re.escape(helper_name)} \( (?P=t) \. value , (?P=t) \. x , (\d+) , (\d+) , '
                fr'[1-9]\d* , \d+ \) ; \}}')
        targets.extend((match, color) for match in re.finditer(panel_shape + call, source))
    if len(targets) != 1:
        return None
    target, number_ink = targets[0]
    dx, top, width, height, center, font = map(int, target.groups()[1:7])
    if not (2 * dx == width and 0 < width <= 200 and 0 < height <= 128 and center == 229
            and 2 * (center - top) == height and font > 0 and fill.lower() != ink.lower()
            and number_ink == ink.lower()):
        return None
    return {'width': width, 'height': height,
            'fill': list(bytes.fromhex(fill)), 'ink': list(bytes.fromhex(ink))}


def _finish_falling_tiles(parser, name, protected):
    """Bind optional visual setup and a read-only draw around the original factory."""
    if parser.accept('const'):
        alias = parser.name()
        for token in ('=', name, '.', 'setup', ';', name, '.', 'setup', '='):
            parser.take(token)
        engine = parser.name()
        for token in ('=>', '{', alias, '(', engine, ')', ';', engine, '.', 'follow', '('):
            parser.take(token)
        selector = _literal(parser.take())
        if type(selector) is not str or not re.fullmatch(r'#[A-Za-z][\w-]*', selector):
            raise ValueError('Invalid falling-tile visual setup target')
        for token in (',', '(', ')', '=>', '('):
            parser.take(token)
        geometry = _Interpreter().read(parser.expression(), {})
        if (type(geometry) is not dict or set(geometry) != {'x', 'y', 'w', 'h'}
                or not all(type(value) in (int, float) for value in geometry.values())
                or min(geometry['w'], geometry['h']) <= 0):
            raise ValueError('Invalid falling-tile visual setup bounds')
        for token in (')', ')', ';', '}', ';', 'const'):
            parser.take(token)
        labels = parser.name()
        parser.take('=')
        text = _Interpreter().read(parser.expression(), {})
        if type(text) is not dict or any(type(value) is not str for value in text.values()):
            raise ValueError('Invalid falling-tile visual labels')
        parser.take(';')
        parser.take('const')
        stock = parser.name()
        for token in ('=', name, '.', 'draw', ';', name, '.', 'draw', '=', '('):
            parser.take(token)
        engine = parser.name()
        parser.take(',')
        canvas = parser.name()
        for token in (')', '=>'):
            parser.take(token)
        if len({alias, labels, stock, engine, canvas}) != 5 or {alias, labels, stock, engine, canvas} & protected:
            raise ValueError('Falling-tile painter shadows its source')
        draw = parser.balanced('{', '}')
        forward = [stock, '(', engine, ',', canvas, ')', ';']
        if draw[:len(forward)] != forward or any(token == stock and draw[index - 1] != '.'
                for index, token in enumerate(draw) if index >= len(forward)):
            raise ValueError('Falling-tile painter must draw stock exactly once')
        draw_body, _ = _audit_glyph_renderer(draw[len(forward):], canvas, protected | {alias, labels, stock, engine})
        _audit_draw(draw_body, protected | {alias}, visual_parameter=canvas, falling_draw=True)
        parser.take(';')
    for token in ('K', '.', 'game', '(', name, ')', ';'):
        parser.take(token)
    if parser.peek():
        raise ValueError('Script continues after falling-tile binding')


def _finish_game(parser, name, protected, *, allow_visual_setup=False, allow_sum_draw=False, allow_symbolic_draw=False):
    while parser.peek() == 'function':
        parser.take('function')
        fn = parser.name()
        params = parser.balanced('(', ')')
        if fn in protected or set(params) & protected:
            raise ValueError('Compiled draw shadows a protected binding')
        if allow_symbolic_draw:
            raise ValueError('Unsupported function before symbolic game drawing')
        _audit_draw(parser.balanced('{', '}'), protected)
    renderer_locals = set()
    if parser.accept('let'):
        while True:
            local = parser.name()
            if local in protected or local in renderer_locals:
                raise ValueError('Compiled draw shadows a protected binding')
            renderer_locals.add(local)
            parser.take('=')
            _literal(parser.take())
            if not parser.accept(','):
                parser.take(';')
                break
    labels = None
    card_paint = None
    if allow_symbolic_draw and parser.tokens[parser.index:parser.index + 1] == ['const'] and parser.tokens[parser.index + 3:parser.index + 4] == ['{']:
        parser.take('const')
        labels = parser.name()
        if labels in protected or labels in renderer_locals:
            raise ValueError('Visual labels shadow compiled configuration')
        parser.take('=')
        parser.take('{')
        values = {}
        while parser.peek() != '}':
            key = _literal(parser.take())
            parser.take(':')
            value = _literal(parser.take())
            if (type(key) is not str or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]{0,17}', key)
                    or key in _FORBIDDEN_NAMES or key in values or type(value) is not str):
                raise ValueError('Invalid static visual labels')
            values[key] = value
            if not parser.accept(','):
                break
        parser.take('}')
        parser.take(';')
    if parser.accept('const'):
        alias = parser.name()
        if alias in protected or alias in renderer_locals:
            raise ValueError('Compiled draw alias shadows a protected binding')
        for token in ('=', name, '.'):
            parser.take(token)
        visual_setup = allow_visual_setup and parser.accept('setup')
        if visual_setup:
            setup_alias = alias
            split_visual_setup = allow_symbolic_draw and parser.accept(';')
            if not split_visual_setup:
                parser.take(',')
                alias = parser.name()
                if alias in protected or alias in renderer_locals or alias == setup_alias:
                    raise ValueError('Compiled draw alias shadows a protected binding')
                for token in ('=', name, '.', 'draw', ';'):
                    parser.take(token)
            for token in (name, '.', 'setup', '='):
                parser.take(token)
            context = parser.name()
            if context in protected or context in ({setup_alias, labels} if split_visual_setup else {alias, setup_alias}):
                raise ValueError('Invalid visual setup context')
            for token in ('=>', '{', setup_alias, '(', context, ')', ';', context, '.', 'follow', '('):
                parser.take(token)
            selector = _literal(parser.take())
            if not isinstance(selector, str) or not re.fullmatch(r'#[A-Za-z][\w-]*', selector):
                raise ValueError('Invalid visual setup follow target')
            for token in (',', '(', ')', '=>', '('):
                parser.take(token)
            geometry = _Interpreter().read(parser.expression(), {})
            if (type(geometry) is not dict or set(geometry) != {'x', 'y', 'w', 'h'}
                    or any(type(value) not in (int, float) for value in geometry.values())
                    or geometry['w'] <= 0 or geometry['h'] <= 0):
                raise ValueError('Invalid visual setup follow rectangle')
            for token in (')', ')', ';', '}', ';'):
                parser.take(token)
            if split_visual_setup:
                parser.take('const')
                alias = parser.name()
                if alias in protected or alias in renderer_locals or alias in {setup_alias, labels}:
                    raise ValueError('Compiled draw alias shadows a protected binding')
                for token in ('=', name, '.', 'draw', ';'):
                    parser.take(token)
        else:
            parser.take('draw')
            parser.take(';')
        for token in (name, '.', 'draw', '='):
            parser.take(token)
        named_draw = allow_sum_draw and parser.accept('function')
        if named_draw:
            draw_name = parser.name()
            if draw_name in protected or draw_name == alias:
                raise ValueError('Compiled draw shadows its stock alias')
        params = parser.balanced('(', ')')
        if set(params) & protected:
            raise ValueError('Compiled draw shadows a protected binding')
        audited_draw = visual_setup or allow_sum_draw
        if audited_draw and (len(params) != 3 or params[1] != ',' or not all(
                _NAME.fullmatch(param) for param in params[::2]) or params[0] == params[2]
                or alias in params or labels in params or visual_setup and setup_alias in params):
            raise ValueError('Invalid visual draw parameters')
        if not named_draw:
            parser.take('=>')
        if parser.peek() == '{':
            draw = parser.balanced('{', '}')
            if audited_draw:
                forward = [alias, '(', *params, ')', ';']
                if draw[:len(forward)] != forward or any(
                        token == alias and draw[index - 1:index] != ['.']
                        for index, token in enumerate(draw) if index >= len(forward)):
                    raise ValueError('Compiled visual draw changes stock draw forwarding')
            if labels is not None:
                for index, token in enumerate(draw):
                    if token != labels:
                        continue
                    # The literal object may only supply a visual label by public queue index.
                    if not (draw[index - 1:index] == ['='] and draw[index + 1:index + 8:2] == ['[', '[', ']', ';']
                            and _NAME.fullmatch(draw[index + 2]) and _NAME.fullmatch(draw[index + 4])
                            and draw[index + 6] == ']'):
                        raise ValueError('Static visual labels escape their indexed read')
            draw, glyph_renderers = (_audit_glyph_renderer(draw, params[2], protected | {alias, labels, params[0]})
                                     if allow_symbolic_draw and audited_draw else (draw, {}))
            _audit_draw(draw, protected | ({setup_alias} if visual_setup else set()),
                        renderer_locals | {alias}, visual_parameter=params[2] if audited_draw else None, strict_sum_draw=allow_sum_draw, symbolic_draw=allow_symbolic_draw)
            if allow_symbolic_draw and audited_draw:
                card_paint = _symbolic_card_paint(draw, params[0], params[2], glyph_renderers)
        else:
            parser.take(alias)
            if parser.balanced('(', ')') != params:
                raise ValueError('Compiled draw forwarding arguments changed')
        parser.take(';')
    for token in ('K', '.', 'game', '(', name, ')', ';'):
        parser.take(token)
    if parser.peek():
        raise ValueError('Additional code follows the compiled game binding')
    return card_paint


@dataclass(frozen=True)
class CompiledGameConfig:
    template: str
    configuration: dict
    symbolic_card_paint: dict | None = None

    def roles(self):
        levels, cues = _own(self.configuration, 'levels'), _own(self.configuration, 'cues')
        if type(levels) is not tuple or type(cues) is not tuple or not 2 <= len(levels) == len(cues) <= _LIMIT:
            raise ValueError('Compiled narration does not cover every level')
        if self.configuration.get('voiceLead') is not True or self.configuration.get('stepVoiceLead') is not True:
            raise ValueError('Mapped narration requires original level and step voice lead')
        result = []
        for level, cue in zip(levels, cues):
            goal, steps, praise = (_own(cue, key) for key in ('goal', 'steps', 'praise'))
            if type(level) is not dict:
                raise ValueError('Compiled level must be a static object')
            sequence = level.get('queue', level.get('rounds'))
            if (type(steps) is not tuple or not steps or any(type(value) is not str for value in (goal, praise, *steps))
                    or praise in (goal, *steps) or sequence is not None and
                    (type(sequence) is not tuple or len(steps) != len(sequence))):
                raise ValueError('Invalid compiled narration roles')
            result.append({'goal': goal, 'steps': list(steps), 'praise': praise})
        return result

    def marble_levels(self, *, allow_literal_pairs=False, allow_literal_sum=False):
        """Expose stock numeric match levels required by the aim operator."""
        if self.template != 'magnetMarbles':
            return None
        result = []
        for level in _own(self.configuration, 'levels'):
            matcher = level.get('matches')
            queue, targets = (_own(level, key) for key in ('queue', 'targets'))
            symbolic = (allow_literal_pairs and 'pairs' in level and 'matches' not in level
                        and 'total' not in level and level.get('listenOnly') is True
                        and type(queue) is tuple and bool(queue)
                        and all(type(value) is str and re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]{0,17}', value)
                                for value in queue))
            if (type(queue) is not tuple or not queue
                    or not symbolic and any(type(value) is not int for value in queue)
                    or type(targets) is not tuple or len(targets) < len(queue)):
                raise ValueError('Aimed configuration needs original numeric queue equality')
            values = [_own(target, 'value') for target in targets]
            positions = [_own(target, 'x') for target in targets]
            pairs = level.get('pairs')
            total = level.get('total')
            sum_rule = allow_literal_sum and 'matches' not in level and 'pairs' not in level and 'total' in level
            if symbolic:
                equality = (type(pairs) is tuple and 1 <= len(queue) <= 7 and len(queue) <= len(values) <= 8
                            and len(pairs) == len(queue) == len(set(queue))
                            and all(type(pair) is tuple and len(pair) == 2 and type(pair[0]) is str
                                    and type(pair[1]) is int and abs(pair[1]) <= 2**53 - 1 for pair in pairs)
                            and {pair[0] for pair in pairs} == set(queue)
                            and len({pair[1] for pair in pairs}) == len(pairs)
                            and all(type(value) is int and abs(value) <= 2**53 - 1 for value in values)
                            and len(set(values)) == len(values) and all(pair[1] in values for pair in pairs)
                            and all(type(x) in (int, float) and 225 <= x <= 1055 for x in positions)
                            and len(set(positions)) == len(positions))
            elif sum_rule:
                integers = [total, *queue, *values]
                equality = (all(type(value) is int and abs(value) <= (2**53 - 1) // 2 for value in integers)
                            and len(set(values)) == len(values) and len(set(queue)) == len(queue)
                            and all(total - value in values for value in queue)
                            and all(type(x) in (int, float) and math.isfinite(x) for x in positions)
                            and len(set(positions)) == len(positions))
            elif 'pairs' in level:
                equality = (allow_literal_pairs and 'matches' not in level and type(pairs) is tuple
                            and len(pairs) == len(queue) == len(set(queue))
                            and all(type(pair) is tuple and len(pair) == 2
                                    and all(type(value) is int for value in pair) and pair[0] == pair[1]
                                    for pair in pairs)
                            and {pair[0] for pair in pairs} == set(queue)
                            and all(type(value) is int for value in values)
                            and len(set(values)) == len(values) and set(queue) <= set(values)
                            and all(type(x) in (int, float) and math.isfinite(x) for x in positions)
                            and len(set(positions)) == len(positions))
            else:
                equality = (type(matcher) is _Closure and len(matcher.params) == 2
                            and all(type(param) is str for param in matcher.params)
                            and len(set(matcher.params)) == 2
                            and matcher.body == ('equal', ('name', matcher.params[0]), ('name', matcher.params[1]))
                            and _own(level, 'listenOnly') is True)
            if not equality:
                raise ValueError('Aimed configuration needs original numeric queue equality')
            result.append({'queue': list(queue), 'targets': [
                {'value': value, 'x': x} for value, x in zip(values, positions)],
                **{key: _own(level, key) for key in ('speed', 'drift')},
                'width': _own(level, 'targetWidth'), 'height': _own(level, 'targetHeight'),
                **({'total': total} if sum_rule else {}),
                **({'symbolicPairs': [list(pair) for pair in pairs]} if symbolic else {}),
                **({'symbolicCardPaint': self.symbolic_card_paint}
                   if symbolic and self.symbolic_card_paint and level['drift'] == 0
                   and self.symbolic_card_paint['width'] <= level['targetWidth']
                   and self.symbolic_card_paint['height'] <= level['targetHeight'] else {})})
        return result


def read_compiled_game(script, *, allow_visual_setup=False, allow_sum_draw=False, allow_symbolic_draw=False,
                       allow_falling_tiles=False):
    """Read one author script's prefix and uniquely bind its invoked stock game factory."""
    parser = _Parser(_tokens(script))
    interpreter = _Interpreter()
    scope = {}
    ready = False
    while parser.peek() in ('const', 'K'):
        if parser.accept('K'):
            if ready:
                raise ValueError('Duplicate compiled classroom ready call')
            for token in ('.', 'ready', '('):
                parser.take(token)
            title = interpreter.read(parser.expression(), scope)
            if type(title) is not dict or any(type(value) is not str for value in title.values()):
                raise ValueError('Invalid compiled classroom ready labels')
            parser.take(')')
            parser.take(';')
            ready = True
            continue
        parser.take('const')
        name = parser.name()
        parser.take('=')
        if parser.tokens[parser.index:parser.index + 4] == ['K', '.', 'gameTemplates', '.']:
            if name in scope or name in _GLOBALS or not ready:
                raise ValueError('Invalid compiled game factory binding')
            parser.index += 4
            template = parser.name()
            parser.take('(')
            result = interpreter.read(parser.expression(), scope)
            parser.take(')')
            parser.take(';')
            if type(result) is not dict or type(result.get('levels')) is not tuple or type(result.get('cues')) is not tuple:
                raise ValueError('Compiled factory does not receive static levels and cues')
            if template == 'fallingTiles' and allow_falling_tiles:
                _finish_falling_tiles(parser, name, set(scope) | {name})
                return CompiledGameConfig(template, result)
            paint = _finish_game(parser, name, set(scope) | {name},
                         allow_visual_setup=allow_visual_setup and template == 'magnetMarbles',
                         allow_sum_draw=allow_sum_draw and template == 'magnetMarbles',
                         allow_symbolic_draw=allow_symbolic_draw and template == 'magnetMarbles')
            return CompiledGameConfig(template, result, paint)
        _insert(scope, name, interpreter.read(parser.expression(), scope))
        parser.take(';')
    raise ValueError('Compiled game factory was not uniquely invoked')
