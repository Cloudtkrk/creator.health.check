// ライブ版を作るための下調べ。Partner Center のレポートAPIに、切り口（dimensions）を1つずつ変えて問い合わせ、
// 返ってくる項目名を live-probe.json に書き出す（読み取りだけ。約30回、1秒おき）。
// 動画版は dimensions [4, 6]（クリエイター×動画）と cl_video_* を使っている。ライブの切り口と項目名をここで探す。
// 使い方: node live-probe.js <パートナーID>
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { callInPage, closeTab, openTab } from './chrome.js';

const DIR = dirname(fileURLToPath(import.meta.url));
const PARTNER_ID = process.argv[2];
if (!/^\d+$/.test(PARTNER_ID ?? '')) {
  console.error('使い方: node live-probe.js <パートナーID（数字）>');
  process.exit(1);
}

// ---- ページ内（Partner Center のタブ）で動く。外の変数は使えない ----
async function pageProbe({ partnerId }) {
  const qs = `?user_language=ja&partner_id=${partnerId}&region_code=JP&biz_role=2`;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const call = async (path, body) => {
    const res = await fetch(`${path}${qs}`, {
      method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    return res.json().catch(() => ({ code: -1, message: `HTTP ${res.status}` }));
  };
  // 選べる最新の日付（chart_types ごとに違うことがあるので、いくつか試す）
  const avail = {};
  for (const t of [40, 30, 20, 10, 41, 31]) {
    const j = await call('/api/v3/insights/partner/overview/available/date', { request: { params: [{ chart_types: t }] }, version: '3' });
    avail[t] = j.code === 0 ? j.data?.segments?.[0]?.available_date ?? null : `code ${j.code} ${j.message}`;
    await sleep(500);
  }
  const end = Object.values(avail).find((v) => /^\d{4}-\d{2}-\d{2}$/.test(v ?? ''));
  if (!end) throw new Error(`選べる日付が取れませんでした: ${JSON.stringify(avail)}`);
  const day = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const interval = { start: day(end, -6), end: day(end, 1), granularity: 'all' };
  const results = [];
  const sets = [];
  for (let d = 1; d <= 15; d++) sets.push([d]);
  for (let d = 1; d <= 15; d++) if (d !== 4) sets.push([4, d]);
  for (const dimensions of sets) {
    const j = await call('/api/v1/insights/partner/report/data/list', {
      request: { time_interval: interval, dimensions, pagination: { current_page: 0, page_size: 5 }, filter: { require_summation: false } },
    });
    const rows = (j.data?.data?.rows ?? []).map((r) => r.data);
    // 値は名前や金額を含むので、先頭の1行だけ・各40文字までにする
    const sample = rows[0] ? Object.fromEntries(Object.entries(rows[0]).map(([k, v]) => [k, String(v).slice(0, 40)])) : null;
    results.push({ dimensions, code: j.code, message: j.code === 0 ? undefined : j.message, rows: rows.length, keys: rows[0] ? Object.keys(rows[0]) : [], sample });
    await sleep(1000);
  }
  return { avail, interval, results };
}
// ---- ページ内で動く関数ここまで ----

const tab = await openTab('https://partner.tiktokshop.com/compass/creator-service/video');
try {
  const out = await callInPage(tab.ref, pageProbe, { partnerId: PARTNER_ID }, 3 * 60 * 1000);
  const path = join(DIR, 'live-probe.json');
  writeFileSync(path, `${JSON.stringify(out, null, 2)}\n`);
  for (const r of out.results) {
    const live = r.keys.filter((k) => /live/i.test(k));
    console.log(`${JSON.stringify(r.dimensions)} code=${r.code} 行=${r.rows} 項目=${r.keys.length}${live.length ? ` ライブ系: ${live.join(', ')}` : ''}`);
  }
  console.log(`\n書き出し: ${path}`);
} finally {
  await closeTab(tab.ref);
}
