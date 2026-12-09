// ป้ายชื่อขนาดเล็กบนหัวตัวละครจิบิ (0 WebGL Draw Calls + สระ/วรรณยุกต์ไทยคมชัด)
// วาดมงกุฎอันดับ 1 และดาวทีมตัวเองด้วยเส้นเวกเตอร์บน Canvas 2D (ไม่ใช้ emoji เพื่อความสวยงามบน Windows 8.1)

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

/**
 * วาดไอคอนมงกุฎทองแบบเวกเตอร์ขนาดเล็กสำหรับอันดับ 1
 */
function drawMiniCrown(ctx, cx, cy, size) {
  const w = size;
  const h = size * 0.72;
  const x0 = cx - w * 0.5;
  const y0 = cy + h * 0.48;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x0 - w * 0.06, y0 - h * 0.85);
  ctx.lineTo(x0 + w * 0.26, y0 - h * 0.35);
  ctx.lineTo(cx, y0 - h);
  ctx.lineTo(x0 + w * 0.74, y0 - h * 0.35);
  ctx.lineTo(x0 + w * 1.06, y0 - h * 0.85);
  ctx.lineTo(x0 + w, y0);
  ctx.closePath();
  ctx.fillStyle = '#fbbf24';
  ctx.fill();
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = '#92400e';
  ctx.stroke();
}

/**
 * วาดไอคอนดาวเวกเตอร์ขนาดเล็กสำหรับทีมตัวเอง
 */
function drawMiniStar(ctx, cx, cy, outerR, innerR) {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#f59e0b';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#78350f';
  ctx.stroke();
}

export class NameTagOverlay {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.showAllTags = true;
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
   * วาดป้ายชื่อขนาดเล็กเหนือหัวจิบิทุกตัวโดยแปลงพิกัด 3D -> 2D
   * actors: [{ id, name, teamId, color, isOwnTeam, isLeader, animMood, isDisconnected, worldPos }]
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
      if (!this.showAllTags && !a.isOwnTeam && !a.isLeader && !a.isPodium) continue;

      tempVec.set(a.worldPos.x, a.worldPos.y, a.worldPos.z);
      tempVec.project(camera);

      // ข้ามถ้าอยู่หลังกล้อง
      if (tempVec.z > 1) continue;

      const sx = tempVec.x * halfW + halfW;
      const sy = -tempVec.y * halfH + halfH;

      const labelText = a.isOwnTeam ? a.name + ' (เรา)' : a.name;
      const isSpecial = a.isOwnTeam || a.isLeader || a.isPodium;
      const fontSize = a.isPodium
        ? a.isLeader
          ? 13.5
          : 12.5
        : a.isOwnTeam
        ? 11.5
        : a.isLeader
        ? 11
        : 10;
      ctx.font = (isSpecial ? '700 ' : '600 ') + fontSize + 'px Mitr, "Leelawadee UI", Tahoma, sans-serif';
      const textWidth = ctx.measureText(labelText).width;

      const leftIconW = a.isLeader ? 15 : a.isOwnTeam ? 13 : a.isPodium ? 11 : 9;
      const padLeft = a.isPodium ? 6 : 5;
      const padRight = a.isPodium ? 7 : 6;
      const boxW = Math.ceil(textWidth + padLeft + leftIconW + padRight);
      const boxH = a.isPodium
        ? a.isLeader
          ? 23
          : 21
        : a.isOwnTeam
        ? 19
        : a.isLeader
        ? 18
        : 16;

      projected.push({
        actor: a,
        labelText,
        fontSize,
        leftIconW,
        padLeft,
        anchorX: sx,
        anchorY: sy,
        x: sx - boxW * 0.5,
        y: sy - boxH - 2,
        w: boxW,
        h: boxH,
        priority: a.isOwnTeam ? 3 : a.isLeader ? 2 : 1,
      });
    }

    // จัดเรียงและเลี่ยงการซ้อนทับกันเบา ๆ (O(n^2) สำหรับ n <= 30 รวดเร็วมาก)
    projected.sort((a, b) => {
      if (a.priority !== b.priority) return b.priority - a.priority;
      return a.anchorY - b.anchorY;
    });

    const placed = [];
    for (let i = 0; i < projected.length; i += 1) {
      const item = projected[i];
      item.x = Math.max(4, Math.min(this.width - item.w - 4, item.x));
      item.y = Math.max(4, Math.min(this.height - item.h - 4, item.y));

      for (let attempt = 0; attempt < 6; attempt += 1) {
        let overlaps = false;
        for (let j = 0; j < placed.length; j += 1) {
          const p = placed[j];
          if (
            item.x < p.x + p.w + 2 &&
            item.x + item.w + 2 > p.x &&
            item.y < p.y + p.h + 1 &&
            item.y + item.h + 1 > p.y
          ) {
            overlaps = true;
            const step = (Math.floor(attempt / 2) + 1) * (item.h + 2);
            const dir = attempt % 2 === 0 ? -1 : 1;
            item.y = Math.max(
              4,
              Math.min(this.height - item.h - 4, item.anchorY - item.h - 2 + dir * step)
            );
            break;
          }
        }
        if (!overlaps) break;
      }
      placed.push(item);
    }

    // วาดป้ายทั่วไปก่อน แล้วค่อยวาดอันดับ 1 และทีมตัวเองไว้ด้านบนสุด
    placed.sort((a, b) => a.priority - b.priority);

    for (let i = 0; i < placed.length; i += 1) {
      const item = placed[i];
      const a = item.actor;

      // พื้นหลังและกรอบป้ายขนาดกะทัดรัด
      drawRoundedRect(ctx, item.x, item.y, item.w, item.h, 9);
      if (a.isOwnTeam) {
        ctx.fillStyle = '#fef08a';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#d97706';
        ctx.stroke();
      } else if (a.isLeader) {
        ctx.fillStyle = '#fffbeb';
        ctx.fill();
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = '#f59e0b';
        ctx.stroke();
      } else if (a.isDisconnected) {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#94a3b8';
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = 'rgba(74, 42, 85, 0.42)';
        ctx.stroke();
      }

      // ไอคอนด้านซ้าย: มงกุฎ (อันดับ 1) / ดาว (ทีมเรา) / จุดสีเสื้อ (ทั่วไป)
      const iconCenterX = item.x + item.padLeft + item.leftIconW * 0.42;
      const midY = item.y + item.h * 0.5;
      if (a.isLeader) {
        drawMiniCrown(ctx, iconCenterX, midY, 9.5);
      } else if (a.isOwnTeam) {
        drawMiniStar(ctx, iconCenterX, midY, 4.6, 2.1);
      } else {
        ctx.beginPath();
        ctx.arc(iconCenterX, midY, 3.1, 0, Math.PI * 2);
        ctx.fillStyle = a.color || '#3b82f6';
        ctx.fill();
      }

      // ข้อความชื่อเล่นภาษาไทย
      ctx.font =
        (a.isOwnTeam || a.isLeader || a.isPodium ? '700 ' : '600 ') +
        item.fontSize +
        'px Mitr, "Leelawadee UI", Tahoma, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = a.isOwnTeam ? '#78350f' : a.isDisconnected ? '#64748b' : '#2b1b3d';
      ctx.fillText(item.labelText, item.x + item.padLeft + item.leftIconW, midY + 0.5);

      // สัญลักษณ์ "?" กะทัดรัดข้างป้ายเวลาตัวละครกำลังทำท่างง (ตอบผิด/โดนบั๊ก)
      if (a.animMood === 'confused') {
        const bx = item.x + item.w + 7;
        const by = item.y + 4;
        ctx.beginPath();
        ctx.arc(bx, by, 7, 0, Math.PI * 2);
        ctx.fillStyle = '#fff1f2';
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = '#e11d48';
        ctx.stroke();
        ctx.font = '700 10px Kanit, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#be123c';
        ctx.fillText('?', bx, by + 0.5);
      }
    }

    ctx.restore();
  }
}
