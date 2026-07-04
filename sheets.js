// ============================================================
// sheets.js — 구글시트 CSV 로딩 및 데이터 모델
// (이전 프로젝트 peopleSheet.js의 CSV 파싱 구조를 스핀오프)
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

// ---------- 명단 ----------
// 행: 이름,세례명,학년,보편교육,독서교육,해설교육
function buildRoster(rows){
  const header = rows[0].map(h => h.trim());
  const idx = name => header.indexOf(name);
  const iName = idx('이름'), iBapt = idx('세례명'), iGrade = idx('학년');
  const trainIdx = {};
  POSITIONS.forEach(p => trainIdx[p.key] = idx(p.trainCol));

  return rows.slice(1).map(r => {
    const name = (r[iName] || '').trim();
    if(!name) return null;
    const training = {};
    POSITIONS.forEach(p => {
      const v = (r[trainIdx[p.key]] || '').trim().toUpperCase();
      training[p.key] = v === 'T' || v === 'TRUE' || v === 'O' || v === '이수';
    });
    return {
      name,
      baptismal: (r[iBapt] || '').trim(),
      grade: parseInt((r[iGrade] || '').trim(), 10) || null,
      training,
      display: name + ((r[iBapt] || '').trim() ? ' ' + (r[iBapt] || '').trim() : ''),
      given: name.length >= 3 ? name.slice(1) : name, // 성 제외 이름 (판서용)
    };
  }).filter(Boolean);
}

// 이름 문자열(성 포함/미포함, 세례명 포함 가능)을 명단에서 찾기
// 반환: { person, ambiguous: [] } — 후보가 여럿이면 ambiguous에 나열
function resolveName(raw, roster){
  const token = (raw || '').trim().replace(/\s+/g, ' ');
  if(!token) return { person: null, ambiguous: [] };
  const first = token.split(' ')[0];

  let hits = roster.filter(p => p.name === first || p.display === token);
  if(hits.length === 1) return { person: hits[0], ambiguous: [] };
  if(hits.length > 1) return { person: null, ambiguous: hits };

  hits = roster.filter(p => p.given === first);
  if(hits.length === 1) return { person: hits[0], ambiguous: [] };
  return { person: null, ambiguous: hits };
}

// ---------- 복사일정 ----------
// 행: 날짜(YYYY-MM-DD), 이름1, 이름2, ...  → { 'YYYY-MM-DD': [이름,...] }
function buildServerSchedule(rows){
  const map = {};
  rows.slice(1).forEach(r => {
    const date = normalizeDateKey((r[0] || '').trim());
    if(!date) return;
    const names = r.slice(1).map(c => c.trim()).filter(Boolean);
    map[date] = (map[date] || []).concat(names);
  });
  return map;
}

// ---------- 배정 ----------
// 행: 날짜,해설,독서1,독서2,보편1,보편2,결석
function buildAssignments(rows){
  const header = rows[0].map(h => h.trim());
  const col = name => header.indexOf(name);
  const iDate = col('날짜');
  const cells = {
    haeseol: [col('해설')],
    dokseo:  [col('독서1'), col('독서2')],
    bopyeon: [col('보편1'), col('보편2')],
  };
  const iAbsent = col('결석');

  return rows.slice(1).map(r => {
    const key = normalizeDateKey((r[iDate] || '').trim());
    if(!key) return null;
    const entry = { dateKey: key };
    POSITIONS.forEach(p => {
      entry[p.key] = cells[p.key].map(i => (i >= 0 ? (r[i] || '').trim() : ''));
    });
    entry.absent = iAbsent >= 0
      ? (r[iAbsent] || '').split(/[\/,、\s]+/).map(s => s.trim()).filter(Boolean)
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
  const offset = (6 - first.getDay() + 7) % 7; // 첫 토요일까지의 일수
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
