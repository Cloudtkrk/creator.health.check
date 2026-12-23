// ログイン済みの Chrome を AppleScript で操作する共通処理（Partner Center の読み取り・TikTok 動画のダウンロード）
// 前提: Chrome のメニュー「表示 → 開発 / 管理 → Apple Events からの JavaScript を許可」がオン
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class ChromeError extends Error {}

async function osa(lines, ...argv) {
  const flags = lines.flatMap((l) => ['-e', l]);
  const { stdout } = await run('osascript', [...flags, ...argv], { maxBuffer: 50 * 1024 * 1024, timeout: 3 * 60 * 1000 });
  return stdout.replace(/\n$/, '');
}

// 新しいタブで url を開き、読み込みが終わるまで待つ。戻り値: { ref, url }（url は読み込み後の URL）
export async function openTab(url) {
  let out;
  try {
    out = await osa([
      'on run argv',
      '  tell application "Google Chrome"',
      '    if (count of windows) = 0 then make new window',
      // 手前がMeet・ドキュメントなどのアプリ／ポップアップ窓（タブを足せない）だと失敗するので、タブがいちばん多い通常の窓に開く。2026-12-04〜
      '    set w to front window',
      '    set best to 0',
      '    repeat with x in windows',
      '      try',
      '        if (mode of x) is "normal" and (count of tabs of x) > best then',
      '          set best to (count of tabs of x)',
      '          set w to window id (id of x)',
      '        end if',
      '      end try',
      '    end repeat',
      '    set t to make new tab at end of tabs of w with properties {URL:(item 1 of argv)}',
      '    return ((id of w) as text) & " " & ((id of t) as text)',
      '  end tell',
      'end run',
    ], url);
  } catch (err) {
    throw new ChromeError(`Chromeを操作できませんでした: ${String(err.stderr || err.message).trim()}`);
  }
  const [windowId, tabId] = out.trim().split(' ');
  const ref = `tab id ${tabId} of window id ${windowId}`;

  for (let i = 0; i < 60; i++) {
    await sleep(1000);
    const loading = await osa([`tell application "Google Chrome" to return loading of ${ref}`]);
    if (loading.trim() === 'false') break;
  }
  await sleep(2000);
  const now = await osa([`tell application "Google Chrome" to return URL of ${ref}`]);
  return { ref, url: now.trim() };
}

export async function closeTab(ref) {
  await osa([`tell application "Google Chrome" to close ${ref}`]).catch(() => {});
}

async function execInTab(ref, js) {
  return osa([
    'on run argv',
    `  tell application "Google Chrome" to return execute ${ref} javascript (item 1 of argv)`,
    'end run',
  ], js);
}

// ページ内で async 関数 fn(arg) を動かし、終わるまで待って結果(JSON)を受け取る。fn は外の変数を使えない
export async function callInPage(ref, fn, arg, timeoutMs = 120000) {
  const start = `window.__buzz = { state: 'running' };
(${fn.toString()})(${JSON.stringify(arg)}).then(
  (r) => { window.__buzz = { state: 'done', json: JSON.stringify(r) }; },
  (e) => { window.__buzz = { state: 'error', message: String((e && e.message) || e) }; });
'started';`;
  const started = await execInTab(ref, start);
  if (started.trim() !== 'started') {
    throw new ChromeError('ChromeでJavaScriptを実行できませんでした（「Apple Events からの JavaScript を許可」がオフの可能性）');
  }
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    await sleep(1000);
    const raw = await execInTab(ref, 'JSON.stringify(window.__buzz || null)');
    const st = JSON.parse(raw || 'null');
    if (st?.state === 'done') return JSON.parse(st.json);
    if (st?.state === 'error') throw new ChromeError(st.message);
  }
  throw new ChromeError('ページの応答が時間内に返りませんでした');
}
