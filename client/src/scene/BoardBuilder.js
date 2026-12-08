// สร้างโต๊ะทดลองและสนามแข่ง 12 ช่อง 3 ลู่ สไตล์ของเล่น Low-poly สีสด
// รวม geometry เป็นเมชน้อยชิ้น (≈ 5 draw calls) ไม่มีของบังลู่ ไม่มีเงาเรียลไทม์

import * as THREE from 'three';
import {
  GAME_CONFIG,
  TILE_TYPE,
  getTileTypeByNumber,
} from '../../../shared/constants.js';
import {
  TRACK_DIMS,
  TRACK_PERIMETER,
  TILE_ARC_LENGTH,
  sampleTrackPoint,
  getTileCenterS,
  getTileSRange,
} from '../../../shared/trackMath.js';
import {
  prepareColoredGeometry,
  mergeColoredGeometries,
  makeTransform,
  createColoredQuad,
} from './GeometryUtils.js';

// พาเลตต์สีของเล่นสดใสสำหรับ 3 ลู่ (แยกสีลู่ชัดเจน และสลับโทนอ่อน-เข้มระหว่างช่องคี่/คู่)
const LANE_COLORS_EVEN = ['#dff7f2', '#fff7db', '#e6f0ff'];
const LANE_COLORS_ODD = ['#c7eee6', '#ffecad', '#cfe0ff'];

/**
 * สร้างแผ่นแถบตามโค้งของสนามระหว่าง [s0, s1] และรัศมี [r0, r1]
 */
function addTrackRibbon(parts, s0, s1, r0, r1, yTop, yBottom, segments, topColor, sideColor) {
  const step = (s1 - s0) / segments;
  for (let i = 0; i < segments; i += 1) {
    const sa = s0 + step * i;
    const sb = s0 + step * (i + 1);
    const aIn = sampleTrackPoint(sa, r0);
    const aOut = sampleTrackPoint(sa, r1);
    const bIn = sampleTrackPoint(sb, r0);
    const bOut = sampleTrackPoint(sb, r1);

    // หน้าด้านบน (winding ทวนเข็มเมื่อมองจาก +Y -> normal ชี้ขึ้น +Y)
    parts.push(
      createColoredQuad(
        [aIn.x, yTop, aIn.z],
        [aOut.x, yTop, aOut.z],
        [bOut.x, yTop, bOut.z],
        [bIn.x, yTop, bIn.z],
        topColor
      )
    );

    if (yBottom !== null && sideColor) {
      // ขอบด้านนอก (normal ชี้ออกด้านนอก)
      parts.push(
        createColoredQuad(
          [aOut.x, yTop, aOut.z],
          [aOut.x, yBottom, aOut.z],
          [bOut.x, yBottom, bOut.z],
          [bOut.x, yTop, bOut.z],
          sideColor
        )
      );
      // ขอบด้านใน (normal ชี้เข้าเกาะกลาง)
      parts.push(
        createColoredQuad(
          [bIn.x, yTop, bIn.z],
          [bIn.x, yBottom, bIn.z],
          [aIn.x, yBottom, aIn.z],
          [aIn.x, yTop, aIn.z],
          sideColor
        )
      );
    }
  }
}

/**
 * สร้างลวดลายแบนบนช่องพิเศษ (ไม่นูนสูง จึงไม่บังลู่และไม่ชนหุ่น)
 */
function addSpecialTileDecals(parts, tileNumber, tileType, startS, endS) {
  const yDecal = TRACK_DIMS.TRACK_TOP_Y + 0.012;
  const tileLen = endS - startS;

  if (tileType === TILE_TYPE.START) {
    // ตารางหมากรุกจุดเริ่มต้น/เส้นชัยพาดทั้ง 3 ลู่
    const rowsAlong = 4;
    const colsAcross = 12;
    const rMin = -2.95;
    const rMax = 2.95;
    const rStep = (rMax - rMin) / colsAcross;
    const sStart = startS + tileLen * 0.36;
    const sSpan = tileLen * 0.28;
    const sStep = sSpan / rowsAlong;

    for (let r = 0; r < rowsAlong; r += 1) {
      for (let c = 0; c < colsAcross; c += 1) {
        const isDark = (r + c) % 2 === 0;
        addTrackRibbon(
          parts,
          sStart + r * sStep,
          sStart + (r + 1) * sStep,
          rMin + c * rStep,
          rMin + (c + 1) * rStep,
          yDecal,
          null,
          1,
          isDark ? '#1e293b' : '#ffffff',
          null
        );
      }
    }
    // แถบแดงขอบเส้นเริ่ม
    addTrackRibbon(parts, sStart - 0.14, sStart, rMin, rMax, yDecal + 0.002, null, 2, '#ef4444', null);
    addTrackRibbon(parts, sStart + sSpan, sStart + sSpan + 0.14, rMin, rMax, yDecal + 0.002, null, 2, '#ef4444', null);
    return;
  }

  if (tileType === TILE_TYPE.TAILWIND) {
    // ลูกศรลมส่ง (>> สีขาว-เหลือง) ในแต่ละลู่ทั้ง 3 ลู่
    for (let lane = 0; lane < GAME_CONFIG.LANE_COUNT; lane += 1) {
      const rCenter = TRACK_DIMS.LANE_OFFSETS[lane];
      for (let k = 0; k < 2; k += 1) {
        const sc = startS + tileLen * (k === 0 ? 0.34 : 0.64);
        const sBack = sc - 0.42;
        const sTip = sc + 0.38;
        const sInner = sc - 0.04;
        const w = 0.56;
        const pLeftBack = sampleTrackPoint(sBack, rCenter - w);
        const pLeftBackInner = sampleTrackPoint(sBack, rCenter - w * 0.48);
        const pRightBack = sampleTrackPoint(sBack, rCenter + w);
        const pRightBackInner = sampleTrackPoint(sBack, rCenter + w * 0.48);
        const pTip = sampleTrackPoint(sTip, rCenter);
        const pMidInner = sampleTrackPoint(sInner, rCenter);
        const col = k === 0 ? '#fef08a' : '#ffffff';

        // ปีกซ้ายลูกศร (normal ชี้ขึ้น +Y)
        parts.push(
          createColoredQuad(
            [pLeftBack.x, yDecal, pLeftBack.z],
            [pLeftBackInner.x, yDecal, pLeftBackInner.z],
            [pMidInner.x, yDecal, pMidInner.z],
            [pTip.x, yDecal, pTip.z],
            col
          )
        );
        // ปีกขวาลูกศร (normal ชี้ขึ้น +Y)
        parts.push(
          createColoredQuad(
            [pMidInner.x, yDecal, pMidInner.z],
            [pRightBackInner.x, yDecal, pRightBackInner.z],
            [pRightBack.x, yDecal, pRightBack.z],
            [pTip.x, yDecal, pTip.z],
            col
          )
        );
      }
    }
    return;
  }

  if (tileType === TILE_TYPE.MALFUNCTION) {
    // แถบเตือนขัดข้องสีเข้มสลับส้มบนขอบหัว-ท้ายของช่อง
    const rMin = -2.92;
    const rMax = 2.92;
    for (let k = 0; k < 2; k += 1) {
      const sa = k === 0 ? startS + 0.25 : endS - 0.65;
      const sb = sa + 0.4;
      for (let stripe = 0; stripe < 6; stripe += 1) {
        const ra = rMin + (stripe * (rMax - rMin)) / 6;
        const rb = ra + (rMax - rMin) / 12;
        addTrackRibbon(parts, sa, sb, ra, rb, yDecal, null, 1, '#451a03', null);
      }
    }
    // กากบาท/เครื่องหมายเตือนเล็กตรงกลางแต่ละลู่
    for (let lane = 0; lane < GAME_CONFIG.LANE_COUNT; lane += 1) {
      const rCenter = TRACK_DIMS.LANE_OFFSETS[lane];
      const sc = (startS + endS) * 0.5;
      addTrackRibbon(parts, sc - 0.28, sc + 0.28, rCenter - 0.14, rCenter + 0.14, yDecal, null, 1, '#fef3c7', null);
      addTrackRibbon(parts, sc - 0.14, sc + 0.14, rCenter - 0.34, rCenter + 0.34, yDecal, null, 1, '#fef3c7', null);
    }
  }
}

/**
 * สร้างแผ่นรองตัด/พื้นโต๊ะทดลองด้วย CanvasTexture ขนาด Power-Of-Two (512x512) รองรับ WebGL 1
 */
function createLabMatTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // พื้นแผ่นรองตัดสีฟ้าอมเขียวมินต์สดใส
  ctx.fillStyle = '#bfe7ee';
  ctx.fillRect(0, 0, 512, 512);

  // ตารางกริดย่อย
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 512; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // ตารางกริดหลัก
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // กรอบขอบแผ่นรองตัด
  ctx.strokeStyle = '#3898ab';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 492);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 1;
  return tex;
}

/**
 * สร้างป้ายกลางสนาม (512x256 POT) แสดงชื่อเกมและทิศทางการวิ่งแบบแบนสนิทไม่บังลู่
 */
function createCenterLogoTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  // แผ่นวงจรสีกรมท่าสดใส
  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(0, 0, 512, 256);

  // ลายเส้นวงจรไฟฟ้าประดับ
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, 488, 232);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 3;
  const lines = [
    [30, 50, 100, 50, 120, 70],
    [482, 50, 412, 50, 392, 70],
    [30, 206, 110, 206, 130, 186],
    [482, 206, 402, 206, 382, 186],
  ];
  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i];
    ctx.beginPath();
    ctx.moveTo(l[0], l[1]);
    ctx.lineTo(l[2], l[3]);
    ctx.lineTo(l[4], l[5]);
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 42px Kanit, "Leelawadee UI", Tahoma, sans-serif';
  ctx.fillText('ROBO-LOOP', 256, 86);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 28px Kanit, "Leelawadee UI", Tahoma, sans-serif';
  ctx.fillText('SPEEDWAY', 256, 128);

  ctx.fillStyle = '#e0f2fe';
  ctx.font = '600 22px Kanit, "Leelawadee UI", Tahoma, sans-serif';
  ctx.fillText('สนามหุ่นยนต์วิทยาการคำนวณ  •  วิ่งทวนเข็มนาฬิกา ↺', 256, 182);

  // แถบอธิบายสัญลักษณ์สั้น ๆ
  ctx.fillStyle = '#22d3ee';
  ctx.font = 'bold 18px Kanit, "Leelawadee UI", Tahoma, sans-serif';
  ctx.fillText('ช่อง 3, 9 ลมส่ง (+2)', 150, 218);

  ctx.fillStyle = '#fb923c';
  ctx.fillText('ช่อง 5, 11 ขัดข้อง (-1)', 362, 218);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * สร้างแผ่นป้ายหมายเลขช่อง 1–12 ด้วย Texture Atlas เดียว (1024x512 POT -> 1 draw call สำหรับทั้ง 12 ป้าย)
 */
function buildTilePlaquesMesh() {
  const cols = 4;
  const rows = 3;
  const cellW = 256;
  const cellH = 170;

  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let tileNum = 1; tileNum <= 12; tileNum += 1) {
    const idx = tileNum - 1;
    const c = idx % cols;
    const r = Math.floor(idx / cols);
    const x0 = c * cellW;
    const y0 = r * cellH;
    const type = getTileTypeByNumber(tileNum);

    let bg = '#ffffff';
    let border = '#334155';
    let textColor = '#0f172a';
    let subText = 'ช่องปกติ';

    if (type === TILE_TYPE.START) {
      bg = '#ef4444';
      border = '#7f1d1d';
      textColor = '#ffffff';
      subText = 'เริ่ม / เส้นชัย';
    } else if (type === TILE_TYPE.TAILWIND) {
      bg = '#06b6d4';
      border = '#155e75';
      textColor = '#ffffff';
      subText = 'ลมส่ง +2';
    } else if (type === TILE_TYPE.MALFUNCTION) {
      bg = '#f97316';
      border = '#7c2d12';
      textColor = '#ffffff';
      subText = 'ขัดข้อง -1';
    }

    // วาดป้ายขอบมน (ไม่พึ่ง ctx.roundRect เพื่อความเข้ากันได้สูงสุด)
    const pad = 12;
    const x = x0 + pad;
    const y = y0 + pad;
    const w = cellW - pad * 2;
    const h = cellH - pad * 2;
    const rad = 24;
    ctx.fillStyle = bg;
    ctx.strokeStyle = border;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textColor;
    ctx.font = '700 68px Kanit, "Leelawadee UI", Tahoma, sans-serif';
    ctx.fillText(String(tileNum), x0 + cellW * 0.5, y0 + cellH * 0.38);

    ctx.font = '700 32px Kanit, "Leelawadee UI", Tahoma, sans-serif';
    ctx.fillText(subText, x0 + cellW * 0.5, y0 + cellH * 0.77);
  }

  const atlasTex = new THREE.CanvasTexture(canvas);
  atlasTex.colorSpace = THREE.SRGBColorSpace;
  atlasTex.flipY = false;

  // รวมแผ่นสี่เหลี่ยม 12 ป้ายไว้ใน BufferGeometry เดียว
  const positions = [];
  const normals = [];
  const uvs = [];

  const plaqueW = 2.35;
  const plaqueH = 1.48;

  for (let tileNum = 1; tileNum <= 12; tileNum += 1) {
    const centerS = getTileCenterS(tileNum);
    // วางป้ายไว้นอกขอบสนาม (radialOffset = +4.42) พ้นขอบราง (+3.28) ทุกรอบด้านไม่ตัดขอบและไม่บังลู่
    const pt = sampleTrackPoint(centerS, 4.42);

    // วางป้ายเอียงหันหากล้องเล็กน้อยแต่เตี้ยมาก และลอยเหนือขอบรางด้านหลัง
    const halfW = plaqueW * 0.5;
    const halfH = plaqueH * 0.5;
    const yFront = 0.24;
    const yBack = 0.52;

    // จุด 4 มุม (บนซ้าย, บนขวา, ล่างขวา, ล่างซ้าย)
    const tl = [pt.x - halfW, yBack, pt.z - halfH];
    const tr = [pt.x + halfW, yBack, pt.z - halfH];
    const br = [pt.x + halfW, yFront, pt.z + halfH];
    const bl = [pt.x - halfW, yFront, pt.z + halfH];

    const idx = tileNum - 1;
    const c = idx % cols;
    const r = Math.floor(idx / cols);
    const u0 = (c * cellW + 4) / canvas.width;
    const u1 = ((c + 1) * cellW - 4) / canvas.width;
    const v0 = (r * cellH + 4) / canvas.height;
    const v1 = ((r + 1) * cellH - 4) / canvas.height;

    // สามเหลี่ยม 1: tl, bl, br | สามเหลี่ยม 2: tl, br, tr (winding ชี้ขึ้น +Y)
    const verts = [tl, bl, br, tl, br, tr];
    const uvCoords = [
      [u0, v0],
      [u0, v1],
      [u1, v1],
      [u0, v0],
      [u1, v1],
      [u1, v0],
    ];

    for (let i = 0; i < 6; i += 1) {
      positions.push(verts[i][0], verts[i][1], verts[i][2]);
      normals.push(0, 0.99, 0.12);
      uvs.push(uvCoords[i][0], uvCoords[i][1]);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeBoundingSphere();

  const mat = new THREE.MeshBasicMaterial({
    map: atlasTex,
    transparent: true,
    alphaTest: 0.2,
  });

  const mesh = new THREE.Mesh(geom, mat);
  mesh.name = 'TilePlaques';
  return mesh;
}

/**
 * สร้างโต๊ะทดลองและอุปกรณ์ตกแต่งเตี้ย ๆ รอบนอก (ไม่บังลู่) รวมเป็น 1 Mesh
 */
function buildLabWorkbenchMesh() {
  const parts = [];

  // ท็อปโต๊ะไม้สีอบอุ่น
  parts.push(
    prepareColoredGeometry(
      new THREE.BoxGeometry(48, 1.4, 31),
      '#eccda5',
      makeTransform(0, -0.74, 0)
    )
  );
  // ขอบไม้ด้านหน้า-ด้านข้าง
  parts.push(
    prepareColoredGeometry(
      new THREE.BoxGeometry(48.6, 0.55, 0.6),
      '#c59363',
      makeTransform(0, -0.28, 15.5)
    )
  );
  parts.push(
    prepareColoredGeometry(
      new THREE.BoxGeometry(48.6, 0.55, 0.6),
      '#c59363',
      makeTransform(0, -0.28, -15.5)
    )
  );

  // แผ่นฐานกลางสนาม (เกาะกลาง) เตี้ยไม่เกิน 0.22 เพื่อไม่บังลู่ด้านหลัง
  parts.push(
    prepareColoredGeometry(
      new THREE.BoxGeometry(13.2, 0.16, 6.8),
      '#284b63',
      makeTransform(0, 0.08, 0)
    )
  );
  // หมุดยึด 4 มุมบนเกาะกลาง
  const boltPos = [
    [-6.1, -2.9],
    [6.1, -2.9],
    [-6.1, 2.9],
    [6.1, 2.9],
  ];
  for (let i = 0; i < boltPos.length; i += 1) {
    parts.push(
      prepareColoredGeometry(
        new THREE.CylinderGeometry(0.28, 0.28, 0.22, 6),
        '#fbbf24',
        makeTransform(boltPos[i][0], 0.11, boltPos[i][1])
      )
    );
  }

  // ไม้บรรทัดสีเหลืองวางแบนริมขอบโต๊ะด้านหน้า (height 0.10, นอกสนาม)
  parts.push(
    prepareColoredGeometry(
      new THREE.BoxGeometry(16, 0.1, 1.05),
      '#facc15',
      makeTransform(0, 0.05, 13.6)
    )
  );
  for (let x = -7; x <= 7; x += 1) {
    parts.push(
      prepareColoredGeometry(
        new THREE.BoxGeometry(0.08, 0.12, x % 2 === 0 ? 0.45 : 0.28),
        '#713f12',
        makeTransform(x, 0.06, 13.32)
      )
    );
  }

  // บล็อกของเล่น/แบตเตอรี่ทดลองเตี้ย ๆ มุมโต๊ะ 4 มุม (ไกลจากสนาม, height <= 0.6)
  // มุมซ้ายล่าง: กล่องแบตเตอรี่ AA ของเล่นวางนอน
  parts.push(
    prepareColoredGeometry(
      new THREE.CylinderGeometry(0.45, 0.45, 2.4, 10),
      '#3b82f6',
      makeTransform(-18.6, 0.45, 11.4, 0, 0.2, Math.PI * 0.5)
    )
  );
  parts.push(
    prepareColoredGeometry(
      new THREE.CylinderGeometry(0.46, 0.46, 0.55, 10),
      '#f59e0b',
      makeTransform(-17.5, 0.45, 11.18, 0, 0.2, Math.PI * 0.5)
    )
  );

  // มุมขวาล่าง: ดินสอไม้สีสดวางนอน
  parts.push(
    prepareColoredGeometry(
      new THREE.CylinderGeometry(0.22, 0.22, 5.2, 6),
      '#fb7185',
      makeTransform(17.5, 0.22, 12.2, 0, -0.35, Math.PI * 0.5)
    )
  );
  parts.push(
    prepareColoredGeometry(
      new THREE.ConeGeometry(0.22, 0.75, 6),
      '#fde68a',
      makeTransform(14.8, 0.22, 11.2, 0, -0.35, Math.PI * 0.5)
    )
  );

  // มุมซ้ายบน: เฟืองของเล่นวางแบน + บล็อกตัวต่อสีสด
  const gearCorners = [
    [-19.2, -10.8, '#22c55e'],
    [-16.8, -12.1, '#a855f7'],
    [18.8, -11.2, '#f97316'],
    [16.2, -12.4, '#06b6d4'],
  ];
  for (let i = 0; i < gearCorners.length; i += 1) {
    const gc = gearCorners[i];
    parts.push(
      prepareColoredGeometry(
        new THREE.CylinderGeometry(1.05, 1.05, 0.26, 8),
        gc[2],
        makeTransform(gc[0], 0.13, gc[1])
      )
    );
    parts.push(
      prepareColoredGeometry(
        new THREE.CylinderGeometry(0.36, 0.36, 0.3, 8),
        '#ffffff',
        makeTransform(gc[0], 0.15, gc[1])
      )
    );
  }

  // โน้ตสีพาสเทลแปะมุมโต๊ะ
  parts.push(
    prepareColoredGeometry(
      new THREE.BoxGeometry(3.2, 0.04, 3.0),
      '#fef08a',
      makeTransform(-19.5, 0.02, 5.8, 0, 0.14, 0)
    )
  );
  parts.push(
    prepareColoredGeometry(
      new THREE.BoxGeometry(3.0, 0.04, 2.8),
      '#fbcfe8',
      makeTransform(19.6, 0.02, 5.2, 0, -0.18, 0)
    )
  );

  const merged = mergeColoredGeometries(parts);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(merged, mat);
  mesh.name = 'LabWorkbench';
  return mesh;
}

/**
 * สร้างโครงสนาม 12 ช่อง 3 ลู่ + ขอบสนาม + เส้นแบ่งลู่ + ลวดลายช่องพิเศษ รวมเป็น 1 Mesh
 */
function buildSpeedwayTrackMesh() {
  const parts = [];
  const yTop = TRACK_DIMS.TRACK_TOP_Y;

  // ฐานสนามหนานุ่มแบบรางของเล่น (rOff จาก -3.28 ถึง +3.28)
  addTrackRibbon(parts, 0, TRACK_PERIMETER, -3.28, 3.28, yTop - 0.015, 0, 72, '#334155', '#1e293b');

  // ขอบรางด้านในและด้านนอกแบบเตี้ย (สูงจากพื้นรางแค่ 0.06 หน่วย ไม่บังตัวละคร)
  const curbSegs = 48;
  const curbStep = TRACK_PERIMETER / curbSegs;
  for (let i = 0; i < curbSegs; i += 1) {
    const col = i % 2 === 0 ? '#ef4444' : '#ffffff';
    addTrackRibbon(parts, i * curbStep, (i + 1) * curbStep, 3.02, 3.26, yTop + 0.06, yTop - 0.01, 1, col, col);
    addTrackRibbon(parts, i * curbStep, (i + 1) * curbStep, -3.26, -3.02, yTop + 0.06, yTop - 0.01, 1, col, col);
  }

  // สร้างพื้นช่องทั้ง 12 ช่อง × 3 ลู่
  for (let tileNum = 1; tileNum <= GAME_CONFIG.TILES_PER_LAP; tileNum += 1) {
    const range = getTileSRange(tileNum);
    const tileType = getTileTypeByNumber(tileNum);
    const isEven = tileNum % 2 === 0;

    for (let lane = 0; lane < GAME_CONFIG.LANE_COUNT; lane += 1) {
      const rCenter = TRACK_DIMS.LANE_OFFSETS[lane];
      const r0 = rCenter - 0.94;
      const r1 = rCenter + 0.94;

      let tileColor = isEven ? LANE_COLORS_EVEN[lane] : LANE_COLORS_ODD[lane];
      if (tileType === TILE_TYPE.TAILWIND) {
        tileColor = lane === 1 ? '#06b6d4' : '#22d3ee';
      } else if (tileType === TILE_TYPE.MALFUNCTION) {
        tileColor = lane === 1 ? '#f97316' : '#fb923c';
      } else if (tileType === TILE_TYPE.START) {
        tileColor = '#f8fafc';
      }

      addTrackRibbon(
        parts,
        range.startS + 0.05,
        range.endS - 0.05,
        r0,
        r1,
        yTop,
        null,
        7,
        tileColor,
        null
      );
    }

    // เส้นแบ่งขอบช่องระหว่างแต่ละช่อง
    addTrackRibbon(
      parts,
      range.startS - 0.05,
      range.startS + 0.05,
      -3.0,
      3.0,
      yTop + 0.004,
      null,
      1,
      '#475569',
      null
    );

    // ลวดลายเฉพาะของช่องพิเศษ (ช่อง 12, 3, 9, 5, 11)
    if (tileType !== TILE_TYPE.NORMAL) {
      addSpecialTileDecals(parts, tileNum, tileType, range.startS, range.endS);
    }
  }

  // เส้นแบ่งลู่ทั้ง 2 เส้น (ระหว่างลู่ 0-1 ที่ r = -1.0 และลู่ 1-2 ที่ r = +1.0)
  const dashCount = 72;
  const dashLen = TRACK_PERIMETER / dashCount;
  for (let i = 0; i < dashCount; i += 1) {
    if (i % 2 === 0) {
      addTrackRibbon(parts, i * dashLen, (i + 0.55) * dashLen, -1.04, -0.96, yTop + 0.005, null, 1, '#64748b', null);
      addTrackRibbon(parts, i * dashLen, (i + 0.55) * dashLen, 0.96, 1.04, yTop + 0.005, null, 1, '#64748b', null);
    }
  }

  const merged = mergeColoredGeometries(parts);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(merged, mat);
  mesh.name = 'SpeedwayTrack';
  return mesh;
}

/**
 * สร้างกลุ่มฉากสนามทั้งหมด (ใช้เพียง 5 Draw Calls!)
 */
export function buildBoardGroup() {
  const group = new THREE.Group();
  group.name = 'LabBoardGroup';

  // 1) โต๊ะทดลองและของตกแต่งเตี้ยรอบนอก (1 draw call)
  group.add(buildLabWorkbenchMesh());

  // 2) แผ่นรองตัดสีมินต์บนโต๊ะ (1 draw call)
  const matPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(41.5, 26.2),
    new THREE.MeshLambertMaterial({ map: createLabMatTexture() })
  );
  matPlane.rotation.x = -Math.PI * 0.5;
  matPlane.position.y = -0.02;
  matPlane.name = 'LabCuttingMat';
  group.add(matPlane);

  // 3) สนามแข่ง 12 ช่อง 3 ลู่ + ช่องพิเศษ (1 draw call)
  group.add(buildSpeedwayTrackMesh());

  // 4) ป้ายชื่อเกมบนเกาะกลางแบบแบน (1 draw call)
  const logoPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(11.4, 5.7),
    new THREE.MeshBasicMaterial({ map: createCenterLogoTexture() })
  );
  logoPlane.rotation.x = -Math.PI * 0.5;
  logoPlane.position.y = 0.175;
  logoPlane.name = 'CenterLogoPlate';
  group.add(logoPlane);

  // 5) ป้ายหมายเลขช่อง 1–12 และสัญลักษณ์ช่องพิเศษรอบขอบนอก (1 draw call)
  group.add(buildTilePlaquesMesh());

  return group;
}
