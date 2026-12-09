// ชุดทดสอบคณิตศาสตร์การจัดวางตัวละครจิบบนสนามงู 32 ช่อง และข้อมูลตัวละครส่วน B

import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../shared/constants.js';
import { GAME_PHASE } from '../shared/rules.js';
import { CHIBI_CHARACTERS } from '../shared/characters.js';
import { PODIUM_SLOTS, selectPodiumPlacements } from '../shared/podiumLayout.js';
import { GameEngine } from '../shared/gameEngine.js';
import { loadQuestionBank } from '../server/questionLoader.js';
import {
  BOARD_DIMS,
  SNAKE_TILES,
  computeNonOverlappingLayout,
} from '../shared/trackMath.js';

const MIN_REQUIRED_DISTANCE = BOARD_DIMS.ACTOR_RADIUS * 2; // 0.56 หน่วย

function verifyNoOverlap(actors, label) {
  const layout = computeNonOverlappingLayout(actors);
  assert.equal(layout.size, actors.length, label + ': จำนวนตำแหน่งไม่ตรงจำนวนตัวละคร');

  const entries = Array.from(layout.entries());
  let minDist = Infinity;

  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      const a = entries[i][1];
      const b = entries[j][1];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < minDist) minDist = d;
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
  return minDist;
}

// ตรวจโครงสร้างงู 4 แถว × 8 ช่อง = 32 ช่อง
assert.equal(SNAKE_TILES.length, GAME_CONFIG.BOARD_TILES);
assert.equal(SNAKE_TILES[0].tileNumber, 1);
assert.equal(SNAKE_TILES[31].tileNumber, 32);
assert.ok(SNAKE_TILES[0].x < SNAKE_TILES[7].x);
assert.ok(SNAKE_TILES[8].x > SNAKE_TILES[15].x);
assert.ok(SNAKE_TILES[16].x < SNAKE_TILES[23].x);
assert.ok(SNAKE_TILES[24].x > SNAKE_TILES[31].x);

// 1) 30 ตัว (15 ทีมคู่) ยืนพร้อมกันที่จุดเริ่มต้น (ช่อง 0)
const start30 = [];
for (let i = 0; i < 30; i += 1) {
  start30.push({ id: 'p-' + (i + 1), teamId: 't-' + (Math.floor(i / 2) + 1), distance: 0 });
}
const dStart30 = verifyNoOverlap(start30, '30 ตัวที่จุดเริ่มต้น (ช่อง 0)');
console.log('PASS [30 ตัวที่จุดเริ่มต้นช่อง 0]: ระยะห่างต่ำสุด =', dStart30.toFixed(3), 'หน่วย (> 0.56)');

// 2) ทีมคู่ 2 ตัวบนช่องเดียวกัน: ต้องแสดงครบ 2 ตัว ระยะห่าง >= 1.0 หน่วย
const pairLayout = computeNonOverlappingLayout([
  { id: 'pair-a', teamId: 't-pair', distance: 7 },
  { id: 'pair-b', teamId: 't-pair', distance: 7 },
]);
const pa = pairLayout.get('pair-a');
const pb = pairLayout.get('pair-b');
const pairDist = Math.hypot(pa.x - pb.x, pa.z - pb.z);
assert.ok(pairDist >= 1.0, 'ทีมคู่ 2 ตัวบนช่องเดียวกันควรห่างกัน >= 1.0 หน่วย');
assert.ok(pa.scale > 0.7 && pb.scale > 0.7);
console.log('PASS [ทีมคู่ 2 จิบบนช่องเดียวกัน]: ระยะห่าง =', pairDist.toFixed(3), 'หน่วย, scale =', pa.scale);

// 3) หลายทีม (6 ทีมคู่ = 12 ตัว) ยืนรวมกันบนช่องเดียวกัน ทดสอบครบทุกช่อง 1..32
let minShared = Infinity;
for (let tile = 1; tile <= GAME_CONFIG.BOARD_TILES; tile += 1) {
  const crowded = [];
  for (let i = 0; i < 12; i += 1) {
    crowded.push({ id: 'c-' + i, teamId: 'team-' + Math.floor(i / 2), distance: tile });
  }
  const d = verifyNoOverlap(crowded, '12 ตัวรวมบนช่อง ' + tile);
  if (d < minShared) minShared = d;
}
console.log('PASS [12 ตัวซ้อนในช่องเดียวกัน ครบทุกช่อง 1–32]: ระยะห่างต่ำสุด =', minShared.toFixed(3), 'หน่วย (> 0.56)');

// 4) 30 ตัวละครกระจายทั่วสนาม 1..32
const spread30 = [];
for (let i = 0; i < 30; i += 1) {
  spread30.push({
    id: 'sp-' + (i + 1),
    teamId: 't-' + (Math.floor(i / 2) + 1),
    distance: ((Math.floor(i / 2) * 2) % 32) + 1,
  });
}
const dSpread = verifyNoOverlap(spread30, '30 ตัวกระจายบนสนามงู 32 ช่อง');
console.log('PASS [30 ตัวกระจายบนสนามงู 32 ช่อง]: ระยะห่างต่ำสุด =', dSpread.toFixed(3), 'หน่วย');

// 5) ตรวจคลังตัวละครจิบิ (ทรงผม/หมวกหลายแบบ) + มงกุฎที่ 1 + อารมณ์ดีใจ/งงใน snapshot
assert.ok(CHIBI_CHARACTERS.length >= 10, 'ต้องมีตัวละครจิบิอย่างน้อย 10 แบบ');
const distinctStyles = new Set(CHIBI_CHARACTERS.map((c) => c.style));
assert.ok(distinctStyles.size >= 6, 'ต้องมีทรงผม/หมวกอย่างน้อย 6 แบบ');

const g2 = loadQuestionBank('ป.2');
const eng = new GameEngine({
  grade: 'ป.2',
  questions: g2.questions,
  players: [
    { id: 'p1', name: 'ต้นกล้า', characterId: CHIBI_CHARACTERS[0].id, connected: true },
    { id: 'p2', name: 'ใบเตย', characterId: CHIBI_CHARACTERS[1].id, connected: true },
    { id: 'p3', name: 'ภูผา', characterId: CHIBI_CHARACTERS[2].id, connected: true },
  ],
  teams: [
    { id: 't1', name: 'ต้นกล้า + ใบเตย', type: 'pair', memberIds: ['p1', 'p2'] },
    { id: 't2', name: 'ภูผา', type: 'solo', memberIds: ['p3'] },
  ],
  rng: () => 0.99,
});
eng.startGame();
const q1 = eng.currentQuestion;
eng.submitAnswer('p1', q1.answerIndex); // ตอบถูก -> ดีใจ + อันดับ 1
eng.submitAnswer('p3', (q1.answerIndex + 1) % 3); // ตอบผิด -> งง
eng.tick(GAME_CONFIG.PHASE_SECONDS.ANSWERING * 1000); // เข้าช่วง REVEAL
const snapReveal = eng.getSnapshot('p1');
const a1 = snapReveal.actors.find((a) => a.id === 'p1');
const a2 = snapReveal.actors.find((a) => a.id === 'p2');
const a3 = snapReveal.actors.find((a) => a.id === 'p3');
assert.equal(a1.animMood, 'celebrate', 'ทีมตอบถูกต้องได้อารมณ์ celebrate');
assert.equal(a2.animMood, 'celebrate', 'คู่หูทีมตอบถูกต้องดีใจด้วยกันทั้ง 2 ตัว');
assert.equal(a3.animMood, 'confused', 'ทีมตอบผิดต้องได้อารมณ์ confused');
assert.equal(a1.isLeader, true, 'ทีมอันดับ 1 ต้องติดธง isLeader เพื่อแสดงมงกุฎ');
assert.equal(a2.isLeader, true, 'คู่หูทีมอันดับ 1 ต้องแสดงมงกุฎด้วย');
assert.equal(a3.isLeader, false, 'ทีมอันดับ 2 ต้องไม่แสดงมงกุฎ');
console.log(
  'PASS [ตัวละครจิบิส่วน B]:',
  CHIBI_CHARACTERS.length,
  'แบบ,',
  distinctStyles.size,
  'ทรงผม/หมวก, อารมณ์ดีใจ/งง และมงกุฎอันดับ 1 ถูกต้องครบ'
);

// 6) ตรวจการจัดวางบนแท่นรางวัล Top 3 (ส่วน E): ทีมผสมเดี่ยว/คู่, เสมออันดับ 1 ร่วม, < 3 ทีม, และอารมณ์ celebrate ทั้ง 3 อันดับ
const mixedTeams = [
  { id: 'tm1', name: 'แชมป์คู่', rank: 1, memberIds: ['a1', 'a2'] },
  { id: 'tm2', name: 'รองหนึ่งเดี่ยว', rank: 2, memberIds: ['a3'] },
  { id: 'tm3', name: 'อันดับสามคู่', rank: 3, memberIds: ['a4', 'a5'] },
  { id: 'tm4', name: 'ทีมสี่', rank: 4, memberIds: ['a6'] },
];
const mixedActors = [
  { id: 'a1', name: 'ปันปัน', teamId: 'tm1', characterId: CHIBI_CHARACTERS[0].id },
  { id: 'a2', name: 'น้ำใส', teamId: 'tm1', characterId: CHIBI_CHARACTERS[1].id },
  { id: 'a3', name: 'ภูผา', teamId: 'tm2', characterId: CHIBI_CHARACTERS[2].id },
  { id: 'a4', name: 'ข้าวหอม', teamId: 'tm3', characterId: CHIBI_CHARACTERS[3].id },
  { id: 'a5', name: 'โมจิ', teamId: 'tm3', characterId: CHIBI_CHARACTERS[4].id },
  { id: 'a6', name: 'ต้นกล้า', teamId: 'tm4', characterId: CHIBI_CHARACTERS[5].id },
];
const podiumMixed = selectPodiumPlacements(mixedTeams, mixedActors);
assert.equal(podiumMixed.length, 5, 'Top 3 (คู่ + เดี่ยว + คู่) ต้องวางจิบิครบ 5 ตัว');
const p1Items = podiumMixed.filter((p) => p.podiumPlace === 1);
const p2Items = podiumMixed.filter((p) => p.podiumPlace === 2);
const p3Items = podiumMixed.filter((p) => p.podiumPlace === 3);
assert.equal(p1Items.length, 2);
assert.equal(p2Items.length, 1);
assert.equal(p3Items.length, 2);
assert.ok(Math.abs(p1Items[0].x - p1Items[1].x) >= 1.5, 'ทีมคู่บนแท่น 1 ต้องไม่ซ้อนกัน');
assert.ok(
  Math.abs(p1Items[0].x - PODIUM_SLOTS[0].x) <= PODIUM_SLOTS[0].width * 0.5 &&
    Math.abs(p1Items[1].x - PODIUM_SLOTS[0].x) <= PODIUM_SLOTS[0].width * 0.5,
  'ทีมคู่บนแท่น 1 ต้องอยู่ในกรอบความกว้างแท่น'
);
for (let i = 0; i < podiumMixed.length; i += 1) {
  for (let j = i + 1; j < podiumMixed.length; j += 1) {
    const dx = podiumMixed[i].x - podiumMixed[j].x;
    const dz = podiumMixed[i].z - podiumMixed[j].z;
    assert.ok(Math.hypot(dx, dz) > 0.8, 'ห้ามจิบิบนแท่นโพเดียมซ้อนทับกัน');
  }
}

const tiedTeams = [
  { id: 'tw1', name: 'คู่แชมป์เอ', rank: 1, memberIds: ['t1'] },
  { id: 'tw2', name: 'คู่แชมป์บี', rank: 1, memberIds: ['t2'] },
  { id: 'tw3', name: 'อันดับสาม', rank: 3, memberIds: ['t3'] },
];
const tiedActors = [
  { id: 't1', name: 'เอ', teamId: 'tw1', characterId: CHIBI_CHARACTERS[0].id },
  { id: 't2', name: 'บี', teamId: 'tw2', characterId: CHIBI_CHARACTERS[1].id },
  { id: 't3', name: 'ซี', teamId: 'tw3', characterId: CHIBI_CHARACTERS[2].id },
];
const podiumTied = selectPodiumPlacements(tiedTeams, tiedActors);
assert.equal(podiumTied[0].isWinner, true);
assert.equal(podiumTied[1].isWinner, true, 'ทีมเสมออันดับ 1 ร่วมต้องติดสถานะผู้ชนะทั้งคู่');
assert.equal(podiumTied[2].isWinner, false);

const twoTeams = selectPodiumPlacements(tiedTeams.slice(0, 2), tiedActors);
assert.equal(twoTeams.length, 2, 'กรณีมีน้อยกว่า 3 ทีมต้องจัดวางได้โดยไม่ error');

const engFin = new GameEngine({
  grade: 'ป.2',
  questions: g2.questions,
  players: [
    { id: 'f1', name: 'หนูเอ', characterId: CHIBI_CHARACTERS[0].id, connected: true },
    { id: 'f2', name: 'หนูบี', characterId: CHIBI_CHARACTERS[1].id, connected: true },
    { id: 'f3', name: 'หนูซี', characterId: CHIBI_CHARACTERS[2].id, connected: true },
    { id: 'f4', name: 'หนูดี', characterId: CHIBI_CHARACTERS[3].id, connected: true },
  ],
  teams: [
    { id: 'ft1', name: 'ทีมเอ', type: 'solo', memberIds: ['f1'] },
    { id: 'ft2', name: 'ทีมบี', type: 'solo', memberIds: ['f2'] },
    { id: 'ft3', name: 'ทีมซี', type: 'solo', memberIds: ['f3'] },
    { id: 'ft4', name: 'ทีมดี', type: 'solo', memberIds: ['f4'] },
  ],
});
engFin.startGame();
engFin.teamsById.get('ft1').distance = 25;
engFin.teamsById.get('ft2').distance = 18;
engFin.teamsById.get('ft3').distance = 12;
engFin.teamsById.get('ft4').distance = 3;
engFin.endGameNow();
const snapFin = engFin.getSnapshot('f4');
assert.equal(snapFin.phase, GAME_PHASE.FINISHED);
for (const fid of ['f1', 'f2', 'f3']) {
  const act = snapFin.actors.find((a) => a.id === fid);
  assert.equal(act.animMood, 'celebrate', 'Top 3 ทุกคนต้องได้อารมณ์ celebrate เมื่อจบเกม');
}
assert.equal(snapFin.actors.find((a) => a.id === 'f4').animMood, 'idle');

console.log('PASS [แท่นรางวัล Top 3 ส่วน E]: ทีมเดี่ยว/คู่, ชนะร่วม, < 3 ทีม และอารมณ์ celebrate ครบทุกอันดับ');
console.log('ALL SNAKE BOARD & CHIBI TESTS PASSED');
