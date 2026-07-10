// ============================================================
// admin.js — 관리 페이지: 판서 텍스트 → 파싱 → 매핑 → 검증 → 시트용 복사
// ============================================================

const ALIAS_STORE_KEY = 'liturgy_kids_alias_map_v1';

const adm = {
  roster: [],
  serverSchedule: {},
  entries: [],       // parser 결과 (원문 이름 상태)
  parsedAliases: {}, // ※별명=본명 정의
  savedAliases: {},  // 수동 매핑 (localStorage 저장)
};

const $ = sel => document.querySelector(sel);

function loadSavedAliases(){
  try{ return JSON.parse(localStorage.getItem(ALIAS_STORE_KEY)) || {}; }
  catch(e){ return {}; }
}
function saveAliases(){
  try{ localStorage.setItem(ALIAS_STORE_KEY, JSON.stringify(adm.savedAliases)); }
  catch(e){ console.error(e); }
}

// 원문 이름 → 명단 person (별명 계층: 수동 매핑 > ※정의 > 명단 직접 매칭)
function resolveRaw(raw){
  const t = (raw || '').trim();
  if(!t) return null;
  const via = adm.savedAliases[t] || adm.parsedAliases[t];
  if(via){
    const r = resolveName(via, adm.roster);
    if(r.person) return r.person;
  }
  return resolveName(t, adm.roster).person;
}

async function init(){
  if(typeof USE_IMAGE_BG !== 'undefined' && USE_IMAGE_BG){
    document.body.classList.add('img-bg');
  }
  const now = new Date();
  $('#yearInput').value = now.getFullYear();
  $('#monthInput').value = now.getMonth() + 1;
  adm.savedAliases = loadSavedAliases();

  const statusEl = $('#rosterStatus');
  try{
    const [p, s] = await Promise.all([
      fetchCSV(SHEET_URLS.people, DEMO_PEOPLE_CSV),
      fetchCSV(SHEET_URLS.servers, DEMO_SERVERS_CSV),
    ]);
    adm.roster = buildRoster(p.rows);
    adm.serverSchedule = buildServerSchedule(s.rows);
    statusEl.textContent = p.demo
      ? `데모 명단 ${adm.roster.length}명 로드됨 (config.js에 시트 URL을 설정하세요)`
      : `명단 ${adm.roster.length}명 로드 완료`;
  } catch(err){
    statusEl.textContent = '명단 로드 실패: ' + err.message;
  }
}

function runParse(){
  const year = parseInt($('#yearInput').value, 10);
  const month = parseInt($('#monthInput').value, 10);
  if(!year || !month || month < 1 || month > 12){
    $('#parseStatus').textContent = '연도와 월을 확인해 주세요.';
    return;
  }
  const text = $('#boardInput').value;
  if(!text.trim()){
    $('#parseStatus').textContent = '판서 텍스트를 붙여넣어 주세요.';
    return;
  }
  const { entries, aliases, notes } = parseBoardText(text, year, month, adm.roster);
  adm.entries = entries;
  adm.parsedAliases = aliases;

  $('#parseStatus').textContent = `${entries.length}개 날짜를 인식했습니다.`;
  $('#parseNotes').innerHTML = notes.map(n => `<li>${escapeHTML(n)}</li>`).join('');
  $('#parseNotesWrap').classList.toggle('hidden', notes.length === 0);

  renderMapping();
  renderPreview();
  $('#resultSection').classList.remove('hidden');
}

// ---------- 미매칭 이름 수동 매핑 ----------
function collectRawNames(){
  const set = new Set();
  adm.entries.forEach(e => {
    POSITIONS.forEach(p => e[p.key].forEach(n => { if(n.trim()) set.add(n.trim()); }));
    e.absent.forEach(n => set.add(n.trim()));
  });
  return [...set];
}

function renderMapping(){
  const unmatched = collectRawNames().filter(raw => !resolveRaw(raw));
  const wrap = $('#mappingList');
  wrap.innerHTML = '';
  $('#mappingSection').classList.toggle('hidden', unmatched.length === 0);

  unmatched.forEach(raw => {
    const row = document.createElement('div');
    row.className = 'map-row';
    const label = document.createElement('span');
    label.className = 'map-raw';
    label.textContent = raw;

    const select = document.createElement('select');
    select.innerHTML = '<option value="">— 명단에서 선택 —</option>' +
      adm.roster.map(p => `<option value="${escapeHTML(p.name)}">${escapeHTML(p.display)} (${p.grade ?? '?'}학년)</option>`).join('');
    select.addEventListener('change', () => {
      if(select.value){
        adm.savedAliases[raw] = select.value;
        saveAliases();
        renderMapping();
        renderPreview();
      }
    });

    row.appendChild(label);
    row.appendChild(select);
    wrap.appendChild(row);
  });
}

// ---------- 미리보기 + 검증 ----------
function toSheetEntries(){
  // 원문 이름을 명단 정식 이름으로 치환한 entry 목록
  return adm.entries.map(e => {
    const out = { dateKey: e.dateKey, absent: [] };
    POSITIONS.forEach(p => {
      out[p.key] = e[p.key].map(raw => {
        const person = resolveRaw(raw);
        return person ? person.name : raw.trim();
      });
    });
    out.absent = e.absent.map(raw => {
      const person = resolveRaw(raw);
      return person ? person.name : raw.trim();
    });
    return out;
  });
}

function renderPreview(){
  const entries = toSheetEntries();
  const wrap = $('#previewGrid');
  wrap.innerHTML = '';
  let totalWarns = 0;

  entries.forEach((entry, ei) => {
    const v = validateEntry(entry, adm.roster, adm.serverSchedule);
    totalWarns += countWarnings(v);
    const { m, d, weekday } = dateKeyParts(entry.dateKey);

    const card = document.createElement('div');
    card.className = 'preview-card';
    card.innerHTML = `<h4>${m}/${d} (${weekday})</h4>`;

    POSITIONS.forEach(pos => {
      entry[pos.key].forEach((name, si) => {
        const line = document.createElement('div');
        line.className = 'preview-line';

        const badge = document.createElement('span');
        badge.className = `pos-badge pos-${pos.key}`;
        badge.textContent = pos.slots > 1 ? `${pos.label}${si + 1}` : pos.label;

        const input = document.createElement('input');
        input.type = 'text';
        input.value = name;
        input.setAttribute('list', 'rosterNames');
        input.addEventListener('change', () => {
          adm.entries[ei][pos.key][si] = input.value;
          renderMapping();
          renderPreview();
        });

        line.appendChild(badge);
        line.appendChild(input);

        const warns = v[pos.key][si];
        if(warns.length){
          const w = document.createElement('span');
          w.className = 'warn-inline';
          w.textContent = '⚠️ ' + warns.join(' · ');
          line.appendChild(w);
        }
        card.appendChild(line);
      });
    });

    if(entry.absent.length){
      const ab = document.createElement('p');
      ab.className = 'absent-note';
      ab.textContent = '결석: ' + entry.absent.join(', ');
      card.appendChild(ab);
    }
    wrap.appendChild(card);
  });

  $('#warnSummary').textContent = totalWarns === 0
    ? '경고 없음 — 배정 규칙을 모두 통과했습니다.'
    : `⚠️ 경고 ${totalWarns}건 — 아래 카드에서 확인 후 수정해 주세요.`;
  $('#warnSummary').classList.toggle('warn', totalWarns > 0);

  $('#rosterNames').innerHTML = adm.roster.map(p => `<option value="${escapeHTML(p.name)}">`).join('');
}

// ---------- 시트용 복사 ----------
function copyForSheet(){
  const entries = toSheetEntries();
  const lines = entries.map(e => [
    e.dateKey,
    e.haeseol[0] || '',
    e.dokseo[0] || '', e.dokseo[1] || '',
    e.bopyeon[0] || '', e.bopyeon[1] || '',
    e.absent.join(', '),
  ].join('\t'));
  const tsv = lines.join('\n');
  navigator.clipboard.writeText(tsv).then(() => {
    toast('복사 완료 — 구글시트 배정 탭의 "날짜" 셀에 붙여넣으세요.');
  }).catch(() => {
    $('#tsvFallback').value = tsv;
    $('#tsvFallback').classList.remove('hidden');
    toast('자동 복사가 막혀 있어 아래 상자에서 직접 복사해 주세요.');
  });
}

// config.js의 DEMO_ASSIGN_CSV에 붙여넣을 CSV 행 복사 (시트 미연동 임시 운용용)
function copyForConfig(){
  const entries = toSheetEntries();
  const lines = entries.map(e => [
    e.dateKey,
    e.haeseol[0] || '',
    e.dokseo[0] || '', e.dokseo[1] || '',
    e.bopyeon[0] || '', e.bopyeon[1] || '',
    e.absent.join('/'), // 쉼표 대신 /로 구분 (CSV 열 깨짐 방지)
  ].join(','));
  const csv = lines.join('\n');
  navigator.clipboard.writeText(csv).then(() => {
    toast('복사 완료 — config.js의 DEMO_ASSIGN_CSV 헤더 아래에 붙여넣으세요.');
  }).catch(() => {
    $('#tsvFallback').value = csv;
    $('#tsvFallback').classList.remove('hidden');
    toast('자동 복사가 막혀 있어 아래 상자에서 직접 복사해 주세요.');
  });
}

function toast(msg){
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3200);
}

function escapeHTML(s){
  return String(s).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

$('#parseBtn').addEventListener('click', runParse);
$('#clearBtn').addEventListener('click', () => {
  $('#boardInput').value = '';
  $('#resultSection').classList.add('hidden');
  $('#parseStatus').textContent = '';
});
$('#copySheetBtn').addEventListener('click', copyForSheet);
$('#copyConfigBtn').addEventListener('click', copyForConfig);

document.addEventListener('DOMContentLoaded', init);
