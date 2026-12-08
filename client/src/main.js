// Entry point ฝั่งนักเรียน (ออนไลน์ผ่าน WebSocket): เข้าห้อง > เลือกตัวละคร > จับคู่ > รอ > เล่น > ผล
// รองรับการหลุดแล้วกลับเข้าจากเครื่องเดิมอัตโนมัติ (ตำแหน่งคงอยู่)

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
import { QuestionPanel } from './ui/questionPanel.js';
import { StudentScreens } from './ui/studentScreens.js';
import {
  WsClient,
  loadSavedSession,
  saveSession,
  clearSession,
} from './net/wsClient.js';

const STUDENT_SESSION_KEY = 'robo_loop_student_session_v1';

function getPhaseShortThai(phase) {
  if (phase === GAME_PHASE.ANSWERING) return 'ช่วงตอบคำถาม';
  if (phase === GAME_PHASE.REVEAL) return 'ช่วงเฉลย';
  if (phase === GAME_PHASE.ROLL_AND_MOVE) return 'ทอยและเดิน';
  if (phase === GAME_PHASE.TRANSITION) return 'เปลี่ยนรอบ';
  if (phase === GAME_PHASE.FINISHED) return 'จบเกม';
  return 'รอเริ่ม';
}

function initStudentApp() {
  const webglCanvas = document.getElementById('webgl-canvas');
  const overlayCanvas = document.getElementById('overlay-canvas');
  const gameplayOverlay = document.getElementById('gameplay-overlay');
  const lobbyOverlay = document.getElementById('student-lobby-overlay');
  const reconnectBanner = document.getElementById('reconnect-banner');

  const gameScene = new GameScene(webglCanvas, overlayCanvas);
  const questionPanel = new QuestionPanel(gameplayOverlay);
  const studentScreens = new StudentScreens(lobbyOverlay);

  // HUD
  const elGradeSub = document.getElementById('hud-grade-sub');
  const elRound = document.getElementById('hud-round');
  const elPhase = document.getElementById('hud-phase');
  const elTimer = document.getElementById('hud-timer');
  const elTeamName = document.getElementById('hud-team-name');
  const elLap = document.getElementById('hud-lap');
  const elTile = document.getElementById('hud-tile');
  const elRank = document.getElementById('hud-rank');
  const elLbList = document.getElementById('leaderboard-list');
  const elSideDock = document.getElementById('side-dock');
  const elWsStatus = document.getElementById('hud-ws-status');

  const elPerfStatus = document.getElementById('perf-status');
  const elPerfFps = document.getElementById('perf-fps');
  const elPerfMs = document.getElementById('perf-ms');
  const elPerfTris = document.getElementById('perf-tris');
  const elPerfCalls = document.getElementById('perf-calls');
  const elPerfGl = document.getElementById('perf-gl');
  const elPerfActors = document.getElementById('perf-actors');

  const btnToggleTags = document.getElementById('btn-toggle-tags');
  const btnToggleLb = document.getElementById('btn-toggle-lb');
  const btnShowDock = document.getElementById('btn-show-dock');

  let wsStatus = 'connecting';
  let roomState = null;
  let savedSession = loadSavedSession(STUDENT_SESSION_KEY);
  let errorMessage = '';
  let noticeMessage = '';
  let showAllTags = true;
  let lastBoardSig = '';
  let lastLbSig = '';
  let autoReconnectTried = false;

  const ws = new WsClient({
    onStatusChange(status) {
      wsStatus = status;
      updateConnectionUi();
      renderLobby();
    },
    onOpen() {
      // เมื่อต่อสำเร็จหรือหลุดแล้วต่อใหม่จากเครื่องเดิม ให้ลองกู้คืนเซสชันเดิมอัตโนมัติ
      if (savedSession && savedSession.roomCode && savedSession.reconnectToken) {
        if (roomState || !autoReconnectTried) {
          autoReconnectTried = true;
          ws.send(MSG.PLAYER_RECONNECT, {
            roomCode: savedSession.roomCode,
            reconnectToken: savedSession.reconnectToken,
          });
        }
      }
    },
    onMessage(msg) {
      handleServerMessage(msg);
    },
  });

  function updateConnectionUi() {
    if (wsStatus === 'connected') {
      elWsStatus.textContent = 'เชื่อมต่อแล้ว';
      elWsStatus.className = 'ws-status-pill online';
      reconnectBanner.style.display = 'none';
    } else if (wsStatus === 'reconnecting') {
      elWsStatus.textContent = 'กำลังต่อใหม่...';
      elWsStatus.className = 'ws-status-pill warn';
      if (roomState && roomState.status !== 'LOBBY') {
        reconnectBanner.style.display = 'block';
      }
    } else {
      elWsStatus.textContent = 'กำลังเชื่อมต่อ...';
      elWsStatus.className = 'ws-status-pill';
    }
  }

  function renderLobby() {
    studentScreens.render({
      wsStatus,
      roomState,
      savedSession,
      errorMessage,
      noticeMessage,
    });
  }

  function handleServerMessage(msg) {
    const type = msg.type;
    const p = msg.payload || {};

    if (type === MSG.JOIN_SUCCESS) {
      errorMessage = '';
      noticeMessage = p.reconnected
        ? 'กลับเข้าห้องเดิมเรียบร้อยแล้ว ตำแหน่งและทีมของคุณยังคงอยู่'
        : '';
      savedSession = {
        roomCode: p.roomCode,
        playerId: p.playerId,
        nickname: p.nickname,
        reconnectToken: p.reconnectToken,
      };
      saveSession(STUDENT_SESSION_KEY, savedSession);
      renderLobby();
      return;
    }

    if (type === MSG.ROOM_STATE) {
      errorMessage = '';
      roomState = p;
      syncFromRoomState();
      return;
    }

    if (type === MSG.ACTION_ERROR) {
      if (p.code === 'INVALID_SESSION') {
        clearSession(STUDENT_SESSION_KEY);
        savedSession = null;
        roomState = null;
        studentScreens.resetToJoin();
        questionPanel.mountEl.innerHTML = '';
        questionPanel.lastRenderKey = '';
      }
      errorMessage = p.message || 'ไม่สามารถดำเนินการได้';
      renderLobby();
      return;
    }

    if (type === MSG.KICKED) {
      clearSession(STUDENT_SESSION_KEY);
      savedSession = null;
      roomState = null;
      errorMessage = '';
      noticeMessage = p.reason || 'คุณครูนำชื่อของคุณออกจากห้องแล้ว';
      studentScreens.resetToJoin();
      questionPanel.mountEl.innerHTML = '';
      questionPanel.lastRenderKey = '';
      gameScene.syncActors([], true);
      renderLobby();
      return;
    }

    if (type === MSG.ROOM_CLOSED) {
      clearSession(STUDENT_SESSION_KEY);
      savedSession = null;
      roomState = null;
      errorMessage = '';
      noticeMessage = p.message || 'คุณครูได้ปิดห้องเรียนแล้ว';
      studentScreens.resetToJoin();
      questionPanel.mountEl.innerHTML = '';
      questionPanel.lastRenderKey = '';
      gameScene.syncActors([], true);
      renderLobby();
    }
  }

  function syncFromRoomState() {
    renderLobby();
    if (!roomState) return;

    // ระหว่างอยู่ใน Lobby ยังแสดงตัวละครในห้องบนสนามด้านหลังได้ทันที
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
      const myTeam = teamByMember.get(roomState.viewerPlayerId);
      gameScene.setOwnTeamId(myTeam ? myTeam.id : null);
      gameScene.syncActors(lobbyActors, true);
      elGradeSub.textContent =
        'ห้อง ' + roomState.roomCode + ' • ชั้น ' + roomState.grade + ' • รอเริ่มเกม';
      return;
    }

    // ช่วงกำลังเล่นหรือจบเกม
    const snap = roomState.game;
    gameScene.setOwnTeamId(snap.viewerTeamId);

    const boardSig = snap.actors
      .map((a) => a.id + ':' + a.distance + ':' + a.characterId + ':' + (a.isDisconnected ? 1 : 0))
      .join('|');
    if (boardSig !== lastBoardSig) {
      const isFirst = lastBoardSig === '';
      lastBoardSig = boardSig;
      gameScene.syncActors(snap.actors, isFirst);
    }

    elGradeSub.textContent = 'ห้อง ' + roomState.roomCode + ' • วิทยาการคำนวณ ' + snap.grade;
    elRound.textContent = 'รอบที่ ' + snap.round + ' / ' + snap.totalRounds;
    elPhase.textContent = snap.paused ? 'พักเกม' : getPhaseShortThai(snap.phase);
    elTimer.textContent =
      snap.phase === GAME_PHASE.FINISHED ? 'จบ' : snap.phaseRemainingSec + ' วิ';
    elTimer.className =
      'rp-timer' +
      (snap.phaseRemainingSec <= 10 && snap.phase !== GAME_PHASE.FINISHED ? ' urgent' : '');

    let viewerTeam = null;
    for (let i = 0; i < snap.teams.length; i += 1) {
      if (snap.teams[i].id === snap.viewerTeamId) {
        viewerTeam = snap.teams[i];
        break;
      }
    }
    if (viewerTeam) {
      elTeamName.textContent = viewerTeam.name;
      elLap.textContent = 'รอบที่ ' + viewerTeam.lap;
      elTile.textContent =
        viewerTeam.distance === 0
          ? 'จุดเริ่มต้น (ช่อง 12)'
          : 'ช่อง ' + viewerTeam.tileNumber + ' (รวม ' + viewerTeam.distance + ')';
      elRank.textContent = viewerTeam.rank + ' / ' + snap.teams.length;
    }

    const lbSig = snap.teams
      .map((t) => t.id + ':' + t.rank + ':' + t.distance + ':' + t.correctCount)
      .join('|');
    if (lbSig !== lastLbSig) {
      lastLbSig = lbSig;
      elLbList.innerHTML = '';
      for (let i = 0; i < snap.teams.length; i += 1) {
        const t = snap.teams[i];
        const li = document.createElement('li');
        li.className = 'lb-item' + (t.id === snap.viewerTeamId ? ' own' : '');
        li.innerHTML =
          '<div class="lb-left">' +
          '<span class="lb-rank">' +
          t.rank +
          '</span>' +
          '<span class="lb-name">' +
          t.name +
          '</span>' +
          '</div>' +
          '<span class="lb-stat">รอบ ' +
          t.lap +
          ' • ' +
          t.distance +
          ' ช่อง</span>';
        elLbList.appendChild(li);
      }
    }

    questionPanel.render(snap);
  }

  // ผูกคำสั่งจากหน้าจอนักเรียน -> WebSocket
  studentScreens.setHandlers({
    onJoin(roomCode, nickname) {
      errorMessage = '';
      noticeMessage = '';
      ws.send(MSG.PLAYER_JOIN, { roomCode, nickname });
    },
    onSelectCharacter(characterId, confirm) {
      ws.send(MSG.PLAYER_SELECT_CHARACTER, { characterId, confirm });
    },
    onSetSolo() {
      ws.send(MSG.PLAYER_SET_SOLO, {});
    },
    onSendInvite(targetPlayerId) {
      ws.send(MSG.PLAYER_SEND_INVITE, { targetPlayerId });
    },
    onRespondInvite(fromPlayerId, accept) {
      ws.send(MSG.PLAYER_RESPOND_INVITE, { fromPlayerId, accept });
    },
    onCancelInvite() {
      ws.send(MSG.PLAYER_CANCEL_INVITE, {});
    },
    onUnpair() {
      ws.send(MSG.PLAYER_UNPAIR, {});
    },
    onResumeSavedSession() {
      if (savedSession) {
        ws.send(MSG.PLAYER_RECONNECT, {
          roomCode: savedSession.roomCode,
          reconnectToken: savedSession.reconnectToken,
        });
      }
    },
    onForgetSavedSession() {
      clearSession(STUDENT_SESSION_KEY);
      savedSession = null;
      errorMessage = '';
      noticeMessage = '';
      renderLobby();
    },
    onRequestRerender() {
      renderLobby();
    },
  });

  questionPanel.setHandlers({
    onSubmitAnswer(choiceIndex) {
      ws.send(MSG.PLAYER_SUBMIT_ANSWER, { choiceIndex });
    },
    onRollDice() {
      ws.send(MSG.PLAYER_ROLL_DICE, {});
    },
    onRestart() {
      clearSession(STUDENT_SESSION_KEY);
      savedSession = null;
      roomState = null;
      lastBoardSig = '';
      lastLbSig = '';
      studentScreens.resetToJoin();
      questionPanel.mountEl.innerHTML = '';
      questionPanel.lastRenderKey = '';
      gameScene.syncActors([], true);
      renderLobby();
    },
  });

  gameScene.setPerfCallback((snap) => {
    elPerfFps.textContent = snap.fps + ' / ' + snap.avgFps;
    elPerfMs.textContent = snap.frameMs + ' ms';
    elPerfTris.textContent = snap.triangles.toLocaleString('th-TH') + ' / 60,000';
    elPerfTris.className = snap.trisPass ? 'ok' : 'warn';
    elPerfCalls.textContent = snap.drawCalls + ' / 70';
    elPerfCalls.className = snap.callsPass ? 'ok' : 'warn';
    elPerfGl.textContent = snap.isWebGL1 ? 'WebGL 1 (ผ่าน)' : 'WebGL 2';
    elPerfGl.className = snap.isWebGL1 ? 'ok' : 'warn';
    elPerfActors.textContent = snap.actorCount + ' ตัว';

    if (snap.allBudgetPass) {
      elPerfStatus.textContent = 'ผ่านเกณฑ์';
      elPerfStatus.className = 'badge-pill pass';
    } else {
      elPerfStatus.textContent = 'เกินเกณฑ์';
      elPerfStatus.className = 'badge-pill fail';
    }
  });

  btnToggleTags.addEventListener('click', () => {
    showAllTags = !showAllTags;
    gameScene.setShowAllNameTags(showAllTags);
    btnToggleTags.textContent = showAllTags ? 'ป้ายชื่อ: ทั้งหมด' : 'ป้ายชื่อ: เฉพาะทีมเรา';
  });

  btnToggleLb.addEventListener('click', () => {
    elSideDock.classList.add('hidden');
    btnShowDock.style.display = 'inline-block';
    gameScene.resize();
  });

  btnShowDock.addEventListener('click', () => {
    elSideDock.classList.remove('hidden');
    btnShowDock.style.display = 'none';
    gameScene.resize();
  });

  renderLobby();
  gameScene.start();
  ws.connect();
}

window.addEventListener('DOMContentLoaded', initStudentApp);
