// Inspect the configured fruit slot without evaluating lesson JavaScript.
const ts = require('../../student-web/node_modules/typescript');
const fs = require('node:fs');

const source = ts.createSourceFile('lesson.js', fs.readFileSync(0, 'utf8'),
  ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
if (source.parseDiagnostics.length) throw new Error('Could not parse the game configuration');
const constants = new Map(), identifiers = new Map(), orchardCalls = [];
const nameOf = node => ts.isIdentifier(node) || ts.isStringLiteral(node) ? node.text : undefined;

for (const statement of source.statements) {
  if (!ts.isVariableStatement(statement) || !(statement.declarationList.flags & ts.NodeFlags.Const)) continue;
  for (const declaration of statement.declarationList.declarations) {
    if (ts.isIdentifier(declaration.name)) constants.set(declaration.name.text, declaration.initializer);
  }
}
function visit(node) {
  if (ts.isIdentifier(node)) {
    if (!identifiers.has(node.text)) identifiers.set(node.text, []);
    identifiers.get(node.text).push(node);
  }
  if (ts.isPropertyAccessExpression(node) && node.name.text === 'gameTemplates'
      && ts.isIdentifier(node.expression) && node.expression.text === 'K') {
    const access = node.parent;
    if (!ts.isPropertyAccessExpression(access) || access.expression !== node)
      throw new Error('Game template access must use the direct named entry point');
    if (access.name.text === 'orchardCatch') {
      if (!ts.isCallExpression(access.parent) || access.parent.expression !== access
          || access.parent.arguments.length !== 1)
        throw new Error('orchardCatch must be called with a single directly bound configuration');
      orchardCalls.push(access.parent);
    }
  }
  if (ts.isElementAccessExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'K'
      && nameOf(node.argumentExpression) === 'gameTemplates')
    throw new Error('Game template access must use the direct named entry point');
  ts.forEachChild(node, visit);
}
visit(source);

function readsArtLeaf(node) {
  const leaf = [];
  while (ts.isPropertyAccessExpression(node.parent) && node.parent.expression === node) {
    node = node.parent;
    leaf.push(node.name.text);
  }
  if (!['art.backdrop', 'art.icons.fruit', 'backdrop', 'icons.fruit', 'fruit'].includes(leaf.join('.')))
    return false;
  const parent = node.parent;
  return !(ts.isBinaryExpression(parent) && parent.left === node
      && parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment
      && parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment)
    && !ts.isDeleteExpression(parent) && !ts.isPrefixUnaryExpression(parent)
    && !ts.isPostfixUnaryExpression(parent);
}

function value(node, remaining = constants.size) {
  if (!node) throw new Error('Missing orchardCatch art.icons.fruit illustration');
  if (!ts.isIdentifier(node)) return node;
  const uses = identifiers.get(node.text).filter(ref => ref !== node && !readsArtLeaf(ref));
  if (remaining === 0 || uses.length !== 1 || !ts.isVariableDeclaration(uses[0].parent)
      || uses[0].parent.name !== uses[0] || !constants.has(node.text))
    throw new Error('Orchard fruit configuration is not statically bound to an unshared const');
  return value(constants.get(node.text), remaining - 1);
}
function property(node, key) {
  const object = value(node);
  if (!ts.isObjectLiteralExpression(object)
      || object.properties.some(p => !p.name || ts.isComputedPropertyName(p.name)))
    throw new Error('Cannot prove the orchard fruit slot from a literal configuration');
  const matches = object.properties.filter(p => nameOf(p.name) === key);
  if (matches.length !== 1) throw new Error('Missing or ambiguous orchardCatch art.icons.fruit illustration');
  const match = matches[0];
  if (ts.isPropertyAssignment(match)) return match.initializer;
  if (ts.isShorthandPropertyAssignment(match)) return match.name;
  throw new Error('Orchard fruit slot must be a literal or const reference');
}
const fruitAssets = orchardCalls.map(call => {
  const fruit = value(property(property(property(call.arguments[0], 'art'), 'icons'), 'fruit'));
  const image = ts.isStringLiteral(fruit) && /^__IMG:([a-z0-9-]+)__$/.exec(fruit.text);
  if (!image) throw new Error('Orchard fruit requires a registered illustration rather than the fallback');
  return image[1];
});
console.log(JSON.stringify(fruitAssets));
