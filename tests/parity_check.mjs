// Python版エンジンの出力と、JS移植版(web/js/engine.js)の出力を突き合わせる。
//   node tests/parity_check.mjs <fixtures.json> <python_output.json>
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const { analyze } = await import(resolve(here, '../web/js/engine.js'));

const fixtures = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const expected = JSON.parse(readFileSync(process.argv[3], 'utf8'));

const diffs = [];

function compare(path, a, b) {
  if (a === null || b === null || a === undefined || b === undefined) {
    if (a !== b) diffs.push(`${path}: python=${JSON.stringify(a)} js=${JSON.stringify(b)}`);
    return;
  }
  if (typeof a === 'number' && typeof b === 'number') {
    if (Math.abs(a - b) > 1e-6) diffs.push(`${path}: python=${a} js=${b}`);
    return;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) { diffs.push(`${path}: type mismatch`); return; }
    if (a.length !== b.length) { diffs.push(`${path}: length python=${a.length} js=${b.length}`); return; }
    a.forEach((item, index) => compare(`${path}[${index}]`, item, b[index]));
    return;
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    keys.forEach((key) => {
      if (!(key in a)) { diffs.push(`${path}.${key}: missing in python`); return; }
      if (!(key in b)) { diffs.push(`${path}.${key}: missing in js`); return; }
      compare(`${path}.${key}`, a[key], b[key]);
    });
    return;
  }
  if (a !== b) diffs.push(`${path}: python=${JSON.stringify(a)} js=${JSON.stringify(b)}`);
}

fixtures.forEach(({ name, state, today }) => {
  const actual = analyze(state, today);
  // records の内部表現(day/date)はJS側にのみ存在するため、公開されている解析結果のみ比較する
  compare(name, expected[name], actual);
});

if (diffs.length) {
  console.log(`❌ ${diffs.length} 件の差分:`);
  diffs.slice(0, 40).forEach((line) => console.log('  ' + line));
  process.exit(1);
}
console.log(`✅ ${fixtures.length} フィクスチャすべてで Python版と JS移植版の出力が一致`);
