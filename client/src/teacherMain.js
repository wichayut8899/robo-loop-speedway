// Entry point หน้าครู (/teacher): สร้างห้อง, เลือก ป.2/ป.3, ดูรหัสห้อง+ลิงก์ LAN, ลบชื่อไม่เหมาะสม, เริ่ม/พักเกม, ดูกระดาน 3D และอันดับ

import '@fontsource/kanit/thai-400.css';
import '@fontsource/kanit/thai-600.css';
import '@fontsource/kanit/thai-700.css';
import '@fontsource/kanit/latin-400.css';
import '@fontsource/kanit/latin-600.css';
import '@fontsource/kanit/latin-700.css';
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
  const teacherPanel = new TeacherPanel(setupOverlay, sidebarEl);

  let wsStatus = 'connecting';
  let lanInfo = null;
  let roomState = null;
  let savedTeacher = loadSavedSession(TEACHER_SESSION_KEY);
  let errorMessage = '';
  let noticeMessage = '';
  let showAllTags = true;
  let lastBoardSig = '';
  let autoResumeTried = false;

  // ดึง LAN IP จากเซิร์ฟเวอร์ (ไม่โหลดภายนอก)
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
      if (savedTeacher && savedTeacher.roomCode && savedTeacher.teacherToken) {
        if (roomState || !autoResumeTried) {
          autoResumeTried = true;
          ws.send(MSG.TEACHER_RECONNECT, {
            roomCode: savedTeacher.roomCode,
            teacherToken: savedTeacher.teacherToken,
          });
        }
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
      errorMessage,
      noticeMessage,
    });
  }

  function handleServerMessage(msg) {
    const type = msg.type;
    const p = msg.payload || {};

    if (type === MSG.ROOM_CREATED) {
      errorMessage = '';
      noticeMessage = '';
      savedTeacher = {
        roomCode: p.roomCode,
        teacherToken: p.teacherToken,
        grade: p.grade,
      };
      saveSession(TEACHER_SESSION_KEY, savedTeacher);
      renderPanel();
      return;
    }

    if (type === MSG.ROOM_STATE) {
      errorMessage = '';
      roomState = p;
      syncTeacherView();
      return;
    }

    if (type === MSG.ACTION_ERROR) {
      if (p.code === 'INVALID_TEACHER_SESSION') {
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
      gameScene.syncActors([], true);
      renderPanel();
    }
  }

  function syncTeacherView() {
    renderPanel();
    if (!roomState) return;

    // ซิงก์กระดาน 3D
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
          lane: t ? t.lane : 0,
          distance: 0,
          isDisconnected: !pl.connected,
        });
      }
      const sig = lobbyActors
        .map((a) => a.id + ':' + a.characterId + ':' + a.lane + ':' + (a.isDisconnected ? 1 : 0))
        .join('|');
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
    const boardSig = snap.actors
      .map((a) => a.id + ':' + a.distance + ':' + a.characterId + ':' + (a.isDisconnected ? 1 : 0))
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

    // แถบสถานะบนกระดานครู (แจ้งพักเกม หรือแจ้งผู้ชนะเมื่อจบ 20 รอบ)
    if (snap.paused) {
      boardBannerEl.style.display = 'block';
      boardBannerEl.className = 'teacher-board-banner paused';
      boardBannerEl.textContent = 'พักเกมชั่วคราว — กด "เล่นเกมต่อ" ด้านขวาเพื่อเดินเวลาต่อ';
    } else if (snap.phase === GAME_PHASE.FINISHED) {
      const winnerNames = snap.teams.filter((t) => t.rank === 1).map((t) => t.name);
      boardBannerEl.style.display = 'block';
      boardBannerEl.className = 'teacher-board-banner finished';
      boardBannerEl.textContent =
        (snap.isJointWin ? 'จบเกม! ชนะร่วม: ' : 'จบเกม! ผู้ชนะเลิศ: ') +
        winnerNames.join(', ');
    } else {
      boardBannerEl.style.display = 'none';
    }
  }

  teacherPanel.setHandlers({
    onDraftChanged() {
      renderPanel();
    },
    onCreateRoom(grade) {
      errorMessage = '';
      noticeMessage = '';
      ws.send(MSG.TEACHER_CREATE_ROOM, { grade });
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
    onCloseRoom() {
      ws.send(MSG.TEACHER_CLOSE_ROOM, {});
    },
  });

  gameScene.setPerfCallback((snap) => {
    elPerfFps.textContent = snap.fps + '/' + snap.avgFps;
    elPerfTris.textContent = snap.triangles.toLocaleString('th-TH');
    elPerfCalls.textContent = snap.drawCalls + '/70';
    elPerfGl.textContent = snap.isWebGL1 ? 'WebGL 1' : 'WebGL 2';
  });

  btnTags.addEventListener('click', () => {
    showAllTags = !showAllTags;
    gameScene.setShowAllNameTags(showAllTags);
    btnTags.textContent = showAllTags ? 'ป้ายชื่อ: แสดงทั้งหมด' : 'ป้ายชื่อ: ซ่อนป้ายชื่อ';
  });

  // ระบบสลับแท็บบนมือถือแนวตั้ง (<= 900px): ค่าเริ่มต้นเปิดแผงควบคุมและพัก WebGL เพื่อประหยัดแบต
  const btnMtabCtrl = document.getElementById('btn-mtab-ctrl');
  const btnMtabBoard = document.getElementById('btn-mtab-board');
  let mobileViewMode = 'ctrl'; // 'ctrl' | 'board'

  function applyMobileViewMode() {
    const isMobile = window.innerWidth <= 900;
    if (!isMobile) {
      document.body.classList.remove('mobile-view-board');
      gameScene.setPausedForView(false);
      return;
    }
    const showBoard = mobileViewMode === 'board';
    document.body.classList.toggle('mobile-view-board', showBoard);
    if (btnMtabCtrl) btnMtabCtrl.classList.toggle('active', !showBoard);
    if (btnMtabBoard) btnMtabBoard.classList.toggle('active', showBoard);
    gameScene.setPausedForView(!showBoard);
  }

  if (btnMtabCtrl) {
    btnMtabCtrl.addEventListener('click', () => {
      mobileViewMode = 'ctrl';
      applyMobileViewMode();
    });
  }
  if (btnMtabBoard) {
    btnMtabBoard.addEventListener('click', () => {
      mobileViewMode = 'board';
      applyMobileViewMode();
    });
  }
  window.addEventListener('resize', applyMobileViewMode);

  renderPanel();
  gameScene.start();
  applyMobileViewMode();
  ws.connect();
}

window.addEventListener('DOMContentLoaded', initTeacherApp);
