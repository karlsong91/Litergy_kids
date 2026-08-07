// ============================================================
// sheets.js — 구글시트 CSV 로딩 및 날짜/계절 유틸
// ============================================================

// 따옴표를 지원하는 간단한 CSV 파서
function parseCSV(text){
  const rows = [];
  let row = [], cell = '', inQuotes = false;
  const src = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  for(let i = 0; i < src.length; i++){
    const ch = src[i];
    if(inQuotes){
      if(ch === '"'){
        if(src[i+1] === '"'){ cell += '"'; i++; }
        else inQuotes = false;
      } else cell += ch;
    } else {
      if(ch === '"') inQuotes = true;
      else if(ch === ','){ row.push(cell); cell = ''; }
      else if(ch === '\n'){ row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
  }
  if(cell.length || row.length){ row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ''));
}

async function fetchCSV(url, demoFallback){
  if(!url || !url.trim()){
    return { rows: parseCSV(demoFallback), demo: true };
  }
  const res = await fetch(url, { cache: 'no-store' });
  if(!res.ok) throw new Error('시트 응답 오류 (' + res.status + ')');
  const text = await res.text();
  if(/<html/i.test(text)) throw new Error('CSV가 아닌 응답입니다. "웹에 게시" CSV URL인지 확인하세요.');
  return { rows: parseCSV(text), demo: false };
}

// ---------- 배정 ----------
// 행: 날짜,해설,독서,보편  (한 칸에 여러 명이면 "/" 구분)
// 예전 형식에 "결석" 열이 남아 있어도 무시하고 읽습니다.
function buildAssignments(rows){
  const header = rows[0].map(h => h.trim());
  const col = name => header.indexOf(name);
  const iDate = col('날짜');
  const posCol = {};
  POSITIONS.forEach(p => posCol[p.key] = col(p.label));

  return rows.slice(1).map(r => {
    const key = normalizeDateKey((r[iDate] || '').trim());
    if(!key) return null;
    const entry = { dateKey: key };
    POSITIONS.forEach(p => {
      const raw = posCol[p.key] >= 0 ? (r[posCol[p.key]] || '').trim() : '';
      entry[p.key] = raw ? raw.split('/').map(s => s.trim()).filter(Boolean) : [];
    });
    return entry;
  }).filter(Boolean).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

// ============================================================
// 관리자 페이지에서 입력한 배정 (이 기기의 브라우저에만 저장)
// 시트 연동 전까지, config.js를 고치지 않고 바로 배정표에 반영하기 위한 통로입니다.
// ============================================================
const LOCAL_ASSIGN_KEY = 'liturgy_assign_v1';

function saveLocalAssignments(entries, focusMonth){
  const payload = {
    v: 1,
    focusMonth: focusMonth || '',
    savedAt: new Date().toISOString(),
    entries: entries,
  };
  localStorage.setItem(LOCAL_ASSIGN_KEY, JSON.stringify(payload));
  return payload;
}

function loadLocalAssignments(){
  try{
    const raw = localStorage.getItem(LOCAL_ASSIGN_KEY);
    if(!raw) return null;
    const p = JSON.parse(raw);
    if(!p || !Array.isArray(p.entries) || p.entries.length === 0) return null;

    // 형태가 어긋난 값이 섞여 있어도 화면이 깨지지 않도록 정리
    p.entries = p.entries
      .filter(e => e && typeof e.dateKey === 'string')
      .map(e => {
        const out = { dateKey: e.dateKey };
        POSITIONS.forEach(pos => {
          out[pos.key] = Array.isArray(e[pos.key]) ? e[pos.key] : [];
        });
        return out;
      });
    return p.entries.length ? p : null;
  } catch(err){
    return null;
  }
}

function clearLocalAssignments(){
  try{ localStorage.removeItem(LOCAL_ASSIGN_KEY); } catch(err){ /* 무시 */ }
}

// 같은 날짜가 겹치면 관리자 페이지에서 입력한 쪽을 씁니다.
function mergeAssignments(base, local){
  const map = new Map(base.map(e => [e.dateKey, e]));
  local.forEach(e => map.set(e.dateKey, e));
  return [...map.values()].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

// ---------- 날짜 유틸 ----------
function normalizeDateKey(s){
  if(!s) return null;
  let m = s.match(/^(\d{4})[.\-\/]\s*(\d{1,2})[.\-\/]\s*(\d{1,2})/);
  if(m) return `${m[1]}-${String(+m[2]).padStart(2,'0')}-${String(+m[3]).padStart(2,'0')}`;
  return null;
}

function nthSaturday(year, month, n){
  // month: 1~12, n번째 토요일의 일(day) 반환. 없으면 null
  const first = new Date(year, month - 1, 1);
  const offset = (6 - first.getDay() + 7) % 7;
  const day = 1 + offset + (n - 1) * 7;
  const probe = new Date(year, month - 1, day);
  return probe.getMonth() === month - 1 ? day : null;
}

const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'];

function dateKeyParts(key){
  const [y, m, d] = key.split('-').map(Number);
  return { y, m, d, weekday: WEEKDAY_KO[new Date(y, m - 1, d).getDay()] };
}

function seasonOfMonth(m){
  if(m >= 3 && m <= 5) return 'spring';
  if(m >= 6 && m <= 8) return 'summer';
  if(m >= 9 && m <= 11) return 'autumn';
  return 'winter';
}

const SEASON_META = {
  spring: { label: '봄',   emoji: '🌿' },
  summer: { label: '여름', emoji: '🌊' },
  autumn: { label: '가을', emoji: '🍂' },
  winter: { label: '겨울', emoji: '❄️' },
};
