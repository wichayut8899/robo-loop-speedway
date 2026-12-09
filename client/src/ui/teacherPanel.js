// แผงควบคุมหน้าครู (คอมและมือถือ): รหัสผ่านหน้าครู, สร้างห้อง, อันดับขนาดใหญ่กลางจอ, ซ่อนเฉลยช่วงนักเรียนกำลังตอบ,
// ปุ่มควบคุมตรึงล่างจอเห็นตลอด (พักเกม/เล่นต่อ, จบเกมและประกาศผล, ปิดห้อง) พร้อมกล่องถามยืนยันปุ่มอันตรายสีแดง

import { getCharacterById } from '../../../shared/characters.js';
import { GAME_PHASE } from '../../../shared/rules.js';
import { iconSvg } from './icons.js';

const CHOICE_LABELS = ['ก', 'ข', 'ค'];

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class TeacherPanel {
  constructor(setupEl, sidebarEl, controlDockEl) {
    this.setupEl = setupEl;
    this.sidebarEl = sidebarEl;
    this.controlDockEl = controlDockEl;
    this.handlers = {};
    this.selectedGradeDraft = 'ป.2';
    this.lastSetupKey = '';
    this.lastSideKey = '';
    this.lastControlKey = '';
    this.pendingConfirm = null; // null | 'end-game' | 'close-room'

    // กล่องถามยืนยันกลางจอสำหรับปุ่มอันตราย (ไม่พึ่ง window.confirm ของ Windows 8.1)
    this.confirmEl = document.createElement('div');
    this.confirmEl.id = 'teacher-confirm-root';
    this.confirmEl.className = 'confirm-root';
    this.confirmEl.style.display = 'none';
    document.body.appendChild(this.confirmEl);

    this.setupEl.addEventListener('submit', (ev) => {
      const form = ev.target.closest('form[data-form="teacher-auth"]');
      if (!form) return;
      ev.preventDefault();
      const pwInput = form.querySelector('input[name="teacherPassword"]');
      if (this.handlers.onSubmitPassword) {
        this.handlers.onSubmitPassword(pwInput ? pwInput.value : '');
      }
    });

    const handleClick = (ev) => {
      const btn = ev.target.closest('button[data-action]');
      if (!btn || btn.disabled) return;
      const action = btn.getAttribute('data-action');

      if (action === 'draft-grade') {
        this.selectedGradeDraft = btn.getAttribute('data-grade') || 'ป.2';
        if (this.handlers.onDraftChanged) this.handlers.onDraftChanged();
      } else if (action === 'create-room') {
        if (this.handlers.onCreateRoom) this.handlers.onCreateRoom(this.selectedGradeDraft);
      } else if (action === 'logout-teacher') {
        if (this.handlers.onLogoutTeacher) this.handlers.onLogoutTeacher();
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
      } else if (action === 'end-game') {
        this._openConfirm('end-game');
      } else if (action === 'close-room') {
        this._openConfirm('close-room');
      } else if (action === 'cancel-confirm') {
        this._closeConfirm();
      } else if (action === 'confirm-danger') {
        const target = this.pendingConfirm;
        this._closeConfirm();
        if (target === 'end-game' && this.handlers.onEndGame) {
          this.handlers.onEndGame();
        } else if (target === 'close-room' && this.handlers.onCloseRoom) {
          this.handlers.onCloseRoom();
        }
      } else if (action === 'copy-url') {
        const url = btn.getAttribute('data-url') || '';
        if (url && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard
            .writeText(url)
            .then(() => {
              btn.innerHTML = iconSvg('check', 14) + ' คัดลอกแล้ว!';
              setTimeout(() => {
                btn.innerHTML = iconSvg('copy', 14) + ' คัดลอกลิงก์';
              }, 1500);
            })
            .catch(() => {});
        }
      }
    };

    this.setupEl.addEventListener('click', handleClick);
    this.sidebarEl.addEventListener('click', handleClick);
    if (this.controlDockEl) {
      this.controlDockEl.addEventListener('click', handleClick);
    }
    this.confirmEl.addEventListener('click', handleClick);
  }

  _openConfirm(kind) {
    this.pendingConfirm = kind;
    const isEndGame = kind === 'end-game';
    const title = isEndGame ? 'ยืนยันจบเกมและประกาศผล?' : 'ยืนยันปิดห้องเรียน?';
    const desc = isEndGame
      ? 'ระบบจะหยุดการแข่งขันทันทีและประกาศผลอันดับตามตำแหน่งปัจจุบันของทุกทีม'
      : 'ห้องเรียนและข้อมูลผู้เล่นทั้งหมดจะถูกลบออกจากหน่วยความจำทันที และไม่สามารถกู้คืนได้';
    const confirmLabel = isEndGame ? 'ยืนยันจบเกมทันที' : 'ยืนยันปิดห้องและลบข้อมูล';

    this.confirmEl.style.display = 'flex';
    this.confirmEl.innerHTML =
      '<div class="confirm-modal" role="dialog" aria-modal="true">' +
      '<div class="confirm-icon-circle">' +
      iconSvg('warning', 40) +
      '</div>' +
      '<h3 class="confirm-title">' +
      escapeHtml(title) +
      '</h3>' +
      '<p class="confirm-desc">' +
      escapeHtml(desc) +
      '</p>' +
      '<div class="confirm-modal-actions">' +
      '<button type="button" class="ghost-btn" data-action="cancel-confirm">' +
      iconSvg('cross', 20) +
      ' ยกเลิก</button>' +
      '<button type="button" class="danger-btn" data-action="confirm-danger">' +
      iconSvg(isEndGame ? 'stop' : 'door', 20) +
      ' ' +
      escapeHtml(confirmLabel) +
      '</button>' +
      '</div>' +
      '</div>';
  }

  _closeConfirm() {
    this.pendingConfirm = null;
    this.confirmEl.style.display = 'none';
    this.confirmEl.innerHTML = '';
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

  render({
    wsStatus,
    lanInfo,
    savedTeacher,
    roomState,
    teacherAuthed,
    authPending,
    errorMessage,
    noticeMessage,
  }) {
    // 1) ยังไม่ได้ยืนยันรหัสผ่านคุณครู -> แสดงหน้าใส่รหัสผ่านที่ตรวจที่เซิร์ฟเวอร์
    if (!teacherAuthed) {
      this._closeConfirm();
      this.setupEl.style.display = 'flex';
      if (this.controlDockEl) {
        this.controlDockEl.style.display = 'none';
        this.controlDockEl.innerHTML = '';
      }
      this.sidebarEl.innerHTML = '';
      this.lastSideKey = '';
      this.lastControlKey = '';

      const passwordDisabled = Boolean(
        lanInfo && lanInfo.teacherPasswordConfigured === false
      );
      const authKey = JSON.stringify({
        step: passwordDisabled ? 'disabled' : 'auth',
        wsStatus,
        authPending: Boolean(authPending),
        errorMessage: errorMessage || '',
        noticeMessage: noticeMessage || '',
      });
      if (authKey !== this.lastSetupKey) {
        const oldPw = this.setupEl.querySelector('input[name="teacherPassword"]');
        const draftPw = oldPw ? oldPw.value : '';
        this.lastSetupKey = authKey;
        this.setupEl.innerHTML = passwordDisabled
          ? this._renderPasswordDisabledGate({ wsStatus })
          : this._renderPasswordGate({
              wsStatus,
              authPending,
              errorMessage,
              noticeMessage,
              draftPw,
            });
      }
      return;
    }

    // 2) ยืนยันรหัสผ่านแล้ว แต่ยังไม่ได้สร้างห้อง
    if (!roomState) {
      this._closeConfirm();
      this.setupEl.style.display = 'flex';
      if (this.controlDockEl) {
        this.controlDockEl.style.display = 'none';
        this.controlDockEl.innerHTML = '';
      }
      this.sidebarEl.innerHTML = '';
      this.lastSideKey = '';
      this.lastControlKey = '';

      const setupKey = JSON.stringify({
        step: 'create',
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
      return;
    }

    // 3) มีห้องเรียนแล้ว -> ซ่อน Overlay และแสดงกระดาน + รายการกลางจอ + ปุ่มควบคุมตรึงล่างจอตลอดเวลา
    this.setupEl.style.display = 'none';
    this.lastSetupKey = '';

    const sideKey = JSON.stringify({
      roomCode: roomState.roomCode,
      grade: roomState.grade,
      status: roomState.status,
      playerCount: roomState.playerCount,
      teamCount: roomState.teamCount,
      players: roomState.players,
      lobbyTeams: roomState.lobbyTeams,
      paused: roomState.game ? roomState.game.paused : false,
      phase: roomState.game ? roomState.game.phase : 'LOBBY',
      round: roomState.game ? roomState.game.round : 0,
      qId: roomState.game && roomState.game.question ? roomState.game.question.id : null,
      teacherAns: roomState.game ? roomState.game.teacherAnswerIndex : null,
      teams: roomState.game
        ? roomState.game.teams.map((t) => ({
            id: t.id,
            rank: t.rank,
            distance: t.distance,
            isFinished: t.isFinished,
            finishedRound: t.finishedRound,
            correctCount: t.correctCount,
            hasSubmitted: t.hasSubmitted,
            allDisconnected: t.allDisconnected,
          }))
        : [],
      lanInfo,
      errorMessage: errorMessage || '',
    });

    if (sideKey !== this.lastSideKey) {
      this.lastSideKey = sideKey;
      this.sidebarEl.innerHTML = this._renderTeacherSidebar(roomState, lanInfo, errorMessage);
    }

    if (this.controlDockEl) {
      this.controlDockEl.style.display = 'flex';
      const controlKey = JSON.stringify({
        status: roomState.status,
        canStart: roomState.canStart,
        teamCount: roomState.teamCount,
        paused: roomState.game ? roomState.game.paused : false,
      });
      if (controlKey !== this.lastControlKey) {
        this.lastControlKey = controlKey;
        this.controlDockEl.innerHTML = this._renderPinnedControlDock(roomState);
      }
    }
  }

  _renderPasswordDisabledGate({ wsStatus }) {
    const connText =
      wsStatus === 'connected'
        ? 'เชื่อมต่อเซิร์ฟเวอร์แล้ว'
        : wsStatus === 'reconnecting'
        ? 'กำลังเชื่อมต่อเซิร์ฟเวอร์ใหม่...'
        : 'กำลังเชื่อมต่อเซิร์ฟเวอร์...';

    return (
      '<div class="lobby-card join-card teacher-auth-card">' +
      '<div class="lobby-brand">' +
      '<h1 class="icon-heading">' +
      iconSvg('warning', 30) +
      ' ปิดการเข้าถึงหน้าคุณครูชั่วคราว</h1>' +
      '<p>Robo-Loop Speedway • ยังไม่ได้ตั้งค่า Environment Variable <code>TEACHER_PASSWORD</code></p>' +
      '</div>' +
      '<div class="alert-box error">กรุณาตั้งค่าตัวแปรสภาพแวดล้อม <strong>TEACHER_PASSWORD</strong> บน Render (หรือระบบที่รันเซิร์ฟเวอร์) แล้วรีสตาร์ทเซิร์ฟเวอร์ก่อนเข้าใช้งานโหมดคุณครู</div>' +
      '<div class="join-footer">' +
      '<span class="conn-dot ' +
      escapeHtml(wsStatus) +
      '">' +
      connText +
      '</span>' +
      '<a class="teacher-link" href="/">' +
      iconSvg('users', 16) +
      ' ไปหน้านักเรียน</a>' +
      '</div>' +
      '</div>'
    );
  }

  _renderPasswordGate({ wsStatus, authPending, errorMessage, noticeMessage, draftPw }) {
    const connText =
      wsStatus === 'connected'
        ? 'เชื่อมต่อเซิร์ฟเวอร์แล้ว'
        : wsStatus === 'reconnecting'
        ? 'กำลังเชื่อมต่อเซิร์ฟเวอร์ใหม่...'
        : 'กำลังเชื่อมต่อเซิร์ฟเวอร์...';

    return (
      '<div class="lobby-card join-card teacher-auth-card">' +
      '<div class="lobby-brand">' +
      '<h1 class="icon-heading">' +
      iconSvg('lock', 30) +
      ' เข้าสู่โหมดคุณครู</h1>' +
      '<p>Robo-Loop Speedway • กรุณาใส่รหัสผ่านคุณครู (ตรวจสอบที่เซิร์ฟเวอร์)</p>' +
      '</div>' +
      (noticeMessage ? '<div class="alert-box info">' + escapeHtml(noticeMessage) + '</div>' : '') +
      (errorMessage ? '<div class="alert-box error">' + escapeHtml(errorMessage) + '</div>' : '') +
      '<form class="join-form" data-form="teacher-auth">' +
      '<label class="field-group">' +
      '<span>รหัสผ่านสำหรับคุณครู</span>' +
      '<input type="password" name="teacherPassword" autocomplete="current-password" placeholder="ใส่รหัสผ่านคุณครู" value="' +
      escapeHtml(draftPw) +
      '" required />' +
      '</label>' +
      '<button type="submit" class="primary-btn large"' +
      (wsStatus === 'connected' && !authPending ? '' : ' disabled') +
      '>' +
      iconSvg('shield', 24) +
      (authPending ? ' กำลังตรวจสอบ...' : ' เข้าสู่ระบบคุณครู') +
      '</button>' +
      '</form>' +
      '<div class="join-footer">' +
      '<span class="conn-dot ' +
      escapeHtml(wsStatus) +
      '">' +
      connText +
      '</span>' +
      '<a class="teacher-link" href="/">' +
      iconSvg('users', 16) +
      ' ไปหน้านักเรียน</a>' +
      '</div>' +
      '</div>'
    );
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
        '<button type="button" class="primary-btn small" data-action="resume-teacher">' +
        iconSvg('play', 16) +
        ' กลับเข้าคุมห้องเดิม</button>' +
        '<button type="button" class="ghost-btn small" data-action="forget-teacher">สร้างห้องใหม่</button>' +
        '</div>' +
        '</div>'
      : '';

    return (
      '<div class="lobby-card join-card">' +
      '<div class="lobby-brand">' +
      '<h1 class="icon-heading">' +
      iconSvg('crown', 30) +
      ' หน้าควบคุมสำหรับคุณครู</h1>' +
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
      '>' +
      iconSvg('play', 24) +
      ' สร้างห้องเรียนใหม่</button>' +
      '<div class="lan-hint-box">' +
      '<strong class="icon-label">' +
      iconSvg('link', 16) +
      ' ' +
      urlHeading +
      '</strong>' +
      '<div class="lan-url-list">' +
      urls.map((u) => '<code>' + escapeHtml(u) + '</code>').join('') +
      '</div>' +
      '<small>ไม่มีฐานข้อมูล เก็บข้อมูลในหน่วยความจำเท่านั้น ปิดห้องแล้วลบทันที</small>' +
      '</div>' +
      '<div class="join-footer">' +
      '<button type="button" class="ghost-btn small" data-action="logout-teacher">' +
      iconSvg('lock', 14) +
      ' ออกจากโหมดครู</button>' +
      '<a class="teacher-link" href="/">' +
      iconSvg('users', 16) +
      ' ไปหน้านักเรียน</a>' +
      '</div>' +
      '</div>'
    );
  }

  _renderPinnedControlDock(roomState) {
    const isLobby = roomState.status === 'LOBBY';
    const isPlaying = roomState.status === 'PLAYING';
    const isFinished = roomState.status === 'FINISHED';
    const isPaused = Boolean(roomState.game && roomState.game.paused);

    let safeRowHtml = '';
    if (isLobby) {
      safeRowHtml =
        '<div class="pinned-safe-row dual">' +
        '<button type="button" class="primary-btn" data-action="start-game"' +
        (roomState.canStart ? '' : ' disabled') +
        '>' +
        iconSvg('play', 18) +
        ' ' +
        (roomState.canStart ? 'เริ่มเกม (' + roomState.teamCount + ')' : 'รอ ' + roomState.teamCount + '/2 ทีม') +
        '</button>' +
        '<button type="button" class="accent-btn" data-action="pause-game" disabled>' +
        iconSvg('pause', 18) +
        ' พักเกม</button>' +
        '</div>';
    } else if (isPlaying) {
      safeRowHtml =
        '<div class="pinned-safe-row">' +
        (isPaused
          ? '<button type="button" class="primary-btn full" data-action="resume-game">' +
            iconSvg('play', 18) +
            ' เล่นต่อ</button>'
          : '<button type="button" class="accent-btn full" data-action="pause-game">' +
            iconSvg('pause', 18) +
            ' พักเกม</button>') +
        '</div>';
    } else if (isFinished) {
      safeRowHtml =
        '<div class="pinned-safe-row">' +
        '<button type="button" class="ghost-btn full" data-action="pause-game" disabled>' +
        iconSvg('trophy', 18) +
        ' จบการแข่งขันแล้ว (พักเกม)</button>' +
        '</div>';
    }

    // โซนปุ่มอันตรายสีแดงแยกห่างชัดเจน เห็นตลอด และถามยืนยันก่อนทำงานทุกครั้ง
    const dangerRowHtml =
      '<div class="pinned-danger-row">' +
      '<button type="button" class="danger-btn" data-action="end-game"' +
      (isPlaying ? '' : ' disabled') +
      '>' +
      iconSvg('stop', 16) +
      ' จบเกมและประกาศผล</button>' +
      '<button type="button" class="danger-btn" data-action="close-room">' +
      iconSvg('door', 16) +
      ' ปิดห้อง</button>' +
      '</div>';

    return safeRowHtml + dangerRowHtml;
  }

  _renderTeacherSidebar(roomState, lanInfo, errorMessage) {
    const isLobby = roomState.status === 'LOBBY';
    const urlInfo = this._getDisplayStudentUrls(lanInfo);
    const studentUrl = urlInfo.urls[0] || window.location.origin;
    const visiblePlayers = roomState.players.filter((p) => !p.kicked);

    // 1) กล่องรหัสห้อง + ระดับชั้น (เปลี่ยนได้ช่วง Lobby) + ลิงก์นักเรียน
    const gradeControlHtml = isLobby
      ? '<div class="teacher-grade-mini">' +
        '<button type="button" class="mini-grade-btn' +
        (roomState.grade === 'ป.2' ? ' active' : '') +
        '" data-action="set-grade" data-grade="ป.2">ชั้น ป.2</button>' +
        '<button type="button" class="mini-grade-btn' +
        (roomState.grade === 'ป.3' ? ' active' : '') +
        '" data-action="set-grade" data-grade="ป.3">ชั้น ป.3</button>' +
        '</div>'
      : '';

    const roomInfoCard =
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
      gradeControlHtml +
      '<div class="lan-mini-url"><span>ลิงก์นักเรียน: <code>' +
      escapeHtml(studentUrl) +
      '</code></span><button type="button" class="mini-btn" data-action="copy-url" data-url="' +
      escapeHtml(studentUrl) +
      '">' +
      iconSvg('copy', 14) +
      ' คัดลอกลิงก์</button></div>' +
      (errorMessage ? '<div class="alert-box error small">' + escapeHtml(errorMessage) + '</div>' : '') +
      '</section>';

    // 2) ตารางอันดับทีมขนาดใหญ่อ่านชัด (วางเหนือรายการอื่นในช่วงกำลังแข่ง/จบเกมเพื่อให้มือถือเห็นอันดับทันที)
    let rankingHtml = '';
    if (roomState.game && roomState.game.teams && roomState.game.teams.length > 0) {
      let rows = '';
      for (let i = 0; i < roomState.game.teams.length; i += 1) {
        const t = roomState.game.teams[i];
        const progressLabel = t.isFinished
          ? 'ถึงเส้นชัย (รอบ ' + t.finishedRound + ')'
          : 'ช่อง ' + t.distance + '/32';
        rows +=
          '<li class="lb-item teacher-rank-item' +
          (t.rank === 1 ? ' own' : '') +
          '">' +
          '<div class="lb-left">' +
          '<span class="lb-rank">' +
          (t.rank === 1 ? iconSvg('crown', 16) : t.rank) +
          '</span>' +
          '<span class="lb-name">' +
          escapeHtml(t.name) +
          '</span>' +
          '</div>' +
          '<span class="lb-stat">' +
          progressLabel +
          ' • ' +
          t.correctCount +
          ' ถูก</span>' +
          '</li>';
      }
      rankingHtml =
        '<section class="teacher-card teacher-ranking-card">' +
        '<div class="panel-header"><span class="icon-label">' +
        iconSvg('trophy', 18) +
        ' อันดับทีม (' +
        roomState.game.teams.length +
        ' ทีม)</span></div>' +
        '<ul class="leaderboard-list teacher-ranking-list">' +
        rows +
        '</ul>' +
        '</section>';
    }

    // 3) กล่องคำถามรอบปัจจุบัน (ช่วงนักเรียนกำลังตอบ GAME_PHASE.ANSWERING ห้ามแสดงเฉลย!)
    let questionBoxHtml = '';
    if (roomState.game && roomState.game.question && !isLobby) {
      const q = roomState.game.question;
      const isAnsweringPhase = roomState.game.phase === GAME_PHASE.ANSWERING;
      const submittedCount = roomState.game.teams.filter((t) => t.hasSubmitted).length;

      let answerBannerHtml = '';
      if (isAnsweringPhase) {
        answerBannerHtml =
          '<div class="tq-ans hidden-ans" data-role="teacher-answer-hidden">' +
          iconSvg('lock', 15) +
          ' ซ่อนเฉลยระหว่างนักเรียนกำลังตอบ (แสดงเมื่อเข้าช่วงเฉลย)</div>';
      } else {
        const ansIdx =
          typeof roomState.game.teacherAnswerIndex === 'number'
            ? roomState.game.teacherAnswerIndex
            : q.answerIndex;
        const ansText =
          typeof ansIdx === 'number' && q.choices[ansIdx]
            ? CHOICE_LABELS[ansIdx] + '. ' + q.choices[ansIdx]
            : '-';
        answerBannerHtml =
          '<div class="tq-ans revealed-ans" data-role="teacher-answer-revealed">เฉลย: <strong>' +
          escapeHtml(ansText) +
          '</strong></div>';
      }

      questionBoxHtml =
        '<section class="teacher-card teacher-question-card">' +
        '<div class="panel-header"><span class="icon-label">' +
        iconSvg('flag', 16) +
        ' โจทย์รอบที่ ' +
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
        answerBannerHtml +
        '</section>';
    }

    // 4) รายชื่อนักเรียนทั้งหมด + ปุ่มลบชื่อ
    let rosterRows = '';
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
          '">' +
          iconSvg('trash', 13) +
          ' ลบชื่อ</button>' +
          '</li>';
      }
    }

    const rosterCard =
      '<section class="teacher-card teacher-roster-card">' +
      '<div class="panel-header"><span class="icon-label">' +
      iconSvg('users', 17) +
      ' รายชื่อนักเรียน (' +
      visiblePlayers.length +
      ' คน)</span><span class="mini-tag">ลบชื่อไม่เหมาะสมได้</span></div>' +
      '<ul class="roster-list">' +
      rosterRows +
      '</ul>' +
      '</section>';

    return roomInfoCard + rankingHtml + questionBoxHtml + rosterCard;
  }
}
