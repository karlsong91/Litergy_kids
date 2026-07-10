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
// 행: 날짜,해설,독서,보편,결석  (한 칸에 여러 명이면 "/" 구분)
function buildAssignments(rows){
  const header = rows[0].map(h => h.trim());
  const col = name => header.indexOf(name);
  const iDate = col('날짜');
  const iAbsent = col('결석');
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
    entry.absent = iAbsent >= 0
      ? (r[iAbsent] || '').split('/').map(s => s.trim()).filter(Boolean)
      : [];
    return entry;
  }).filter(Boolean).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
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
