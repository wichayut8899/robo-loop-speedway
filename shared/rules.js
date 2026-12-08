// ฟังก์ชันกติกาบริสุทธิ์ของเกม Robo-Loop Speedway (ไม่เปลี่ยนกติกาเอง, รองรับ Node 18 และ Chrome 109)

import {
  GAME_CONFIG,
  TILE_TYPE,
  distanceToLap,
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
  MALFUNCTION_BACK: 'malfunction_back',
  DISCONNECTED_HOLD: 'disconnected_hold',
});

/**
 * ทอยลูกเต๋า 1–3 (รับ rng ที่ฉีดได้เพื่อความแม่นยำในการทดสอบ)
 */
export function rollDice1To3(rng) {
  const randomFn = typeof rng === 'function' ? rng : Math.random;
  const span = GAME_CONFIG.DICE_MAX - GAME_CONFIG.DICE_MIN + 1;
  const val = Math.floor(randomFn() * span) + GAME_CONFIG.DICE_MIN;
  return Math.max(GAME_CONFIG.DICE_MIN, Math.min(GAME_CONFIG.DICE_MAX, val));
}

/**
 * จัดอันดับทีมตามกติกา: ระยะรวมไกลสุด > จำนวนข้อถูก > ชนะร่วม/อันดับร่วม
 */
export function computeTeamRankings(teams) {
  const sorted = teams.slice().sort((a, b) => {
    if (b.distance !== a.distance) return b.distance - a.distance;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return String(a.id).localeCompare(String(b.id));
  });

  const ranked = [];
  const rankByTeamId = new Map();

  for (let i = 0; i < sorted.length; i += 1) {
    const team = sorted[i];
    let rank = i + 1;
    if (i > 0) {
      const prev = ranked[i - 1];
      if (
        team.distance === prev.team.distance &&
        team.correctCount === prev.team.correctCount
      ) {
        rank = prev.rank;
      }
    }
    ranked.push({
      rank,
      team,
      lap: distanceToLap(team.distance),
      tileNumber: distanceToTileNumber(team.distance),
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
 * หาชุด teamId ที่อยู่ใน "ทีมครึ่งหลัง" ณ ต้นรอบ (วัดจากระยะทางรวมก่อนเริ่มทอย)
 * เกณฑ์: เรียงระยะทางจากมากไปน้อย (Standard Competition Ranking)
 * ทีมที่อันดับระยะทาง > Math.ceil(totalTeams / 2) ถือเป็นทีมครึ่งหลัง
 */
export function computeBottomHalfTeamIds(teams) {
  const total = teams.length;
  const result = new Set();
  if (total < 2) return result;

  const sorted = teams.slice().sort((a, b) => {
    const da = a.distanceAtRoundStart !== undefined ? a.distanceAtRoundStart : a.distance;
    const db = b.distanceAtRoundStart !== undefined ? b.distanceAtRoundStart : b.distance;
    if (db !== da) return db - da;
    return String(a.id).localeCompare(String(b.id));
  });

  const cutoffRank = Math.ceil(total / 2);
  let prevDist = null;
  let currentRank = 1;

  for (let i = 0; i < sorted.length; i += 1) {
    const team = sorted[i];
    const dist = team.distanceAtRoundStart !== undefined ? team.distanceAtRoundStart : team.distance;
    if (i === 0) {
      currentRank = 1;
    } else if (dist !== prevDist) {
      currentRank = i + 1;
    }
    prevDist = dist;

    if (currentRank > cutoffRank) {
      result.add(team.id);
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
 * คำนวณระยะการเดินและผลช่องพิเศษของทีมในรอบนั้น
 * ผลช่องพิเศษดูจาก "ช่องที่ยืนตอนตอบ" (startDistance) เท่านั้น:
 * - หลุด (เดี่ยวหลุด หรือคู่หลุดทั้งสองคน): ไม่เดินและไม่ถอย (delta = 0)
 * - ตอบถูก: เดินตามลูกเต๋า 1–3; หากยืนช่อง 3 หรือ 9 (ลมส่ง) และเป็นทีมครึ่งหลัง เดินเพิ่ม +2
 * - ตอบผิด: อยู่ที่เดิม; หากยืนช่อง 5 หรือ 11 (ขัดข้อง) ถอย 1 (ไม่ต่ำกว่า 0)
 * - หมดเวลาไม่ตอบ: อยู่ที่เดิม (delta = 0)
 */
export function evaluateTeamRoundMovement({
  startDistance,
  isTeamDisconnected,
  answerStatus,
  diceRoll,
  isBottomHalf,
}) {
  const safeStart = Math.max(0, Math.floor(startDistance || 0));
  const startTileNumber = distanceToTileNumber(safeStart);
  const startTileType = getTileTypeAtDistance(safeStart);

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
    };
  }

  if (answerStatus === ANSWER_STATUS.CORRECT) {
    const safeDice = Math.max(
      GAME_CONFIG.DICE_MIN,
      Math.min(GAME_CONFIG.DICE_MAX, Math.floor(diceRoll || GAME_CONFIG.DICE_MIN))
    );
    if (startTileType === TILE_TYPE.TAILWIND && Boolean(isBottomHalf)) {
      const totalDelta = safeDice + GAME_CONFIG.TAILWIND_BONUS;
      return {
        startDistance: safeStart,
        startTileNumber,
        startTileType,
        diceRoll: safeDice,
        specialEffect: SPECIAL_EFFECT.TAILWIND_BOOST,
        bonusOrPenalty: GAME_CONFIG.TAILWIND_BONUS,
        totalDelta,
        endDistance: safeStart + totalDelta,
      };
    }

    return {
      startDistance: safeStart,
      startTileNumber,
      startTileType,
      diceRoll: safeDice,
      specialEffect: SPECIAL_EFFECT.NONE,
      bonusOrPenalty: 0,
      totalDelta: safeDice,
      endDistance: safeStart + safeDice,
    };
  }

  if (answerStatus === ANSWER_STATUS.WRONG) {
    if (startTileType === TILE_TYPE.MALFUNCTION) {
      const endDistance = Math.max(0, safeStart - GAME_CONFIG.MALFUNCTION_PENALTY);
      const actualDelta = endDistance - safeStart;
      return {
        startDistance: safeStart,
        startTileNumber,
        startTileType,
        diceRoll: null,
        specialEffect: SPECIAL_EFFECT.MALFUNCTION_BACK,
        bonusOrPenalty: actualDelta,
        totalDelta: actualDelta,
        endDistance,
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
  };
}
