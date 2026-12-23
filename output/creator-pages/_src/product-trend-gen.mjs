// 商品トレンド（B）の公開ページを作る。中身はパスワードで暗号化し、ページ側で復号して表示する。
// 使い方: node product-trend-gen.mjs <data.txt> <出力フォルダ> [期間ラベル]
//   data.txt の「##B」ブロック（商品|12月売上k|受注|人数|売っている人|動画本数|直近7日k|前7日k|直近7日人数|前7日人数|主役動画数|再生あたり売上）を読む。
//   売っている人（ハンドル）は公開側に出さない。
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pbkdf2Sync, randomBytes, createCipheriv } from 'node:crypto';

const [dataPath, outDir, periodArg] = process.argv.slice(2);
const pwFile = `${dirname(fileURLToPath(import.meta.url))}/.public-password`;
if (!existsSync(pwFile)) writeFileSync(pwFile, `pt-${randomBytes(6).toString('base64url')}\n`);
const PASSWORD = readFileSync(pwFile, 'utf8').trim();
const ITER = 200000;

const lines = readFileSync(dataPath, 'utf8').split('\n');
const metaAt = lines.findIndex((l) => l.trim() === '##META');
const metaPeriod = metaAt >= 0 ? (lines.slice(metaAt + 1).find((l) => l.startsWith('period|')) || '').split('|')[1] : '';
const PERIOD = periodArg || metaPeriod || '12/1〜12/19';
const start = lines.findIndex((l) => l.trim() === '##B');
const rows = [];
for (let i = start + 1; i < lines.length && !lines[i].startsWith('##'); i++) {
  if (!lines[i].trim()) continue;
  const [name, g, o, ncr, , nv, w1, w0, c1, , , rpv] = lines[i].split('|');
  rows.push({ name, g: +g, o: +o, ncr: +ncr, nv: +nv, w1: +w1, w0: +w0, c1: +c1, rpv: +rpv });
}

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const man = (k) => (k / 10).toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const mom = (w1, w0) => {
  if (w0 === 0) return w1 > 0 ? ['新規', 'up'] : ['-', ''];
  const r = w1 / w0 - 1;
  const t = `${r >= 0 ? '+' : ''}${Math.round(r * 100)}%`;
  return r >= 0.3 ? [`↑ ${t}`, 'up'] : r <= -0.3 ? [`↓ ${t}`, 'down'] : [`→ ${t}`, ''];
};

const ratio = (r) => (r.w0 > 0 ? r.w1 / r.w0 : r.w1 > 0 ? 99 : 0);
const tags = (r) => {
  const t = [];
  const q = ratio(r);
  if (r.w1 >= 100 && q >= 1.8) t.push('up');
  if (r.w0 >= 100 && q <= 0.5) t.push('down');
  if (r.ncr >= 3) t.push('many');
  if (r.ncr === 1) t.push('solo');
  return t;
};
const chipText = (r) => {
  const q = ratio(r);
  if (r.w0 < 10) return r.w1 > 0 ? ['今週から', 'up'] : ['-', ''];
  const t = `${q >= 1 ? '+' : ''}${Math.round((q - 1) * 100)}%`;
  return q >= 1.3 ? [`↑ ${t}`, 'up'] : q <= 0.7 ? [`↓ ${t}`, 'down'] : [`→ ${t}`, ''];
};
const top = (arr, n) => arr.slice(0, n);
const ups = top(rows.filter((r) => tags(r).includes('up')).sort((a, b) => b.w1 - a.w1), 3);
const manys = top(rows.filter((r) => r.ncr >= 3 && ratio(r) >= 0.7).sort((a, b) => b.g - a.g), 4);
const solos = top(rows.filter((r) => r.ncr === 1 && r.g >= 150 && ratio(r) >= 0.7).sort((a, b) => b.g - a.g), 4);
const downs = top(rows.filter((r) => tags(r).includes('down')).sort((a, b) => b.w0 - a.w0), 3);

const card = (r, big, small) => `<div class="card"><div class="cn">${esc(r.name)}</div><div class="cb">${big}</div><div class="cs">${small}</div></div>`;
const group = (cls, icon, title, hint, items, f) =>
  items.length
    ? `<section class="grp ${cls}"><h2>${icon} ${title}</h2><p class="hint">${hint}</p><div class="cards">${items.map(f).join('')}</div></section>`
    : '';

const top3 =
  group('g-up', '🔥', '今、勢いがある', '直近7日の売上が、前の週の約2倍以上になった商品', ups, (r) =>
    card(r, `${man(r.w1)}万円`, r.w0 >= 10 && r.w1 / r.w0 < 10 ? `前の週の${(r.w1 / r.w0).toFixed(1)}倍 ・ ${r.ncr}人が販売` : `今週から急に売れ始め ・ ${r.ncr}人が販売`)) +
  group('g-many', '👥', 'みんなが売れている', '3人以上が売っていて、勢いも落ちていない商品。まねしやすい', manys, (r) =>
    card(r, `${r.ncr}人`, `が販売 ・ 売上 ${man(r.g)}万円`)) +
  group('g-solo', '💎', 'まだ1人しか売っていない', '売上は大きいのに、売っているのは1人だけ。広げる余地あり', solos, (r) =>
    card(r, `${man(r.g)}万円`, `売っているのは1人 ・ 単価 ${Math.round((r.g * 1000) / r.o).toLocaleString()}円`)) +
  group('g-down', '📉', '落ちてきた', '前の週より半分以下になった商品。今から始めるのは慎重に', downs, (r) =>
    card(r, `${Math.round((ratio(r) - 1) * 100)}%`, `前の週 ${man(r.w0)}万円 → 直近7日 ${man(r.w1)}万円`));

const list = rows
  .map((r, i) => {
    const [m, cls] = chipText(r);
    const unit = Math.round((r.g * 1000) / r.o).toLocaleString();
    return `<details class="item" data-tags="${tags(r).join(' ')}"><summary><span class="rk">${i + 1}</span><span class="nm">${esc(r.name)}</span><span class="sl">${man(r.g)}<small>万円</small></span><span class="ch ${cls}">${m}</span></summary>
<div class="dt"><div><b>${r.ncr}人</b>が販売 ・ 売れた動画 <b>${r.nv}本</b> ・ 受注 <b>${r.o.toLocaleString()}件</b> ・ 単価 <b>${unit}円</b></div>
<div>直近7日 <b>${man(r.w1)}万円</b>（${r.c1}人） ／ 前の週 <b>${man(r.w0)}万円</b></div>
<div>再生1回あたりの売上 <b>${r.rpv.toFixed(2)}円</b>（目安）</div></div></details>`;
  })
  .join('');

const inner = `
<header><h1>売れている商品トレンド</h1><p class="sub">TikTok Shop 動画売上 ／ ${PERIOD}</p></header>
<p class="lead">まずは下の4つだけ見ればOKです。細かい数字は、商品名をタップすると開きます。</p>
${top3}
<section class="all"><h2>📋 すべての商品（売上が多い順）</h2>
<div class="chips"><button class="chip on" data-f="all">すべて</button><button class="chip" data-f="up">🔥 勢いがある</button><button class="chip" data-f="many">👥 3人以上</button><button class="chip" data-f="solo">💎 1人だけ</button><button class="chip" data-f="down">📉 落ちてきた</button></div>
<div id="list">${list}</div></section>
<footer>売上は動画経由のみ（ライブは含みません）。「7日比」は直近7日÷その前の7日です。</footer>`;

// 暗号化（PBKDF2-SHA256 → AES-256-GCM）
const salt = randomBytes(16);
const iv = randomBytes(12);
const key = pbkdf2Sync(PASSWORD, salt, ITER, 32, 'sha256');
const c = createCipheriv('aes-256-gcm', key, iv);
const enc = Buffer.concat([c.update(inner, 'utf8'), c.final(), c.getAuthTag()]); // 末尾16バイトが認証タグ
const payload = JSON.stringify({ s: salt.toString('base64'), i: iv.toString('base64'), d: enc.toString('base64'), n: ITER });

const page = `<!doctype html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>売れている商品トレンド</title>
<style>
*{box-sizing:border-box}
body{font-family:-apple-system,'Hiragino Sans',sans-serif;margin:0;color:#222;background:#f6f8f7;line-height:1.6}
#app{max-width:960px;margin:0 auto;padding:20px 16px 48px}
h1{font-size:24px;margin:0} h2{font-size:18px;margin:0 0 2px}
.sub{color:#666;margin:2px 0 0;font-size:13px}
.lead{background:#fff;border:1px solid #dde;border-radius:10px;padding:10px 14px;margin:14px 0;font-size:14px}
.grp{margin:22px 0}.hint{margin:0 0 8px;color:#666;font-size:13px}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px}
.card{background:#fff;border-radius:12px;padding:12px 14px;border:1px solid #e3e8e6;border-top:4px solid #0a7}
.g-up .card{border-top-color:#f60}.g-many .card{border-top-color:#07c}.g-solo .card{border-top-color:#85c}.g-down .card{border-top-color:#c33}
.cn{font-size:13px;color:#333;min-height:2.6em;font-weight:600}
.cb{font-size:26px;font-weight:700;margin-top:4px}.cs{font-size:12px;color:#666}
.all{margin-top:34px}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 10px}
.chip{border:1px solid #bcc;background:#fff;border-radius:99px;padding:6px 12px;font-size:13px;cursor:pointer}
.chip.on{background:#0a7;color:#fff;border-color:#0a7}
.item{background:#fff;border:1px solid #e3e8e6;border-radius:10px;margin:6px 0}
.item summary{list-style:none;display:flex;align-items:center;gap:10px;padding:10px 12px;cursor:pointer}
.item summary::-webkit-details-marker{display:none}
.rk{width:22px;color:#999;font-size:12px;text-align:center}
.nm{flex:1;font-size:14px;font-weight:600;min-width:0}
.sl{font-size:18px;font-weight:700;white-space:nowrap}.sl small{font-size:11px;font-weight:400;color:#666}
.ch{font-size:12px;border-radius:99px;padding:3px 9px;background:#eef1f0;color:#555;white-space:nowrap;min-width:64px;text-align:center}
.ch.up{background:#e1f5ec;color:#087;font-weight:700}.ch.down{background:#fde8e8;color:#c33;font-weight:700}
.dt{padding:2px 14px 12px 44px;font-size:13px;color:#444}.dt div{margin-top:3px}
footer{margin-top:26px;color:#777;font-size:12px}
.hide{display:none}
#gate{max-width:360px;margin:18vh auto;padding:24px;text-align:center}
#gate input{font-size:16px;padding:8px 10px;width:70%;border:1px solid #bbb;border-radius:6px}
#gate button{font-size:16px;padding:8px 14px;border:0;border-radius:6px;background:#0a7;color:#fff;cursor:pointer}
#err{color:#c33;min-height:1.4em;font-size:13px}
@media(max-width:520px){.sl{font-size:16px}.nm{font-size:13px}.dt{padding-left:14px}}
</style></head><body>
<div id="gate"><h1 style="font-size:18px">売れている商品トレンド</h1>
<p style="font-size:13px;color:#666">パスワードを入力してください（一度入力すれば、この端末では次回から入力不要です）</p>
<form id="f"><input id="pw" type="password" autocomplete="off" autofocus> <button>開く</button></form><div id="err"></div></div>
<div id="app" hidden></div>
<script>
const P=${payload};
const b64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function open(pw){
  const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:b64(P.s),iterations:P.n,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['decrypt']);
  const buf=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(P.i)},key,b64(P.d));
  return new TextDecoder().decode(buf);
}
async function go(pw,silent){
  try{
    const html=await open(pw);
    document.getElementById('app').innerHTML=html;
    document.getElementById('app').hidden=false;
    document.getElementById('gate').hidden=true;
    localStorage.setItem('pt_pw',pw);
  }catch(e){
    if(!silent)document.getElementById('err').textContent='パスワードが違います';
    else localStorage.removeItem('pt_pw');
  }
}
document.getElementById('f').addEventListener('submit',e=>{e.preventDefault();go(document.getElementById('pw').value.trim(),false);});
document.getElementById('app').addEventListener('click',e=>{const b=e.target.closest('.chip');if(!b)return;document.querySelectorAll('.chip').forEach(x=>x.classList.toggle('on',x===b));const f=b.dataset.f;document.querySelectorAll('.item').forEach(it=>it.classList.toggle('hide',f!=='all'&&!(it.dataset.tags||'').split(' ').includes(f)));});
const saved=localStorage.getItem('pt_pw');if(saved)go(saved,true);
</script></body></html>`;

mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/index.html`, page);
writeFileSync(`${outDir}/robots.txt`, 'User-agent: *\nDisallow: /\n');
console.log('ok', rows.length, 'rows ->', `${outDir}/index.html`);
