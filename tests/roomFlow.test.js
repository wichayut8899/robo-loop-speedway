// ทดสอบการทำงานห้องออนไลน์และหน้าครูผ่าน WebSocket จริง (ขั้นที่ 3)

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import WebSocket from 'ws';
import { createRoboServer } from '../server/index.js';
import { MSG } from '../server/protocol.js';
import { loadQuestionBank } from '../server/questionLoader.js';
import { ANSWER_STATUS, GAME_PHASE } from '../shared/rules.js';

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
        clearQueue() {
          queue.length = 0;
        },
        waitFor(predicate, timeoutMs) {
          for (let i = 0; i < queue.length; i += 1) {
            if (predicate(queue[i])) {
              return Promise.resolve(queue.splice(i, 1)[0]);
            }
          }
          const timeoutErr = new Error('Timeout waiting for WebSocket message');
          return new Promise((res, rej) => {
            const timer = setTimeout(() => {
              const idx = waiters.indexOf(entry);
              if (idx !== -1) waiters.splice(idx, 1);
              rej(timeoutErr);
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
  // -1) ตรวจกรณีไม่ได้ตั้งค่า TEACHER_PASSWORD -> หน้า /teacher และคำสั่งครูต้องถูกปิดการเข้าถึงทั้งหมด!
  const unconfiguredSrv = createRoboServer({
    port: 0,
    host: '127.0.0.1',
    tickIntervalMs: 100,
    teacherPassword: '',
  });
  const unconfiguredBind = await unconfiguredSrv.start();
  try {
    const uInfoRes = await fetch('http://127.0.0.1:' + unconfiguredBind.port + '/api/info');
    assert.equal(uInfoRes.status, 200);
    const uInfo = await uInfoRes.json();
    assert.equal(uInfo.teacherAuthRequired, true);
    assert.equal(uInfo.teacherPasswordConfigured, false);

    const uTeacherRes = await fetch('http://127.0.0.1:' + unconfiguredBind.port + '/teacher');
    assert.equal(uTeacherRes.status, 503);
    const uTeacherHtmlRes = await fetch(
      'http://127.0.0.1:' + unconfiguredBind.port + '/teacher.html'
    );
    assert.equal(uTeacherHtmlRes.status, 503);

    const uStudentRes = await fetch('http://127.0.0.1:' + unconfiguredBind.port + '/');
    assert.equal(uStudentRes.status, 200);

    const uWs = await connectClient('ws://127.0.0.1:' + unconfiguredBind.port + '/ws');
    uWs.send(MSG.TEACHER_AUTH, { password: '' });
    const uAuthEmpty = await uWs.waitFor((m) => m.type === MSG.TEACHER_AUTH_RESULT);
    assert.equal(uAuthEmpty.payload.ok, false);
    assert.equal(uAuthEmpty.payload.code, 'TEACHER_PASSWORD_NOT_CONFIGURED');

    uWs.send(MSG.TEACHER_AUTH, { password: 'any-attempt' });
    const uAuthAny = await uWs.waitFor((m) => m.type === MSG.TEACHER_AUTH_RESULT);
    assert.equal(uAuthAny.payload.ok, false);
    assert.equal(uAuthAny.payload.code, 'TEACHER_PASSWORD_NOT_CONFIGURED');

    uWs.send(MSG.TEACHER_CREATE_ROOM, { grade: 'ป.2' });
    const uCreateErr = await uWs.waitFor((m) => m.type === MSG.ACTION_ERROR);
    assert.equal(uCreateErr.payload.code, 'TEACHER_PASSWORD_NOT_CONFIGURED');
    await uWs.close();
  } finally {
    await unconfiguredSrv.stop();
  }

  const ephemeralTeacherPass = crypto.randomBytes(12).toString('hex');
  const srv = createRoboServer({
    port: 0,
    host: '127.0.0.1',
    tickIntervalMs: 100,
    teacherPassword: ephemeralTeacherPass,
    // rng=0 ทำให้ Fisher-Yates แปลง [0,1,2] -> [1,2,0] คำตอบเดิม index 0 ย้ายไป index 2 (ข้อ ค.)
    shuffleRngFactory: () => () => 0,
  });
  const { port } = await srv.start();
  const wsUrl = 'ws://127.0.0.1:' + port + '/ws';

  try {
    // 0) ตรวจ /api/info, /teacher และระบบล็อกรหัสผ่านหน้าคุณครูที่ฝั่งเซิร์ฟเวอร์
    const infoRes = await fetch('http://127.0.0.1:' + port + '/api/info');
    assert.equal(infoRes.status, 200);
    const infoBodyText = await infoRes.text();
    const infoJson = JSON.parse(infoBodyText);
    assert.equal(infoJson.teacherAuthRequired, true);
    assert.equal(infoJson.teacherPasswordConfigured, true);
    assert.equal(infoBodyText.indexOf(ephemeralTeacherPass), -1);

    const teacherPageRes = await fetch('http://127.0.0.1:' + port + '/teacher');
    assert.equal(teacherPageRes.status, 200);

    const teacher = await connectClient(wsUrl);
    teacher.send(MSG.TEACHER_CREATE_ROOM, { grade: 'ป.3' });
    const unauthErr = await teacher.waitFor((m) => m.type === MSG.ACTION_ERROR);
    assert.equal(unauthErr.payload.code, 'TEACHER_AUTH_REQUIRED');

    teacher.send(MSG.TEACHER_AUTH, { password: 'wrong-' + crypto.randomBytes(4).toString('hex') });
    const wrongAuth = await teacher.waitFor((m) => m.type === MSG.TEACHER_AUTH_RESULT);
    assert.equal(wrongAuth.payload.ok, false);
    assert.equal(wrongAuth.payload.code, 'INVALID_TEACHER_PASSWORD');

    teacher.send(MSG.TEACHER_AUTH, { password: ephemeralTeacherPass });
    const validAuth = await teacher.waitFor((m) => m.type === MSG.TEACHER_AUTH_RESULT);
    assert.equal(validAuth.payload.ok, true);
    assert.equal(typeof validAuth.payload.authToken, 'string');
    assert.ok(validAuth.payload.authToken.length > 0);

    // 1) ครูสร้างห้องและเลือก ป.3 -> สลับเป็น ป.2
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

    const g2 = loadQuestionBank('ป.2');
    const origQ1 = g2.questions[0];

    teacher.send(MSG.TEACHER_START_GAME, {});
    const playingTeacher = await teacher.waitFor(
      (m) => m.type === MSG.ROOM_STATE && m.payload.status === 'PLAYING'
    );
    const playingStudent = await s1.waitFor(
      (m) => m.type === MSG.ROOM_STATE && m.payload.status === 'PLAYING'
    );
    assert.equal(playingTeacher.payload.teamsLocked, true);
    // ระหว่างช่วงนักเรียนกำลังตอบ ทั้งนักเรียนและครูต้องไม่ได้รับเฉลย เพื่อป้องกันข้อมูลรั่วขึ้นหน้าครูในห้องเรียน
    assert.equal(playingTeacher.payload.game.phase, GAME_PHASE.ANSWERING);
    assert.equal(playingStudent.payload.game.question.answerIndex, null);
    assert.equal(playingTeacher.payload.game.question.answerIndex, null);
    assert.equal(playingTeacher.payload.game.teacherAnswerIndex, null);
    assert.equal(playingTeacher.payload.game.teacherExplanation, null);

    // ตรวจการสลับตัวเลือกฝั่งเซิร์ฟเวอร์ (rng=0 ย้ายคำตอบเดิม index 0 -> 2 และไม่ส่งข้อมูลลับเดิมออก)
    const studentChoices = playingStudent.payload.game.question.choices;
    const teacherChoices = playingTeacher.payload.game.question.choices;
    assert.deepEqual(studentChoices, teacherChoices);
    assert.notDeepEqual(studentChoices, origQ1.choices);
    assert.equal(studentChoices[2], origQ1.choices[0]);
    assert.equal(playingStudent.payload.game.question.originalAnswerIndex, undefined);
    assert.equal(playingStudent.payload.game.question.choiceOrder, undefined);
    assert.equal(playingTeacher.payload.game.question.originalAnswerIndex, undefined);
    assert.equal(playingTeacher.payload.game.question.choiceOrder, undefined);

    // ทีมคู่ s1/sDup ส่งตำแหน่งหลังสลับ (index 2 -> ต้องถูก), ส่วน s3 ส่งตำแหน่งเดิมก่อนสลับ (index 0 -> ต้องผิด!)
    const pairTeamPlaying = playingTeacher.payload.game.teams.find((t) => t.type === 'pair');
    const soloTeamPlaying = playingTeacher.payload.game.teams.find((t) => t.type === 'solo');
    assert.ok(pairTeamPlaying && soloTeamPlaying);
    const pairResponderClient = pairTeamPlaying.activePlayerId === p1Id ? s1 : sDup;
    pairResponderClient.send(MSG.PLAYER_SUBMIT_ANSWER, { choiceIndex: 2 });
    s3.send(MSG.PLAYER_SUBMIT_ANSWER, { choiceIndex: 0 });
    await teacher.waitFor(
      (m) =>
        m.type === MSG.ROOM_STATE &&
        m.payload.game &&
        m.payload.game.teams.every((t) => t.hasSubmitted === true)
    );

    // ลองสมัครเพิ่มหลังเริ่มเกม -> ต้องถูกปฏิเสธเพราะล็อกทีมแล้ว
    const sLate = await connectClient(wsUrl);
    sLate.send(MSG.PLAYER_JOIN, { roomCode, nickname: 'มาสาย' });
    const errLate = await sLate.waitFor((m) => m.type === MSG.ACTION_ERROR);
    assert.ok(errLate.payload.message.indexOf('ล็อกทีม') !== -1);

    // 6) ครูพักเกม -> เล่นต่อ -> เข้าช่วงเฉลย (REVEAL) ต้องแสดงเฉลยตามตำแหน่งที่สลับแล้วและตรวจคำตอบถูกต้อง
    s1.clearQueue();
    teacher.clearQueue();
    teacher.send(MSG.TEACHER_PAUSE_GAME, {});
    const pausedS = await s1.waitFor(
      (m) => m.type === MSG.ROOM_STATE && m.payload.game && m.payload.game.paused === true
    );
    assert.equal(pausedS.payload.game.paused, true);

    s1.clearQueue();
    teacher.clearQueue();
    teacher.send(MSG.TEACHER_RESUME_GAME, {});
    const resumedS = await s1.waitFor(
      (m) => m.type === MSG.ROOM_STATE && m.payload.game && m.payload.game.paused === false
    );
    assert.equal(resumedS.payload.game.paused, false);

    const activeRoom = srv.roomManager.getRoom(roomCode);
    activeRoom.engine.tick(activeRoom.engine.phaseRemainingMs);
    srv.roomManager._broadcastRoomState(activeRoom);
    const revealTeacher = await teacher.waitFor(
      (m) =>
        m.type === MSG.ROOM_STATE &&
        m.payload.game &&
        m.payload.game.phase === GAME_PHASE.REVEAL
    );
    const revealStudent = await s1.waitFor(
      (m) =>
        m.type === MSG.ROOM_STATE &&
        m.payload.game &&
        m.payload.game.phase === GAME_PHASE.REVEAL
    );
    assert.equal(revealTeacher.payload.game.teacherAnswerIndex, 2);
    assert.equal(revealStudent.payload.game.question.answerIndex, 2);
    assert.equal(
      revealTeacher.payload.game.question.choices[revealTeacher.payload.game.teacherAnswerIndex],
      origQ1.choices[origQ1.answerIndex]
    );
    assert.equal(typeof revealTeacher.payload.game.teacherExplanation, 'string');
    assert.ok(revealTeacher.payload.game.teacherExplanation.length > 0);

    const revealPairTeam = revealStudent.payload.game.teams.find((t) => t.id === pairTeamPlaying.id);
    const revealSoloTeam = revealStudent.payload.game.teams.find((t) => t.id === soloTeamPlaying.id);
    assert.equal(revealPairTeam.answerStatus, ANSWER_STATUS.CORRECT);
    assert.equal(revealPairTeam.correctCount, 1);
    assert.equal(revealSoloTeam.answerStatus, ANSWER_STATUS.WRONG);
    assert.equal(revealSoloTeam.correctCount, 0);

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
