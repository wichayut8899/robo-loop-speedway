// สร้างโมเดลหุ่นยนต์ของเล่น Low-poly สีสด (1 Mesh / 1 Draw Call ต่อตัว, ~240-360 triangles ต่อตัว)
// มีเงาสัมผัสแบนใต้เท้าในตัว (ไม่ใช้ real-time shadow) และขนาดอยู่ในรัศมี <= 0.26

import * as THREE from 'three';
import { getCharacterById } from '../../../shared/characters.js';
import {
  prepareColoredGeometry,
  mergeColoredGeometries,
  makeTransform,
} from './GeometryUtils.js';

// แคช BufferGeometry แยกตาม characterId เพื่อประหยัด RAM (เครื่องเป้าหมาย RAM 4 GB)
const geometryCache = new Map();
let sharedRobotMaterial = null;

function getSharedRobotMaterial() {
  if (!sharedRobotMaterial) {
    sharedRobotMaterial = new THREE.MeshLambertMaterial({
      vertexColors: true,
    });
  }
  return sharedRobotMaterial;
}

/**
 * สร้าง BufferGeometry หุ่นยนต์ Low-poly ตามรูปแบบตัวละคร
 */
function buildRobotGeometry(character) {
  const cached = geometryCache.get(character.id);
  if (cached) return cached;

  const parts = [];
  const cPri = character.primary;
  const cSec = character.secondary;
  const cAcc = character.accent;
  const cVis = character.visor;
  const cEye = '#7bf1a8';
  const cDark = '#334155';

  // 1) แผ่นเงาสัมผัสแบนใต้เท้า (ช่วยให้หุ่นดูติดพื้นโดยไม่เปิด shadowMap)
  parts.push(
    prepareColoredGeometry(
      new THREE.CylinderGeometry(0.25, 0.25, 0.014, 10),
      '#3b475a',
      makeTransform(0, 0.008, 0)
    )
  );

  // 2) ล้อ/เท้าของเล่น 2 ข้าง
  parts.push(
    prepareColoredGeometry(
      new THREE.BoxGeometry(0.14, 0.14, 0.24),
      cDark,
      makeTransform(-0.12, 0.09, 0)
    )
  );
  parts.push(
    prepareColoredGeometry(
      new THREE.BoxGeometry(0.14, 0.14, 0.24),
      cDark,
      makeTransform(0.12, 0.09, 0)
    )
  );

  // 3) ลำตัว + แผงหน้าอก + แขนจิ๋ว 2 ข้าง
  if (character.shape === 'round' || character.shape === 'dome') {
    parts.push(
      prepareColoredGeometry(
        new THREE.CylinderGeometry(0.20, 0.22, 0.34, 8),
        cPri,
        makeTransform(0, 0.33, 0)
      )
    );
  } else {
    parts.push(
      prepareColoredGeometry(
        new THREE.BoxGeometry(0.36, 0.34, 0.28),
        cPri,
        makeTransform(0, 0.33, 0)
      )
    );
  }

  // แผงหน้าอกสีรอง
  parts.push(
    prepareColoredGeometry(
      new THREE.BoxGeometry(0.22, 0.18, 0.06),
      cSec,
      makeTransform(0, 0.34, 0.15)
    )
  );
  // ปุ่มกลมบนหน้าอก
  parts.push(
    prepareColoredGeometry(
      new THREE.BoxGeometry(0.08, 0.06, 0.03),
      cAcc,
      makeTransform(0, 0.34, 0.185)
    )
  );

  // แขนซ้าย-ขวา (ขนาดกระทัดรัดอยู่ในรัศมี <= 0.26)
  parts.push(
    prepareColoredGeometry(
      new THREE.BoxGeometry(0.08, 0.22, 0.10),
      cSec,
      makeTransform(-0.22, 0.33, 0.02, 0.2, 0, 0.12)
    )
  );
  parts.push(
    prepareColoredGeometry(
      new THREE.BoxGeometry(0.08, 0.22, 0.10),
      cSec,
      makeTransform(0.22, 0.33, 0.02, 0.2, 0, -0.12)
    )
  );

  // 4) หัวหุ่นยนต์แยกตามสไตล์ (boxy, round, antenna, cat, dome, rocket)
  if (character.shape === 'round') {
    parts.push(
      prepareColoredGeometry(
        new THREE.SphereGeometry(0.20, 8, 6),
        cPri,
        makeTransform(0, 0.68, 0)
      )
    );
  } else if (character.shape === 'dome') {
    parts.push(
      prepareColoredGeometry(
        new THREE.CylinderGeometry(0.18, 0.20, 0.20, 8),
        cPri,
        makeTransform(0, 0.62, 0)
      )
    );
    parts.push(
      prepareColoredGeometry(
        new THREE.SphereGeometry(0.18, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.5),
        cSec,
        makeTransform(0, 0.72, 0)
      )
    );
  } else {
    parts.push(
      prepareColoredGeometry(
        new THREE.BoxGeometry(0.34, 0.28, 0.28),
        cPri,
        makeTransform(0, 0.66, 0)
      )
    );
  }

  // หน้าจอหน้าตา (Visor) + ตาเรืองแสง 2 ดวง (หันไปทาง +Z)
  parts.push(
    prepareColoredGeometry(
      new THREE.BoxGeometry(0.26, 0.14, 0.06),
      cVis,
      makeTransform(0, 0.66, 0.14)
    )
  );
  parts.push(
    prepareColoredGeometry(
      new THREE.BoxGeometry(0.06, 0.06, 0.03),
      cEye,
      makeTransform(-0.06, 0.67, 0.17)
    )
  );
  parts.push(
    prepareColoredGeometry(
      new THREE.BoxGeometry(0.06, 0.06, 0.03),
      cEye,
      makeTransform(0.06, 0.67, 0.17)
    )
  );

  // 5) อุปกรณ์ประดับหัวตามเอกลักษณ์
  if (character.shape === 'cat') {
    // หูแมวสามเหลี่ยม
    parts.push(
      prepareColoredGeometry(
        new THREE.ConeGeometry(0.08, 0.16, 4),
        cSec,
        makeTransform(-0.11, 0.86, 0, 0, Math.PI * 0.25, 0.12)
      )
    );
    parts.push(
      prepareColoredGeometry(
        new THREE.ConeGeometry(0.08, 0.16, 4),
        cSec,
        makeTransform(0.11, 0.86, 0, 0, Math.PI * 0.25, -0.12)
      )
    );
  } else if (character.shape === 'rocket') {
    // กรวยจรวดบนหัว + ครีบหลัง
    parts.push(
      prepareColoredGeometry(
        new THREE.ConeGeometry(0.14, 0.22, 6),
        cAcc,
        makeTransform(0, 0.90, 0)
      )
    );
    parts.push(
      prepareColoredGeometry(
        new THREE.BoxGeometry(0.14, 0.24, 0.10),
        cSec,
        makeTransform(0, 0.34, -0.17)
      )
    );
  } else if (character.shape === 'antenna') {
    // เสาอากาศคู่พร้อมลูกบอลสีสด
    parts.push(
      prepareColoredGeometry(
        new THREE.CylinderGeometry(0.02, 0.02, 0.16, 5),
        cDark,
        makeTransform(-0.08, 0.86, 0, 0, 0, 0.22)
      )
    );
    parts.push(
      prepareColoredGeometry(
        new THREE.CylinderGeometry(0.02, 0.02, 0.16, 5),
        cDark,
        makeTransform(0.08, 0.86, 0, 0, 0, -0.22)
      )
    );
    parts.push(
      prepareColoredGeometry(
        new THREE.BoxGeometry(0.07, 0.07, 0.07),
        cAcc,
        makeTransform(-0.10, 0.94, 0)
      )
    );
    parts.push(
      prepareColoredGeometry(
        new THREE.BoxGeometry(0.07, 0.07, 0.07),
        cAcc,
        makeTransform(0.10, 0.94, 0)
      )
    );
  } else {
    // เสาอากาศเดี่ยวตรงกลางพร้อมไฟปลายเสา
    parts.push(
      prepareColoredGeometry(
        new THREE.CylinderGeometry(0.022, 0.022, 0.14, 5),
        cDark,
        makeTransform(0, 0.87, 0)
      )
    );
    parts.push(
      prepareColoredGeometry(
        new THREE.BoxGeometry(0.08, 0.08, 0.08),
        cAcc,
        makeTransform(0, 0.95, 0)
      )
    );
  }

  const merged = mergeColoredGeometries(parts);
  geometryCache.set(character.id, merged);
  return merged;
}

/**
 * สร้าง Mesh หุ่นยนต์ 1 ตัว (1 Draw Call)
 */
export function createRobotMesh(characterId) {
  const character = getCharacterById(characterId);
  const geom = buildRobotGeometry(character);
  const mesh = new THREE.Mesh(geom, getSharedRobotMaterial());
  mesh.frustumCulled = false; // กล้องคงที่เห็นทั้งสนามอยู่แล้ว ลดงาน frustum check
  return mesh;
}

/**
 * สร้างวงแหวนไฮไลต์ใต้เท้าสำหรับทีมตัวเอง (1 Draw Call ต่อตัวในทีมเรา สูงสุด 2 ตัว)
 */
export function createTeamHighlightRing() {
  const geom = new THREE.RingGeometry(0.28, 0.42, 16);
  geom.rotateX(-Math.PI * 0.5);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.visible = false;
  return mesh;
}
