// สร้างฉาก 3D โพเดียมฉลองถ้วยรางวัล Top 3 (อ้างอิงสัดส่วนและสีจาก mockup.js view === 'podium')
// WebGL 1 friendly (Three.js 0.162.0): merged geometry + vertex colors + ไม่มีเงาเรียลไทม์ + พลุกระดาษ 1 Draw Call

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PODIUM_SLOTS } from '../../../shared/podiumLayout.js';
import { mergeColoredGeometries } from './GeometryUtils.js';

const CONFETTI_COUNT = 180;
const CONFETTI_PALETTE = [
  0xff5c8a,
  0xffd93b,
  0x35b8ff,
  0x7ed957,
  0xb57bff,
  0xff7043,
  0x24d0b5,
  0xffffff,
];
const BALLOON_COLORS = [
  0xff5c8a,
  0x35b8ff,
  0xffb020,
  0x7ed957,
  0xb57bff,
  0xff7043,
];
const TREE_COLORS = [0x4fcf7a, 0x7ee08a, 0x2fb88a, 0xff9fcb, 0xffc46b];
const FLOWER_COLORS = [0xffffff, 0xffe14d, 0xff6f91, 0xb98cff];

function candyPart(baseGeom, hexColor, x, y, z, sx, sy, sz, rx, ry, rz) {
  const g = baseGeom.index ? baseGeom.toNonIndexed() : baseGeom.clone();
  if (g.attributes.uv) g.deleteAttribute('uv');

  const mat4 = new THREE.Matrix4().compose(
    new THREE.Vector3(x || 0, y || 0, z || 0),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)),
    new THREE.Vector3(
      sx === undefined ? 1 : sx,
      sy === undefined ? 1 : sy,
      sz === undefined ? 1 : sz
    )
  );
  g.applyMatrix4(mat4);
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }

  g.computeBoundingBox();
  const bb = g.boundingBox;
  const h = Math.max(0.001, bb.max.y - bb.min.y);
  const pos = g.attributes.position;
  const c = new THREE.Color(hexColor);
  const cols = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i += 1) {
    const k = 0.78 + 0.26 * ((pos.getY(i) - bb.min.y) / h);
    cols[i * 3] = Math.min(1, c.r * k);
    cols[i * 3 + 1] = Math.min(1, c.g * k);
    cols[i * 3 + 2] = Math.min(1, c.b * k);
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

function createStarMesh(hexColor, emissiveHex) {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i += 1) {
    const a = (i * Math.PI) / 5 + Math.PI / 2;
    const r = i % 2 === 1 ? 0.45 : 1.0;
    if (i === 0) sh.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else sh.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  sh.closePath();

  const geom = new THREE.ExtrudeGeometry(sh, {
    depth: 0.3,
    bevelSize: 0.09,
    bevelThickness: 0.1,
    bevelSegments: 2,
  });
  geom.center();

  const mat = new THREE.MeshPhongMaterial({
    color: hexColor,
    emissive: emissiveHex,
    shininess: 95,
  });
  return new THREE.Mesh(geom, mat);
}

function createRankPlaqueTexture(rankNumber) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.font = '900 176px Mitr, "Leelawadee UI", Tahoma, Arial, sans-serif';
  ctx.lineWidth = 24;
  ctx.strokeStyle = '#7a3b6b';
  ctx.strokeText(String(rankNumber), 128, 134);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(rankNumber), 128, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildTrophyMesh() {
  const CY = new THREE.CylinderGeometry(1, 1, 1, 14);
  const TR = new THREE.TorusGeometry(0.32, 0.075, 8, 16, Math.PI);
  const S2 = new THREE.SphereGeometry(1, 10, 8);
  const S3 = new THREE.OctahedronGeometry(1, 0);

  const parts = [
    // ฐานถ้วยสีน้ำตาลม่วง + วงแหวนทอง
    candyPart(CY, 0x6b2f5c, 0, 0.09, 0, 0.44, 0.18, 0.44),
    candyPart(CY, 0xfbbf24, 0, 0.21, 0, 0.34, 0.08, 0.34),
    // ก้านถ้วย
    candyPart(CY, 0xffd21f, 0, 0.42, 0, 0.13, 0.36, 0.13),
    // ตัวถ้วยทรงบาน
    candyPart(new THREE.CylinderGeometry(0.46, 0.22, 0.58, 16), 0xffdf3c, 0, 0.84, 0, 1, 1, 1),
    // ขอบถ้วยด้านบน
    candyPart(new THREE.TorusGeometry(0.46, 0.06, 8, 20), 0xffe875, 0, 1.12, 0, 1, 1, 1, Math.PI * 0.5, 0, 0),
    // หูจับซ้าย-ขวา
    candyPart(TR, 0xffc815, -0.42, 0.84, 0, 0.85, 0.95, 0.85, 0, 0, Math.PI * 0.5),
    candyPart(TR, 0xffc815, 0.42, 0.84, 0, 0.85, 0.95, 0.85, 0, 0, -Math.PI * 0.5),
    // ดาวและอัญมณีกลางถ้วย
    candyPart(S2, 0xffdf3c, 0, 0.62, 0, 0.16, 0.1, 0.16),
    candyPart(S3, 0xff5c8a, 0, 0.84, 0.36, 0.12, 0.12, 0.08),
  ];

  CY.dispose();
  TR.dispose();
  S2.dispose();
  S3.dispose();

  const mat = new THREE.MeshPhongMaterial({
    vertexColors: true,
    emissive: 0x6b3d00,
    shininess: 95,
  });
  const mesh = new THREE.Mesh(mergeColoredGeometries(parts), mat);
  mesh.name = 'PodiumGoldenTrophy';
  return mesh;
}

/**
 * ระบบพลุกระดาษ 3D (Confetti) แบบ WebGL 1 ใช้เพียง 1 Draw Call (360 triangles)
 */
export class ConfettiSystem {
  constructor() {
    this.positions = new Float32Array(CONFETTI_COUNT * 18); // 180 * 6 verts * 3 coords
    this.colors = new Float32Array(CONFETTI_COUNT * 18);
    this.pieces = [];

    const tmpCol = new THREE.Color();
    for (let i = 0; i < CONFETTI_COUNT; i += 1) {
      const hex = CONFETTI_PALETTE[i % CONFETTI_PALETTE.length];
      tmpCol.set(hex);
      for (let v = 0; v < 6; v += 1) {
        const base = (i * 6 + v) * 3;
        this.colors[base] = tmpCol.r;
        this.colors[base + 1] = tmpCol.g;
        this.colors[base + 2] = tmpCol.b;
      }

      this.pieces.push({
        x: -11 + ((i * 1.37) % 22),
        y: 2 + ((i * 2.13) % 10),
        z: -4.5 + ((i * 0.91) % 6.5),
        vx: (Math.random() - 0.5) * 1.4,
        vy: -1.2 - Math.random() * 1.8,
        vz: (Math.random() - 0.5) * 0.7,
        rx: Math.random() * Math.PI * 2,
        ry: Math.random() * Math.PI * 2,
        rz: Math.random() * Math.PI * 2,
        vrx: (Math.random() - 0.5) * 6.5,
        vry: (Math.random() - 0.5) * 6.5,
        vrz: (Math.random() - 0.5) * 6.5,
        hw: 0.08 + (i % 3) * 0.025,
        hh: 0.14 + (i % 4) * 0.03,
        phase: (i * 0.73) % (Math.PI * 2),
      });
    }

    this.geom = new THREE.BufferGeometry();
    this.geom.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geom.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.Mesh(this.geom, mat);
    this.mesh.name = 'PodiumConfetti';
    this.mesh.frustumCulled = false;

    this._syncGeometry();
  }

  triggerBurst() {
    const origins = [-4.6, 0, 4.6];
    for (let i = 0; i < this.pieces.length; i += 1) {
      const p = this.pieces[i];
      if (i < 108) {
        // 108 ชิ้นพุ่งกระจายขึ้นทันทีจากซ้าย-กลาง-ขวา
        const ox = origins[i % origins.length];
        const ang = Math.random() * Math.PI * 2;
        const spread = 1.0 + Math.random() * 4.4;
        p.x = ox + Math.cos(ang) * 0.7;
        p.y = 2.6 + Math.random() * 2.2;
        p.z = -1.2 + Math.sin(ang) * 0.9;
        p.vx = Math.cos(ang) * spread;
        p.vy = 5.4 + Math.random() * 5.2;
        p.vz = Math.sin(ang) * (spread * 0.55);
      } else {
        // ที่เหลือโปรยปรายเต็มฉากทันทีไม่รอกลุ่มแรกตก
        p.x = -11.5 + Math.random() * 23;
        p.y = 4.2 + Math.random() * 7.5;
        p.z = -4.8 + Math.random() * 6.8;
        p.vx = (Math.random() - 0.5) * 1.6;
        p.vy = -1.2 - Math.random() * 2.0;
        p.vz = (Math.random() - 0.5) * 0.8;
      }
    }
    this._syncGeometry();
  }

  update(dt, elapsedTime) {
    const t = elapsedTime || 0;
    for (let i = 0; i < this.pieces.length; i += 1) {
      const p = this.pieces[i];
      p.vy -= 6.2 * dt;
      if (p.vy < -3.6) p.vy = -3.6;

      const drag = Math.max(0, 1 - 1.15 * dt);
      p.vx *= drag;
      p.vz *= drag;

      p.x += (p.vx + Math.sin(t * 3.4 + p.phase) * 0.95) * dt;
      p.y += p.vy * dt;
      p.z += (p.vz + Math.cos(t * 2.8 + p.phase) * 0.55) * dt;

      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      p.rz += p.vrz * dt;

      if (p.y < -1.1) {
        p.x = -11.8 + Math.random() * 23.6;
        p.y = 9.8 + Math.random() * 3.2;
        p.z = -5.0 + Math.random() * 7.0;
        p.vx = (Math.random() - 0.5) * 1.4;
        p.vy = -1.5 - Math.random() * 2.2;
        p.vz = (Math.random() - 0.5) * 0.75;
      }
    }
    this._syncGeometry();
  }

  _syncGeometry() {
    const pos = this.positions;
    for (let i = 0; i < this.pieces.length; i += 1) {
      const p = this.pieces[i];
      const cx = Math.cos(p.rx);
      const sx = Math.sin(p.rx);
      const cy = Math.cos(p.ry);
      const sy = Math.sin(p.ry);
      const cz = Math.cos(p.rz);
      const sz = Math.sin(p.rz);

      // แปลงแกน X และ Y ของแผ่นกระดาษด้วยมุมหมุน Euler (XYZ) โดยไม่สร้างออบเจ็กต์เพิ่มในแต่ละเฟรม
      const ux = cy * cz * p.hw;
      const uy = (sx * sy * cz + cx * sz) * p.hw;
      const uz = (-cx * sy * cz + sx * sz) * p.hw;

      const vx = -cy * sz * p.hh;
      const vy = (-sx * sy * sz + cx * cz) * p.hh;
      const vz = (cx * sy * sz + sx * cz) * p.hh;

      const p0x = p.x - ux - vx;
      const p0y = p.y - uy - vy;
      const p0z = p.z - uz - vz;

      const p1x = p.x + ux - vx;
      const p1y = p.y + uy - vy;
      const p1z = p.z + uz - vz;

      const p2x = p.x + ux + vx;
      const p2y = p.y + uy + vy;
      const p2z = p.z + uz + vz;

      const p3x = p.x - ux + vx;
      const p3y = p.y - uy + vy;
      const p3z = p.z - uz + vz;

      const o = i * 18;
      // สามเหลี่ยมที่ 1: p0, p1, p2
      pos[o] = p0x;
      pos[o + 1] = p0y;
      pos[o + 2] = p0z;
      pos[o + 3] = p1x;
      pos[o + 4] = p1y;
      pos[o + 5] = p1z;
      pos[o + 6] = p2x;
      pos[o + 7] = p2y;
      pos[o + 8] = p2z;
      // สามเหลี่ยมที่ 2: p0, p2, p3
      pos[o + 9] = p0x;
      pos[o + 10] = p0y;
      pos[o + 11] = p0z;
      pos[o + 12] = p2x;
      pos[o + 13] = p2y;
      pos[o + 14] = p2z;
      pos[o + 15] = p3x;
      pos[o + 16] = p3y;
      pos[o + 17] = p3z;
    }
    this.geom.attributes.position.needsUpdate = true;
  }
}

/**
 * สร้างกลุ่มฉาก 3D โพเดียมฉลอง Top 3 พร้อมถ้วยรางวัล ลูกโป่ง เมฆ และพลุกระดาษ
 */
export function buildPodiumGroup() {
  const root = new THREE.Group();
  root.name = 'CandyPodiumWorld';

  let seed = 43;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  const S1 = new THREE.SphereGeometry(1, 12, 9);
  const S2 = new THREE.SphereGeometry(1, 8, 6);
  const S3 = new THREE.OctahedronGeometry(1, 1);
  const CY = new THREE.CylinderGeometry(1, 1, 1, 12);
  const IC = new THREE.IcosahedronGeometry(1, 1);
  const MUSH_CAP = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const LOLLY_SWIRL = new THREE.TorusGeometry(0.32, 0.07, 8, 18);

  const staticParts = [];

  // 1) เกาะลูกกวาดชั้นหญ้า + คาราเมล + ดิน
  const islandSpecs = [
    [26, 1.1, 12, 0.5, 0x93e06f, -0.8],
    [24, 1.1, 12, 0.5, 0xffc58a, -1.8],
    [21, 1.2, 10, 0.6, 0xd98a6a, -2.85],
  ];
  for (let i = 0; i < islandSpecs.length; i += 1) {
    const [w, h, d, r, col, y] = islandSpecs[i];
    const g = new RoundedBoxGeometry(w, h, d, 3, r);
    staticParts.push(candyPart(g, col, 0, y, 0));
    g.dispose();
  }

  // 2) แท่นรางวัล 1 (ทองกลาง), 2 (เงินซ้าย), 3 (ทองแดงขวา)
  for (let i = 0; i < PODIUM_SLOTS.length; i += 1) {
    const slot = PODIUM_SLOTS[i];
    const pedGeom = new RoundedBoxGeometry(slot.width, slot.height, slot.depth, 3, 0.25);
    staticParts.push(candyPart(pedGeom, slot.color, slot.x, slot.height * 0.5 - 0.25, 0));
    pedGeom.dispose();

    const plaqueTex = createRankPlaqueTexture(slot.place);
    const plaqueH = Math.min(2.1, slot.height * 0.82);
    const plaqueMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, plaqueH),
      new THREE.MeshBasicMaterial({ map: plaqueTex, transparent: true })
    );
    plaqueMesh.position.set(slot.x, slot.height * 0.5 - 0.25, 1.52);
    root.add(plaqueMesh);
  }

  // แท่นวางถ้วยรางวัลเล็กด้านหน้าแท่นที่ 1
  staticParts.push(candyPart(CY, 0xfff4fb, 0, -0.22, 3.65, 0.92, 0.16, 0.92));
  staticParts.push(candyPart(CY, 0xff5c8a, 0, -0.1, 3.65, 0.78, 0.12, 0.78));

  const sharedVC = new THREE.MeshLambertMaterial({ vertexColors: true });
  const staticPodiumMesh = new THREE.Mesh(mergeColoredGeometries(staticParts), sharedVC);
  staticPodiumMesh.name = 'PodiumPedestals';
  root.add(staticPodiumMesh);

  // 3) ถ้วยรางวัลสีทอง 3D หน้าแท่นอันดับ 1 + ดาวทองหมุนเหนือโพเดียม
  const trophyMesh = buildTrophyMesh();
  trophyMesh.position.set(0, -0.04, 3.65);
  trophyMesh.userData.baseY = -0.04;
  root.add(trophyMesh);

  const starMesh = createStarMesh(0xffd21f, 0x8a5500);
  starMesh.position.set(0, 8.6, -1.8);
  starMesh.scale.setScalar(0.9);
  starMesh.userData.baseY = 8.6;
  root.add(starMesh);

  // 4) ของตกแต่งรอบข้างใน decorationsGroup (ปิดได้ตามลำดับลดคุณภาพขั้น 2)
  const decorationsGroup = new THREE.Group();
  decorationsGroup.name = 'PodiumDecorations';

  const decorParts = [];
  const addTree = (x, z, k, col) => {
    decorParts.push(
      candyPart(CY, 0xa8653f, x, 0.45 * k, z, 0.17 * k, 1.0 * k, 0.17 * k),
      candyPart(S2, col, x, 1.35 * k, z, 0.78 * k, 0.72 * k, 0.78 * k),
      candyPart(S2, col, x + 0.4 * k, 1.0 * k, z + 0.15, 0.45 * k, 0.42 * k, 0.45 * k),
      candyPart(S2, col, x - 0.38 * k, 1.05 * k, z + 0.1, 0.45 * k, 0.45 * k, 0.45 * k)
    );
  };
  const addMushroom = (x, z, k) => {
    decorParts.push(
      candyPart(CY, 0xfff1da, x, 0.25 * k, z, 0.18 * k, 0.55 * k, 0.18 * k),
      candyPart(MUSH_CAP, 0xff5470, x, 0.45 * k, z, 0.55 * k, 0.45 * k, 0.55 * k)
    );
    for (let j = 0; j < 5; j += 1) {
      const a = j * 1.26;
      decorParts.push(
        candyPart(
          S3,
          0xffffff,
          x + Math.cos(a) * 0.34 * k,
          0.76 * k,
          z + Math.sin(a) * 0.34 * k,
          0.09 * k,
          0.05 * k,
          0.09 * k
        )
      );
    }
  };
  const addLollipop = (x, z, k, col) => {
    decorParts.push(
      candyPart(CY, 0xffffff, x, 0.8 * k, z, 0.07 * k, 1.7 * k, 0.07 * k),
      candyPart(S1, col, x, 1.9 * k, z, 0.55 * k, 0.55 * k, 0.2 * k),
      candyPart(LOLLY_SWIRL, 0xffffff, x, 1.9 * k, z + 0.17 * k, k, k, k)
    );
  };

  for (const s of [-1, 1]) {
    addLollipop(s * 9.0, -1.0, 1.65, s < 0 ? 0xff5c8a : 0x35b8ff);
    addTree(s * 11.0, -3.0, 1.75, TREE_COLORS[s < 0 ? 0 : 1]);
    addMushroom(s * 7.5, 3.0, 1.35);
  }
  for (let i = 0; i < 42; i += 1) {
    const x = -11.5 + rnd() * 23;
    const z = rnd() < 0.5 ? 3.5 + rnd() * 1.8 : -4.8 + rnd() * 1.5;
    if (Math.abs(x) < 1.6 && z > 2.4) continue; // เว้นพื้นที่รอบถ้วยรางวัล
    decorParts.push(candyPart(S3, FLOWER_COLORS[i % FLOWER_COLORS.length], x, -0.18, z, 0.15, 0.11, 0.15));
  }

  const staticDecorMesh = new THREE.Mesh(mergeColoredGeometries(decorParts), sharedVC);
  decorationsGroup.add(staticDecorMesh);

  // ลูกโป่งส่าย 6 ลูก (ฝั่งละ 3 ลูก)
  const balloons = [];
  for (const s of [-1, 1]) {
    for (let j = 0; j < 3; j += 1) {
      const bx = s * (7.5 + j * 1.3);
      const by = 6.0 + (j % 2);
      const bz = -3.0;
      const bCol = BALLOON_COLORS[j + (s > 0 ? 3 : 0)];
      const bParts = [
        candyPart(S1, bCol, 0, 0, 0, 0.75, 0.95, 0.75),
        candyPart(CY, 0xffffff, 0, -2.0, 0, 0.025, 2.2, 0.025),
      ];
      const bMesh = new THREE.Mesh(mergeColoredGeometries(bParts), sharedVC);
      bMesh.position.set(bx, by, bz);
      bMesh.userData.basePos = { x: bx, y: by, z: bz, phase: (s < 0 ? 0 : 1.7) + j * 1.1 };
      decorationsGroup.add(bMesh);
      balloons.push(bMesh);
    }
  }

  // เมฆลอยนุ่มนวลฉากหลัง
  const clouds = [];
  const cloudCount = 6;
  for (let i = 0; i < cloudCount; i += 1) {
    const cx = -16 + i * (32 / (cloudCount - 1)) + rnd() * 1.5;
    const cy = 1.2 + rnd() * 2.1;
    const cz = -9.5 - rnd() * 1.2;
    const cParts = [];
    for (let j = 0; j < 5; j += 1) {
      cParts.push(
        candyPart(
          IC,
          0xffffff,
          j * 0.9 - 1.8,
          (j % 2) * 0.35,
          -rnd() * 0.4,
          0.8 + rnd() * 0.45,
          0.55 + rnd() * 0.3,
          0.7
        )
      );
    }
    const cloudMesh = new THREE.Mesh(mergeColoredGeometries(cParts), sharedVC);
    cloudMesh.position.set(cx, cy, cz);
    cloudMesh.userData.basePos = {
      x: cx,
      y: cy,
      z: cz,
      speed: 0.24 + (i % 3) * 0.08,
      phase: i * 1.2,
    };
    decorationsGroup.add(cloudMesh);
    clouds.push(cloudMesh);
  }

  root.add(decorationsGroup);

  // 5) ระบบพลุกระดาษสี 3D (1 Draw Call)
  const confetti = new ConfettiSystem();
  root.add(confetti.mesh);

  S1.dispose();
  S2.dispose();
  S3.dispose();
  CY.dispose();
  IC.dispose();
  MUSH_CAP.dispose();
  LOLLY_SWIRL.dispose();

  return {
    group: root,
    decorationsGroup,
    confetti,
    animatedProps: {
      star: starMesh,
      trophy: trophyMesh,
      balloons,
      clouds,
    },
  };
}
