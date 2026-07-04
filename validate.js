// ============================================================
// validate.js — 배정 검증 규칙
//
// 규칙:
// 1) 학년: 보편 3학년↑ / 독서 4학년↑ / 해설 5학년↑ (누적 확장형)
// 2) 교육 이수: 해당 포지션 교육이 F면 경고
// 3) 같은 날 두 포지션 중복 배정 경고
// 4) 같은 날 복사 봉사와 겹치면 경고
// 5) 결석 메모에 있는 아이가 배정돼 있으면 경고
// ============================================================

// entry: buildAssignments()의 한 행 / roster / serverSchedule: {dateKey:[이름]}
// 반환: { [posKey]: [ [warn,...], [warn,...] ] } — 슬롯별 경고 배열
function validateEntry(entry, roster, serverSchedule){
  const result = {};
  const seen = {}; // 같은 날 중복 감지: 이름 → 첫 등장 포지션 라벨
  const servers = (serverSchedule[entry.dateKey] || []).map(s => s.trim());
  const absent = entry.absent || [];

  POSITIONS.forEach(pos => {
    result[pos.key] = entry[pos.key].map(cellName => {
      const warns = [];
      const raw = (cellName || '').trim();
      if(!raw) return warns; // 빈 슬롯은 검증 제외

      const { person, ambiguous } = resolveName(raw, roster);
      if(!person){
        warns.push(ambiguous.length > 1
          ? `'${raw}' 동명이인 — 명단에서 특정 불가`
          : `'${raw}' 명단에 없음`);
        return warns;
      }

      // 1) 학년
      if(person.grade == null){
        warns.push(`${person.name} 학년 정보 없음`);
      } else if(person.grade < pos.minGrade){
        warns.push(`${person.name}(${person.grade}학년)은 ${pos.label} 불가 — ${pos.minGrade}학년부터 가능`);
      }

      // 2) 교육 이수
      if(!person.training[pos.key]){
        warns.push(`${person.name} ${pos.label} 교육 미이수(F)`);
      }

      // 3) 같은 날 중복
      if(seen[person.name]){
        warns.push(`${person.name} 같은 날 중복 배정 (${seen[person.name]}과 겹침)`);
      } else {
        seen[person.name] = pos.label;
      }

      // 4) 복사 일정 충돌
      const hitServer = servers.some(s => {
        const r = resolveName(s, roster);
        return r.person ? r.person.name === person.name : s === person.name;
      });
      if(hitServer){
        warns.push(`${person.name} 같은 날 복사 봉사와 겹침`);
      }

      // 5) 결석
      const hitAbsent = absent.some(a => {
        const r = resolveName(a, roster);
        return r.person ? r.person.name === person.name : a === person.given || a === person.name;
      });
      if(hitAbsent){
        warns.push(`${person.name} 이날 결석 예정`);
      }

      return warns;
    });
  });
  return result;
}

function countWarnings(validation){
  let n = 0;
  Object.values(validation).forEach(slots => slots.forEach(w => n += w.length));
  return n;
}
