// 画面確認用のダミー video.json と cohort.json を作る（実際の売上やクリエイター名は入れない）。
// 使い方: node make-dummy-extra.mjs   → 同じフォルダに video.json・cohort.json・products.json・contract.json・starter.json・history.json を書く（どれも .gitignore 済み）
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
// months:   月ごとの動画売上（"YYYY-MM 千円,…"、古い順、最後は当月）。全体タブの推移に使う。無くてもよい
// creators: ハンドル|当月|前月同期|前月|直近7日|前の7日|売れた動画（本）|うち1万円以上（本）|最上位商品の割合（%）|上位3商品の割合（%）|当月投稿分の割合（%）|再生（千回）|注文（件）|当月の投稿（本）|メイン商品のジャンル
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
  creators.push([a, cur, same, prev, w1, w0, nv, ge, t1, t3, stop ? '' : int(5, 95), v, o, i % 10 === 0 ? '' : int(0, 40), i % 6 === 0 ? '' : GENRES[i % GENRES.length],
    // 16〜20番目: 前月同期の値（投稿本数・売れた動画・うち1万円以上・再生（千回）・注文）。「売上の変化の要因」に使う（不明は空）
    ...(i % 4 === 0 ? ['', '', '', '', ''] : [int(0, 40), int(1, 24), int(0, 9), int(30, 1800), Math.max(1, Math.round(same / int(2, 6)))])].join('|'));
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
  months: ['2026-07', '2026-08', '2026-09', '2026-10'].map((m, i) => `${m} ${Math.round(sumAt(3) * (0.5 + i * 0.12))}`).concat([`2026-11 ${sumAt(3)}`, `2026-12 ${sumAt(1)}`]).join(','),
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

// ---- products.json ----（商品タブ。無ければ画面は video.json と data.json の商品データから作る）
// products: 商品ID|動画売上（千円）|ライブ売上（千円）|動画の注文（件）|ライブの注文（件）|直近7日（千円）|前の7日（千円）|ジャンル|商品名
// sellers:  商品ID|ハンドル|動画売上（千円）|ライブ売上（千円）        その商品を当月に売った人
// videos:   商品ID|ハンドル|投稿日（MM-DD）|売上（千円）|注文（件）|再生（千回）|動画ID|タイトル   その商品の当月に売れた動画（動画IDとタイトルは空でもよい）
const P = { products: [], sellers: [], videos: [] };
for (let k = 1; k <= 34; k++) {
  const id = `P${String(k).padStart(4, '0')}`, mode = k % 5; // 0: ライブのみ、1: 動画のみ、ほか: 両方
  const ns = k % 6 === 0 ? 1 : int(1, 7);
  let vg = 0, lg = 0, vo = 0, lo = 0;
  for (let q = 0; q < ns; q++) {
    const a = `dummy_creator_${p2(int(1, 46))}`;
    if (P.sellers.some((s) => s.startsWith(`${id}|${a}|`))) continue;
    const sv = mode === 0 ? 0 : Math.round(int(5, 900) / Math.sqrt(k)), sl = mode === 1 ? 0 : Math.round(int(5, 700) / Math.sqrt(k));
    P.sellers.push(`${id}|${a}|${sv}|${sl}`);
    vg += sv; lg += sl; vo += sv ? Math.max(1, Math.round(sv / int(2, 6))) : 0; lo += sl ? Math.max(1, Math.round(sl / int(2, 6))) : 0;
    let left = sv;
    for (let j = 0; j < 3 && left > 0; j++) {
      const g = j === 2 ? left : Math.max(1, Math.round(left * (int(40, 80) / 100)));
      left -= g;
      P.videos.push(`${id}|${a}|12-${p2(int(1, el))}|${g}|${Math.max(1, Math.round(g / int(2, 6)))}|${int(3, 500)}|${k % 3 ? '7' + String(int(1e8, 9e8)) + String(int(1e8, 9e8)) : ''}|${k % 2 ? `ダミー動画タイトル ${k}-${q + 1}-${j + 1}` : ''}`);
    }
  }
  const tot = vg + lg;
  P.products.push(`${id}|${vg}|${lg}|${vo}|${lo}|${Math.round(tot * (int(10, 55) / 100))}|${Math.round(tot * (int(10, 45) / 100))}|${k % 7 === 0 ? '' : GENRES[k % GENRES.length]}|ダミー商品 ${k}`);
}
writeFileSync(join(here, 'products.json'), `${JSON.stringify({ avail, updated: '2026-12-22', ...P })}\n`);

// ---- contract.json ----（契約タブ。契約台帳から、画面に要る項目だけを写す。氏名・住所・メールアドレスは入れない）
// creators: ハンドル|ステータス（契約台帳のまま：締結済・生成済・未生成・失注 など）|契約書の送信日（YYYY-MM-DD）|最終督促日（YYYY-MM-DD）|督促回数（回）
//   台帳にある人だけを入れる。台帳に無い在籍中のクリエイターは、画面が「台帳になし」として未契約に数える
const contract = [];
cohort.forEach((s, i) => {
  const a = s.split('|')[0], r = i % 10;
  if (r === 3 || r === 7) return; // 台帳になし
  const st = r === 5 ? '生成済' : r === 8 ? (i % 20 === 8 ? '未生成' : '失注') : i % 33 === 0 ? '' : '締結済';
  contract.push(`${a}|${st}|${st === '締結済' || st === '生成済' ? `2026-${p2(int(7, 11))}-${p2(int(1, 28))}` : ''}|${st === '生成済' ? `2026-12-${p2(int(1, 15))}` : ''}|${st === '生成済' ? int(1, 3) : ''}`);
});
writeFileSync(join(here, 'contract.json'), `${JSON.stringify({ updated: '2026-12-22', creators: contract })}\n`);
console.log('ok products', P.products.length, 'sellers', P.sellers.length, 'videos', P.videos.length, '| contract', contract.length);

// ---- starter.json ----（初級タブ。所属から60日以内のクリエイター。実績は所属日からの累計）
// creators: ハンドル|所属日（YYYY-MM-DD）|主軸（ライブ・動画。空なら画面が実績から決める）|累計配信回数（回）|累計配信時間（時間）|1配信の最高GMV（千円）|
//           ライブの直近30日GMV（千円）|累計投稿本数（本）|1万円超え動画の累計（本）|3万円超え動画の累計（本）|10万円超え動画の累計（本）|動画の直近30日GMV（千円）
const starter = [];
for (let i = 1; i <= 42; i++) {
  const d = i <= 4 ? int(0, 3) : int(4, 60), jd = new Date(Date.parse(avail) - d * 864e5).toISOString().slice(0, 10);
  const kind = i % 7, live = i % 2 === 0, r = kind === 0 ? 0 : kind === 1 ? 0.35 : kind === 2 ? 0.8 : int(90, 180) / 100; // 0: 動けていない、1: 回数不足、2: 少し遅れ、ほか: 順調
  const n = live ? Math.round(d * 0.5 * r) : 0, h = Math.round(n * (kind === 3 ? 1.2 : int(20, 30) / 10)), lg = n ? Math.round(n * (kind === 4 ? 8 : int(15, 45))) : 0;
  const pn = live ? 0 : Math.round(d * r), v1 = Math.round(pn * (kind === 5 ? 0.02 : 0.14)), vg = pn ? Math.round(pn * (kind === 5 ? 1.5 : int(6, 16))) : 0;
  starter.push([`dummy_starter_${p2(i)}`, jd, i % 5 === 0 ? '' : live ? 'ライブ' : '動画', n, h, n ? Math.round(lg / n * int(15, 40) / 10) : 0, lg, pn, v1, Math.round(v1 / 3), Math.round(v1 / 8), vg].join('|'));
}
writeFileSync(join(here, 'starter.json'), `${JSON.stringify({ avail, updated: '2026-12-22', creators: starter })}\n`);
console.log('ok starter', starter.length);

// ---- history.json ----（全体タブで行を押すと出る、クリエイターごとの月ごとの推移。無ければ画面は cohort.json の合計だけを使う）
// months:   月のリスト（YYYY-MM、古い順、最後は当月）
// creators: ハンドル|動画売上（千円、月ごとにカンマ区切り）|ライブ売上（千円）|投稿本数（本）|ライブ配信回数（回）|ライブ配信時間（時間）
const hm = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'], history = [];
for (let i = 1; i <= 46; i++) {
  const st = i % 5 === 0 ? int(1, 4) : 0, bv = int(20, 900) / Math.sqrt(i), bl = i % 3 === 0 ? 0 : int(20, 700) / Math.sqrt(i), ser = (f) => hm.map((_, k) => (k < st ? 0 : Math.round(f(k)))).join(',');
  history.push([`dummy_creator_${p2(i)}`, ser((k) => bv * (0.5 + k * 0.12) * int(80, 120) / 100), ser((k) => bl * (0.4 + k * 0.14) * int(75, 125) / 100), ser(() => int(4, 40)), ser(() => (bl ? int(2, 22) : 0)), ser(() => (bl ? int(4, 60) : 0))].join('|'));
}
writeFileSync(join(here, 'history.json'), `${JSON.stringify({ months: hm, creators: history })}\n`);
console.log('ok history', history.length);
console.log('ok video creators', creators.length, 'videos', videos.length, 'products', prodMap.size, '| cohort creators', cohort.length);
