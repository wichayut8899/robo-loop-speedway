// สร้างโมเดลตัวละครจิบิน่ารัก (หัวโต ตัวเล็ก ตาโต แก้มชมพู ทรงผม/หมวก 8 แบบ)
// อ้างอิงสัดส่วนและเทคนิคจาก mockup.js (Three.js 0.162.0, WebGL 1 friendly: merged geometry + vertex colors + blob shadow)
// เพียง 3 Draw Calls ต่อตัว (visualMesh + outlineMesh ที่ปิดได้เมื่อลดคุณภาพ + blobShadow) และ ~3,400 triangles ต่อตัว

import * as THREE from 'three';
import { getCharacterById } from '../../../shared/characters.js';
import { mergeColoredGeometries } from './GeometryUtils.js';

// Geometry พื้นฐานที่ใช้ซ้ำตอนประกอบและ merge (ไม่เปลือง RAM)
const S1 = new THREE.SphereGeometry(1, 12, 9);
const S2 = new THREE.SphereGeometry(1, 8, 6);
const S3 = new THREE.OctahedronGeometry(1, 1);
const CY = new THREE.CylinderGeometry(1, 1, 1, 10);
const CN = new THREE.ConeGeometry(1, 1, 10);
const HAIR_CAP = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.48);
const HAT_DOME = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);

// แคช BufferGeometry แยกตาม characterId และท่าทาง ('normal' | 'celebrate' | 'confused')
const poseGeomCache = new Map();

let sharedVisualMaterial = null;
let sharedOutlineMaterial = null;
let sharedBlobMaterial = null;
let sharedBlobGeometry = null;
let sharedCrownGeometry = null;
let sharedCrownMaterial = null;
let sharedRingGeometry = null;
let sharedRingMaterial = null;

function getVisualMaterial() {
  if (!sharedVisualMaterial) {
    sharedVisualMaterial = new THREE.MeshLambertMaterial({
      vertexColors: true,
    });
  }
  return sharedVisualMaterial;
}

function getOutlineMaterial() {
  if (!sharedOutlineMaterial) {
    sharedOutlineMaterial = new THREE.MeshBasicMaterial({
      color: 0x4a2a55,
      side: THREE.BackSide,
    });
  }
  return sharedOutlineMaterial;
}

function getBlobShadowMaterial() {
  if (!sharedBlobMaterial) {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 3, 32, 32, 31);
    grad.addColorStop(0, 'rgba(70, 30, 90, 0.52)');
    grad.addColorStop(0.65, 'rgba(70, 30, 90, 0.22)');
    grad.addColorStop(1, 'rgba(70, 30, 90, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    sharedBlobMaterial = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
  }
  return sharedBlobMaterial;
}

function getBlobShadowGeometry() {
  if (!sharedBlobGeometry) {
    sharedBlobGeometry = new THREE.PlaneGeometry(1.9, 1.9);
    sharedBlobGeometry.rotateX(-Math.PI * 0.5);
  }
  return sharedBlobGeometry;
}

/**
 * สร้างชิ้นส่วนพร้อมไล่เฉดสีแนวตั้งนุ่มนวลแบบของเล่น (ตามเทคนิค mockup.js)
 */
function chibiPart(baseGeom, colorVal, x, y, z, sx, sy, sz, rx, ry, rz) {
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
  const c = new THREE.Color(colorVal);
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
 * สร้างชุด Geometry { visualGeom, outlineGeom, headTopY } สำหรับตัวละครจิบิและท่าทางที่ระบุ
 * pose: 'normal' | 'celebrate' | 'confused'
 */
function getChibiPoseGeometries(character, pose) {
  const safePose = pose === 'celebrate' || pose === 'confused' ? pose : 'normal';
  const cacheKey = character.id + ':' + safePose;
  const cached = poseGeomCache.get(cacheKey);
  if (cached) return cached;

  const shirt = character.shirt || character.primary;
  const skin = character.skin || '#ffdfc4';
  const hair = character.hair || '#4a2a1a';
  const accent = character.accent || '#ffd93b';

  const bodyParts = []; // ส่วนที่มีเส้นขอบ (outline)
  const faceParts = []; // หน้าตาและผมหน้าม้า (ไม่โดนเส้นขอบบัง)

  const isCelebrate = safePose === 'celebrate';
  const isConfused = safePose === 'confused';

  // 1) ขา รองเท้า แขน มือ + ตา แก้ม หู (ซ้าย-ขวา)
  for (let sideIdx = 0; sideIdx < 2; sideIdx += 1) {
    const s = sideIdx === 0 ? -1 : 1;

    // ขากางเกงสีน้ำเงินเข้ม + รองเท้าสีขาวน่ารัก
    bodyParts.push(
      chibiPart(CY, 0x45508f, s * 0.17, 0.27, 0, 0.12, 0.3, 0.12),
      chibiPart(S2, 0xffffff, s * 0.18, 0.11, 0.07, 0.17, 0.12, 0.23)
    );

    // แขนและมือตามท่าทาง
    let armY = 0.64;
    let armRotZ = s * 0.7;
    let handX = s * 0.53;
    let handY = 0.5;
    let handZ = 0;

    if (isCelebrate) {
      // ชูสองแขนขึ้นดีใจ
      armY = 0.86;
      armRotZ = s * 2.35;
      handX = s * 0.53;
      handY = 1.03;
    } else if (isConfused && s === 1) {
      // แขนขวายกขึ้นเกาศีรษะแบบงง ๆ
      armY = 0.84;
      armRotZ = 2.05;
      handX = 0.56;
      handY = 1.02;
      handZ = 0.08;
    }

    bodyParts.push(
      chibiPart(CY, shirt, s * 0.4, armY, 0, 0.095, 0.36, 0.095, 0, 0, armRotZ),
      chibiPart(S2, skin, handX, handY, handZ, 0.115, 0.115, 0.115)
    );

    // ดวงตาโตเป็นประกาย + จุดแววตา 2 จุด + แก้มชมพูระเรื่อ + หู
    faceParts.push(
      chibiPart(S2, 0x2b1b3d, s * 0.23, 1.46, 0.62, 0.118, 0.165, 0.07),
      chibiPart(S3, 0xffffff, s * 0.27, 1.52, 0.69, 0.044, 0.05, 0.03),
      chibiPart(S3, 0xffffff, s * 0.2, 1.4, 0.69, 0.024, 0.024, 0.02),
      chibiPart(S2, 0xff8c9e, s * 0.42, 1.29, 0.55, 0.125, 0.072, 0.06),
      chibiPart(S2, skin, s * 0.71, 1.4, 0, 0.12, 0.14, 0.09)
    );
  }

  // 2) ลำตัวเล็ก + ชายเสื้อ + หัวโตกลมน่ารัก
  bodyParts.push(
    chibiPart(CY, shirt, 0, 0.62, 0, 0.31, 0.42, 0.26),
    chibiPart(S2, shirt, 0, 0.84, 0, 0.31, 0.17, 0.26),
    chibiPart(S2, shirt, 0, 0.43, 0, 0.32, 0.12, 0.27),
    chibiPart(S3, 0xffffff, 0, 0.7, 0.26, 0.09, 0.09, 0.03),
    chibiPart(S1, skin, 0, 1.5, 0, 0.72, 0.68, 0.68)
  );

  // 3) ปาก (ยิ้มปกติ / อ้าปากดีใจ / ปากกลมเอียงตอนงง)
  if (isCelebrate) {
    faceParts.push(chibiPart(S2, 0xb23a55, 0, 1.22, 0.65, 0.13, 0.1, 0.05));
  } else if (isConfused) {
    faceParts.push(
      chibiPart(S2, 0xb23a55, 0.04, 1.23, 0.66, 0.07, 0.075, 0.04),
      // คิ้วขมวดเล็กน้อยเมื่อตอบผิด/งง
      chibiPart(CY, hair, -0.22, 1.66, 0.63, 0.03, 0.16, 0.03, 0, 0, 1.28),
      chibiPart(CY, hair, 0.22, 1.69, 0.63, 0.03, 0.16, 0.03, 0, 0, -1.85)
    );
  } else {
    faceParts.push(chibiPart(S2, 0xb23a55, 0, 1.24, 0.66, 0.1, 0.045, 0.04));
  }

  // 4) หมวกผมครอบศีรษะ + ผมหน้าม้า 3 ปอย
  bodyParts.push(chibiPart(HAIR_CAP, hair, 0, 1.58, -0.06, 0.77, 0.72, 0.74, -0.42, 0, 0));
  const bangs = [
    [-0.34, 0.5],
    [0, 0.12],
    [0.34, -0.45],
  ];
  for (let i = 0; i < bangs.length; i += 1) {
    faceParts.push(
      chibiPart(S2, hair, bangs[i][0], 1.95, 0.44, 0.27, 0.15, 0.2, 0.5, 0, bangs[i][1])
    );
  }

  // 5) ทรงผม / หมวก 8 แบบให้เด็กเลือกตามสไตล์
  const style = character.style || 'pigtails';
  let headTopY = 2.45;

  if (style === 'pigtails') {
    for (let sideIdx = 0; sideIdx < 2; sideIdx += 1) {
      const s = sideIdx === 0 ? -1 : 1;
      bodyParts.push(
        chibiPart(S2, hair, s * 0.8, 1.5, -0.15, 0.27, 0.36, 0.27),
        chibiPart(S3, accent, s * 0.67, 1.75, -0.05, 0.11, 0.11, 0.11)
      );
    }
    headTopY = 2.38;
  } else if (style === 'cap') {
    bodyParts.push(
      chibiPart(HAT_DOME, shirt, 0, 1.88, -0.02, 0.62, 0.42, 0.62),
      chibiPart(CY, shirt, 0, 1.9, 0.55, 0.34, 0.05, 0.3),
      chibiPart(S3, accent, 0, 2.31, -0.02, 0.1, 0.1, 0.1)
    );
    headTopY = 2.52;
  } else if (style === 'bun') {
    bodyParts.push(
      chibiPart(S2, hair, 0, 2.3, -0.1, 0.3, 0.26, 0.3),
      chibiPart(S3, accent, 0.2, 2.18, 0.12, 0.13, 0.13, 0.1)
    );
    headTopY = 2.65;
  } else if (style === 'spiky') {
    const spikes = [
      [0, 2.27, 0],
      [-0.35, 2.15, -0.1],
      [0.35, 2.15, -0.1],
    ];
    for (let i = 0; i < spikes.length; i += 1) {
      const sp = spikes[i];
      bodyParts.push(chibiPart(CN, hair, sp[0], sp[1], sp[2], 0.19, 0.42, 0.19, 0, 0, -sp[0] * 0.9));
    }
    headTopY = 2.6;
  } else if (style === 'catEars') {
    for (let sideIdx = 0; sideIdx < 2; sideIdx += 1) {
      const s = sideIdx === 0 ? -1 : 1;
      bodyParts.push(
        chibiPart(S2, shirt, s * 0.46, 2.12, -0.05, 0.24, 0.3, 0.13, 0, 0, -s * 0.3),
        chibiPart(S2, accent, s * 0.46, 2.12, 0.05, 0.12, 0.17, 0.07, 0, 0, -s * 0.3)
      );
    }
    headTopY = 2.55;
  } else if (style === 'partyHat') {
    bodyParts.push(
      chibiPart(CN, accent, 0, 2.38, -0.05, 0.28, 0.5, 0.28),
      chibiPart(S3, shirt, 0, 2.66, -0.05, 0.1, 0.1, 0.1)
    );
    headTopY = 2.84;
  } else if (style === 'bigBow') {
    bodyParts.push(
      chibiPart(S2, shirt, -0.28, 2.22, 0.06, 0.24, 0.17, 0.12, 0, 0, 0.25),
      chibiPart(S2, shirt, 0.28, 2.22, 0.06, 0.24, 0.17, 0.12, 0, 0, -0.25),
      chibiPart(S3, accent, 0, 2.2, 0.1, 0.11, 0.11, 0.11)
    );
    headTopY = 2.52;
  } else if (style === 'beret') {
    bodyParts.push(
      chibiPart(S2, shirt, -0.08, 2.14, -0.04, 0.66, 0.24, 0.62, 0.08, 0, 0.22),
      chibiPart(CY, accent, -0.14, 2.38, -0.04, 0.05, 0.16, 0.05, 0, 0, 0.25)
    );
    headTopY = 2.58;
  }

  const outlineGeom = mergeColoredGeometries(bodyParts);
  const visualGeom = mergeColoredGeometries(bodyParts.concat(faceParts));
  const bundle = { visualGeom, outlineGeom, headTopY };
  poseGeomCache.set(cacheKey, bundle);
  return bundle;
}

/**
 * สร้างตัวละครจิบิ 1 ตัว (รองรับเปลี่ยนท่าทาง 'normal' | 'celebrate' | 'confused' โดยไม่เพิ่ม Draw Call)
 * คืน { group, bodyRoot, visualMesh, outlineMesh, blobMesh, headTopY, setPose, setOutlineVisible }
 */
export function createChibiActor(characterId, outlineEnabled) {
  const character = getCharacterById(characterId);
  const initialBundle = getChibiPoseGeometries(character, 'normal');

  const group = new THREE.Group();
  group.name = 'Chibi_' + character.id;

  // เงาวงกลมปลอมติดพื้น (แยกจาก bodyRoot เพื่อให้เวลาจิบิกระโดด เงายังติดพื้นอยู่)
  const blobMesh = new THREE.Mesh(getBlobShadowGeometry(), getBlobShadowMaterial());
  blobMesh.position.y = 0.02;
  blobMesh.frustumCulled = false;
  group.add(blobMesh);

  // ส่วนลำตัว/หัว/เส้นขอบที่ขยับกระโดดและยืดหดได้
  const bodyRoot = new THREE.Group();

  const visualMesh = new THREE.Mesh(initialBundle.visualGeom, getVisualMaterial());
  visualMesh.frustumCulled = false;

  const outlineMesh = new THREE.Mesh(initialBundle.outlineGeom, getOutlineMaterial());
  outlineMesh.scale.set(1.045, 1.025, 1.045);
  outlineMesh.position.y = -0.02;
  outlineMesh.visible = outlineEnabled !== false;
  outlineMesh.frustumCulled = false;

  bodyRoot.add(visualMesh, outlineMesh);
  group.add(bodyRoot);

  let currentPose = 'normal';

  return {
    group,
    bodyRoot,
    visualMesh,
    outlineMesh,
    blobMesh,
    headTopY: initialBundle.headTopY,
    setPose(pose) {
      const nextPose = pose === 'celebrate' || pose === 'confused' ? pose : 'normal';
      if (nextPose === currentPose) return;
      currentPose = nextPose;
      const b = getChibiPoseGeometries(character, nextPose);
      visualMesh.geometry = b.visualGeom;
      outlineMesh.geometry = b.outlineGeom;
    },
    setOutlineVisible(flag) {
      outlineMesh.visible = Boolean(flag);
    },
  };
}

/**
 * คงฟังก์ชันชื่อเดิมไว้เผื่อโค้ดอื่นเรียกใช้
 */
export function createRobotMesh(characterId) {
  return createChibiActor(characterId, true).group;
}

/**
 * สร้างวงแหวนไฮไลต์ใต้เท้าสำหรับทีมตัวเอง (1 Draw Call ต่อตัวในทีมเรา สูงสุด 2 ตัว)
 */
export function createTeamHighlightRing() {
  if (!sharedRingGeometry) {
    sharedRingGeometry = new THREE.TorusGeometry(0.95, 0.11, 8, 24);
    sharedRingGeometry.rotateX(Math.PI * 0.5);
  }
  if (!sharedRingMaterial) {
    sharedRingMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
  }
  const mesh = new THREE.Mesh(sharedRingGeometry, sharedRingMaterial);
  mesh.visible = false;
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * สร้างมงกุฎทอง 3 มิติสำหรับลอยบนหัวทีมอันดับ 1 (1 Draw Call ต่อมงกุฎ, ~160 triangles)
 */
export function createLeaderCrownMesh() {
  if (!sharedCrownGeometry) {
    const parts = [];
    // ฐานวงแหวนมงกุฎทอง
    parts.push(chibiPart(CY, 0xffc815, 0, 0.12, 0, 0.34, 0.2, 0.34));
    // ยอดแหลม 5 แฉก + อัญมณีปลายยอด
    for (let i = 0; i < 5; i += 1) {
      const a = (i * Math.PI * 2) / 5;
      const cx = Math.cos(a) * 0.25;
      const cz = Math.sin(a) * 0.25;
      parts.push(chibiPart(CN, 0xffdf3c, cx, 0.34, cz, 0.12, 0.32, 0.12));
      parts.push(chibiPart(S3, i % 2 === 0 ? 0xff4d79 : 0x38bdf8, cx, 0.5, cz, 0.065, 0.065, 0.065));
    }
    sharedCrownGeometry = mergeColoredGeometries(parts);
  }
  if (!sharedCrownMaterial) {
    sharedCrownMaterial = new THREE.MeshLambertMaterial({
      vertexColors: true,
      emissive: 0x6b4700,
    });
  }
  const mesh = new THREE.Mesh(sharedCrownGeometry, sharedCrownMaterial);
  mesh.visible = false;
  mesh.frustumCulled = false;
  return mesh;
}
