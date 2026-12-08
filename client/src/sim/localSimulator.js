// ตัวจำลองทีม AI บนเครื่องสำหรับทดสอบกติกาขั้นที่ 2 ครบทุกข้อบนกระดาน 3D จริง
// ใช้ GameEngine เดียวกันกับฝั่งเซิร์ฟเวอร์โดยตรง (ไม่แยกตรรกะกติกา)

import grade2Bank from '../../../data/questions/grade2.json';
import grade3Bank from '../../../data/questions/grade3.json';
import { GAME_CONFIG } from '../../../shared/constants.js';
import { ROBOT_CHARACTERS } from '../../../shared/characters.js';
import { GAME_PHASE, ANSWER_STATUS } from '../../../shared/rules.js';
import { GameEngine } from '../../../shared/gameEngine.js';

const SIM_NAMES = [
  'ต้นกล้า', 'ใบบัว', 'ข้าวปั้น', 'มะลิ', 'น้ำใส', 'ภูผา',
  'ปันปัน', 'ออมสิน', 'มีนา', 'กัปตัน', 'ชมพู', 'ตะวัน',
  'ใบเตย', 'นาวา', 'พราว', 'คอปเตอร์', 'การ์ตูน', 'ฟ้าใส',
  'ขนุน', 'โมจิ', 'เปเป้', 'ลูกหว้า', 'อั่งเปา', 'มินนี่',
  'โตโน่', 'น้ำหวาน', 'ปิงปอง', 'ลูกตาล', 'เจได', 'แพรวา',
];

export class LocalMatchSimulator {
  constructor() {
    this.grade = 'ป.2';
    this.ownTeamType = 'pair'; // 'pair' | 'solo'
    this.timeScale = 1; // 1 = เวลาจริง 75 วิ/รอบ, 5 = โหมดเร่งเวลาเพื่อดูการทดสอบเร็วขึ้น
    this.engine = null;
    this.viewerPlayerId = 'p-1';
    this.partnerPlayerId = 'p-2';
    this.botSchedules = new Map(); // teamId -> { answerAtElapsedMs, choiceIdx, rollAtElapsedMs }
    this.lastRoundScheduled = -1;
    this.lastPhase = null;
    this.reset();
  }

  getQuestionsForGrade(grade) {
    return grade === 'ป.3' ? grade3Bank.questions : grade2Bank.questions;
  }

  reset(opts) {
    if (opts && opts.grade) this.grade = opts.grade;
    if (opts && opts.ownTeamType) this.ownTeamType = opts.ownTeamType;

    const players = [];
    const teams = [];

    if (this.ownTeamType === 'pair') {
      // 15 ทีมคู่ = 30 ตัวละคร (ทีม 1 คือผู้ทดสอบ + เพื่อนจำลอง)
      this.viewerPlayerId = 'p-1';
      this.partnerPlayerId = 'p-2';
      for (let t = 0; t < 15; t += 1) {
        const id1 = 'p-' + (t * 2 + 1);
        const id2 = 'p-' + (t * 2 + 2);
        const n1 = SIM_NAMES[t * 2];
        const n2 = SIM_NAMES[t * 2 + 1];
        players.push({
          id: id1,
          name: n1,
          characterId: ROBOT_CHARACTERS[(t * 2) % ROBOT_CHARACTERS.length].id,
          connected: true,
        });
        players.push({
          id: id2,
          name: n2,
          characterId: ROBOT_CHARACTERS[(t * 2 + 1) % ROBOT_CHARACTERS.length].id,
          connected: true,
        });
        teams.push({
          id: 'team-' + (t + 1),
          name: n1 + ' & ' + n2,
          memberIds: [id1, id2],
          lane: t % GAME_CONFIG.LANE_COUNT,
        });
      }
    } else {
      // ทีม 1 เป็นทีมเดี่ยว (ผู้ทดสอบ) + อีก 14 ทีมคู่ + 1 ทีมเดี่ยว = 30 ตัวละครครบเพดาน!
      this.viewerPlayerId = 'p-1';
      this.partnerPlayerId = null;
      players.push({
        id: 'p-1',
        name: SIM_NAMES[0],
        characterId: ROBOT_CHARACTERS[0].id,
        connected: true,
      });
      teams.push({
        id: 'team-1',
        name: SIM_NAMES[0] + ' (เดี่ยว)',
        memberIds: ['p-1'],
        lane: 0,
      });

      let pIdx = 1;
      let tIdx = 2;
      while (pIdx < 29) {
        const id1 = 'p-' + (pIdx + 1);
        const id2 = 'p-' + (pIdx + 2);
        const n1 = SIM_NAMES[pIdx];
        const n2 = SIM_NAMES[pIdx + 1];
        players.push({
          id: id1,
          name: n1,
          characterId: ROBOT_CHARACTERS[pIdx % ROBOT_CHARACTERS.length].id,
          connected: true,
        });
        players.push({
          id: id2,
          name: n2,
          characterId: ROBOT_CHARACTERS[(pIdx + 1) % ROBOT_CHARACTERS.length].id,
          connected: true,
        });
        teams.push({
          id: 'team-' + tIdx,
          name: n1 + ' & ' + n2,
          memberIds: [id1, id2],
          lane: (tIdx - 1) % GAME_CONFIG.LANE_COUNT,
        });
        pIdx += 2;
        tIdx += 1;
      }
      // คนที่ 30 เป็นทีมเดี่ยวอีก 1 ทีม (รวม 30 ตัวละคร)
      players.push({
        id: 'p-30',
        name: SIM_NAMES[29],
        characterId: ROBOT_CHARACTERS[9].id,
        connected: true,
      });
      teams.push({
        id: 'team-' + tIdx,
        name: SIM_NAMES[29] + ' (เดี่ยว)',
        memberIds: ['p-30'],
        lane: (tIdx - 1) % GAME_CONFIG.LANE_COUNT,
      });
    }

    this.engine = new GameEngine({
      grade: this.grade,
      questions: this.getQuestionsForGrade(this.grade),
      players,
      teams,
    });
    this.engine.startGame();
    this.botSchedules.clear();
    this.lastRoundScheduled = -1;
    this.lastPhase = null;
    this._scheduleBotsForCurrentRound();
  }

  _scheduleBotsForCurrentRound() {
    if (!this.engine || !this.engine.currentQuestion) return;
    if (this.lastRoundScheduled === this.engine.round) return;
    this.lastRoundScheduled = this.engine.round;
    this.botSchedules.clear();

    const correctIdx = this.engine.currentQuestion.answerIndex;
    const wrongChoices = [0, 1, 2].filter((c) => c !== correctIdx);

    for (let i = 0; i < this.engine.teams.length; i += 1) {
      const team = this.engine.teams[i];
      const r = Math.random();
      let choiceIdx = null;
      if (r < 0.68) {
        choiceIdx = correctIdx;
      } else if (r < 0.92) {
        choiceIdx = wrongChoices[Math.floor(Math.random() * wrongChoices.length)];
      }
      // เวลาตอบจำลองของบอท 3–18 วินาทีหลังเริ่มรอบ
      const answerAtElapsedMs = 3000 + Math.floor(Math.random() * 15000);
      // 70% กดทอยเองภายใน 1–4.5 วิ อีก 30% ปล่อยให้ระบบทอยอัตโนมัติที่วินาทีที่ 6
      const rollAtElapsedMs =
        Math.random() < 0.7 ? 1000 + Math.floor(Math.random() * 3500) : null;

      this.botSchedules.set(team.id, {
        choiceIdx,
        answerAtElapsedMs,
        rollAtElapsedMs,
      });
    }
  }

  /**
   * เดินเวลาเกมและให้ทีมจำลอง (รวมถึงเพื่อนร่วมทีมจำลองเมื่อถึงตาเพื่อน) ตัดสินใจตามเวลาจริง
   */
  step(realDtMs) {
    if (!this.engine) return;
    const dtMs = realDtMs * this.timeScale;
    this.engine.tick(dtMs);

    if (this.engine.paused) return;

    if (this.engine.phase === GAME_PHASE.ANSWERING) {
      this._scheduleBotsForCurrentRound();
      const elapsed = this.engine.phaseDurationMs - this.engine.phaseRemainingMs;
      for (let i = 0; i < this.engine.teams.length; i += 1) {
        const team = this.engine.teams[i];
        const rs = this.engine.roundTeamStates.get(team.id);
        if (!rs || rs.submittedChoice !== null) continue;

        const resp = this.engine.getTeamEffectiveResponder(team.id);
        if (!resp || !resp.activePlayerId) continue;
        // อย่าตอบแทนผู้ทดสอบ (viewerPlayerId)
        if (resp.activePlayerId === this.viewerPlayerId) continue;

        const sched = this.botSchedules.get(team.id);
        if (sched && sched.choiceIdx !== null && elapsed >= sched.answerAtElapsedMs) {
          this.engine.submitAnswer(resp.activePlayerId, sched.choiceIdx);
        }
      }
    } else if (this.engine.phase === GAME_PHASE.ROLL_AND_MOVE) {
      const elapsed = this.engine.phaseDurationMs - this.engine.phaseRemainingMs;
      for (let i = 0; i < this.engine.teams.length; i += 1) {
        const team = this.engine.teams[i];
        const rs = this.engine.roundTeamStates.get(team.id);
        if (!rs || rs.moveApplied || rs.answerStatus !== ANSWER_STATUS.CORRECT) continue;

        const resp = this.engine.getTeamEffectiveResponder(team.id);
        if (!resp || !resp.activePlayerId) continue;
        // อย่ากดทอยแทนผู้ทดสอบ (ปล่อยให้ผู้ทดสอบกดเอง หรือรอระบบทอยอัตโนมัติ)
        if (resp.activePlayerId === this.viewerPlayerId) continue;

        const sched = this.botSchedules.get(team.id);
        if (sched && sched.rollAtElapsedMs !== null && elapsed >= sched.rollAtElapsedMs) {
          this.engine.rollDice(resp.activePlayerId);
        }
      }
    }
  }

  submitViewerAnswer(choiceIdx) {
    return this.engine.submitAnswer(this.viewerPlayerId, choiceIdx);
  }

  rollViewerDice() {
    return this.engine.rollDice(this.viewerPlayerId);
  }

  togglePause() {
    if (this.engine.paused) this.engine.resume();
    else this.engine.pause();
    return this.engine.paused;
  }

  toggleViewerDisconnected() {
    const p = this.engine.playersById.get(this.viewerPlayerId);
    if (!p) return false;
    this.engine.setPlayerConnected(this.viewerPlayerId, !p.connected);
    return !p.connected;
  }

  togglePartnerDisconnected() {
    if (!this.partnerPlayerId) return false;
    const p = this.engine.playersById.get(this.partnerPlayerId);
    if (!p) return false;
    this.engine.setPlayerConnected(this.partnerPlayerId, !p.connected);
    return !p.connected;
  }

  setTimeScale(scale) {
    this.timeScale = scale;
  }

  advancePhase() {
    this.engine.advancePhaseForDemo();
    if (this.engine.phase === GAME_PHASE.ANSWERING) {
      this._scheduleBotsForCurrentRound();
    }
  }

  getSnapshot() {
    return this.engine.getSnapshot(this.viewerPlayerId);
  }
}
