// คำนวณตำแหน่งตัวละครจิบิบนแท่นรางวัล 3D Top 3 (รองรับทั้งทีมเดี่ยว ทีมคู่ และอันดับร่วม)
// พิกัดแท่นอ้างอิงจาก mockup.js (view === 'podium')

export const PODIUM_SLOTS = Object.freeze([
  {
    place: 1,
    x: 0,
    y: 2.75,
    z: 0.2,
    width: 3.8,
    depth: 3.0,
    height: 3.0,
    color: 0xffd21f,
    soloScale: 1.5,
    pairScale: 1.24,
  },
  {
    place: 2,
    x: -4.3,
    y: 1.85,
    z: 0.2,
    width: 3.8,
    depth: 3.0,
    height: 2.1,
    color: 0xcfd8ea,
    soloScale: 1.32,
    pairScale: 1.1,
  },
  {
    place: 3,
    x: 4.3,
    y: 1.15,
    z: 0.2,
    width: 3.8,
    depth: 3.0,
    height: 1.4,
    color: 0xf2a266,
    soloScale: 1.32,
    pairScale: 1.1,
  },
]);

/**
 * จัดเรียงข้อมูลวางตัวละครจิบิบนแท่น Top 3 จากอาร์เรย์ teams (เรียงอันดับแล้ว) และ actors
 * @param {Array} teams
 * @param {Array} actors
 * @returns {Array}
 */
export function selectPodiumPlacements(teams, actors) {
  const safeTeams = Array.isArray(teams) ? teams : [];
  const safeActors = Array.isArray(actors) ? actors : [];

  const actorsByTeam = new Map();
  const actorById = new Map();
  for (let i = 0; i < safeActors.length; i += 1) {
    const a = safeActors[i];
    if (!a) continue;
    actorById.set(a.id, a);
    if (!a.teamId) continue;
    if (!actorsByTeam.has(a.teamId)) {
      actorsByTeam.set(a.teamId, []);
    }
    actorsByTeam.get(a.teamId).push(a);
  }

  const topTeams = safeTeams.slice(0, PODIUM_SLOTS.length);
  const placements = [];

  for (let idx = 0; idx < topTeams.length; idx += 1) {
    const team = topTeams[idx];
    const slot = PODIUM_SLOTS[idx];
    if (!team || !slot) continue;

    let members = [];
    if (Array.isArray(team.memberIds) && team.memberIds.length > 0) {
      for (let m = 0; m < team.memberIds.length; m += 1) {
        const found = actorById.get(team.memberIds[m]);
        if (found) members.push(found);
      }
    }
    if (members.length === 0) {
      members = (actorsByTeam.get(team.id) || []).slice();
    }

    const isWinner = team.rank === 1;
    if (members.length <= 1) {
      const actor = members[0];
      if (!actor) continue;
      placements.push({
        actor,
        teamId: team.id,
        teamName: team.name,
        rank: team.rank,
        podiumPlace: slot.place,
        isWinner,
        x: slot.x,
        y: slot.y,
        z: slot.z,
        scale: slot.soloScale,
        phaseOffset: idx * 1.15,
      });
    } else {
      // ทีมคู่ (2 ตัวละคร) ยืนเคียงข้างกันบนแท่นเดียวกัน ระยะห่าง 1.76 หน่วย ไม่ซ้อนทับและอยู่ในความกว้างแท่น 3.8
      const offsets = [-0.88, 0.88];
      const shownMembers = members.slice(0, 2);
      for (let m = 0; m < shownMembers.length; m += 1) {
        const actor = shownMembers[m];
        placements.push({
          actor,
          teamId: team.id,
          teamName: team.name,
          rank: team.rank,
          podiumPlace: slot.place,
          isWinner,
          x: slot.x + offsets[m],
          y: slot.y,
          z: slot.z + 0.04,
          scale: slot.pairScale,
          phaseOffset: idx * 1.15 + m * 0.55,
        });
      }
    }
  }

  return placements;
}
