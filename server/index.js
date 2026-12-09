// เซิร์ฟเวอร์หลัก Robo-Loop Speedway (Node 18+ Compatible, พอร์ตเดียวในวง LAN, ไม่มีฐานข้อมูล, ไม่โหลด CDN)

import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { RoomManager } from './roomManager.js';
import { safeJsonParse } from './protocol.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_CLIENT_DIR = path.resolve(__dirname, '../dist/client');
const PUBLIC_DIR = path.resolve(__dirname, '../client/public');

export function getLanAddresses() {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  const names = Object.keys(interfaces);
  for (let i = 0; i < names.length; i += 1) {
    const list = interfaces[names[i]] || [];
    for (let j = 0; j < list.length; j += 1) {
      const item = list[j];
      if (item && item.family === 'IPv4' && !item.internal) {
        addresses.push(item.address);
      }
    }
  }
  return addresses;
}

export function createRoboServer(options) {
  const opts = options || {};
  const port = Number(opts.port !== undefined ? opts.port : process.env.PORT || 3000);
  const host = opts.host || '0.0.0.0';

  const app = express();
  app.disable('x-powered-by');

  const roomManager = new RoomManager({
    tickIntervalMs: opts.tickIntervalMs || 250,
    rngFactory: opts.rngFactory || null,
    shuffleRngFactory: opts.shuffleRngFactory || null,
    teacherPassword: opts.teacherPassword,
  });

  // API ข้อมูล LAN เพื่อให้หน้าครูแสดง URL ให้นักเรียนเข้าในห้องคอมพิวเตอร์ได้ทันที
  app.get('/api/info', (req, res) => {
    const boundPort = server.address() ? server.address().port : port;
    const lanIps = getLanAddresses();
    const urls = lanIps.map((ip) => 'http://' + ip + ':' + boundPort);
    res.json({
      app: 'Robo-Loop Speedway',
      port: boundPort,
      lanIps,
      studentUrls: urls,
      teacherUrls: urls.map((u) => u + '/teacher'),
      teacherAuthRequired: true,
      teacherPasswordConfigured: roomManager.teacherPasswordConfigured,
      activeRooms: roomManager.getRoomCount(),
      nodeVersion: process.version,
    });
  });

  // ป้องกันการเข้าถึงหน้า /teacher และ /teacher.html เมื่อยังไม่ได้ตั้งค่าตัวแปรสภาพแวดล้อม TEACHER_PASSWORD
  function handleTeacherPageRequest(req, res) {
    if (!roomManager.teacherPasswordConfigured) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(503).type('html').send(
        '<!DOCTYPE html><html lang="th"><head><meta charset="UTF-8" />' +
          '<meta name="viewport" content="width=device-width, initial-scale=1.0" />' +
          '<title>ปิดการเข้าถึงหน้าคุณครู — Robo-Loop Speedway</title>' +
          '<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:#e0f2fe;font-family:"Leelawadee UI",Tahoma,sans-serif;color:#0f172a;}' +
          '.box{max-width:520px;width:100%;background:#ffffff;border:4px solid #dc2626;border-radius:20px;padding:24px;box-shadow:0 8px 0 #991b1b;}' +
          'h1{margin:0 0 10px;font-size:24px;color:#991b1b;}p{margin:0 0 12px;font-size:16px;line-height:1.55;}' +
          'code{background:#f1f5f9;border:1px solid #cbd5e1;border-radius:6px;padding:2px 6px;font-weight:700;}' +
          'a{display:inline-block;margin-top:8px;padding:10px 18px;border-radius:12px;background:#0284c7;color:#ffffff;text-decoration:none;font-weight:700;}</style></head>' +
          '<body><main class="box">' +
          '<h1>ปิดการเข้าถึงหน้าคุณครูชั่วคราว</h1>' +
          '<p>เซิร์ฟเวอร์ยังไม่ได้ตั้งค่า Environment Variable <code>TEACHER_PASSWORD</code> จึงไม่อนุญาตให้เข้าใช้งานหน้า <code>/teacher</code></p>' +
          '<p>กรุณาตั้งค่า <code>TEACHER_PASSWORD</code> ใน Render (หรือในระบบก่อนเปิดเซิร์ฟเวอร์) แล้วรีสตาร์ทเซิร์ฟเวอร์อีกครั้ง</p>' +
          '<a href="/">กลับไปหน้านักเรียน</a>' +
          '</main></body></html>'
      );
      return;
    }

    const teacherHtml = path.join(DIST_CLIENT_DIR, 'teacher.html');
    if (fs.existsSync(teacherHtml)) {
      res.sendFile(teacherHtml);
      return;
    }
    res
      .status(503)
      .send('ยังไม่ได้ build ฝั่งไคลเอนต์ กรุณารัน npm run build ก่อนเปิดเซิร์ฟเวอร์');
  }

  app.get('/teacher', handleTeacherPageRequest);
  app.get('/teacher.html', handleTeacherPageRequest);

  // ให้บริการภาพประกอบคำถาม Local และไฟล์ build ของไคลเอนต์พร้อมแคชสำหรับวง LAN 30 เครื่อง
  if (fs.existsSync(DIST_CLIENT_DIR)) {
    app.use(
      '/assets',
      express.static(path.join(DIST_CLIENT_DIR, 'assets'), {
        maxAge: '1h',
        immutable: false,
      })
    );
    app.use(express.static(DIST_CLIENT_DIR, { maxAge: 0 }));
  }
  if (fs.existsSync(PUBLIC_DIR)) {
    app.use('/assets', express.static(path.join(PUBLIC_DIR, 'assets'), { maxAge: '1h' }));
  }

  // เส้นทางหน้านักเรียน
  app.get('/', (req, res) => {
    const indexHtml = path.join(DIST_CLIENT_DIR, 'index.html');
    if (fs.existsSync(indexHtml)) {
      res.sendFile(indexHtml);
      return;
    }
    res
      .status(503)
      .send('ยังไม่ได้ build ฝั่งไคลเอนต์ กรุณารัน npm run build ก่อนเปิดเซิร์ฟเวอร์');
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      const msg = safeJsonParse(raw);
      if (msg) {
        roomManager.handleMessage(ws, msg);
      }
    });

    ws.on('close', () => {
      roomManager.handleDisconnect(ws);
    });

    ws.on('error', () => {
      roomManager.handleDisconnect(ws);
    });
  });

  return {
    app,
    server,
    wss,
    roomManager,
    start() {
      return new Promise((resolve) => {
        server.listen(port, host, () => {
          const actualPort = server.address().port;
          resolve({ port: actualPort, host });
        });
      });
    },
    stop() {
      roomManager.closeAllRooms();
      wss.clients.forEach((client) => {
        try {
          client.terminate();
        } catch (_err) {
          // ignore
        }
      });
      return new Promise((resolve) => {
        wss.close(() => {
          server.close(() => resolve());
          if (typeof server.closeAllConnections === 'function') {
            server.closeAllConnections();
          }
        });
      });
    },
  };
}

// รันเป็นเซิร์ฟเวอร์หลักเมื่อเรียกไฟล์นี้โดยตรง
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectRun) {
  const instance = createRoboServer();
  instance.start().then(({ port }) => {
    const lanIps = getLanAddresses();
    console.log('====================================================');
    console.log('  Robo-Loop Speedway Server พร้อมใช้งานในวง LAN');
    console.log('  Node.js:', process.version);
    console.log('  เครื่องนี้ (นักเรียน): http://localhost:' + port);
    console.log('  เครื่องนี้ (ครู):      http://localhost:' + port + '/teacher');
    for (let i = 0; i < lanIps.length; i += 1) {
      console.log('  วง LAN (นักเรียน):    http://' + lanIps[i] + ':' + port);
      console.log('  วง LAN (ครู):         http://' + lanIps[i] + ':' + port + '/teacher');
    }
    console.log(
      instance.roomManager.teacherPasswordConfigured
        ? '  รหัสผ่านหน้าครู: ตั้งค่าผ่านตัวแปร TEACHER_PASSWORD แล้ว'
        : '  [คำเตือน] ยังไม่ได้ตั้งตัวแปร TEACHER_PASSWORD — ปิดการเข้าถึงหน้า /teacher จนกว่าจะตั้งค่า'
    );
    console.log('  เก็บข้อมูลในหน่วยความจำเท่านั้น ปิดห้องแล้วลบทันที');
    console.log('====================================================');
  });

  process.on('SIGINT', () => {
    instance.stop().then(() => process.exit(0));
  });
}
