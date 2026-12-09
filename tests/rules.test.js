// ชุดทดสอบกติกาส่วน A ครบทุกข้อ (สนามงู 32 ช่อง, ลมส่ง 6/13/20/27, บั๊ก 10/17/24/30, เส้นชัย 32, กติกาอันดับและจบเกม)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  GAME_CONFIG,
  TILE_TYPE,
  getTileTypeAtDistance,
} from '../shared/constants.js';
import {
  GAME_PHASE,
  ANSWER_STATUS,
  SPECIAL_EFFECT,
  shuffleQuestionChoices,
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

// 1) คลังคำถาม JSON ป.2/ป.3 และภาพ Local
test('คลังคำถาม JSON ป.2 และ ป.3 มีครบ 20 ข้อ, 3 ตัวเลือก, และภาพประกอบ Local ครบ', () => {
  const g2 = loadQuestionBank('ป.2');
  const g3 = loadQuestionBank('ป.3');
  assert.ok(g2.questions.length >= 20);
  assert.ok(g3.questions.length >= 20);
  const all = g2.questions.concat(g3.questions);
  for (let i = 0; i < all.length; i += 1) {
    assert.equal(all[i].choices.length, 3);
    if (all[i].image) {
      const diskPath = path.join(PUBLIC_DIR, all[i].image.replace(/^\//, ''));
      assert.ok(fs.existsSync(diskPath), 'ไม่พบไฟล์ภาพ Local: ' + diskPath);
    }
  }
});

// 2) แผนที่ 32 ช่อง: จุดเริ่ม 0, ลมส่ง 6/13/20/27, บั๊ก 10/17/24/30, เส้นชัย 32
test('แผนที่ 32 ช่อง: ลมส่ง [6,13,20,27], บั๊ก [10,17,24,30], เส้นชัย 32 ตรงกติกาเป๊ะ', () => {
  assert.equal(getTileTypeAtDistance(0), TILE_TYPE.START);
  assert.equal(getTileTypeAtDistance(32), TILE_TYPE.FINISH);
  for (const t of [6, 13, 20, 27]) {
    assert.equal(getTileTypeAtDistance(t), TILE_TYPE.TAILWIND);
  }
  for (const t of [10, 17, 24, 30]) {
    assert.equal(getTileTypeAtDistance(t), TILE_TYPE.BUG);
  }
  for (const t of [1, 3, 5, 9, 11, 12, 31]) {
    assert.equal(getTileTypeAtDistance(t), TILE_TYPE.NORMAL);
  }
});

// 3) ช่องลมส่ง 6, 13, 20, 27: เฉพาะทีมครึ่งหลังของอันดับที่ตอบถูกเดินเพิ่ม +2
test('ช่องลมส่ง 6/13/20/27: ครึ่งหลังของอันดับตอบถูก +2, ครึ่งหน้าไม่ได้เพิ่ม, ตอบผิดอยู่ที่เดิม', () => {
  const bottom = computeBottomHalfTeamIds([
    { id: 't1', distance: 25, correctCount: 10, finishedRound: null },
    { id: 't2', distance: 20, correctCount: 8, finishedRound: null },
    { id: 't3', distance: 13, correctCount: 5, finishedRound: null },
    { id: 't4', distance: 6, correctCount: 3, finishedRound: null },
  ]);
  assert.equal(bottom.has('t1'), false);
  assert.equal(bottom.has('t2'), false);
  assert.equal(bottom.has('t3'), true);
  assert.equal(bottom.has('t4'), true);

  const mBot = evaluateTeamRoundMovement({
    startDistance: 13,
    isTeamDisconnected: false,
    answerStatus: ANSWER_STATUS.CORRECT,
    diceRoll: 2,
    isBottomHalf: true,
  });
  assert.equal(mBot.specialEffect, SPECIAL_EFFECT.TAILWIND_BOOST);
  assert.equal(mBot.totalDelta, 4);
  assert.equal(mBot.endDistance, 17);

  const mTop = evaluateTeamRoundMovement({
    startDistance: 20,
    isTeamDisconnected: false,
    answerStatus: ANSWER_STATUS.CORRECT,
    diceRoll: 2,
    isBottomHalf: false,
  });
  assert.equal(mTop.specialEffect, SPECIAL_EFFECT.NONE);
  assert.equal(mTop.totalDelta, 2);
  assert.equal(mTop.endDistance, 22);
});

// 4) ช่องบั๊ก 10, 17, 24, 30: ตอบผิดถอย 1 (ดูจากช่องตอนตอบ), ทอยเดินมาลงช่องบั๊กไม่ถอย
test('ช่องบั๊ก 10/17/24/30: ตอบผิดถอย 1, หมดเวลาอยู่ที่เดิม, เดินมาลงช่องบั๊กหลังตอบถูกไม่ถอย', () => {
  for (const bugTile of [10, 17, 24, 30]) {
    const mWrong = evaluateTeamRoundMovement({
      startDistance: bugTile,
      isTeamDisconnected: false,
      answerStatus: ANSWER_STATUS.WRONG,
      diceRoll: null,
      isBottomHalf: false,
    });
    assert.equal(mWrong.specialEffect, SPECIAL_EFFECT.BUG_BACK);
    assert.equal(mWrong.totalDelta, -1);
    assert.equal(mWrong.endDistance, bugTile - 1);
  }

  const mLand = evaluateTeamRoundMovement({
    startDistance: 8,
    isTeamDisconnected: false,
    answerStatus: ANSWER_STATUS.CORRECT,
    diceRoll: 2,
    isBottomHalf: true,
  });
  assert.equal(mLand.endDistance, 10);
  assert.equal(mLand.specialEffect, SPECIAL_EFFECT.NONE);
});

// 5) ทอยเกินให้หยุดที่ช่อง 32
test('ทอยเกินช่อง 32 (รวมโบนัสลมส่ง) ต้องหยุดที่ช่อง 32 พอดีและบันทึกถึงเส้นชัย', () => {
  const mCap = evaluateTeamRoundMovement({
    startDistance: 30,
    isTeamDisconnected: false,
    answerStatus: ANSWER_STATUS.CORRECT,
    diceRoll: 3,
    isBottomHalf: true,
  });
  assert.equal(mCap.endDistance, 32);
  assert.equal(mCap.totalDelta, 2);
  assert.equal(mCap.reachedFinishThisRound, true);
});

// 6) เกณฑ์อันดับใหม่: ถึงเส้นชัยรอบก่อน > รอบเดียวกันดูข้อถูก > ยังไม่ถึงดูช่องไกลกว่า > ข้อถูก > อันดับร่วม
test('เกณฑ์อันดับใหม่: ถึงเส้นชัยรอบก่อนชนะ > รอบเดียวกันดูข้อถูก > ยังไม่ถึงดูช่องไกลกว่า > ข้อถูก > อันดับร่วม', () => {
  const res = computeTeamRankings([
    { id: 'earlyFin', distance: 32, finishedRound: 11, finishCorrectCount: 9, correctCount: 9 },
    { id: 'sameFinMore', distance: 32, finishedRound: 12, finishCorrectCount: 11, correctCount: 11 },
    { id: 'sameFinTieA', distance: 32, finishedRound: 12, finishCorrectCount: 10, correctCount: 10 },
    { id: 'sameFinTieB', distance: 32, finishedRound: 12, finishCorrectCount: 10, correctCount: 10 },
    { id: 'unfinFar', distance: 31, finishedRound: null, correctCount: 7 },
    { id: 'unfinNearMore', distance: 28, finishedRound: null, correctCount: 14 },
    { id: 'unfinNearLess', distance: 28, finishedRound: null, correctCount: 10 },
  ]);

  assert.equal(res.rankByTeamId.get('earlyFin'), 1);
  assert.equal(res.rankByTeamId.get('sameFinMore'), 2);
  assert.equal(res.rankByTeamId.get('sameFinTieA'), 3);
  assert.equal(res.rankByTeamId.get('sameFinTieB'), 3); // อันดับร่วม!
  assert.equal(res.rankByTeamId.get('unfinFar'), 5);
  assert.equal(res.rankByTeamId.get('unfinNearMore'), 6);
  assert.equal(res.rankByTeamId.get('unfinNearLess'), 7);
});

// 7) ทีมที่ถึงเส้นชัยแล้วยังตอบต่อได้ แต่อันดับไม่เปลี่ยน!
test('ทีมที่ถึงเส้นชัย (ช่อง 32) แล้วยังตอบคำถามต่อได้ แต่อันดับไม่เปลี่ยน', () => {
  const g2 = loadQuestionBank('ป.2');
  const eng = new GameEngine({
    grade: 'ป.2',
    questions: g2.questions,
    players: [
      { id: 'p1', name: 'เอ', characterId: 'robo-bolt', connected: true },
      { id: 'p2', name: 'บี', characterId: 'robo-bubble', connected: true },
      { id: 'p3', name: 'ซี', characterId: 'robo-sprout', connected: true },
    ],
    teams: [
      { id: 't1', name: 'ทีม1', memberIds: ['p1'], distance: 30, correctCount: 8 },
      { id: 't2', name: 'ทีม2', memberIds: ['p2'], distance: 30, correctCount: 8 },
      { id: 't3', name: 'ทีม3', memberIds: ['p3'], distance: 10, correctCount: 3 },
    ],
    rng: createSeededRng([0.99, 0.99, 0.0]), // ทอยได้ 3, 3, 1
  });
  eng.startGame();

  // รอบ 1: t1 และ t2 ตอบถูกพร้อมกันและทอยเข้าเส้นชัยช่อง 32 รอบเดียวกัน (รอบ 1) ด้วย 9 ข้อถูกเท่ากัน -> อันดับ 1 ร่วม!
  const q1 = eng.currentQuestion.answerIndex;
  assert.equal(eng.submitAnswer('p1', q1).ok, true);
  assert.equal(eng.submitAnswer('p2', q1).ok, true);
  eng.tick(45000 + 15000 + 10000 + 5000);

  assert.equal(eng.round, 2);
  assert.equal(eng.teamsById.get('t1').finishedRound, 1);
  assert.equal(eng.teamsById.get('t2').finishedRound, 1);
  assert.equal(eng.teamsById.get('t1').distance, 32);
  assert.equal(eng.teamsById.get('t2').distance, 32);

  // รอบ 2: t1 ตอบถูกอีก, t2 ตอบผิด -> ทั้งคู่ยังส่งคำตอบได้, ตำแหน่งคงที่ 32, และอันดับยังคง 1 ร่วมไม่เปลี่ยน!
  const q2 = eng.currentQuestion.answerIndex;
  assert.equal(eng.submitAnswer('p1', q2).ok, true);
  assert.equal(eng.submitAnswer('p2', (q2 + 1) % 3).ok, true);
  eng.tick(45000 + 15000 + 10000);

  const snap = eng.getSnapshot('p1');
  const st1 = snap.teams.find((t) => t.id === 't1');
  const st2 = snap.teams.find((t) => t.id === 't2');
  assert.equal(st1.rank, 1);
  assert.equal(st2.rank, 1);
  assert.equal(st1.distance, 32);
  assert.equal(st2.distance, 32);
  assert.equal(eng.teamsById.get('t1').postFinishCorrectCount, 1);
  assert.equal(eng.teamsById.get('t1').correctCount, 9);
});

// 8) จบเกมเมื่อทุกทีมถึงเส้นชัย (ไม่ต้องรอครบ 20 รอบ)
test('จบเกมทันทีเมื่อทุกทีมถึงเส้นชัย (ช่อง 32) ก่อนครบ 20 รอบ', () => {
  const g2 = loadQuestionBank('ป.2');
  const eng = new GameEngine({
    grade: 'ป.2',
    questions: g2.questions,
    players: [
      { id: 'p1', name: 'เอ', characterId: 'robo-bolt', connected: true },
      { id: 'p2', name: 'บี', characterId: 'robo-bubble', connected: true },
    ],
    teams: [
      { id: 't1', name: 'ทีม1', memberIds: ['p1'], distance: 31 },
      { id: 't2', name: 'ทีม2', memberIds: ['p2'], distance: 31 },
    ],
    rng: createSeededRng([0.5, 0.5]),
  });
  eng.startGame();
  const q1 = eng.currentQuestion.answerIndex;
  eng.submitAnswer('p1', q1);
  eng.submitAnswer('p2', q1);
  eng.tick(75000);
  assert.equal(eng.phase, GAME_PHASE.FINISHED);
  assert.equal(eng.endReason, 'all_finished');
  assert.equal(eng.round, 1);
});

// 9) ครูกดจบเกมและประกาศผลได้ทันที
test('ครูกดจบเกมและประกาศผลได้ทันที (endGameNow)', () => {
  const g3 = loadQuestionBank('ป.3');
  const eng = new GameEngine({
    grade: 'ป.3',
    questions: g3.questions,
    players: [
      { id: 'p1', name: 'เอ', characterId: 'robo-bolt', connected: true },
      { id: 'p2', name: 'บี', characterId: 'robo-bubble', connected: true },
    ],
    teams: [
      { id: 't1', name: 'ทีม1', memberIds: ['p1'], distance: 12 },
      { id: 't2', name: 'ทีม2', memberIds: ['p2'], distance: 5 },
    ],
  });
  eng.startGame();
  eng.tick(10000);
  assert.equal(eng.endGameNow('teacher_ended').ok, true);
  assert.equal(eng.phase, GAME_PHASE.FINISHED);
  assert.equal(eng.endReason, 'teacher_ended');
  const snap = eng.getSnapshot('p1');
  assert.deepEqual(snap.winners, ['t1']);
});

// 10) กติกาเวลา 75 วิ, ทีมคู่สลับรอบ, หลุดคู่ให้เพื่อนเล่นแทน, เดี่ยวหลุดบนช่องบั๊ก 10 ไม่เดินไม่ถอย, พักเกม คงเดิมครบ
test('กติกาเดิมคงอยู่ครบ: 75 วิ/รอบ (ไม่เกิน 20 รอบ), ทีมคู่สลับรอบ/เพื่อนเล่นแทน, เดี่ยวหลุดช่องบั๊ก 10 ไม่ถอย, พักเกม', () => {
  const g2 = loadQuestionBank('ป.2');
  const eng = new GameEngine({
    grade: 'ป.2',
    questions: g2.questions,
    players: [
      { id: 'a1', name: 'คู่1', characterId: 'robo-bolt', connected: true },
      { id: 'a2', name: 'คู่2', characterId: 'robo-bubble', connected: true },
      { id: 's1', name: 'เดี่ยว', characterId: 'robo-sprout', connected: true },
    ],
    teams: [
      { id: 'pairA', name: 'คู่A', memberIds: ['a1', 'a2'], distance: 6 }, // ช่อง 6 ลมส่ง & ครึ่งหลัง!
      { id: 'solo1', name: 'เดี่ยว', memberIds: ['s1'], distance: 10 }, // ช่อง 10 บั๊ก!
    ],
    rng: createSeededRng([0.5]), // ทอยได้ 2
  });
  eng.startGame();
  assert.equal(eng.phaseRemainingMs, 45000);

  // พักเกมหยุดเวลา
  eng.tick(5000);
  eng.pause();
  eng.tick(10000);
  assert.equal(eng.phaseRemainingMs, 40000);
  assert.equal(eng.submitAnswer('a1', 0).ok, false);
  eng.resume();

  // คู่ a1 หลุด -> a2 เล่นแทนได้; เดี่ยว s1 หลุดบนช่องบั๊ก 10 -> ไม่เดินไม่ถอย
  eng.setPlayerConnected('a1', false);
  eng.setPlayerConnected('s1', false);
  const q1 = eng.currentQuestion.answerIndex;
  assert.equal(eng.submitAnswer('a2', q1).ok, true);
  eng.tick(40000 + 15000);
  assert.equal(eng.phase, GAME_PHASE.ROLL_AND_MOVE);
  assert.equal(eng.rollDice('a2').ok, true);

  // pairA อยู่ช่อง 6 (ครึ่งหลัง) ตอบถูก ทอย 2 + ลมส่ง 2 = 4 -> ไปช่อง 10
  assert.equal(eng.teamsById.get('pairA').distance, 10);
  // solo1 หลุดบนช่องบั๊ก 10 -> ไม่เดินไม่ถอย คงอยู่ที่ 10
  assert.equal(eng.teamsById.get('solo1').distance, 10);
  assert.equal(
    eng.roundTeamStates.get('solo1').moveResult.specialEffect,
    SPECIAL_EFFECT.DISCONNECTED_HOLD
  );

  // ต่อกลับและเดินครบ 20 รอบ -> จบ max_rounds
  eng.setPlayerConnected('a1', true);
  eng.setPlayerConnected('s1', true);
  eng.tick(10000 + 5000); // เข้าสู่รอบ 2
  assert.equal(eng.round, 2);
  // รอบ 2 เป็นตาของ a2 (a1 กดไม่ได้)
  assert.equal(eng.submitAnswer('a1', 0).ok, false);
  for (let r = 2; r <= 20; r += 1) {
    eng.tick(75000);
  }
  assert.equal(eng.phase, GAME_PHASE.FINISHED);
  assert.equal(eng.endReason, 'max_rounds');
});

// 11) ส่วน F: สลับตำแหน่งตัวเลือกทุกครั้งและตรวจคำตอบถูกต้องตามตำแหน่งหลังสลับ
test('ส่วน F: shuffleQuestionChoices ไม่แก้ต้นฉบับ สลับครบทั้ง 6 รูปแบบ และตรวจคำตอบหลังสลับถูกต้อง', () => {
  const g2 = loadQuestionBank('ป.2');
  const orig = g2.questions[0];
  const origChoicesCopy = orig.choices.slice();
  const origAns = orig.answerIndex;
  assert.equal(origAns, 0);

  const permCounts = new Map();
  const ansCounts = [0, 0, 0];
  for (let trial = 0; trial < 600; trial += 1) {
    const sh = shuffleQuestionChoices(orig, Math.random);
    assert.deepEqual(orig.choices, origChoicesCopy, 'ห้ามแก้ array ต้นฉบับ');
    assert.equal(orig.answerIndex, origAns, 'ห้ามแก้ answerIndex ต้นฉบับ');
    assert.equal(
      sh.choices[sh.answerIndex],
      orig.choices[origAns],
      'คำตอบหลังสลับต้องชี้ข้อความที่ถูกต้องเสมอ'
    );
    assert.deepEqual(
      sh.choices.slice().sort(),
      origChoicesCopy.slice().sort(),
      'ชุดข้อความตัวเลือกหลังสลับต้องครบถ้วนเหมือนเดิม'
    );
    const key = sh.choiceOrder.join(',');
    permCounts.set(key, (permCounts.get(key) || 0) + 1);
    ansCounts[sh.answerIndex] += 1;
  }

  assert.equal(permCounts.size, 6, 'ต้องสุ่มออกครบทั้ง 6 ลำดับที่เป็นไปได้');
  for (let idx = 0; idx < 3; idx += 1) {
    assert.ok(
      ansCounts[idx] >= 120 && ansCounts[idx] <= 280,
      'คำตอบที่ถูกต้องควรถูกกระจายไปยัง ก/ข/ค อย่างสมดุล: index ' + idx + ' = ' + ansCounts[idx]
    );
  }

  // ใช้ shuffleRng คงที่ () => 0 ทำให้ [0,1,2] -> [1,2,0] คำตอบ index 0 ย้ายไปที่ index 2
  const eng = new GameEngine({
    grade: 'ป.2',
    questions: g2.questions,
    players: [
      { id: 'p1', name: 'เอ', characterId: 'robo-bolt', connected: true },
      { id: 'p2', name: 'บี', characterId: 'robo-bubble', connected: true },
    ],
    teams: [
      { id: 't1', name: 'ทีม1', memberIds: ['p1'], distance: 0 },
      { id: 't2', name: 'ทีม2', memberIds: ['p2'], distance: 0 },
    ],
    rng: createSeededRng([0.5]),
    shuffleRng: () => 0,
  });
  eng.startGame();

  assert.equal(eng.currentQuestion.answerIndex, 2);
  assert.notEqual(eng.currentQuestion.answerIndex, origAns);
  assert.equal(eng.currentQuestion.choices[2], orig.choices[origAns]);

  const snapAns = eng.getSnapshot('p1');
  assert.equal(snapAns.question.answerIndex, null);
  assert.equal(snapAns.question.originalAnswerIndex, undefined);
  assert.equal(snapAns.question.choiceOrder, undefined);

  // ทีม 1 ตอบตำแหน่งหลังสลับ (index 2 -> ถูก), ทีม 2 ตอบตำแหน่งเดิมก่อนสลับ (index 0 -> ผิด)
  assert.equal(eng.submitAnswer('p1', 2).ok, true);
  assert.equal(eng.submitAnswer('p2', 0).ok, true);

  eng.tick(45000); // เข้า REVEAL
  const snapRev = eng.getSnapshot('p1');
  assert.equal(snapRev.question.answerIndex, 2);
  assert.equal(snapRev.teams.find((t) => t.id === 't1').answerStatus, ANSWER_STATUS.CORRECT);
  assert.equal(snapRev.teams.find((t) => t.id === 't1').correctCount, 1);
  assert.equal(snapRev.teams.find((t) => t.id === 't2').answerStatus, ANSWER_STATUS.WRONG);
  assert.equal(snapRev.teams.find((t) => t.id === 't2').correctCount, 0);

  eng.tick(15000 + 10000); // ทอยและเดินอัตโนมัติ -> ทีม 1 เดินหน้า, ทีม 2 อยู่ที่เดิม
  assert.ok(eng.teamsById.get('t1').distance >= 1);
  assert.equal(eng.teamsById.get('t2').distance, 0);
});

console.log('ALL ' + passedCount + ' PART-A RULE + PART-F SHUFFLE TESTS PASSED');
