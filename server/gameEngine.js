// ตัวหุ้ม Authoritative GameEngine ฝั่งเซิร์ฟเวอร์ (Node 18+) พร้อมลูปเวลาแบบเรียลไทม์สำหรับขั้นที่ 3

import { GameEngine } from '../shared/gameEngine.js';
import { GAME_PHASE } from '../shared/rules.js';

export { GameEngine, GAME_PHASE };

/**
 * ตัวคุม GameEngine ด้วยนาฬิกาจริงฝั่งเซิร์ฟเวอร์ (tick ทุก 200ms)
 */
export class ServerGameRunner {
  constructor(engine, onTick) {
    this.engine = engine;
    this.onTick = typeof onTick === 'function' ? onTick : null;
    this.timer = null;
    this.lastTime = 0;
  }

  start(intervalMs) {
    if (this.timer) return;
    const stepMs = intervalMs || 200;
    this.lastTime = Date.now();
    this.timer = setInterval(() => {
      const now = Date.now();
      const dt = Math.max(0, now - this.lastTime);
      this.lastTime = now;
      this.engine.tick(dt);
      if (this.onTick) {
        this.onTick(this.engine);
      }
      if (this.engine.phase === GAME_PHASE.FINISHED) {
        this.stop();
      }
    }, stepMs);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
