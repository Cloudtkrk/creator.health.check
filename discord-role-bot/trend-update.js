// 売上トレンドページの自動更新（月・水・金。launchd の設定は launchd/com.example.discord-trend-update.plist）。
//   1. Partner Center（ログイン済みの Chrome）から、動画ごとの売上と、売上上位の動画の商品別の売上を取る（前月は7日間使い回す）
//   2. 紐付けが外れた人を名簿（シート「クリエイター別」A列）で外し、trend-calc.js で集計して data.txt にする
//   3. 社内用（your-internal-trend）と全体公開用（your-product-trend）のページを作り直して Vercel に公開する
// 使い方: node trend-update.js [--force] [--dry]
//   --force: 今日すでに成功していても、データ日が同じでもやり直す
//   --dry:   取得と集計・ページ作成まで行い、公開はしない
// 公開済みと同じデータ日なら何もしない（Partner Center のデータは2日ほど遅れて入る）。1日1回成功したら、その日はもう動かない。
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { appendFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { callInPage, ChromeError, closeTab, openTab } from './chrome.js';
import { tryLock } from './run-lock.js';
import { checkSane, compute, filterByRoster, periods, toDataTxt } from './trend-calc.js';

const run = promisify(execFile);
const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(DIR, '..');
const PAGES = join(ROOT, 'output', 'creator-pages');
const DATA_DIR = join(ROOT, 'output', 'creator-analysis');
const STATE = join(DIR, 'trend-state.json');
const RUN_LOG = join(DIR, 'trend-run.log');
const CACHE = join(DIR, 'trend-cache.json');
const DAY_MS = 86400000;
const CAP_SHEET = 'ここに名簿のスプレッドシートID';
const PC_ORIGIN = 'https://partner.tiktokshop.com';
const PC_START_URL = `${PC_ORIGIN}/compass/creator-service/video`;
const PARTNER_ID = 'ここにPartner CenterのパートナーID';
const SITES = [
  { dir: 'internal-trend', gen: 'internal-trend-gen.mjs', project: 'your-internal-trend' },
  { dir: 'product-trend', gen: 'product-trend-gen.mjs', project: 'your-product-trend' },
];
const FORCE = process.argv.includes('--force');
const DRY = process.argv.includes('--dry');

class Abort extends Error {}
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' });
const now = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' });
async function log(line) {
  const text = `[${now()}] ${line}`;
  console.log(text);
  await appendFile(RUN_LOG, `${text}\n`, 'utf8');
}
const readState = () => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {});

// ---- ここから下の2つはページ内（Partner Center のタブ）で動く。外の変数は使えない ----
async function pageAvail({ partnerId }) {
  const qs = `?user_language=ja&partner_id=${partnerId}&region_code=JP&biz_role=2`;
  const res = await fetch(`/api/v3/insights/partner/overview/available/date${qs}`, {
    method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ request: { params: [{ chart_types: 40 }] }, version: '3' }),
  });
  const text = await res.text();
  let j;
  try { j = JSON.parse(text); } catch { throw new Error(`ログインしていない可能性があります（${res.status}）`); }
  if (j.code !== 0) throw new Error(`${j.message}（code ${j.code}）`);
  const d = j.data?.segments?.[0]?.available_date;
  if (!d) throw new Error('選べる最新の日付が取れませんでした');
  return d;
}

async function pageFetchAll({ partnerId, periods, skip, topDec, topWeek }) {
  const qs = `?user_language=ja&partner_id=${partnerId}&region_code=JP&biz_role=2`;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const post = async (body) => {
    for (let i = 0; i < 3; i++) {
      const res = await fetch(`/api/v1/insights/partner/report/data/list${qs}`, {
        method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => ({ code: -1, message: `HTTP ${res.status}` }));
      if (j.code === 0) return j;
      await sleep(1500);
    }
    throw new Error('Partner Center のデータが取れませんでした');
  };
  const num = (s) => Number(String(s ?? '').replace(/[^0-9.]/g, '')) || 0;
  // 動画ごと（売上の降順）。売上のある行がなくなったら終わる
  const pullVideos = async ([start, end]) => {
    const out = [];
    for (let p = 0; p < 60; p++) {
      const j = await post({
        request: {
          time_interval: { start, end, granularity: 'all' }, dimensions: [4, 6],
          pagination: { current_page: p, page_size: 200 }, sort_rules: [{ direction: 2, field: 'cl_video_pay_amt' }],
          filter: { require_summation: false },
        },
      });
      const list = (j.data?.data?.rows ?? []).map((r) => r.data);
      let any = false;
      for (const r of list) {
        const g = num(r.cl_video_pay_amt);
        if (g <= 0) continue;
        any = true;
        out.push([r.author_alias, r.item_id, g, num(r.cl_video_pay_sub_order_cnt), num(r.sum_ecom_video_watch_cnt), (r.video_create_time || '').slice(0, 10)]);
      }
      if (list.length < 200 || !any) break;
      await sleep(800);
    }
    return out;
  };
  // 動画×商品。売上の上位の動画（ids）だけを、100本ずつ指定して取る（全動画を読むより大幅に速い）
  const pullProducts = async ([start, end], ids) => {
    const out = [];
    for (let i = 0; i < ids.length; i += 100) {
      for (let p = 0; p < 10; p++) {
        const j = await post({
          request: {
            time_interval: { start, end, granularity: 'all' }, dimensions: [4, 6, 2],
            pagination: { current_page: p, page_size: 200 },
            filter: { require_summation: false, video: { include_ids: ids.slice(i, i + 100), exclude_ids: [] } },
          },
        });
        const list = (j.data?.data?.rows ?? []).map((r) => r.data);
        for (const r of list) {
          const g = num(r.cl_video_product_pay_amt);
          if (g > 0) out.push([r.author_alias, r.item_id, r.product_id, String(r.product_name || '').slice(0, 70), g, num(r.cl_video_product_pay_sub_order_cnt), (r.video_create_time || '').slice(0, 10)]);
        }
        if (list.length < 200) break;
        await sleep(500);
      }
      await sleep(500);
    }
    return out;
  };
  const V = {}, PR = {};
  for (const k of ['dec', 'nov', 'w1', 'w0']) if (!skip.includes(k)) V[k] = await pullVideos(periods[k]);
  const ids = [...new Set([...V.dec.slice(0, topDec), ...V.w1.slice(0, topWeek), ...V.w0.slice(0, topWeek)].map((r) => r[1]))];
  for (const k of ['dec', 'w1', 'w0']) PR[k] = await pullProducts(periods[k], ids);
  return { V, PR, ids: ids.length };
}
// ---- ページ内で動く関数ここまで ----

async function fetchFromPartnerCenter() {
  let tab;
  try {
    tab = await openTab(PC_START_URL);
  } catch (err) {
    throw new Abort(err.message);
  }
  try {
    // 2026-11 から /home に飛ばされることがあるが、データの API はそのまま使える
    if (!tab.url.startsWith(`${PC_ORIGIN}/compass`) && !tab.url.startsWith(`${PC_ORIGIN}/home`)) {
      throw new Abort(`Partner Center にログインできていません（開いたページ: ${tab.url.split('?')[0]}）`);
    }
    const avail = await callInPage(tab.ref, pageAvail, { partnerId: PARTNER_ID }, 60000);
    const state = readState();
    if (!FORCE && state.avail === avail) return { avail, skip: true };
    const P = periods(avail);
    // 前月（確定済み）は7日間は使い回す。取り直すのは月が変わったときと、7日たったときだけ
    const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : null;
    const useNov = !FORCE && cache?.key === P.nov.join('~') && Date.now() - cache.at < 7 * DAY_MS;
    const t0 = Date.now();
    const data = await callInPage(
      tab.ref, pageFetchAll,
      { partnerId: PARTNER_ID, periods: P, skip: useNov ? ['nov'] : [], topDec: 600, topWeek: 400 },
      8 * 60 * 1000,
    );
    if (useNov) data.V.nov = cache.rows;
    else writeFileSync(CACHE, JSON.stringify({ key: P.nov.join('~'), at: Date.now(), rows: data.V.nov }));
    await log(`取得 ${Math.round((Date.now() - t0) / 1000)}秒（前月は${useNov ? '前回の分を使い回し' : '取り直し'}、商品は売上上位の動画${data.ids}本）`);
    return { avail, data };
  } catch (err) {
    if (err instanceof Abort) throw err;
    throw new Abort(err instanceof ChromeError ? `Chrome: ${err.message}` : err.message);
  } finally {
    await closeTab(tab.ref);
  }
}

// 所属 Linked の名簿（シート「クリエイター別」A列）。読めなければ roster=null と理由を返す
async function readRoster() {
  try {
    const { google } = await import('googleapis');
    const auth = new google.auth.GoogleAuth({ keyFile: join(DIR, 'google-service-account.json'), scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] });
    const r = await google.sheets({ version: 'v4', auth }).spreadsheets.values.get({ spreadsheetId: CAP_SHEET, range: 'クリエイター別!A5:A400' });
    const names = (r.data.values ?? []).map((x) => String(x[0] ?? '').trim().toLowerCase()).filter(Boolean);
    if (names.length < 100) return { roster: null, why: `名簿が${names.length}人しかありません` };
    return { roster: new Set(names) };
  } catch (err) {
    return { roster: null, why: String(err.message).slice(0, 80) };
  }
}

async function build(dataPath, label) {
  for (const s of SITES) {
    const out = join(PAGES, s.dir);
    const { stdout } = await run('node', [join(PAGES, '_src', s.gen), dataPath, out, label], { maxBuffer: 10 * 1024 * 1024 });
    await log(`ページ作成 ${s.dir}: ${stdout.trim()}`);
  }
}

async function deploy() {
  for (const s of SITES) {
    const { stdout, stderr } = await run('npx', ['--yes', 'vercel@latest', '--prod', '--yes', '--name', s.project], {
      cwd: join(PAGES, s.dir), maxBuffer: 20 * 1024 * 1024, timeout: 5 * 60 * 1000,
    });
    const url = (stdout + stderr).match(/Production URL: (https:\/\/[^\s"]+)/)?.[1] ?? '(URL不明)';
    await log(`公開 ${s.project}: ${url}`);
  }
}

async function main() {
  const state = readState();
  if (!FORCE && !DRY && state.successDay === today()) {
    console.log('今日はもう更新済みです');
    return;
  }
  const unlock = tryLock('trend-update');
  if (!unlock) {
    console.log('別の更新が動いているので何もしません');
    return;
  }
  try {
    await log(`開始${FORCE ? ' --force' : ''}${DRY ? ' --dry' : ''}`);
    const got = await fetchFromPartnerCenter();
    if (got.skip) {
      await log(`データ日 ${got.avail} は公開済みと同じなので、新しいデータが入るまで待ちます`);
      return;
    }
    // 紐付けが外れたクリエイターを外す（名簿はシート「クリエイター別」の A 列＝所属 Linked）。名簿が読めないときは外さずに続ける
    let data = got.data;
    const { roster, why } = await readRoster();
    if (roster) {
      const f = filterByRoster(data, roster);
      data = f.data;
      await log(`紐付け名簿 ${roster.size}人。名簿にいない${f.removed.length}人を外しました${f.removed.length ? `: ${f.removed.slice(0, 10).join('、')}` : ''}`);
    } else {
      await log(`紐付け名簿が読めないため、外さずに続けます（${why}）`);
    }
    const calc = compute(data, got.avail);
    const problems = checkSane(data, calc);
    if (problems.length) throw new Abort(`取れた数が少なすぎるので公開しません: ${problems.join(' / ')}`);
    mkdirSync(DATA_DIR, { recursive: true });
    const dataPath = join(DATA_DIR, 'data.txt');
    const txt = toDataTxt(calc, got.avail);
    writeFileSync(dataPath, txt);
    writeFileSync(join(DATA_DIR, `data-${got.avail}.txt`), txt);
    await log(`集計 データ日=${got.avail} クリエイター${calc.A.length}人 商品${calc.B.length}件 動画${got.data.V.dec.length}本`);
    await build(dataPath, calc.P.label);
    if (DRY) {
      await log('--dry なので公開しません');
      return;
    }
    await deploy();
    writeFileSync(STATE, `${JSON.stringify({ avail: got.avail, successDay: today(), at: now() }, null, 2)}\n`);
    await log(`成功 データ日=${got.avail}`);
  } finally {
    unlock();
  }
}

main().catch(async (err) => {
  await log(`失敗 ${err.message}`).catch(() => {});
  process.exitCode = 1;
});
