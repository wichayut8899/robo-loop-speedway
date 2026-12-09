// ชุดตรวจสอบความเข้ากันได้กับเครื่องเป้าหมาย: Node 18, Chrome 109, Three.js 0.162.0, WebGL 1, และไร้ CDN

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function walkFiles(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (let i = 0; i < entries.length; i += 1) {
    const full = path.join(dir, entries[i].name);
    if (entries[i].isDirectory()) {
      out.push(...walkFiles(full, exts));
    } else if (!exts || exts.some((e) => full.endsWith(e))) {
      out.push(full);
    }
  }
  return out;
}

// 1) package.json: ล็อก Three.js 0.162.0 และ Node 18
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
assert.equal(pkg.dependencies.three, '0.162.0', 'ต้องล็อก three ที่เวอร์ชัน 0.162.0 เป๊ะ');
assert.ok(pkg.engines && pkg.engines.node === '>=18.0.0', 'ต้องรองรับ Node 18');

// 2) ตรวจโค้ด server/ และ shared/ ห้ามใช้ API ที่ไม่มีใน Node 18 / Chrome 109
const forbiddenNode18AndChrome109 = [
  'import.meta.dirname',
  'import.meta.filename',
  'Object.groupBy',
  '.toSorted(',
  '.toReversed(',
  '.toSpliced(',
  'Promise.withResolvers',
];

const sourceFiles = [
  ...walkFiles(path.join(ROOT, 'server'), ['.js']),
  ...walkFiles(path.join(ROOT, 'shared'), ['.js']),
  ...walkFiles(path.join(ROOT, 'client/src'), ['.js']),
];
for (let i = 0; i < sourceFiles.length; i += 1) {
  const content = fs.readFileSync(sourceFiles[i], 'utf8');
  for (let k = 0; k < forbiddenNode18AndChrome109.length; k += 1) {
    const token = forbiddenNode18AndChrome109[k];
    assert.equal(
      content.indexOf(token),
      -1,
      'พบ API ไม่รองรับ Node 18/Chrome 109 (' + token + ') ใน ' + sourceFiles[i]
    );
  }
}

// 3) ตรวจ CSS ห้ามใช้ color-mix หรือฟีเจอร์ใหม่กว่า Chrome 109
const cssFiles = walkFiles(path.join(ROOT, 'client/src'), ['.css']);
for (let i = 0; i < cssFiles.length; i += 1) {
  const css = fs.readFileSync(cssFiles[i], 'utf8');
  assert.equal(css.indexOf('color-mix('), -1, 'ห้ามใช้ color-mix() เพราะไม่รองรับ Chrome 109');
  assert.equal(css.indexOf('@starting-style'), -1, 'ห้ามใช้ @starting-style');
}

// 4) ตรวจ RendererSetup.js บังคับ WebGL1Renderer และปิด shadowMap
const rendererSrc = fs.readFileSync(
  path.join(ROOT, 'client/src/scene/RendererSetup.js'),
  'utf8'
);
assert.ok(rendererSrc.indexOf('WebGL1Renderer') !== -1, 'ต้องใช้ WebGL1Renderer');
assert.ok(rendererSrc.indexOf('shadowMap.enabled = false') !== -1, 'ต้องปิดเงาเรียลไทม์');

// 5) ตรวจ dist/client build output: มี index.html, teacher.html, ฟอนต์ Local, ภาพคำถาม และไร้ CDN
const distDir = path.join(ROOT, 'dist/client');
assert.ok(fs.existsSync(path.join(distDir, 'index.html')), 'ต้องมี dist/client/index.html');
assert.ok(fs.existsSync(path.join(distDir, 'teacher.html')), 'ต้องมี dist/client/teacher.html');

const distHtmlCss = walkFiles(distDir, ['.html', '.css']);
for (let i = 0; i < distHtmlCss.length; i += 1) {
  const txt = fs.readFileSync(distHtmlCss[i], 'utf8');
  assert.equal(
    /https?:\/\/(cdn|fonts\.|unpkg|jsdelivr|cdnjs|ajax\.googleapis)/i.test(txt),
    false,
    'พบลิงก์ CDN ภายนอกใน ' + distHtmlCss[i]
  );
}

const distAssets = walkFiles(path.join(distDir, 'assets'));
assert.ok(
  distAssets.some((f) => f.includes('mitr-thai') && f.endsWith('.woff2')),
  'ต้องมีฟอนต์ภาษาไทย Mitr แบบ Local (.woff2) อยู่ใน dist/client/assets'
);
assert.ok(
  distAssets.some((f) => f.includes('questions') && f.endsWith('.svg')),
  'ต้องมีภาพประกอบคำถาม Local อยู่ใน dist/client/assets/questions'
);

// 6) ตรวจห้ามใช้ emoji ในโค้ด UI ฝั่งไคลเอนต์ (Windows 8.1 แสดงไม่สวย ต้องใช้ SVG แทน)
const emojiRe = /[\u2600-\u27BF\u{1F000}-\u{1FAFF}]/u;
const uiFiles = [
  ...walkFiles(path.join(ROOT, 'client/src'), ['.js', '.css']),
  path.join(ROOT, 'client/index.html'),
  path.join(ROOT, 'client/teacher.html'),
];
for (let i = 0; i < uiFiles.length; i += 1) {
  const txt = fs.readFileSync(uiFiles[i], 'utf8');
  assert.equal(
    emojiRe.test(txt),
    false,
    'พบ emoji ในไฟล์ UI (ต้องใช้ไอคอน SVG แทน): ' + uiFiles[i]
  );
}

// 7) ตรวจห้ามมีรหัสผ่านหน้าครูแบบ hardcode อยู่ในโค้ดเซิร์ฟเวอร์ (ต้องอ่านจาก process.env.TEACHER_PASSWORD เท่านั้น)
const serverFiles = walkFiles(path.join(ROOT, 'server'), ['.js']);
for (let i = 0; i < serverFiles.length; i += 1) {
  const txt = fs.readFileSync(serverFiles[i], 'utf8');
  assert.equal(
    txt.indexOf('DEFAULT_TEACHER_PASSWORD'),
    -1,
    'ห้ามมี DEFAULT_TEACHER_PASSWORD ในโค้ดเซิร์ฟเวอร์: ' + serverFiles[i]
  );
  assert.equal(
    /teacherPassword\s*[:=]\s*['"][^'"]+['"]/i.test(txt),
    false,
    'พบรหัสผ่านแบบ hardcode ในโค้ดเซิร์ฟเวอร์: ' + serverFiles[i]
  );
}

console.log('PASS [Compatibility & Offline LAN Audit]: Node 18, Chrome 109, Three.js 0.162.0, WebGL 1, ฟอนต์ Mitr, ไร้ CDN, ไร้ Emoji, ไร้รหัสผ่าน hardcode ผ่านครบ');
