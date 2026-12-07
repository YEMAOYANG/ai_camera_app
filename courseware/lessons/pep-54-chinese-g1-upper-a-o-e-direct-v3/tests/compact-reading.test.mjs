import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function page(name) {
  const read = (revision, file) => readFileSync(new URL(
    revision === 3 ? '../pages/' + file : '../../pep-54-chinese-g1-upper-a-o-e-direct-v2/pages/' + file,
    import.meta.url), 'utf8');
  const activity = { draw() {}, update() {}, reset() {} };
  const configFor = (script) => {
    let factoryInput;
    const template = config => { factoryInput = config; return { ...activity }; };
    const context = vm.createContext({ K: {
      ready() {}, game(instance) {
        assert.equal(instance.update, activity.update);
        assert.equal(instance.reset, activity.reset);
      },
      gameTemplates: { wordBubbles: template, listenDelivery: template },
    } });
    vm.runInContext(script, context);
    return { config: JSON.parse(JSON.stringify(factoryInput)), context };
  };
  const current = configFor(read(3, name + '.js'));
  assert.deepEqual(current.config, configFor(read(2, name + '.js')).config);
  const css = read(3, name + '.css');
  assert.match(css, /pointer-events:\s*none/);
  assert.match(css, /width:\s*48px/);
  assert.match(css, /height:\s*48px/);
  return current;
}
function evaluate(context, expression) {
  return JSON.parse(vm.runInContext('JSON.stringify(' + expression + ')', context));
}

test('mouth rail preserves every visible card and follows the active round', () => {
  const { context } = page('hear-vowel');
  const [choices, result] = evaluate(context,
    "readingRows({ round: 0, t: 0, caught: null }, config.levels[1])");
  assert.deepEqual(choices.map(x => x.src), ['__IMG:mouth-o__', '__IMG:mouth-a__', '__IMG:mouth-e__']);
  assert.deepEqual(result, []);
  const [next, earned] = evaluate(context,
    "readingRows({ round: 1, t: 0, caught: { x: 878, token: 'e-natural' } }, config.levels[1])");
  assert.deepEqual(next.map(x => x.src), ['__IMG:mouth-e__', '__IMG:mouth-o__', '__IMG:mouth-a__']);
  assert.equal(earned[0].src, '__IMG:mouth-e__');
});

test('delivery rail shows all equal-style markers in left-to-right board order', () => {
  const { context } = page('deliver-tone');
  const [recipients, routes] = evaluate(context, `readingRows({
    recipients: new Map(config.levels[2].drop), goods: new Map(config.levels[2].pickup),
  })`);
  assert.deepEqual(recipients.map(x => x.src), ['__IMG:cloud-station__', '__IMG:balloon-station__', '__IMG:kite-station__']);
  assert.deepEqual(routes.map(x => x.src), ['__IMG:tone-dip__', '__IMG:tone-flat__', '__IMG:tone-fall__']);
  assert.ok([...recipients, ...routes].every(x => !x.earned));
});
