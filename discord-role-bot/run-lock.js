// 同じ処理が同時に2つ動かないようにするロック（✅ を聞く常駐と、1分ごとの確認が重なっても二重投稿しない）
// mkdir は「すでにあれば失敗」なので、先に作れた方だけが動く。10分以上残っているロックは、落ちた跡とみなして消す
import { mkdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const STALE_MS = 10 * 60 * 1000;

// 戻り値: 取れたら解除する関数、取れなければ null
export function tryLock(name) {
  const dir = join(tmpdir(), `discord-role-bot-${name}.lock`);
  try {
    mkdirSync(dir);
  } catch {
    try {
      if (Date.now() - statSync(dir).mtimeMs < STALE_MS) return null;
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir);
    } catch {
      return null;
    }
  }
  return () => rmSync(dir, { recursive: true, force: true });
}
