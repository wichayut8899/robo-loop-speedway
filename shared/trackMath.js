// คณิตศาสตร์เส้นทางสนาม 12 ช่อง 3 ลู่ และการจัดตำแหน่ง 30 ตัวละครไม่ให้ซ้อนกัน
// เขียนด้วย Pure JS เพื่อใช้ได้ทั้งในเบราว์เซอร์ (Chrome 109) และชุดทดสอบบน Node 18+

import { GAME_CONFIG, distanceToTileNumber } from './constants.js';

export const TRACK_DIMS = Object.freeze({
  STRAIGHT_HALF: 7.0,
  STRAIGHT_LENGTH: 14.0,
  R_MID: 7.4,
  LANE_WIDTH: 2.0,
  LANE_OFFSETS: Object.freeze([-2.0, 0.0, 2.0]), // ลู่ 0 (ใน), ลู่ 1 (กลาง), ลู่ 2 (นอก)
  TRACK_TOP_Y: 0.22,
  ROBOT_RADIUS: 0.28, // รัศมีแนวนอนของตัวหุ่นยนต์ (เส้นผ่านศูนย์กลาง 0.56)
});

export const CURVE_LENGTH = Math.PI * TRACK_DIMS.R_MID;
export const TRACK_PERIMETER = 2 * TRACK_DIMS.STRAIGHT_LENGTH + 2 * CURVE_LENGTH;
export const TILE_ARC_LENGTH = TRACK_PERIMETER / GAME_CONFIG.TILES_PER_LAP;

export function wrapS(s) {
  const m = s % TRACK_PERIMETER;
  return m < 0 ? m + TRACK_PERIMETER : m;
}

/**
 * คำนวณพิกัด (x, z), เวกเตอร์ทิศเดิน (tx, tz) และเวกเตอร์ชี้ด้านนอก (nx, nz)
 * จากระยะตามเส้นกลางสนาม s (0 = กึ่งกลางทางตรงล่าง จุดเริ่มต้น/ช่อง 12, เดินทวนเข็มนาฬิกา)
 * และระยะเยื้องรัศมี radialOffset (ลบ = เข้าด้านใน, บวก = ออกด้านนอก)
 */
export function sampleTrackPoint(sRaw, radialOffset) {
  const s = wrapS(sRaw);
  const offset = radialOffset || 0;
  const h = TRACK_DIMS.STRAIGHT_HALF;
  const rMid = TRACK_DIMS.R_MID;
  const r = rMid + offset;

  const seg1End = h;
  const seg2End = seg1End + CURVE_LENGTH;
  const seg3End = seg2End + TRACK_DIMS.STRAIGHT_LENGTH;
  const seg4End = seg3End + CURVE_LENGTH;

  if (s < seg1End) {
    // ทางตรงล่าง ซีกขวา (เดินไปทาง +X)
    return { x: s, z: r, tx: 1, tz: 0, nx: 0, nz: 1 };
  }

  if (s < seg2End) {
    // โค้งขวา (ทวนเข็มจากล่างไปบน)
    const u = (s - seg1End) / rMid;
    const theta = Math.PI * 0.5 - u;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    return {
      x: h + r * cosT,
      z: r * sinT,
      tx: sinT,
      tz: -cosT,
      nx: cosT,
      nz: sinT,
    };
  }

  if (s < seg3End) {
    // ทางตรงบน (เดินไปทาง -X)
    const d = s - seg2End;
    return { x: h - d, z: -r, tx: -1, tz: 0, nx: 0, nz: -1 };
  }

  if (s < seg4End) {
    // โค้งซ้าย (ทวนเข็มจากบนลงล่าง)
    const u = (s - seg3End) / rMid;
    const theta = -Math.PI * 0.5 - u;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    return {
      x: -h + r * cosT,
      z: r * sinT,
      tx: sinT,
      tz: -cosT,
      nx: cosT,
      nz: sinT,
    };
  }

  // ทางตรงล่าง ซีกซ้าย (เดินไปทาง +X เข้าหาจุดเริ่มต้น)
  const d = s - seg4End;
  return { x: -h + d, z: r, tx: 1, tz: 0, nx: 0, nz: 1 };
}

/**
 * ระยะ s กึ่งกลางของช่องหมายเลข tileNumber (1..12)
 * ช่อง 12 อยู่ที่ s = 0 (จุดเริ่มต้น/เส้นชัย)
 */
export function getTileCenterS(tileNumber) {
  const n = ((tileNumber % GAME_CONFIG.TILES_PER_LAP) + GAME_CONFIG.TILES_PER_LAP) % GAME_CONFIG.TILES_PER_LAP;
  return n * TILE_ARC_LENGTH;
}

/**
 * ช่วง [startS, endS] ของช่องหมายเลข 1..12 (อาจมี startS < 0 สำหรับช่อง 12 ซึ่ง sampleTrackPoint wrap ให้อัตโนมัติ)
 */
export function getTileSRange(tileNumber) {
  const center = getTileCenterS(tileNumber);
  return {
    centerS: center,
    startS: center - TILE_ARC_LENGTH * 0.5,
    endS: center + TILE_ARC_LENGTH * 0.5,
  };
}

/**
 * คำนวณพิกัดจัดวางแบบไม่ซ้อนกันสำหรับตัวละครทั้งหมดบนสนาม
 * รับรายการตัวละคร: [{ id, teamId, lane (0..2), distance (>=0) }, ...]
 * คืน Map<id, { x, y, z, yaw, tileNumber, lane, s, radialOffset }>
 */
export function computeNonOverlappingLayout(actors) {
  const groups = new Map();

  for (let i = 0; i < actors.length; i += 1) {
    const actor = actors[i];
    const tileNumber = distanceToTileNumber(actor.distance);
    const lane = Math.max(0, Math.min(GAME_CONFIG.LANE_COUNT - 1, actor.lane || 0));
    const key = tileNumber + ':' + lane;
    let list = groups.get(key);
    if (!list) {
      list = [];
      groups.set(key, list);
    }
    list.push(actor);
  }

  const result = new Map();

  groups.forEach((list, key) => {
    // เรียงลำดับให้คงที่ตาม teamId และ id เพื่อให้เพื่อนร่วมทีมคู่ยืนใกล้กันและไม่กระโดดสลับช่อง
    const sorted = list.slice().sort((a, b) => {
      if (a.teamId !== b.teamId) return String(a.teamId).localeCompare(String(b.teamId));
      return String(a.id).localeCompare(String(b.id));
    });

    const parts = key.split(':');
    const tileNumber = Number(parts[0]);
    const lane = Number(parts[1]);
    const count = sorted.length;
    const centerS = getTileCenterS(tileNumber);
    const baseRadial = TRACK_DIMS.LANE_OFFSETS[lane];

    let rows = 1;
    let cols = count;
    if (count > 3) {
      rows = 2;
      cols = Math.ceil(count / 2);
    }

    // ระยะเยื้องตามยาวของช่อง: ใช้ 78% ของความยาวช่องเพื่อไม่ชนขอบช่องถัดไป
    const alongSpan = cols <= 2 ? 0.34 : cols === 3 ? 0.56 : 0.78;
    const rowSpread = rows === 1 ? 0 : 0.44; // ห่างกัน 0.88 หน่วย > เส้นผ่านศูนย์กลางหุ่น 0.56

    for (let idx = 0; idx < count; idx += 1) {
      const actor = sorted[idx];
      const row = Math.floor(idx / cols);
      const col = idx % cols;

      // แถวที่สองอาจมีจำนวนน้อยกว่าแถวแรก ให้จัดกึ่งกลางแถวนั้น
      const itemsInThisRow = row === rows - 1 ? count - row * cols : cols;
      const colSpanFactor = itemsInThisRow === 1 ? 0 : (col / (itemsInThisRow - 1) - 0.5) * alongSpan;
      const rowOffset = rows === 1 ? 0 : (row === 0 ? -rowSpread : rowSpread);

      const sPos = wrapS(centerS + colSpanFactor * TILE_ARC_LENGTH);
      const radialOffset = baseRadial + rowOffset;
      const pt = sampleTrackPoint(sPos, radialOffset);

      // หันหน้าหุ่นไปตามทิศการเดินของสนาม
      const yaw = Math.atan2(pt.tx, pt.tz);

      result.set(actor.id, {
        x: pt.x,
        y: TRACK_DIMS.TRACK_TOP_Y,
        z: pt.z,
        yaw,
        tileNumber,
        lane,
        s: sPos,
        radialOffset,
      });
    }
  });

  return result;
}
