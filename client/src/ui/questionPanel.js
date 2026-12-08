// แผงคำถามตัวใหญ่กลางจอ (ช่วงตอบ/เฉลย), แถบทอยลูกเต๋า (ช่วงเดินเห็นกระดานเต็ม), และหน้าผลสรุป
// ใช้โครงสร้าง snapshot มาตรฐานเดียวกับเซิร์ฟเวอร์ในขั้นที่ 3

import {
  GAME_PHASE,
  ANSWER_STATUS,
  SPECIAL_EFFECT,
} from '../../../shared/rules.js';
import { TILE_TYPE } from '../../../shared/constants.js';

const CHOICE_LABELS = ['ก', 'ข', 'ค'];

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
    this.imageCache = new Map(); // imagePath -> objectUrl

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
      }
    });
  }

  _hydrateQuestionImage() {
    const img = this.mountEl.querySelector('img[data-qsrc]');
    if (!img) return;
    const rawSrc = img.getAttribute('data-qsrc');
    if (!rawSrc) return;

    const cached = this.imageCache.get(rawSrc);
    if (cached) {
      if (img.getAttribute('src') !== cached) {
        img.src = cached;
      }
      return;
    }

    const fetchAndApply = () => {
      fetch(rawSrc, { cache: 'reload' })
        .then((res) => (res.ok ? res.blob() : null))
        .then((blob) => {
          if (!blob) return;
          const objUrl = URL.createObjectURL(blob);
          this.imageCache.set(rawSrc, objUrl);
          const currentImg = this.mountEl.querySelector('img[data-qsrc]');
          if (currentImg && currentImg.getAttribute('data-qsrc') === rawSrc) {
            currentImg.src = objUrl;
          }
        })
        .catch(() => {});
    };

    img.addEventListener('error', fetchAndApply, { once: true });
    // เฉพาะกรณีที่โหลดเสร็จแล้วแต่ภาพไม่ขึ้น (naturalWidth === 0) ให้ลองดึงซ้ำ
    if (img.complete && img.naturalWidth === 0) {
      fetchAndApply();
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
      qTimer.textContent = snapshot.phaseRemainingSec + ' วิ';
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
      if (viewerTeam.startTileType === TILE_TYPE.TAILWIND) {
        if (viewerTeam.isBottomHalf) {
          specialHtml =
            '<div class="special-alert tailwind">ช่อง ' +
            viewerTeam.startTileNumber +
            ' ลมส่ง! คุณอยู่ครึ่งหลัง หากตอบถูกจะเดินเพิ่ม +2 ช่อง</div>';
        } else {
          specialHtml =
            '<div class="special-alert info">ยืนช่อง ' +
            viewerTeam.startTileNumber +
            ' (ลมส่ง — โบนัส +2 ให้เฉพาะทีมครึ่งหลัง)</div>';
        }
      } else if (viewerTeam.startTileType === TILE_TYPE.MALFUNCTION) {
        specialHtml =
          '<div class="special-alert malfunction">ระวัง! คุณยืนช่อง ' +
          viewerTeam.startTileNumber +
          ' ขัดข้อง หากตอบผิดจะถอยหลัง 1 ช่อง</div>';
      }
    }

    // ตัวเลือก 3 ข้อ
    let choicesHtml = '';
    for (let i = 0; i < q.choices.length; i += 1) {
      const isSelected = viewerTeam && viewerTeam.submittedChoice === i;
      const isCorrectChoice = isReveal && q.answerIndex === i;
      const isWrongSelected = isReveal && isSelected && q.answerIndex !== i;

      let cls = 'choice-btn';
      if (isSelected) cls += ' selected';
      if (isCorrectChoice) cls += ' correct';
      if (isWrongSelected) cls += ' wrong';

      let mark = '';
      if (isCorrectChoice) mark = '<span class="choice-mark ok">ถูก</span>';
      else if (isWrongSelected) mark = '<span class="choice-mark bad">ที่เลือก</span>';
      else if (isSelected && isAnswering) mark = '<span class="choice-mark wait">เลือกแล้ว</span>';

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
      if (viewerTeam) {
        if (viewerTeam.allDisconnected) {
          outcomeText = 'หลุดการเชื่อมต่อ — ตำแหน่งคงเดิม (ไม่เดินและไม่ถอย)';
          outcomeCls = 'neutral';
        } else if (viewerTeam.answerStatus === ANSWER_STATUS.CORRECT) {
          const boostNote =
            viewerTeam.startTileType === TILE_TYPE.TAILWIND && viewerTeam.isBottomHalf
              ? ' + โบนัสลมส่งอีก 2 ช่อง!'
              : '';
          outcomeText = 'ตอบถูกต้อง! เตรียมทอยลูกเต๋า 1–3 ช่อง' + boostNote;
          outcomeCls = 'good';
        } else if (viewerTeam.answerStatus === ANSWER_STATUS.WRONG) {
          outcomeText =
            viewerTeam.startTileType === TILE_TYPE.MALFUNCTION
              ? 'ตอบผิดบนช่องขัดข้อง! เตรียมถอยหลัง 1 ช่อง'
              : 'ตอบผิด — รอบนี้อยู่ที่เดิม';
          outcomeCls = 'bad';
        } else {
          outcomeText = 'หมดเวลาไม่ทันตอบ — รอบนี้อยู่ที่เดิม';
          outcomeCls = 'neutral';
        }
      }

      revealBoxHtml =
        '<div class="reveal-outcome ' +
        outcomeCls +
        '">' +
        escapeHtml(outcomeText) +
        '</div>' +
        '<div class="explanation-box"><strong>คำอธิบาย:</strong> ' +
        escapeHtml(q.explanation || '') +
        '</div>';
    } else if (viewerTeam && viewerTeam.hasSubmitted) {
      revealBoxHtml =
        '<div class="submitted-note">ส่งคำตอบเรียบร้อยแล้ว รอเฉลยพร้อมกันเมื่อหมดเวลา...</div>';
    }

    const resolvedImgSrc = q.image ? this.imageCache.get(q.image) || q.image : '';
    const imageHtml = q.image
      ? '<div class="question-img-wrap"><img src="' +
        escapeHtml(resolvedImgSrc) +
        '" data-qsrc="' +
        escapeHtml(q.image) +
        '" width="420" height="180" loading="eager" decoding="sync" alt="ภาพประกอบคำถาม" /></div>'
      : '';

    const timerPct =
      snapshot.phaseDurationMs > 0
        ? Math.max(0, Math.min(100, Math.round((snapshot.phaseRemainingMs / snapshot.phaseDurationMs) * 100)))
        : 0;

    return (
      '<div class="center-backdrop">' +
      '<div class="question-modal">' +
      '<div class="q-header">' +
      '<div class="q-meta">' +
      '<span class="q-pill round">รอบที่ ' +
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
      snapshot.phaseRemainingSec +
      ' วิ</div>' +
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
      // ช่วงทอยและเดิน: เห็นกระดาน 3D เต็มพื้นที่ + แถบปุ่มทอยลอยกระชับด้านบน
      const needsRoll =
        viewerTeam &&
        viewerTeam.answerStatus === ANSWER_STATUS.CORRECT &&
        !viewerTeam.moveApplied &&
        !viewerTeam.allDisconnected;

      let actionHtml = '';
      if (needsRoll) {
        if (isMyTurn) {
          actionHtml =
            '<button type="button" class="roll-cta-btn" data-action="roll">' +
            'ทอยลูกเต๋า (1–3) !' +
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

    // ช่วงเปลี่ยนรอบ (5 วิ)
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
    if (mr.specialEffect === SPECIAL_EFFECT.DISCONNECTED_HOLD) {
      return 'หลุดการเชื่อมต่อ: ตำแหน่งคงอยู่ (ไม่เดินและไม่ถอย)';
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
    if (mr.specialEffect === SPECIAL_EFFECT.MALFUNCTION_BACK) {
      return 'ช่องขัดข้อง! ตอบผิด ถอยหลัง 1 ช่อง';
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
      ? 'ชนะร่วม! (' + winnerNames.join(', ') + ')'
      : 'ผู้ชนะเลิศ: ' + (winnerNames[0] || '-');

    let ownSummary = '';
    if (viewerTeam) {
      ownSummary =
        '<div class="results-own-card">' +
        '<span>ทีมของคุณ: <strong>' +
        escapeHtml(viewerTeam.name) +
        '</strong></span>' +
        '<span>อันดับที่ <strong>' +
        viewerTeam.rank +
        '</strong></span>' +
        '<span>ระยะรวม <strong>' +
        viewerTeam.distance +
        ' ช่อง</strong> (รอบที่ ' +
        viewerTeam.lap +
        ')</span>' +
        '<span>ตอบถูก <strong>' +
        viewerTeam.correctCount +
        ' / ' +
        snapshot.totalRounds +
        ' ข้อ</strong></span>' +
        '</div>';
    }

    let rowsHtml = '';
    for (let i = 0; i < snapshot.teams.length; i += 1) {
      const t = snapshot.teams[i];
      const isOwn = viewerTeam && t.id === viewerTeam.id;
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
        t.distance +
        ' ช่อง (รอบ ' +
        t.lap +
        ')</td>' +
        '<td>' +
        t.correctCount +
        ' ข้อ</td>' +
        '</tr>';
    }

    return (
      '<div class="center-backdrop">' +
      '<div class="results-modal">' +
      '<div class="results-badge">จบการแข่งขันครบ ' +
      snapshot.totalRounds +
      ' รอบ</div>' +
      '<h2 class="results-title">' +
      escapeHtml(titleText) +
      '</h2>' +
      '<p class="results-rule-note">เกณฑ์ตัดสิน: ระยะรวมไกลสุด &gt; จำนวนข้อถูก &gt; ชนะร่วม</p>' +
      ownSummary +
      '<div class="results-table-wrap">' +
      '<table class="results-table">' +
      '<thead><tr><th>อันดับ</th><th>ทีม</th><th>ระยะรวม</th><th>ตอบถูก</th></tr></thead>' +
      '<tbody>' +
      rowsHtml +
      '</tbody>' +
      '</table>' +
      '</div>' +
      '<div class="results-actions">' +
      '<button type="button" class="roll-cta-btn" data-action="restart">กลับหน้าเข้าห้องเรียน</button>' +
      '</div>' +
      '</div>' +
      '</div>'
    );
  }
}
