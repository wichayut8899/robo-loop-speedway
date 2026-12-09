// ตัววัดประสิทธิภาพแบบเรียลไทม์: FPS, Frame Time, Triangles (<= 160,000), Draw Calls (<= 130), WebGL 1, และระดับคุณภาพ

import { PERF_BUDGET } from '../../../shared/constants.js';

export const QUALITY_LEVELS = Object.freeze([
  { level: 0, label: 'เต็มรูปแบบ', outline: true, decorations: true, antialias: true },
  { level: 1, label: 'ลดขั้น 1: ปิดเส้นขอบตัวละคร', outline: false, decorations: true, antialias: true },
  { level: 2, label: 'ลดขั้น 2: ปิดของตกแต่ง', outline: false, decorations: false, antialias: true },
  { level: 3, label: 'ลดขั้น 3: ปิดขอบเนียน', outline: false, decorations: false, antialias: false },
]);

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
    this.qualityLevel = 0;
    this.renderPaused = false;
  }

  setRenderer(renderer, rendererInfo) {
    this.renderer = renderer;
    this.rendererInfo = rendererInfo || {};
    this.fpsSamples = [];
    this.frameCount = 0;
    this.windowStart = performance.now();
  }

  setUpdateCallback(fn) {
    this.onUpdate = fn;
  }

  setActorCount(count) {
    this.actorCount = count;
  }

  setQualityLevel(level) {
    this.qualityLevel = Math.max(0, Math.min(QUALITY_LEVELS.length - 1, level));
    this.fpsSamples = [];
    this._emitSnapshot();
  }

  setRenderPaused(paused) {
    this.renderPaused = Boolean(paused);
    if (!this.renderPaused) {
      this.windowStart = performance.now();
      this.lastFrameTime = this.windowStart;
      this.frameCount = 0;
    }
    this._emitSnapshot();
  }

  _emitSnapshot() {
    const snapshot = this.getSnapshot();
    window.__ROBO_PERF__ = snapshot;
    if (this.onUpdate) {
      this.onUpdate(snapshot);
    }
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
      this._emitSnapshot();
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
    const qInfo = QUALITY_LEVELS[this.qualityLevel] || QUALITY_LEVELS[0];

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
      antialias: this.rendererInfo.antialias !== false,
      actorCount: this.actorCount,
      qualityLevel: qInfo.level,
      qualityLabel: qInfo.label,
      outlineEnabled: qInfo.outline,
      decorationsEnabled: qInfo.decorations,
      antialiasEnabled: qInfo.antialias,
      renderPaused: this.renderPaused,
      allBudgetPass: trisPass && callsPass && webgl1Pass,
    };
  }
}
