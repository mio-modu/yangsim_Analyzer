#!/usr/bin/env node
/* 공개 문서 두 개를 **생성한다.**
   ------------------------------------------------------------
   ① ETHICS.md 의 가중치 표를 index.html 의 Q 배열에서 다시 쓴다.
   ② ETHICS.md → ethics.html, PRIVACY.md → privacy.html 로 렌더한다.

   이 파일이 있는 까닭은 하나다 — **같은 내용을 두 번 적지 않는다.**

   가중치를 ETHICS.md 에 손으로 베끼면 「가중치를 고치면 세 곳이 한꺼번에
   바뀐다」는 성질이 깨지고 네 번째 자리가 생긴다. 약속 문장을 .md 와
   .html 에 따로 적으면 다섯 번째가 생긴다. 실제로 그런 일이 이 저장소에
   이미 있었다 — SETUP.md 와 llms.txt 의 유형 이름이 README 와 달랐다.
   사람이 두 군데를 같이 고치는 일은 일어나지 않는다.

   그래서 **.md 가 유일한 원본이고 .html 은 그 그림자다.**

   쓰기:  node tools/gen-docs.js          # 네 파일을 맞춰 쓴다
          node tools/gen-docs.js --check  # 어긋나면 1 로 끝낸다(CI용)
*/
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const HTML = path.join(ROOT, 'index.html');
const DOC  = path.join(ROOT, 'ETHICS.md');
const PRIV = path.join(ROOT, 'PRIVACY.md');
const PAGES = [
  {md: DOC,  html: path.join(ROOT, 'ethics.html'),
   title: '윤리 설계 — 양심 좌표', desc: '양심 좌표가 무엇을 약속하는가. 판단 기준(가중치) 전체 공개, 어느 전통의 판단인지, 모은 데이터를 어떻게 쓰는지, 자기 응답을 빼내는 방법.'},
  {md: PRIV, html: path.join(ROOT, 'privacy.html'),
   title: '개인정보처리방침 — 양심 좌표', desc: '양심 좌표가 처리하는 항목, 목적, 보유기간, 처리위탁과 국외이전, 이용자의 권리와 그 한계.'}
];
const BEGIN = '<!-- WEIGHTS:BEGIN -->';
const END   = '<!-- WEIGHTS:END -->';

/* index.html 에서 `const Q = [ ... ];` 만 떼어 온다.
   괄호를 세어 끝을 찾는다 — 정규식으로 끝을 잡으면 문항 안의 ] 에 걸린다. */
function readQ(src){
  const at = src.indexOf('const Q = [');
  if(at < 0) throw new Error('index.html 에서 `const Q = [` 를 못 찾았습니다.');
  const open = src.indexOf('[', at);
  let depth = 0, inStr = null, i = open;
  for(; i < src.length; i++){
    const c = src[i];
    if(inStr){ if(c === '\\'){ i++; continue; } if(c === inStr) inStr = null; continue; }
    if(c === "'" || c === '"' || c === '`'){ inStr = c; continue; }
    if(c === '[') depth++;
    else if(c === ']'){ depth--; if(depth === 0) break; }
  }
  if(depth !== 0) throw new Error('Q 배열의 끝을 못 찾았습니다.');
  const lit = src.slice(open, i + 1);
  return Function('"use strict";return (' + lit + ')')();
}

/* index.html 의 HCQ_SPAN 과 **같은 셈**이어야 한다.
   합의 분포를 접어서 센다 — 전수 열거 없이 한순간에 끝난다. */
function span(Q){
  let dist = new Map([[0, 1]]);
  Q.forEach(q => {
    const ws = q.o.flatMap(o => o.r.map(r => r.w)), nx = new Map();
    dist.forEach((n, sum) => ws.forEach(w => { const k = sum + w; nx.set(k, (nx.get(k) || 0) + n); }));
    dist = nx;
  });
  const hist = new Map(); let total = 0;
  dist.forEach((n, sum) => { const h = Math.round(sum / Q.length);
    hist.set(h, (hist.get(h) || 0) + n); total += n; });
  const keys = [...hist.keys()].sort((a, b) => a - b);
  let acc = 0, mid = keys[0];
  for(const k of keys){ acc += hist.get(k); if(acc >= total / 2){ mid = k; break; } }
  const combos = Q.reduce((a, q) => a * q.o.reduce((b, o) => b + o.r.length, 0), 1);
  return { lo: keys[0], hi: keys[keys.length - 1], mid, combos, slots: keys.length };
}

const esc = s => String(s).replace(/\|/g, '\\|');

function table(Q){
  const sp = span(Q);
  const L = [];
  L.push('');
  L.push('> 이 표는 `index.html` 의 `Q` 배열에서 **생성한 것**입니다.');
  L.push('> 손으로 적지 않습니다 — `node tools/gen-docs.js` 가 다시 씁니다.');
  L.push('> 가중치를 고치면 화면·카드·공유 문구와 이 표가 **한꺼번에** 따라 바뀝니다.');
  L.push('');
  L.push(`답 조합 **${sp.combos.toLocaleString('en-US')}가지**를 전부 재면 따뜻함은 ` +
         `**${sp.lo}~${sp.hi}** 사이에만 놓이고(0~100 눈금 101칸 가운데 ${sp.slots}칸), ` +
         `가운데값은 **${sp.mid}** 입니다. 「따뜻함 ${sp.mid}」이 한가운데입니다.`);
  L.push('');

  Q.forEach((q, qi) => {
    const ws = q.o.flatMap(o => o.r.map(r => r.w));
    const lo = Math.min(...ws), hi = Math.max(...ws);
    const avg = (ws.reduce((a, b) => a + b, 0) / ws.length).toFixed(1);
    L.push(`### Q${qi + 1}. ${esc(q.tag)}`);
    L.push('');
    L.push(`> ${esc(q.q)}`);
    L.push('');
    L.push(`가중치 폭 \`${lo}~${hi}\` · 평균 \`${avg}\``);
    L.push('');
    L.push('| 선택 | 이유 | 가중치 |');
    L.push('|---|---|---|');
    q.o.forEach(o => {
      o.r.forEach((r, ri) => {
        L.push(`| ${ri === 0 ? `**${esc(o.t)}**` : ''} | ${esc(r.t)} | \`${r.w}\` |`);
      });
    });
    L.push('');
  });
  return L.join('\n');
}

/* ── 마크다운 → HTML ────────────────────────────────────────
   온전한 마크다운 구현이 아니다. **이 저장소의 .md 가 실제로 쓰는 것만**
   다룬다: 제목, 인용, 표, 가로줄, 목록, 굵게/기울임/코드/링크.
   밖에서 받아 온 문서를 넣는 용도가 아니므로 이 범위로 충분하다.
   쓰지 않는 문법을 지원하면 쓰지 않는 코드를 검사해야 한다. */

const hesc = s => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* .md 끼리의 링크는 사이트 주소로 바꾼다. 방문자는 깃허브로 보내지 않는다. */
const MD2URL = { 'ETHICS.md': '/ethics', 'PRIVACY.md': '/privacy' };

function inline(src){
  /* 코드 먼저 떼어 둔다 — 코드 안의 * 와 [ 를 문법으로 읽으면 안 된다. */
  const code = [];
  let t = src.replace(/`([^`]+)`/g, (_, c) => {
    code.push(c); return '\u0000' + (code.length - 1) + '\u0000';
  });
  t = hesc(t);
  t = t.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, txt, href) => {
    const h = MD2URL[href] || href;
    const ext = /^https?:\/\//.test(h) ? ' target="_blank" rel="noopener"' : '';
    return `<a href="${hesc(h)}"${ext}>${txt}</a>`;
  });
  t = t.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g,
    (_, pre, url) => `${pre}<a href="${url}" target="_blank" rel="noopener">${url}</a>`);
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${hesc(code[+i])}</code>`);
}

/* 표 한 줄을 칸으로 쪼갠다. `\|` 는 칸 구분이 아니라 글자 | 다. */
function cells(line){
  const out = []; let cur = '';
  const body = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  for(let i = 0; i < body.length; i++){
    if(body[i] === '\\' && body[i + 1] === '|'){ cur += '|'; i++; continue; }
    if(body[i] === '|'){ out.push(cur); cur = ''; continue; }
    cur += body[i];
  }
  out.push(cur);
  return out.map(c => c.trim());
}

const isTableRow = l => /^\s*\|/.test(l);
const isTableSep = l => /^\s*\|[\s:|-]+\|?\s*$/.test(l) && /-/.test(l);

function render(md){
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0, para = [];

  const flush = () => {
    if(para.length){ out.push(`<p>${inline(para.join(' '))}</p>`); para = []; }
  };

  while(i < lines.length){
    const l = lines[i];

    if(!l.trim()){ flush(); i++; continue; }

    /* 생성 블록 표식은 화면에 내보내지 않는다. */
    if(/^<!--/.test(l.trim())){ flush(); i++; continue; }

    if(/^---+\s*$/.test(l)){ flush(); out.push('<hr>'); i++; continue; }

    const h = l.match(/^(#{1,4})\s+(.*)$/);
    if(h){ flush(); const n = h[1].length;
      out.push(`<h${n}>${inline(h[2].trim())}</h${n}>`); i++; continue; }

    if(/^>\s?/.test(l)){
      flush(); const buf = [];
      while(i < lines.length && /^>\s?/.test(lines[i])){
        buf.push(lines[i].replace(/^>\s?/, '')); i++;
      }
      out.push(`<blockquote>${render(buf.join('\n'))}</blockquote>`);
      continue;
    }

    if(isTableRow(l)){
      flush();
      const rows = [];
      while(i < lines.length && isTableRow(lines[i])){ rows.push(lines[i]); i++; }
      const head = cells(rows[0]);
      const body = rows.slice(isTableSep(rows[1] || '') ? 2 : 1).map(cells);
      out.push('<div class="tw"><table><thead><tr>'
        + head.map(c => `<th>${inline(c)}</th>`).join('')
        + '</tr></thead><tbody>'
        + body.map(r => '<tr>' + r.map(c => `<td>${inline(c)}</td>`).join('') + '</tr>').join('')
        + '</tbody></table></div>');
      continue;
    }

    const li = l.match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
    if(li){
      flush();
      const ordered = /\d/.test(li[2]);
      const items = [];
      while(i < lines.length){
        const m = lines[i].match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
        if(m && /\d/.test(m[2]) === ordered){
          items.push([m[3]]); i++;
          /* 들여쓴 다음 줄은 같은 항목의 이어지는 글이다. */
          while(i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*]|\d+\.)\s/.test(lines[i])){
            items[items.length - 1].push(lines[i].trim()); i++;
          }
          continue;
        }
        break;
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>` + items.map(p => `<li>${inline(p.join(' '))}</li>`).join('') + `</${tag}>`);
      continue;
    }

    para.push(l.trim()); i++;
  }
  flush();
  return out.join('\n');
}

/* 사이트와 같은 눈으로 보이게 한다. index.html 의 색과 글꼴을 그대로 쓴다. */
function page({title, desc, body}){
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${hesc(title)}</title>
<meta name="description" content="${hesc(desc)}">
<meta name="theme-color" content="#07090B">
<meta property="og:type" content="article">
<meta property="og:title" content="${hesc(title)}">
<meta property="og:description" content="${hesc(desc)}">
<meta property="og:image" content="https://yangsimanalyzer.vercel.app/og.jpg">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="https://yangsimanalyzer.vercel.app/og.jpg">
<link rel="icon" href="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 32 32%22><rect width=%2232%22 height=%2232%22 fill=%22%2307090B%22/><circle cx=%2216%22 cy=%2216%22 r=%229%22 fill=%22none%22 stroke=%22%23E0A93B%22 stroke-width=%221.5%22/><circle cx=%2221%22 cy=%2211%22 r=%222.6%22 fill=%22%23E0A93B%22/></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Nanum+Myeongjo:wght@400;700;800&family=Noto+Sans+KR:wght@300;400;500;700&family=JetBrains+Mono:wght@400;500&display=swap">
<style>
:root{
  --void:#07090B; --panel:#0E1216; --panel-2:#151B21; --edge:#1E272F;
  --ink:#E8EDF2; --ink-dim:#95A3AF; --ink-faint:#7A8894; --warm:#E0A93B;
  --serif:'Nanum Myeongjo', Georgia, serif;
  --sans:'Noto Sans KR', -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
  --mono:'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  color-scheme: dark;
}
*{box-sizing:border-box}
body{margin:0;background:var(--void);color:var(--ink);font-family:var(--sans);
  font-weight:300;line-height:1.85;-webkit-font-smoothing:antialiased;
  padding-left:max(20px, env(safe-area-inset-left, 0px));
  padding-right:max(20px, env(safe-area-inset-right, 0px));
  padding-block:0 96px;overflow-wrap:break-word}
.doc{max-width:720px;margin:0 auto}
nav{padding:26px 0 0;font-family:var(--mono);font-size:11px;letter-spacing:.12em;
  text-transform:uppercase}
nav a{color:var(--ink-faint);text-decoration:none;border-bottom:1px solid transparent}
nav a:hover,nav a:focus-visible{color:var(--warm);border-bottom-color:var(--warm)}
nav span{color:var(--edge);margin:0 10px}
h1{font-family:var(--serif);font-weight:800;font-size:clamp(26px,6.4vw,36px);
  line-height:1.25;margin:40px 0 24px;letter-spacing:-.01em;text-wrap:balance}
h2{font-family:var(--serif);font-weight:700;font-size:clamp(20px,4.6vw,25px);
  line-height:1.4;margin:60px 0 18px;padding-top:4px;text-wrap:balance}
h3{font-family:var(--sans);font-weight:700;font-size:16px;letter-spacing:.01em;
  margin:36px 0 12px;color:var(--warm)}
h4{font-weight:700;font-size:15px;margin:26px 0 10px}
p{margin:0 0 18px;font-size:15.5px}
strong{font-weight:700;color:#FFF}
em{font-style:normal;color:var(--ink-faint)}
a{color:var(--warm);text-decoration:none;border-bottom:1px solid rgba(224,169,59,.42)}
a:hover,a:focus-visible{border-bottom-color:var(--warm)}
hr{border:none;border-top:1px solid var(--edge);margin:52px 0}
ul,ol{margin:0 0 20px;padding-left:1.35em}
li{margin-bottom:9px;font-size:15.5px}
li::marker{color:var(--ink-faint)}
code{font-family:var(--mono);font-size:.86em;background:var(--panel-2);
  border:1px solid var(--edge);border-radius:2px;padding:1px 5px;color:#D7E3EC}
blockquote{margin:0 0 22px;padding:14px 18px;background:var(--panel);
  border-left:2px solid var(--warm);border-radius:0 2px 2px 0}
blockquote p{margin:0 0 10px;font-size:14.5px;color:var(--ink-dim)}
blockquote p:last-child{margin-bottom:0}
blockquote strong{color:var(--ink)}
.tw{overflow-x:auto;margin:0 0 24px;border:1px solid var(--edge);border-radius:2px;
  -webkit-overflow-scrolling:touch}
table{border-collapse:collapse;width:100%;font-size:14px;min-width:min(100%,460px)}
th,td{padding:11px 14px;text-align:left;vertical-align:top;
  border-bottom:1px solid var(--edge)}
th{background:var(--panel-2);font-weight:700;font-size:12px;letter-spacing:.06em;
  color:var(--ink-dim);white-space:nowrap}
tbody tr:last-child td{border-bottom:none}
td code{white-space:nowrap}
footer{margin-top:64px;padding-top:26px;border-top:1px solid var(--edge);
  font-family:var(--mono);font-size:11px;color:var(--ink-faint);letter-spacing:.04em}
footer a{color:var(--ink-faint);border-bottom-color:var(--edge)}
footer a:hover{color:var(--warm);border-bottom-color:var(--warm)}
@media (max-width:480px){ body{line-height:1.8} p,li{font-size:15px} }
</style>
</head>
<body>
<div class="doc">
<nav><a href="/">&larr; 양심 좌표</a><span>·</span><a href="/ethics">윤리 설계</a><span>·</span><a href="/privacy">개인정보처리방침</a></nav>
${body}
<footer>
  양심 좌표 · <a href="/ethics">윤리 설계</a> · <a href="/privacy">개인정보처리방침</a> ·
  <a href="https://github.com/mio-modu/yangsim_Analyzer" target="_blank" rel="noopener">소스</a><br>
  이 문서는 저장소의 마크다운에서 생성됩니다 — 같은 내용을 두 번 적지 않습니다.
</footer>
</div>
</body>
</html>
`;
}

function main(){
  const check = process.argv.includes('--check');
  const Q = readQ(fs.readFileSync(HTML, 'utf8'));
  const block = BEGIN + '\n' + table(Q) + END;
  const problems = [], done = [];

  /* ① ETHICS.md 의 가중치 표 */
  if(!fs.existsSync(DOC)){
    console.error(`ETHICS.md 가 없습니다. 먼저 ${BEGIN} / ${END} 표식을 넣어 두십시오.`);
    process.exit(2);
  }
  const doc = fs.readFileSync(DOC, 'utf8');
  const b = doc.indexOf(BEGIN), e = doc.indexOf(END);
  if(b < 0 || e < 0 || e < b){
    console.error(`ETHICS.md 안에서 ${BEGIN} / ${END} 표식을 못 찾았습니다.`);
    process.exit(2);
  }
  const nextDoc = doc.slice(0, b) + block + doc.slice(e + END.length);
  if(nextDoc !== doc){
    if(check) problems.push('ETHICS.md 의 가중치 표가 index.html 과 어긋납니다.');
    else { fs.writeFileSync(DOC, nextDoc); done.push('ETHICS.md 가중치 표'); }
  }

  /* ② .md → .html */
  PAGES.forEach(pg => {
    if(!fs.existsSync(pg.md)){
      problems.push(`${path.basename(pg.md)} 가 없습니다.`); return;
    }
    const src = pg.md === DOC ? nextDoc : fs.readFileSync(pg.md, 'utf8');
    const html = page({title: pg.title, desc: pg.desc, body: render(src)});
    const cur = fs.existsSync(pg.html) ? fs.readFileSync(pg.html, 'utf8') : null;
    if(cur === html) return;
    if(check) problems.push(`${path.basename(pg.html)} 가 ${path.basename(pg.md)} 와 어긋납니다.`);
    else { fs.writeFileSync(pg.html, html); done.push(path.basename(pg.html)); }
  });

  if(check){
    if(problems.length){
      problems.forEach(m => console.error('✗ ' + m));
      console.error('\n`node tools/gen-docs.js` 를 돌리세요.');
      process.exit(1);
    }
    console.log('✓ ETHICS.md · PRIVACY.md · ethics.html · privacy.html 가 서로 맞습니다.');
    return;
  }
  const sp = span(Q);
  console.log(done.length ? '다시 썼습니다 — ' + done.join(', ') : '고칠 것이 없습니다.');
  console.log(`문항 ${Q.length}개 · 조합 ${sp.combos.toLocaleString('en-US')}가지 · 눈금 ${sp.lo}~${sp.hi} 가운데 ${sp.mid}`);
}
main();
