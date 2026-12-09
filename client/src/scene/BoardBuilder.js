// สร้างฉากเกาะลูกกวาดและสนามทางคดแบบงู 4 แถว × 8 ช่อง (รวม 32 ช่อง) + จุดเริ่ม + ปราสาทเส้นชัย
// อ้างอิงโครงสร้างและพาเลตต์สีจาก mockup.js (Three.js 0.162.0, WebGL 1 friendly: merged geometry + vertex colors + ไม่มีเงาเรียลไทม์)

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  GAME_CONFIG,
  TILE_TYPE,
  getTileTypeByNumber,
} from '../../../shared/constants.js';
import { BOARD_DIMS, SNAKE_TILES } from '../../../shared/trackMath.js';
import { mergeColoredGeometries } from './GeometryUtils.js';

const TILE_PALETTE = [0xff7eb0, 0x5ccbff, 0xffc93c, 0xb58cff, 0x6fe0a0];
const TREE_COLORS = [0x4fcf7a, 0x7ee08a, 0x2fb88a, 0xff9fcb, 0xffc46b];
const FLOWER_COLORS = [0xffffff, 0xffe14d, 0xff6f91, 0xb98cff];

/**
 * เตรียมชิ้นส่วน geometry พร้อมไล่เฉดสีแนวตั้งเล็กน้อย (ตามเทคนิค mockup.js ให้ความนุ่มแบบของเล่น)
 */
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

/**
 * สร้างพื้นหลังท้องฟ้าไล่เฉดสีพาสเทล (Power-Of-Two 4×512 รองรับ WebGL 1)
 */
export function createCandySkyTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#5b7cfa');
  grad.addColorStop(0.38, '#8fd8ff');
  grad.addColorStop(0.7, '#ffe3f1');
  grad.addColorStop(1, '#fff3c9');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * สร้างดาวทอง 3 มิติเหนือปราสาทเส้นชัย (อ้างอิง mockup.js)
 */
function buildFinishStarMesh() {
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
    color: 0xffd21f,
    emissive: 0x8a5500,
    shininess: 90,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.name = 'FinishStar';
  return mesh;
}

/**
 * สร้างป้ายหน้าช่องทั้ง 32 ช่อง + ป้ายจุดเริ่ม รวมใน Texture Atlas เดียว (1024×1024 POT = 1 Draw Call!)
 */
function drawVectorStar(ctx, cx, cy, outerR, innerR) {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawTileLabelsCanvas(ctx, width, height) {
  const cols = 6;
  const cellW = 170;
  const cellH = 170;
  ctx.clearRect(0, 0, width, height);

  // วาดหน้าช่อง 1..32 ในตาราง 6×6 สี่เหลี่ยมจัตุรัส ด้วยฟอนต์ Mitr อ่านชัด
  for (let i = 0; i < GAME_CONFIG.BOARD_TILES; i += 1) {
    const n = i + 1;
    const c = i % cols;
    const r = Math.floor(i / cols);
    const cx = c * cellW + cellW * 0.5;
    const cy = r * cellH;
    const type = getTileTypeByNumber(n);
    const isWind = type === TILE_TYPE.TAILWIND;
    const isBug = type === TILE_TYPE.BUG;
    const isFinish = type === TILE_TYPE.FINISH;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    if (isFinish) {
      drawVectorStar(ctx, cx, cy + 56, 36, 16);
      ctx.lineWidth = 10;
      ctx.strokeStyle = 'rgba(72, 26, 86, 0.78)';
      ctx.stroke();
      ctx.fillStyle = '#fff9c4';
      ctx.fill();

      ctx.font = '700 30px Mitr, "Leelawadee UI", Tahoma, sans-serif';
      ctx.lineWidth = 8;
      ctx.strokeStyle = 'rgba(72, 26, 86, 0.82)';
      ctx.strokeText('เส้นชัย 32', cx, cy + 124);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('เส้นชัย 32', cx, cy + 124);
    } else if (isWind || isBug) {
      ctx.font = '700 66px Mitr, "Leelawadee UI", Arial, sans-serif';
      ctx.lineWidth = 12;
      ctx.strokeStyle = 'rgba(72, 26, 86, 0.8)';
      ctx.strokeText(String(n), cx, cy + 60);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(String(n), cx, cy + 60);

      ctx.font = '600 28px Mitr, "Leelawadee UI", Tahoma, sans-serif';
      ctx.lineWidth = 8;
      const subText = isWind ? 'ลมส่ง +2' : 'บั๊ก -1';
      ctx.strokeText(subText, cx, cy + 124);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(subText, cx, cy + 124);
    } else {
      ctx.font = '700 78px Mitr, "Leelawadee UI", Arial, sans-serif';
      ctx.lineWidth = 13;
      ctx.strokeStyle = 'rgba(72, 26, 86, 0.76)';
      ctx.strokeText(String(n), cx, cy + 88);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(String(n), cx, cy + 88);
    }
  }

  // วาดป้าย "เริ่ม" ในเซลล์ index 32
  const startCellIdx = GAME_CONFIG.BOARD_TILES;
  const sc = startCellIdx % cols;
  const sr = Math.floor(startCellIdx / cols);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.font = '700 50px Mitr, "Leelawadee UI", Tahoma, sans-serif';
  ctx.lineWidth = 11;
  ctx.strokeStyle = 'rgba(54, 24, 96, 0.84)';
  ctx.strokeText('เริ่ม', sc * cellW + cellW * 0.5, sr * cellH + cellH * 0.5);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('เริ่ม', sc * cellW + cellW * 0.5, sr * cellH + cellH * 0.5);
}

function buildTileLabelsAtlasMesh() {
  const cols = 6;
  const cellW = 170;
  const cellH = 170;

  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  drawTileLabelsCanvas(ctx, canvas.width, canvas.height);

  const atlasTex = new THREE.CanvasTexture(canvas);
  atlasTex.colorSpace = THREE.SRGBColorSpace;
  atlasTex.flipY = false;

  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    document.fonts.ready
      .then(() => {
        drawTileLabelsCanvas(ctx, canvas.width, canvas.height);
        atlasTex.needsUpdate = true;
      })
      .catch(() => {});
  }

  const startCellIdx = GAME_CONFIG.BOARD_TILES;
  const sc = startCellIdx % cols;
  const sr = Math.floor(startCellIdx / cols);

  const positions = [];
  const normals = [];
  const uvs = [];

  function pushFaceQuad(wx, wy, wz, w, d, colIdx, rowIdx) {
    const hw = w * 0.5;
    const hd = d * 0.5;
    const u0 = (colIdx * cellW + 3) / canvas.width;
    const u1 = ((colIdx + 1) * cellW - 3) / canvas.width;
    const v0 = (rowIdx * cellH + 3) / canvas.height;
    const v1 = ((rowIdx + 1) * cellH - 3) / canvas.height;

    const tl = [wx - hw, wy, wz - hd];
    const bl = [wx - hw, wy, wz + hd];
    const br = [wx + hw, wy, wz + hd];
    const tr = [wx + hw, wy, wz - hd];

    const verts = [tl, bl, br, tl, br, tr];
    const coords = [
      [u0, v0],
      [u0, v1],
      [u1, v1],
      [u0, v0],
      [u1, v1],
      [u1, v0],
    ];
    for (let k = 0; k < 6; k += 1) {
      positions.push(verts[k][0], verts[k][1], verts[k][2]);
      normals.push(0, 1, 0);
      uvs.push(coords[k][0], coords[k][1]);
    }
  }

  for (let i = 0; i < SNAKE_TILES.length; i += 1) {
    const tile = SNAKE_TILES[i];
    pushFaceQuad(tile.x, BOARD_DIMS.TILE_TOP_Y + 0.01, tile.z, 2.02, 1.84, i % cols, Math.floor(i / cols));
  }
  // ป้าย "เริ่ม" บนแท่นจุดเริ่มต้น
  pushFaceQuad(BOARD_DIMS.START_PAD_X, BOARD_DIMS.TILE_TOP_Y + 0.01, BOARD_DIMS.START_PAD_Z, 1.85, 1.65, sc, sr);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeBoundingSphere();

  const mat = new THREE.MeshBasicMaterial({
    map: atlasTex,
    transparent: true,
    alphaTest: 0.05,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geom, mat);
  mesh.name = 'SnakeTileLabelsAtlas';
  return mesh;
}

/**
 * สร้างฉากเกาะลูกกวาด 32 ช่องแบบทางงู + ปราสาทเส้นชัย + ตกแต่ง
 * คืน { group, animatedProps: { finishStar, balloons, clouds } }
 */
export function buildBoardGroup() {
  let seed = 11;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  const S1 = new THREE.SphereGeometry(1, 14, 10);
  const S2 = new THREE.SphereGeometry(1, 8, 6);
  const S3 = new THREE.OctahedronGeometry(1, 1);
  const CY = new THREE.CylinderGeometry(1, 1, 1, 12);
  const CN = new THREE.ConeGeometry(1, 1, 12);
  const BX = new THREE.BoxGeometry(1, 1, 1);
  const IC = new THREE.IcosahedronGeometry(1, 1);
  const MUSH_CAP = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const LOLLY_SWIRL = new THREE.TorusGeometry(0.32, 0.07, 6, 16);

  const staticParts = [];

  // 1) เกาะลูกกวาด 3 ชั้น (RoundedBoxGeometry ความละเอียดประหยัด triangles)
  const addIsland = (w, h, d, r, col, y) => {
    const g = new RoundedBoxGeometry(w, h, d, 2, r);
    staticParts.push(candyPart(g, col, 0, y, 0));
    g.dispose();
  };
  addIsland(30.4, 1.2, 22.4, 0.6, 0x93e06f, -0.8);
  addIsland(29.2, 1.1, 21.2, 0.5, 0xffc58a, -1.8);
  addIsland(25.2, 1.8, 17.2, 0.8, 0xd98a6a, -3.1);

  // 2) พื้นทางเดินสีครีมเชื่อมต่อ 4 แถวและโค้งรูปตัวยู 3 โค้ง
  const roadGeom = new RoundedBoxGeometry(20.8, 0.2, 2.5, 2, 0.09);
  for (let r = 0; r < BOARD_DIMS.ROWS; r += 1) {
    staticParts.push(candyPart(roadGeom, 0xfff0c4, 0, -0.1, BOARD_DIMS.ROW_Z[r]));
  }
  roadGeom.dispose();

  for (let r = 0; r < BOARD_DIMS.ROWS - 1; r += 1) {
    const cx = (r % 2 === 1 ? -1 : 1) * 10.2;
    const cz = (BOARD_DIMS.ROW_Z[r] + BOARD_DIMS.ROW_Z[r + 1]) * 0.5;
    for (let k = 0; k <= 12; k += 1) {
      const a = -Math.PI * 0.5 + (k * Math.PI) / 12;
      const side = r % 2 === 1 ? -1 : 1;
      staticParts.push(
        candyPart(
          CY,
          0xfff0c4,
          cx + side * Math.cos(a) * 2.05,
          -0.1,
          cz - Math.sin(a) * 2.05,
          1.25,
          0.19 + k * 0.0004,
          1.25
        )
      );
    }
  }

  // 3) ช่องเดินทั้ง 32 ช่อง (ช่องลมส่ง 6,13,20,27 สีฟ้า | ช่องบั๊ก 10,17,24,30 สีแดงส้ม | ช่อง 32 สีทอง)
  const tileGeom = new RoundedBoxGeometry(BOARD_DIMS.TILE_W, 0.42, BOARD_DIMS.TILE_D, 2, 0.2);
  for (let i = 0; i < SNAKE_TILES.length; i += 1) {
    const tile = SNAKE_TILES[i];
    const type = getTileTypeByNumber(tile.tileNumber);
    let col = TILE_PALETTE[i % TILE_PALETTE.length];
    if (type === TILE_TYPE.FINISH) col = 0xffd21f;
    else if (type === TILE_TYPE.TAILWIND) col = 0x18c8e8;
    else if (type === TILE_TYPE.BUG) col = 0xf4513c;
    staticParts.push(candyPart(tileGeom, col, tile.x, 0.12, tile.z));
  }
  tileGeom.dispose();

  // 4) แท่นจุดเริ่มต้น (ช่อง 0) ด้านซ้ายของช่อง 1 + ลานหญ้าหน้าแถวสำหรับยืนรอ 20-30 ตัว
  staticParts.push(
    candyPart(CY, 0x7b5cff, BOARD_DIMS.START_PAD_X, 0.12, BOARD_DIMS.START_PAD_Z, 1.25, 0.42, 1.25)
  );
  // แผ่นรองจาง ๆ หน้าแถวแรกให้ดูเหมือนจุดปล่อยตัวเป็นระเบียบ
  const startStripGeom = new RoundedBoxGeometry(24.6, 0.14, 2.35, 2, 0.2);
  staticParts.push(candyPart(startStripGeom, 0xb8f09c, 0, -0.1, 8.7));
  startStripGeom.dispose();

  // 5) ปราสาทเส้นชัยที่ช่อง 32
  const finTile = SNAKE_TILES[SNAKE_TILES.length - 1];
  const fx = finTile.x;
  const fz = finTile.z;
  for (const s of [-1, 1]) {
    staticParts.push(
      candyPart(CY, 0xfff4fb, fx + s * 1.5, 1.6, fz - 1.4, 0.55, 3.2, 0.55),
      candyPart(CN, 0xff5c8a, fx + s * 1.5, 3.8, fz - 1.4, 0.8, 1.3, 0.8),
      candyPart(S3, 0xffd93b, fx + s * 1.5, 4.55, fz - 1.4, 0.18, 0.18, 0.18)
    );
  }
  staticParts.push(
    candyPart(BX, 0xffe9f4, fx, 1.0, fz - 1.5, 2.4, 2.0, 0.6),
    candyPart(CY, 0x8a5ad6, fx, 0.55, fz - 1.18, 0.5, 1.1, 0.1)
  );

  // 6) ของตกแต่งโลกลูกกวาดแยกไว้ใน decorParts เพื่อให้ปิดได้เมื่อระบบลดคุณภาพถึงขั้นที่ 2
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

  for (let x = -13.4; x < 14; x += 2.5) {
    addTree(x + rnd(), -9.5 - rnd(), 0.9 + rnd() * 0.45, TREE_COLORS[Math.floor(rnd() * 5)]);
  }
  const sideZs = [-6, -1.5, 3, 7.5];
  for (let i = 0; i < sideZs.length; i += 1) {
    const z = sideZs[i];
    for (const s of [-1, 1]) {
      const x = s * (13.7 + rnd() * 0.4);
      if ((z + s * 7) % 2 > 0) {
        addTree(x, z + rnd(), 0.75 + rnd() * 0.3, TREE_COLORS[Math.floor(rnd() * 5)]);
      } else {
        addLollipop(x, z, 0.9, TILE_PALETTE[Math.floor(rnd() * 5)]);
      }
    }
  }
  const mushList = [
    [-13.4, 9.6, 0.95],
    [13.4, 9.5, 1.0],
    [-13.0, 0.2, 0.8],
    [13.0, -4.0, 0.85],
  ];
  for (let i = 0; i < mushList.length; i += 1) {
    addMushroom(mushList[i][0], mushList[i][1], mushList[i][2]);
  }
  for (let i = 0; i < 110; i += 1) {
    const x = -14 + rnd() * 28;
    const z = rnd() < 0.35 ? 10.1 + rnd() * 0.7 : -9.8 + rnd() * 1.4;
    decorParts.push(candyPart(S3, FLOWER_COLORS[i % 4], x, -0.1, z, 0.15, 0.11, 0.15));
  }

  const sharedVC = new THREE.MeshLambertMaterial({ vertexColors: true });
  const staticBoardMesh = new THREE.Mesh(mergeColoredGeometries(staticParts), sharedVC);
  staticBoardMesh.name = 'CandySnakeIsland';

  const staticDecorMesh = new THREE.Mesh(mergeColoredGeometries(decorParts), sharedVC);
  staticDecorMesh.name = 'CandyWorldDecorations';

  // 7) ลูกโป่งส่ายได้ และเมฆลอยได้
  const balloons = [];
  const balloonSpecs = [
    [-13.2, 5.6, -7.2, 0xff5c8a],
    [-12.0, 6.5, -8.2, 0xffd93b],
    [-4.0, 6.0, -11.0, 0x35b8ff],
    [4.0, 6.4, -11.0, 0xb57bff],
  ];
  for (let i = 0; i < balloonSpecs.length; i += 1) {
    const b = balloonSpecs[i];
    const bParts = [
      candyPart(S1, b[3], 0, 0, 0, 0.8, 1.0, 0.8),
      candyPart(CY, 0xffffff, 0, -2.0, 0, 0.025, 2.2, 0.025),
    ];
    const bMesh = new THREE.Mesh(mergeColoredGeometries(bParts), sharedVC);
    bMesh.position.set(b[0], b[1], b[2]);
    bMesh.userData.basePos = { x: b[0], y: b[1], z: b[2], phase: i * 1.35 };
    balloons.push(bMesh);
  }

  const clouds = [];
  const cloudCount = 6;
  for (let i = 0; i < cloudCount; i += 1) {
    const cx = -21 + i * (42 / (cloudCount - 1)) + rnd() * 2;
    const cy = 1.6 + rnd() * 1.8;
    const cz = -16.5 - rnd() * 1.5;
    const cParts = [];
    for (let j = 0; j < 5; j += 1) {
      cParts.push(
        candyPart(
          IC,
          0xffffff,
          j * 0.9 - 1.8,
          (j % 2) * 0.35,
          -rnd() * 0.5,
          0.8 + rnd() * 0.45,
          0.55 + rnd() * 0.3,
          0.65
        )
      );
    }
    const cMesh = new THREE.Mesh(mergeColoredGeometries(cParts), sharedVC);
    cMesh.position.set(cx, cy, cz);
    cMesh.userData.basePos = { x: cx, y: cy, z: cz, speed: 0.45 + (i % 3) * 0.15, phase: i * 0.9 };
    clouds.push(cMesh);
  }

  // 8) ดาวทองบนปราสาทเส้นชัย (หมุนและลอยเบา ๆ)
  const finishStar = buildFinishStarMesh();
  finishStar.position.set(fx, 3.35, fz - 1.4);
  finishStar.scale.setScalar(0.8);
  finishStar.userData.baseY = 3.35;

  // เก็บกวาด primitive ชั่วคราว
  S1.dispose();
  S2.dispose();
  S3.dispose();
  CY.dispose();
  CN.dispose();
  BX.dispose();
  IC.dispose();
  MUSH_CAP.dispose();
  LOLLY_SWIRL.dispose();

  const decorationsGroup = new THREE.Group();
  decorationsGroup.name = 'DecorationsGroup';
  decorationsGroup.add(staticDecorMesh);
  for (let i = 0; i < balloons.length; i += 1) decorationsGroup.add(balloons[i]);
  for (let i = 0; i < clouds.length; i += 1) decorationsGroup.add(clouds[i]);

  const group = new THREE.Group();
  group.name = 'CandySnakeBoardGroup';
  group.add(staticBoardMesh);
  group.add(buildTileLabelsAtlasMesh());
  group.add(finishStar);
  group.add(decorationsGroup);

  return {
    group,
    decorationsGroup,
    animatedProps: {
      finishStar,
      balloons,
      clouds,
    },
  };
}
