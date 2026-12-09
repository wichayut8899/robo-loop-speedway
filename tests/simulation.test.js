// ชุดทดสอบจำลองการแข่งเต็มเกมบนสนามงู 32 ช่อง (20 คน / 30 คน, เดี่ยว / คู่ / ผสม, พร้อมหลุด/ต่อใหม่)

import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../shared/constants.js';
import { ROBOT_CHARACTERS } from '../shared/characters.js';
import { BOARD_DIMS, computeNonOverlappingLayout } from '../shared/trackMath.js';
import { GAME_PHASE, SPECIAL_EFFECT } from '../shared/rules.js';
import { GameEngine } from '../shared/gameEngine.js';
import { loadQuestionBank } from '../server/questionLoader.js';

function createDeterministicRng(seedInit) {
  let state = seedInit >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function assertBoardNoOverlap(snapshot, label) {
  const layout = computeNonOverlappingLayout(snapshot.actors);
  const pts = Array.from(layout.values());
  const minAllowed = BOARD_DIMS.ACTOR_RADIUS * 2;
  for (let i = 0; i < pts.length; i += 1) {
    for (let j = i + 1; j < pts.length; j += 1) {
      const d = Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z);
      assert.ok(d > minAllowed, label + ': ตัวละครซ้อนกัน ' + d.toFixed(3));
    }
  }
}

function runSimulatedMatch({ name, grade, teamSpecs, seed }) {
  const bank = loadQuestionBank(grade);
  const rng = createDeterministicRng(seed);

  const players = [];
  const teams = [];
  let pCounter = 1;

  for (let t = 0; t < teamSpecs.length; t += 1) {
    const size = teamSpecs[t];
    const memberIds = [];
    for (let m = 0; m < size; m += 1) {
      const pid = 'p-' + pCounter;
      players.push({
        id: pid,
        name: 'น้อง' + pCounter,
        characterId: ROBOT_CHARACTERS[(pCounter - 1) % ROBOT_CHARACTERS.length].id,
        connected: true,
      });
      memberIds.push(pid);
      pCounter += 1;
    }
    teams.push({
      id: 'team-' + (t + 1),
      name: size === 2 ? 'ทีมคู่ ' + (t + 1) : 'ทีมเดี่ยว ' + (t + 1),
      memberIds,
    });
  }

  const engine = new GameEngine({
    grade,
    questions: bank.questions,
    players,
    teams,
    rng,
  });

  assert.equal(engine.startGame().ok, true);

  let tailwindCount = 0;
  let bugCount = 0;
  let autoRollCount = 0;
  let disconnectHoldCount = 0;
  let substituteCount = 0;
  let finishedHoldCount = 0;

  while (engine.phase !== GAME_PHASE.FINISHED) {
    const round = engine.round;
    assert.ok(round >= 1 && round <= GAME_CONFIG.TOTAL_ROUNDS);

    if (round === 6) engine.setPlayerConnected(players[0].id, false);
    if (round === 8) engine.setPlayerConnected(players[0].id, true);
    if (round === 11) engine.setPlayerConnected(players[players.length - 1].id, false);
    if (round === 13) engine.setPlayerConnected(players[players.length - 1].id, true);

    const q = engine.currentQuestion;
    const correctIdx = q.answerIndex;
    const wrongIdx = (correctIdx + 1) % 3;

    for (let t = 0; t < engine.teams.length; t += 1) {
      const team = engine.teams[t];
      const resp = engine.getTeamEffectiveResponder(team.id);
      if (!resp || !resp.activePlayerId) continue;
      if (resp.isSubstitute) substituteCount += 1;

      const r = rng();
      if (r < 0.7) {
        assert.equal(engine.submitAnswer(resp.activePlayerId, correctIdx).ok, true);
      } else if (r < 0.92) {
        assert.equal(engine.submitAnswer(resp.activePlayerId, wrongIdx).ok, true);
      }
    }

    engine.tick(45000 + 15000);
    assert.equal(engine.phase, GAME_PHASE.ROLL_AND_MOVE);

    for (let t = 0; t < engine.teams.length; t += 1) {
      const team = engine.teams[t];
      const rs = engine.roundTeamStates.get(team.id);
      const resp = engine.getTeamEffectiveResponder(team.id);
      if (
        !rs.alreadyFinishedAtRoundStart &&
        rs.answerStatus === 'correct' &&
        resp.activePlayerId &&
        rng() < 0.7
      ) {
        const rr = engine.rollDice(resp.activePlayerId);
        assert.equal(rr.ok, true);
      }
    }

    engine.tick(10000);
    assert.equal(engine.phase, GAME_PHASE.TRANSITION);

    const snap = engine.getSnapshot(players[0].id);
    assertBoardNoOverlap(snap, name + ' รอบ ' + round);

    const lastHist = engine.history[engine.history.length - 1];
    for (let i = 0; i < lastHist.teams.length; i += 1) {
      const h = lastHist.teams[i];
      if (h.specialEffect === SPECIAL_EFFECT.TAILWIND_BOOST) tailwindCount += 1;
      if (h.specialEffect === SPECIAL_EFFECT.BUG_BACK) bugCount += 1;
      if (h.specialEffect === SPECIAL_EFFECT.DISCONNECTED_HOLD) disconnectHoldCount += 1;
      if (h.specialEffect === SPECIAL_EFFECT.FINISHED_HOLD) finishedHoldCount += 1;
      if (h.autoRolled) autoRollCount += 1;
      assert.ok(h.endDistance >= 0 && h.endDistance <= GAME_CONFIG.FINISH_TILE, 'ช่องต้องอยู่ระหว่าง 0..32');
    }

    engine.tick(5000);
  }

  const finalSnap = engine.getSnapshot(players[0].id);
  assert.ok(finalSnap.winners.length >= 1);
  console.log(
    'PASS [' +
      name +
      ']: จบรอบ ' +
      engine.round +
      ' (' +
      engine.endReason +
      ') | ผู้ชนะ=' +
      finalSnap.winners.join(',') +
      ' | ลมส่ง=' +
      tailwindCount +
      ', บั๊ก=' +
      bugCount +
      ', ทอยออโต้=' +
      autoRollCount +
      ', ถึงเส้นชัยแล้วตอบต่อ=' +
      finishedHoldCount +
      ', หลุดคงช่อง=' +
      disconnectHoldCount +
      ', คู่เล่นแทน=' +
      substituteCount
  );

  return { tailwindCount, bugCount, autoRollCount, disconnectHoldCount, substituteCount, finishedHoldCount };
}

// 1) 20 คน (10 ทีมคู่, ป.2)
const r20 = runSimulatedMatch({
  name: 'จำลอง 20 คน (10 ทีมคู่, ป.2)',
  grade: 'ป.2',
  teamSpecs: new Array(10).fill(2),
  seed: 202611,
});
assert.ok(r20.tailwindCount > 0);
assert.ok(r20.substituteCount > 0);

// 2) 30 คน (30 ทีมเดี่ยว, ป.3)
const r30 = runSimulatedMatch({
  name: 'จำลอง 30 คน (30 ทีมเดี่ยว, ป.3)',
  grade: 'ป.3',
  teamSpecs: new Array(30).fill(1),
  seed: 202612,
});
assert.ok(r30.tailwindCount > 0);
assert.ok(r30.bugCount > 0);
assert.ok(r30.disconnectHoldCount > 0);
assert.ok(r30.finishedHoldCount > 0);

// 3) ผสม 10 คู่ + 10 เดี่ยว (= 30 คน, ป.2)
const rMix = runSimulatedMatch({
  name: 'จำลองผสม 10 คู่ + 10 เดี่ยว (ป.2)',
  grade: 'ป.2',
  teamSpecs: new Array(10).fill(2).concat(new Array(10).fill(1)),
  seed: 202613,
});
assert.ok(rMix.substituteCount > 0);
assert.ok(rMix.disconnectHoldCount > 0);

console.log('ALL 32-TILE SNAKE BOARD SIMULATIONS PASSED');
