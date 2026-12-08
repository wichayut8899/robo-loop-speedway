// ชุดทดสอบกติกาครบทุกข้อของ Robo-Loop Speedway (ห้ามเปลี่ยนกติกาเอง)
// รันด้วย Node 18+

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  GAME_CONFIG,
  TILE_TYPE,
  distanceToTileNumber,
  getTileTypeAtDistance,
} from '../shared/constants.js';
import {
  GAME_PHASE,
  ANSWER_STATUS,
  SPECIAL_EFFECT,
  computeTeamRankings,
  computeBottomHalfTeamIds,
  evaluateTeamRoundMovement,
} from '../shared/rules.js';
import { GameEngine } from '../shared/gameEngine.js';
import { loadQuestionBank } from '../server/questionLoader.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '../client/public');

function createSeededRng(values) {
  let idx = 0;
  return () => {
    const v = values[idx % values.length];
    idx += 1;
    return v;
  };
}

let passedCount = 0;
function test(name, fn) {
  fn();
  passedCount += 1;
  console.log('PASS:', name);
}

// 1) ตรวจสอบคลังคำถาม JSON ป.2 และ ป.3 และภาพประกอบแบบ Local
test('คลังคำถาม JSON ป.2 และ ป.3 มีครบ 20 ข้อ, 3 ตัวเลือก, ระบุว่าเป็นตัวอย่าง, และมีไฟล์ภาพ Local จริง', () => {
  const g2 = loadQuestionBank('ป.2');
  const g3 = loadQuestionBank('ป.3');

  assert.equal(g2.isSample, true);
  assert.equal(g3.isSample, true);
  assert.ok(g2.questions.length >= 20, 'ป.2 ต้องมีอย่างน้อย 20 ข้อ');
  assert.ok(g3.questions.length >= 20, 'ป.3 ต้องมีอย่างน้อย 20 ข้อ');

  const allQuestions = g2.questions.concat(g3.questions);
  let imageCount = 0;
  for (let i = 0; i < allQuestions.length; i += 1) {
    const q = allQuestions[i];
    assert.equal(q.choices.length, 3);
    assert.ok(q.prompt.indexOf('[ตัวอย่าง]') !== -1, 'โจทย์ต้องระบุชัดว่าเป็นตัวอย่าง');
    assert.ok(q.explanation.indexOf('[ตัวอย่าง]') !== -1, 'คำอธิบายต้องระบุชัดว่าเป็นตัวอย่าง');
    if (q.image) {
      imageCount += 1;
      const diskPath = path.join(PUBLIC_DIR, q.image.replace(/^\//, ''));
      assert.ok(fs.existsSync(diskPath), 'ไม่พบไฟล์ภาพประกอบ Local: ' + diskPath);
    }
  }
  assert.ok(imageCount >= 10, 'ต้องมีคำถามที่มีภาพประกอบจริงหลายข้อ');
});

// 2) ตรวจสอบแผนที่ช่อง 12 ช่อง และตำแหน่งช่องพิเศษ 3, 9 (ลมส่ง) และ 5, 11 (ขัดข้อง)
test('แผนที่ 12 ช่อง: ช่อง 3, 9 คือลมส่ง และช่อง 5, 11 คือขัดข้อง ทุกรอบสนาม', () => {
  assert.equal(distanceToTileNumber(0), 12);
  assert.equal(getTileTypeAtDistance(0), TILE_TYPE.START);
  assert.equal(getTileTypeAtDistance(3), TILE_TYPE.TAILWIND);
  assert.equal(getTileTypeAtDistance(9), TILE_TYPE.TAILWIND);
  assert.equal(getTileTypeAtDistance(15), TILE_TYPE.TAILWIND); // รอบ 2 ช่อง 3
  assert.equal(getTileTypeAtDistance(21), TILE_TYPE.TAILWIND); // รอบ 2 ช่อง 9
  assert.equal(getTileTypeAtDistance(5), TILE_TYPE.MALFUNCTION);
  assert.equal(getTileTypeAtDistance(11), TILE_TYPE.MALFUNCTION);
  assert.equal(getTileTypeAtDistance(17), TILE_TYPE.MALFUNCTION); // รอบ 2 ช่อง 5
  assert.equal(getTileTypeAtDistance(23), TILE_TYPE.MALFUNCTION); // รอบ 2 ช่อง 11
  assert.equal(getTileTypeAtDistance(12), TILE_TYPE.START);
});

// 3) ตรวจสอบเงื่อนไขต้องมีอย่างน้อย 2 ทีม และเริ่มแล้วล็อกทีม
test('เริ่มเกมไม่ได้หากมีน้อยกว่า 2 ทีม และเมื่อเริ่มแล้วล็อกทีมทันที', () => {
  const g2 = loadQuestionBank('ป.2');
  const eng1 = new GameEngine({
    grade: 'ป.2',
    questions: g2.questions,
    players: [
      { id: 'p1', name: 'ก', characterId: 'robo-bolt', connected: true },
      { id: 'p2', name: 'ข', characterId: 'robo-bubble', connected: true },
    ],
    teams: [{ id: 't1', name: 'ทีมเดียว', memberIds: ['p1', 'p2'] }],
  });
  const res1 = eng1.startGame();
  assert.equal(res1.ok, false);
  assert.equal(eng1.teamsLocked, false);

  const eng2 = new GameEngine({
    grade: 'ป.2',
    questions: g2.questions,
    players: [
      { id: 'p1', name: 'ก', characterId: 'robo-bolt', connected: true },
      { id: 'p2', name: 'ข', characterId: 'robo-bubble', connected: true },
    ],
    teams: [
      { id: 't1', name: 'ทีม 1', memberIds: ['p1'] },
      { id: 't2', name: 'ทีม 2', memberIds: ['p2'] },
    ],
  });
  const res2 = eng2.startGame();
  assert.equal(res2.ok, true);
  assert.equal(eng2.teamsLocked, true);
  assert.equal(eng2.phase, GAME_PHASE.ANSWERING);
});

// 4) ตรวจสอบเวลารอบละ 75 วินาที (ตอบ 45 / เฉลย 15 / ทอยและเดิน 10 / เปลี่ยนรอบ 5) ครบ 20 รอบ
test('เวลาตรงตามกติกา 45 + 15 + 10 + 5 = 75 วิ/รอบ และจบเมื่อครบ 20 รอบ', () => {
  const g2 = loadQuestionBank('ป.2');
  const eng = new GameEngine({
    grade: 'ป.2',
    questions: g2.questions,
    players: [
      { id: 'p1', name: 'เอ', characterId: 'robo-bolt', connected: true },
      { id: 'p2', name: 'บี', characterId: 'robo-bubble', connected: true },
    ],
    teams: [
      { id: 't1', name: 'ทีมเอ', memberIds: ['p1'] },
      { id: 't2', name: 'ทีมบี', memberIds: ['p2'] },
    ],
  });
  eng.startGame();

  assert.equal(eng.round, 1);
  assert.equal(eng.phase, GAME_PHASE.ANSWERING);
  assert.equal(eng.phaseRemainingMs, 45000);

  // ตรวจไม่รั่วเฉลยตอนช่วงตอบ
  const ansSnap = eng.getSnapshot('p1');
  assert.equal(ansSnap.question.answerIndex, null);
  assert.equal(ansSnap.question.explanation, null);

  eng.tick(45000);
  assert.equal(eng.phase, GAME_PHASE.REVEAL);
  assert.equal(eng.phaseRemainingMs, 15000);
  const revSnap = eng.getSnapshot('p1');
  assert.equal(typeof revSnap.question.answerIndex, 'number');

  eng.tick(15000);
  assert.equal(eng.phase, GAME_PHASE.ROLL_AND_MOVE);
  assert.equal(eng.phaseRemainingMs, 10000);

  eng.tick(10000);
  assert.equal(eng.phase, GAME_PHASE.TRANSITION);
  assert.equal(eng.phaseRemainingMs, 5000);

  eng.tick(5000);
  assert.equal(eng.round, 2);
  assert.equal(eng.phase, GAME_PHASE.ANSWERING);

  // เดินเวลาอีก 19 รอบเต็ม (19 * 75,000 ms)
  for (let r = 2; r <= 20; r += 1) {
    assert.equal(eng.round, r);
    eng.tick(75000);
  }
  assert.equal(eng.phase, GAME_PHASE.FINISHED);
  assert.equal(eng.history.length, 20);
});

// 5) ตอบถูกทอย 1–3 (กดเองและทอยอัตโนมัติถ้าไม่กด) และตอบผิด/หมดเวลาอยู่ที่เดิม
test('ตอบถูกกดทอย 1–3, ไม่กดทอยให้ทอยอัตโนมัติ, ตอบผิด/หมดเวลาอยู่ที่เดิม', () => {
  const g2 = loadQuestionBank('ป.2');
  // rng 0.0 -> 1, 0.9 -> 3
  const eng = new GameEngine({
    grade: 'ป.2',
    questions: g2.questions,
    players: [
      { id: 'p1', name: 'กดเอง', characterId: 'robo-bolt', connected: true },
      { id: 'p2', name: 'ทอยออโต้', characterId: 'robo-bubble', connected: true },
      { id: 'p3', name: 'ตอบผิด', characterId: 'robo-sprout', connected: true },
      { id: 'p4', name: 'หมดเวลา', characterId: 'robo-sunny', connected: true },
    ],
    teams: [
      { id: 't1', name: 't1', memberIds: ['p1'] },
      { id: 't2', name: 't2', memberIds: ['p2'] },
      { id: 't3', name: 't3', memberIds: ['p3'] },
      { id: 't4', name: 't4', memberIds: ['p4'] },
    ],
    rng: createSeededRng([0.0, 0.99]),
  });

  eng.startGame();
  const correctIdx = g2.questions[0].answerIndex;
  const wrongIdx = (correctIdx + 1) % 3;

  assert.equal(eng.submitAnswer('p1', correctIdx).ok, true);
  assert.equal(eng.submitAnswer('p2', correctIdx).ok, true);
  assert.equal(eng.submitAnswer('p3', wrongIdx).ok, true);
  // p4 ไม่ตอบ (หมดเวลา)

  // เข้าช่วงเฉลย -> ทอยและเดิน
  eng.tick(45000 + 15000);
  assert.equal(eng.phase, GAME_PHASE.ROLL_AND_MOVE);

  // p1 กดทอยเองได้ 1
  const rollRes = eng.rollDice('p1');
  assert.equal(rollRes.ok, true);
  assert.equal(rollRes.diceRoll, 1);
  assert.equal(eng.teamsById.get('t1').distance, 1);

  // p3 ตอบผิด ไม่สามารถกดทอยได้
  assert.equal(eng.rollDice('p3').ok, false);
  // p4 หมดเวลา ไม่สามารถกดทอยได้
  assert.equal(eng.rollDice('p4').ok, false);

  // p2 ยังไม่กดทอย -> เดินเวลา 6 วินาทีถึงเส้นตาย auto-roll -> ทอยอัตโนมัติได้ 3
  eng.tick(6000);
  assert.equal(eng.teamsById.get('t2').distance, 3);
  assert.equal(eng.roundTeamStates.get('t2').autoRolled, true);
  assert.equal(eng.teamsById.get('t3').distance, 0);
  assert.equal(eng.teamsById.get('t4').distance, 0);
});

// 6) ช่องพิเศษ 3, 9 (ลมส่ง): ดูจากช่องที่ยืนตอนตอบ, เฉพาะทีมครึ่งหลังที่ตอบถูกได้ +2
test('ช่อง 3, 9 (ลมส่ง): ทีมครึ่งหลังตอบถูกเดินเพิ่ม +2, ทีมครึ่งหน้าไม่ได้เพิ่ม, ตอบผิดไม่ได้เพิ่ม', () => {
  const bottomSet = computeBottomHalfTeamIds([
    { id: 'top1', distanceAtRoundStart: 10 },
    { id: 'top2', distanceAtRoundStart: 9 }, // อยู่ช่อง 9 แต่เป็นครึ่งหน้า!
    { id: 'bot1', distanceAtRoundStart: 3 }, // อยู่ช่อง 3 และเป็นครึ่งหลัง!
    { id: 'bot2', distanceAtRoundStart: 3 }, // อยู่ช่อง 3 และเป็นครึ่งหลัง!
  ]);
  assert.equal(bottomSet.has('top1'), false);
  assert.equal(bottomSet.has('top2'), false);
  assert.equal(bottomSet.has('bot1'), true);
  assert.equal(bottomSet.has('bot2'), true);

  // bot1 ยืนช่อง 3 (ครึ่งหลัง) ตอบถูก ทอยได้ 2 -> เดิน 2 + 2 = 4 -> ไปอยู่ที่ 7
  const mBotCorrect = evaluateTeamRoundMovement({
    startDistance: 3,
    isTeamDisconnected: false,
    answerStatus: ANSWER_STATUS.CORRECT,
    diceRoll: 2,
    isBottomHalf: true,
  });
  assert.equal(mBotCorrect.specialEffect, SPECIAL_EFFECT.TAILWIND_BOOST);
  assert.equal(mBotCorrect.totalDelta, 4);
  assert.equal(mBotCorrect.endDistance, 7);

  // top2 ยืนช่อง 9 (ครึ่งหน้า) ตอบถูก ทอยได้ 2 -> เดิน 2 เท่านั้น (ไม่บวก)
  const mTopCorrect = evaluateTeamRoundMovement({
    startDistance: 9,
    isTeamDisconnected: false,
    answerStatus: ANSWER_STATUS.CORRECT,
    diceRoll: 2,
    isBottomHalf: false,
  });
  assert.equal(mTopCorrect.specialEffect, SPECIAL_EFFECT.NONE);
  assert.equal(mTopCorrect.totalDelta, 2);
  assert.equal(mTopCorrect.endDistance, 11);

  // bot2 ยืนช่อง 3 (ครึ่งหลัง) ตอบผิด -> อยู่ที่เดิม
  const mBotWrong = evaluateTeamRoundMovement({
    startDistance: 3,
    isTeamDisconnected: false,
    answerStatus: ANSWER_STATUS.WRONG,
    diceRoll: null,
    isBottomHalf: true,
  });
  assert.equal(mBotWrong.totalDelta, 0);
  assert.equal(mBotWrong.endDistance, 3);
});

// 7) ช่องพิเศษ 5, 11 (ขัดข้อง): ตอบผิดถอย 1, ตอบถูกไม่ถอย, หมดเวลาอยู่ที่เดิม, ผลดูจากช่องตอนตอบไม่ใช่ช่องที่เดินไปลง
test('ช่อง 5, 11 (ขัดข้อง): ตอบผิดถอย 1, เดินมาลงช่อง 5 หลังตอบถูกไม่โดนถอย', () => {
  // ยืนช่อง 5 ตอนตอบ แล้วตอบผิด -> ถอย 1 ไปอยู่ที่ 4
  const mMalWrong = evaluateTeamRoundMovement({
    startDistance: 5,
    isTeamDisconnected: false,
    answerStatus: ANSWER_STATUS.WRONG,
    diceRoll: null,
    isBottomHalf: false,
  });
  assert.equal(mMalWrong.specialEffect, SPECIAL_EFFECT.MALFUNCTION_BACK);
  assert.equal(mMalWrong.totalDelta, -1);
  assert.equal(mMalWrong.endDistance, 4);

  // ยืนช่อง 11 ตอนตอบ แล้วตอบผิด -> ถอย 1 ไปอยู่ที่ 10
  const mMal11 = evaluateTeamRoundMovement({
    startDistance: 11,
    isTeamDisconnected: false,
    answerStatus: ANSWER_STATUS.WRONG,
    diceRoll: null,
    isBottomHalf: true,
  });
  assert.equal(mMal11.totalDelta, -1);
  assert.equal(mMal11.endDistance, 10);

  // ยืนช่อง 5 ตอนตอบ แต่หมดเวลา (ไม่ได้กดตอบผิด) -> อยู่ที่เดิม
  const mMalTimeout = evaluateTeamRoundMovement({
    startDistance: 5,
    isTeamDisconnected: false,
    answerStatus: ANSWER_STATUS.TIMEOUT,
    diceRoll: null,
    isBottomHalf: false,
  });
  assert.equal(mMalTimeout.totalDelta, 0);
  assert.equal(mMalTimeout.endDistance, 5);

  // ยืนช่อง 2 (ปกติ) ตอนตอบ ตอบถูกทอยได้ 3 -> เดินไปลงช่อง 5 (ไม่ได้ยืนช่อง 5 ตอนตอบ -> ไม่มีผลขัดข้อง)
  const mLandOn5 = evaluateTeamRoundMovement({
    startDistance: 2,
    isTeamDisconnected: false,
    answerStatus: ANSWER_STATUS.CORRECT,
    diceRoll: 3,
    isBottomHalf: true,
  });
  assert.equal(mLandOn5.specialEffect, SPECIAL_EFFECT.NONE);
  assert.equal(mLandOn5.endDistance, 5);
});

// 8) ทีมคู่สลับกันตอบและทอยคนละรอบ อีกคนเห็นคำถามแต่กดไม่ได้
test('ทีมคู่สลับกันตอบและทอยคนละรอบ คนที่ไม่ใช่ตาของตัวเองกดตอบ/ทอยไม่ได้', () => {
  const g3 = loadQuestionBank('ป.3');
  const eng = new GameEngine({
    grade: 'ป.3',
    questions: g3.questions,
    players: [
      { id: 'a1', name: 'คู่A1', characterId: 'robo-bolt', connected: true },
      { id: 'a2', name: 'คู่A2', characterId: 'robo-bubble', connected: true },
      { id: 'b1', name: 'เดี่ยวB', characterId: 'robo-sprout', connected: true },
    ],
    teams: [
      { id: 'pairA', name: 'คู่A', memberIds: ['a1', 'a2'] },
      { id: 'soloB', name: 'เดี่ยวB', memberIds: ['b1'] },
    ],
    rng: createSeededRng([0.5, 0.5, 0.5, 0.5]),
  });

  eng.startGame();
  const q1Ans = g3.questions[0].answerIndex;

  // รอบ 1: ตาของ a1 -> a2 เห็นคำถามแต่กดตอบไม่ได้
  assert.equal(eng.getSnapshot('a2').question.prompt, g3.questions[0].prompt);
  assert.equal(eng.submitAnswer('a2', q1Ans).ok, false);
  assert.equal(eng.submitAnswer('a1', q1Ans).ok, true);

  // เข้าช่วงทอย -> a2 กดทอยไม่ได้, a1 กดทอยได้
  eng.tick(45000 + 15000);
  assert.equal(eng.rollDice('a2').ok, false);
  assert.equal(eng.rollDice('a1').ok, true);

  // จบรอบ 1 เข้าสู่รอบ 2 -> สลับเป็นตาของ a2
  eng.tick(10000 + 5000);
  assert.equal(eng.round, 2);
  const q2Ans = g3.questions[1].answerIndex;
  assert.equal(eng.submitAnswer('a1', q2Ans).ok, false);
  assert.equal(eng.submitAnswer('a2', q2Ans).ok, true);

  eng.tick(45000 + 15000);
  assert.equal(eng.rollDice('a1').ok, false);
  assert.equal(eng.rollDice('a2').ok, true);

  // จบรอบ 2 เข้าสู่รอบ 3 -> สลับกลับมาเป็นตาของ a1
  eng.tick(10000 + 5000);
  assert.equal(eng.round, 3);
  assert.equal(eng.getTeamEffectiveResponder('pairA').activePlayerId, 'a1');
});

// 9) กรณีหลุด: ทีมคู่ให้คนที่เหลือเล่นแทน, ทีมเดี่ยวไม่เดินและไม่ถอย, กลับเข้าได้ตำแหน่งคงอยู่
test('กรณีหลุด: ทีมคู่คนที่เหลือเล่นแทน, ทีมเดี่ยวบนช่องขัดข้องไม่เดินและไม่ถอย, ต่อใหม่ตำแหน่งคงอยู่', () => {
  const g2 = loadQuestionBank('ป.2');
  const eng = new GameEngine({
    grade: 'ป.2',
    questions: g2.questions,
    players: [
      { id: 'a1', name: 'คู่A1', characterId: 'robo-bolt', connected: true },
      { id: 'a2', name: 'คู่A2', characterId: 'robo-bubble', connected: true },
      { id: 's1', name: 'เดี่ยว1', characterId: 'robo-sprout', connected: true },
    ],
    teams: [
      { id: 'pairA', name: 'คู่A', memberIds: ['a1', 'a2'], distance: 3 },
      { id: 'solo1', name: 'เดี่ยว1', memberIds: ['s1'], distance: 5 }, // ยืนช่องขัดข้อง 5!
    ],
    rng: createSeededRng([0.5]), // ทอยได้ 2
  });

  eng.startGame();
  // รอบ 1 เดิมเป็นตา a1 แต่ a1 หลุด -> a2 เล่นแทนได้ทันที!
  eng.setPlayerConnected('a1', false);
  // เดี่ยว s1 หลุดเช่นกัน
  eng.setPlayerConnected('s1', false);

  const respPair = eng.getTeamEffectiveResponder('pairA');
  assert.equal(respPair.activePlayerId, 'a2');
  assert.equal(respPair.isSubstitute, true);

  const q1Ans = g2.questions[0].answerIndex;
  assert.equal(eng.submitAnswer('a2', q1Ans).ok, true);
  assert.equal(eng.submitAnswer('s1', (q1Ans + 1) % 3).ok, false); // หลุดอยู่กดไม่ได้

  // เดินผ่านเฉลย -> ทอยและเดิน
  eng.tick(45000 + 15000);
  assert.equal(eng.rollDice('a2').ok, true);
  // pairA อยู่ช่อง 3 และเป็นครึ่งหลัง (distance 3 < 5) ตอบถูก ทอยได้ 2 + ลมส่ง 2 = เดิน 4 -> ไปที่ 7!
  assert.equal(eng.teamsById.get('pairA').distance, 7);
  // solo1 หลุดขณะยืนช่อง 5 (ขัดข้อง) -> ไม่เดินและไม่ถอย (ยังคงอยู่ที่ 5!)
  assert.equal(eng.teamsById.get('solo1').distance, 5);
  assert.equal(
    eng.roundTeamStates.get('solo1').moveResult.specialEffect,
    SPECIAL_EFFECT.DISCONNECTED_HOLD
  );

  // s1 และ a1 กลับเข้าใหม่จากเครื่องเดิม -> ตำแหน่งคงเดิมและกลับมาเล่นรอบ 2 ได้
  eng.setPlayerConnected('s1', true);
  eng.setPlayerConnected('a1', true);
  eng.tick(10000 + 5000);
  assert.equal(eng.round, 2);
  assert.equal(eng.teamsById.get('solo1').distance, 5);
  assert.equal(eng.submitAnswer('s1', g2.questions[1].answerIndex).ok, true);
});

// 10) พักเกมและเล่นต่อ (Pause / Resume)
test('ครูพักเกมแล้วเวลาหยุดนิ่ง ล็อกการกดคำตอบ และเล่นต่อจากเวลาเดิมเป๊ะ', () => {
  const g2 = loadQuestionBank('ป.2');
  const eng = new GameEngine({
    grade: 'ป.2',
    questions: g2.questions,
    players: [
      { id: 'p1', name: 'ก', characterId: 'robo-bolt', connected: true },
      { id: 'p2', name: 'ข', characterId: 'robo-bubble', connected: true },
    ],
    teams: [
      { id: 't1', name: 'ทีม1', memberIds: ['p1'] },
      { id: 't2', name: 'ทีม2', memberIds: ['p2'] },
    ],
  });
  eng.startGame();
  eng.tick(10000); // เหลือ 35,000 ms
  eng.pause();
  eng.tick(25000); // เวลายังต้องหยุดที่ 35,000 ms
  assert.equal(eng.phaseRemainingMs, 35000);
  assert.equal(eng.submitAnswer('p1', 0).ok, false);

  eng.resume();
  assert.equal(eng.submitAnswer('p1', 0).ok, true);
  eng.tick(5000);
  assert.equal(eng.phaseRemainingMs, 30000);
});

// 11) เกณฑ์ชนะ: ระยะรวมไกลสุด > จำนวนข้อถูก > ชนะร่วม
test('เกณฑ์ชนะ: ระยะรวมไกลสุด > จำนวนข้อถูก > ชนะร่วม', () => {
  // กรณี A: ระยะไกลกว่าชนะแม้ตอบถูกน้อยกว่า
  const r1 = computeTeamRankings([
    { id: 'A', distance: 25, correctCount: 8 },
    { id: 'B', distance: 22, correctCount: 15 },
  ]);
  assert.equal(r1.winners.length, 1);
  assert.equal(r1.winners[0].id, 'A');
  assert.equal(r1.isJointWin, false);

  // กรณี B: ระยะเท่ากัน คนตอบถูกมากกว่าชนะ
  const r2 = computeTeamRankings([
    { id: 'A', distance: 24, correctCount: 10 },
    { id: 'B', distance: 24, correctCount: 12 },
  ]);
  assert.equal(r2.winners.length, 1);
  assert.equal(r2.winners[0].id, 'B');
  assert.equal(r2.isJointWin, false);

  // กรณี C: ระยะเท่ากัน และจำนวนข้อถูกเท่ากัน -> ชนะร่วม!
  const r3 = computeTeamRankings([
    { id: 'A', distance: 24, correctCount: 11 },
    { id: 'B', distance: 24, correctCount: 11 },
    { id: 'C', distance: 20, correctCount: 12 },
  ]);
  assert.equal(r3.isJointWin, true);
  assert.equal(r3.winners.length, 2);
  assert.equal(r3.rankByTeamId.get('A'), 1);
  assert.equal(r3.rankByTeamId.get('B'), 1);
  assert.equal(r3.rankByTeamId.get('C'), 3);
});

console.log('ALL ' + passedCount + ' RULE TESTS PASSED');
