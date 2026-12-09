// Entry point หน้าครู (/teacher): ตรวจรหัสผ่านที่เซิร์ฟเวอร์, สร้างห้อง, เลือก ป.2/ป.3, ลบชื่อ, คุมเกม, ดูกระดาน 3D (คอมและมือถือแนวตั้ง)

import '@fontsource/mitr/thai-400.css';
import '@fontsource/mitr/thai-500.css';
import '@fontsource/mitr/thai-600.css';
import '@fontsource/mitr/thai-700.css';
import '@fontsource/mitr/latin-400.css';
import '@fontsource/mitr/latin-500.css';
import '@fontsource/mitr/latin-600.css';
import '@fontsource/mitr/latin-700.css';
import './styles/main.css';

import { GAME_PHASE } from '../../shared/rules.js';
import { MSG } from '../../server/protocol.js';
import { GameScene } from './scene/GameScene.js';
import { TeacherPanel } from './ui/teacherPanel.js';
import {
  WsClient,
  loadSavedSession,
  saveSession,
  clearSession,
} from './net/wsClient.js';

const TEACHER_SESSION_KEY = 'robo_loop_teacher_session_v1';
const TEACHER_AUTH_KEY = 'robo_loop_teacher_auth_v1';

function loadSessionAuth() {
  try {
    return window.sessionStorage ? window.sessionStorage.getItem(TEACHER_AUTH_KEY) : null;
  } catch (_err) {
    return null;
  }
}

function saveSessionAuth(token) {
  try {
    if (window.sessionStorage && token) {
      window.sessionStorage.setItem(TEACHER_AUTH_KEY, token);
    }
  } catch (_err) {
    // ละเว้นกรณีถูกปิดใช้งาน
  }
}

function clearSessionAuth() {
  try {
    if (window.sessionStorage) {
      window.sessionStorage.removeItem(TEACHER_AUTH_KEY);
    }
  } catch (_err) {
    // ignore
  }
}

function getPhaseThai(phase) {
  if (phase === GAME_PHASE.ANSWERING) return 'ช่วงตอบคำถาม (45 วิ)';
  if (phase === GAME_PHASE.REVEAL) return 'ช่วงเฉลย (15 วิ)';
  if (phase === GAME_PHASE.ROLL_AND_MOVE) return 'ช่วงทอยและเดิน (10 วิ)';
  if (phase === GAME_PHASE.TRANSITION) return 'ช่วงเปลี่ยนรอบ (5 วิ)';
  if (phase === GAME_PHASE.FINISHED) return 'จบการแข่งขัน';
  return 'ห้องรอ (Lobby)';
}

function initTeacherApp() {
  const webglCanvas = document.getElementById('webgl-canvas');
  const overlayCanvas = document.getElementById('overlay-canvas');
  const setupOverlay = document.getElementById('teacher-setup-overlay');
  const sidebarEl = document.getElementById('teacher-sidebar');
  const controlDockEl = document.getElementById('teacher-control-dock');
  const boardBannerEl = document.getElementById('teacher-board-banner');

  const elGradeSub = document.getElementById('teacher-grade-sub');
  const elRound = document.getElementById('teacher-round');
  const elPhase = document.getElementById('teacher-phase');
  const elTimer = document.getElementById('teacher-timer');
  const elWsStatus = document.getElementById('teacher-ws-status');

  const elPerfFps = document.getElementById('t-perf-fps');
  const elPerfTris = document.getElementById('t-perf-tris');
  const elPerfCalls = document.getElementById('t-perf-calls');
  const elPerfGl = document.getElementById('t-perf-gl');
  const btnTags = document.getElementById('btn-teacher-tags');

  const gameScene = new GameScene(webglCanvas, overlayCanvas);
  const teacherPanel = new TeacherPanel(setupOverlay, sidebarEl, controlDockEl);

  let wsStatus = 'connecting';
  let lanInfo = null;
  let roomState = null;
  let savedTeacher = loadSavedSession(TEACHER_SESSION_KEY);
  let teacherAuthToken = loadSessionAuth();
  let teacherAuthed = false;
  let authPending = false;
  let errorMessage = '';
  let noticeMessage = '';
  let showAllTags = true;
  let lastBoardSig = '';
  let autoResumeTried = false;

  fetch('/api/info')
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data) {
        lanInfo = data;
        renderPanel();
      }
    })
    .catch(() => {});

  const ws = new WsClient({
    onStatusChange(status) {
      wsStatus = status;
      elWsStatus.textContent =
        status === 'connected'
          ? 'เชื่อมต่อเซิร์ฟเวอร์แล้ว'
          : status === 'reconnecting'
          ? 'กำลังต่อใหม่...'
          : 'กำลังเชื่อมต่อ...';
      elWsStatus.className =
        'ws-status-pill' +
        (status === 'connected' ? ' online' : status === 'reconnecting' ? ' warn' : '');
      renderPanel();
    },
    onOpen() {
      // ต้องยืนยัน token/รหัสผ่านกับเซิร์ฟเวอร์ก่อนเสมอ ไม่ต่อห้องเดิมอัตโนมัติก่อนผ่านรหัสผ่าน
      if (teacherAuthToken) {
        authPending = true;
        renderPanel();
        ws.send(MSG.TEACHER_AUTH, { authToken: teacherAuthToken });
      }
    },
    onMessage(msg) {
      handleServerMessage(msg);
    },
  });

  function renderPanel() {
    teacherPanel.render({
      wsStatus,
      lanInfo,
      savedTeacher,
      roomState,
      teacherAuthed,
      authPending,
      errorMessage,
      noticeMessage,
    });
  }

  function handleServerMessage(msg) {
    const type = msg.type;
    const p = msg.payload || {};

    if (type === MSG.TEACHER_AUTH_RESULT) {
      authPending = false;
      if (p.ok) {
        teacherAuthed = true;
        teacherAuthToken = p.authToken;
        saveSessionAuth(p.authToken);
        errorMessage = '';
        if (
          savedTeacher &&
          savedTeacher.roomCode &&
          savedTeacher.teacherToken &&
          !roomState &&
          !autoResumeTried
        ) {
          autoResumeTried = true;
          ws.send(MSG.TEACHER_RECONNECT, {
            roomCode: savedTeacher.roomCode,
            teacherToken: savedTeacher.teacherToken,
          });
        }
        renderPanel();
      } else {
        teacherAuthed = false;
        teacherAuthToken = null;
        clearSessionAuth();
        errorMessage = p.silent ? '' : p.message || 'รหัสผ่านคุณครูไม่ถูกต้อง';
        renderPanel();
      }
      return;
    }

    if (type === MSG.ROOM_CREATED) {
      teacherAuthed = true;
      errorMessage = '';
      noticeMessage = '';
      savedTeacher = {
        roomCode: p.roomCode,
        teacherToken: p.teacherToken,
        grade: p.grade,
      };
      saveSession(TEACHER_SESSION_KEY, savedTeacher);
      renderPanel();
      requestAnimationFrame(() => gameScene.resize());
      return;
    }

    if (type === MSG.ROOM_STATE) {
      errorMessage = '';
      roomState = p;
      syncTeacherView();
      return;
    }

    if (type === MSG.ACTION_ERROR) {
      if (
        p.code === 'TEACHER_AUTH_REQUIRED' ||
        p.code === 'TEACHER_PASSWORD_NOT_CONFIGURED'
      ) {
        teacherAuthed = false;
        teacherAuthToken = null;
        clearSessionAuth();
      } else if (p.code === 'INVALID_TEACHER_SESSION') {
        clearSession(TEACHER_SESSION_KEY);
        savedTeacher = null;
        roomState = null;
      }
      errorMessage = p.message || 'เกิดข้อผิดพลาด';
      renderPanel();
      return;
    }

    if (type === MSG.ROOM_CLOSED) {
      clearSession(TEACHER_SESSION_KEY);
      savedTeacher = null;
      roomState = null;
      lastBoardSig = '';
      errorMessage = '';
      noticeMessage = p.message || 'ปิดห้องและลบข้อมูลในหน่วยความจำเรียบร้อยแล้ว';
      boardBannerEl.style.display = 'none';
      gameScene.setMode('board');
      gameScene.syncActors([], true);
      renderPanel();
      requestAnimationFrame(() => gameScene.resize());
    }
  }

  function syncTeacherView() {
    renderPanel();
    if (!roomState) return;

    if (!roomState.game) {
      const lobbyActors = [];
      const teamByMember = new Map();
      for (let i = 0; i < roomState.lobbyTeams.length; i += 1) {
        const t = roomState.lobbyTeams[i];
        for (let m = 0; m < t.memberIds.length; m += 1) {
          teamByMember.set(t.memberIds[m], t);
        }
      }
      for (let i = 0; i < roomState.players.length; i += 1) {
        const pl = roomState.players[i];
        if (pl.kicked) continue;
        const t = teamByMember.get(pl.id);
        lobbyActors.push({
          id: pl.id,
          name: pl.name,
          characterId: pl.characterId,
          teamId: t ? t.id : 'solo-' + pl.id,
          distance: 0,
          isDisconnected: !pl.connected,
        });
      }
      const sig = lobbyActors
        .map((a) => a.id + ':' + a.characterId + ':' + (a.isDisconnected ? 1 : 0))
        .join('|');
      gameScene.setMode('board');
      if (sig !== lastBoardSig) {
        lastBoardSig = sig;
        gameScene.syncActors(lobbyActors, true);
      }

      elGradeSub.textContent =
        'รหัสห้อง ' + roomState.roomCode + ' • ชั้น ' + roomState.grade + ' • รอนักเรียนเข้าห้อง';
      elRound.textContent = 'รหัสห้อง: ' + roomState.roomCode;
      elPhase.textContent = 'ห้องรอ (' + roomState.playerCount + ' คน / ' + roomState.teamCount + ' ทีม)';
      elTimer.textContent = 'พร้อม';
      elTimer.className = 'rp-timer';
      boardBannerEl.style.display = 'none';
      return;
    }

    const snap = roomState.game;
    if (snap.phase === GAME_PHASE.FINISHED) {
      gameScene.setMode('podium', { teams: snap.teams, actors: snap.actors });
    } else {
      gameScene.setMode('board');
    }
    const boardSig = snap.actors
      .map(
        (a) =>
          a.id +
          ':' +
          a.distance +
          ':' +
          a.characterId +
          ':' +
          (a.isDisconnected ? 1 : 0) +
          ':' +
          (a.isLeader ? 1 : 0) +
          ':' +
          (a.animMood || 'idle')
      )
      .join('|');
    if (boardSig !== lastBoardSig) {
      const first = lastBoardSig === '';
      lastBoardSig = boardSig;
      gameScene.syncActors(snap.actors, first);
    }

    elGradeSub.textContent =
      'รหัสห้อง ' + roomState.roomCode + ' • วิทยาการคำนวณ ' + snap.grade;
    elRound.textContent = 'รอบที่ ' + snap.round + ' / ' + snap.totalRounds;
    elPhase.textContent = snap.paused ? 'พักเกมชั่วคราว' : getPhaseThai(snap.phase);
    elTimer.textContent =
      snap.phase === GAME_PHASE.FINISHED ? 'จบ' : snap.phaseRemainingSec + ' วิ';
    elTimer.className =
      'rp-timer' +
      (snap.phaseRemainingSec <= 10 && snap.phase !== GAME_PHASE.FINISHED ? ' urgent' : '');

    if (snap.paused) {
      boardBannerEl.style.display = 'block';
      boardBannerEl.className = 'teacher-board-banner paused';
      boardBannerEl.textContent = 'พักเกมชั่วคราว — กด "เล่นต่อ" เพื่อเดินเวลาต่อ';
    } else if (snap.phase === GAME_PHASE.FINISHED) {
      const winnerNames = snap.teams.filter((t) => t.rank === 1).map((t) => t.name);
      const shownNames =
        winnerNames.length > 3
          ? winnerNames.slice(0, 3).join(', ') + ' (+อีก ' + (winnerNames.length - 3) + ' ทีม)'
          : winnerNames.join(', ');
      boardBannerEl.style.display = 'block';
      boardBannerEl.className = 'teacher-board-banner finished';
      boardBannerEl.textContent =
        (snap.isJointWin ? 'จบเกม! ชนะร่วม: ' : 'จบเกม! ผู้ชนะเลิศ: ') + shownNames;
    } else {
      boardBannerEl.style.display = 'none';
    }
  }

  teacherPanel.setHandlers({
    onDraftChanged() {
      renderPanel();
    },
    onSubmitPassword(password) {
      authPending = true;
      errorMessage = '';
      noticeMessage = '';
      renderPanel();
      ws.send(MSG.TEACHER_AUTH, { password });
    },
    onLogoutTeacher() {
      clearSessionAuth();
      teacherAuthToken = null;
      teacherAuthed = false;
      errorMessage = '';
      noticeMessage = 'ออกจากโหมดคุณครูแล้ว';
      renderPanel();
    },
    onCreateRoom(grade) {
      errorMessage = '';
      noticeMessage = '';
      ws.send(MSG.TEACHER_CREATE_ROOM, { grade, authToken: teacherAuthToken });
    },
    onResumeRoom() {
      if (savedTeacher) {
        ws.send(MSG.TEACHER_RECONNECT, {
          roomCode: savedTeacher.roomCode,
          teacherToken: savedTeacher.teacherToken,
        });
      }
    },
    onForgetSavedRoom() {
      clearSession(TEACHER_SESSION_KEY);
      savedTeacher = null;
      renderPanel();
    },
    onSetGrade(grade) {
      ws.send(MSG.TEACHER_SET_GRADE, { grade });
    },
    onKickPlayer(playerId) {
      ws.send(MSG.TEACHER_KICK_PLAYER, { playerId });
    },
    onStartGame() {
      ws.send(MSG.TEACHER_START_GAME, {});
    },
    onPauseGame() {
      ws.send(MSG.TEACHER_PAUSE_GAME, {});
    },
    onResumeGame() {
      ws.send(MSG.TEACHER_RESUME_GAME, {});
    },
    onEndGame() {
      ws.send(MSG.TEACHER_END_GAME, {});
    },
    onCloseRoom() {
      ws.send(MSG.TEACHER_CLOSE_ROOM, {});
    },
  });

  gameScene.setPerfCallback((snap) => {
    elPerfFps.textContent = snap.fps + '/' + snap.avgFps;
    elPerfTris.textContent = snap.triangles.toLocaleString('th-TH');
    elPerfCalls.textContent = snap.drawCalls + '/' + snap.maxDrawCalls;
    elPerfGl.textContent = snap.isWebGL1 ? 'WebGL 1' : 'WebGL 2';
  });

  btnTags.addEventListener('click', () => {
    showAllTags = !showAllTags;
    gameScene.setShowAllNameTags(showAllTags);
    btnTags.textContent = showAllTags ? 'ป้ายชื่อ: แสดงทั้งหมด' : 'ป้ายชื่อ: ซ่อนป้ายชื่อ';
  });

  window.addEventListener('resize', () => gameScene.resize());

  renderPanel();
  gameScene.start();
  ws.connect();
}

window.addEventListener('DOMContentLoaded', initTeacherApp);
