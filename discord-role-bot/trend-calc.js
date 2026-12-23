// 売上トレンドページ（社内用 A＋B／全体公開用 B）の集計。Partner Center から取った動画の行を、data.txt（##META／##A／##B／##TV）にする。
// 純粋な関数だけ（Chrome や通信はしない）。取得と公開は trend-update.js。
//   V  = 動画×クリエイター: { dec, nov, w1, w0 } それぞれ [ [クリエイター, 動画ID, 売上, 受注, 再生, 投稿日] ... ]
//   PR = 動画×クリエイター×商品: { dec, w1, w0 } それぞれ [ [クリエイター, 動画ID, 商品ID, 商品名, 売上, 受注, 投稿日] ... ]
const DAY = 86400000;
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

// 取りに行く期間（終わりの日は含まない）。avail ＝選べる最新の日付（YYYY-MM-DD）
export function periods(avail) {
  const monthStart = `${avail.slice(0, 8)}01`;
  const prevMonthEnd = addDays(monthStart, -1);
  const prevStart = `${prevMonthEnd.slice(0, 8)}01`;
  const m = Number(avail.slice(5, 7));
  const d = Number(avail.slice(8, 10));
  return {
    dec: [monthStart, addDays(avail, 1)],
    nov: [prevStart, monthStart],
    w1: [addDays(avail, -6), addDays(avail, 1)],
    w0: [addDays(avail, -13), addDays(avail, -6)],
    monthStart,
    elapsed: d,
    prevDays: Number(prevMonthEnd.slice(8, 10)),
    label: `${m}/1〜${m}/${d}`,
  };
}

// 商品名をカードに載せやすい長さにする（データ区切りの | は使えないので外す）
export function shortName(name, max = 28) {
  const s = String(name ?? '')
    .replace(/【[^】]*】|［[^］]*］|\[[^\]]*\]|「[^」]*」|（[^）]*）|\([^)]*\)/g, '')
    .replace(/[|｜]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (s || String(name ?? '').replace(/[|｜]/g, ' ').trim()).slice(0, max).trim();
}

const k = (yen) => Math.round(yen / 1000);

function aggBy(rows, key) {
  const m = new Map();
  for (const r of rows) {
    const c = m.get(r[key]) ?? { g: 0, o: 0, v: 0, list: [] };
    c.g += r.g; c.o += r.o; c.v += r.v;
    c.list.push(r);
    m.set(r[key], c);
  }
  return m;
}
const toVideos = (rows) => rows.map(([a, id, g, o, v, t]) => ({ a, id, g, o, v, t }));

export function compute({ V, PR }, avail) {
  const P = periods(avail);
  const vDec = toVideos(V.dec), vNov = toVideos(V.nov), vW1 = toVideos(V.w1), vW0 = toVideos(V.w0);
  const dec = aggBy(vDec, 'a'), nov = aggBy(vNov, 'a'), w1 = aggBy(vW1, 'a'), w0 = aggBy(vW0, 'a');

  // 動画ごとの主役の商品（その動画でいちばん売れた商品）
  const prDec = PR.dec.map(([a, id, pid, pn, g, o, t]) => ({ a, id, pid, pn, g, o, t }));
  const main = new Map();
  for (const r of prDec) if (!main.has(r.id) || r.g > main.get(r.id).g) main.set(r.id, r);

  // A: クリエイター（12月の動画売上5万円以上、売上順）
  const A = [];
  for (const [a, c] of [...dec.entries()].sort((x, y) => y[1].g - x[1].g)) {
    if (c.g < 50000) continue;
    const l = c.list.filter((x) => x.g > 0).sort((x, y) => y.g - x.g);
    const cum = (n) => l.slice(0, n).reduce((s, x) => s + x.g, 0) / c.g;
    const newG = l.filter((x) => x.t >= P.monthStart).reduce((s, x) => s + x.g, 0);
    const top = l[0];
    A.push({
      h: a, dec: k(c.g), nov: k(nov.get(a)?.g ?? 0), w1: k(w1.get(a)?.g ?? 0), w0: k(w0.get(a)?.g ?? 0),
      nv: l.length, ge: l.filter((x) => x.g >= 10000).length,
      t1: Math.round(cum(1) * 100), t3: Math.round(cum(3) * 100), newp: Math.round((newG / c.g) * 100),
      rpv: c.v > 0 ? (c.g / c.v).toFixed(2) : '0.00', orr: c.v > 0 ? ((c.o / c.v) * 1000).toFixed(1) : '0.0',
      unit: c.o > 0 ? Math.round(c.g / c.o) : 0,
      pd: top.t.slice(5), pk: k(top.g), pp: shortName(main.get(top.id)?.pn, 30),
    });
  }

  // B: 商品（12月の売上上位40）
  const pAgg = (rows) => {
    const m = new Map();
    for (const r of rows) {
      const c = m.get(r.pid) ?? { name: r.pn, g: 0, o: 0, cr: new Map(), vd: new Set() };
      c.g += r.g; c.o += r.o;
      if (r.g > 0) { c.cr.set(r.a, (c.cr.get(r.a) ?? 0) + r.g); c.vd.add(r.id); }
      m.set(r.pid, c);
    }
    return m;
  };
  const toPr = (rows) => rows.map(([a, id, pid, pn, g, o, t]) => ({ a, id, pid, pn, g, o, t }));
  const pDec = pAgg(prDec), pW1 = pAgg(toPr(PR.w1)), pW0 = pAgg(toPr(PR.w0));
  const vidDec = new Map(vDec.map((x) => [x.id, x]));
  const mainBy = new Map();
  for (const [id, r] of main) {
    const v = vidDec.get(id);
    if (!v) continue;
    const c = mainBy.get(r.pid) ?? { v: 0, g: 0, n: 0 };
    c.v += v.v; c.g += r.g; c.n++;
    mainBy.set(r.pid, c);
  }
  const B = [...pDec.entries()]
    .sort((x, y) => y[1].g - x[1].g)
    .slice(0, 40)
    .map(([pid, c]) => {
      const mb = mainBy.get(pid);
      return {
        name: shortName(c.name), g: k(c.g), o: c.o, ncr: c.cr.size,
        cr: [...c.cr.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4).map(([a]) => a).join(','),
        nv: c.vd.size, w1: k(pW1.get(pid)?.g ?? 0), w0: k(pW0.get(pid)?.g ?? 0),
        c1: pW1.get(pid)?.cr.size ?? 0, c0: pW0.get(pid)?.cr.size ?? 0,
        mn: mb?.n ?? 0, rpv: mb && mb.v > 0 ? (mb.g / mb.v).toFixed(2) : '0.00',
      };
    });

  // 売れた動画（売上上位30人の、売れた動画の上位4本）
  const TV = [];
  for (const r of A.slice(0, 30)) {
    const l = (dec.get(r.h)?.list ?? []).filter((x) => x.g > 0).sort((x, y) => y.g - x.g).slice(0, 4);
    for (const x of l) TV.push({ h: r.h, d: x.t.slice(5), g: k(x.g), o: x.o, v: k(x.v), p: shortName(main.get(x.id)?.pn, 26) || '（商品不明）' });
  }

  return { P, A, B, TV };
}

export function toDataTxt({ P, A, B, TV }, avail) {
  const out = ['##META', `avail|${avail}`, `elapsed|${P.elapsed}`, `prevDays|${P.prevDays}`, `period|${P.label}`, '##A'];
  for (const r of A) out.push([r.h, r.dec, r.nov, r.w1, r.w0, r.nv, r.ge, r.t1, r.t3, r.newp, r.rpv, r.orr, r.unit, r.pd, r.pk, r.pp].join('|'));
  out.push('##B');
  for (const r of B) out.push([r.name, r.g, r.o, r.ncr, r.cr, r.nv, r.w1, r.w0, r.c1, r.c0, r.mn, r.rpv].join('|'));
  out.push('##TV');
  for (const r of TV) out.push([r.h, r.d, r.g, r.o, r.v, r.p].join('|'));
  return `${out.join('\n')}\n`;
}

// 取れた数が極端に少ないときは、公開済みのページを壊さないよう公開しない。戻り値: 問題の一覧（空なら公開してよい）
export function checkSane({ V, PR }, { A, B }) {
  const problems = [];
  if (V.dec.length < 100) problems.push(`今月の動画が${V.dec.length}件しかありません`);
  if (PR.dec.length < 100) problems.push(`今月の動画×商品が${PR.dec.length}件しかありません`);
  if (A.length < 15) problems.push(`クリエイターが${A.length}人しかいません`);
  if (B.length < 20) problems.push(`商品が${B.length}件しかありません`);
  return problems;
}

// 紐付けが外れた（名簿にいない）クリエイターの行を外す。roster: 小文字のハンドルの Set。
// 戻り値: { data: { V, PR }, removed: 外したハンドル（12月の売上が多い順） }
export function filterByRoster({ V, PR }, roster) {
  const keep = (r) => roster.has(String(r[0]).toLowerCase());
  const removed = new Map();
  for (const r of V.dec) if (!keep(r)) removed.set(r[0], (removed.get(r[0]) ?? 0) + r[2]);
  const pick = (o) => Object.fromEntries(Object.entries(o).map(([key, rows]) => [key, rows.filter(keep)]));
  return { data: { V: pick(V), PR: pick(PR) }, removed: [...removed.entries()].sort((a, b) => b[1] - a[1]).map(([a]) => a) };
}
