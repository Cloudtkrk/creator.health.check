import assert from 'node:assert/strict';
import test from 'node:test';
import { checkSane, compute, filterByRoster, periods, shortName, toDataTxt } from './trend-calc.js';

test('periods: 月初・前月・直近7日・その前の7日', () => {
  const p = periods('2026-12-19');
  assert.deepEqual(p.dec, ['2026-12-01', '2026-12-20']);
  assert.deepEqual(p.nov, ['2026-11-01', '2026-12-01']);
  assert.deepEqual(p.w1, ['2026-12-13', '2026-12-20']);
  assert.deepEqual(p.w0, ['2026-12-06', '2026-12-13']);
  assert.equal(p.elapsed, 19);
  assert.equal(p.prevDays, 30);
  assert.equal(p.label, '12/1〜12/19');
});

test('periods: 月初（1日）でも前月は丸ごと、1月は前年12月', () => {
  const p = periods('2027-01-01');
  assert.deepEqual(p.dec, ['2027-01-01', '2027-01-02']);
  assert.deepEqual(p.nov, ['2026-12-01', '2027-01-01']);
  assert.equal(p.prevDays, 31);
  assert.deepEqual(p.w0, ['2026-12-19', '2026-12-26']);
});

test('shortName: かっこの宣伝文と区切り文字を外す', () => {
  assert.equal(shortName('【公式】糸糸[いとし]のタオル ミニバスタオル 速乾性'), '糸糸のタオル ミニバスタオル 速乾性');
  assert.ok(!shortName('A|B｜C').includes('|'));
  assert.ok(shortName('あ'.repeat(100)).length <= 28);
});

const mk = (n) => Array.from({ length: n }, (_, i) => [`c${i % 20}`, `v${i}`, 60000 + i, 10, 10000, i < 5 ? '2026-12-03' : '2026-11-10']);
test('compute: クリエイター別と商品別の集計', () => {
  const V = { dec: mk(120), nov: mk(120), w1: mk(30), w0: mk(30) };
  const prRows = V.dec.map(([a, id, g, o, , t], i) => [a, id, `p${i % 25}`, `商品${i % 25}`, g, o, t]);
  const PR = { dec: prRows, w1: prRows.slice(0, 30), w0: prRows.slice(0, 30) };
  const r = compute({ V, PR }, '2026-12-19');
  assert.equal(r.A.length, 20);
  assert.ok(r.A[0].dec >= r.A[1].dec, '売上の多い順');
  assert.equal(r.B.length, 25);
  assert.ok(r.B[0].g >= r.B[1].g);
  assert.deepEqual(checkSane({ V, PR }, r), []);
  const txt = toDataTxt(r, '2026-12-19');
  assert.match(txt, /^##META\navail\|2026-12-19\nelapsed\|19\nprevDays\|30\nperiod\|12\/1〜12\/19\n##A\n/);
  assert.ok(txt.includes('##B\n') && txt.includes('##TV\n'));
});

test('checkSane: 取れた数が少なすぎれば問題として返す', () => {
  const r = { A: [], B: [] };
  assert.equal(checkSane({ V: { dec: [] }, PR: { dec: [] } }, r).length, 4);
});

test('filterByRoster: 名簿にいない人を外し、売上の多い順に返す', () => {
  const V = { dec: [['A', 'v1', 100, 1, 1, '2026-12-01'], ['gone1', 'v2', 500, 1, 1, '2026-12-01'], ['gone2', 'v3', 900, 1, 1, '2026-12-01']], nov: [['gone1', 'v9', 1, 1, 1, '2026-11-01']] };
  const PR = { dec: [['gone1', 'v2', 'p', 'n', 500, 1, '2026-12-01'], ['a', 'v1', 'p', 'n', 100, 1, '2026-12-01']] };
  const r = filterByRoster({ V, PR }, new Set(['a']));
  assert.deepEqual(r.removed, ['gone2', 'gone1']);
  assert.equal(r.data.V.dec.length, 1); // 'A' は名簿の 'a' と大文字小文字を区別せず残る
  assert.equal(r.data.PR.dec.length, 1);
  assert.equal(r.data.V.nov.length, 0);
});
