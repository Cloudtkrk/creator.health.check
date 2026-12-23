// 社内用ページ（クリエイター別 A ＋ 商品トレンド B）を作る。中身はパスワードで暗号化。
// 使い方: node internal-trend-gen.mjs <data.txt> <出力フォルダ> [期間ラベル]
// パスワードは _src/.internal-password（1行）から読む。無ければ作る。
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { pbkdf2Sync, randomBytes, createCipheriv } from 'node:crypto';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const [dataPath, outDir, periodArg] = process.argv.slice(2);
const pwFile = `${here}/.internal-password`;
if (!existsSync(pwFile)) writeFileSync(pwFile, `cap-${randomBytes(6).toString('base64url')}\n`);
const PASSWORD = readFileSync(pwFile, 'utf8').trim();
const ITER = 200000;

// ---- データ読み込み ----
const sections = {};
let cur = null;
for (const l of readFileSync(dataPath, 'utf8').split('\n')) {
  if (l.startsWith('##')) { cur = l.slice(2).trim(); sections[cur] = []; continue; }
  if (cur && l.trim()) sections[cur].push(l.split('|'));
}
const META = Object.fromEntries((sections.META || []).map(([k, v]) => [k, v]));
const PERIOD = periodArg || META.period || '12/1〜12/19';
const ELAPSED = Number(META.elapsed || 19);
const PREV_DAYS = Number(META.prevDays || 30);
const A = sections.A.map(([h, dec, nov, w1, w0, nv, ge, t1, t3, newp, rpv, orr, unit, pd, pk, pp]) => ({
  h, dec: +dec, nov: +nov, w1: +w1, w0: +w0, nv: +nv, ge: +ge, t1: +t1, t3: +t3, newp: +newp, rpv: +rpv, orr: +orr, unit: +unit, pd, pk: +pk, pp,
}));
const B = sections.B.map(([name, g, o, ncr, cr, nv, w1, w0, c1, , , rpv]) => ({
  name, g: +g, o: +o, ncr: +ncr, cr: cr.split(',').filter(Boolean), nv: +nv, w1: +w1, w0: +w0, c1: +c1, rpv: +rpv,
}));
const TV = {};
for (const [h, d, g, o, v, p] of sections.TV || []) (TV[h] ??= []).push({ d, g: +g, o: +o, v: +v, p });

// ---- 共通の部品 ----
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const man = (k) => (k / 10).toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const ratio = (w1, w0) => (w0 >= 10 ? w1 / w0 : w1 > 0 ? 99 : 0);
const sgn = (x) => `${x >= 0 ? '+' : ''}${Math.round(x * 100)}%`;
const chip = (w1, w0) => {
  if (w0 < 10) return w1 > 0 ? ['今週から', 'up'] : ['-', ''];
  const q = w1 / w0;
  return q >= 1.3 ? [`↑ ${sgn(q - 1)}`, 'up'] : q <= 0.7 ? [`↓ ${sgn(q - 1)}`, 'down'] : [`→ ${sgn(q - 1)}`, ''];
};
const card = (n, big, small) => `<div class="card"><div class="cn">${esc(n)}</div><div class="cb">${big}</div><div class="cs">${small}</div></div>`;
const group = (cls, icon, title, hint, items, f) =>
  items.length ? `<section class="grp ${cls}"><h2>${icon} ${title}</h2><p class="hint">${hint}</p><div class="cards">${items.map(f).join('')}</div></section>` : '';
const top = (arr, n) => arr.slice(0, n);

// ---- A: クリエイター ----
const aTags = (r) => {
  const t = [];
  const q = ratio(r.w1, r.w0);
  if (r.w1 >= 100 && q >= 1.3) t.push('up');
  if (r.w0 >= 100 && q <= 0.7) t.push('down');
  if (r.t1 >= 50 && r.dec >= 150) t.push('solo');
  if (r.newp >= 60 && r.dec >= 200) t.push('new');
  if (r.newp <= 25 && r.dec >= 500) t.push('old');
  return t;
};
const aUp = top(A.filter((r) => aTags(r).includes('up')).sort((a, b) => b.w1 - a.w1), 5);
const aDown = top(A.filter((r) => aTags(r).includes('down')).sort((a, b) => b.w0 - a.w0), 5);
const aSolo = top(A.filter((r) => aTags(r).includes('solo')).sort((a, b) => b.dec - a.dec), 5);
const aNew = top(A.filter((r) => aTags(r).includes('new')).sort((a, b) => b.dec - a.dec), 4);
const aOld = top(A.filter((r) => aTags(r).includes('old')).sort((a, b) => b.dec - a.dec), 4);

const aCards =
  group('g-up', '🚀', '伸びている人', '直近7日の売上が前の週より30%以上増えた人（直近7日が10万円以上）', aUp, (r) =>
    card(r.h, `${man(r.w1)}万円`, `直近7日 ・ 前の週の${(r.w1 / r.w0).toFixed(1)}倍`)) +
  group('g-down', '📉', '落ちてきた人', '直近7日の売上が前の週より30%以上減った人（前の週が10万円以上）。面談の候補', aDown, (r) =>
    card(r.h, sgn(r.w1 / r.w0 - 1), `前の週 ${man(r.w0)}万円 → 直近7日 ${man(r.w1)}万円`)) +
  group('g-solo', '⚠️', '1本に頼っている人', '12月の売上の半分以上が上位1本の動画。次の柱を作れるかがカギ', aSolo, (r) =>
    card(r.h, `${r.t1}%`, `が上位1本 ・ 売上 ${man(r.dec)}万円`)) +
  group('g-new', '🆕', '12月の新作で売れている人', '12月に投稿した動画の売上が6割以上。今の型がそのまま効いている', aNew, (r) =>
    card(r.h, `${r.newp}%`, `が12月の投稿 ・ 売上 ${man(r.dec)}万円`)) +
  group('g-old', '📼', '過去の動画で売れ続けている人', '11月以前の動画が売上の75%以上。古い動画の資産がある', aOld, (r) =>
    card(r.h, `${100 - r.newp}%`, `が11月以前の動画 ・ 売上 ${man(r.dec)}万円`));

const kata = (r) => (r.t1 >= 50 ? '1本依存' : r.t1 < 20 && r.ge >= 15 ? '分散（多くの動画で売れている）' : r.t3 >= 70 ? '数本に集中' : '中間');
const aList = A.map((r, i) => {
  const [m, cls] = chip(r.w1, r.w0);
  const daily = r.nov > 0 ? (r.dec / ELAPSED) / (r.nov / PREV_DAYS) - 1 : null;
  const vids = (TV[r.h] || [])
    .map((v) => `<tr><td>${v.d}</td><td>${man(v.g)}万</td><td>${v.o}件</td><td>${v.v}千</td><td class="l">${esc(v.p)}</td></tr>`)
    .join('');
  return `<details class="item" data-tags="${aTags(r).join(' ')}"><summary><span class="rk">${i + 1}</span><span class="nm">${esc(r.h)}</span><span class="sl">${man(r.dec)}<small>万円</small></span><span class="ch ${cls}">${m}</span></summary>
<div class="dt">
<div>11月 <b>${r.nov > 0 ? man(r.nov) + '万円' : '-'}</b>${daily !== null ? `（1日平均で ${sgn(daily)}）` : ''} ／ 直近7日 <b>${man(r.w1)}万円</b> ／ 前の週 <b>${man(r.w0)}万円</b></div>
<div>売れた動画 <b>${r.nv}本</b>（1万円以上 ${r.ge}本）・ 上位1本 <b>${r.t1}%</b> ・ 上位3本 <b>${r.t3}%</b> → <b>${kata(r)}</b></div>
<div>12月に投稿した動画の分 <b>${r.newp}%</b>（${r.newp >= 50 ? '12月の新作で売れている' : r.newp <= 25 ? '過去の動画で売れている' : '新旧まざっている'}）</div>
<div>再生1回あたり <b>${r.rpv.toFixed(2)}円</b> ＝ 受注率 <b>${r.orr}件/千再生</b> × 単価 <b>${r.unit.toLocaleString()}円</b></div>
<div>いちばん売れた動画 <b>${r.pd}投稿 ${man(r.pk)}万円</b> ${esc(r.pp)}</div>
${vids ? `<table class="mini"><tr><th>投稿日</th><th>売上</th><th>受注</th><th>再生</th><th class="l">商品</th></tr>${vids}</table>` : ''}
</div></details>`;
}).join('');

// ---- B: 商品 ----
const bTags = (r) => {
  const t = [];
  const q = ratio(r.w1, r.w0);
  if (r.w1 >= 100 && q >= 1.8) t.push('up');
  if (r.w0 >= 100 && q <= 0.5) t.push('down');
  if (r.ncr >= 3) t.push('many');
  if (r.ncr === 1) t.push('solo');
  return t;
};
const bUp = top(B.filter((r) => bTags(r).includes('up')).sort((a, b) => b.w1 - a.w1), 3);
const bMany = top(B.filter((r) => r.ncr >= 3 && ratio(r.w1, r.w0) >= 0.7).sort((a, b) => b.g - a.g), 4);
const bSolo = top(B.filter((r) => r.ncr === 1 && r.g >= 150 && ratio(r.w1, r.w0) >= 0.7).sort((a, b) => b.g - a.g), 4);
const bDown = top(B.filter((r) => bTags(r).includes('down')).sort((a, b) => b.w0 - a.w0), 3);
const bCards =
  group('g-up', '🔥', '今、勢いがある', '直近7日の売上が、前の週の約2倍以上になった商品', bUp, (r) =>
    card(r.name, `${man(r.w1)}万円`, r.w0 >= 10 && r.w1 / r.w0 < 10 ? `前の週の${(r.w1 / r.w0).toFixed(1)}倍 ・ ${r.ncr}人が販売` : `今週から急に売れ始め ・ ${r.ncr}人が販売`)) +
  group('g-many', '👥', 'みんなが売れている', '3人以上が売っていて、勢いも落ちていない商品。まねしやすい', bMany, (r) => card(r.name, `${r.ncr}人`, `が販売 ・ 売上 ${man(r.g)}万円`)) +
  group('g-solo', '💎', 'まだ1人しか売っていない', '売上は大きいのに、売っているのは1人だけ。広げる余地あり', bSolo, (r) =>
    card(r.name, `${man(r.g)}万円`, `売っているのは ${esc(r.cr[0] || '1人')} ・ 単価 ${Math.round((r.g * 1000) / r.o).toLocaleString()}円`)) +
  group('g-down', '📉', '落ちてきた', '前の週より半分以下になった商品', bDown, (r) =>
    card(r.name, sgn(r.w1 / r.w0 - 1), `前の週 ${man(r.w0)}万円 → 直近7日 ${man(r.w1)}万円`));
const bList = B.map((r, i) => {
  const [m, cls] = chip(r.w1, r.w0);
  return `<details class="item" data-tags="${bTags(r).join(' ')}"><summary><span class="rk">${i + 1}</span><span class="nm">${esc(r.name)}</span><span class="sl">${man(r.g)}<small>万円</small></span><span class="ch ${cls}">${m}</span></summary>
<div class="dt"><div><b>${r.ncr}人</b>が販売 ・ 売れた動画 <b>${r.nv}本</b> ・ 受注 <b>${r.o.toLocaleString()}件</b> ・ 単価 <b>${Math.round((r.g * 1000) / r.o).toLocaleString()}円</b></div>
<div>直近7日 <b>${man(r.w1)}万円</b>（${r.c1}人） ／ 前の週 <b>${man(r.w0)}万円</b></div>
<div>再生1回あたりの売上 <b>${r.rpv.toFixed(2)}円</b>（目安）</div>
<div>売っている人：${esc(r.cr.join('、'))}${r.ncr > r.cr.length ? ` ほか${r.ncr - r.cr.length}人` : ''}</div></div></details>`;
}).join('');

const chips = (defs) =>
  `<div class="chips">${defs.map(([f, t], i) => `<button class="chip${i ? '' : ' on'}" data-f="${f}">${t}</button>`).join('')}</div>`;

const inner = `
<div class="inner-badge">社内用・外部に共有しないでください</div>
<header><h1>CAP 売上トレンド</h1><p class="sub">TikTok Shop 動画売上 ／ ${PERIOD}</p></header>
<div class="tabs"><button class="tab on" data-t="pA">👤 クリエイター別</button><button class="tab" data-t="pB">🛍 商品トレンド</button></div>

<div class="panel" id="pA">
<p class="lead">まずは下のカードだけ見ればOKです。細かい数字は、名前をタップすると開きます。</p>
${aCards}
<section class="all"><h2>📋 すべてのクリエイター（売上が多い順）</h2>
${chips([['all', 'すべて'], ['up', '🚀 伸びている'], ['down', '📉 落ちている'], ['solo', '⚠️ 1本依存'], ['new', '🆕 新作で売れている'], ['old', '📼 過去動画で売れている']])}
<div>${aList}</div></section>
</div>

<div class="panel" id="pB" hidden>
<p class="lead">まずは下のカードだけ見ればOKです。商品名をタップすると細かい数字が開きます。</p>
${bCards}
<section class="all"><h2>📋 すべての商品（売上が多い順）</h2>
${chips([['all', 'すべて'], ['up', '🔥 勢いがある'], ['many', '👥 3人以上'], ['solo', '💎 1人だけ'], ['down', '📉 落ちてきた']])}
<div>${bList}</div></section>
</div>
<footer>売上は動画経由のみ（ライブは含みません）。再生数はその期間内の再生です。「7日比」は直近7日÷その前の7日です。動画売上5万円未満のクリエイターは載せていません。</footer>`;

// ---- 暗号化 ----
const salt = randomBytes(16);
const iv = randomBytes(12);
const key = pbkdf2Sync(PASSWORD, salt, ITER, 32, 'sha256');
const c = createCipheriv('aes-256-gcm', key, iv);
const enc = Buffer.concat([c.update(inner, 'utf8'), c.final(), c.getAuthTag()]);
const payload = JSON.stringify({ s: salt.toString('base64'), i: iv.toString('base64'), d: enc.toString('base64'), n: ITER });

const page = `<!doctype html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>CAP 売上トレンド（社内）</title>
<style>
*{box-sizing:border-box}
body{font-family:-apple-system,'Hiragino Sans',sans-serif;margin:0;color:#222;background:#f6f8f7;line-height:1.6}
#app{max-width:980px;margin:0 auto;padding:16px 16px 48px}
.inner-badge{display:inline-block;background:#fde8e8;color:#c33;font-size:12px;font-weight:700;border-radius:99px;padding:2px 10px;margin-bottom:6px}
h1{font-size:24px;margin:0} h2{font-size:18px;margin:0 0 2px}
.sub{color:#666;margin:2px 0 0;font-size:13px}
.tabs{display:flex;gap:8px;margin:14px 0 4px;position:sticky;top:0;background:#f6f8f7;padding:6px 0;z-index:5}
.tab{flex:1;border:1px solid #bcc;background:#fff;border-radius:10px;padding:10px;font-size:15px;font-weight:700;cursor:pointer}
.tab.on{background:#0a7;color:#fff;border-color:#0a7}
.lead{background:#fff;border:1px solid #dde;border-radius:10px;padding:10px 14px;margin:10px 0;font-size:14px}
.grp{margin:22px 0}.hint{margin:0 0 8px;color:#666;font-size:13px}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px}
.card{background:#fff;border-radius:12px;padding:12px 14px;border:1px solid #e3e8e6;border-top:4px solid #0a7}
.g-up .card{border-top-color:#f60}.g-many .card{border-top-color:#07c}.g-solo .card{border-top-color:#85c}.g-down .card{border-top-color:#c33}.g-new .card{border-top-color:#0a7}.g-old .card{border-top-color:#a80}
.cn{font-size:13px;color:#333;min-height:2.6em;font-weight:600;word-break:break-all}
.cb{font-size:26px;font-weight:700;margin-top:4px}.cs{font-size:12px;color:#666}
.all{margin-top:34px}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 10px}
.chip{border:1px solid #bcc;background:#fff;border-radius:99px;padding:6px 12px;font-size:13px;cursor:pointer}
.chip.on{background:#0a7;color:#fff;border-color:#0a7}
.item{background:#fff;border:1px solid #e3e8e6;border-radius:10px;margin:6px 0}
.item summary{list-style:none;display:flex;align-items:center;gap:10px;padding:10px 12px;cursor:pointer}
.item summary::-webkit-details-marker{display:none}
.rk{width:22px;color:#999;font-size:12px;text-align:center}
.nm{flex:1;font-size:14px;font-weight:600;min-width:0;word-break:break-all}
.sl{font-size:18px;font-weight:700;white-space:nowrap}.sl small{font-size:11px;font-weight:400;color:#666}
.ch{font-size:12px;border-radius:99px;padding:3px 9px;background:#eef1f0;color:#555;white-space:nowrap;min-width:64px;text-align:center}
.ch.up{background:#e1f5ec;color:#087;font-weight:700}.ch.down{background:#fde8e8;color:#c33;font-weight:700}
.dt{padding:2px 14px 12px 44px;font-size:13px;color:#444}.dt div{margin-top:3px}
.mini{border-collapse:collapse;margin-top:8px;font-size:12px}.mini th,.mini td{border:1px solid #e3e8e6;padding:2px 8px;text-align:right;white-space:nowrap}.mini th{background:#f3f6f5}.mini .l{text-align:left;white-space:normal}
footer{margin-top:26px;color:#777;font-size:12px}
.hide{display:none}
#gate{max-width:360px;margin:18vh auto;padding:24px;text-align:center}
#gate input{font-size:16px;padding:8px 10px;width:70%;border:1px solid #bbb;border-radius:6px}
#gate button{font-size:16px;padding:8px 14px;border:0;border-radius:6px;background:#0a7;color:#fff;cursor:pointer}
#err{color:#c33;min-height:1.4em;font-size:13px}
@media(max-width:520px){.sl{font-size:16px}.nm{font-size:13px}.dt{padding-left:14px}.mini{display:block;overflow-x:auto}}
</style></head><body>
<div id="gate"><h1 style="font-size:18px">CAP 売上トレンド（社内）</h1>
<p style="font-size:13px;color:#666">パスワードを入力してください（一度入力すれば、この端末では次回から入力不要です）</p>
<form id="f"><input id="pw" type="password" autocomplete="off" autofocus> <button>開く</button></form><div id="err"></div></div>
<div id="app" hidden></div>
<script>
const P=${payload};
const b64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function open(pw){
  const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:b64(P.s),iterations:P.n,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['decrypt']);
  return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(P.i)},key,b64(P.d)));
}
async function go(pw,silent){
  try{
    const html=await open(pw);
    document.getElementById('app').innerHTML=html;
    document.getElementById('app').hidden=false;
    document.getElementById('gate').hidden=true;
    localStorage.setItem('it_pw',pw);
  }catch(e){
    if(!silent)document.getElementById('err').textContent='パスワードが違います';
    else localStorage.removeItem('it_pw');
  }
}
document.getElementById('f').addEventListener('submit',e=>{e.preventDefault();go(document.getElementById('pw').value.trim(),false);});
document.getElementById('app').addEventListener('click',e=>{
  const t=e.target.closest('.tab');
  if(t){document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('on',x===t));document.querySelectorAll('.panel').forEach(p=>p.hidden=p.id!==t.dataset.t);window.scrollTo(0,0);return;}
  const b=e.target.closest('.chip');if(!b)return;
  const p=b.closest('.panel');
  p.querySelectorAll('.chip').forEach(x=>x.classList.toggle('on',x===b));
  const f=b.dataset.f;
  p.querySelectorAll('.item').forEach(it=>it.classList.toggle('hide',f!=='all'&&!(it.dataset.tags||'').split(' ').includes(f)));
});
const saved=localStorage.getItem('it_pw');if(saved)go(saved,true);
</script></body></html>`;

mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/index.html`, page);
writeFileSync(`${outDir}/robots.txt`, 'User-agent: *\nDisallow: /\n');
console.log('ok A', A.length, 'B', B.length, '->', `${outDir}/index.html`);
