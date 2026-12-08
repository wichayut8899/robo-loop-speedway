// ค่าคงที่กติกาและโครงสร้างสนามของเกม Robo-Loop Speedway
// ใช้ได้ทั้งฝั่งเซิร์ฟเวอร์ (Node 18+) และฝั่งเบราว์เซอร์ (Chrome 109)

export const GAME_CONFIG = Object.freeze({
  MAX_PLAYERS: 30,
  MIN_PLAYERS: 2,
  MIN_TEAMS: 2,
  TOTAL_ROUNDS: 20,
  TILES_PER_LAP: 12,
  LANE_COUNT: 3,
  DICE_MIN: 1,
  DICE_MAX: 3,
  TAILWIND_BONUS: 2,
  MALFUNCTION_PENALTY: 1,
  PHASE_SECONDS: Object.freeze({
    ANSWERING: 45,
    REVEAL: 15,
    ROLL_AND_MOVE: 10,
    TRANSITION: 5,
  }),
  AUTO_ROLL_AT_SECOND: 6, // วินาทีที่ 6 ของช่วงทอยและเดิน (เหลือ 4 วิสำหรับเดินบนกระดาน)
});

export const TILE_TYPE = Object.freeze({
  NORMAL: 'normal',
  START: 'start',
  TAILWIND: 'tailwind',
  MALFUNCTION: 'malfunction',
});

// หมายเลขช่อง 1–12 (ช่อง 12 คือจุดเริ่มต้น/เส้นชัยครบรอบ)
export const TAILWIND_TILES = Object.freeze([3, 9]);
export const MALFUNCTION_TILES = Object.freeze([5, 11]);

export const LANE_LABELS = Object.freeze(['ลู่ใน', 'ลู่กลาง', 'ลู่นอก']);

export const PERF_BUDGET = Object.freeze({
  MAX_TRIANGLES: 60000,
  MAX_DRAW_CALLS: 70,
});

/**
 * แปลงระยะทางรวม (distance >= 0) เป็นหมายเลขช่อง 1..12
 * distance = 0 อยู่ที่ช่อง 12 (จุดเริ่มต้น)
 * distance = 1 -> ช่อง 1, ..., distance = 12 -> ช่อง 12 (ครบรอบ 1)
 */
export function distanceToTileNumber(distance) {
  const safeDistance = Math.max(0, Math.floor(distance || 0));
  if (safeDistance === 0) return GAME_CONFIG.TILES_PER_LAP;
  return ((safeDistance - 1) % GAME_CONFIG.TILES_PER_LAP) + 1;
}

/**
 * คืนประเภทของช่องจากระยะทางรวม
 * หมายเหตุ: ช่องเริ่มต้น (distance = 0) เป็นช่อง start (ปกติ)
 */
export function getTileTypeAtDistance(distance) {
  const safeDistance = Math.max(0, Math.floor(distance || 0));
  if (safeDistance === 0) return TILE_TYPE.START;
  const tileNum = distanceToTileNumber(safeDistance);
  return getTileTypeByNumber(tileNum);
}

/**
 * คืนประเภทช่องจากเลขช่อง 1..12
 */
export function getTileTypeByNumber(tileNumber) {
  if (tileNumber === GAME_CONFIG.TILES_PER_LAP) return TILE_TYPE.START;
  if (TAILWIND_TILES.indexOf(tileNumber) !== -1) return TILE_TYPE.TAILWIND;
  if (MALFUNCTION_TILES.indexOf(tileNumber) !== -1) return TILE_TYPE.MALFUNCTION;
  return TILE_TYPE.NORMAL;
}

/**
 * คำนวณรอบสนามปัจจุบัน (เริ่มนับรอบสนามที่ 1)
 */
export function distanceToLap(distance) {
  const safeDistance = Math.max(0, Math.floor(distance || 0));
  return Math.floor(safeDistance / GAME_CONFIG.TILES_PER_LAP) + 1;
}
