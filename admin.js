// ============================================================
// admin.js — 관리 페이지: 판서/정리 텍스트 → 파싱 → 직접 수정 → 복사
// (검증 없음 — 파싱된 그대로 보여주고 필요하면 손으로 고칩니다)
// ============================================================

const adm = { entries: [] };

const $ = sel => document.querySelector(sel);

function init(){
  if(typeof USE_IMAGE_BG !== 'undefined' && USE_IMAGE_BG){
    document.body.classList.add('img-bg');
  }
  const now = new Date();
  $('#yearInput').value = now.getFullYear();
  $('#monthInput').value = now.getMonth() + 1;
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
  const { entries, notes } = parseBoardText(text, year, month);
  adm.entries = entries;

  $('#parseStatus').textContent = entries.length
    ? `${entries.length}개 날짜를 인식했습니다. 아래에서 확인·수정하세요.`
    : '날짜를 인식하지 못했습니다. "6/6" 또는 "1주" 형식으로 시작하는지 확인해 주세요.';
  $('#parseNotes').innerHTML = notes.map(n => `<li>${escapeHTML(n)}</li>`).join('');
  $('#parseNotesWrap').classList.toggle('hidden', notes.length === 0);

  renderPreview();
  $('#resultSection').classList.toggle('hidden', entries.length === 0);
}

function renderPreview(){
  const wrap = $('#previewGrid');
  wrap.innerHTML = '';

  adm.entries.forEach((entry, ei) => {
    const { m, d, weekday } = dateKeyParts(entry.dateKey);

    const card = document.createElement('div');
    card.className = 'preview-card';
    card.innerHTML = `<h4>${m}/${d} (${weekday})</h4>`;

    POSITIONS.forEach(pos => {
      const line = document.createElement('div');
      line.className = 'preview-line';

      const badge = document.createElement('span');
      badge.className = `pos-badge pos-${pos.key}`;
      badge.textContent = pos.label;

      const input = document.createElement('input');
      input.type = 'text';
      input.value = entry[pos.key].join(' / ');
      input.placeholder = '이름 (여러 명이면 / 로 구분)';
      input.addEventListener('change', () => {
        adm.entries[ei][pos.key] = input.value.split('/').map(s => s.trim()).filter(Boolean);
      });

      line.appendChild(badge);
      line.appendChild(input);
      card.appendChild(line);
    });

    const absentLine = document.createElement('div');
    absentLine.className = 'preview-line';
    const absentBadge = document.createElement('span');
    absentBadge.className = 'pos-badge pos-absent';
    absentBadge.textContent = '결석';
    const absentInput = document.createElement('input');
    absentInput.type = 'text';
    absentInput.value = entry.absent.join(' / ');
    absentInput.placeholder = '없으면 비워두세요';
    absentInput.addEventListener('change', () => {
      adm.entries[ei].absent = absentInput.value.split('/').map(s => s.trim()).filter(Boolean);
    });
    absentLine.appendChild(absentBadge);
    absentLine.appendChild(absentInput);
    card.appendChild(absentLine);

    wrap.appendChild(card);
  });
}

// ---------- 시트/설정 파일용 복사 ----------
function rowOf(e, sep){
  return [
    e.dateKey,
    e.haeseol.join('/'),
    e.dokseo.join('/'),
    e.bopyeon.join('/'),
    e.absent.join('/'),
  ].join(sep);
}

function copyForSheet(){
  const tsv = adm.entries.map(e => rowOf(e, '\t')).join('\n');
  copyText(tsv, '복사 완료 — 구글시트 배정 탭의 "날짜" 셀에 붙여넣으세요.');
}

function copyForConfig(){
  const csv = adm.entries.map(e => rowOf(e, ',')).join('\n');
  copyText(csv, '복사 완료 — config.js의 DEMO_ASSIGN_CSV 헤더 아래에 붙여넣으세요.');
}

function copyText(text, successMsg){
  navigator.clipboard.writeText(text).then(() => {
    toast(successMsg);
  }).catch(() => {
    $('#tsvFallback').value = text;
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
