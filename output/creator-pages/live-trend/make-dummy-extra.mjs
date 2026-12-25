// 画面確認用のダミー video.json と cohort.json を作る（実際の売上やクリエイター名は入れない）。
// 使い方: node make-dummy-extra.mjs   → 同じフォルダに video.json と cohort.json を書く（どちらも .gitignore 済み）
// ライブ用の data.json は make-dummy-data.mjs で作る。ハンドルと期間は同じにしてある。
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

let seed = 23;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const int = (a, b) => Math.floor(a + rnd() * (b - a + 1));
const here = dirname(fileURLToPath(import.meta.url));
const avail = '2026-12-20', el = 20;
const p2 = (n) => String(n).padStart(2, '0');
const GENRES = ['美容', '食品', 'ファッション', '日用品', '家電'];

// ---- video.json ----
// creators: ハンドル|当月|前月同期|前月|直近7日|前の7日|売れた動画（本）|うち1万円以上（本）|上位1本の割合（%）|上位3本の割合（%）|当月投稿分の割合（%）|再生（千回）|注文（件）|当月の投稿（本）|メイン商品のジャンル
//   売上は千円。先頭6項目はライブの data.json と同じ並び。不明な値は空
// videos:   ハンドル|投稿日（MM-DD）|売上（千円）|注文（件）|再生（千回）|商品名     当月に売れた動画。クリエイターごとに売上の多い順で最大5行
// products: 売上（千円）|注文（件）|販売人数（人）|直近7日（千円）|前の7日（千円）|売っている人（カンマ区切り）|商品名
const creators = [], videos = [], prodMap = new Map();
const dayTot = Array.from({ length: el }, () => 0);
for (let i = 1; i <= 46; i++) {
  if (i % 8 === 0) continue; // ライブだけの人
  const a = `dummy_creator_${p2(i)}`;
  const stop = i % 15 === 0;
  const cur = stop ? 0 : Math.round(5200 / Math.pow(i, 0.85)) + int(0, 60);
  const prev = Math.round(cur * (int(50, 220) / 100)) + (stop ? int(100, 400) : 0);
  const same = Math.round(prev * (int(45, 75) / 100));
  const w1 = Math.round(cur * (int(10, 60) / 100)), w0 = Math.round(cur * (int(10, 45) / 100));
  const nv = stop ? 0 : int(1, 24), ge = Math.min(nv, int(0, 9));
  const t1 = stop ? '' : int(15, 80), t3 = stop ? '' : Math.min(100, t1 + int(5, 25));
  const v = stop ? 0 : int(30, 1800), o = stop ? 0 : Math.max(1, Math.round(cur / int(2, 6)));
  creators.push([a, cur, same, prev, w1, w0, nv, ge, t1, t3, stop ? '' : int(5, 95), v, o, i % 10 === 0 ? '' : int(0, 40), i % 6 === 0 ? '' : GENRES[i % GENRES.length]].join('|'));
  let left = cur;
  for (let j = 0; j < Math.min(nv, 5) && left > 0; j++) {
    const g = j === 4 ? left : Math.max(1, Math.round(left * (int(30, 60) / 100)));
    left -= g;
    const pn = `ダミー商品 ${int(1, 18)}`, day = int(1, el);
    videos.push(`${a}|${j % 4 === 3 ? '11' : '12'}-${p2(day)}|${g}|${Math.max(1, Math.round(g / int(2, 6)))}|${int(5, 600)}|${pn}`);
    dayTot[day - 1] += g;
    const p = prodMap.get(pn) || { g: 0, o: 0, cr: new Set(), w1: 0, w0: 0 };
    p.g += g; p.o += Math.max(1, Math.round(g / int(2, 6))); p.cr.add(a); p.w1 += Math.round(g * 0.4); p.w0 += Math.round(g * (int(10, 70) / 100));
    prodMap.set(pn, p);
  }
}
const C = creators.map((s) => s.split('|').map(Number));
const sumAt = (k) => C.reduce((s, r) => s + r[k], 0);
const scale = sumAt(1) / Math.max(1, dayTot.reduce((s, x) => s + x, 0));
writeFileSync(join(here, 'video.json'), `${JSON.stringify({
  avail, updated: '2026-12-22', roster: 120,
  tot: { cur: sumAt(1) * 1000, same: sumAt(2) * 1000, prev: sumAt(3) * 1000 },
  days: dayTot.map((g, i) => `12-${p2(i + 1)} ${Math.round(g * scale)}`).join(','),
  creators, videos,
  products: [...prodMap].sort((x, y) => y[1].g - x[1].g).map(([n, p]) => `${p.g}|${p.o}|${p.cr.size}|${p.w1}|${p.w0}|${[...p.cr].slice(0, 6).join(',')}|${n}`),
})}\n`);

// ---- cohort.json ----
// months:   表示する月（YYYY-MM）を古い順に。最後の月は途中まででよい（avail に最終日を入れる）
// creators: ハンドル|獲得月（YYYY-MM、紐付けた月）|月別の売上（千円、動画＋ライブ、カンマ区切り）|月別の投稿数（本）|月別の配信回数（回）|離脱月（YYYY-MM、在籍中は空）
//   カンマ区切りの3つは months と同じ並び・同じ個数。獲得月が months より前の人もそのまま入れる
const months = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
const cohort = [];
for (let i = 1; i <= 120; i++) {
  const a = i <= 46 ? `dummy_creator_${p2(i)}` : `dummy_member_${String(i).padStart(3, '0')}`;
  const jm = i % 6 === 0 ? '2026-03' : i % 9 === 0 ? '2026-05' : months[int(0, 5)];
  const j = Math.max(0, months.indexOf(jm));
  const strong = int(0, 100) < 35, g = [], p = [], l = [];
  let level = strong ? int(200, 2500) : int(0, 150);
  // 弱い人の一部は、獲得の1か月以上あとに離脱する（離脱月より後は投稿も配信も売上もなし）
  const xi = !strong && i % 4 === 1 && j + 1 < months.length ? int(j + 1, months.length - 1) : -1, xm = xi < 0 ? '' : months[xi];
  months.forEach((m, k) => {
    if (m < jm || (xm && m > xm)) { g.push(0); p.push(0); l.push(0); return; }
    const age = k - j, alive = int(0, 100) < (strong ? 92 : 78 - age * 9);
    level = Math.round(level * (int(70, 150) / 100));
    const posts = alive ? int(0, 22) : 0, livesN = alive && int(0, 100) < 40 ? int(1, 12) : 0;
    p.push(posts); l.push(livesN);
    g.push(posts + livesN > 0 || strong ? Math.round(level * (k === months.length - 1 ? 0.65 : 1)) : 0);
  });
  cohort.push(`${a}|${jm}|${g.join(',')}|${p.join(',')}|${l.join(',')}|${xm}`);
}
writeFileSync(join(here, 'cohort.json'), `${JSON.stringify({ avail, updated: '2026-12-22', months, creators: cohort })}\n`);
console.log('ok video creators', creators.length, 'videos', videos.length, 'products', prodMap.size, '| cohort creators', cohort.length);
