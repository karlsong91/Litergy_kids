// ============================================================
// parser.js — 판서/정리 텍스트 파서 (검증 없이, 파싱만)
//
// 지원 문법:
//  - 날짜: "6/6" 또는 "1주"(선택한 연·월의 N번째 토요일)
//  - 포지션 줄: "해설 정하윤 베로니카", "독서 김민정 안젤라메르치 / 정서원 첼리나"
//    → 한 칸에 여러 명이면 "/", "," 로 구분. 이름 안의 띄어쓰기(이름+세례명)는 그대로 유지.
//  - 라벨 없는 줄: 날짜 아래 등장 순서대로 해설 → 독서 → 보편 한 줄씩 채움
//  - 수정: "연아->하윤" 또는 "연아→하윤" → 뒤 이름 채택
//  - 별명 정의: "※마마조이=정준서"
//  - 결석: "3·4주 하윤/시윤 결석", "6/13 윤서 결석"
//  - 이름 끝의 "(보류)" 같은 괄호 주석은 자동 제거
// ============================================================

const POS_LABEL_TO_KEY = { '해설': 'haeseol', '독서': 'dokseo', '보편': 'bopyeon' };
const POS_ORDER = ['haeseol', 'dokseo', 'bopyeon'];

function parseBoardText(text, year, month){
  const notes = [];
  const aliases = {};        // 별명 → 본명
  const dateMap = new Map(); // dateKey → entry

  const toKey = day => `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;

  function resolveDateToken(tok){
    let m = tok.match(/^(\d{1,2})\s*\/\s*(\d{1,2})$/);
    if(m){
      if(+m[1] !== month) notes.push(`'${tok}'의 월(${m[1]}월)이 선택한 ${month}월과 다릅니다 — 그대로 사용함`);
      return `${year}-${String(+m[1]).padStart(2,'0')}-${String(+m[2]).padStart(2,'0')}`;
    }
    m = tok.match(/^(\d)\s*주$/);
    if(m){
      const day = nthSaturday(year, month, +m[1]);
      if(day == null){ notes.push(`${month}월에 ${m[1]}번째 토요일이 없습니다`); return null; }
      return toKey(day);
    }
    return null;
  }

  function getEntry(key){
    if(!dateMap.has(key)){
      dateMap.set(key, { dateKey: key, haeseol: [], dokseo: [], bopyeon: [], absent: [], _cursor: 0 });
    }
    return dateMap.get(key);
  }

  function cleanName(t){
    return t.replace(/[（(][^)）]*[)）]\s*$/, '').trim(); // 끝의 (보류) 등 괄호 주석 제거
  }

  // "A->B" 처리 → 뒤 이름 채택, 별명 치환, 괄호 주석 제거
  function splitNames(s){
    return s.split(/[\/,、]+/)
      .map(t => t.trim())
      .filter(Boolean)
      .map(t => {
        const arrow = t.split(/->|→|=>/);
        const picked = (arrow.length > 1 ? arrow[arrow.length - 1] : t).trim();
        const named = cleanName(picked);
        return aliases[named] || named;
      })
      .filter(Boolean);
  }

  let currentEntry = null;

  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  for(const line of lines){
    // 별명 정의: ※마마조이=정준서
    let m = line.match(/^[※*＊]?\s*(\S+?)\s*=\s*(\S+)/);
    if(m){ aliases[m[1]] = m[2]; continue; }

    // 결석 줄
    if(/결석/.test(line)){
      const weekToks = [];
      const weekPattern = /((?:\d\s*[·,~\-]\s*)*\d)\s*주/g;
      for(const wm of line.matchAll(weekPattern)){
        const chunk = wm[1];
        if(/[~\-]/.test(chunk)){
          const nums = chunk.match(/\d/g).map(Number);
          for(let n = Math.min(...nums); n <= Math.max(...nums); n++) weekToks.push(n);
        } else {
          chunk.match(/\d/g).forEach(n => weekToks.push(+n));
        }
      }
      const dateToks = [...line.matchAll(/(\d{1,2})\s*\/\s*(\d{1,2})/g)]
        .map(x => `${year}-${String(+x[1]).padStart(2,'0')}-${String(+x[2]).padStart(2,'0')}`);
      const keys = [
        ...weekToks.map(n => { const d = nthSaturday(year, month, n); return d ? toKey(d) : null; }),
        ...dateToks,
      ].filter(Boolean);
      const nameChunk = line
        .replace(weekPattern, ' ').replace(/(\d{1,2})\s*\/\s*(\d{1,2})/g, ' ')
        .replace(/결석/g, ' ');
      const names = splitNames(nameChunk.replace(/\s+/g, '/'));
      if(keys.length && names.length){
        keys.forEach(k => { getEntry(k).absent = getEntry(k).absent.concat(names); });
      } else {
        notes.push(`결석 줄을 해석하지 못했습니다: "${line}"`);
      }
      continue;
    }

    // 날짜 토큰으로 시작하는 줄
    m = line.match(/^((\d{1,2})\s*\/\s*(\d{1,2})|(\d)\s*주)\s*(.*)$/);
    if(m){
      const key = resolveDateToken(m[1].replace(/\s+/g, ''));
      if(key){
        currentEntry = getEntry(key);
        const rest = (m[5] || '').trim();
        if(rest) applyLine(currentEntry, rest);
        continue;
      }
    }

    // 포지션/이름 줄
    if(currentEntry){
      applyLine(currentEntry, line);
    } else {
      notes.push(`날짜 이전의 줄을 건너뜀: "${line}"`);
    }
  }

  function applyLine(entry, line){
    const pm = line.match(/^(해설|독서|보편)\s*[:：]?\s*(.*)$/);
    if(pm){
      const key = POS_LABEL_TO_KEY[pm[1]];
      entry[key] = entry[key].concat(splitNames(pm[2]));
      entry._cursor = Math.max(entry._cursor, POS_ORDER.indexOf(key) + 1);
      return;
    }
    // 라벨 없는 줄 → 등장 순서대로 다음 포지션 한 줄 전체를 채움
    if(entry._cursor >= POS_ORDER.length){
      notes.push(`${entry.dateKey}: 포지션 3개(해설/독서/보편)를 넘는 줄 "${line}"은 무시됨`);
      return;
    }
    const key = POS_ORDER[entry._cursor++];
    entry[key] = entry[key].concat(splitNames(line));
  }

  const entries = [...dateMap.values()]
    .map(e => { const { _cursor, ...rest } = e; return rest; })
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  return { entries, aliases, notes };
}
