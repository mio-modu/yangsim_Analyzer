#!/usr/bin/env node
/* ETHICS.md 의 가중치 표를 index.html 의 Q 배열에서 생성한다.
   ------------------------------------------------------------
   이 파일이 있는 까닭: 가중치를 ETHICS.md 에 손으로 베껴 적으면
   「가중치를 고치면 세 곳이 한꺼번에 바뀐다」는 성질이 깨진다.
   네 번째 자리가 생기고, 그 자리만 옛 숫자로 남는다 — 지도가
   문턱을 베껴 적어 틀렸던 그 일과 똑같은 꼴이다.

   ETHICS.md 안의 두 표식 사이를 통째로 바꿔 쓴다.
     <!-- WEIGHTS:BEGIN --> ... <!-- WEIGHTS:END -->

   쓰기:  node tools/gen-ethics-table.js          # ETHICS.md 를 고쳐 쓴다
          node tools/gen-ethics-table.js --check  # 어긋나면 1 로 끝낸다(CI용)
*/
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const HTML = path.join(ROOT, 'index.html');
const DOC  = path.join(ROOT, 'ETHICS.md');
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
  L.push('> 손으로 적지 않습니다 — `node tools/gen-ethics-table.js` 가 다시 씁니다.');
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

function main(){
  const Q = readQ(fs.readFileSync(HTML, 'utf8'));
  const block = BEGIN + '\n' + table(Q) + END;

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
  const next = doc.slice(0, b) + block + doc.slice(e + END.length);

  if(process.argv.includes('--check')){
    if(next !== doc){
      console.error('ETHICS.md 의 가중치 표가 index.html 과 어긋납니다. `node tools/gen-ethics-table.js` 를 돌리세요.');
      process.exit(1);
    }
    console.log('ETHICS.md 가중치 표 — index.html 과 같습니다.');
    return;
  }
  fs.writeFileSync(DOC, next);
  const sp = span(Q);
  console.log(`ETHICS.md 가중치 표를 다시 썼습니다 — 문항 ${Q.length}개, 조합 ${sp.combos.toLocaleString('en-US')}가지, 눈금 ${sp.lo}~${sp.hi} 가운데 ${sp.mid}.`);
}
main();
