// 画面確認用のダミー data.json を作る（実際の売上やクリエイター名は入れない）。
// 使い方: node make-dummy-data.mjs   → 同じフォルダに data.json を書く（data.json は .gitignore 済み）
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const int = (a, b) => Math.floor(a + rnd() * (b - a + 1));
const avail = '2026-12-20', el = 20;
const p2 = (n) => String(n).padStart(2, '0');
const creators = [], lives = [], products = [];
for (let i = 1; i <= 40; i++) {
  const a = `dummy_creator_${p2(i)}`;
  const base = Math.round(3000 / i ** 0.8) + int(0, 30); // 当月売上（千円）
  const stop = i % 13 === 0; // 今月まだ配信なし
  const n = stop ? 0 : int(2, 14);
  const my = [];
  let left = stop ? 0 : base;
  for (let j = 0; j < n; j++) {
    const g = j === n - 1 ? left : Math.round(left * (i % 7 === 0 && j === 0 ? 0.6 : rnd() * 0.5));
    left -= g;
    const h = int(10, 40) / 10, v = int(2, 60), o = Math.max(1, Math.round(g / int(2, 5)));
    my.push({ day: int(1, el), s: `${p2(int(10, 23))}:${rnd() < 0.5 ? '00' : '30'}`, h, g, o, v, t: `ダミー配信タイトル ${i}-${j + 1}` });
  }
  my.sort((x, y) => y.g - x.g);
  const cur = my.reduce((s, x) => s + x.g, 0);
  const inW = (lo, hi) => my.filter((x) => x.day >= lo && x.day <= hi);
  const w1 = inW(14, 20), w0 = inW(7, 13);
  const same = Math.round(base * (0.4 + rnd() * 1.6)), prev = Math.round(same * (1.3 + rnd() * 0.4));
  // 商品: 最上位商品／上位3商品の割合（%）と、当月の売れている商品上位5つ
  let p1 = '', p3 = '';
  if (cur && i % 11 !== 0) {
    p1 = int(20, 70); p3 = Math.min(100, p1 + int(5, 30));
    const mid = (p3 - p1) / 2, rest = Math.min((100 - p3) / 3, mid * 0.7);
    [p1, mid * 1.2, mid * 0.8, rest, rest * 0.7].forEach((pc, j) => {
      const g = Math.round((cur * pc) / 100);
      if (g > 0) products.push(`${a}|${g}|${Math.max(1, Math.round(g / int(2, 5)))}|ダミー商品 ${i}-${j + 1}`);
    });
  }
  creators.push([
    a, cur, same, prev, w1.reduce((s, x) => s + x.g, 0), w0.reduce((s, x) => s + x.g, 0),
    n, int(3, 20), w1.length, w0.length, my.filter((x) => x.g >= 100).length,
    Math.round(my.reduce((s, x) => s + x.h, 0) * 10) / 10, my.reduce((s, x) => s + x.v, 0), my.reduce((s, x) => s + x.o, 0),
    cur ? Math.round((my[0].g / cur) * 100) : 0, new Set(my.map((x) => x.day)).size,
    i % 9 === 0 ? '' : ['美容', '食品', 'ファッション', '日用品', '家電'][i % 5], // 17番目: メイン商品のジャンル（不明は空）
    p1, p3, // 18・19番目: 最上位商品／上位3商品の割合（%、不明は空）
    my.filter((x) => x.g >= 200).length, // 20番目: 20万円以上の配信回数
    i % 10 === 0 ? '' : int(8, 60) + int(0, 9) / 10, // 21番目: 前月の配信時間（時間、不明は空）
    i % 9 === 0 ? '' : int(300, 9000), // 22番目: 視聴者数中央値（人、不明は空）
    i % 9 === 0 ? '' : (int(150, 900) / 100).toFixed(2), // 23番目: CTR（%、小数2桁）
    i % 9 === 0 ? '' : (int(100, 1500) / 100).toFixed(2), // 24番目: CVR（%、小数2桁）
    i % 10 === 0 ? '' : int(0, 14), // 25番目: 前月同期の配信回数（不明は空）
    i % 10 === 0 ? '' : int(0, 40) + int(0, 9) / 10, // 26番目: 前月同期の配信時間（時間、不明は空）
    // 27〜32番目: 前月同期の値。行を開いたときの「売上の変化の要因」に使う（不明は空）
    i % 4 === 0 ? '' : int(0, 6), // 27番目: 前月同期の10万円以上の配信回数
    i % 4 === 0 ? '' : int(300, 9000), // 28番目: 前月同期の視聴者数中央値（人）
    i % 4 === 0 ? '' : (int(150, 900) / 100).toFixed(2), // 29番目: 前月同期のCTR（%）
    i % 4 === 0 ? '' : (int(100, 1500) / 100).toFixed(2), // 30番目: 前月同期のCVR（%）
    i % 4 === 0 ? '' : Math.round(same * int(20, 70) / 100), // 31番目: 前月同期の最上位商品の売上（千円）
    i % 4 === 0 ? '' : Math.max(1, Math.round(same / int(2, 6))), // 32番目: 前月同期の注文（件）
  ].join('|'));
  for (const x of my.slice(0, 5)) lives.push({ g: x.g, row: `${a}|12-${p2(x.day)} ${x.s}|${x.h}|${x.g}|${x.o}|${x.v}|${x.t}`, day: x.day, all: my });
}
const dayTot = Array.from({ length: el }, () => 0);
for (const l of lives) dayTot[l.day - 1] += l.g;
const C = creators.map((s) => s.split('|').slice(0, 16).map(Number));
const sumAt = (k) => C.reduce((s, r) => s + r[k], 0);
const data = {
  avail, updated: '2026-12-22',
  tot: { cur: sumAt(1) * 1000, same: sumAt(2) * 1000, prev: sumAt(3) * 1000 },
  days: dayTot.map((g, i) => `12-${p2(i + 1)} ${g}`).join(','),
  // 月ごとのライブ売上（千円）。古い順。最後は当月（途中まで）。全体タブの推移に使う。無くてもよい
  months: ['2026-07', '2026-08', '2026-09', '2026-10'].map((m, i) => `${m} ${Math.round(sumAt(3) * (0.45 + i * 0.13))}`).concat([`2026-11 ${sumAt(3)}`, `2026-12 ${sumAt(1)}`]).join(','),
  sameLives: Math.round(sumAt(7) * 0.65), roster: 120, excluded: ['dummy_excluded_01', 'dummy_excluded_02'],
  creators,
  lives: lives.map((l) => l.row),
  // ハンドル|開始|視聴者数|CTR|CVR。配信の一部は無し・空にして、欠けた場合の表示も確認する
  liveStats: lives.filter((_, j) => j % 7 !== 3).map((l, j) => { const [a, st] = l.row.split('|'); return `${a}|${st}|${int(200, 12000)}|${j % 11 === 5 ? '' : (int(150, 900) / 100).toFixed(2)}|${(int(100, 1500) / 100).toFixed(2)}`; }),
  products, // ハンドル|売上（千円）|注文（件）|商品名。クリエイターごとに売上の多い順で最大5行
  top: [...lives].sort((x, y) => y.g - x.g).slice(0, 15).map((l) => l.row),
};
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), 'data.json'), `${JSON.stringify(data)}\n`);
console.log('ok creators', creators.length, 'lives', lives.length);
