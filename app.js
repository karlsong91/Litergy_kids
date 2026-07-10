// ============================================================
// app.js — 공개 배정표 페이지
// ============================================================

const state = {
  roster: [],
  serverSchedule: {},
  assignments: [],
  months: [],       // ['2026-06', ...]
  monthIdx: 0,
  demo: false,
};

const $ = sel => document.querySelector(sel);

async function init(){
  if(typeof USE_IMAGE_BG !== 'undefined' && USE_IMAGE_BG){
    document.body.classList.add('img-bg');
  }
  const statusEl = $('#loadStatus');
  try{
    const [p, s, a] = await Promise.all([
      fetchCSV(SHEET_URLS.people, DEMO_PEOPLE_CSV),
      fetchCSV(SHEET_URLS.servers, DEMO_SERVERS_CSV),
      fetchCSV(SHEET_URLS.assign, DEMO_ASSIGN_CSV),
    ]);
    state.roster = buildRoster(p.rows);
    state.serverSchedule = buildServerSchedule(s.rows);
    state.assignments = buildAssignments(a.rows);
    state.demo = p.demo || a.demo;

    state.months = [...new Set(state.assignments.map(e => e.dateKey.slice(0, 7)))].sort();
    if(state.months.length === 0){
      statusEl.textContent = '배정 탭에 데이터가 없습니다. 시트에 배정을 입력해 주세요.';
      return;
    }
    const now = new Date();
    const nowKey = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
    const idx = state.months.indexOf(nowKey);
    state.monthIdx = idx >= 0 ? idx : state.months.length - 1;

    statusEl.textContent = '';
    $('#demoBanner').classList.toggle('hidden', !state.demo);
    if(typeof SITE_NOTICE !== 'undefined' && SITE_NOTICE.trim()){
      $('#noticeCard').textContent = '📢 ' + SITE_NOTICE;
      $('#noticeCard').classList.remove('hidden');
    }
    render();
  } catch(err){
    console.error(err);
    statusEl.textContent = '시트를 불러오지 못했습니다: ' + err.message +
      ' — config.js의 URL과 시트 게시 상태를 확인해 주세요.';
  }
}

function render(){
  const monthKey = state.months[state.monthIdx];
  const [y, m] = monthKey.split('-').map(Number);
  const season = seasonOfMonth(m);
  document.body.dataset.season = season;

  $('#ribbonText').textContent = `일시 : ${y}년 ${m}월`;
  $('#seasonBadge').textContent = `${SEASON_META[season].emoji} ${SEASON_META[season].label}`;
  $('#prevMonth').disabled = state.monthIdx <= 0;
  $('#nextMonth').disabled = state.monthIdx >= state.months.length - 1;

  const list = $('#scheduleList');
  list.innerHTML = '';
  const monthEntries = state.assignments.filter(e => e.dateKey.startsWith(monthKey));

  monthEntries.forEach(entry => {
    const v = validateEntry(entry, state.roster, state.serverSchedule);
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
      const parts = entry[pos.key]
        .map((raw, i) => ({ raw: raw.trim(), warns: v[pos.key][i] }))
        .filter(x => x.raw);

      if(parts.length === 0){
        names.innerHTML = '<span class="empty-slot">미정</span>';
      } else {
        parts.forEach((x, i) => {
          if(i > 0) names.appendChild(sep());
          names.appendChild(nameSpan(x.raw, x.warns));
        });
      }
      line.appendChild(names);
      posWrap.appendChild(line);
    });

    if(entry.absent.length){
      const ab = document.createElement('p');
      ab.className = 'absent-note';
      ab.textContent = `결석 예정: ${entry.absent.join(', ')}`;
      posWrap.appendChild(ab);
    }

    row.appendChild(posWrap);
    list.appendChild(row);
  });

  if(monthEntries.length === 0){
    list.innerHTML = '<p class="empty-hint">이 달의 배정이 아직 없어요.</p>';
  }
}

function nameSpan(raw, warns){
  const { person } = resolveName(raw, state.roster);
  const span = document.createElement('span');
  span.className = 'name-chip';
  span.textContent = person ? person.display : raw;
  if(warns.length){
    span.classList.add('has-warn');
    const w = document.createElement('button');
    w.className = 'warn-badge';
    w.type = 'button';
    w.textContent = '⚠️';
    w.setAttribute('aria-label', '배정 경고 보기');
    w.title = warns.join('\n');
    w.addEventListener('click', () => alert(warns.join('\n')));
    span.appendChild(w);
  }
  return span;
}

function sep(){
  const s = document.createElement('span');
  s.className = 'name-sep';
  s.textContent = '/';
  return s;
}

$('#prevMonth').addEventListener('click', () => { state.monthIdx--; render(); });
$('#nextMonth').addEventListener('click', () => { state.monthIdx++; render(); });

document.addEventListener('DOMContentLoaded', init);
