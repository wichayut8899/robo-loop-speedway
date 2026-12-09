// คณิตศาสตร์สนามทางคดแบบงู 4 แถว × 8 ช่อง (รวม 32 ช่อง) + จุดเริ่มต้น (ช่อง 0) และปราสาทเส้นชัย (ช่อง 32)
// อ้างอิงพิกัดจาก mockup.js และจัดตำแหน่งสูงสุด 30 ตัวละครไม่ให้ทับกันในทุกช่อง

import { GAME_CONFIG, clampBoardPosition } from './constants.js';

export const BOARD_DIMS = Object.freeze({
  ROWS: GAME_CONFIG.SNAKE_ROWS, // 4 แถว
  COLS: GAME_CONFIG.SNAKE_COLS, // 8 ช่องต่อแถว
  TILE_SPACING_X: 2.7,
  START_X: -9.45,
  ROW_Z: Object.freeze([6.3, 2.2, -1.9, -6.0]),
  TILE_W: 2.25,
  TILE_D: 2.05,
  TILE_TOP_Y: 0.34,
  START_PAD_X: -12.15,
  START_PAD_Z: 6.3,
  ACTOR_RADIUS: 0.28, // รัศมีแนวนอนสำหรับตรวจการไม่ซ้อนทับ (เส้นผ่านศูนย์กลาง 0.56)
});

// ค่าคงที่เดิมที่โค้ดส่วนอื่นอ้างอิงชื่อไว้
export const TRACK_DIMS = Object.freeze({
  TRACK_TOP_Y: BOARD_DIMS.TILE_TOP_Y,
  ROBOT_RADIUS: BOARD_DIMS.ACTOR_RADIUS,
});

/**
 * สร้างรายการพิกัดกึ่งกลางของช่อง 1..32 แบบทางงู 4 แถว × 8 ช่อง:
 * แถว 0 (ล่าง, z=6.3): ช่อง 1 -> 8 (ซ้ายไปขวา)
 * แถว 1 (z=2.2):       ช่อง 9 -> 16 (ขวาไปซ้าย)
 * แถว 2 (z=-1.9):      ช่อง 17 -> 24 (ซ้ายไปขวา)
 * แถว 3 (บน, z=-6.0):  ช่อง 25 -> 32 (ขวาไปซ้าย, ช่อง 32 = ปราสาทเส้นชัย)
 */
export function buildSnakeTiles() {
  const tiles = [];
  for (let r = 0; r < BOARD_DIMS.ROWS; r += 1) {
    const z = BOARD_DIMS.ROW_Z[r];
    const reverse = r % 2 === 1;
    for (let i = 0; i < BOARD_DIMS.COLS; i += 1) {
      const col = reverse ? BOARD_DIMS.COLS - 1 - i : i;
      const x = BOARD_DIMS.START_X + col * BOARD_DIMS.TILE_SPACING_X;
      const tileNumber = r * BOARD_DIMS.COLS + i + 1;
      tiles.push({
        tileNumber,
        row: r,
        col,
        x,
        z,
      });
    }
  }
  return tiles;
}

export const SNAKE_TILES = Object.freeze(buildSnakeTiles());

/**
 * คืนพิกัดกึ่งกลาง (x, y, z) และมุมหันหน้า (yaw) ของตำแหน่ง 0..32
 * position = 0 คือจุดเริ่มต้นด้านซ้ายของช่อง 1
 */
export function getTileWorldPoint(position) {
  const pos = clampBoardPosition(position);
  if (pos === 0) {
    return {
      tileNumber: 0,
      x: BOARD_DIMS.START_PAD_X,
      y: BOARD_DIMS.TILE_TOP_Y,
      z: BOARD_DIMS.START_PAD_Z,
      yaw: Math.PI * 0.5, // หันหน้าไปทางช่อง 1 (+X)
    };
  }

  const tile = SNAKE_TILES[pos - 1];
  let yaw = 0;
  if (pos < GAME_CONFIG.FINISH_TILE) {
    const nextTile = SNAKE_TILES[pos];
    yaw = Math.atan2(nextTile.x - tile.x, nextTile.z - tile.z);
  } else {
    // ช่อง 32 (เส้นชัย): หันหน้าหากล้อง (+Z) เพื่อดีใจ
    yaw = 0;
  }

  return {
    tileNumber: pos,
    x: tile.x,
    y: BOARD_DIMS.TILE_TOP_Y,
    z: tile.z,
    yaw,
  };
}

/**
 * คำนวณพิกัดจุดเริ่มต้น (ช่อง 0) แบบไม่ทับกันสำหรับตัวละครจิบิ 1..30 ตัว
 * - 1 ตัว: ยืนบนแท่นจุดเริ่มด้านซ้ายของช่อง 1 (ขนาดใหญ่เด่น)
 * - 2..4 ตัว: ยืนบนแท่นจุดเริ่มแบบกระจายไม่ชนกัน
 * - 5..30 ตัว: จัดแถวสมดุลเต็มลานเริ่มต้นด้านหน้า (z = 8.05..9.50)
 */
function computeStartSlotPosition(idx, count) {
  if (count === 1) {
    return { x: BOARD_DIMS.START_PAD_X, y: BOARD_DIMS.TILE_TOP_Y, z: BOARD_DIMS.START_PAD_Z, scale: 1.0 };
  }
  if (count === 2) {
    const dx = idx === 0 ? -0.52 : 0.52;
    return {
      x: BOARD_DIMS.START_PAD_X + dx,
      y: BOARD_DIMS.TILE_TOP_Y,
      z: BOARD_DIMS.START_PAD_Z,
      scale: 0.82,
    };
  }
  if (count <= 4) {
    const offsets = [
      [-0.56, -0.5],
      [0.56, -0.5],
      [-0.56, 0.5],
      [0.56, 0.5],
    ];
    const o = offsets[idx];
    return {
      x: BOARD_DIMS.START_PAD_X + o[0],
      y: BOARD_DIMS.TILE_TOP_Y,
      z: BOARD_DIMS.START_PAD_Z + o[1],
      scale: 0.72,
    };
  }

  // จัดลานหน้าแถวแรกให้กระจายสมดุลเต็มความกว้างลานเขียว (2 แถว สูงสุดแถวละ 15 ตัว)
  const rows = count <= 10 ? 1 : 2;
  const cols = Math.ceil(count / rows);
  const row = Math.floor(idx / cols);
  const col = idx % cols;
  const itemsInRow = row === rows - 1 ? count - row * cols : cols;

  const stepX = itemsInRow <= 1 ? 0 : Math.min(2.35, 23.0 / (itemsInRow - 1));
  const rowWidth = (itemsInRow - 1) * stepX;
  const x = -rowWidth * 0.5 + col * stepX;
  const z = rows === 1 ? 8.75 : row === 0 ? 8.05 : 9.5;
  const scale = count <= 14 ? 0.92 : count <= 22 ? 0.84 : 0.72;
  return { x, y: 0.14, z, scale };
}

/**
 * คำนวณพิกัดย่อยภายในช่อง 1..32 แบบไม่ให้ตัวละครจิบิทับกันแม้มีทีมคู่ (2 ตัว) หรือหลายทีมยืนช่องเดียวกัน
 */
function computeTileSubSlot(tileCenter, idx, count) {
  if (count === 1) {
    return { x: tileCenter.x, y: BOARD_DIMS.TILE_TOP_Y, z: tileCenter.z + 0.12, scale: 1.0 };
  }
  if (count === 2) {
    // ทีมคู่ 2 ตัว หรือ 2 ทีมเดี่ยวบนช่องเดียวกัน: ยืนเคียงข้างกันชัดเจนไม่ซ้อนทับ
    const dx = idx === 0 ? -0.56 : 0.56;
    return { x: tileCenter.x + dx, y: BOARD_DIMS.TILE_TOP_Y, z: tileCenter.z + 0.1, scale: 0.82 };
  }
  if (count <= 4) {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const dx = col === 0 ? -0.58 : 0.58;
    const dz = row === 0 ? -0.46 : 0.52;
    return { x: tileCenter.x + dx, y: BOARD_DIMS.TILE_TOP_Y, z: tileCenter.z + dz, scale: 0.72 };
  }
  if (count <= 9) {
    const cols = 3;
    const rows = Math.ceil(count / cols);
    const row = Math.floor(idx / cols);
    const col = idx % cols;
    const itemsInRow = row === rows - 1 ? count - row * cols : cols;
    const dx = itemsInRow === 1 ? 0 : (col - (itemsInRow - 1) * 0.5) * 0.78;
    const dz = rows === 1 ? 0 : (row - (rows - 1) * 0.5) * 0.74;
    return { x: tileCenter.x + dx, y: BOARD_DIMS.TILE_TOP_Y, z: tileCenter.z + dz, scale: 0.62 };
  }

  // กรณีหนักสุด (> 9 ตัวบนช่องเดียวกัน เช่น การทดสอบความเครียด): จัดกริดขยายให้ระยะทุกคู่ >= 0.78
  const cols = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  const row = Math.floor(idx / cols);
  const col = idx % cols;
  const itemsInRow = row === rows - 1 ? count - row * cols : cols;
  const step = 0.8;
  const dx = (col - (itemsInRow - 1) * 0.5) * step;
  const dz = (row - (rows - 1) * 0.5) * step;
  return { x: tileCenter.x + dx, y: BOARD_DIMS.TILE_TOP_Y, z: tileCenter.z + dz, scale: 0.56 };
}

/**
 * คำนวณพิกัดจัดวางแบบไม่ซ้อนกันสำหรับตัวละครทั้งหมดบนสนาม 32 ช่อง
 * รับรายการตัวละคร: [{ id, teamId, distance (0..32) }, ...]
 * คืน Map<id, { x, y, z, yaw, tileNumber, scale, crowdCount }>
 */
export function computeNonOverlappingLayout(actors) {
  const groups = new Map();

  for (let i = 0; i < actors.length; i += 1) {
    const actor = actors[i];
    const tileNumber = clampBoardPosition(actor.distance);
    let list = groups.get(tileNumber);
    if (!list) {
      list = [];
      groups.set(tileNumber, list);
    }
    list.push(actor);
  }

  const result = new Map();

  groups.forEach((list, tileNumber) => {
    // เรียงลำดับตาม teamId และ id ให้เพื่อนร่วมทีมคู่ยืนข้างกันและตำแหน่งเสถียร
    const sorted = list.slice().sort((a, b) => {
      if (a.teamId !== b.teamId) return String(a.teamId).localeCompare(String(b.teamId));
      return String(a.id).localeCompare(String(b.id));
    });

    const basePt = getTileWorldPoint(tileNumber);
    const count = sorted.length;

    for (let idx = 0; idx < count; idx += 1) {
      const actor = sorted[idx];
      const pos =
        tileNumber === 0
          ? computeStartSlotPosition(idx, count)
          : computeTileSubSlot(basePt, idx, count);

      // บนกระดานลูกกวาดหันหน้าเฉียงหากล้องเล็กน้อยตามแนว mockup.js เพื่อเห็นหน้าตาน่ารักชัด
      const yaw =
        tileNumber === 0
          ? -pos.x * 0.02
          : tileNumber === GAME_CONFIG.FINISH_TILE
          ? 0
          : -pos.x * 0.025;

      result.set(actor.id, {
        x: pos.x,
        y: pos.y,
        z: pos.z,
        yaw,
        tileNumber,
        scale: pos.scale,
        crowdCount: count,
      });
    }
  });

  return result;
}
