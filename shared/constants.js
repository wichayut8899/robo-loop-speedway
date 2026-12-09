// ค่าคงที่กติกาและโครงสร้างสนาม 32 ช่องแบบทางงู 4 แถว ของเกม Robo-Loop Speedway
// ใช้ได้ทั้งฝั่งเซิร์ฟเวอร์ (Node 18+) และฝั่งเบราว์เซอร์ (Chrome 109)

export const GAME_CONFIG = Object.freeze({
  MAX_PLAYERS: 30,
  MIN_PLAYERS: 2,
  MIN_TEAMS: 2,
  TOTAL_ROUNDS: 20,
  BOARD_TILES: 32,
  START_TILE: 0,
  FINISH_TILE: 32,
  SNAKE_ROWS: 4,
  SNAKE_COLS: 8,
  DICE_MIN: 1,
  DICE_MAX: 3,
  TAILWIND_BONUS: 2,
  BUG_PENALTY: 1,
  PHASE_SECONDS: Object.freeze({
    ANSWERING: 45,
    REVEAL: 15,
    ROLL_AND_MOVE: 10,
    TRANSITION: 5,
  }),
  AUTO_ROLL_AT_SECOND: 6, // วินาทีที่ 6 ของช่วงทอยและเดิน (เหลือ 4 วิสำหรับเดินบนกระดาน)
});

export const TILE_TYPE = Object.freeze({
  START: 'start',
  NORMAL: 'normal',
  TAILWIND: 'tailwind',
  BUG: 'bug',
  FINISH: 'finish',
});

// กติกาสนาม 32 ช่อง:
// ช่องลมส่ง (+2 ทีมครึ่งหลังของอันดับตอบถูก): 6, 13, 20, 27
// ช่องบั๊ก (-1 ตอบผิด): 10, 17, 24, 30
export const TAILWIND_TILES = Object.freeze([6, 13, 20, 27]);
export const BUG_TILES = Object.freeze([10, 17, 24, 30]);

// งบประสิทธิภาพตามข้อกำหนดใหม่ที่ 20 ตัวละคร (WebGL 1 เท่านั้น)
export const PERF_BUDGET = Object.freeze({
  MAX_TRIANGLES: 160000,
  MAX_DRAW_CALLS: 130,
});

/**
 * จำกัดตำแหน่งบนกระดานให้อยู่ในช่วง 0..32 (ทอยเกินให้หยุดที่ช่อง 32)
 */
export function clampBoardPosition(position) {
  const n = Math.floor(Number(position) || 0);
  if (n <= GAME_CONFIG.START_TILE) return GAME_CONFIG.START_TILE;
  if (n >= GAME_CONFIG.FINISH_TILE) return GAME_CONFIG.FINISH_TILE;
  return n;
}

/**
 * แปลงตำแหน่งเป็นเลขช่อง 0..32 (0 = จุดเริ่ม, 1..31 = ช่องเดิน, 32 = ปราสาทเส้นชัย)
 */
export function distanceToTileNumber(distance) {
  return clampBoardPosition(distance);
}

/**
 * คืนประเภทของช่องจากหมายเลขช่อง 0..32
 */
export function getTileTypeByNumber(tileNumber) {
  const n = clampBoardPosition(tileNumber);
  if (n === GAME_CONFIG.START_TILE) return TILE_TYPE.START;
  if (n === GAME_CONFIG.FINISH_TILE) return TILE_TYPE.FINISH;
  if (TAILWIND_TILES.indexOf(n) !== -1) return TILE_TYPE.TAILWIND;
  if (BUG_TILES.indexOf(n) !== -1) return TILE_TYPE.BUG;
  return TILE_TYPE.NORMAL;
}

export function getTileTypeAtDistance(distance) {
  return getTileTypeByNumber(distance);
}
