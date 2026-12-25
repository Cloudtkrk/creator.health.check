// 公開用のフォルダを作る。データをパスワードで暗号化し、画面（live-index.html）と一緒に出力する。
// 使い方: node build-site.mjs [data.json の場所] [出力フォルダ]
//   既定は 同じフォルダの data.json → 同じフォルダの site/（site/ とパスワードは .gitignore 済み）
//   data.json（ライブ）と同じフォルダに video.json（動画）・cohort.json（コホート）・products.json（商品）・contract.json（契約）があれば、
//   同じパスワードで一緒に暗号化する。
//   画面は、ある分のデータだけタブを出す（全体タブは data.json と video.json の両方があるとき）。
// パスワードは環境変数 LIVE_PASSWORD、無ければ同じフォルダの .live-password（1行）から読む。どちらも無ければ作る。
// 変えるときは値を書き換えて作り直す。
// 画面はデータが暗号化されていればパスワードを聞き、暗号化されていなければそのまま表示する。
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createCipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dataPath = process.argv[2] || join(here, 'data.json');
const outDir = process.argv[3] || join(here, 'site');
const pwFile = join(here, '.live-password');
if (!process.env.LIVE_PASSWORD && !existsSync(pwFile)) writeFileSync(pwFile, `lt-${randomBytes(9).toString('base64url')}\n`);
const PASSWORD = (process.env.LIVE_PASSWORD || readFileSync(pwFile, 'utf8')).trim();
if (PASSWORD.length < 8) throw new Error('パスワードが短すぎます（8文字以上）');
const ITER = 200000;

const seal = (file) => {
  const plain = JSON.stringify(JSON.parse(readFileSync(file, 'utf8'))); // 形式が壊れていればここで止まる
  const salt = randomBytes(16), iv = randomBytes(12);
  const key = pbkdf2Sync(PASSWORD, salt, ITER, 32, 'sha256');
  const c = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final(), c.getAuthTag()]); // 末尾16バイトが認証タグ
  return JSON.stringify({ s: salt.toString('base64'), i: iv.toString('base64'), d: enc.toString('base64'), n: ITER });
};

mkdirSync(outDir, { recursive: true });
copyFileSync(join(here, 'live-index.html'), join(outDir, 'index.html'));
const done = [];
for (const name of ['data.json', 'video.json', 'cohort.json', 'products.json', 'contract.json', 'starter.json', 'history.json']) {
  const src = name === 'data.json' ? dataPath : join(dirname(dataPath), name);
  if (!existsSync(src)) continue;
  writeFileSync(join(outDir, name), seal(src));
  done.push(name);
}
if (!done.length) throw new Error('データが1つもありません（data.json / video.json / cohort.json など）');
writeFileSync(join(outDir, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
console.log('ok ->', outDir, done.join(', '));
