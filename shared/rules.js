// ฟังก์ชันกติกาบริสุทธิ์ของเกม Robo-Loop Speedway (กติกาส่วน A: สนามงู 32 ช่อง)
// รองรับ Node 18 และ Chrome 109 — ห้ามเปลี่ยนกติกาเอง

import {
  GAME_CONFIG,
  TILE_TYPE,
  clampBoardPosition,
  distanceToTileNumber,
  getTileTypeAtDistance,
} from './constants.js';

export const GAME_PHASE = Object.freeze({
  LOBBY: 'LOBBY',
  ANSWERING: 'ANSWERING',
  REVEAL: 'REVEAL',
  ROLL_AND_MOVE: 'ROLL_AND_MOVE',
  TRANSITION: 'TRANSITION',
  FINISHED: 'FINISHED',
});

export const ANSWER_STATUS = Object.freeze({
  PENDING: 'pending',
  CORRECT: 'correct',
  WRONG: 'wrong',
  TIMEOUT: 'timeout',
});

export const SPECIAL_EFFECT = Object.freeze({
  NONE: 'none',
  TAILWIND_BOOST: 'tailwind_boost',
  BUG_BACK: 'bug_back',
  DISCONNECTED_HOLD: 'disconnected_hold',
  FINISHED_HOLD: 'finished_hold',
});

/**
 * ทอยลูกเต๋า 1–3
 */
export function rollDice1To3(rng) {
  const randomFn = typeof rng === 'function' ? rng : Math.random;
  const span = GAME_CONFIG.DICE_MAX - GAME_CONFIG.DICE_MIN + 1;
  const val = Math.floor(randomFn() * span) + GAME_CONFIG.DICE_MIN;
  return Math.max(GAME_CONFIG.DICE_MIN, Math.min(GAME_CONFIG.DICE_MAX, val));
}

/**
 * สลับตำแหน่งตัวเลือกคำถามทุกครั้งแบบ Fisher-Yates โดยไม่แก้ไขออบเจ็กต์คำถามต้นฉบับ
 */
export function shuffleQuestionChoices(question, rng) {
  const choices = Array.isArray(question.choices) ? question.choices.slice() : [];
  const randomFn = typeof rng === 'function' ? rng : Math.random;
  const order = [];
  for (let i = 0; i < choices.length; i += 1) {
    order.push(i);
  }

  for (let i = order.length - 1; i > 0; i -= 1) {
    const raw = Number(randomFn());
    const u = Number.isFinite(raw) ? Math.min(0.999999999, Math.max(0, raw)) : 0;
    const j = Math.floor(u * (i + 1));
    const tmp = order[i];
    order[i] = order[j];
    order[j] = tmp;
  }

  const shuffledChoices = order.map((origIdx) => choices[origIdx]);
  const shuffledAnswerIndex = order.indexOf(question.answerIndex);

  return {
    ...question,
    choices: shuffledChoices,
    answerIndex: shuffledAnswerIndex,
    originalAnswerIndex: question.answerIndex,
    choiceOrder: order,
  };
}

function getEffectiveFinishCorrect(team) {
  return typeof team.finishCorrectCount === 'number'
    ? team.finishCorrectCount
    : team.correctCount || 0;
}

/**
 * ตัวเปรียบเทียบอันดับตามกติกาใหม่ส่วน A:
 * 1) ทีมที่ถึงเส้นชัย (ช่อง 32) อยู่เหนือกว่าทีมที่ยังไม่ถึงเสมอ
 * 2) ทีมที่ถึงเส้นชัยแล้ว: รอบที่ถึงเส้นชัยน้อยกว่าอยู่เหนือกว่า -> ถ้ารอบเดียวกันดูจำนวนข้อถูก ณ ตอนถึงเส้นชัย (อันดับไม่เปลี่ยนหลังถึงเส้นชัย)
 * 3) ทีมที่ยังไม่ถึงเส้นชัย: ช่องที่ไกลกว่าอยู่เหนือกว่า -> จำนวนข้อถูกมากกว่าอยู่เหนือกว่า
 * 4) ถ้ายังเท่ากันหมด -> อันดับร่วม
 */
export function compareTeamsForRanking(a, b) {
  const aFin = a.finishedRound !== null && a.finishedRound !== undefined;
  const bFin = b.finishedRound !== null && b.finishedRound !== undefined;

  if (aFin !== bFin) {
    return aFin ? -1 : 1;
  }

  if (aFin && bFin) {
    if (a.finishedRound !== b.finishedRound) {
      return a.finishedRound - b.finishedRound;
    }
    const ac = getEffectiveFinishCorrect(a);
    const bc = getEffectiveFinishCorrect(b);
    if (bc !== ac) return bc - ac;
    return 0;
  }

  const ad = clampBoardPosition(a.distance);
  const bd = clampBoardPosition(b.distance);
  if (bd !== ad) return bd - ad;

  const ac = a.correctCount || 0;
  const bc = b.correctCount || 0;
  if (bc !== ac) return bc - ac;

  return 0;
}

/**
 * จัดอันดับทีมทั้งหมดตามกติกาส่วน A (รองรับอันดับร่วมและชนะร่วม)
 */
export function computeTeamRankings(teams) {
  const sorted = teams.slice().sort((a, b) => {
    const cmp = compareTeamsForRanking(a, b);
    if (cmp !== 0) return cmp;
    return String(a.id).localeCompare(String(b.id));
  });

  const ranked = [];
  const rankByTeamId = new Map();

  for (let i = 0; i < sorted.length; i += 1) {
    const team = sorted[i];
    let rank = i + 1;
    if (i > 0) {
      const prev = ranked[i - 1];
      if (compareTeamsForRanking(team, prev.team) === 0) {
        rank = prev.rank;
      }
    }
    ranked.push({
      rank,
      team,
      tileNumber: distanceToTileNumber(team.distance),
      isFinished: team.finishedRound !== null && team.finishedRound !== undefined,
    });
    rankByTeamId.set(team.id, rank);
  }

  const winners = [];
  for (let i = 0; i < ranked.length; i += 1) {
    if (ranked[i].rank === 1) {
      winners.push(ranked[i].team);
    }
  }

  return {
    ranked,
    rankByTeamId,
    winners,
    isJointWin: winners.length > 1,
  };
}

/**
 * หาชุด teamId ที่อยู่ใน "ทีมครึ่งหลังของอันดับ" ณ ต้นรอบ
 * ใช้เกณฑ์อันดับอย่างเป็นทางการ (computeTeamRankings) ณ ต้นรอบก่อนเริ่มทอย
 * ทีมที่ rank > Math.ceil(totalTeams / 2) คือทีมครึ่งหลังของอันดับ
 */
export function computeBottomHalfTeamIds(teams) {
  const total = teams.length;
  const result = new Set();
  if (total < 2) return result;

  const { ranked } = computeTeamRankings(teams);
  const cutoffRank = Math.ceil(total / 2);

  for (let i = 0; i < ranked.length; i += 1) {
    if (ranked[i].rank > cutoffRank) {
      result.add(ranked[i].team.id);
    }
  }

  return result;
}

/**
 * หาผู้เล่นที่มีสิทธิ์ตอบและทอยลูกเต๋าในรอบนี้สำหรับแต่ละทีม
 * - เดี่ยว: ผู้เล่นคนเดียว (ถ้าหลุด -> activePlayerId = null, allDisconnected = true)
 * - คู่: สลับคนตาม turnIndex % 2; ถ้าคนถึงตาหลุด ให้เพื่อนอีกคนที่ออนไลน์อยู่เล่นแทนทันที
 */
export function resolveEffectiveResponder(team, playersById) {
  const members = team.memberIds || [];
  if (members.length === 0) {
    return {
      activePlayerId: null,
      designatedPlayerId: null,
      isSubstitute: false,
      allDisconnected: true,
    };
  }

  if (members.length === 1) {
    const solo = playersById.get(members[0]);
    const isOnline = Boolean(solo && solo.connected);
    return {
      activePlayerId: isOnline ? solo.id : null,
      designatedPlayerId: members[0],
      isSubstitute: false,
      allDisconnected: !isOnline,
    };
  }

  const designatedIdx = (team.turnIndex || 0) % members.length;
  const partnerIdx = 1 - designatedIdx;
  const designated = playersById.get(members[designatedIdx]);
  const partner = playersById.get(members[partnerIdx]);

  if (designated && designated.connected) {
    return {
      activePlayerId: designated.id,
      designatedPlayerId: designated.id,
      isSubstitute: false,
      allDisconnected: false,
    };
  }

  if (partner && partner.connected) {
    return {
      activePlayerId: partner.id,
      designatedPlayerId: designated ? designated.id : members[designatedIdx],
      isSubstitute: true,
      allDisconnected: false,
    };
  }

  return {
    activePlayerId: null,
    designatedPlayerId: designated ? designated.id : members[designatedIdx],
    isSubstitute: false,
    allDisconnected: true,
  };
}

/**
 * คำนวณระยะการเดินและผลช่องพิเศษของทีมในรอบนั้น (สนาม 32 ช่อง)
 * ผลช่องพิเศษดูจาก "ช่องที่ยืนตอนตอบ" (startDistance):
 * - ถึงเส้นชัยแล้ว (ช่อง 32): อยู่ที่ช่อง 32 คงเดิม (ตอบต่อได้ แต่อันดับไม่เปลี่ยน)
 * - หลุด (เดี่ยวหลุด หรือคู่หลุดทั้งสองคน): ไม่เดินและไม่ถอย (delta = 0)
 * - ตอบถูก: เดินตามลูกเต๋า 1–3; หากยืนช่อง 6, 13, 20, 27 (ลมส่ง) และเป็นทีมครึ่งหลังของอันดับ เดินเพิ่ม +2; ทอยเกินหยุดที่ช่อง 32
 * - ตอบผิด: อยู่ที่เดิม; หากยืนช่อง 10, 17, 24, 30 (บั๊ก) ถอย 1 (ไม่ต่ำกว่า 0)
 * - หมดเวลาไม่ตอบ: อยู่ที่เดิม (delta = 0)
 */
export function evaluateTeamRoundMovement({
  startDistance,
  alreadyFinished,
  isTeamDisconnected,
  answerStatus,
  diceRoll,
  isBottomHalf,
}) {
  const safeStart = clampBoardPosition(startDistance);
  const startTileNumber = distanceToTileNumber(safeStart);
  const startTileType = getTileTypeAtDistance(safeStart);

  if (alreadyFinished || safeStart >= GAME_CONFIG.FINISH_TILE) {
    return {
      startDistance: GAME_CONFIG.FINISH_TILE,
      startTileNumber: GAME_CONFIG.FINISH_TILE,
      startTileType: TILE_TYPE.FINISH,
      diceRoll: null,
      specialEffect: SPECIAL_EFFECT.FINISHED_HOLD,
      bonusOrPenalty: 0,
      totalDelta: 0,
      endDistance: GAME_CONFIG.FINISH_TILE,
      reachedFinishThisRound: false,
    };
  }

  if (isTeamDisconnected) {
    return {
      startDistance: safeStart,
      startTileNumber,
      startTileType,
      diceRoll: null,
      specialEffect: SPECIAL_EFFECT.DISCONNECTED_HOLD,
      bonusOrPenalty: 0,
      totalDelta: 0,
      endDistance: safeStart,
      reachedFinishThisRound: false,
    };
  }

  if (answerStatus === ANSWER_STATUS.CORRECT) {
    const safeDice = Math.max(
      GAME_CONFIG.DICE_MIN,
      Math.min(GAME_CONFIG.DICE_MAX, Math.floor(diceRoll || GAME_CONFIG.DICE_MIN))
    );
    const hasTailwind = startTileType === TILE_TYPE.TAILWIND && Boolean(isBottomHalf);
    const bonus = hasTailwind ? GAME_CONFIG.TAILWIND_BONUS : 0;
    const rawTarget = safeStart + safeDice + bonus;
    const endDistance = clampBoardPosition(rawTarget); // ทอยเกินหยุดที่ช่อง 32
    const actualDelta = endDistance - safeStart;

    return {
      startDistance: safeStart,
      startTileNumber,
      startTileType,
      diceRoll: safeDice,
      specialEffect: hasTailwind ? SPECIAL_EFFECT.TAILWIND_BOOST : SPECIAL_EFFECT.NONE,
      bonusOrPenalty: bonus,
      totalDelta: actualDelta,
      endDistance,
      reachedFinishThisRound: endDistance === GAME_CONFIG.FINISH_TILE,
    };
  }

  if (answerStatus === ANSWER_STATUS.WRONG) {
    if (startTileType === TILE_TYPE.BUG) {
      const endDistance = clampBoardPosition(safeStart - GAME_CONFIG.BUG_PENALTY);
      const actualDelta = endDistance - safeStart;
      return {
        startDistance: safeStart,
        startTileNumber,
        startTileType,
        diceRoll: null,
        specialEffect: SPECIAL_EFFECT.BUG_BACK,
        bonusOrPenalty: actualDelta,
        totalDelta: actualDelta,
        endDistance,
        reachedFinishThisRound: false,
      };
    }
    return {
      startDistance: safeStart,
      startTileNumber,
      startTileType,
      diceRoll: null,
      specialEffect: SPECIAL_EFFECT.NONE,
      bonusOrPenalty: 0,
      totalDelta: 0,
      endDistance: safeStart,
      reachedFinishThisRound: false,
    };
  }

  // TIMEOUT หรือไม่ได้ตอบ: อยู่ที่เดิม
  return {
    startDistance: safeStart,
    startTileNumber,
    startTileType,
    diceRoll: null,
    specialEffect: SPECIAL_EFFECT.NONE,
    bonusOrPenalty: 0,
    totalDelta: 0,
    endDistance: safeStart,
    reachedFinishThisRound: false,
  };
}
