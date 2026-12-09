// แผงคำถามตัวใหญ่กลางจอ (ช่วงตอบ/เฉลย), แถบทอยลูกเต๋า (ช่วงเดินเห็นกระดานเต็ม), และหน้าผลสรุป
// ใช้โครงสร้าง snapshot มาตรฐานเดียวกับเซิร์ฟเวอร์ในขั้นที่ 3

import {
  GAME_PHASE,
  ANSWER_STATUS,
  SPECIAL_EFFECT,
} from '../../../shared/rules.js';
import { TILE_TYPE } from '../../../shared/constants.js';
import { iconSvg } from './icons.js';
import sampleBugSvg from '../../public/assets/questions/sample-bug.svg?raw';
import sampleLoopSvg from '../../public/assets/questions/sample-loop.svg?raw';
import samplePatternSvg from '../../public/assets/questions/sample-pattern.svg?raw';
import sampleSafetySvg from '../../public/assets/questions/sample-safety.svg?raw';
import sampleSequenceSvg from '../../public/assets/questions/sample-sequence.svg?raw';

const CHOICE_LABELS = ['ก', 'ข', 'ค'];

function normalizeInlineSvg(raw) {
  return String(raw || '')
    .trim()
    .replace(/font-family="Kanit/g, 'font-family="Mitr');
}

const BUILTIN_QUESTION_SVGS = Object.freeze({
  '/assets/questions/sample-bug.svg': normalizeInlineSvg(sampleBugSvg),
  '/assets/questions/sample-loop.svg': normalizeInlineSvg(sampleLoopSvg),
  '/assets/questions/sample-pattern.svg': normalizeInlineSvg(samplePatternSvg),
  '/assets/questions/sample-safety.svg': normalizeInlineSvg(sampleSafetySvg),
  '/assets/questions/sample-sequence.svg': normalizeInlineSvg(sampleSequenceSvg),
});

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getPhaseThaiLabel(phase) {
  if (phase === GAME_PHASE.ANSWERING) return 'ช่วงตอบคำถาม';
  if (phase === GAME_PHASE.REVEAL) return 'ช่วงเฉลยคำตอบ';
  if (phase === GAME_PHASE.ROLL_AND_MOVE) return 'ช่วงทอยและเดิน';
  if (phase === GAME_PHASE.TRANSITION) return 'ช่วงเปลี่ยนรอบ';
  if (phase === GAME_PHASE.FINISHED) return 'จบการแข่งขัน';
  return 'รอเริ่มเกม';
}

export class QuestionPanel {
  constructor(mountEl) {
    this.mountEl = mountEl;
    this.handlers = {
      onSubmitAnswer: null,
      onRollDice: null,
      onRestart: null,
    };
    this.lastRenderKey = '';
    this.showAllRanksModal = false;
    this.lastSnapshot = null;
    this.imageCache = new Map(); // imagePath -> objectUrl (raster fallback)
    this.svgCache = new Map(Object.entries(BUILTIN_QUESTION_SVGS)); // imagePath -> inline svg markup

    this.mountEl.addEventListener('click', (ev) => {
      const btn = ev.target.closest('button[data-action]');
      if (!btn || btn.disabled) return;
      const action = btn.getAttribute('data-action');
      if (action === 'answer' && this.handlers.onSubmitAnswer) {
        const idx = Number(btn.getAttribute('data-choice'));
        this.handlers.onSubmitAnswer(idx);
      } else if (action === 'roll' && this.handlers.onRollDice) {
        this.handlers.onRollDice();
      } else if (action === 'restart' && this.handlers.onRestart) {
        this.handlers.onRestart();
      } else if (action === 'toggle-all-ranks') {
        this.showAllRanksModal = !this.showAllRanksModal;
        if (this.lastSnapshot) this.render(this.lastSnapshot);
      } else if (action === 'close-all-ranks') {
        this.showAllRanksModal = false;
        if (this.lastSnapshot) this.render(this.lastSnapshot);
      }
    });
  }

  _hydrateQuestionImage() {
    const wrap = this.mountEl.querySelector('.question-img-wrap[data-qsrc]');
    if (!wrap) return;
    const rawSrc = wrap.getAttribute('data-qsrc');
    if (!rawSrc) return;

    // ภาพประกอบคำถามแบบ SVG: ดึงมาฝังเป็น Inline SVG เพื่อใช้ฟอนต์ Mitr ได้และไม่มีไอคอนภาพเสียบน Chrome 109/WebView
    if (/\.svg(\?|$)/i.test(rawSrc)) {
      const cachedSvg = this.svgCache.get(rawSrc);
      if (cachedSvg) {
        wrap.innerHTML = cachedSvg;
        return;
      }
      fetch(rawSrc)
        .then((res) => (res.ok ? res.text() : ''))
        .then((svgText) => {
          const trimmed = String(svgText || '').trim();
          if (!trimmed.startsWith('<svg')) return;
          const cleanSvg = trimmed.replace(/font-family="Kanit/g, 'font-family="Mitr');
          this.svgCache.set(rawSrc, cleanSvg);
          const currentWrap = this.mountEl.querySelector('.question-img-wrap[data-qsrc]');
          if (currentWrap && currentWrap.getAttribute('data-qsrc') === rawSrc) {
            currentWrap.innerHTML = cleanSvg;
          }
        })
        .catch(() => {});
      return;
    }

    const img = wrap.querySelector('img');
    if (!img) return;
    const cached = this.imageCache.get(rawSrc);
    if (cached && img.getAttribute('src') !== cached) {
      img.src = cached;
    }
  }

  setHandlers(handlers) {
    this.handlers = Object.assign({}, this.handlers, handlers);
  }

  /**
   * เรนเดอร์ UI ตามสถานะ snapshot ล่าสุด (ไม่สร้าง DOM ซ้ำหากข้อมูลแสดงผลไม่เปลี่ยน)
   */
  render(snapshot) {
    if (!snapshot) return;
    this.lastSnapshot = snapshot;
    if (snapshot.phase !== GAME_PHASE.FINISHED) {
      this.showAllRanksModal = false;
    }

    const viewerTeam = this._findViewerTeam(snapshot);
    const actorsById = new Map();
    for (let i = 0; i < snapshot.actors.length; i += 1) {
      actorsById.set(snapshot.actors[i].id, snapshot.actors[i]);
    }

    const viewerPlayer = snapshot.viewerPlayerId
      ? actorsById.get(snapshot.viewerPlayerId) || null
      : null;

    // สร้างคีย์โครงสร้าง (ไม่รวมวินาทีนับถอยหลัง เพื่อไม่ลบ DOM ปุ่มและรูปภาพซ้ำทุก 1 วินาที!)
    const keyParts = [
      snapshot.phase,
      snapshot.paused ? 'P' : 'R',
      snapshot.round,
      snapshot.endReason || '',
      snapshot.phase === GAME_PHASE.FINISHED ? (this.showAllRanksModal ? 'ALL' : 'PODIUM') : '',
      snapshot.question ? snapshot.question.id : '',
      viewerPlayer ? (viewerPlayer.connected ? '1' : '0') : '0',
      viewerTeam
        ? [
            viewerTeam.id,
            viewerTeam.activePlayerId,
            viewerTeam.isSubstitute ? 'S' : 'N',
            viewerTeam.hasSubmitted ? 'H' : 'W',
            viewerTeam.submittedChoice,
            viewerTeam.answerStatus,
            viewerTeam.diceRoll,
            viewerTeam.autoRolled ? 'A' : 'M',
            viewerTeam.moveApplied ? 'D' : 'P',
            viewerTeam.moveResult ? viewerTeam.moveResult.totalDelta : '',
          ].join(':')
        : 'none',
    ];
    const renderKey = keyParts.join('|');
    if (renderKey === this.lastRenderKey) {
      this._updateLiveTimers(snapshot);
      return;
    }
    this.lastRenderKey = renderKey;

    if (snapshot.paused) {
      this.mountEl.innerHTML =
        '<div class="center-backdrop">' +
        '<div class="pause-card">' +
        '<div class="pause-title">พักเกมชั่วคราว</div>' +
        '<p class="pause-sub" data-role="pause-sub">คุณครูกำลังพักเกมอยู่ เวลานับถอยหลังถูกหยุดไว้ที่ ' +
        snapshot.phaseRemainingSec +
        ' วินาที</p>' +
        '</div>' +
        '</div>';
      return;
    }

    if (snapshot.phase === GAME_PHASE.ANSWERING || snapshot.phase === GAME_PHASE.REVEAL) {
      this.mountEl.innerHTML = this._renderQuestionModal(snapshot, viewerTeam, viewerPlayer, actorsById);
      this._hydrateQuestionImage();
      return;
    }

    if (snapshot.phase === GAME_PHASE.ROLL_AND_MOVE || snapshot.phase === GAME_PHASE.TRANSITION) {
      this.mountEl.innerHTML = this._renderBoardActionBanner(snapshot, viewerTeam, viewerPlayer, actorsById);
      return;
    }

    if (snapshot.phase === GAME_PHASE.FINISHED) {
      this.mountEl.innerHTML = this._renderResultsModal(snapshot, viewerTeam);
      return;
    }

    this.mountEl.innerHTML = '';
  }

  _updateLiveTimers(snapshot) {
    const qTimer = this.mountEl.querySelector('[data-role="q-timer"]');
    if (qTimer) {
      const qTimerText = qTimer.querySelector('[data-role="q-timer-text"]');
      if (qTimerText) {
        qTimerText.textContent = snapshot.phaseRemainingSec + ' วิ';
      } else {
        qTimer.textContent = snapshot.phaseRemainingSec + ' วิ';
      }
      qTimer.className = 'q-timer' + (snapshot.phaseRemainingSec <= 10 ? ' urgent' : '');
    }
    const qProgress = this.mountEl.querySelector('[data-role="q-progress"]');
    if (qProgress) {
      const pct =
        snapshot.phaseDurationMs > 0
          ? Math.max(
              0,
              Math.min(100, Math.round((snapshot.phaseRemainingMs / snapshot.phaseDurationMs) * 100))
            )
          : 0;
      qProgress.style.width = pct + '%';
    }
    const bannerPhase = this.mountEl.querySelector('[data-role="banner-phase"]');
    if (bannerPhase && snapshot.phase === GAME_PHASE.ROLL_AND_MOVE) {
      bannerPhase.textContent = 'ช่วงทอยและเดิน • เหลือ ' + snapshot.phaseRemainingSec + ' วิ';
    }
    const rollSub = this.mountEl.querySelector('[data-role="roll-sub"]');
    if (rollSub) {
      rollSub.textContent = 'ไม่กดจะทอยอัตโนมัติใน ' + snapshot.autoRollRemainingSec + ' วิ';
    }
    const partnerRollStatus = this.mountEl.querySelector('[data-role="partner-roll-status"]');
    if (partnerRollStatus) {
      const pName = partnerRollStatus.getAttribute('data-partner') || 'เพื่อนร่วมทีม';
      partnerRollStatus.textContent =
        'ตอบถูก! กำลังรอเพื่อน (' +
        pName +
        ') กดทอยลูกเต๋า (ออโต้ใน ' +
        snapshot.autoRollRemainingSec +
        ' วิ)';
    }
    const transStatus = this.mountEl.querySelector('[data-role="transition-status"]');
    if (transStatus) {
      const summarySuffix = transStatus.getAttribute('data-summary') || '';
      const nextNote =
        snapshot.round < snapshot.totalRounds
          ? 'เตรียมเข้าสู่รอบที่ ' + (snapshot.round + 1) + ' ใน ' + snapshot.phaseRemainingSec + ' วิ'
          : 'กำลังสรุปผลการแข่งขันใน ' + snapshot.phaseRemainingSec + ' วิ';
      transStatus.textContent = nextNote + summarySuffix;
    }
    const pauseSub = this.mountEl.querySelector('[data-role="pause-sub"]');
    if (pauseSub) {
      pauseSub.textContent =
        'คุณครูกำลังพักเกมอยู่ เวลานับถอยหลังถูกหยุดไว้ที่ ' + snapshot.phaseRemainingSec + ' วินาที';
    }
  }

  _findViewerTeam(snapshot) {
    if (!snapshot.viewerTeamId) return null;
    for (let i = 0; i < snapshot.teams.length; i += 1) {
      if (snapshot.teams[i].id === snapshot.viewerTeamId) {
        return snapshot.teams[i];
      }
    }
    return null;
  }

  _renderQuestionModal(snapshot, viewerTeam, viewerPlayer, actorsById) {
    const q = snapshot.question;
    if (!q) return '';

    const isAnswering = snapshot.phase === GAME_PHASE.ANSWERING;
    const isReveal = snapshot.phase === GAME_PHASE.REVEAL;
    const isViewerOnline = Boolean(viewerPlayer && viewerPlayer.connected);
    const isMyTurn = Boolean(
      viewerTeam && isViewerOnline && viewerTeam.activePlayerId === snapshot.viewerPlayerId
    );
    const canClickChoice = Boolean(
      isAnswering && isMyTurn && viewerTeam && !viewerTeam.hasSubmitted
    );

    const activePlayer =
      viewerTeam && viewerTeam.activePlayerId
        ? actorsById.get(viewerTeam.activePlayerId)
        : null;

    // ป้ายแจ้งสิทธิ์การตอบ
    let turnBannerHtml = '';
    if (!isViewerOnline) {
      turnBannerHtml =
        '<div class="turn-banner warn">คุณกำลังหลุดการเชื่อมต่อ — ' +
        (viewerTeam && viewerTeam.type === 'pair'
          ? 'เพื่อนร่วมทีมจะเล่นแทนให้ก่อน'
          : 'ตำแหน่งจะคงอยู่ (ไม่เดินและไม่ถอย)') +
        '</div>';
    } else if (viewerTeam && viewerTeam.type === 'pair') {
      if (isMyTurn) {
        turnBannerHtml = viewerTeam.isSubstitute
          ? '<div class="turn-banner sub">เพื่อนร่วมทีมหลุดอยู่ — รอบนี้คุณตอบและทอยลูกเต๋าแทน!</div>'
          : '<div class="turn-banner my-turn">รอบนี้ตาคุณเป็นผู้ตอบและทอยลูกเต๋า!</div>';
      } else {
        const partnerName = activePlayer ? escapeHtml(activePlayer.name) : 'เพื่อนร่วมทีม';
        turnBannerHtml =
          '<div class="turn-banner partner-turn">รอบนี้ตาของเพื่อน (' +
          partnerName +
          ') ตอบ — ช่วยเพื่อนคิดได้ แต่กดปุ่มไม่ได้</div>';
      }
    } else {
      turnBannerHtml = '<div class="turn-banner my-turn">เล่นเดี่ยว — กดเลือกคำตอบที่ถูกต้องได้เลย!</div>';
    }

    // ป้ายแจ้งช่องพิเศษจาก "ช่องที่ยืนตอนตอบ"
    let specialHtml = '';
    if (viewerTeam) {
      if (viewerTeam.alreadyFinishedAtRoundStart) {
        specialHtml =
          '<div class="special-alert info">' +
          iconSvg('star', 18) +
          ' ถึงเส้นชัยแล้ว (ช่อง 32 รอบที่ ' +
          viewerTeam.finishedRound +
          ') — ตอบฝึกคิดต่อได้ แต่อันดับไม่เปลี่ยน</div>';
      } else if (viewerTeam.startTileType === TILE_TYPE.TAILWIND) {
        if (viewerTeam.isBottomHalf) {
          specialHtml =
            '<div class="special-alert tailwind">' +
            iconSvg('wind', 18) +
            ' ช่อง ' +
            viewerTeam.startTileNumber +
            ' ลมส่ง! คุณอยู่ครึ่งหลังของอันดับ หากตอบถูกจะเดินเพิ่ม +2 ช่อง</div>';
        } else {
          specialHtml =
            '<div class="special-alert info">' +
            iconSvg('wind', 18) +
            ' ยืนช่อง ' +
            viewerTeam.startTileNumber +
            ' (ลมส่ง — โบนัส +2 ให้เฉพาะทีมครึ่งหลังของอันดับ)</div>';
        }
      } else if (viewerTeam.startTileType === TILE_TYPE.BUG) {
        specialHtml =
          '<div class="special-alert malfunction">' +
          iconSvg('bug', 18) +
          ' ระวัง! คุณยืนช่อง ' +
          viewerTeam.startTileNumber +
          ' บั๊ก หากตอบผิดจะถอยหลัง 1 ช่อง</div>';
      }
    }

    // ตัวเลือก 3 ข้อ
    let choicesHtml = '';
    for (let i = 0; i < q.choices.length; i += 1) {
      const isSelected = viewerTeam && viewerTeam.submittedChoice === i;
      const isCorrectChoice = isReveal && q.answerIndex === i;
      const isWrongSelected = isReveal && isSelected && q.answerIndex !== i;

      let cls = 'choice-btn choice-opt-' + i;
      if (isSelected) cls += ' selected';
      if (isCorrectChoice) cls += ' correct';
      if (isWrongSelected) cls += ' wrong';

      let mark = '';
      if (isCorrectChoice) mark = '<span class="choice-mark ok">' + iconSvg('check', 18) + ' ถูก</span>';
      else if (isWrongSelected) mark = '<span class="choice-mark bad">' + iconSvg('cross', 18) + ' ที่เลือก</span>';
      else if (isSelected && isAnswering) mark = '<span class="choice-mark wait">' + iconSvg('check', 16) + ' เลือกแล้ว</span>';

      choicesHtml +=
        '<button type="button" class="' +
        cls +
        '" data-action="answer" data-choice="' +
        i +
        '"' +
        (canClickChoice ? '' : ' disabled') +
        '>' +
        '<span class="choice-key">' +
        CHOICE_LABELS[i] +
        '</span>' +
        '<span class="choice-text">' +
        escapeHtml(q.choices[i]) +
        '</span>' +
        mark +
        '</button>';
    }

    // กล่องเฉลยและคำอธิบายในช่วง REVEAL
    let revealBoxHtml = '';
    if (isReveal) {
      let outcomeText = 'รอผลการประเมิน...';
      let outcomeCls = 'neutral';
      let outcomeIcon = 'sparkle';
      if (viewerTeam) {
        if (viewerTeam.alreadyFinishedAtRoundStart) {
          outcomeText =
            viewerTeam.answerStatus === ANSWER_STATUS.CORRECT
              ? 'ตอบถูกต้อง! (ทีมคุณถึงเส้นชัยแล้ว อันดับคงเดิม)'
              : 'ถึงเส้นชัยแล้ว (ช่อง 32) — อันดับคงเดิม';
          outcomeCls = viewerTeam.answerStatus === ANSWER_STATUS.CORRECT ? 'good' : 'neutral';
          outcomeIcon = viewerTeam.answerStatus === ANSWER_STATUS.CORRECT ? 'star' : 'flag';
        } else if (viewerTeam.allDisconnected) {
          outcomeText = 'หลุดการเชื่อมต่อ — ตำแหน่งคงเดิม (ไม่เดินและไม่ถอย)';
          outcomeCls = 'neutral';
          outcomeIcon = 'warning';
        } else if (viewerTeam.answerStatus === ANSWER_STATUS.CORRECT) {
          const boostNote =
            viewerTeam.startTileType === TILE_TYPE.TAILWIND && viewerTeam.isBottomHalf
              ? ' + โบนัสลมส่งอีก 2 ช่อง!'
              : '';
          outcomeText = 'ตอบถูกต้อง! เตรียมทอยลูกเต๋า 1–3 ช่อง' + boostNote;
          outcomeCls = 'good';
          outcomeIcon = 'check';
        } else if (viewerTeam.answerStatus === ANSWER_STATUS.WRONG) {
          outcomeText =
            viewerTeam.startTileType === TILE_TYPE.BUG
              ? 'ตอบผิดบนช่องบั๊ก! เตรียมถอยหลัง 1 ช่อง'
              : 'ตอบผิด — รอบนี้อยู่ที่เดิม';
          outcomeCls = 'bad';
          outcomeIcon = 'cross';
        } else {
          outcomeText = 'หมดเวลาไม่ทันตอบ — รอบนี้อยู่ที่เดิม';
          outcomeCls = 'neutral';
          outcomeIcon = 'clock';
        }
      }

      revealBoxHtml =
        '<div class="reveal-outcome ' +
        outcomeCls +
        '">' +
        iconSvg(outcomeIcon, 22) +
        ' ' +
        escapeHtml(outcomeText) +
        '</div>' +
        '<div class="explanation-box"><strong>คำอธิบาย:</strong> ' +
        escapeHtml(q.explanation || '') +
        '</div>';
    } else if (viewerTeam && viewerTeam.hasSubmitted) {
      revealBoxHtml =
        '<div class="submitted-note">' +
        iconSvg('check', 18) +
        ' ส่งคำตอบเรียบร้อยแล้ว รอเฉลยพร้อมกันเมื่อหมดเวลา...</div>';
    }

    let imageHtml = '';
    if (q.image) {
      const isSvg = /\.svg(\?|$)/i.test(q.image);
      const cachedSvg = isSvg ? this.svgCache.get(q.image) : null;
      if (cachedSvg) {
        imageHtml =
          '<div class="question-img-wrap" data-qsrc="' +
          escapeHtml(q.image) +
          '">' +
          cachedSvg +
          '</div>';
      } else if (isSvg) {
        imageHtml =
          '<div class="question-img-wrap" data-qsrc="' +
          escapeHtml(q.image) +
          '"><span class="img-loading-hint">กำลังโหลดภาพประกอบ...</span></div>';
      } else {
        const resolvedImgSrc = this.imageCache.get(q.image) || q.image;
        imageHtml =
          '<div class="question-img-wrap" data-qsrc="' +
          escapeHtml(q.image) +
          '"><img src="' +
          escapeHtml(resolvedImgSrc) +
          '" width="420" height="180" loading="eager" decoding="sync" alt="ภาพประกอบคำถาม" /></div>';
      }
    }

    const timerPct =
      snapshot.phaseDurationMs > 0
        ? Math.max(0, Math.min(100, Math.round((snapshot.phaseRemainingMs / snapshot.phaseDurationMs) * 100)))
        : 0;

    return (
      '<div class="center-backdrop">' +
      '<div class="question-modal">' +
      '<div class="q-header">' +
      '<div class="q-meta">' +
      '<span class="q-pill round">' +
      iconSvg('flag', 18) +
      ' รอบที่ ' +
      snapshot.round +
      ' / ' +
      snapshot.totalRounds +
      '</span>' +
      '<span class="q-pill phase">' +
      getPhaseThaiLabel(snapshot.phase) +
      '</span>' +
      '<span class="q-pill grade">' +
      escapeHtml(q.grade) +
      ' • ' +
      escapeHtml(q.indicator) +
      '</span>' +
      '</div>' +
      '<div class="q-timer' +
      (snapshot.phaseRemainingSec <= 10 ? ' urgent' : '') +
      '" data-role="q-timer">' +
      iconSvg('clock', 22) +
      ' <span data-role="q-timer-text">' +
      snapshot.phaseRemainingSec +
      ' วิ</span></div>' +
      '</div>' +
      '<div class="q-progress-track"><div class="q-progress-bar" data-role="q-progress" style="width:' +
      timerPct +
      '%"></div></div>' +
      turnBannerHtml +
      specialHtml +
      '<div class="q-prompt">' +
      escapeHtml(q.prompt) +
      '</div>' +
      imageHtml +
      '<div class="choices-grid">' +
      choicesHtml +
      '</div>' +
      revealBoxHtml +
      '</div>' +
      '</div>'
    );
  }

  _renderBoardActionBanner(snapshot, viewerTeam, viewerPlayer, actorsById) {
    const isRollPhase = snapshot.phase === GAME_PHASE.ROLL_AND_MOVE;
    const isViewerOnline = Boolean(viewerPlayer && viewerPlayer.connected);
    const isMyTurn = Boolean(
      viewerTeam && isViewerOnline && viewerTeam.activePlayerId === snapshot.viewerPlayerId
    );
    const activePlayer =
      viewerTeam && viewerTeam.activePlayerId
        ? actorsById.get(viewerTeam.activePlayerId)
        : null;

    if (isRollPhase) {
      const needsRoll =
        viewerTeam &&
        !viewerTeam.alreadyFinishedAtRoundStart &&
        viewerTeam.answerStatus === ANSWER_STATUS.CORRECT &&
        !viewerTeam.moveApplied &&
        !viewerTeam.allDisconnected;

      let actionHtml = '';
      if (needsRoll) {
        if (isMyTurn) {
          actionHtml =
            '<button type="button" class="roll-cta-btn" data-action="roll">' +
            iconSvg('dice', 30) +
            ' ทอยลูกเต๋า (1–3)!' +
            '</button>' +
            '<span class="roll-sub" data-role="roll-sub">ไม่กดจะทอยอัตโนมัติใน ' +
            snapshot.autoRollRemainingSec +
            ' วิ</span>';
        } else {
          const pName = activePlayer ? escapeHtml(activePlayer.name) : 'เพื่อนร่วมทีม';
          actionHtml =
            '<span class="roll-status" data-role="partner-roll-status" data-partner="' +
            pName +
            '">ตอบถูก! กำลังรอเพื่อน (' +
            pName +
            ') กดทอยลูกเต๋า (ออโต้ใน ' +
            snapshot.autoRollRemainingSec +
            ' วิ)</span>';
        }
      } else if (viewerTeam && viewerTeam.moveResult) {
        actionHtml = '<span class="roll-result-pill">' + escapeHtml(this._formatMoveSummary(viewerTeam)) + '</span>';
      } else {
        actionHtml = '<span class="roll-status">กำลังดูการเคลื่อนที่ของทุกทีมบนกระดาน...</span>';
      }

      return (
        '<div class="board-floating-banner roll-phase">' +
        '<span class="banner-phase" data-role="banner-phase">ช่วงทอยและเดิน • เหลือ ' +
        snapshot.phaseRemainingSec +
        ' วิ</span>' +
        actionHtml +
        '</div>'
      );
    }

    const nextNote =
      snapshot.round < snapshot.totalRounds
        ? 'เตรียมเข้าสู่รอบที่ ' + (snapshot.round + 1) + ' ใน ' + snapshot.phaseRemainingSec + ' วิ'
        : 'กำลังสรุปผลการแข่งขันใน ' + snapshot.phaseRemainingSec + ' วิ';
    const summaryText =
      viewerTeam && viewerTeam.moveResult ? ' • ' + this._formatMoveSummary(viewerTeam) : '';

    return (
      '<div class="board-floating-banner transition-phase">' +
      '<span class="banner-phase">จบ รอบที่ ' +
      snapshot.round +
      ' / ' +
      snapshot.totalRounds +
      '</span>' +
      '<span class="roll-status" data-role="transition-status" data-summary="' +
      escapeHtml(summaryText) +
      '">' +
      escapeHtml(nextNote + summaryText) +
      '</span>' +
      '</div>'
    );
  }

  _formatMoveSummary(team) {
    const mr = team.moveResult;
    if (!mr) return 'อยู่ที่เดิม';
    if (mr.specialEffect === SPECIAL_EFFECT.FINISHED_HOLD) {
      return 'ถึงเส้นชัยแล้ว! (ช่อง 32 รอบที่ ' + team.finishedRound + ')';
    }
    if (mr.specialEffect === SPECIAL_EFFECT.DISCONNECTED_HOLD) {
      return 'หลุดการเชื่อมต่อ: ตำแหน่งคงอยู่ (ไม่เดินและไม่ถอย)';
    }
    if (mr.reachedFinishThisRound) {
      return (
        (team.autoRolled ? 'ทอยอัตโนมัติได้ ' : 'ทอยได้ ') +
        mr.diceRoll +
        (mr.bonusOrPenalty > 0 ? ' + ลมส่ง 2' : '') +
        ' -> ถึงปราสาทเส้นชัย (ช่อง 32)!'
      );
    }
    if (mr.specialEffect === SPECIAL_EFFECT.TAILWIND_BOOST) {
      return (
        (team.autoRolled ? 'ทอยอัตโนมัติได้ ' : 'ทอยได้ ') +
        mr.diceRoll +
        ' + ลมส่ง 2 = เดิน ' +
        mr.totalDelta +
        ' ช่อง!'
      );
    }
    if (mr.specialEffect === SPECIAL_EFFECT.BUG_BACK) {
      return 'ช่องบั๊ก! ตอบผิด ถอยหลัง 1 ช่อง';
    }
    if (mr.totalDelta > 0) {
      return (
        (team.autoRolled ? 'ทอยอัตโนมัติได้ ' : 'ทอยได้ ') +
        mr.diceRoll +
        ' = เดินหน้า ' +
        mr.totalDelta +
        ' ช่อง'
      );
    }
    return 'รอบนี้อยู่ที่เดิม (0 ช่อง)';
  }

  _renderResultsModal(snapshot, viewerTeam) {
    const winnerNames = [];
    for (let i = 0; i < snapshot.teams.length; i += 1) {
      if (snapshot.teams[i].rank === 1) {
        winnerNames.push(snapshot.teams[i].name);
      }
    }

    const titleText = snapshot.isJointWin
      ? 'ชนะร่วม! ผู้ชนะ Top 3'
      : 'ผู้ชนะ Top 3';

    const shownWinners =
      winnerNames.length > 3
        ? winnerNames.slice(0, 3).join(', ') + ' (+อีก ' + (winnerNames.length - 3) + ' ทีม)'
        : winnerNames.join(', ') || '-';

    let endBadgeText = 'จบการแข่งขันครบ ' + snapshot.totalRounds + ' รอบ';
    if (snapshot.endReason === 'all_finished') {
      endBadgeText = 'ทุกทีมถึงปราสาทเส้นชัยครบแล้ว (รอบที่ ' + snapshot.round + ')';
    } else if (snapshot.endReason === 'teacher_ended') {
      endBadgeText = 'คุณครูจบเกมและประกาศผล (รอบที่ ' + snapshot.round + ')';
    }

    const totalTeams = snapshot.teams.length;
    let ownSummaryDockHtml = '';
    if (viewerTeam) {
      const ownPosText = viewerTeam.isFinished
        ? 'ถึงเส้นชัยรอบที่ ' + viewerTeam.finishedRound + ' (ช่อง 32)'
        : 'ช่อง ' + viewerTeam.distance + ' / 32';
      const rank = viewerTeam.rank;
      const rankClass =
        rank === 1 ? 'rank-1' : rank === 2 ? 'rank-2' : rank === 3 ? 'rank-3' : 'rank-other';
      const rankIcon = rank === 1 ? 'crown' : rank <= 3 ? 'trophy' : 'star';
      const praiseText =
        rank === 1
          ? 'ยอดเยี่ยมมาก แชมป์ประจำรอบ!'
          : rank <= 3
          ? 'สุดยอดเลย ติดอันดับ Top 3!'
          : 'เก่งมาก สู้ต่อไปในรอบหน้านะ!';

      ownSummaryDockHtml =
        '<div class="podium-own-card">' +
        '<div class="podium-rank-medal ' +
        rankClass +
        '">' +
        iconSvg(rankIcon, 22) +
        '<span>#' +
        rank +
        '</span>' +
        '</div>' +
        '<div class="podium-own-details">' +
        '<div class="podium-own-heading">อันดับของคุณ: <strong>อันดับที่ ' +
        rank +
        ' / ' +
        totalTeams +
        ' ทีม</strong> • ทีม ' +
        escapeHtml(viewerTeam.name) +
        '</div>' +
        '<div class="podium-own-meta">' +
        escapeHtml(ownPosText) +
        ' • ตอบถูก <strong>' +
        viewerTeam.correctCount +
        ' ข้อ</strong> • ' +
        praiseText +
        '</div>' +
        '</div>' +
        '</div>';
    } else {
      ownSummaryDockHtml =
        '<div class="podium-own-card">' +
        '<div class="podium-rank-medal rank-other">' +
        iconSvg('trophy', 22) +
        '</div>' +
        '<div class="podium-own-details">' +
        '<div class="podium-own-heading">สรุปผลการแข่งขันทั้งหมด ' +
        totalTeams +
        ' ทีม</div>' +
        '<div class="podium-own-meta">' +
        escapeHtml(endBadgeText) +
        '</div>' +
        '</div>' +
        '</div>';
    }

    let modalHtml = '';
    if (this.showAllRanksModal) {
      let ownModalCard = '';
      if (viewerTeam) {
        const ownPosText = viewerTeam.isFinished
          ? 'ถึงเส้นชัยรอบที่ ' + viewerTeam.finishedRound + ' (ช่อง 32)'
          : 'ช่อง ' + viewerTeam.distance + ' / 32';
        ownModalCard =
          '<div class="results-own-card">' +
          '<span>ทีมของคุณ: <strong>' +
          escapeHtml(viewerTeam.name) +
          '</strong></span>' +
          '<span>อันดับที่ <strong>' +
          viewerTeam.rank +
          ' / ' +
          totalTeams +
          '</strong></span>' +
          '<span>สถานะ <strong>' +
          ownPosText +
          '</strong></span>' +
          '<span>ตอบถูก <strong>' +
          viewerTeam.correctCount +
          ' ข้อ</strong></span>' +
          '</div>';
      }

      let rowsHtml = '';
      for (let i = 0; i < snapshot.teams.length; i += 1) {
        const t = snapshot.teams[i];
        const isOwn = viewerTeam && t.id === viewerTeam.id;
        const posLabel = t.isFinished
          ? 'ถึงเส้นชัย (รอบ ' + t.finishedRound + ')'
          : 'ช่อง ' + t.distance + ' / 32';
        rowsHtml +=
          '<tr class="' +
          (isOwn ? 'own-row' : '') +
          (t.rank === 1 ? ' winner-row' : '') +
          '">' +
          '<td>#' +
          t.rank +
          '</td>' +
          '<td>' +
          escapeHtml(t.name) +
          '</td>' +
          '<td>' +
          posLabel +
          '</td>' +
          '<td>' +
          t.correctCount +
          ' ข้อ</td>' +
          '</tr>';
      }

      modalHtml =
        '<div class="center-backdrop" data-role="all-ranks-modal">' +
        '<div class="results-modal">' +
        '<div class="results-badge">' +
        escapeHtml(endBadgeText) +
        '</div>' +
        '<h2 class="results-title">' +
        iconSvg('trophy', 24) +
        ' ตารางอันดับทั้งหมด (' +
        totalTeams +
        ' ทีม)</h2>' +
        '<p class="results-rule-note">เกณฑ์ตัดสิน: ถึงเส้นชัยก่อน &gt; ช่องไกลกว่า &gt; จำนวนข้อถูก &gt; อันดับร่วม</p>' +
        ownModalCard +
        '<div class="results-table-wrap">' +
        '<table class="results-table">' +
        '<thead><tr><th>อันดับ</th><th>ทีม</th><th>ตำแหน่ง / เส้นชัย</th><th>ตอบถูก</th></tr></thead>' +
        '<tbody>' +
        rowsHtml +
        '</tbody>' +
        '</table>' +
        '</div>' +
        '<div class="results-actions">' +
        '<button type="button" class="primary-btn" data-action="close-all-ranks">' +
        iconSvg('trophy', 20) +
        ' กลับดูแท่นรางวัล 3D</button>' +
        '<button type="button" class="ghost-btn" data-action="restart">' +
        iconSvg('play', 18) +
        ' กลับหน้าเข้าห้องเรียน</button>' +
        '</div>' +
        '</div>' +
        '</div>';
    }

    return (
      '<div class="podium-overlay" data-role="podium-overlay">' +
      '<div class="podium-top-banner">' +
      '<div class="podium-title">' +
      iconSvg('trophy', 26) +
      '<span>' +
      escapeHtml(titleText) +
      '</span>' +
      iconSvg('sparkle', 22) +
      '</div>' +
      '<div class="podium-sub-pill">' +
      '<span>' +
      escapeHtml(endBadgeText) +
      '</span>' +
      '<span>•</span>' +
      '<strong>ผู้ชนะเลิศ: ' +
      escapeHtml(shownWinners) +
      '</strong>' +
      '</div>' +
      '</div>' +
      '<div class="podium-bottom-dock" data-role="podium-own-rank">' +
      ownSummaryDockHtml +
      '<div class="podium-actions">' +
      '<button type="button" class="podium-all-ranks-btn" data-action="toggle-all-ranks">' +
      iconSvg('trophy', 18) +
      ' ดูอันดับทั้งหมด</button>' +
      '<button type="button" class="primary-btn small" data-action="restart">' +
      iconSvg('play', 18) +
      ' กลับหน้าเข้าห้องเรียน</button>' +
      '</div>' +
      '</div>' +
      modalHtml +
      '</div>'
    );
  }
}
