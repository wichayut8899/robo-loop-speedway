// ชุดทดสอบจำลองการแข่งครบ 20 รอบด้วยทีมจำลอง (30 เดี่ยว, 15 คู่, และแบบผสม พร้อมจำลองหลุด/ต่อใหม่)

import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../shared/constants.js';
import { ROBOT_CHARACTERS } from '../shared/characters.js';
import { TRACK_DIMS, computeNonOverlappingLayout } from '../shared/trackMath.js';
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
  const minAllowed = TRACK_DIMS.ROBOT_RADIUS * 2;
  for (let i = 0; i < pts.length; i += 1) {
    for (let j = i + 1; j < pts.length; j += 1) {
      const d = Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z);
      assert.ok(
        d > minAllowed,
        label + ': ตรวจพบตัวละครซ้อนกันที่ระยะ ' + d.toFixed(3)
      );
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

  const startRes = engine.startGame();
  assert.equal(startRes.ok, true, name + ': เริ่มเกมต้องสำเร็จ');

  let tailwindTriggers = 0;
  let malfunctionTriggers = 0;
  let autoRollTriggers = 0;
  let disconnectHoldTriggers = 0;
  let substitutePlays = 0;

  for (let round = 1; round <= GAME_CONFIG.TOTAL_ROUNDS; round += 1) {
    assert.equal(engine.round, round);
    assert.equal(engine.phase, GAME_PHASE.ANSWERING);

    // จำลองการหลุดและกลับเข้าใหม่บางรอบเพื่อตรวจทุกเงื่อนไข
    if (round === 6) {
      engine.setPlayerConnected(players[0].id, false);
    }
    if (round === 8) {
      engine.setPlayerConnected(players[0].id, true);
    }
    if (round === 11) {
      engine.setPlayerConnected(players[players.length - 1].id, false);
    }
    if (round === 13) {
      engine.setPlayerConnected(players[players.length - 1].id, true);
    }

    const q = engine.currentQuestion;
    const correctIdx = q.answerIndex;
    const wrongIdx = (correctIdx + 1) % 3;

    // ทุกทีมจำลองตอบคำถามในช่วง ANSWERING
    for (let t = 0; t < engine.teams.length; t += 1) {
      const team = engine.teams[t];
      const resp = engine.getTeamEffectiveResponder(team.id);
      if (!resp || !resp.activePlayerId) continue;
      if (resp.isSubstitute) substitutePlays += 1;

      const r = rng();
      if (r < 0.65) {
        assert.equal(engine.submitAnswer(resp.activePlayerId, correctIdx).ok, true);
      } else if (r < 0.90) {
        assert.equal(engine.submitAnswer(resp.activePlayerId, wrongIdx).ok, true);
      }
      // อีก 10% ปล่อยหมดเวลาไม่กดตอบ
    }

    // จบช่วงตอบ (45 วิ) -> เฉลย (15 วิ) -> ทอยและเดิน (10 วิ)
    engine.tick(45000);
    assert.equal(engine.phase, GAME_PHASE.REVEAL);
    engine.tick(15000);
    assert.equal(engine.phase, GAME_PHASE.ROLL_AND_MOVE);

    // 70% ของทีมที่ตอบถูกกดทอยเอง อีก 30% ปล่อยให้ทอยอัตโนมัติ
    for (let t = 0; t < engine.teams.length; t += 1) {
      const team = engine.teams[t];
      const rs = engine.roundTeamStates.get(team.id);
      const resp = engine.getTeamEffectiveResponder(team.id);
      if (rs.answerStatus === 'correct' && resp.activePlayerId && rng() < 0.7) {
        const rr = engine.rollDice(resp.activePlayerId);
        assert.equal(rr.ok, true);
        assert.ok(rr.diceRoll >= 1 && rr.diceRoll <= 3);
      }
    }

    // เดินเวลาผ่าน auto-roll (6 วิ) และจบช่วงทอย (อีก 4 วิ)
    engine.tick(10000);
    assert.equal(engine.phase, GAME_PHASE.TRANSITION);

    // ตรวจบันทึกผลรอบและตรวจไม่ซ้อนทับบนกระดาน 3D
    const snap = engine.getSnapshot(players[0].id);
    assertBoardNoOverlap(snap, name + ' รอบ ' + round);

    const lastHist = engine.history[engine.history.length - 1];
    for (let i = 0; i < lastHist.teams.length; i += 1) {
      const h = lastHist.teams[i];
      if (h.specialEffect === SPECIAL_EFFECT.TAILWIND_BOOST) tailwindTriggers += 1;
      if (h.specialEffect === SPECIAL_EFFECT.MALFUNCTION_BACK) malfunctionTriggers += 1;
      if (h.specialEffect === SPECIAL_EFFECT.DISCONNECTED_HOLD) disconnectHoldTriggers += 1;
      if (h.autoRolled) autoRollTriggers += 1;
      assert.ok(h.endDistance >= 0, 'ตำแหน่งห้ามติดลบ');
    }

    // จบช่วงเปลี่ยนรอบ (5 วิ)
    engine.tick(5000);
  }

  assert.equal(engine.phase, GAME_PHASE.FINISHED);
  const finalSnap = engine.getSnapshot(players[0].id);
  assert.ok(finalSnap.winners.length >= 1, name + ': ต้องมีผู้ชนะอย่างน้อย 1 ทีม');
  assert.equal(engine.history.length, GAME_CONFIG.TOTAL_ROUNDS);

  console.log(
    'PASS [' + name + ']: 20 รอบสำเร็จ | ' +
      players.length + ' คน / ' + teams.length + ' ทีม | ' +
      'ผู้ชนะ=' + finalSnap.winners.join(',') +
      (finalSnap.isJointWin ? ' (ชนะร่วม)' : '') +
      ' | ลมส่ง=' + tailwindTriggers +
      ', ขัดข้อง=' + malfunctionTriggers +
      ', ทอยออโต้=' + autoRollTriggers +
      ', หลุดคงตำแหน่ง=' + disconnectHoldTriggers +
      ', คู่เล่นแทน=' + substitutePlays
  );

  return { tailwindTriggers, malfunctionTriggers, autoRollTriggers, disconnectHoldTriggers, substitutePlays };
}

// 1) จำลอง 30 ทีมเดี่ยว (30 คน, ป.2)
const rSolo = runSimulatedMatch({
  name: 'จำลอง 30 ทีมเดี่ยว (ป.2)',
  grade: 'ป.2',
  teamSpecs: new Array(30).fill(1),
  seed: 202601,
});
assert.ok(rSolo.tailwindTriggers > 0, 'ควรเกิดเหตุการณ์ช่องลมส่งอย่างน้อย 1 ครั้ง');
assert.ok(rSolo.malfunctionTriggers > 0, 'ควรเกิดเหตุการณ์ช่องขัดข้องอย่างน้อย 1 ครั้ง');
assert.ok(rSolo.autoRollTriggers > 0, 'ควรเกิดเหตุการณ์ทอยอัตโนมัติอย่างน้อย 1 ครั้ง');
assert.ok(rSolo.disconnectHoldTriggers > 0, 'ควรเกิดเหตุการณ์ทีมเดี่ยวหลุดคงตำแหน่งอย่างน้อย 1 ครั้ง');

// 2) จำลอง 15 ทีมคู่ (30 คน, ป.3)
const rPair = runSimulatedMatch({
  name: 'จำลอง 15 ทีมคู่ (ป.3)',
  grade: 'ป.3',
  teamSpecs: new Array(15).fill(2),
  seed: 202602,
});
assert.ok(rPair.substitutePlays > 0, 'ควรเกิดเหตุการณ์เพื่อนร่วมทีมคู่เล่นแทนเมื่ออีกคนหลุด');
assert.ok(rPair.tailwindTriggers > 0);
assert.ok(rPair.malfunctionTriggers > 0);

// 3) จำลองแบบผสม 10 คู่ + 10 เดี่ยว (= 30 คน, 20 ทีม, ป.2)
const rMixed = runSimulatedMatch({
  name: 'จำลองแบบผสม 10 คู่ + 10 เดี่ยว (ป.2)',
  grade: 'ป.2',
  teamSpecs: new Array(10).fill(2).concat(new Array(10).fill(1)),
  seed: 202603,
});
assert.ok(rMixed.substitutePlays > 0);
assert.ok(rMixed.disconnectHoldTriggers > 0);

console.log('ALL 20-ROUND MULTI-TEAM SIMULATIONS PASSED');
