// เครื่องยนต์เกมแบบ Authoritative สำหรับ Robo-Loop Speedway (ส่วน A: สนามงู 32 ช่อง)
// คุมเวลาไม่เกิน 20 รอบ × 75 วิ (ตอบ 45 / เฉลย 15 / ทอยและเดิน 10 / เปลี่ยนรอบ 5)
// จบเกมเมื่อครบ 20 รอบ หรือทุกทีมถึงเส้นชัย (ช่อง 32) หรือครูกดจบ

import {
  GAME_CONFIG,
  TILE_TYPE,
  clampBoardPosition,
  distanceToTileNumber,
  getTileTypeAtDistance,
} from './constants.js';
import {
  GAME_PHASE,
  ANSWER_STATUS,
  SPECIAL_EFFECT,
  rollDice1To3,
  shuffleQuestionChoices,
  computeTeamRankings,
  computeBottomHalfTeamIds,
  resolveEffectiveResponder,
  evaluateTeamRoundMovement,
} from './rules.js';

export class GameEngine {
  constructor(opts) {
    this.grade = opts.grade || 'ป.2';
    this.questions = Array.isArray(opts.questions) ? opts.questions.slice() : [];
    this.rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    this.shuffleRng = typeof opts.shuffleRng === 'function' ? opts.shuffleRng : Math.random;
    this.onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : null;

    this.playersById = new Map();
    const initPlayers = Array.isArray(opts.players) ? opts.players : [];
    for (let i = 0; i < initPlayers.length; i += 1) {
      const p = initPlayers[i];
      this.playersById.set(p.id, {
        id: p.id,
        name: p.name,
        characterId: p.characterId,
        teamId: null,
        connected: p.connected !== false,
      });
    }

    this.teams = [];
    this.teamsById = new Map();
    const initTeams = Array.isArray(opts.teams) ? opts.teams : [];
    for (let i = 0; i < initTeams.length; i += 1) {
      const t = initTeams[i];
      const initDist = clampBoardPosition(typeof t.distance === 'number' ? t.distance : 0);
      const alreadyFin =
        t.finishedRound !== undefined && t.finishedRound !== null
          ? t.finishedRound
          : initDist >= GAME_CONFIG.FINISH_TILE
          ? 0
          : null;
      const initCorrect = typeof t.correctCount === 'number' ? Math.max(0, t.correctCount) : 0;

      const teamObj = {
        id: t.id,
        name: t.name,
        memberIds: t.memberIds.slice(),
        type: t.memberIds.length >= 2 ? 'pair' : 'solo',
        distance: initDist,
        correctCount: initCorrect,
        finishedRound: alreadyFin,
        finishCorrectCount: alreadyFin !== null ? initCorrect : null,
        postFinishCorrectCount: 0,
        turnIndex: typeof t.turnIndex === 'number' ? t.turnIndex : 0,
      };
      this.teams.push(teamObj);
      this.teamsById.set(teamObj.id, teamObj);

      for (let m = 0; m < teamObj.memberIds.length; m += 1) {
        const player = this.playersById.get(teamObj.memberIds[m]);
        if (player) {
          player.teamId = teamObj.id;
        }
      }
    }

    this.phase = GAME_PHASE.LOBBY;
    this.teamsLocked = false;
    this.paused = false;
    this.round = 0;
    this.phaseDurationMs = 0;
    this.phaseRemainingMs = 0;
    this.autoRollDone = false;
    this.currentQuestion = null;
    this.endReason = null; // 'max_rounds' | 'all_finished' | 'teacher_ended'
    this.roundTeamStates = new Map();
    this.history = [];
  }

  _emit(type, payload) {
    if (this.onEvent) {
      this.onEvent({ type, round: this.round, phase: this.phase, payload });
    }
  }

  startGame() {
    if (this.phase !== GAME_PHASE.LOBBY) {
      return { ok: false, error: 'เกมได้เริ่มไปแล้ว' };
    }
    if (this.teams.length < GAME_CONFIG.MIN_TEAMS) {
      return { ok: false, error: 'ต้องมีอย่างน้อย 2 ทีมจึงจะเริ่มเกมได้' };
    }
    if (
      this.playersById.size < GAME_CONFIG.MIN_PLAYERS ||
      this.playersById.size > GAME_CONFIG.MAX_PLAYERS
    ) {
      return { ok: false, error: 'จำนวนผู้เล่นต้องอยู่ระหว่าง 2–30 คน' };
    }
    if (this.questions.length === 0) {
      return { ok: false, error: 'ไม่มีคลังคำถามสำหรับระดับชั้นนี้' };
    }

    this.teamsLocked = true;
    this.paused = false;
    this.endReason = null;
    this._beginRound(1);
    return { ok: true };
  }

  pause() {
    if (this.phase === GAME_PHASE.LOBBY || this.phase === GAME_PHASE.FINISHED) {
      return { ok: false, error: 'ไม่สามารถพักเกมในสถานะนี้ได้' };
    }
    if (this.paused) return { ok: true };
    this.paused = true;
    this._emit('GAME_PAUSED', { remainingMs: this.phaseRemainingMs });
    return { ok: true };
  }

  resume() {
    if (!this.paused) return { ok: true };
    this.paused = false;
    this._emit('GAME_RESUMED', { remainingMs: this.phaseRemainingMs });
    return { ok: true };
  }

  /**
   * ครูกดจบเกมและประกาศผลทันที (กติกาส่วน A: จบเมื่อครบ 20 รอบ หรือทุกทีมถึงเส้นชัย หรือครูกดจบ)
   */
  endGameNow(reason) {
    if (this.phase === GAME_PHASE.LOBBY) {
      return { ok: false, error: 'เกมยังไม่เริ่ม' };
    }
    if (this.phase === GAME_PHASE.FINISHED) {
      return { ok: true };
    }
    this.paused = false;
    this._enterFinishedPhase(reason || 'teacher_ended');
    return { ok: true };
  }

  setPlayerConnected(playerId, connected) {
    const player = this.playersById.get(playerId);
    if (!player) return { ok: false, error: 'ไม่พบผู้เล่น' };
    player.connected = Boolean(connected);
    this._emit('PLAYER_CONNECTION_CHANGED', {
      playerId: player.id,
      teamId: player.teamId,
      connected: player.connected,
    });
    return { ok: true };
  }

  getTeamEffectiveResponder(teamId) {
    const team = this.teamsById.get(teamId);
    if (!team) return null;
    return resolveEffectiveResponder(team, this.playersById);
  }

  _allTeamsFinished() {
    if (this.teams.length === 0) return false;
    for (let i = 0; i < this.teams.length; i += 1) {
      if (this.teams[i].finishedRound === null) return false;
    }
    return true;
  }

  _enterFinishedPhase(reason) {
    this.phase = GAME_PHASE.FINISHED;
    this.phaseDurationMs = 0;
    this.phaseRemainingMs = 0;
    this.endReason = reason;
    const finalRankings = computeTeamRankings(this.teams);
    this._emit('GAME_FINISHED', {
      reason,
      winners: finalRankings.winners.map((t) => t.id),
      isJointWin: finalRankings.isJointWin,
    });
  }

  _beginRound(roundNum) {
    this.round = roundNum;
    this.phase = GAME_PHASE.ANSWERING;
    this.phaseDurationMs = GAME_CONFIG.PHASE_SECONDS.ANSWERING * 1000;
    this.phaseRemainingMs = this.phaseDurationMs;
    this.autoRollDone = false;
    const baseQuestion = this.questions[(roundNum - 1) % this.questions.length];
    this.currentQuestion = shuffleQuestionChoices(baseQuestion, this.shuffleRng);

    // คำนวณ "ทีมครึ่งหลังของอันดับ" จากอันดับอย่างเป็นทางการ ณ ต้นรอบ
    const bottomHalfSet = computeBottomHalfTeamIds(this.teams);

    this.roundTeamStates.clear();
    for (let i = 0; i < this.teams.length; i += 1) {
      const team = this.teams[i];
      const startDistance = clampBoardPosition(team.distance);
      const startTileNumber = distanceToTileNumber(startDistance);
      const startTileType = getTileTypeAtDistance(startDistance);

      this.roundTeamStates.set(team.id, {
        teamId: team.id,
        startDistance,
        startTileNumber,
        startTileType,
        alreadyFinishedAtRoundStart: team.finishedRound !== null,
        isBottomHalf: bottomHalfSet.has(team.id),
        submittedChoice: null,
        submittedByPlayerId: null,
        answerStatus: ANSWER_STATUS.PENDING,
        diceRoll: null,
        autoRolled: false,
        rolledByPlayerId: null,
        moveApplied: false,
        moveResult: null,
      });
    }

    this._emit('ROUND_STARTED', {
      round: this.round,
      questionId: this.currentQuestion.id,
    });
  }

  /**
   * ส่งคำตอบ (ทีมที่ถึงเส้นชัยแล้วก็ยังส่งคำตอบต่อได้ แต่ไม่มีผลต่อตำแหน่งและอันดับ)
   */
  submitAnswer(playerId, choiceIndex) {
    if (this.paused) {
      return { ok: false, error: 'เกมกำลังพักอยู่' };
    }
    if (this.phase !== GAME_PHASE.ANSWERING) {
      return { ok: false, error: 'ขณะนี้ไม่ใช่ช่วงตอบคำถาม' };
    }
    if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex > 2) {
      return { ok: false, error: 'ตัวเลือกคำตอบไม่ถูกต้อง' };
    }

    const player = this.playersById.get(playerId);
    if (!player || !player.teamId) {
      return { ok: false, error: 'ไม่พบผู้เล่นในทีม' };
    }
    if (!player.connected) {
      return { ok: false, error: 'ผู้เล่นไม่ได้เชื่อมต่ออยู่' };
    }

    const team = this.teamsById.get(player.teamId);
    const rs = this.roundTeamStates.get(team.id);
    if (!rs) return { ok: false, error: 'ไม่พบสถานะรอบของทีม' };

    const responder = resolveEffectiveResponder(team, this.playersById);
    if (responder.activePlayerId !== playerId) {
      return { ok: false, error: 'รอบนี้ไม่ใช่ตาของคุณตอบ' };
    }

    if (rs.submittedChoice !== null) {
      return { ok: false, error: 'ทีมของคุณส่งคำตอบรอบนี้แล้ว' };
    }

    rs.submittedChoice = choiceIndex;
    rs.submittedByPlayerId = playerId;
    rs.answerStatus =
      choiceIndex === this.currentQuestion.answerIndex
        ? ANSWER_STATUS.CORRECT
        : ANSWER_STATUS.WRONG;

    this._emit('ANSWER_SUBMITTED', {
      teamId: team.id,
      playerId,
    });
    return { ok: true };
  }

  _enterRevealPhase() {
    this.phase = GAME_PHASE.REVEAL;
    this.phaseDurationMs = GAME_CONFIG.PHASE_SECONDS.REVEAL * 1000;
    this.phaseRemainingMs = this.phaseDurationMs;

    for (let i = 0; i < this.teams.length; i += 1) {
      const team = this.teams[i];
      const rs = this.roundTeamStates.get(team.id);
      if (rs.submittedChoice === null) {
        rs.answerStatus = ANSWER_STATUS.TIMEOUT;
      } else if (rs.answerStatus === ANSWER_STATUS.CORRECT) {
        if (team.finishedRound !== null) {
          // ถึงเส้นชัยแล้ว: ตอบต่อได้ แต่ไม่เปลี่ยนอันดับ (ไม่แก้ correctCount ที่ใช้จัดอันดับ)
          team.postFinishCorrectCount += 1;
        } else {
          team.correctCount += 1;
        }
      }
    }

    this._emit('REVEAL_STARTED', {
      correctIndex: this.currentQuestion.answerIndex,
    });
  }

  _enterRollAndMovePhase() {
    this.phase = GAME_PHASE.ROLL_AND_MOVE;
    this.phaseDurationMs = GAME_CONFIG.PHASE_SECONDS.ROLL_AND_MOVE * 1000;
    this.phaseRemainingMs = this.phaseDurationMs;
    this.autoRollDone = false;

    // ทีมที่ถึงเส้นชัยแล้ว, ทีมที่ไม่ได้ตอบถูก, หรือทีมที่หลุดทั้งหมด ประมวลผลทันที
    for (let i = 0; i < this.teams.length; i += 1) {
      const team = this.teams[i];
      const rs = this.roundTeamStates.get(team.id);
      const responder = resolveEffectiveResponder(team, this.playersById);

      if (rs.alreadyFinishedAtRoundStart) {
        this._applyTeamMove(team, rs, {
          isTeamDisconnected: false,
          diceRoll: null,
          autoRolled: false,
          rolledByPlayerId: null,
        });
      } else if (responder.allDisconnected) {
        this._applyTeamMove(team, rs, {
          isTeamDisconnected: true,
          diceRoll: null,
          autoRolled: false,
          rolledByPlayerId: null,
        });
      } else if (rs.answerStatus !== ANSWER_STATUS.CORRECT) {
        this._applyTeamMove(team, rs, {
          isTeamDisconnected: false,
          diceRoll: null,
          autoRolled: false,
          rolledByPlayerId: null,
        });
      }
    }

    this._emit('ROLL_AND_MOVE_STARTED', {});
  }

  _applyTeamMove(team, rs, opts) {
    if (rs.moveApplied) return rs.moveResult;

    const moveResult = evaluateTeamRoundMovement({
      startDistance: rs.startDistance,
      alreadyFinished: rs.alreadyFinishedAtRoundStart,
      isTeamDisconnected: Boolean(opts.isTeamDisconnected),
      answerStatus: rs.answerStatus,
      diceRoll: opts.diceRoll,
      isBottomHalf: rs.isBottomHalf,
    });

    rs.diceRoll = moveResult.diceRoll;
    rs.autoRolled = Boolean(opts.autoRolled);
    rs.rolledByPlayerId = opts.rolledByPlayerId || null;
    rs.moveResult = moveResult;
    rs.moveApplied = true;

    team.distance = moveResult.endDistance;
    if (moveResult.reachedFinishThisRound && team.finishedRound === null) {
      team.finishedRound = this.round;
      team.finishCorrectCount = team.correctCount;
    }

    this._emit('TEAM_MOVED', {
      teamId: team.id,
      autoRolled: rs.autoRolled,
      moveResult,
    });
    return moveResult;
  }

  rollDice(playerId) {
    if (this.paused) {
      return { ok: false, error: 'เกมกำลังพักอยู่' };
    }
    if (this.phase !== GAME_PHASE.ROLL_AND_MOVE) {
      return { ok: false, error: 'ขณะนี้ไม่ใช่ช่วงทอยลูกเต๋า' };
    }

    const player = this.playersById.get(playerId);
    if (!player || !player.teamId) {
      return { ok: false, error: 'ไม่พบผู้เล่นในทีม' };
    }
    if (!player.connected) {
      return { ok: false, error: 'ผู้เล่นไม่ได้เชื่อมต่ออยู่' };
    }

    const team = this.teamsById.get(player.teamId);
    const rs = this.roundTeamStates.get(team.id);
    if (!rs) return { ok: false, error: 'ไม่พบสถานะรอบของทีม' };

    if (rs.alreadyFinishedAtRoundStart) {
      return { ok: false, error: 'ทีมของคุณถึงเส้นชัยแล้ว ไม่ต้องทอยลูกเต๋า' };
    }

    const responder = resolveEffectiveResponder(team, this.playersById);
    if (responder.activePlayerId !== playerId) {
      return { ok: false, error: 'รอบนี้ไม่ใช่ตาของคุณทอยลูกเต๋า' };
    }

    if (rs.answerStatus !== ANSWER_STATUS.CORRECT) {
      return { ok: false, error: 'ทีมของคุณไม่ได้สิทธิ์ทอยลูกเต๋าในรอบนี้' };
    }
    if (rs.moveApplied) {
      return { ok: false, error: 'ทีมของคุณทอยลูกเต๋ารอบนี้ไปแล้ว' };
    }

    const dice = rollDice1To3(this.rng);
    const moveResult = this._applyTeamMove(team, rs, {
      isTeamDisconnected: false,
      diceRoll: dice,
      autoRolled: false,
      rolledByPlayerId: playerId,
    });

    return { ok: true, diceRoll: dice, moveResult };
  }

  _triggerAutoRolls() {
    if (this.autoRollDone) return;
    this.autoRollDone = true;

    for (let i = 0; i < this.teams.length; i += 1) {
      const team = this.teams[i];
      const rs = this.roundTeamStates.get(team.id);
      if (rs.moveApplied) continue;

      const responder = resolveEffectiveResponder(team, this.playersById);
      if (rs.alreadyFinishedAtRoundStart) {
        this._applyTeamMove(team, rs, {
          isTeamDisconnected: false,
          diceRoll: null,
          autoRolled: false,
          rolledByPlayerId: null,
        });
      } else if (responder.allDisconnected) {
        this._applyTeamMove(team, rs, {
          isTeamDisconnected: true,
          diceRoll: null,
          autoRolled: false,
          rolledByPlayerId: null,
        });
      } else if (rs.answerStatus === ANSWER_STATUS.CORRECT) {
        const dice = rollDice1To3(this.rng);
        this._applyTeamMove(team, rs, {
          isTeamDisconnected: false,
          diceRoll: dice,
          autoRolled: true,
          rolledByPlayerId: null,
        });
      }
    }
  }

  _enterTransitionPhase() {
    this._triggerAutoRolls();

    this.phase = GAME_PHASE.TRANSITION;
    this.phaseDurationMs = GAME_CONFIG.PHASE_SECONDS.TRANSITION * 1000;
    this.phaseRemainingMs = this.phaseDurationMs;

    const summary = [];
    this.roundTeamStates.forEach((rs) => {
      summary.push({
        teamId: rs.teamId,
        startDistance: rs.startDistance,
        startTileNumber: rs.startTileNumber,
        isBottomHalf: rs.isBottomHalf,
        answerStatus: rs.answerStatus,
        diceRoll: rs.diceRoll,
        autoRolled: rs.autoRolled,
        specialEffect: rs.moveResult ? rs.moveResult.specialEffect : SPECIAL_EFFECT.NONE,
        totalDelta: rs.moveResult ? rs.moveResult.totalDelta : 0,
        endDistance: rs.moveResult ? rs.moveResult.endDistance : rs.startDistance,
      });
    });
    this.history.push({ round: this.round, questionId: this.currentQuestion.id, teams: summary });

    this._emit('TRANSITION_STARTED', { round: this.round });
  }

  _finishTransition() {
    // จบเกมเมื่อทุกทีมถึงเส้นชัย (ช่อง 32) หรือครบ 20 รอบ
    if (this._allTeamsFinished()) {
      this._enterFinishedPhase('all_finished');
      return;
    }
    if (this.round >= GAME_CONFIG.TOTAL_ROUNDS) {
      this._enterFinishedPhase('max_rounds');
      return;
    }

    for (let i = 0; i < this.teams.length; i += 1) {
      const team = this.teams[i];
      if (team.memberIds.length >= 2) {
        team.turnIndex = (team.turnIndex + 1) % team.memberIds.length;
      }
    }

    this._beginRound(this.round + 1);
  }

  tick(dtMs) {
    if (
      this.paused ||
      this.phase === GAME_PHASE.LOBBY ||
      this.phase === GAME_PHASE.FINISHED
    ) {
      return;
    }
    let remainingStep = Math.max(0, Number(dtMs) || 0);

    while (
      remainingStep > 0 &&
      !this.paused &&
      this.phase !== GAME_PHASE.LOBBY &&
      this.phase !== GAME_PHASE.FINISHED
    ) {
      if (this.phase === GAME_PHASE.ROLL_AND_MOVE && !this.autoRollDone) {
        const autoRollRemainingThreshold =
          (GAME_CONFIG.PHASE_SECONDS.ROLL_AND_MOVE - GAME_CONFIG.AUTO_ROLL_AT_SECOND) * 1000;
        if (this.phaseRemainingMs - remainingStep <= autoRollRemainingThreshold) {
          const toThreshold = Math.max(0, this.phaseRemainingMs - autoRollRemainingThreshold);
          this.phaseRemainingMs -= toThreshold;
          remainingStep -= toThreshold;
          this._triggerAutoRolls();
          if (remainingStep === 0) break;
        }
      }

      if (remainingStep < this.phaseRemainingMs) {
        this.phaseRemainingMs -= remainingStep;
        remainingStep = 0;
      } else {
        remainingStep -= this.phaseRemainingMs;
        this.phaseRemainingMs = 0;

        if (this.phase === GAME_PHASE.ANSWERING) {
          this._enterRevealPhase();
        } else if (this.phase === GAME_PHASE.REVEAL) {
          this._enterRollAndMovePhase();
        } else if (this.phase === GAME_PHASE.ROLL_AND_MOVE) {
          this._enterTransitionPhase();
        } else if (this.phase === GAME_PHASE.TRANSITION) {
          this._finishTransition();
        }
      }
    }
  }

  advancePhaseForDemo() {
    if (this.phase === GAME_PHASE.LOBBY || this.phase === GAME_PHASE.FINISHED) return;
    if (this.phase === GAME_PHASE.ROLL_AND_MOVE && !this.autoRollDone) {
      this._triggerAutoRolls();
      return;
    }
    this.tick(this.phaseRemainingMs);
  }

  getSnapshot(viewerPlayerId) {
    const rankings = computeTeamRankings(this.teams);
    const viewer = viewerPlayerId ? this.playersById.get(viewerPlayerId) : null;
    const viewerTeamId = viewer ? viewer.teamId : null;

    const showAnswer =
      this.phase === GAME_PHASE.REVEAL ||
      this.phase === GAME_PHASE.ROLL_AND_MOVE ||
      this.phase === GAME_PHASE.TRANSITION ||
      this.phase === GAME_PHASE.FINISHED;

    let questionPayload = null;
    if (this.currentQuestion && this.phase !== GAME_PHASE.LOBBY) {
      questionPayload = {
        id: this.currentQuestion.id,
        grade: this.currentQuestion.grade,
        indicator: this.currentQuestion.indicator,
        prompt: this.currentQuestion.prompt,
        image: this.currentQuestion.image,
        choices: this.currentQuestion.choices.slice(),
        answerIndex: showAnswer ? this.currentQuestion.answerIndex : null,
        explanation: showAnswer ? this.currentQuestion.explanation : null,
      };
    }

    const teamsPayload = [];
    for (let i = 0; i < rankings.ranked.length; i += 1) {
      const r = rankings.ranked[i];
      const team = r.team;
      const rs = this.roundTeamStates.get(team.id) || null;
      const responder = resolveEffectiveResponder(team, this.playersById);

      const hasSubmitted = Boolean(rs && rs.submittedChoice !== null);
      const isViewerTeam = viewerTeamId === team.id;

      let specialPreview = null;
      if (rs && !rs.alreadyFinishedAtRoundStart) {
        if (rs.startTileType === TILE_TYPE.TAILWIND && rs.isBottomHalf) {
          specialPreview = 'ลมส่ง (+2 ถ้าตอบถูก)';
        } else if (rs.startTileType === TILE_TYPE.BUG) {
          specialPreview = 'ช่องบั๊ก (-1 ถ้าตอบผิด)';
        }
      }

      teamsPayload.push({
        id: team.id,
        name: team.name,
        type: team.type,
        memberIds: team.memberIds.slice(),
        distance: team.distance,
        tileNumber: r.tileNumber,
        finishedRound: team.finishedRound,
        isFinished: r.isFinished,
        correctCount: team.correctCount,
        postFinishCorrectCount: team.postFinishCorrectCount,
        rank: r.rank,
        activePlayerId: responder.activePlayerId,
        designatedPlayerId: responder.designatedPlayerId,
        isSubstitute: responder.isSubstitute,
        allDisconnected: responder.allDisconnected,
        hasSubmitted,
        submittedChoice: isViewerTeam || showAnswer ? (rs ? rs.submittedChoice : null) : null,
        answerStatus: showAnswer ? (rs ? rs.answerStatus : null) : null,
        startTileNumber: rs ? rs.startTileNumber : distanceToTileNumber(team.distance),
        startTileType: rs ? rs.startTileType : getTileTypeAtDistance(team.distance),
        alreadyFinishedAtRoundStart: rs ? rs.alreadyFinishedAtRoundStart : r.isFinished,
        isBottomHalf: rs ? rs.isBottomHalf : false,
        specialPreview,
        diceRoll: rs ? rs.diceRoll : null,
        autoRolled: rs ? rs.autoRolled : false,
        moveApplied: rs ? rs.moveApplied : false,
        moveResult: rs ? rs.moveResult : null,
      });
    }

    const rankByTeamId = new Map();
    for (let i = 0; i < rankings.ranked.length; i += 1) {
      rankByTeamId.set(rankings.ranked[i].team.id, rankings.ranked[i].rank);
    }

    const actorsPayload = [];
    this.playersById.forEach((p) => {
      const team = p.teamId ? this.teamsById.get(p.teamId) : null;
      const rs = team ? this.roundTeamStates.get(team.id) || null : null;
      const rank = team ? rankByTeamId.get(team.id) || null : null;
      const hasProgress = Boolean(
        team && (team.distance > 0 || team.correctCount > 0 || team.finishedRound !== null)
      );

      // กำหนดอารมณ์แอนิเมชันของตัวละครจิบิ (ยืนรอ / ดีใจ / งง) ตามผลรอบล่าสุด
      let animMood = 'idle';
      if (this.phase === GAME_PHASE.FINISHED) {
        if (rank !== null && rank <= 3) animMood = 'celebrate';
      } else if (
        this.phase === GAME_PHASE.REVEAL ||
        this.phase === GAME_PHASE.ROLL_AND_MOVE ||
        this.phase === GAME_PHASE.TRANSITION
      ) {
        if (
          (rs && rs.answerStatus === ANSWER_STATUS.CORRECT) ||
          (team && team.finishedRound === this.round)
        ) {
          animMood = 'celebrate';
        } else if (
          (rs && rs.answerStatus === ANSWER_STATUS.WRONG) ||
          (rs && rs.moveResult && rs.moveResult.reason === 'BUG_BACK')
        ) {
          animMood = 'confused';
        }
      } else if (team && team.finishedRound !== null) {
        animMood = 'celebrate';
      }

      actorsPayload.push({
        id: p.id,
        name: p.name,
        characterId: p.characterId,
        teamId: p.teamId,
        connected: p.connected,
        isDisconnected: !p.connected,
        distance: team ? team.distance : 0,
        isFinished: Boolean(team && team.finishedRound !== null),
        rank,
        hasProgress,
        isLeader: rank === 1 && (hasProgress || this.phase === GAME_PHASE.FINISHED),
        animMood,
      });
    });

    const autoRollRemainingMs =
      this.phase === GAME_PHASE.ROLL_AND_MOVE && !this.autoRollDone
        ? Math.max(
            0,
            this.phaseRemainingMs -
              (GAME_CONFIG.PHASE_SECONDS.ROLL_AND_MOVE - GAME_CONFIG.AUTO_ROLL_AT_SECOND) * 1000
          )
        : 0;

    return {
      grade: this.grade,
      phase: this.phase,
      paused: this.paused,
      teamsLocked: this.teamsLocked,
      round: this.round,
      totalRounds: GAME_CONFIG.TOTAL_ROUNDS,
      boardTiles: GAME_CONFIG.BOARD_TILES,
      endReason: this.endReason,
      phaseDurationMs: this.phaseDurationMs,
      phaseRemainingMs: Math.ceil(this.phaseRemainingMs),
      phaseRemainingSec: Math.ceil(this.phaseRemainingMs / 1000),
      autoRollRemainingSec: Math.ceil(autoRollRemainingMs / 1000),
      question: questionPayload,
      teams: teamsPayload,
      actors: actorsPayload,
      winners: this.phase === GAME_PHASE.FINISHED ? rankings.winners.map((w) => w.id) : [],
      isJointWin: this.phase === GAME_PHASE.FINISHED ? rankings.isJointWin : false,
      viewerPlayerId: viewerPlayerId || null,
      viewerTeamId,
    };
  }
}
