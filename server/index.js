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
      activeRooms: roomManager.getRoomCount(),
      nodeVersion: process.version,
    });
  });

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

  // เส้นทางหน้าครูและหน้านักเรียน
  app.get('/teacher', (req, res) => {
    const teacherHtml = path.join(DIST_CLIENT_DIR, 'teacher.html');
    if (fs.existsSync(teacherHtml)) {
      res.sendFile(teacherHtml);
      return;
    }
    res
      .status(503)
      .send('ยังไม่ได้ build ฝั่งไคลเอนต์ กรุณารัน npm run build ก่อนเปิดเซิร์ฟเวอร์');
  });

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
    console.log('  เก็บข้อมูลในหน่วยความจำเท่านั้น ปิดห้องแล้วลบทันที');
    console.log('====================================================');
  });

  process.on('SIGINT', () => {
    instance.stop().then(() => process.exit(0));
  });
}
