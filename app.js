// ============================================================
// app.js — 공개 배정표 페이지 (검증 없이 파싱된 내용 그대로 표시)
// ============================================================

const state = {
  assignments: [],
  months: [],
  monthIdx: 0,
  demo: false,
};

const $ = sel => document.querySelector(sel);

async function init(){
  if(typeof USE_IMAGE_BG !== 'undefined' && USE_IMAGE_BG){
    document.body.classList.add('img-bg');
  }
  initNotice();
  const statusEl = $('#loadStatus');
  try{
    const a = await fetchCSV(SHEET_URLS.assign, DEMO_ASSIGN_CSV);
    let list = buildAssignments(a.rows);
    state.demo = a.demo;

    // 관리자 페이지에서 입력한 배정이 있으면 합칩니다 (같은 날짜는 입력한 쪽 우선)
    state.local = loadLocalAssignments();
    if(state.local) list = mergeAssignments(list, state.local.entries);
    state.assignments = list;

    state.months = [...new Set(state.assignments.map(e => e.dateKey.slice(0, 7)))].sort();
    if(state.months.length === 0){
      statusEl.textContent = '배정 데이터가 없습니다. 관리자 페이지에서 배정을 입력해 주세요.';
      return;
    }

    // 방금 입력한 달 → 이번 달 → 마지막 달 순으로 펼칩니다
    const now = new Date();
    const nowKey = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
    let idx = state.local ? state.months.indexOf(state.local.focusMonth) : -1;
    if(idx < 0) idx = state.months.indexOf(nowKey);
    state.monthIdx = idx >= 0 ? idx : state.months.length - 1;

    statusEl.textContent = '';
    $('#demoBanner').classList.toggle('hidden', !state.demo || !!state.local);
    $('#localBanner').classList.toggle('hidden', !state.local);
    render();
  } catch(err){
    console.error(err);
    statusEl.textContent = '배정 데이터를 불러오지 못했습니다: ' + err.message;
  }
}

function render(){
  const monthKey = state.months[state.monthIdx];
  const [y, m] = monthKey.split('-').map(Number);
  const season = seasonOfMonth(m);
  document.body.dataset.season = season;

  $('#ribbonText').textContent = `일시 : ${y}년 ${m}월`;
  $('#prevMonth').disabled = state.monthIdx <= 0;
  $('#nextMonth').disabled = state.monthIdx >= state.months.length - 1;

  const list = $('#scheduleList');
  list.innerHTML = '';
  const monthEntries = state.assignments.filter(e => e.dateKey.startsWith(monthKey));

  monthEntries.forEach(entry => {
    const { m: mm, d, weekday } = dateKeyParts(entry.dateKey);

    const row = document.createElement('article');
    row.className = 'day-row';

    const dateCell = document.createElement('div');
    dateCell.className = 'day-date';
    dateCell.innerHTML = `<span class="day-num">${mm}/${d}</span><span class="day-week">(${weekday})</span>`;
    row.appendChild(dateCell);

    const posWrap = document.createElement('div');
    posWrap.className = 'day-positions';

    POSITIONS.forEach(pos => {
      const line = document.createElement('div');
      line.className = 'pos-line';

      const badge = document.createElement('span');
      badge.className = `pos-badge pos-${pos.key}`;
      badge.textContent = pos.label;
      line.appendChild(badge);

      const names = document.createElement('div');
      names.className = 'pos-names';
      const list_ = entry[pos.key];
      if(!list_ || list_.length === 0){
        names.innerHTML = '<span class="empty-slot">미정</span>';
      } else {
        list_.forEach((name, i) => {
          if(i > 0) names.appendChild(sep());
          const span = document.createElement('span');
          span.className = 'name-chip';
          span.textContent = name;
          names.appendChild(span);
        });
      }
      line.appendChild(names);
      posWrap.appendChild(line);
    });

    row.appendChild(posWrap);
    list.appendChild(row);
  });

  if(monthEntries.length === 0){
    list.innerHTML = '<p class="empty-hint">이 달의 배정이 아직 없어요.</p>';
  }
}

function sep(){
  const s = document.createElement('span');
  s.className = 'name-sep';
  s.textContent = '/';
  return s;
}

// ---------- 추가 공지 (토글이 켜져 있을 때만 배정표에 반영) ----------
// 토글·입력창은 캡처 범위(#posterCapture) 밖에 있으므로
// 저장되는 이미지에는 공지 내용만 들어가고 조작 UI는 찍히지 않습니다.
const NOTICE_KEY = 'liturgy_notice_v1';

function initNotice(){
  const toggle = $('#noticeToggle');
  const input = $('#noticeInput');

  // 직전 입력 복원 (이 기기의 브라우저에만 저장됨)
  try{
    const saved = JSON.parse(localStorage.getItem(NOTICE_KEY) || '{}');
    if(typeof saved.text === 'string') input.value = saved.text;
    toggle.checked = saved.on === true;
  } catch(err){ /* 저장값이 없거나 읽을 수 없으면 빈 상태로 시작 */ }

  // 상용구 버튼 (config.js의 NOTICE_PRESETS)
  const presets = (typeof NOTICE_PRESETS !== 'undefined' && Array.isArray(NOTICE_PRESETS))
    ? NOTICE_PRESETS : [];
  const presetWrap = $('#noticePresets');
  presets.forEach(p => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'preset-chip';
    chip.textContent = '+ ' + p.label;
    chip.addEventListener('click', () => {
      const cur = input.value.trim();
      if(!cur.includes(p.text)){
        input.value = cur ? cur + '\n' + p.text : p.text;
      }
      applyNotice();
      input.focus();
    });
    presetWrap.appendChild(chip);
  });
  presetWrap.classList.toggle('hidden', presets.length === 0);

  toggle.addEventListener('change', applyNotice);
  input.addEventListener('input', applyNotice);
  applyNotice();
}

function applyNotice(){
  const toggle = $('#noticeToggle');
  const input = $('#noticeInput');
  const card = $('#noticeCard');
  const text = toggle.checked ? input.value.trim() : '';

  card.textContent = text ? '📢 ' + text : '';
  card.classList.toggle('hidden', !text);          // 내용이 없으면 여백까지 사라짐
  $('#noticeEdit').classList.toggle('hidden', !toggle.checked);

  try{
    localStorage.setItem(NOTICE_KEY, JSON.stringify({ on: toggle.checked, text: input.value }));
  } catch(err){ /* 저장이 막힌 환경(사생활 보호 모드 등)에서는 건너뜀 */ }
}

// ---------- 이미지로 저장 ----------
// 화면(모바일 폭)은 그대로 두고, 캡처에만 쓰이는 보이지 않는 복제본을
// 참고 포스터 비율에 맞춰 더 넓게 렌더링합니다 (이름+세례명이 한 줄에 들어가도록).
// 실제 화면의 DOM은 전혀 건드리지 않으므로 깜빡임·불일치가 없습니다.
// 내보내기 가로 폭. 화면(.page max-width)과 같은 값이라 보이는 그대로 저장됩니다.
// 이름이 길어 줄바꿈되면 이 값과 style.css의 .page max-width를 함께 키우세요.
const EXPORT_WIDTH = 530;

async function downloadImage(){
  const btn = $('#downloadImgBtn');
  if(typeof html2canvas === 'undefined'){
    alert('이미지 생성 도구를 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 새로고침하고 다시 시도해 주세요.');
    return;
  }
  const target = $('#posterCapture');
  btn.disabled = true;
  const originalLabel = btn.textContent;
  btn.textContent = '이미지 생성 중…';

  try{
    if(document.fonts && document.fonts.ready) await document.fonts.ready;
    const canvas = await html2canvas(target, {
      scale: 2,
      backgroundColor: '#FAF6E9',
      useCORS: true,
      windowWidth: EXPORT_WIDTH + 80,
      onclone: (clonedDoc) => {
        const page = clonedDoc.querySelector('.page');
        if(page) page.style.maxWidth = EXPORT_WIDTH + 'px';
        const el = clonedDoc.getElementById('posterCapture');
        if(el) el.style.width = EXPORT_WIDTH + 'px';
      },
    });
    const monthKey = state.months[state.monthIdx] || '배정표';
    const link = document.createElement('a');
    link.download = `전례부배정표_${monthKey.replace('-', '년')}월.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  } catch(err){
    console.error(err);
    alert('이미지 생성 중 문제가 발생했습니다: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = originalLabel;
  }
}

$('#downloadImgBtn').addEventListener('click', downloadImage);

$('#clearLocalBtn').addEventListener('click', () => {
  if(!confirm('관리자 페이지에서 입력한 배정을 지울까요? 이 기기에서만 지워집니다.')) return;
  clearLocalAssignments();
  location.reload();
});

$('#prevMonth').addEventListener('click', () => { state.monthIdx--; render(); });
$('#nextMonth').addEventListener('click', () => { state.monthIdx++; render(); });

document.addEventListener('DOMContentLoaded', init);
