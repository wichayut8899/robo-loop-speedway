// จัดการห้องเรียนทั้งหมดในหน่วยความจำ (RAM เท่านั้น — ไม่มีฐานข้อมูล ปิดห้องแล้วลบทันที)
// รองรับ Node 18+, ผู้เล่น 2–30 คน, ชื่อห้ามซ้ำ, เลือกตัวละคร, จับคู่เชิญ-ตอบรับ/เดี่ยว, ลบชื่อ, พักเกม, หลุดต่อใหม่

import crypto from 'node:crypto';
import { GAME_CONFIG } from '../shared/constants.js';
import { ROBOT_CHARACTERS } from '../shared/characters.js';
import { GAME_PHASE } from '../shared/rules.js';
import { GameEngine } from '../shared/gameEngine.js';
import { loadQuestionBank } from './questionLoader.js';
import { MSG, sendWs } from './protocol.js';

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const VALID_CHARACTER_IDS = new Set(ROBOT_CHARACTERS.map((c) => c.id));
const NICKNAME_MAX_LEN = 16;

function normalizeNicknameKey(name) {
  return String(name || '').trim().toLowerCase();
}

function randomToken(bytes) {
  return crypto.randomBytes(bytes || 16).toString('hex');
}

function verifySecret(input, expected) {
  const a = crypto.createHash('sha256').update(String(input || ''), 'utf8').digest();
  const b = crypto.createHash('sha256').update(String(expected || ''), 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

export class RoomManager {
  constructor(opts) {
    this.rooms = new Map(); // roomCode -> room
    this.socketBindings = new Map(); // ws -> { roomCode, role: 'teacher'|'player', playerId? }
    this.tickIntervalMs = (opts && opts.tickIntervalMs) || 250;
    this.questionLoader = (opts && opts.questionLoader) || loadQuestionBank;
    this.rngFactory = (opts && opts.rngFactory) || null;
    this.shuffleRngFactory = (opts && opts.shuffleRngFactory) || null;

    const rawPass =
      opts && opts.teacherPassword !== undefined
        ? opts.teacherPassword
        : process.env.TEACHER_PASSWORD;
    this.teacherPasswordConfigured =
      typeof rawPass === 'string' && rawPass.trim().length > 0;
    this.teacherPassword = this.teacherPasswordConfigured ? rawPass.trim() : null;
    this.authorizedTeacherSockets = new Set();
    this.teacherAuthTokens = new Set();
  }

  _generateRoomCode() {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      let code = '';
      for (let i = 0; i < 4; i += 1) {
        const idx = crypto.randomInt(0, ROOM_CODE_CHARS.length);
        code += ROOM_CODE_CHARS[idx];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('ไม่สามารถสร้างรหัสห้องที่ไม่ซ้ำได้');
  }

  getRoomCount() {
    return this.rooms.size;
  }

  getRoom(roomCode) {
    return this.rooms.get(String(roomCode || '').trim().toUpperCase()) || null;
  }

  // ==================== จัดการคำสั่งจาก WebSocket ====================

  handleMessage(ws, msg) {
    if (!msg || typeof msg.type !== 'string') return;
    const p = msg.payload || {};

    switch (msg.type) {
      case MSG.PING:
        sendWs(ws, MSG.PONG, { ts: Date.now() });
        return;

      // --- ฝั่งครู ---
      case MSG.TEACHER_AUTH:
        this._onTeacherAuth(ws, p);
        return;
      case MSG.TEACHER_CREATE_ROOM:
        this._onTeacherCreateRoom(ws, p);
        return;
      case MSG.TEACHER_RECONNECT:
        this._onTeacherReconnect(ws, p);
        return;
      case MSG.TEACHER_SET_GRADE:
        this._onTeacherSetGrade(ws, p);
        return;
      case MSG.TEACHER_KICK_PLAYER:
        this._onTeacherKickPlayer(ws, p);
        return;
      case MSG.TEACHER_START_GAME:
        this._onTeacherStartGame(ws);
        return;
      case MSG.TEACHER_PAUSE_GAME:
        this._onTeacherPauseGame(ws, true);
        return;
      case MSG.TEACHER_RESUME_GAME:
        this._onTeacherPauseGame(ws, false);
        return;
      case MSG.TEACHER_END_GAME:
        this._onTeacherEndGame(ws);
        return;
      case MSG.TEACHER_CLOSE_ROOM:
        this._onTeacherCloseRoom(ws);
        return;

      // --- ฝั่งนักเรียน ---
      case MSG.PLAYER_JOIN:
        this._onPlayerJoin(ws, p);
        return;
      case MSG.PLAYER_RECONNECT:
        this._onPlayerReconnect(ws, p);
        return;
      case MSG.PLAYER_SELECT_CHARACTER:
        this._onPlayerSelectCharacter(ws, p);
        return;
      case MSG.PLAYER_SET_SOLO:
        this._onPlayerSetSolo(ws);
        return;
      case MSG.PLAYER_SEND_INVITE:
        this._onPlayerSendInvite(ws, p);
        return;
      case MSG.PLAYER_RESPOND_INVITE:
        this._onPlayerRespondInvite(ws, p);
        return;
      case MSG.PLAYER_CANCEL_INVITE:
        this._onPlayerCancelInvite(ws);
        return;
      case MSG.PLAYER_UNPAIR:
        this._onPlayerUnpair(ws);
        return;
      case MSG.PLAYER_SUBMIT_ANSWER:
        this._onPlayerSubmitAnswer(ws, p);
        return;
      case MSG.PLAYER_ROLL_DICE:
        this._onPlayerRollDice(ws);
        return;

      default:
        sendWs(ws, MSG.ACTION_ERROR, { message: 'ไม่รู้จักคำสั่ง: ' + msg.type });
    }
  }

  handleDisconnect(ws) {
    this.authorizedTeacherSockets.delete(ws);
    const binding = this.socketBindings.get(ws);
    if (!binding) return;
    this.socketBindings.delete(ws);

    const room = this.rooms.get(binding.roomCode);
    if (!room) return;

    if (binding.role === 'teacher') {
      if (room.teacherWs === ws) {
        room.teacherWs = null;
      }
      return;
    }

    if (binding.role === 'player' && binding.playerId) {
      const player = room.players.get(binding.playerId);
      if (player && player.ws === ws) {
        player.ws = null;
        player.connected = false;
        if (room.engine) {
          room.engine.setPlayerConnected(player.id, false);
        }
        this._broadcastRoomState(room);
      }
    }
  }

  // ==================== คำสั่งฝั่งครู ====================

  _isSocketOrPayloadAuthorized(ws, payload) {
    if (!this.teacherPasswordConfigured || !this.teacherPassword) return false;
    if (this.authorizedTeacherSockets.has(ws)) return true;
    const p = payload || {};
    if (typeof p.authToken === 'string' && this.teacherAuthTokens.has(p.authToken)) {
      this.authorizedTeacherSockets.add(ws);
      return true;
    }
    if (typeof p.password === 'string' && verifySecret(p.password.trim(), this.teacherPassword)) {
      this.authorizedTeacherSockets.add(ws);
      return true;
    }
    return false;
  }

  _onTeacherAuth(ws, payload) {
    if (!this.teacherPasswordConfigured || !this.teacherPassword) {
      sendWs(ws, MSG.TEACHER_AUTH_RESULT, {
        ok: false,
        code: 'TEACHER_PASSWORD_NOT_CONFIGURED',
        message:
          'ปิดการเข้าถึงโหมดคุณครูชั่วคราว: ยังไม่ได้ตั้งค่า Environment Variable TEACHER_PASSWORD บนเซิร์ฟเวอร์',
      });
      return;
    }

    const p = payload || {};
    if (typeof p.authToken === 'string' && p.authToken.length > 0 && !p.password) {
      if (this.teacherAuthTokens.has(p.authToken)) {
        this.authorizedTeacherSockets.add(ws);
        sendWs(ws, MSG.TEACHER_AUTH_RESULT, {
          ok: true,
          authToken: p.authToken,
          restored: true,
        });
      } else {
        sendWs(ws, MSG.TEACHER_AUTH_RESULT, {
          ok: false,
          code: 'AUTH_TOKEN_EXPIRED',
          silent: true,
          message: 'เซสชันครูหมดอายุ กรุณาใส่รหัสผ่านอีกครั้ง',
        });
      }
      return;
    }

    const inputPassword = String(p.password || '').trim();
    if (!inputPassword || !verifySecret(inputPassword, this.teacherPassword)) {
      sendWs(ws, MSG.TEACHER_AUTH_RESULT, {
        ok: false,
        code: 'INVALID_TEACHER_PASSWORD',
        message: 'รหัสผ่านคุณครูไม่ถูกต้อง กรุณาลองใหม่',
      });
      return;
    }

    const authToken = randomToken(16);
    this.teacherAuthTokens.add(authToken);
    this.authorizedTeacherSockets.add(ws);
    sendWs(ws, MSG.TEACHER_AUTH_RESULT, {
      ok: true,
      authToken,
      restored: false,
    });
  }

  _onTeacherCreateRoom(ws, payload) {
    if (!this.teacherPasswordConfigured || !this.teacherPassword) {
      sendWs(ws, MSG.ACTION_ERROR, {
        code: 'TEACHER_PASSWORD_NOT_CONFIGURED',
        message:
          'ปิดการเข้าถึงโหมดคุณครูชั่วคราว: ยังไม่ได้ตั้งค่า Environment Variable TEACHER_PASSWORD บนเซิร์ฟเวอร์',
      });
      return;
    }

    if (!this._isSocketOrPayloadAuthorized(ws, payload)) {
      sendWs(ws, MSG.ACTION_ERROR, {
        code: 'TEACHER_AUTH_REQUIRED',
        message: 'กรุณาใส่รหัสผ่านคุณครูก่อนสร้างห้องเรียน',
      });
      return;
    }

    const grade = payload.grade === 'ป.3' ? 'ป.3' : 'ป.2';
    // ตรวจสอบคลังคำถามก่อนสร้างห้อง
    try {
      this.questionLoader(grade);
    } catch (err) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'โหลดคลังคำถามไม่สำเร็จ: ' + err.message });
      return;
    }

    // ถ้า socket นี้เคยผูกห้องอื่น ให้ยกเลิกผูกเดิมก่อน
    this._unbindSocketOnly(ws);

    const code = this._generateRoomCode();
    const teacherToken = randomToken(16);

    const room = {
      code,
      grade,
      teacherToken,
      teacherWs: ws,
      status: 'LOBBY', // 'LOBBY' | 'PLAYING' | 'FINISHED'
      teamsLocked: false,
      createdAt: Date.now(),
      playerSeq: 0,
      players: new Map(), // playerId -> playerRecord
      invites: new Map(), // fromPlayerId -> { fromPlayerId, toPlayerId, createdAt }
      engine: null,
      tickTimer: null,
      lastTickAt: 0,
    };

    this.rooms.set(code, room);
    this.socketBindings.set(ws, { roomCode: code, role: 'teacher' });

    sendWs(ws, MSG.ROOM_CREATED, {
      roomCode: code,
      teacherToken,
      grade,
    });
    this._broadcastRoomState(room);
  }

  _onTeacherReconnect(ws, payload) {
    if (!this.teacherPasswordConfigured || !this.teacherPassword) {
      sendWs(ws, MSG.ACTION_ERROR, {
        code: 'TEACHER_PASSWORD_NOT_CONFIGURED',
        message:
          'ปิดการเข้าถึงโหมดคุณครูชั่วคราว: ยังไม่ได้ตั้งค่า Environment Variable TEACHER_PASSWORD บนเซิร์ฟเวอร์',
      });
      return;
    }

    const room = this.getRoom(payload.roomCode);
    if (!room || room.teacherToken !== payload.teacherToken) {
      sendWs(ws, MSG.ACTION_ERROR, {
        code: 'INVALID_TEACHER_SESSION',
        message: 'ไม่พบห้องเดิมหรือห้องถูกปิดไปแล้ว',
      });
      return;
    }

    this.authorizedTeacherSockets.add(ws);
    this._unbindSocketOnly(ws);
    if (room.teacherWs && room.teacherWs !== ws) {
      this.socketBindings.delete(room.teacherWs);
    }
    room.teacherWs = ws;
    this.socketBindings.set(ws, { roomCode: room.code, role: 'teacher' });

    sendWs(ws, MSG.ROOM_CREATED, {
      roomCode: room.code,
      teacherToken: room.teacherToken,
      grade: room.grade,
    });
    this._broadcastRoomState(room);
  }

  _requireTeacherRoom(ws) {
    const binding = this.socketBindings.get(ws);
    if (!binding || binding.role !== 'teacher') {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'เฉพาะคุณครูผู้คุมห้องเท่านั้นที่สั่งงานนี้ได้' });
      return null;
    }
    const room = this.rooms.get(binding.roomCode);
    if (!room) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'ไม่พบห้องนี้แล้ว' });
      return null;
    }
    return room;
  }

  _onTeacherSetGrade(ws, payload) {
    const room = this._requireTeacherRoom(ws);
    if (!room) return;
    if (room.status !== 'LOBBY') {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'ไม่สามารถเปลี่ยนระดับชั้นหลังเริ่มเกมแล้ว' });
      return;
    }
    const grade = payload.grade === 'ป.3' ? 'ป.3' : 'ป.2';
    room.grade = grade;
    this._broadcastRoomState(room);
  }

  _onTeacherKickPlayer(ws, payload) {
    const room = this._requireTeacherRoom(ws);
    if (!room) return;

    const targetId = payload.playerId;
    const target = room.players.get(targetId);
    if (!target) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'ไม่พบนักเรียนที่ต้องการลบ' });
      return;
    }

    const kickedWs = target.ws;
    if (kickedWs) {
      this.socketBindings.delete(kickedWs);
      sendWs(kickedWs, MSG.KICKED, {
        reason: 'คุณครูนำชื่อเล่นนี้ออกจากห้องแล้ว กรุณาเข้าห้องใหม่ด้วยชื่อที่เหมาะสม',
      });
    }

    if (room.status === 'LOBBY') {
      // ลบออกจากห้องใน Lobby + ล้างคำเชิญ + คืนคู่หูเป็นสถานะว่าง
      this._clearInvitesForPlayer(room, targetId);
      if (target.partnerId) {
        const partner = room.players.get(target.partnerId);
        if (partner) {
          partner.partnerId = null;
          partner.mode = 'unassigned';
        }
      }
      room.players.delete(targetId);
    } else {
      // ระหว่างแข่ง: ล็อกไม่ให้ต่อใหม่และตั้งสถานะหลุด (กติกาหลุดทำงานต่อได้โดยห้องไม่ล่ม)
      target.ws = null;
      target.connected = false;
      target.kicked = true;
      target.reconnectToken = null;
      if (room.engine) {
        room.engine.setPlayerConnected(targetId, false);
      }
    }

    this._broadcastRoomState(room);
  }

  _onTeacherStartGame(ws) {
    const room = this._requireTeacherRoom(ws);
    if (!room) return;
    if (room.status !== 'LOBBY') {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'เกมได้เริ่มไปแล้ว' });
      return;
    }

    const teamBuild = this._buildLobbyTeams(room);
    if (teamBuild.teams.length < GAME_CONFIG.MIN_TEAMS) {
      sendWs(ws, MSG.ACTION_ERROR, {
        message: 'ต้องมีอย่างน้อย 2 ทีมจึงจะเริ่มเกมได้ (ตอนนี้มี ' + teamBuild.teams.length + ' ทีม)',
      });
      return;
    }
    if (teamBuild.players.length < GAME_CONFIG.MIN_PLAYERS) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'ต้องมีผู้เล่นอย่างน้อย 2 คนจึงจะเริ่มเกมได้' });
      return;
    }

    let bank;
    try {
      bank = this.questionLoader(room.grade);
    } catch (err) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'ไม่สามารถโหลดไฟล์คำถามได้: ' + err.message });
      return;
    }

    // ล้างคำเชิญค้างทั้งหมด และล็อกทีมทันที
    room.invites.clear();
    room.teamsLocked = true;
    room.status = 'PLAYING';

    const rng = this.rngFactory ? this.rngFactory(room.code) : Math.random;
    const shuffleRng = this.shuffleRngFactory
      ? this.shuffleRngFactory(room.code)
      : () => crypto.randomInt(0, 0x100000000) / 0x100000000;
    room.engine = new GameEngine({
      grade: room.grade,
      questions: bank.questions,
      players: teamBuild.players,
      teams: teamBuild.teams,
      rng,
      shuffleRng,
      onEvent: (evt) => {
        if (evt.type === 'GAME_FINISHED') {
          room.status = 'FINISHED';
          this._stopRoomTimer(room);
        }
      },
    });

    const startRes = room.engine.startGame();
    if (!startRes.ok) {
      room.teamsLocked = false;
      room.status = 'LOBBY';
      room.engine = null;
      sendWs(ws, MSG.ACTION_ERROR, { message: startRes.error });
      return;
    }

    this._startRoomTimer(room);
    this._broadcastRoomState(room);
  }

  _onTeacherPauseGame(ws, shouldPause) {
    const room = this._requireTeacherRoom(ws);
    if (!room || !room.engine) {
      if (room) sendWs(ws, MSG.ACTION_ERROR, { message: 'เกมยังไม่เริ่ม' });
      return;
    }
    const res = shouldPause ? room.engine.pause() : room.engine.resume();
    if (!res.ok) {
      sendWs(ws, MSG.ACTION_ERROR, { message: res.error });
      return;
    }
    room.lastTickAt = Date.now();
    this._broadcastRoomState(room);
  }

  _onTeacherEndGame(ws) {
    const room = this._requireTeacherRoom(ws);
    if (!room || !room.engine) {
      if (room) sendWs(ws, MSG.ACTION_ERROR, { message: 'เกมยังไม่เริ่ม' });
      return;
    }
    const res = room.engine.endGameNow('teacher_ended');
    if (!res.ok) {
      sendWs(ws, MSG.ACTION_ERROR, { message: res.error });
      return;
    }
    room.status = 'FINISHED';
    this._stopRoomTimer(room);
    this._broadcastRoomState(room);
  }

  _onTeacherCloseRoom(ws) {
    const room = this._requireTeacherRoom(ws);
    if (!room) return;
    this.closeRoom(room.code);
  }

  /**
   * ปิดห้องและลบข้อมูลทั้งหมดออกจากหน่วยความจำทันที (ตามข้อกำหนด: ไม่มีฐานข้อมูล ปิดห้องแล้วลบ)
   */
  closeRoom(roomCode) {
    const room = this.getRoom(roomCode);
    if (!room) return false;

    this._stopRoomTimer(room);

    if (room.teacherWs) {
      sendWs(room.teacherWs, MSG.ROOM_CLOSED, {
        roomCode: room.code,
        message: 'ปิดห้องเรียบร้อยแล้ว ข้อมูลทั้งหมดถูกลบออกจากหน่วยความจำ',
      });
      this.socketBindings.delete(room.teacherWs);
      room.teacherWs = null;
    }

    room.players.forEach((player) => {
      if (player.ws) {
        sendWs(player.ws, MSG.ROOM_CLOSED, {
          roomCode: room.code,
          message: 'คุณครูได้ปิดห้องเรียนแล้ว',
        });
        this.socketBindings.delete(player.ws);
        player.ws = null;
      }
    });

    room.players.clear();
    room.invites.clear();
    room.engine = null;
    this.rooms.delete(room.code);
    return true;
  }

  closeAllRooms() {
    const codes = Array.from(this.rooms.keys());
    for (let i = 0; i < codes.length; i += 1) {
      this.closeRoom(codes[i]);
    }
  }

  // ==================== คำสั่งฝั่งนักเรียน ====================

  _onPlayerJoin(ws, payload) {
    const room = this.getRoom(payload.roomCode);
    if (!room) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'ไม่พบรหัสห้องนี้ กรุณาตรวจสอบกับคุณครู' });
      return;
    }
    if (room.status !== 'LOBBY' || room.teamsLocked) {
      sendWs(ws, MSG.ACTION_ERROR, {
        message: 'ห้องนี้เริ่มเกมและล็อกทีมแล้ว (หากหลุดให้เข้าจากเครื่องเดิมเพื่อต่ออัตโนมัติ)',
      });
      return;
    }
    if (room.players.size >= GAME_CONFIG.MAX_PLAYERS) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'ห้องเต็มแล้ว (รองรับสูงสุด 30 คน)' });
      return;
    }

    const rawName = String(payload.nickname || '').trim().replace(/\s+/g, ' ');
    if (!rawName) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'กรุณาพิมพ์ชื่อเล่นก่อนเข้าห้อง' });
      return;
    }
    if (rawName.length > NICKNAME_MAX_LEN) {
      sendWs(ws, MSG.ACTION_ERROR, {
        message: 'ชื่อเล่นยาวเกินไป (ไม่เกิน ' + NICKNAME_MAX_LEN + ' ตัวอักษร)',
      });
      return;
    }

    const nameKey = normalizeNicknameKey(rawName);
    let duplicate = false;
    room.players.forEach((p) => {
      if (normalizeNicknameKey(p.name) === nameKey) {
        duplicate = true;
      }
    });
    if (duplicate) {
      sendWs(ws, MSG.ACTION_ERROR, {
        message: 'ชื่อเล่น "' + rawName + '" มีเพื่อนใช้แล้ว กรุณาตั้งชื่ออื่นที่ไม่ซ้ำ',
      });
      return;
    }

    this._unbindSocketOnly(ws);

    room.playerSeq += 1;
    const playerId = 'p-' + room.playerSeq;
    const reconnectToken = randomToken(16);
    const defaultChar = ROBOT_CHARACTERS[(room.playerSeq - 1) % ROBOT_CHARACTERS.length].id;

    const playerRecord = {
      id: playerId,
      name: rawName,
      characterId: defaultChar,
      characterConfirmed: false,
      mode: 'unassigned', // 'unassigned' | 'solo' | 'pair'
      partnerId: null,
      reconnectToken,
      connected: true,
      kicked: false,
      ws,
    };

    room.players.set(playerId, playerRecord);
    this.socketBindings.set(ws, { roomCode: room.code, role: 'player', playerId });

    sendWs(ws, MSG.JOIN_SUCCESS, {
      roomCode: room.code,
      playerId,
      nickname: rawName,
      reconnectToken,
      grade: room.grade,
      reconnected: false,
    });
    this._broadcastRoomState(room);
  }

  _onPlayerReconnect(ws, payload) {
    const room = this.getRoom(payload.roomCode);
    if (!room) {
      sendWs(ws, MSG.ACTION_ERROR, {
        code: 'INVALID_SESSION',
        message: 'ไม่พบห้องเดิมหรือห้องถูกปิดไปแล้ว',
      });
      return;
    }

    const token = String(payload.reconnectToken || '');
    let found = null;
    room.players.forEach((p) => {
      if (token && p.reconnectToken === token && !p.kicked) {
        found = p;
      }
    });

    if (!found) {
      sendWs(ws, MSG.ACTION_ERROR, {
        code: 'INVALID_SESSION',
        message: 'ไม่สามารถกู้คืนสิทธิ์จากเครื่องเดิมได้ (อาจถูกลบชื่อหรือห้องรีเซ็ต)',
      });
      return;
    }

    this._unbindSocketOnly(ws);
    if (found.ws && found.ws !== ws) {
      this.socketBindings.delete(found.ws);
      try {
        found.ws.close(4000, 'Reconnected from same session');
      } catch (_err) {
        // ignore
      }
    }

    found.ws = ws;
    found.connected = true;
    this.socketBindings.set(ws, { roomCode: room.code, role: 'player', playerId: found.id });

    if (room.engine) {
      room.engine.setPlayerConnected(found.id, true);
    }

    sendWs(ws, MSG.JOIN_SUCCESS, {
      roomCode: room.code,
      playerId: found.id,
      nickname: found.name,
      reconnectToken: found.reconnectToken,
      grade: room.grade,
      reconnected: true,
    });
    this._broadcastRoomState(room);
  }

  _requirePlayerContext(ws) {
    const binding = this.socketBindings.get(ws);
    if (!binding || binding.role !== 'player') {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'กรุณาเข้าห้องเรียนก่อน' });
      return null;
    }
    const room = this.rooms.get(binding.roomCode);
    if (!room) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'ไม่พบห้องนี้แล้ว' });
      return null;
    }
    const player = room.players.get(binding.playerId);
    if (!player || player.kicked) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'ไม่พบข้อมูลผู้เล่นในห้องนี้' });
      return null;
    }
    return { room, player };
  }

  _onPlayerSelectCharacter(ws, payload) {
    const ctx = this._requirePlayerContext(ws);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.status !== 'LOBBY' || room.teamsLocked) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'เกมเริ่มแล้ว ไม่สามารถเปลี่ยนตัวละครได้' });
      return;
    }
    const charId = String(payload.characterId || '');
    if (!VALID_CHARACTER_IDS.has(charId)) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'ไม่พบตัวละครที่เลือก' });
      return;
    }
    player.characterId = charId;
    if (payload.confirm) {
      player.characterConfirmed = true;
    }
    this._broadcastRoomState(room);
  }

  _onPlayerSetSolo(ws) {
    const ctx = this._requirePlayerContext(ws);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.status !== 'LOBBY' || room.teamsLocked) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'เกมเริ่มและล็อกทีมแล้ว' });
      return;
    }
    if (player.partnerId) {
      const partner = room.players.get(player.partnerId);
      if (partner) {
        partner.partnerId = null;
        partner.mode = 'unassigned';
      }
      player.partnerId = null;
    }
    this._clearInvitesForPlayer(room, player.id);
    player.characterConfirmed = true;
    player.mode = 'solo';
    this._broadcastRoomState(room);
  }

  _onPlayerSendInvite(ws, payload) {
    const ctx = this._requirePlayerContext(ws);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.status !== 'LOBBY' || room.teamsLocked) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'เกมเริ่มและล็อกทีมแล้ว ไม่สามารถจับคู่ได้' });
      return;
    }
    const targetId = String(payload.targetPlayerId || '');
    if (targetId === player.id) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'ไม่สามารถชวนตัวเองจับคู่ได้' });
      return;
    }
    const target = room.players.get(targetId);
    if (!target || !target.connected) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'ไม่พบเพื่อนคนนี้หรือเพื่อนหลุดการเชื่อมต่ออยู่' });
      return;
    }
    if (player.partnerId) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'คุณมีคู่หูอยู่แล้ว กรุณายกเลิกคู่เดิมก่อน' });
      return;
    }
    if (target.partnerId) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'เพื่อนคนนี้จับคู่กับคนอื่นไปแล้ว' });
      return;
    }

    // ถ้าเพื่อนเคยส่งคำเชิญมาหาเราอยู่แล้ว การชวนกลับให้จับคู่สำเร็จทันที!
    const reverseInvite = room.invites.get(target.id);
    if (reverseInvite && reverseInvite.toPlayerId === player.id) {
      this._formPair(room, target, player);
      this._broadcastRoomState(room);
      return;
    }

    player.characterConfirmed = true;
    player.mode = 'unassigned';
    room.invites.set(player.id, {
      fromPlayerId: player.id,
      toPlayerId: target.id,
      createdAt: Date.now(),
    });
    this._broadcastRoomState(room);
  }

  _onPlayerRespondInvite(ws, payload) {
    const ctx = this._requirePlayerContext(ws);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.status !== 'LOBBY' || room.teamsLocked) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'เกมเริ่มและล็อกทีมแล้ว' });
      return;
    }
    const fromId = String(payload.fromPlayerId || '');
    const accept = Boolean(payload.accept);
    const invite = room.invites.get(fromId);
    if (!invite || invite.toPlayerId !== player.id) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'ไม่พบคำเชิญนี้หรือถูกยกเลิกไปแล้ว' });
      return;
    }

    room.invites.delete(fromId);
    if (!accept) {
      this._broadcastRoomState(room);
      return;
    }

    const fromPlayer = room.players.get(fromId);
    if (!fromPlayer || fromPlayer.partnerId || player.partnerId) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'ไม่สามารถจับคู่ได้เนื่องจากสถานะเปลี่ยนไปแล้ว' });
      this._broadcastRoomState(room);
      return;
    }

    this._formPair(room, fromPlayer, player);
    this._broadcastRoomState(room);
  }

  _onPlayerCancelInvite(ws) {
    const ctx = this._requirePlayerContext(ws);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.status !== 'LOBBY') return;
    room.invites.delete(player.id);
    this._broadcastRoomState(room);
  }

  _onPlayerUnpair(ws) {
    const ctx = this._requirePlayerContext(ws);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.status !== 'LOBBY' || room.teamsLocked) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'เกมเริ่มและล็อกทีมแล้ว ไม่สามารถยกเลิกจับคู่ได้' });
      return;
    }
    if (player.partnerId) {
      const partner = room.players.get(player.partnerId);
      if (partner) {
        partner.partnerId = null;
        partner.mode = 'unassigned';
      }
      player.partnerId = null;
    }
    player.mode = 'unassigned';
    this._broadcastRoomState(room);
  }

  _onPlayerSubmitAnswer(ws, payload) {
    const ctx = this._requirePlayerContext(ws);
    if (!ctx) return;
    const { room, player } = ctx;
    if (!room.engine) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'เกมยังไม่เริ่ม' });
      return;
    }
    const res = room.engine.submitAnswer(player.id, Number(payload.choiceIndex));
    if (!res.ok) {
      sendWs(ws, MSG.ACTION_ERROR, { message: res.error });
      return;
    }
    this._broadcastRoomState(room);
  }

  _onPlayerRollDice(ws) {
    const ctx = this._requirePlayerContext(ws);
    if (!ctx) return;
    const { room, player } = ctx;
    if (!room.engine) {
      sendWs(ws, MSG.ACTION_ERROR, { message: 'เกมยังไม่เริ่ม' });
      return;
    }
    const res = room.engine.rollDice(player.id);
    if (!res.ok) {
      sendWs(ws, MSG.ACTION_ERROR, { message: res.error });
      return;
    }
    this._broadcastRoomState(room);
  }

  // ==================== ฟังก์ชันช่วยภายใน ====================

  _unbindSocketOnly(ws) {
    const prev = this.socketBindings.get(ws);
    if (!prev) return;
    this.handleDisconnect(ws);
  }

  _clearInvitesForPlayer(room, playerId) {
    room.invites.delete(playerId);
    const toDelete = [];
    room.invites.forEach((inv, key) => {
      if (inv.toPlayerId === playerId || inv.fromPlayerId === playerId) {
        toDelete.push(key);
      }
    });
    for (let i = 0; i < toDelete.length; i += 1) {
      room.invites.delete(toDelete[i]);
    }
  }

  _formPair(room, p1, p2) {
    this._clearInvitesForPlayer(room, p1.id);
    this._clearInvitesForPlayer(room, p2.id);
    p1.partnerId = p2.id;
    p2.partnerId = p1.id;
    p1.mode = 'pair';
    p2.mode = 'pair';
    p1.characterConfirmed = true;
    p2.characterConfirmed = true;
  }

  /**
   * รวมรายชื่อทีมจากสถานะใน Lobby (คู่หูรวมเป็น 1 ทีมคู่, คนที่เล่นเดี่ยวหรือยังไม่ได้จับคู่เป็นทีมเดี่ยว)
   */
  _buildLobbyTeams(room) {
    const players = [];
    const teams = [];
    const visited = new Set();
    let teamSeq = 0;

    room.players.forEach((p) => {
      players.push({
        id: p.id,
        name: p.name,
        characterId: p.characterId,
        connected: p.connected,
      });
    });

    room.players.forEach((p) => {
      if (visited.has(p.id)) return;
      if (p.partnerId && room.players.has(p.partnerId) && !visited.has(p.partnerId)) {
        const partner = room.players.get(p.partnerId);
        visited.add(p.id);
        visited.add(partner.id);
        teamSeq += 1;
        teams.push({
          id: 'team-' + teamSeq,
          name: p.name + ' & ' + partner.name,
          type: 'pair',
          memberIds: [p.id, partner.id],
        });
      } else {
        visited.add(p.id);
        teamSeq += 1;
        teams.push({
          id: 'team-' + teamSeq,
          name: p.name + ' (เดี่ยว)',
          type: 'solo',
          memberIds: [p.id],
        });
      }
    });

    return { players, teams };
  }

  _startRoomTimer(room) {
    this._stopRoomTimer(room);
    room.lastTickAt = Date.now();
    let lastBroadcastSec = -1;
    let lastPhase = room.engine ? room.engine.phase : null;
    let lastAutoRollDone = false;

    room.tickTimer = setInterval(() => {
      if (!room.engine) {
        this._stopRoomTimer(room);
        return;
      }
      const now = Date.now();
      const dt = Math.max(0, now - room.lastTickAt);
      room.lastTickAt = now;

      room.engine.tick(dt);
      const curSec = Math.ceil(room.engine.phaseRemainingMs / 1000);
      const phaseChanged = room.engine.phase !== lastPhase;
      const autoRollChanged = room.engine.autoRollDone !== lastAutoRollDone;

      if (phaseChanged || autoRollChanged || curSec !== lastBroadcastSec) {
        lastBroadcastSec = curSec;
        lastPhase = room.engine.phase;
        lastAutoRollDone = room.engine.autoRollDone;
        this._broadcastRoomState(room);
      }

      if (room.engine.phase === GAME_PHASE.FINISHED) {
        room.status = 'FINISHED';
        this._stopRoomTimer(room);
      }
    }, this.tickIntervalMs);
  }

  _stopRoomTimer(room) {
    if (room.tickTimer) {
      clearInterval(room.tickTimer);
      room.tickTimer = null;
    }
  }

  _buildStatePayloadForViewer(room, role, viewerPlayerId) {
    const lobbyPlayers = [];
    room.players.forEach((p) => {
      lobbyPlayers.push({
        id: p.id,
        name: p.name,
        characterId: p.characterId,
        characterConfirmed: p.characterConfirmed,
        mode: p.mode,
        partnerId: p.partnerId,
        connected: p.connected,
        kicked: Boolean(p.kicked),
      });
    });

    const invitesList = [];
    room.invites.forEach((inv) => {
      const fromP = room.players.get(inv.fromPlayerId);
      const toP = room.players.get(inv.toPlayerId);
      if (fromP && toP) {
        invitesList.push({
          fromPlayerId: inv.fromPlayerId,
          fromName: fromP.name,
          toPlayerId: inv.toPlayerId,
          toName: toP.name,
        });
      }
    });

    const lobbyTeams = this._buildLobbyTeams(room).teams;

    let gameSnapshot = null;
    if (room.engine) {
      gameSnapshot = room.engine.getSnapshot(role === 'player' ? viewerPlayerId : null);
      // ครูเห็นคำตอบที่ถูกบนแผงควบคุมหลังหมดช่วงตอบเท่านั้น (ช่วงนักเรียนกำลังตอบ ห้ามส่ง/แสดงเฉลย!)
      if (role === 'teacher' && room.engine.currentQuestion) {
        const canRevealAnswer = room.engine.phase !== GAME_PHASE.ANSWERING;
        gameSnapshot.teacherAnswerIndex = canRevealAnswer
          ? room.engine.currentQuestion.answerIndex
          : null;
        gameSnapshot.teacherExplanation = canRevealAnswer
          ? room.engine.currentQuestion.explanation
          : null;
      }
    }

    return {
      roomCode: room.code,
      grade: room.grade,
      status: room.status,
      teamsLocked: room.teamsLocked,
      maxPlayers: GAME_CONFIG.MAX_PLAYERS,
      minTeams: GAME_CONFIG.MIN_TEAMS,
      playerCount: room.players.size,
      teamCount: room.engine ? room.engine.teams.length : lobbyTeams.length,
      canStart: room.status === 'LOBBY' && lobbyTeams.length >= GAME_CONFIG.MIN_TEAMS,
      players: lobbyPlayers,
      lobbyTeams,
      invites: invitesList,
      game: gameSnapshot,
      viewerRole: role,
      viewerPlayerId: viewerPlayerId || null,
    };
  }

  _broadcastRoomState(room) {
    if (room.teacherWs) {
      sendWs(
        room.teacherWs,
        MSG.ROOM_STATE,
        this._buildStatePayloadForViewer(room, 'teacher', null)
      );
    }
    room.players.forEach((player) => {
      if (player.ws && player.connected) {
        sendWs(
          player.ws,
          MSG.ROOM_STATE,
          this._buildStatePayloadForViewer(room, 'player', player.id)
        );
      }
    });
  }
}
