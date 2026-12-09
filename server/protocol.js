// นิยามประเภทข้อความ WebSocket ระหว่างเซิร์ฟเวอร์กับไคลเอนต์ (นักเรียน & ครู)

export const MSG = Object.freeze({
  // ไคลเอนต์ -> เซิร์ฟเวอร์ (ครู)
  TEACHER_AUTH: 'TEACHER_AUTH',
  TEACHER_CREATE_ROOM: 'TEACHER_CREATE_ROOM',
  TEACHER_RECONNECT: 'TEACHER_RECONNECT',
  TEACHER_SET_GRADE: 'TEACHER_SET_GRADE',
  TEACHER_KICK_PLAYER: 'TEACHER_KICK_PLAYER',
  TEACHER_START_GAME: 'TEACHER_START_GAME',
  TEACHER_PAUSE_GAME: 'TEACHER_PAUSE_GAME',
  TEACHER_RESUME_GAME: 'TEACHER_RESUME_GAME',
  TEACHER_END_GAME: 'TEACHER_END_GAME',
  TEACHER_CLOSE_ROOM: 'TEACHER_CLOSE_ROOM',

  // ไคลเอนต์ -> เซิร์ฟเวอร์ (นักเรียน)
  PLAYER_JOIN: 'PLAYER_JOIN',
  PLAYER_RECONNECT: 'PLAYER_RECONNECT',
  PLAYER_SELECT_CHARACTER: 'PLAYER_SELECT_CHARACTER',
  PLAYER_SET_SOLO: 'PLAYER_SET_SOLO',
  PLAYER_SEND_INVITE: 'PLAYER_SEND_INVITE',
  PLAYER_RESPOND_INVITE: 'PLAYER_RESPOND_INVITE',
  PLAYER_CANCEL_INVITE: 'PLAYER_CANCEL_INVITE',
  PLAYER_UNPAIR: 'PLAYER_UNPAIR',
  PLAYER_SUBMIT_ANSWER: 'PLAYER_SUBMIT_ANSWER',
  PLAYER_ROLL_DICE: 'PLAYER_ROLL_DICE',

  // เซิร์ฟเวอร์ -> ไคลเอนต์
  TEACHER_AUTH_RESULT: 'TEACHER_AUTH_RESULT',
  ROOM_CREATED: 'ROOM_CREATED',
  JOIN_SUCCESS: 'JOIN_SUCCESS',
  ROOM_STATE: 'ROOM_STATE',
  ACTION_ERROR: 'ACTION_ERROR',
  KICKED: 'KICKED',
  ROOM_CLOSED: 'ROOM_CLOSED',
  PONG: 'PONG',
  PING: 'PING',
});

export function safeJsonParse(raw) {
  try {
    const str = typeof raw === 'string' ? raw : raw.toString('utf8');
    const parsed = JSON.parse(str);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch (_err) {
    return null;
  }
}

export function sendWs(ws, type, payload) {
  if (!ws || ws.readyState !== 1) return;
  try {
    ws.send(JSON.stringify({ type, payload: payload || {} }));
  } catch (_err) {
    // ละเว้นกรณี socket ปิดกะทันหัน
  }
}
