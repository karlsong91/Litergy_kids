// ============================================================
// parser.js — 판서 OCR 텍스트 파서
// (이전 프로젝트 parser.js의 줄 단위 파싱 구조를 스핀오프)
//
// 지원 문법:
//  - 날짜: "6/6" 또는 "1주"(선택한 연·월의 N번째 토요일)
//  - 포지션 줄: "해설 하윤", "독서 연아/지유", "보편 준서 서준"
//  - 라벨 없는 줄: 날짜 아래 순서대로 해설(1)→독서(2)→보편(2) 슬롯 채움
//  - 수정: "연아->하윤" 또는 "연아→하윤" → 뒤 이름 채택
//  - 별명 정의: "※마마조이=정준서"
//  - 결석: "3·4주 하윤/시윤 결석", "6/13 윤서 결석"
// ============================================================

const POS_LABEL_TO_KEY = { '해설': 'haeseol', '독서': 'dokseo', '보편': 'bopyeon' };
const SLOT_ORDER = [
  ['haeseol', 0], ['dokseo', 0], ['dokseo', 1], ['bopyeon', 0], ['bopyeon', 1],
];

function parseBoardText(text, year, month, roster){
  roster = roster || [];
  const notes = [];
  const aliases = {};          // 별명 → 본명
  const absences = {};         // dateKey → [원문 이름]
  const dateMap = new Map();   // dateKey → entry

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
      const e = { dateKey: key, haeseol: [''], dokseo: ['', ''], bopyeon: ['', ''], absent: [] };
      e._cursor = 0; // 라벨 없는 줄용 슬롯 커서
      dateMap.set(key, e);
    }
    return dateMap.get(key);
  }

  // "A->B" 처리 후 구분자로 이름 분리
  // roster가 있으면 "이름 세례명"처럼 공백으로 이어진 쌍을 한 사람으로 병합
  function extractNames(s){
    const clean = t => t.replace(/[（(][^)）]*[)）]\s*$/, '').trim(); // 끝의 (보류) 등 괄호 주석 제거
    const arrowLast = t => {
      const a = t.split(/->|→|=>/);
      return a.length > 1 ? a[a.length - 1].trim() : t;
    };
    const tokens = s.split(/[\/,、+&]|\s+/)
      .map(t => clean(arrowLast(t.trim())))
      .filter(t => t && !/^[-–—~·.]+$/.test(t));
    if(roster.length === 0) return tokens;

    const known = t => {
      const r = resolveName(t, roster);
      return r.person !== null || r.ambiguous.length > 0;
    };
    const merged = [];
    for(let i = 0; i < tokens.length; i++){
      if(known(tokens[i]) && i + 1 < tokens.length && !known(tokens[i + 1])){
        merged.push(tokens[i] + ' ' + tokens[i + 1]); // 이름 + 세례명 추정
        i++;
      } else {
        merged.push(tokens[i]);
      }
    }
    return merged;
  }

  let currentEntry = null;

  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  for(const line of lines){
    // 별명 정의
    let m = line.match(/^[※*＊]?\s*(\S+?)\s*=\s*(\S+)/);
    if(m){ aliases[m[1]] = m[2]; continue; }

    // 결석 줄
    if(/결석/.test(line)){
      // "3주", "3·4주", "3,4주", "1~3주" 모두 지원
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
        .replace(/결석/g, ' ').replace(/[·,]/g, ' ');
      const names = extractNames(nameChunk);
      if(keys.length && names.length){
        keys.forEach(k => { absences[k] = (absences[k] || []).concat(names); });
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
      const names = extractNames(pm[2]);
      const slots = entry[key];
      names.slice(0, slots.length).forEach((n, i) => slots[i] = n);
      if(names.length > slots.length){
        notes.push(`${entry.dateKey} ${pm[1]}에 이름이 ${names.length}명 — 앞 ${slots.length}명만 사용`);
      }
      // 커서를 해당 포지션 뒤로 이동
      const lastIdx = SLOT_ORDER.findIndex(([k, i]) => k === key && i === slots.length - 1);
      entry._cursor = Math.max(entry._cursor, lastIdx + 1);
      return;
    }
    // 라벨 없는 줄 → 커서 순서대로 채움
    const names = extractNames(line);
    for(const n of names){
      if(entry._cursor >= SLOT_ORDER.length){
        notes.push(`${entry.dateKey}의 슬롯 초과 — '${n}' 무시됨`);
        break;
      }
      const [k, i] = SLOT_ORDER[entry._cursor++];
      entry[k][i] = n;
    }
  }

  // 결석을 각 entry에 연결 (배정 없는 날짜의 결석도 entry 생성)
  Object.entries(absences).forEach(([k, names]) => {
    getEntry(k).absent = names;
  });

  const entries = [...dateMap.values()]
    .map(e => { const { _cursor, ...rest } = e; return rest; })
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  return { entries, aliases, notes };
}
