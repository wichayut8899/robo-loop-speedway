// ป้ายชื่อภาษาไทย 30 ตัวละครบน 2D Canvas Overlay (0 WebGL Draw Calls + สระ/วรรณยุกต์ไทยคมชัด)
// รองรับการไฮไลต์ทีมตัวเองและช่วยขยับป้ายที่ซ้อนกันในแนวตั้งให้อ่านได้ครบ

import * as THREE from 'three';

const tempVec = new THREE.Vector3();

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export class NameTagOverlay {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.showAllTags = true;
    this.lastDrawTime = 0;
  }

  resize(width, height, dpr) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.dpr = Math.min(dpr || 1, 1.5);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = this.width + 'px';
    this.canvas.style.height = this.height + 'px';
  }

  setShowAllTags(flag) {
    this.showAllTags = Boolean(flag);
  }

  /**
   * วาดป้ายชื่อตัวละครทั้งหมดโดยแปลงพิกัด 3D -> 2D
   * actors: [{ id, name, teamId, color, isOwnTeam, isActiveResponder, isDisconnected, worldPos }]
   */
  render(camera, actors) {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    if (!actors || actors.length === 0) {
      ctx.restore();
      return;
    }

    const projected = [];
    const halfW = this.width * 0.5;
    const halfH = this.height * 0.5;

    for (let i = 0; i < actors.length; i += 1) {
      const a = actors[i];
      if (!this.showAllTags && !a.isOwnTeam) continue;

      tempVec.set(a.worldPos.x, a.worldPos.y + 1.18, a.worldPos.z);
      tempVec.project(camera);

      // ข้ามถ้าอยู่หลังกล้อง
      if (tempVec.z > 1) continue;

      const sx = tempVec.x * halfW + halfW;
      const sy = -tempVec.y * halfH + halfH;

      const labelText = a.isOwnTeam ? '★ ' + a.name : a.name;
      const fontSize = a.isOwnTeam ? 13 : 11;
      ctx.font = (a.isOwnTeam ? '700 ' : '600 ') + fontSize + 'px Kanit, "Leelawadee UI", Tahoma, sans-serif';
      const textWidth = ctx.measureText(labelText).width;
      const padX = a.isOwnTeam ? 9 : 6;
      const dotSpace = 11;
      const boxW = Math.ceil(textWidth + padX * 2 + dotSpace);
      const boxH = a.isOwnTeam ? 24 : 19;

      projected.push({
        actor: a,
        labelText,
        fontSize,
        anchorX: sx,
        anchorY: sy,
        x: sx - boxW * 0.5,
        y: sy - boxH - 4,
        w: boxW,
        h: boxH,
        priority: a.isOwnTeam ? 2 : 1,
      });
    }

    // จัดเรียงและแยกป้ายที่ทับกันเบา ๆ (O(n^2) สำหรับ n <= 30 รวดเร็วมาก < 0.1 ms)
    projected.sort((a, b) => {
      if (a.priority !== b.priority) return b.priority - a.priority;
      return a.anchorY - b.anchorY;
    });

    const placed = [];
    for (let i = 0; i < projected.length; i += 1) {
      const item = projected[i];
      // จำกัดให้อยู่ในกรอบจอ
      item.x = Math.max(4, Math.min(this.width - item.w - 4, item.x));
      item.y = Math.max(4, Math.min(this.height - item.h - 4, item.y));

      // ถ้าป้ายชนกับป้ายที่วางแล้ว ให้เลื่อนขึ้นหรือลงอย่างนุ่มนวล
      for (let attempt = 0; attempt < 8; attempt += 1) {
        let overlaps = false;
        for (let j = 0; j < placed.length; j += 1) {
          const p = placed[j];
          if (
            item.x < p.x + p.w + 2 &&
            item.x + item.w + 2 > p.x &&
            item.y < p.y + p.h + 2 &&
            item.y + item.h + 2 > p.y
          ) {
            overlaps = true;
            // สลับทิศเลื่อนขึ้น/ลงเพื่อไม่ให้ป้ายลอยไกลจากตัวหุ่นเกินไป
            const step = (Math.floor(attempt / 2) + 1) * (item.h + 2);
            const dir = attempt % 2 === 0 ? -1 : 1;
            item.y = Math.max(
              4,
              Math.min(this.height - item.h - 4, item.anchorY - item.h - 4 + dir * step)
            );
            break;
          }
        }
        if (!overlaps) break;
      }
      placed.push(item);
    }

    // วาดป้ายคนอื่นก่อน แล้วค่อยวาดทีมตัวเองทับด้านบนสุด
    placed.sort((a, b) => a.priority - b.priority);

    for (let i = 0; i < placed.length; i += 1) {
      const item = placed[i];
      const a = item.actor;

      // เส้นชี้บาง ๆ ถ้าป้ายถูกเลื่อนออกจากหัวหุ่นเกิน 10 px
      const centerX = item.x + item.w * 0.5;
      const bottomY = item.y + item.h;
      const dist = Math.hypot(centerX - item.anchorX, bottomY - item.anchorY);
      if (dist > 10) {
        ctx.strokeStyle = a.isOwnTeam ? 'rgba(250, 204, 21, 0.9)' : 'rgba(15, 23, 42, 0.35)';
        ctx.lineWidth = a.isOwnTeam ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(item.anchorX, item.anchorY);
        ctx.lineTo(centerX, bottomY);
        ctx.stroke();
      }

      // พื้นหลังและกรอบป้าย
      drawRoundedRect(ctx, item.x, item.y, item.w, item.h, 8);
      if (a.isOwnTeam) {
        ctx.fillStyle = '#fef08a';
        ctx.fill();
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = '#b45309';
        ctx.stroke();
      } else if (a.isDisconnected) {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.82)';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#94a3b8';
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = 'rgba(30, 41, 59, 0.45)';
        ctx.stroke();
      }

      // จุดสีประจำหุ่น
      ctx.beginPath();
      ctx.arc(item.x + 8, item.y + item.h * 0.5, a.isOwnTeam ? 4.2 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = a.color || '#3b82f6';
      ctx.fill();

      // ข้อความชื่อเล่นภาษาไทย
      ctx.font =
        (a.isOwnTeam ? '700 ' : '600 ') +
        item.fontSize +
        'px Kanit, "Leelawadee UI", Tahoma, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = a.isOwnTeam ? '#78350f' : a.isDisconnected ? '#64748b' : '#0f172a';
      ctx.fillText(item.labelText, item.x + 15, item.y + item.h * 0.5 + 0.5);
    }

    ctx.restore();
  }
}
