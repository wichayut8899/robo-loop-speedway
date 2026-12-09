// ชุดทดสอบหลายเครื่อง (สูงสุด 30+1 WebSockets พร้อมกัน) และกรณีหลุด/ต่อใหม่ทุกสถานการณ์ (ขั้นที่ 4)

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import WebSocket from 'ws';
import { createRoboServer } from '../server/index.js';
import { MSG } from '../server/protocol.js';
import { ROBOT_CHARACTERS } from '../shared/characters.js';
import { TRACK_DIMS, computeNonOverlappingLayout } from '../shared/trackMath.js';
import { GAME_PHASE, SPECIAL_EFFECT } from '../shared/rules.js';
import { loadQuestionBank } from '../server/questionLoader.js';

function connectClient(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const queue = [];
    const waiters = [];

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString('utf8'));
      for (let i = 0; i < waiters.length; i += 1) {
        if (waiters[i].predicate(msg)) {
          const w = waiters.splice(i, 1)[0];
          clearTimeout(w.timer);
          w.resolve(msg);
          return;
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
          return new Promise((res, rej) => {
            const timer = setTimeout(() => {
              const idx = waiters.indexOf(entry);
              if (idx !== -1) waiters.splice(idx, 1);
              rej(new Error('Timeout waiting for WebSocket message'));
            }, timeoutMs || 5000);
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
        terminate() {
          return new Promise((res) => {
            if (ws.readyState === WebSocket.CLOSED) return res();
            ws.once('close', () => res());
            ws.terminate();
          });
        },
      });
    });

    ws.on('error', reject);
  });
}

function assertActorsNoOverlap(actors, label) {
  const layout = computeNonOverlappingLayout(actors);
  const pts = Array.from(layout.values());
  const minAllowed = TRACK_DIMS.ROBOT_RADIUS * 2;
  for (let i = 0; i < pts.length; i += 1) {
    for (let j = i + 1; j < pts.length; j += 1) {
      const d = Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z);
      assert.ok(d > minAllowed, label + ': ตัวละครซ้อนกัน ' + d.toFixed(3));
    }
  }
}

async function run() {
  const g2 = loadQuestionBank('ป.2');
  const ephemeralTeacherPass = crypto.randomBytes(12).toString('hex');
  const srv = createRoboServer({
    port: 0,
    host: '127.0.0.1',
    tickIntervalMs: 60000, // ควบคุมจังหวะเวลาด้วย tick แบบแม่นยำในชุดทดสอบ
    teacherPassword: ephemeralTeacherPass,
    rngFactory: () => {
      let n = 0;
      return () => {
        const vals = [0.5, 0.9, 0.1]; // ทอย 2, 3, 1 สลับกัน
        const v = vals[n % vals.length];
        n += 1;
        return v;
      };
    },
  });
  const { port } = await srv.start();
  const wsUrl = 'ws://127.0.0.1:' + port + '/ws';

  try {
    // =========================================================================
    // สถานการณ์ 1: ห้องเต็ม 30 เครื่อง + ครู 1 เครื่อง (= 31 WebSockets พร้อมกัน)
    // =========================================================================
    const teacher = await connectClient(wsUrl);
    teacher.send(MSG.TEACHER_AUTH, { password: ephemeralTeacherPass });
    const authRes = await teacher.waitFor((m) => m.type === MSG.TEACHER_AUTH_RESULT);
    assert.equal(authRes.payload.ok, true);
    teacher.send(MSG.TEACHER_CREATE_ROOM, { grade: 'ป.2' });
    const created = await teacher.waitFor((m) => m.type === MSG.ROOM_CREATED);
    const roomCode = created.payload.roomCode;
    const teacherToken = created.payload.teacherToken;

    const students = [];
    for (let i = 0; i < 30; i += 1) {
      const c = await connectClient(wsUrl);
      c.send(MSG.PLAYER_JOIN, { roomCode, nickname: 'นักเรียน' + (i + 1) });
      const joined = await c.waitFor((m) => m.type === MSG.JOIN_SUCCESS);
      c.send(MSG.PLAYER_SELECT_CHARACTER, {
        characterId: ROBOT_CHARACTERS[i % ROBOT_CHARACTERS.length].id,
        confirm: true,
      });
      students.push({
        client: c,
        playerId: joined.payload.playerId,
        token: joined.payload.reconnectToken,
        nickname: joined.payload.nickname,
      });
    }

    // คนที่ 31 ต้องเข้าไม่ได้ (ห้องเต็ม 30 คน)
    const s31 = await connectClient(wsUrl);
    s31.send(MSG.PLAYER_JOIN, { roomCode, nickname: 'คนที่31' });
    const fullErr = await s31.waitFor((m) => m.type === MSG.ACTION_ERROR);
    assert.ok(fullErr.payload.message.indexOf('เต็ม') !== -1);
    await s31.close();

    // จับคู่ครบ 15 ทีมคู่ด้วยเชิญ-ตอบรับจริงทั้ง 30 เครื่อง
    for (let pair = 0; pair < 15; pair += 1) {
      const a = students[pair * 2];
      const b = students[pair * 2 + 1];
      a.client.send(MSG.PLAYER_SEND_INVITE, { targetPlayerId: b.playerId });
      await b.client.waitFor(
        (m) =>
          m.type === MSG.ROOM_STATE &&
          m.payload.invites.some((inv) => inv.fromPlayerId === a.playerId && inv.toPlayerId === b.playerId)
      );
      b.client.send(MSG.PLAYER_RESPOND_INVITE, { fromPlayerId: a.playerId, accept: true });
    }

    const ready30 = await teacher.waitFor(
      (m) => m.type === MSG.ROOM_STATE && m.payload.playerCount === 30 && m.payload.teamCount === 15
    );
    assert.equal(ready30.payload.canStart, true);

    // ครูเริ่มเกม -> ตรวจครบ 30 ตัวไม่ซ้อนกัน
    teacher.send(MSG.TEACHER_START_GAME, {});
    const startTeacher = await teacher.waitFor(
      (m) => m.type === MSG.ROOM_STATE && m.payload.status === 'PLAYING'
    );
    assert.equal(startTeacher.payload.game.actors.length, 30);
    assert.equal(startTeacher.payload.game.teams.length, 15);
    assertActorsNoOverlap(startTeacher.payload.game.actors, '30 คนออนไลน์เริ่มรอบ 1');
    console.log('PASS [1/4]: 30 เครื่อง + ครู 1 เครื่อง จับคู่ 15 ทีมผ่านเชิญ-ตอบรับ, กันคนที่ 31, เริ่มเกมไม่ซ้อนทับ');

    // =========================================================================
    // สถานการณ์ 2: ทีมคู่หลุดกลางรอบ -> เพื่อนที่เหลือเล่นแทน + กลับเข้าจากเครื่องเดิมตำแหน่งคงอยู่
    // =========================================================================
    const room = srv.roomManager.getRoom(roomCode);
    const p1 = students[0]; // ตาของ p-1 ในรอบ 1
    const p2 = students[1]; // คู่หู p-2

    // ตัดการเชื่อมต่อ p1 แบบกะทันหัน (hard terminate)
    await p1.client.terminate();

    // p2 ต้องเห็นว่าตัวเองได้สิทธิ์เล่นแทน (isSubstitute = true) และตอบ + ทอยแทนได้ทันที!
    const p2SubState = await p2.client.waitFor(
      (m) =>
        m.type === MSG.ROOM_STATE &&
        m.payload.game &&
        m.payload.game.teams.some(
          (t) => t.id === 'team-1' && t.activePlayerId === p2.playerId && t.isSubstitute === true
        )
    );
    assert.ok(p2SubState);

    const q1Ans = room.engine.currentQuestion.answerIndex;
    p2.client.send(MSG.PLAYER_SUBMIT_ANSWER, { choiceIndex: q1Ans });
    await teacher.waitFor(
      (m) =>
        m.type === MSG.ROOM_STATE &&
        m.payload.game &&
        m.payload.game.teams.some((t) => t.id === 'team-1' && t.hasSubmitted === true)
    );

    // เดินเวลาเข้าช่วงเฉลย (15 วิ) -> ทอยและเดิน (10 วิ)
    room.engine.tick(45000 + 15000);
    srv.roomManager._broadcastRoomState(room);

    p2.client.send(MSG.PLAYER_ROLL_DICE, {});
    const afterRoll = await p2.client.waitFor(
      (m) =>
        m.type === MSG.ROOM_STATE &&
        m.payload.game &&
        m.payload.game.teams.some((t) => t.id === 'team-1' && t.moveApplied === true)
    );
    const team1After = afterRoll.payload.game.teams.find((t) => t.id === 'team-1');
    assert.ok(team1After.distance >= 1 && team1After.distance <= 3);
    const savedDistance = team1After.distance;

    // ทดสอบ token ผิดต้องเข้าไม่ได้
    const fakeClient = await connectClient(wsUrl);
    fakeClient.send(MSG.PLAYER_RECONNECT, { roomCode, reconnectToken: 'wrong-token-123' });
    const badTok = await fakeClient.waitFor((m) => m.type === MSG.ACTION_ERROR);
    assert.equal(badTok.payload.code, 'INVALID_SESSION');
    await fakeClient.close();

    // p1 กลับเข้าใหม่จากเครื่องเดิมด้วย reconnectToken -> ต้องได้ playerId เดิมและระยะทางเท่าเดิม!
    const p1Re = await connectClient(wsUrl);
    p1Re.send(MSG.PLAYER_RECONNECT, { roomCode, reconnectToken: p1.token });
    const rejoined = await p1Re.waitFor((m) => m.type === MSG.JOIN_SUCCESS);
    assert.equal(rejoined.payload.reconnected, true);
    assert.equal(rejoined.payload.playerId, p1.playerId);

    const reState = await p1Re.waitFor((m) => m.type === MSG.ROOM_STATE && m.payload.game);
    const t1Re = reState.payload.game.teams.find((t) => t.id === 'team-1');
    assert.equal(t1Re.distance, savedDistance);
    p1.client = p1Re;
    console.log(
      'PASS [2/4]: ทีมคู่หลุดกลางรอบ -> เพื่อนตอบและทอยแทนได้ (ระยะ=' +
        savedDistance +
        ') -> กลับเข้าเครื่องเดิมด้วย token สำเร็จและตำแหน่งคงอยู่'
    );

    // =========================================================================
    // สถานการณ์ 3: ครูหลุดแล้วต่อใหม่ + ลบชื่อกลางเกม + วิ่งจบครบ 20 รอบ + ปิดห้องลบ RAM
    // =========================================================================
    await teacher.terminate();
    const teacherRe = await connectClient(wsUrl);
    teacherRe.send(MSG.TEACHER_RECONNECT, { roomCode, teacherToken });
    const tReCreated = await teacherRe.waitFor((m) => m.type === MSG.ROOM_CREATED);
    assert.equal(tReCreated.payload.roomCode, roomCode);

    // ครูสั่งลบชื่อผู้เล่นคนสุดท้ายกลางเกม -> โดนเตะออกและต่อกลับด้วย token เดิมไม่ได้
    const lastStudent = students[29];
    teacherRe.send(MSG.TEACHER_KICK_PLAYER, { playerId: lastStudent.playerId });
    await lastStudent.client.waitFor((m) => m.type === MSG.KICKED);

    const kickedRetry = await connectClient(wsUrl);
    kickedRetry.send(MSG.PLAYER_RECONNECT, { roomCode, reconnectToken: lastStudent.token });
    const kickErr = await kickedRetry.waitFor((m) => m.type === MSG.ACTION_ERROR);
    assert.equal(kickErr.payload.code, 'INVALID_SESSION');
    await kickedRetry.close();

    // เดินเวลาจบครบ 20 รอบ -> ทุกคนต้องได้รับสถานะ FINISHED + มีผู้ชนะ
    room.engine.tick(10000 + 5000); // จบรอบ 1
    for (let r = 2; r <= 20; r += 1) {
      // ให้ทีม 1 และทีม 2 ตอบถูกสลับกันเพื่อยืนยันการแข่งครบ 20 รอบ
      const ans = room.engine.currentQuestion.answerIndex;
      const t1Resp = room.engine.getTeamEffectiveResponder('team-1');
      if (t1Resp && t1Resp.activePlayerId) {
        room.engine.submitAnswer(t1Resp.activePlayerId, ans);
      }
      room.engine.tick(75000);
    }
    srv.roomManager._broadcastRoomState(room);

    const finishedMsg = await p1.client.waitFor(
      (m) => m.type === MSG.ROOM_STATE && m.payload.game && m.payload.game.phase === GAME_PHASE.FINISHED
    );
    assert.ok(finishedMsg.payload.game.winners.length >= 1);
    assertActorsNoOverlap(finishedMsg.payload.game.actors, '30 คนออนไลน์หลังจบ 20 รอบ');

    // ปิดห้อง -> ลบออกจากหน่วยความจำทันที
    teacherRe.send(MSG.TEACHER_CLOSE_ROOM, {});
    await p1.client.waitFor((m) => m.type === MSG.ROOM_CLOSED);
    assert.equal(srv.roomManager.getRoomCount(), 0);

    await teacherRe.close();
    for (let i = 0; i < students.length; i += 1) {
      await students[i].client.close();
    }
    console.log('PASS [3/4]: ครูหลุดต่อใหม่ + ลบชื่อกลางเกม + ครบ 20 รอบ FINISHED + ปิดห้องลบ RAM เป็น 0 ห้อง');

    // =========================================================================
    // สถานการณ์ 4: ทีมเดี่ยวหลุดขณะยืนช่องขัดข้อง (ช่อง 5) -> ต้องไม่เดินและไม่ถอย และต่อใหม่ตำแหน่งคงอยู่
    // =========================================================================
    const tSolo = await connectClient(wsUrl);
    tSolo.send(MSG.TEACHER_AUTH, { password: ephemeralTeacherPass });
    const authSoloRes = await tSolo.waitFor((m) => m.type === MSG.TEACHER_AUTH_RESULT);
    assert.equal(authSoloRes.payload.ok, true);
    tSolo.send(MSG.TEACHER_CREATE_ROOM, { grade: 'ป.3' });
    const cSolo = await tSolo.waitFor((m) => m.type === MSG.ROOM_CREATED);
    const soloCode = cSolo.payload.roomCode;

    const sA = await connectClient(wsUrl);
    sA.send(MSG.PLAYER_JOIN, { roomCode: soloCode, nickname: 'เดี่ยวเอ' });
    const jA = await sA.waitFor((m) => m.type === MSG.JOIN_SUCCESS);
    sA.send(MSG.PLAYER_SET_SOLO, {});

    const sB = await connectClient(wsUrl);
    sB.send(MSG.PLAYER_JOIN, { roomCode: soloCode, nickname: 'เดี่ยวบี' });
    await sB.waitFor((m) => m.type === MSG.JOIN_SUCCESS);
    sB.send(MSG.PLAYER_SET_SOLO, {});

    await tSolo.waitFor((m) => m.type === MSG.ROOM_STATE && m.payload.canStart === true);
    tSolo.send(MSG.TEACHER_START_GAME, {});
    await tSolo.waitFor((m) => m.type === MSG.ROOM_STATE && m.payload.status === 'PLAYING');

    // เดินรอบ 1 ถึงช่วง TRANSITION แล้ววางทีมเดี่ยวเอไว้ที่ช่อง 10 (ช่องบั๊กใหม่) ก่อนเริ่มรอบ 2
    const soloRoom = srv.roomManager.getRoom(soloCode);
    soloRoom.engine.tick(45000 + 15000 + 10000);
    assert.equal(soloRoom.engine.phase, GAME_PHASE.TRANSITION);
    soloRoom.engine.teamsById.get('team-1').distance = 10;
    soloRoom.engine.tick(5000);
    assert.equal(soloRoom.engine.round, 2);
    assert.equal(soloRoom.engine.roundTeamStates.get('team-1').startTileNumber, 10);

    // เดี่ยวเอหลุดกลางรอบ 2 ขณะยืนช่อง 10 (บั๊ก)
    await sA.terminate();
    await tSolo.waitFor(
      (m) =>
        m.type === MSG.ROOM_STATE &&
        m.payload.players.some((p) => p.id === jA.payload.playerId && p.connected === false)
    );

    // เดินเวลาผ่านทั้งรอบ 2 -> เดี่ยวเอต้องไม่เดินและไม่ถอย (ระยะคงที่ = 10)
    soloRoom.engine.tick(75000);
    assert.equal(soloRoom.engine.round, 3);
    assert.equal(soloRoom.engine.teamsById.get('team-1').distance, 10);
    const r2Hist = soloRoom.engine.history[1].teams.find((x) => x.teamId === 'team-1');
    assert.equal(r2Hist.specialEffect, SPECIAL_EFFECT.DISCONNECTED_HOLD);
    assert.equal(r2Hist.totalDelta, 0);

    // เดี่ยวเอต่อกลับจากเครื่องเดิม -> ยืนอยู่ที่ช่อง 10 เหมือนเดิม และตอบรอบ 3 ได้ปกติ
    const sARe = await connectClient(wsUrl);
    sARe.send(MSG.PLAYER_RECONNECT, { roomCode: soloCode, reconnectToken: jA.payload.reconnectToken });
    const jARe = await sARe.waitFor((m) => m.type === MSG.JOIN_SUCCESS);
    assert.equal(jARe.payload.reconnected, true);

    sARe.send(MSG.PLAYER_SUBMIT_ANSWER, { choiceIndex: soloRoom.engine.currentQuestion.answerIndex });
    const sAState = await sARe.waitFor(
      (m) =>
        m.type === MSG.ROOM_STATE &&
        m.payload.game &&
        m.payload.game.teams.some((t) => t.id === 'team-1' && t.hasSubmitted === true)
    );
    assert.equal(sAState.payload.game.teams.find((t) => t.id === 'team-1').distance, 10);

    // ทดสอบครูกดจบเกมกลางคัน (TEACHER_END_GAME) -> จบทันทีและเดี่ยวเอชนะเพราะอยู่ช่อง 10 > 0
    tSolo.send(MSG.TEACHER_END_GAME, {});
    const endedState = await sARe.waitFor(
      (m) => m.type === MSG.ROOM_STATE && m.payload.status === 'FINISHED'
    );
    assert.equal(endedState.payload.game.endReason, 'teacher_ended');
    assert.deepEqual(endedState.payload.game.winners, ['team-1']);

    tSolo.send(MSG.TEACHER_CLOSE_ROOM, {});
    await sARe.waitFor((m) => m.type === MSG.ROOM_CLOSED);
    assert.equal(srv.roomManager.getRoomCount(), 0);

    await Promise.all([tSolo.close(), sARe.close(), sB.close()]);
    console.log('PASS [4/4]: ทีมเดี่ยวหลุดบนช่องบั๊ก 10 -> ไม่เดินไม่ถอย -> ต่อใหม่เล่นต่อได้ + ครูกดจบเกมทันทีสำเร็จ');
    console.log('ALL MULTI-CLIENT & DISCONNECT TESTS PASSED');
  } finally {
    await srv.stop();
  }
}

run().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
