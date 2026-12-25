// 契機の判定と分岐の経路が、記録した結果(expected.json)から変わっていないかを確かめる。
//   実行:            node --test tests/flow.test.mjs
//   仕様を変えたとき: UPDATE=1 node --test tests/flow.test.mjs で記録し直し、差分を確認する
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const expectedUrl = new URL('./expected.json', import.meta.url);

// index.html の <script> から、画面を使わない部分だけを切り出して読み込む
function between(start, end) {
  const a = html.indexOf(start), b = html.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `index.html に目印がありません: ${start} 〜 ${end}`);
  return html.slice(a, b);
}
const app = new Function(`
  var cond, choice, reach, onE, outs = {};
  ${between('var NODES=', 'var condOpen')}
  ${between('var QS=', 'var condsEl=')}
  ${between('function isBranch(', 'var BRANCHES=')}
  ${between('function compute(){', 'function toggle(')}
  NODES.forEach(function(n){ outs[n.id] = []; });
  EDGES.forEach(function(e){ outs[e[0]].push(e); });
  return {
    NODES, EDGES, QS,
    triggers(c) { cond = c; return { list: trig().map(t => [t.id, t.st, t.label || '', t.note]), summary: aSub() }; },
    route(ch) { choice = ch; compute(); return { nodes: Object.keys(reach).sort(), edges: Object.keys(onE).sort(), steps: seq() }; },
  };
`)();

// すべての組み合わせ(未選択を含む)
function combos(keys, valuesOf) {
  return keys.reduce((list, k) => list.flatMap(o =>
    [null, ...valuesOf(k)].map(v => (v === null ? { ...o } : { ...o, [k]: v }))), [{}]);
}

function snapshot() {
  const triggers = {};
  const qKeys = app.QS.map(q => q.k);
  for (const c of combos(qKeys, k => app.QS.find(q => q.k === k).opts.map(o => o[0]))) {
    const full = Object.fromEntries(qKeys.map(k => [k, c[k] ?? null]));
    triggers[qKeys.map(k => full[k] ?? '-').join('/')] = app.triggers(full);
  }
  const targets = id => app.EDGES.filter(e => e[0] === id).map(e => e[1]);
  const branches = app.NODES.map(n => n.id).filter(id => targets(id).length > 1);
  const routes = {};
  for (const ch of combos(branches, targets)) {
    routes[branches.map(b => ch[b] ?? '-').join('/')] = app.route(ch);
  }
  return { triggers, routes };
}

const actual = snapshot();
if (process.env.UPDATE) {
  const lines = o => Object.entries(o).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n');
  writeFileSync(expectedUrl, `{\n"triggers": {\n${lines(actual.triggers)}\n},\n"routes": {\n${lines(actual.routes)}\n}\n}\n`);
}
const expected = JSON.parse(readFileSync(expectedUrl, 'utf8'));

test('契機の判定(法3条・4条・5条・14条)', () => assert.deepEqual(actual.triggers, expected.triggers));
test('分岐を選んだときの経路', () => assert.deepEqual(actual.routes, expected.routes));

test('線の行き先と法令・書類のデータがそろっている', () => {
  const ids = new Set(app.NODES.map(n => n.id));
  for (const e of app.EDGES) assert.ok(ids.has(e[0]) && ids.has(e[1]), `存在しない箱: ${e[0]} → ${e[1]}`);
  for (const n of app.NODES) assert.ok(Array.isArray(n.laws) && Array.isArray(n.docs), `laws/docs がない: ${n.id}`);
});
