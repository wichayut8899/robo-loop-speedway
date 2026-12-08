// ตัวจัดการฉาก 3D หลักของ Robo-Loop Speedway
// กล้องคงที่เห็นทั้งสนาม ไม่มีของบังลู่ ไม่มีเงาเรียลไทม์ รองรับ 30 ตัวละครไม่ซ้อนกัน

import * as THREE from 'three';
import { getCharacterById } from '../../../shared/characters.js';
import {
  TRACK_DIMS,
  computeNonOverlappingLayout,
} from '../../../shared/trackMath.js';
import { createWebGL1Renderer } from './RendererSetup.js';
import { buildBoardGroup } from './BoardBuilder.js';
import { createRobotMesh, createTeamHighlightRing } from './RobotFactory.js';
import { NameTagOverlay } from './NameTagOverlay.js';
import { PerfMonitor } from './PerfMonitor.js';

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class GameScene {
  constructor(webglCanvas, overlayCanvas) {
    this.webglCanvas = webglCanvas;
    this.overlayCanvas = overlayCanvas;

    // 1) WebGL 1 Renderer
    const setup = createWebGL1Renderer(webglCanvas);
    this.renderer = setup.renderer;
    this.rendererInfo = setup.info;

    // 2) Scene & แสงสว่างสไตล์ของเล่นสดใส (ไม่มีเงาเรียลไทม์)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#c8ecfa');

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xc7d2fe, 1.05);
    hemiLight.position.set(0, 30, 0);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffdf2, 0.85);
    keyLight.position.set(16, 36, 22);
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.35);
    fillLight.position.set(-18, 22, -16);
    this.scene.add(fillLight);

    // 3) กล้องคงที่เห็นทั้งสนามครบ 12 ช่อง 3 ลู่
    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 1, 160);
    this.cameraLookAt = new THREE.Vector3(0, 0, 0.4);

    // 4) สร้างโต๊ะทดลองและสนามแข่ง 12 ช่อง 3 ลู่
    this.boardGroup = buildBoardGroup();
    this.scene.add(this.boardGroup);

    // 5) กลุ่มเก็บหุ่นยนต์ 30 ตัว + วงแหวนไฮไลต์ทีมตัวเอง (สูงสุด 2 ตัวสำหรับทีมคู่)
    this.robotsGroup = new THREE.Group();
    this.robotsGroup.name = 'RobotsGroup';
    this.scene.add(this.robotsGroup);

    this.robotEntries = new Map(); // id -> { mesh, actor, current, target, hopPhase }
    this.ownTeamId = null;

    this.highlightRings = [createTeamHighlightRing(), createTeamHighlightRing()];
    for (let i = 0; i < this.highlightRings.length; i += 1) {
      this.scene.add(this.highlightRings[i]);
    }

    // 6) 2D Canvas ป้ายชื่อภาษาไทย + ตัววัด FPS / Triangles / Draw Calls
    this.nameTagOverlay = new NameTagOverlay(overlayCanvas);
    this.perfMonitor = new PerfMonitor(this.renderer, this.rendererInfo);

    this.rafId = null;
    this.lastTickTime = performance.now();
    this.elapsedTime = 0;
    this.isRunning = false;
    this.viewPaused = false;

    this._handleResize = this.resize.bind(this);
    this._animate = this.animate.bind(this);
  }

  setPausedForView(paused) {
    this.viewPaused = Boolean(paused);
    if (!this.viewPaused) {
      this.lastTickTime = performance.now();
      this.resize();
    }
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.resize();
    window.addEventListener('resize', this._handleResize);
    this.lastTickTime = performance.now();
    this.rafId = requestAnimationFrame(this._animate);
  }

  stop() {
    this.isRunning = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this._handleResize);
  }

  dispose() {
    this.stop();
    this.renderer.dispose();
  }

  setPerfCallback(fn) {
    this.perfMonitor.setUpdateCallback(fn);
  }

  setOwnTeamId(teamId) {
    this.ownTeamId = teamId;
  }

  setShowAllNameTags(showAll) {
    this.nameTagOverlay.setShowAllTags(showAll);
  }

  /**
   * คำนวณระยะกล้องคงที่ตามสัดส่วนหน้าจอเพื่อให้เห็นทั้งสนามเสมอโดยไม่บังลู่และไม่ตัดขอบ
   */
  resize() {
    const parent = this.webglCanvas.parentElement;
    const width = parent ? parent.clientWidth : window.innerWidth;
    const height = parent ? parent.clientHeight : window.innerHeight;
    const safeW = Math.max(320, width);
    const safeH = Math.max(240, height);
    const aspect = safeW / safeH;

    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    // มุมก้มคงที่ ~56 องศา เห็นครบทุกช่องทั้งทางตรงบน-ล่างและโค้งซ้าย-ขวา
    const halfFovRad = THREE.MathUtils.degToRad(this.camera.fov * 0.5);
    const tanHalfV = Math.tan(halfFovRad);
    const tanHalfH = tanHalfV * aspect;

    // ครอบคลุมทั้งสนามรวมป้ายช่องรอบนอก (ครึ่งความกว้าง ~23.8, ครึ่งความลึกที่ฉาย ~15.4)
    const distForWidth = 23.8 / tanHalfH;
    const distForHeight = 15.4 / tanHalfV;
    const dist = Math.max(distForWidth, distForHeight, 38.0);

    const elevRad = THREE.MathUtils.degToRad(57);
    const camY = Math.sin(elevRad) * dist;
    const camZ = Math.cos(elevRad) * dist + 0.6;

    this.camera.position.set(0, camY, camZ);
    this.camera.lookAt(this.cameraLookAt);

    this.renderer.setSize(safeW, safeH, false);
    this.nameTagOverlay.resize(safeW, safeH, window.devicePixelRatio || 1);
  }

  /**
   * อัปเดตรายการตัวละครทั้งหมดบนสนาม (รองรับสูงสุด 30 ตัว จัดเรียงไม่ให้ซ้อนกัน)
   * actors: [{ id, name, teamId, characterId, lane, distance, isDisconnected }]
   * instant: ถ้า true ย้ายทันทีไม่มีแอนิเมชันเลื่อน
   */
  syncActors(actors, instant) {
    const layoutMap = computeNonOverlappingLayout(actors);
    const seenIds = new Set();

    for (let i = 0; i < actors.length; i += 1) {
      const actor = actors[i];
      seenIds.add(actor.id);
      const slot = layoutMap.get(actor.id);
      if (!slot) continue;

      let entry = this.robotEntries.get(actor.id);
      const charDef = getCharacterById(actor.characterId);

      if (!entry) {
        const mesh = createRobotMesh(actor.characterId);
        mesh.position.set(slot.x, slot.y, slot.z);
        mesh.rotation.y = slot.yaw;
        this.robotsGroup.add(mesh);

        entry = {
          mesh,
          characterId: actor.characterId,
          actor: { ...actor, color: charDef.primary },
          current: { x: slot.x, y: slot.y, z: slot.z, yaw: slot.yaw },
          target: { x: slot.x, y: slot.y, z: slot.z, yaw: slot.yaw },
          hopOffset: (i * 0.73) % (Math.PI * 2),
          moving: false,
        };
        this.robotEntries.set(actor.id, entry);
      } else {
        // เปลี่ยนโมเดลหากผู้เล่นสลับตัวละครใน Lobby
        if (entry.characterId !== actor.characterId) {
          this.robotsGroup.remove(entry.mesh);
          const newMesh = createRobotMesh(actor.characterId);
          newMesh.position.copy(entry.mesh.position);
          newMesh.rotation.copy(entry.mesh.rotation);
          this.robotsGroup.add(newMesh);
          entry.mesh = newMesh;
          entry.characterId = actor.characterId;
        }
        entry.actor = { ...actor, color: charDef.primary };

        const movedDist = Math.hypot(
          slot.x - entry.target.x,
          slot.z - entry.target.z
        );
        entry.target = { x: slot.x, y: slot.y, z: slot.z, yaw: slot.yaw };

        if (instant) {
          entry.current = { x: slot.x, y: slot.y, z: slot.z, yaw: slot.yaw };
          entry.mesh.position.set(slot.x, slot.y, slot.z);
          entry.mesh.rotation.y = slot.yaw;
          entry.moving = false;
        } else if (movedDist > 0.05) {
          entry.moving = true;
        }
      }
    }

    // ลบหุ่นยนต์ที่ออกจากห้องแล้ว
    this.robotEntries.forEach((entry, id) => {
      if (!seenIds.has(id)) {
        this.robotsGroup.remove(entry.mesh);
        this.robotEntries.delete(id);
      }
    });

    this.perfMonitor.setActorCount(this.robotEntries.size);
  }

  animate(now) {
    if (!this.isRunning) return;
    this.rafId = requestAnimationFrame(this._animate);
    if (document.hidden || this.viewPaused) {
      this.lastTickTime = now;
      return;
    }

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTickTime) / 1000));
    this.lastTickTime = now;
    this.elapsedTime += dt;

    const smoothFactor = 1 - Math.exp(-8.5 * dt);
    const overlayActors = [];
    let ringIdx = 0;

    this.robotEntries.forEach((entry) => {
      const cur = entry.current;
      const tgt = entry.target;

      const dx = tgt.x - cur.x;
      const dz = tgt.z - cur.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.015) {
        cur.x += dx * smoothFactor;
        cur.z += dz * smoothFactor;
        // หันหน้าไปทางที่กำลังเดิน
        const moveYaw = Math.atan2(dx, dz);
        cur.yaw = lerpAngle(cur.yaw, moveYaw, smoothFactor);
        entry.moving = true;
      } else {
        cur.x = tgt.x;
        cur.z = tgt.z;
        cur.yaw = lerpAngle(cur.yaw, tgt.yaw, smoothFactor);
        entry.moving = false;
      }

      // แอนิเมชันกระเด้งเบา ๆ สไตล์ของเล่นเวลาเดิน หรือหายใจเบา ๆ เมื่อยืนนิ่ง
      const isOwnTeam = this.ownTeamId !== null && entry.actor.teamId === this.ownTeamId;
      let bobY = 0;
      if (entry.moving) {
        bobY = Math.abs(Math.sin(this.elapsedTime * 11 + entry.hopOffset)) * 0.28;
      } else if (isOwnTeam) {
        bobY = (Math.sin(this.elapsedTime * 4.5 + entry.hopOffset) * 0.5 + 0.5) * 0.08;
      }

      entry.mesh.position.set(cur.x, TRACK_DIMS.TRACK_TOP_Y + bobY, cur.z);
      entry.mesh.rotation.y = cur.yaw;

      // ไฮไลต์วงแหวนสีทองใต้เท้าทีมตัวเอง
      if (isOwnTeam && ringIdx < this.highlightRings.length) {
        const ring = this.highlightRings[ringIdx];
        ring.visible = true;
        ring.position.set(cur.x, TRACK_DIMS.TRACK_TOP_Y + 0.025, cur.z);
        const pulse = 1.0 + Math.sin(this.elapsedTime * 5.2) * 0.1;
        ring.scale.set(pulse, 1, pulse);
        ringIdx += 1;
      }

      overlayActors.push({
        id: entry.actor.id,
        name: entry.actor.name,
        teamId: entry.actor.teamId,
        color: entry.actor.color,
        isOwnTeam,
        isDisconnected: Boolean(entry.actor.isDisconnected),
        worldPos: { x: cur.x, y: TRACK_DIMS.TRACK_TOP_Y + bobY, z: cur.z },
      });
    });

    // ซ่อนวงแหวนไฮไลต์ที่ไม่ได้ใช้งาน
    for (let i = ringIdx; i < this.highlightRings.length; i += 1) {
      this.highlightRings[i].visible = false;
    }

    this.renderer.render(this.scene, this.camera);
    this.perfMonitor.endFrame();
    this.nameTagOverlay.render(this.camera, overlayActors);
  }
}
