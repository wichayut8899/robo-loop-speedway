// ทดสอบการทำงานห้องออนไลน์และหน้าครูผ่าน WebSocket จริง (ขั้นที่ 3)

import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createRoboServer } from '../server/index.js';
import { MSG } from '../server/protocol.js';

function connectClient(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const queue = [];
    const waiters = [];

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString('utf8'));
      if (waiters.length > 0) {
        for (let i = 0; i < waiters.length; i += 1) {
          if (waiters[i].predicate(msg)) {
            const w = waiters.splice(i, 1)[0];
            clearTimeout(w.timer);
            w.resolve(msg);
            return;
          }
        }
      }
      queue.push(msg);
    });

    ws.on('open', () => {
      resolve({
        ws,
        send(type, payload) {
          ws.send(JSON.stringify({ type, payload: payload || {} }));
        },
        waitFor(predicate, timeoutMs) {
          for (let i = 0; i < queue.length; i += 1) {
            if (predicate(queue[i])) {
              return Promise.resolve(queue.splice(i, 1)[0]);
            }
          }
          return new Promise((res, rej) => {
            const timer = setTimeout(() => {
              const idx = waiters.indexOf(entry);
              if (idx !== -1) waiters.splice(idx, 1);
              rej(new Error('Timeout waiting for WebSocket message'));
            }, timeoutMs || 3000);
            const entry = { predicate, resolve: res, timer };
            waiters.push(entry);
          });
        },
        close() {
          return new Promise((res) => {
            if (ws.readyState === WebSocket.CLOSED) return res();
            ws.once('close', () => res());
            ws.close();
          });
        },
      });
    });

    ws.on('error', reject);
  });
}

async function run() {
  const srv = createRoboServer({ port: 0, host: '127.0.0.1', tickIntervalMs: 100 });
  const { port } = await srv.start();
  const wsUrl = 'ws://127.0.0.1:' + port + '/ws';

  try {
    // 1) ครูสร้างห้องและเลือก ป.3 -> สลับเป็น ป.2
    const teacher = await connectClient(wsUrl);
    teacher.send(MSG.TEACHER_CREATE_ROOM, { grade: 'ป.3' });
    const created = await teacher.waitFor((m) => m.type === MSG.ROOM_CREATED);
    const roomCode = created.payload.roomCode;
    assert.equal(roomCode.length, 4);
    assert.equal(created.payload.grade, 'ป.3');

    teacher.send(MSG.TEACHER_SET_GRADE, { grade: 'ป.2' });
    const stateG2 = await teacher.waitFor(
      (m) => m.type === MSG.ROOM_STATE && m.payload.grade === 'ป.2'
    );
    assert.equal(stateG2.payload.canStart, false);

    // 2) นักเรียน 1 เข้าห้อง + ทดสอบชื่อซ้ำต้องถูกปฏิเสธ
    const s1 = await connectClient(wsUrl);
    s1.send(MSG.PLAYER_JOIN, { roomCode, nickname: 'ต้นกล้า' });
    const j1 = await s1.waitFor((m) => m.type === MSG.JOIN_SUCCESS);
    const p1Id = j1.payload.playerId;

    const sDup = await connectClient(wsUrl);
    sDup.send(MSG.PLAYER_JOIN, { roomCode, nickname: ' ต้นกล้า ' });
    const errDup = await sDup.waitFor((m) => m.type === MSG.ACTION_ERROR);
    assert.ok(errDup.payload.message.indexOf('ซ้ำ') !== -1 || errDup.payload.message.indexOf('ใช้แล้ว') !== -1);

    // 3) นักเรียน 2 เข้าห้อง เลือกตัวละคร และชวนนักเรียน 1 จับคู่ -> ตอบรับสำเร็จ
    sDup.send(MSG.PLAYER_JOIN, { roomCode, nickname: 'ใบบัว' });
    const j2 = await sDup.waitFor((m) => m.type === MSG.JOIN_SUCCESS);
    const p2Id = j2.payload.playerId;

    s1.send(MSG.PLAYER_SELECT_CHARACTER, { characterId: 'robo-sunny', confirm: true });
    sDup.send(MSG.PLAYER_SELECT_CHARACTER, { characterId: 'robo-berry', confirm: true });

    sDup.send(MSG.PLAYER_SEND_INVITE, { targetPlayerId: p1Id });
    await s1.waitFor(
      (m) =>
        m.type === MSG.ROOM_STATE &&
        m.payload.invites.some((inv) => inv.fromPlayerId === p2Id && inv.toPlayerId === p1Id)
    );

    s1.send(MSG.PLAYER_RESPOND_INVITE, { fromPlayerId: p2Id, accept: true });
    const pairedState = await teacher.waitFor(
      (m) =>
        m.type === MSG.ROOM_STATE &&
        m.payload.teamCount === 1 &&
        m.payload.lobbyTeams[0].type === 'pair'
    );
    // มีแค่ 1 ทีมคู่ -> ครูยังไม่สามารถเริ่มเกมได้ (ต้องอย่างน้อย 2 ทีม)
    assert.equal(pairedState.payload.canStart, false);
    teacher.send(MSG.TEACHER_START_GAME, {});
    const errMinTeams = await teacher.waitFor((m) => m.type === MSG.ACTION_ERROR);
    assert.ok(errMinTeams.payload.message.indexOf('2 ทีม') !== -1);

    // 4) นักเรียนชื่อไม่เหมาะสมเข้าห้อง -> ครูสั่งลบชื่อ -> นักเรียนโดนเตะออกทันที
    const sBad = await connectClient(wsUrl);
    sBad.send(MSG.PLAYER_JOIN, { roomCode, nickname: 'คำไม่สุภาพ' });
    const jBad = await sBad.waitFor((m) => m.type === MSG.JOIN_SUCCESS);
    teacher.send(MSG.TEACHER_KICK_PLAYER, { playerId: jBad.payload.playerId });
    const kickedMsg = await sBad.waitFor((m) => m.type === MSG.KICKED);
    assert.ok(kickedMsg.payload.reason.length > 0);

    // 5) นักเรียน 3 เข้าห้องและเลือกเล่นเดี่ยว -> รวม 2 ทีม -> ครูเริ่มเกมได้และล็อกทีมทันที
    const s3 = await connectClient(wsUrl);
    s3.send(MSG.PLAYER_JOIN, { roomCode, nickname: 'ภูผา' });
    await s3.waitFor((m) => m.type === MSG.JOIN_SUCCESS);
    s3.send(MSG.PLAYER_SET_SOLO, {});
    const readyState = await teacher.waitFor(
      (m) => m.type === MSG.ROOM_STATE && m.payload.teamCount === 2 && m.payload.canStart === true
    );
    assert.equal(readyState.payload.teamCount, 2);

    teacher.send(MSG.TEACHER_START_GAME, {});
    const playingTeacher = await teacher.waitFor(
      (m) => m.type === MSG.ROOM_STATE && m.payload.status === 'PLAYING'
    );
    const playingStudent = await s1.waitFor(
      (m) => m.type === MSG.ROOM_STATE && m.payload.status === 'PLAYING'
    );
    assert.equal(playingTeacher.payload.teamsLocked, true);
    // นักเรียนต้องไม่ได้รับเฉลยระหว่างช่วงตอบ แต่ครูเห็นเฉลยได้
    assert.equal(playingStudent.payload.game.question.answerIndex, null);
    assert.equal(typeof playingTeacher.payload.game.teacherAnswerIndex, 'number');

    // ลองสมัครเพิ่มหลังเริ่มเกม -> ต้องถูกปฏิเสธเพราะล็อกทีมแล้ว
    const sLate = await connectClient(wsUrl);
    sLate.send(MSG.PLAYER_JOIN, { roomCode, nickname: 'มาสาย' });
    const errLate = await sLate.waitFor((m) => m.type === MSG.ACTION_ERROR);
    assert.ok(errLate.payload.message.indexOf('ล็อกทีม') !== -1);

    // 6) ครูพักเกม -> เล่นต่อ
    teacher.send(MSG.TEACHER_PAUSE_GAME, {});
    const pausedS = await s1.waitFor(
      (m) => m.type === MSG.ROOM_STATE && m.payload.game && m.payload.game.paused === true
    );
    assert.equal(pausedS.payload.game.paused, true);

    teacher.send(MSG.TEACHER_RESUME_GAME, {});
    const resumedS = await s1.waitFor(
      (m) => m.type === MSG.ROOM_STATE && m.payload.game && m.payload.game.paused === false
    );
    assert.equal(resumedS.payload.game.paused, false);

    // 7) ปิดห้อง -> ลบข้อมูลใน RAM ทันที
    teacher.send(MSG.TEACHER_CLOSE_ROOM, {});
    await s1.waitFor((m) => m.type === MSG.ROOM_CLOSED);
    assert.equal(srv.roomManager.getRoomCount(), 0);

    await Promise.all([
      teacher.close(),
      s1.close(),
      sDup.close(),
      sBad.close(),
      s3.close(),
      sLate.close(),
    ]);

    console.log('PASS [Room & Teacher Online WebSocket Flow]: ครบทุกกรณีและลบห้องจากหน่วยความจำเรียบร้อย');
  } finally {
    await srv.stop();
  }
}

run().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
