// ระบบฝุ่นประกายลูกกวาดตอนตัวละครเดิน/กระโดด (ใช้แค่ 1 WebGL Draw Call สำหรับทุกตัวละครรวมกัน)
// WebGL 1 friendly: THREE.Points + Texture ขนาด POT 64×64 + Vertex Colors

import * as THREE from 'three';

const MAX_PARTICLES = 96;
const SPARKLE_PALETTE = [0xffd93b, 0xff7eb0, 0x5ccbff, 0x6fe0a0, 0xffffff];

function createSparkleTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 64, 64);

  // แสงฟุ้งกลมอ่อน + ดาว 4 แฉกคมชัดตรงกลาง
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.42, 'rgba(255, 255, 255, 0.72)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  ctx.beginPath();
  ctx.moveTo(32, 6);
  ctx.quadraticCurveTo(34, 28, 58, 32);
  ctx.quadraticCurveTo(34, 36, 32, 58);
  ctx.quadraticCurveTo(30, 36, 6, 32);
  ctx.quadraticCurveTo(30, 28, 32, 6);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class SparkleSystem {
  constructor() {
    this.positions = new Float32Array(MAX_PARTICLES * 3);
    this.colors = new Float32Array(MAX_PARTICLES * 3);
    this.particles = [];
    this.cursor = 0;
    this.activeCount = 0;

    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      this.positions[i * 3] = 0;
      this.positions[i * 3 + 1] = -999;
      this.positions[i * 3 + 2] = 0;
      this.colors[i * 3] = 1;
      this.colors[i * 3 + 1] = 1;
      this.colors[i * 3 + 2] = 1;
      this.particles.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.6,
        r: 1,
        g: 1,
        b: 1,
      });
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.62,
      map: createSparkleTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      sizeAttenuation: true,
    });

    this.points = new THREE.Points(geom, mat);
    this.points.name = 'MoveSparkleDust';
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  /**
   * ปล่อยฝุ่นประกายลูกกวาดเล็ก ๆ ตรงตำแหน่งเท้าตอนออกตัวหรือลงพื้น
   */
  emitBurst(x, y, z, count, tintHex) {
    const n = Math.min(12, count || 6);
    const tmpColor = new THREE.Color();

    for (let i = 0; i < n; i += 1) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;
      const p = this.particles[idx];

      const angle = (Math.PI * 2 * i) / n + Math.random() * 0.6;
      const speed = 0.7 + Math.random() * 1.1;
      p.active = true;
      p.x = x + Math.cos(angle) * 0.18;
      p.y = y + 0.16 + Math.random() * 0.18;
      p.z = z + Math.sin(angle) * 0.18;
      p.vx = Math.cos(angle) * speed;
      p.vy = 1.1 + Math.random() * 1.2;
      p.vz = Math.sin(angle) * speed;
      p.age = 0;
      p.life = 0.45 + Math.random() * 0.35;

      const hex = i % 2 === 0 && tintHex ? tintHex : SPARKLE_PALETTE[(idx + i) % SPARKLE_PALETTE.length];
      tmpColor.set(hex);
      p.r = tmpColor.r;
      p.g = tmpColor.g;
      p.b = tmpColor.b;

      this.positions[idx * 3] = p.x;
      this.positions[idx * 3 + 1] = p.y;
      this.positions[idx * 3 + 2] = p.z;
      this.colors[idx * 3] = p.r;
      this.colors[idx * 3 + 1] = p.g;
      this.colors[idx * 3 + 2] = p.b;
    }

    this.points.visible = true;
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  update(dt) {
    if (!this.points.visible) return;
    let alive = 0;

    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const p = this.particles[i];
      if (!p.active) continue;

      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.positions[i * 3 + 1] = -999;
        continue;
      }

      alive += 1;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 2.4 * dt;

      const fade = 1 - p.age / p.life;
      this.positions[i * 3] = p.x;
      this.positions[i * 3 + 1] = p.y;
      this.positions[i * 3 + 2] = p.z;
      this.colors[i * 3] = p.r * fade;
      this.colors[i * 3 + 1] = p.g * fade;
      this.colors[i * 3 + 2] = p.b * fade;
    }

    this.activeCount = alive;
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
    if (alive === 0) {
      this.points.visible = false;
    }
  }
}
