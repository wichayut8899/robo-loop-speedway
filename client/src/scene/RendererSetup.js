// ตั้งค่า Three.js 0.162.0 บังคับใช้ WebGL1Renderer เพื่อรองรับ Intel HD Graphics / Chrome 109 (WebGL 1 เท่านั้น)

import * as THREE from 'three';

/**
 * สร้าง WebGL1Renderer ที่เหมาะกับเครื่องเป้าหมาย (i3-2100 / Intel HD / RAM 4 GB / Chrome 109)
 * - บังคับ WebGL 1 (WebGL1Renderer)
 * - ปิด shadowMap (ไม่มีเงาเรียลไทม์)
 * - คุม pixelRatio ไม่เกิน 1.25 เพื่อลดภาระ Fill-rate บน Intel HD Graphics
 */
export function createWebGL1Renderer(canvas) {
  const renderer = new THREE.WebGL1Renderer({
    canvas,
    antialias: true,
    alpha: false,
    depth: true,
    stencil: false,
    powerPreference: 'default',
    preserveDrawingBuffer: false,
  });

  // คุม pixelRatio = 1 เพื่อลดภาระ Fill-rate บน Intel HD Graphics รุ่นเก่า
  const dpr = Math.min(window.devicePixelRatio || 1, 1);
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const gl = renderer.getContext();
  const glVersion = gl ? gl.getParameter(gl.VERSION) : 'unknown';
  const glRenderer = gl ? gl.getParameter(gl.RENDERER) : 'unknown';

  return {
    renderer,
    info: {
      isWebGL2: Boolean(renderer.capabilities && renderer.capabilities.isWebGL2),
      glVersion: String(glVersion),
      glRenderer: String(glRenderer),
      pixelRatio: dpr,
    },
  };
}
