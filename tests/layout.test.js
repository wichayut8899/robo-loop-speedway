// ชุดทดสอบคณิตศาสตร์การจัดวาง 30 ตัวละครบนสนาม 12 ช่อง 3 ลู่ (ต้องไม่มีคู่ใดซ้อนทับกัน)

import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../shared/constants.js';
import { TRACK_DIMS, computeNonOverlappingLayout } from '../shared/trackMath.js';

const MIN_REQUIRED_DISTANCE = TRACK_DIMS.ROBOT_RADIUS * 2; // 0.56 หน่วย

function verifyNoOverlap(actors, label) {
  const layout = computeNonOverlappingLayout(actors);
  assert.equal(layout.size, actors.length, label + ': จำนวนตำแหน่งที่คำนวณได้ต้องเท่าจำนวนตัวละคร');

  const entries = Array.from(layout.entries());
  let minDist = Infinity;
  let worstPair = null;

  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      const a = entries[i][1];
      const b = entries[j][1];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < minDist) {
        minDist = d;
        worstPair = [entries[i][0], entries[j][0]];
      }
      assert.ok(
        d > MIN_REQUIRED_DISTANCE,
        label +
          ': ตัวละครซ้อนกัน ' +
          entries[i][0] +
          ' กับ ' +
          entries[j][0] +
          ' ระยะ ' +
          d.toFixed(3) +
          ' <= ' +
          MIN_REQUIRED_DISTANCE
      );
    }
  }

  return { minDist, worstPair };
}

// 1) กรณีหนักสุด: 30 ตัว (15 ทีมคู่) ยืนพร้อมกันที่จุดเริ่มต้น (distance = 0)
const allAtStart = [];
for (let t = 0; t < 15; t += 1) {
  const lane = t % GAME_CONFIG.LANE_COUNT;
  for (let m = 0; m < 2; m += 1) {
    allAtStart.push({
      id: 'p-' + (t * 2 + m + 1),
      teamId: 'team-' + (t + 1),
      lane,
      distance: 0,
    });
  }
}
const startRes = verifyNoOverlap(allAtStart, '30 ตัวที่จุดเริ่มต้น (ช่อง 12)');
console.log(
  'PASS [30 ตัวที่จุดเริ่มต้น]: ระยะห่างต่ำสุดระหว่างคู่ที่ใกล้สุด =',
  startRes.minDist.toFixed(3),
  'หน่วย (เส้นผ่านศูนย์กลางหุ่น =',
  MIN_REQUIRED_DISTANCE,
  'หน่วย)'
);

// 2) ทดสอบ 30 ตัว (30 ทีมเดี่ยว กระจาย 3 ลู่ ลู่ละ 10 ตัว) ยืนรวมกันบนทุกช่อง 1..12 (รวมโค้งลู่ในที่แคบที่สุด!)
let globalMinCurve = Infinity;
for (let tile = 1; tile <= GAME_CONFIG.TILES_PER_LAP; tile += 1) {
  const crowdedTile = [];
  for (let i = 0; i < GAME_CONFIG.MAX_PLAYERS; i += 1) {
    crowdedTile.push({
      id: 'solo-' + (i + 1),
      teamId: 'solo-team-' + (i + 1),
      lane: i % GAME_CONFIG.LANE_COUNT,
      distance: tile,
    });
  }
  const r = verifyNoOverlap(crowdedTile, '30 ตัวรวมกันบนช่อง ' + tile);
  if (r.minDist < globalMinCurve) globalMinCurve = r.minDist;
}
console.log(
  'PASS [30 ตัวรวมกันครบทุกช่อง 1–12 รวมถึงโค้งลู่ใน]: ระยะห่างต่ำสุดตลอดสนาม =',
  globalMinCurve.toFixed(3),
  'หน่วย (> ' + MIN_REQUIRED_DISTANCE + ' หน่วย)'
);

// 3) ทดสอบแบบกระจายตัวทั่วสนาม 30 ตัว (หลายรอบ)
const spread = [];
for (let i = 0; i < GAME_CONFIG.MAX_PLAYERS; i += 1) {
  spread.push({
    id: 'sp-' + (i + 1),
    teamId: 'team-' + (Math.floor(i / 2) + 1),
    lane: Math.floor(i / 2) % GAME_CONFIG.LANE_COUNT,
    distance: (i * 3) % 36,
  });
}
const spreadRes = verifyNoOverlap(spread, '30 ตัวกระจายทั่วสนาม');
console.log(
  'PASS [30 ตัวกระจายทั่วสนาม]: ระยะห่างต่ำสุด =',
  spreadRes.minDist.toFixed(3),
  'หน่วย'
);

console.log('ALL LAYOUT TESTS PASSED');
