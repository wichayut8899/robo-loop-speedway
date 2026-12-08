// แผงควบคุมหน้าครู (ภาษาไทยทั้งหมด): สร้างห้อง, เลือก ป.2/ป.3, ดูรหัสห้อง+LAN URL, รายชื่อ+ลบชื่อไม่เหมาะสม, เริ่ม/พัก/ปิดห้อง, ดูกระดาน 3D และอันดับ

import { getCharacterById } from '../../../shared/characters.js';
import { GAME_PHASE } from '../../../shared/rules.js';

const CHOICE_LABELS = ['ก', 'ข', 'ค'];

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class TeacherPanel {
  constructor(setupEl, sidebarEl) {
    this.setupEl = setupEl;
    this.sidebarEl = sidebarEl;
    this.handlers = {};
    this.selectedGradeDraft = 'ป.2';
    this.lastSetupKey = '';
    this.lastSideKey = '';

    const handleClick = (ev) => {
      const btn = ev.target.closest('button[data-action]');
      if (!btn || btn.disabled) return;
      const action = btn.getAttribute('data-action');

      if (action === 'draft-grade') {
        this.selectedGradeDraft = btn.getAttribute('data-grade') || 'ป.2';
        if (this.handlers.onDraftChanged) this.handlers.onDraftChanged();
      } else if (action === 'create-room') {
        if (this.handlers.onCreateRoom) this.handlers.onCreateRoom(this.selectedGradeDraft);
      } else if (action === 'resume-teacher') {
        if (this.handlers.onResumeRoom) this.handlers.onResumeRoom();
      } else if (action === 'forget-teacher') {
        if (this.handlers.onForgetSavedRoom) this.handlers.onForgetSavedRoom();
      } else if (action === 'set-grade') {
        if (this.handlers.onSetGrade) this.handlers.onSetGrade(btn.getAttribute('data-grade'));
      } else if (action === 'kick') {
        if (this.handlers.onKickPlayer) this.handlers.onKickPlayer(btn.getAttribute('data-player'));
      } else if (action === 'start-game') {
        if (this.handlers.onStartGame) this.handlers.onStartGame();
      } else if (action === 'pause-game') {
        if (this.handlers.onPauseGame) this.handlers.onPauseGame();
      } else if (action === 'resume-game') {
        if (this.handlers.onResumeGame) this.handlers.onResumeGame();
      } else if (action === 'close-room') {
        if (this.handlers.onCloseRoom) this.handlers.onCloseRoom();
      } else if (action === 'copy-url') {
        const url = btn.getAttribute('data-url') || '';
        if (url && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(() => {
            btn.textContent = 'คัดลอกแล้ว!';
            setTimeout(() => {
              btn.textContent = 'คัดลอกลิงก์';
            }, 1500);
          }).catch(() => {});
        }
      }
    };

    this.setupEl.addEventListener('click', handleClick);
    this.sidebarEl.addEventListener('click', handleClick);
  }

  _getDisplayStudentUrls(lanInfo) {
    const host = window.location.hostname || '';
    const isLocalHost = host === 'localhost' || host === '127.0.0.1';
    if (!isLocalHost && window.location.origin) {
      return {
        isOnline: true,
        urls: [window.location.origin],
      };
    }
    const lanUrls =
      lanInfo && Array.isArray(lanInfo.studentUrls) && lanInfo.studentUrls.length > 0
        ? lanInfo.studentUrls
        : [window.location.origin];
    return {
      isOnline: false,
      urls: lanUrls,
    };
  }

  setHandlers(handlers) {
    this.handlers = Object.assign({}, this.handlers, handlers);
  }

  render({ wsStatus, lanInfo, savedTeacher, roomState, errorMessage, noticeMessage }) {
    if (!roomState) {
      this.setupEl.style.display = 'flex';
      const setupKey = JSON.stringify({
        wsStatus,
        grade: this.selectedGradeDraft,
        saved: savedTeacher ? savedTeacher.roomCode : null,
        lanInfo,
        errorMessage: errorMessage || '',
        noticeMessage: noticeMessage || '',
      });
      if (setupKey !== this.lastSetupKey) {
        this.lastSetupKey = setupKey;
        this.setupEl.innerHTML = this._renderCreateRoomOverlay({
          wsStatus,
          lanInfo,
          savedTeacher,
          errorMessage,
          noticeMessage,
        });
      }
      this.sidebarEl.innerHTML = '';
      this.lastSideKey = '';
      return;
    }

    // มีห้องแล้ว: ซ่อนหน้าต่างสร้างห้องเพื่อเห็นกระดาน 3D เต็มพื้นที่ + แสดงแผงควบคุมครูด้านข้าง
    this.setupEl.style.display = 'none';
    this.lastSetupKey = '';

    const sideKey = JSON.stringify({
      roomCode: roomState.roomCode,
      grade: roomState.grade,
      status: roomState.status,
      canStart: roomState.canStart,
      playerCount: roomState.playerCount,
      teamCount: roomState.teamCount,
      players: roomState.players,
      lobbyTeams: roomState.lobbyTeams,
      paused: roomState.game ? roomState.game.paused : false,
      phase: roomState.game ? roomState.game.phase : 'LOBBY',
      round: roomState.game ? roomState.game.round : 0,
      qId: roomState.game && roomState.game.question ? roomState.game.question.id : null,
      teams: roomState.game
        ? roomState.game.teams.map((t) => ({
            id: t.id,
            rank: t.rank,
            distance: t.distance,
            lap: t.lap,
            correctCount: t.correctCount,
            hasSubmitted: t.hasSubmitted,
            allDisconnected: t.allDisconnected,
          }))
        : [],
      lanInfo,
      errorMessage: errorMessage || '',
    });

    if (sideKey === this.lastSideKey) return;
    this.lastSideKey = sideKey;
    this.sidebarEl.innerHTML = this._renderTeacherSidebar(roomState, lanInfo, errorMessage);
  }

  _renderCreateRoomOverlay({ wsStatus, lanInfo, savedTeacher, errorMessage, noticeMessage }) {
    const urlInfo = this._getDisplayStudentUrls(lanInfo);
    const urls = urlInfo.urls;
    const urlHeading = urlInfo.isOnline
      ? 'ลิงก์สำหรับเปิดบนเครื่องนักเรียน:'
      : 'ลิงก์สำหรับเครื่องนักเรียนในวง LAN:';

    const savedHtml = savedTeacher
      ? '<div class="saved-session-box">' +
        '<div><strong>พบห้องเรียนเดิมที่เปิดค้างไว้:</strong> รหัสห้อง <b>' +
        escapeHtml(savedTeacher.roomCode) +
        '</b></div>' +
        '<div class="saved-session-actions">' +
        '<button type="button" class="primary-btn small" data-action="resume-teacher">กลับเข้าคุมห้องเดิม</button>' +
        '<button type="button" class="ghost-btn small" data-action="forget-teacher">สร้างห้องใหม่</button>' +
        '</div>' +
        '</div>'
      : '';

    return (
      '<div class="lobby-card join-card">' +
      '<div class="lobby-brand">' +
      '<h1>หน้าควบคุมสำหรับคุณครู</h1>' +
      '<p>Robo-Loop Speedway • วิชาวิทยาการคำนวณ ป.2–ป.3</p>' +
      '</div>' +
      (noticeMessage ? '<div class="alert-box info">' + escapeHtml(noticeMessage) + '</div>' : '') +
      (errorMessage ? '<div class="alert-box error">' + escapeHtml(errorMessage) + '</div>' : '') +
      savedHtml +
      '<div class="teacher-grade-pick">' +
      '<span class="field-label">เลือกระดับชั้นสำหรับคลังคำถาม</span>' +
      '<div class="grade-toggle-row">' +
      '<button type="button" class="grade-btn' +
      (this.selectedGradeDraft === 'ป.2' ? ' active' : '') +
      '" data-action="draft-grade" data-grade="ป.2">ประถมศึกษาปีที่ 2 (ป.2)</button>' +
      '<button type="button" class="grade-btn' +
      (this.selectedGradeDraft === 'ป.3' ? ' active' : '') +
      '" data-action="draft-grade" data-grade="ป.3">ประถมศึกษาปีที่ 3 (ป.3)</button>' +
      '</div>' +
      '</div>' +
      '<button type="button" class="primary-btn large" data-action="create-room"' +
      (wsStatus === 'connected' ? '' : ' disabled') +
      '>สร้างห้องเรียนใหม่</button>' +
      '<div class="lan-hint-box">' +
      '<strong>' +
      urlHeading +
      '</strong>' +
      '<div class="lan-url-list">' +
      urls.map((u) => '<code>' + escapeHtml(u) + '</code>').join('') +
      '</div>' +
      '<small>ไม่มีฐานข้อมูล เก็บข้อมูลในหน่วยความจำเท่านั้น ปิดห้องแล้วลบทันที</small>' +
      '</div>' +
      '<div class="join-footer">' +
      '<span class="conn-dot ' +
      escapeHtml(wsStatus) +
      '">' +
      (wsStatus === 'connected' ? 'เชื่อมต่อเซิร์ฟเวอร์แล้ว' : 'กำลังเชื่อมต่อเซิร์ฟเวอร์...') +
      '</span>' +
      '<a class="teacher-link" href="/">ไปหน้านักเรียน</a>' +
      '</div>' +
      '</div>'
    );
  }

  _renderTeacherSidebar(roomState, lanInfo, errorMessage) {
    const isLobby = roomState.status === 'LOBBY';
    const isPlaying = roomState.status === 'PLAYING';
    const isFinished = roomState.status === 'FINISHED';
    const isPaused = Boolean(roomState.game && roomState.game.paused);

    const urlInfo = this._getDisplayStudentUrls(lanInfo);
    const studentUrl = urlInfo.urls[0] || window.location.origin;

    // 1) รหัสห้อง + ลิงก์ LAN + เลือก ป.2/ป.3 + ปุ่มคุมเกม
    let controlsHtml = '';
    if (isLobby) {
      controlsHtml =
        '<div class="teacher-grade-mini">' +
        '<button type="button" class="mini-grade-btn' +
        (roomState.grade === 'ป.2' ? ' active' : '') +
        '" data-action="set-grade" data-grade="ป.2">ชั้น ป.2</button>' +
        '<button type="button" class="mini-grade-btn' +
        (roomState.grade === 'ป.3' ? ' active' : '') +
        '" data-action="set-grade" data-grade="ป.3">ชั้น ป.3</button>' +
        '</div>' +
        '<button type="button" class="primary-btn full" data-action="start-game"' +
        (roomState.canStart ? '' : ' disabled') +
        '>' +
        (roomState.canStart
          ? 'เริ่มเกม (' + roomState.teamCount + ' ทีม)'
          : 'ต้องมีอย่างน้อย 2 ทีม (ตอนนี้ ' + roomState.teamCount + ')') +
        '</button>';
    } else if (isPlaying) {
      controlsHtml = isPaused
        ? '<button type="button" class="primary-btn full" data-action="resume-game">เล่นเกมต่อ</button>'
        : '<button type="button" class="accent-btn full" data-action="pause-game">พักเกมชั่วคราว</button>';
    } else if (isFinished) {
      controlsHtml =
        '<div class="alert-box info">จบการแข่งขันครบ 20 รอบแล้ว ดูผลอันดับด้านล่างได้เลย</div>';
    }

    // 2) กล่องคำถามรอบปัจจุบันสำหรับครู (ตอนกำลังแข่ง)
    let questionBoxHtml = '';
    if (roomState.game && roomState.game.question && !isLobby) {
      const q = roomState.game.question;
      const ansIdx =
        typeof roomState.game.teacherAnswerIndex === 'number'
          ? roomState.game.teacherAnswerIndex
          : q.answerIndex;
      const ansText =
        typeof ansIdx === 'number' && q.choices[ansIdx]
          ? CHOICE_LABELS[ansIdx] + '. ' + q.choices[ansIdx]
          : '-';

      const submittedCount = roomState.game.teams.filter((t) => t.hasSubmitted).length;

      questionBoxHtml =
        '<section class="teacher-card teacher-question-card">' +
        '<div class="panel-header"><span>โจทย์รอบที่ ' +
        roomState.game.round +
        ' / ' +
        roomState.game.totalRounds +
        '</span><span class="mini-tag">ตอบแล้ว ' +
        submittedCount +
        '/' +
        roomState.game.teams.length +
        ' ทีม</span></div>' +
        '<p class="tq-prompt">' +
        escapeHtml(q.prompt) +
        '</p>' +
        '<div class="tq-ans">เฉลย: <strong>' +
        escapeHtml(ansText) +
        '</strong></div>' +
        '</section>';
    }

    // 3) ตารางอันดับทีม (ระหว่างแข่ง / จบเกม) หรือรายชื่อทีม (ใน Lobby)
    let rankingHtml = '';
    if (roomState.game && roomState.game.teams && roomState.game.teams.length > 0) {
      let rows = '';
      for (let i = 0; i < roomState.game.teams.length; i += 1) {
        const t = roomState.game.teams[i];
        rows +=
          '<li class="lb-item' +
          (t.rank === 1 ? ' own' : '') +
          '">' +
          '<div class="lb-left">' +
          '<span class="lb-rank">' +
          t.rank +
          '</span>' +
          '<span class="lb-name">' +
          escapeHtml(t.name) +
          '</span>' +
          '</div>' +
          '<span class="lb-stat">รอบ ' +
          t.lap +
          ' • ' +
          t.distance +
          ' ช่อง (' +
          t.correctCount +
          ' ถูก)</span>' +
          '</li>';
      }
      rankingHtml =
        '<section class="teacher-card teacher-scroll-card">' +
        '<div class="panel-header"><span>อันดับทีม (' +
        roomState.game.teams.length +
        ' ทีม)</span></div>' +
        '<ul class="leaderboard-list">' +
        rows +
        '</ul>' +
        '</section>';
    }

    // 4) รายชื่อนักเรียนทั้งหมด + ปุ่มลบชื่อไม่เหมาะสม (Kick)
    let rosterRows = '';
    const visiblePlayers = roomState.players.filter((p) => !p.kicked);
    if (visiblePlayers.length === 0) {
      rosterRows =
        '<li class="empty-roster">ยังไม่มีนักเรียนเข้าห้อง (ให้นักเรียนเปิด ' +
        escapeHtml(studentUrl) +
        ' แล้วกรอกรหัสห้อง ' +
        escapeHtml(roomState.roomCode) +
        ')</li>';
    } else {
      for (let i = 0; i < visiblePlayers.length; i += 1) {
        const p = visiblePlayers[i];
        const ch = getCharacterById(p.characterId);
        const statusDot = p.connected ? 'online' : 'offline';
        const modeTag =
          p.mode === 'pair' ? 'ทีมคู่' : p.mode === 'solo' ? 'เดี่ยว' : 'กำลังเลือก';
        rosterRows +=
          '<li class="roster-item">' +
          '<div class="roster-left">' +
          '<span class="status-dot ' +
          statusDot +
          '"></span>' +
          '<span class="roster-name">' +
          escapeHtml(p.name) +
          '</span>' +
          '<span class="roster-meta">' +
          escapeHtml(ch.name) +
          ' • ' +
          modeTag +
          '</span>' +
          '</div>' +
          '<button type="button" class="kick-btn" data-action="kick" data-player="' +
          escapeHtml(p.id) +
          '">ลบชื่อ</button>' +
          '</li>';
      }
    }

    return (
      '<section class="teacher-card room-code-card">' +
      '<div class="code-row">' +
      '<div>' +
      '<span class="code-label">รหัสห้องเรียน</span>' +
      '<div class="big-room-code" id="teacher-room-code">' +
      escapeHtml(roomState.roomCode) +
      '</div>' +
      '</div>' +
      '<div class="room-counts">' +
      '<span>ชั้น <strong>' +
      escapeHtml(roomState.grade) +
      '</strong></span>' +
      '<span>นักเรียน <strong>' +
      visiblePlayers.length +
      '/30</strong></span>' +
      '<span>ทีม <strong>' +
      roomState.teamCount +
      '</strong></span>' +
      '</div>' +
      '</div>' +
      '<div class="lan-mini-url"><span>ลิงก์นักเรียน: <code>' +
      escapeHtml(studentUrl) +
      '</code></span><button type="button" class="mini-btn" data-action="copy-url" data-url="' +
      escapeHtml(studentUrl) +
      '">คัดลอกลิงก์</button></div>' +
      (errorMessage ? '<div class="alert-box error small">' + escapeHtml(errorMessage) + '</div>' : '') +
      controlsHtml +
      '<button type="button" class="danger-btn full small" data-action="close-room">ปิดห้องและลบข้อมูลในเครื่อง</button>' +
      '</section>' +
      questionBoxHtml +
      rankingHtml +
      '<section class="teacher-card teacher-scroll-card">' +
      '<div class="panel-header"><span>รายชื่อนักเรียน (' +
      visiblePlayers.length +
      ' คน)</span><span class="mini-tag">ลบชื่อไม่เหมาะสมได้</span></div>' +
      '<ul class="roster-list">' +
      rosterRows +
      '</ul>' +
      '</section>'
    );
  }
}
