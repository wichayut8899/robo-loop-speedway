// ตัววัดประสิทธิภาพแบบเรียลไทม์: FPS, Frame Time, Triangles (<= 60,000), Draw Calls (<= 70), WebGL 1

import { PERF_BUDGET } from '../../../shared/constants.js';

export class PerfMonitor {
  constructor(renderer, rendererInfo) {
    this.renderer = renderer;
    this.rendererInfo = rendererInfo || {};
    this.frameCount = 0;
    this.windowStart = performance.now();
    this.lastFrameTime = this.windowStart;
    this.fps = 0;
    this.frameMs = 0;
    this.triangles = 0;
    this.drawCalls = 0;
    this.actorCount = 0;
    this.fpsSamples = [];
    this.onUpdate = null;
  }

  setUpdateCallback(fn) {
    this.onUpdate = fn;
  }

  setActorCount(count) {
    this.actorCount = count;
  }

  /**
   * เรียกหลัง renderer.render(scene, camera) ทุกเฟรม
   */
  endFrame() {
    const now = performance.now();
    const dt = now - this.lastFrameTime;
    this.lastFrameTime = now;
    this.frameMs = this.frameMs === 0 ? dt : this.frameMs * 0.85 + dt * 0.15;
    this.frameCount += 1;

    const renderInfo = this.renderer.info.render;
    this.triangles = renderInfo.triangles;
    this.drawCalls = renderInfo.calls;

    const elapsed = now - this.windowStart;
    if (elapsed >= 500) {
      this.fps = Math.round((this.frameCount * 1000) / elapsed);
      this.fpsSamples.push(this.fps);
      if (this.fpsSamples.length > 20) {
        this.fpsSamples.shift();
      }
      this.frameCount = 0;
      this.windowStart = now;

      const snapshot = this.getSnapshot();
      // เผยค่าบน window เพื่อการตรวจสอบและทดสอบอัตโนมัติ
      window.__ROBO_PERF__ = snapshot;
      if (this.onUpdate) {
        this.onUpdate(snapshot);
      }
    }
  }

  getAverageFps() {
    if (this.fpsSamples.length === 0) return this.fps;
    let sum = 0;
    for (let i = 0; i < this.fpsSamples.length; i += 1) {
      sum += this.fpsSamples[i];
    }
    return Math.round(sum / this.fpsSamples.length);
  }

  getSnapshot() {
    const avgFps = this.getAverageFps();
    const trisPass = this.triangles <= PERF_BUDGET.MAX_TRIANGLES;
    const callsPass = this.drawCalls <= PERF_BUDGET.MAX_DRAW_CALLS;
    const webgl1Pass = !this.rendererInfo.isWebGL2;

    return {
      fps: this.fps,
      avgFps,
      frameMs: Number(this.frameMs.toFixed(1)),
      triangles: this.triangles,
      maxTriangles: PERF_BUDGET.MAX_TRIANGLES,
      trisPass,
      drawCalls: this.drawCalls,
      maxDrawCalls: PERF_BUDGET.MAX_DRAW_CALLS,
      callsPass,
      isWebGL1: webgl1Pass,
      glVersion: this.rendererInfo.glVersion || 'unknown',
      glRenderer: this.rendererInfo.glRenderer || 'unknown',
      pixelRatio: this.rendererInfo.pixelRatio || 1,
      actorCount: this.actorCount,
      allBudgetPass: trisPass && callsPass && webgl1Pass,
    };
  }
}
