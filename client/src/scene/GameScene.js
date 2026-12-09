// ตัวจัดการฉาก 3D หลักของ Robo-Loop Speedway (สนามลูกกวาด 32 ช่อง + ตัวละครจิบิ + ความเคลื่อนไหวเบา ๆ + ระบบลดคุณภาพอัตโนมัติ)
// กล้องคงที่เห็นทั้งสนาม ไม่มีเงาเรียลไทม์ รองรับสูงสุด 30 ตัวละคร หยุดวาดช่วงคำถาม และลดคุณภาพตามลำดับ: เส้นขอบตัวละคร > ของตกแต่ง > ขอบเนียน

import * as THREE from 'three';
import { getCharacterById } from '../../../shared/characters.js';
import {
  computeNonOverlappingLayout,
  getTileWorldPoint,
} from '../../../shared/trackMath.js';
import { createWebGL1Renderer } from './RendererSetup.js';
import { buildBoardGroup, createCandySkyTexture } from './BoardBuilder.js';
import { buildPodiumGroup } from './PodiumBuilder.js';
import { selectPodiumPlacements } from '../../../shared/podiumLayout.js';
import {
  createChibiActor,
  createTeamHighlightRing,
  createLeaderCrownMesh,
} from './RobotFactory.js';
import { SparkleSystem } from './SparkleSystem.js';
import { NameTagOverlay } from './NameTagOverlay.js';
import { PerfMonitor, QUALITY_LEVELS } from './PerfMonitor.js';

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

const MAX_3D_CROWNS = 4;
const TARGET_MIN_FPS = 30;
const AUTO_DEGRADE_SUSTAIN_SEC = 8.0; // รอให้ FPS ต่ำกว่า 30 ต่อเนื่อง 8 วินาทีก่อนลดคุณภาพทีละขั้น

export class GameScene {
  constructor(webglCanvas, overlayCanvas) {
    this.webglCanvas = webglCanvas;
    this.overlayCanvas = overlayCanvas;

    // 1) WebGL 1 Renderer (ไม่มีเงาเรียลไทม์, เริ่มที่ antialias: true)
    const setup = createWebGL1Renderer(webglCanvas, { antialias: true });
    this.renderer = setup.renderer;
    this.rendererInfo = setup.info;

    // 2) Scene & ท้องฟ้าโลกลูกกวาด + แสงสว่างสดใสตาม mockup.js
    this.scene = new THREE.Scene();
    this.scene.background = createCandySkyTexture();

    const hemiLight = new THREE.HemisphereLight(0xfff8ff, 0xc79ad0, 2.05);
    hemiLight.position.set(0, 30, 0);
    this.scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xffe9bd, 1.5);
    sunLight.position.set(-7, 16, 12);
    this.scene.add(sunLight);

    // 3) กล้องคงที่เห็นทั้งเกาะลูกกวาด 32 ช่อง จุดเริ่ม และปราสาทเส้นชัย
    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.5, 200);
    this.cameraLookAt = new THREE.Vector3(0, -0.45, 0.65);

    // 4) สร้างสนาม 32 ช่องแบบทางงู 4 แถว + ปราสาทเส้นชัย + กลุ่มของตกแต่งที่ปิดได้
    const built = buildBoardGroup();
    this.boardGroup = built.group;
    this.decorationsGroup = built.decorationsGroup;
    this.animatedProps = built.animatedProps;
    this.scene.add(this.boardGroup);

    // 5) ระบบฝุ่นประกายลูกกวาดตอนเดิน (1 Draw Call)
    this.sparkleSystem = new SparkleSystem();
    this.scene.add(this.sparkleSystem.points);

    // 6) กลุ่มเก็บตัวละครจิบิ + วงแหวนไฮไลต์ทีมตัวเอง + มงกุฎทองอันดับ 1
    this.robotsGroup = new THREE.Group();
    this.robotsGroup.name = 'ChibisGroup';
    this.scene.add(this.robotsGroup);

    this.robotEntries = new Map();
    this.ownTeamId = null;
    this.mode = 'board';
    this.podiumBundle = null;
    this.podiumChibisGroup = null;
    this.podiumEntries = [];
    this.lastPodiumSig = '';

    // สถานะคุณภาพปัจจุบัน: 0 (เต็ม) -> 1 (ปิดเส้นขอบตัวละคร) -> 2 (ปิดของตกแต่ง) -> 3 (ปิดขอบเนียน)
    this.qualityLevel = 0;
    this.outlineEnabled = true;
    this.decorationsEnabled = true;
    this.antialiasEnabled = true;
    this.lowFpsElapsedSec = 0;

    this.highlightRings = [createTeamHighlightRing(), createTeamHighlightRing()];
    for (let i = 0; i < this.highlightRings.length; i += 1) {
      this.scene.add(this.highlightRings[i]);
    }

    this.leaderCrowns = [];
    for (let i = 0; i < MAX_3D_CROWNS; i += 1) {
      const crown = createLeaderCrownMesh();
      this.leaderCrowns.push(crown);
      this.scene.add(crown);
    }

    // 7) 2D Canvas ป้ายชื่อภาษาไทยขนาดเล็ก + ตัววัด FPS / Triangles / Draw Calls
    this.nameTagOverlay = new NameTagOverlay(overlayCanvas);
    this.perfMonitor = new PerfMonitor(this.renderer, this.rendererInfo);

    this.rafId = null;
    this.lastTickTime = performance.now();
    this.elapsedTime = 0;
    this.isRunning = false;
    this.viewPaused = false;

    this._handleResize = this.resize.bind(this);
    this._animate = this.animate.bind(this);

    // เผยอ้างอิงให้ชุดตรวจสอบเรียกดูหรือทดสอบลำดับลดคุณภาพได้
    if (typeof window !== 'undefined') {
      window.__ROBO_SCENE__ = this;
    }
  }

  /**
   * หยุด/กลับมาวาดฉาก 3D (เช่น หยุดวาดช่วงแสดงคำถามเพื่อประหยัด CPU/GPU บน i3-2100)
   */
  setPausedForView(paused) {
    const next = Boolean(paused);
    if (this.viewPaused === next) return;
    this.viewPaused = next;
    this.perfMonitor.setRenderPaused(next);
    if (!next) {
      this.lastTickTime = performance.now();
      this.lowFpsElapsedSec = 0;
      this.resize();
    }
  }

  /**
   * เปิด/ปิดเส้นขอบตัวละครจิบิ (ลำดับลดคุณภาพขั้นที่ 1)
   */
  setCharacterOutlineEnabled(enabled) {
    this.outlineEnabled = Boolean(enabled);
    this.robotEntries.forEach((entry) => {
      entry.chibi.setOutlineVisible(this.outlineEnabled);
    });
    for (let i = 0; i < this.podiumEntries.length; i += 1) {
      this.podiumEntries[i].chibi.setOutlineVisible(this.outlineEnabled);
    }
  }

  /**
   * เปิด/ปิดของตกแต่งรอบเกาะ เมฆ และลูกโป่ง (ลำดับลดคุณภาพขั้นที่ 2)
   */
  setDecorationsEnabled(enabled) {
    this.decorationsEnabled = Boolean(enabled);
    if (this.decorationsGroup) {
      this.decorationsGroup.visible = this.decorationsEnabled;
    }
    if (this.podiumBundle && this.podiumBundle.decorationsGroup) {
      this.podiumBundle.decorationsGroup.visible = this.decorationsEnabled;
    }
  }

  /**
   * สร้าง WebGL1Renderer ใหม่เพื่อเปิด/ปิดขอบเนียน (antialias — ลำดับลดคุณภาพขั้นที่ 3)
   */
  _rebuildRendererAntialias(antialias) {
    if (this.antialiasEnabled === antialias) return;
    const oldCanvas = this.webglCanvas;
    const parent = oldCanvas ? oldCanvas.parentElement : null;
    if (!oldCanvas || !parent) return;

    const newCanvas = document.createElement('canvas');
    newCanvas.id = oldCanvas.id;
    newCanvas.className = oldCanvas.className;

    try {
      this.renderer.dispose();
    } catch (_err) {
      // ละเว้นกรณี context ถูกปิดไปแล้ว
    }

    parent.replaceChild(newCanvas, oldCanvas);
    this.webglCanvas = newCanvas;

    const setup = createWebGL1Renderer(newCanvas, { antialias });
    this.renderer = setup.renderer;
    this.rendererInfo = setup.info;
    this.antialiasEnabled = antialias;
    this.perfMonitor.setRenderer(this.renderer, this.rendererInfo);
    this.resize();
  }

  /**
   * ปรับระดับคุณภาพตามลำดับที่กำหนด:
   * 0: เต็มรูปแบบ -> 1: ปิดเส้นขอบตัวละคร -> 2: ปิดของตกแต่ง -> 3: ปิดขอบเนียน (antialias: false)
   */
  setQualityLevel(level) {
    const clamped = Math.max(0, Math.min(QUALITY_LEVELS.length - 1, Number(level) || 0));
    const cfg = QUALITY_LEVELS[clamped];
    this.qualityLevel = clamped;
    this.lowFpsElapsedSec = 0;

    this.setCharacterOutlineEnabled(cfg.outline);
    this.setDecorationsEnabled(cfg.decorations);
    this._rebuildRendererAntialias(cfg.antialias);
    this.perfMonitor.setQualityLevel(clamped);
    return cfg;
  }

  stepDownQuality() {
    if (this.qualityLevel >= QUALITY_LEVELS.length - 1) return false;
    this.setQualityLevel(this.qualityLevel + 1);
    return true;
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
   * สลับโหมดฉาก 3D ระหว่างกระดานแข่งขัน ('board') และแท่นรางวัล Top 3 ('podium')
   */
  setMode(mode, podiumData) {
    const nextMode = mode === 'podium' ? 'podium' : 'board';
    if (nextMode === 'board') {
      if (this.boardGroup) this.boardGroup.visible = true;
      if (this.robotsGroup) this.robotsGroup.visible = true;
      if (this.podiumBundle && this.podiumBundle.group) {
        this.podiumBundle.group.visible = false;
      }
      if (this.mode !== 'board') {
        this.mode = 'board';
        this.perfMonitor.setActorCount(this.robotEntries.size);
        this.resize();
      }
      return;
    }

    if (!this.podiumBundle) {
      this.podiumBundle = buildPodiumGroup();
      this.podiumChibisGroup = new THREE.Group();
      this.podiumChibisGroup.name = 'PodiumChibisGroup';
      this.podiumBundle.group.add(this.podiumChibisGroup);
      this.podiumBundle.group.visible = false;
      this.scene.add(this.podiumBundle.group);
    }

    this.podiumBundle.decorationsGroup.visible = this.decorationsEnabled;
    if (this.boardGroup) this.boardGroup.visible = false;
    if (this.robotsGroup) this.robotsGroup.visible = false;
    if (this.sparkleSystem && this.sparkleSystem.points) {
      this.sparkleSystem.points.visible = false;
    }
    this.podiumBundle.group.visible = true;

    this._syncPodiumActors(podiumData);

    const modeChanged = this.mode !== 'podium';
    this.mode = 'podium';
    this.perfMonitor.setActorCount(this.podiumEntries.length);
    if (modeChanged) {
      this.podiumBundle.confetti.triggerBurst();
      this.resize();
    }
  }

  _syncPodiumActors(podiumData) {
    if (!this.podiumChibisGroup) return;
    const teams = podiumData && Array.isArray(podiumData.teams) ? podiumData.teams : [];
    const actors = podiumData && Array.isArray(podiumData.actors) ? podiumData.actors : [];
    const placements = selectPodiumPlacements(teams, actors);

    const sig = placements
      .map(
        (p) =>
          p.actor.id +
          ':' +
          p.actor.characterId +
          ':' +
          p.teamId +
          ':' +
          p.rank +
          ':' +
          p.podiumPlace
      )
      .join('|');
    if (sig === this.lastPodiumSig) return;
    this.lastPodiumSig = sig;

    while (this.podiumChibisGroup.children.length > 0) {
      this.podiumChibisGroup.remove(this.podiumChibisGroup.children[0]);
    }
    this.podiumEntries = [];

    for (let i = 0; i < placements.length; i += 1) {
      const p = placements[i];
      const chibi = createChibiActor(p.actor.characterId, this.outlineEnabled);
      chibi.setPose('celebrate');
      chibi.group.position.set(p.x, p.y, p.z);
      chibi.group.rotation.y = 0;
      chibi.group.scale.setScalar(p.scale);
      this.podiumChibisGroup.add(chibi.group);

      const charDef = getCharacterById(p.actor.characterId);
      this.podiumEntries.push({
        chibi,
        placement: p,
        actor: { ...p.actor, color: charDef.shirt || charDef.primary },
      });
    }
  }

  resize() {
    const parent = this.webglCanvas.parentElement;
    const width = parent ? parent.clientWidth : window.innerWidth;
    const height = parent ? parent.clientHeight : window.innerHeight;
    const safeW = Math.max(280, width);
    const safeH = Math.max(140, height);
    const aspect = safeW / safeH;

    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    const halfFovRad = THREE.MathUtils.degToRad(this.camera.fov * 0.5);
    const tanHalfV = Math.tan(halfFovRad);
    const tanHalfH = tanHalfV * aspect;

    if (this.mode === 'podium') {
      const distForWidth = 8.9 / tanHalfH;
      const distForHeight = 6.9 / tanHalfV;
      const dist = Math.max(distForWidth, distForHeight, 23.5);
      const camY = 6.6 + (dist - 23.5) * 0.14;
      this.camera.position.set(0, camY, dist);
      this.camera.lookAt(0, 3.0, 0);
    } else {
      const distForWidth = 17.6 / tanHalfH;
      const distForHeight = 12.6 / tanHalfV;
      const dist = Math.max(distForWidth, distForHeight, 38.6);

      const elevRad = THREE.MathUtils.degToRad(47);
      const camY = Math.sin(elevRad) * dist;
      const camZ = Math.cos(elevRad) * dist + 0.65;

      this.camera.position.set(0, camY, camZ);
      this.camera.lookAt(this.cameraLookAt);
    }

    this.renderer.setSize(safeW, safeH, false);
    this.nameTagOverlay.resize(safeW, safeH, window.devicePixelRatio || 1);
  }

  _computeTargetScale(slot, isOwnTeam) {
    const base = slot.scale || 1.0;
    if (!isOwnTeam) return base;
    if (slot.crowdCount <= 1) return Math.min(1.22, base * 1.22);
    return Math.min(1.08, base * 1.14);
  }

  _buildTileHopQueue(fromTile, toTile, finalSlot, finalScale) {
    const queue = [];
    const step = toTile > fromTile ? 1 : -1;
    const totalHops = Math.abs(toTile - fromTile);
    const hopDuration = totalHops >= 4 ? 0.27 : 0.34;
    const finalCenter = getTileWorldPoint(toTile);
    const subDx = (finalSlot.x - finalCenter.x) * 0.45;
    const subDz = (finalSlot.z - finalCenter.z) * 0.45;

    for (let t = fromTile + step; t !== toTile; t += step) {
      const pt = getTileWorldPoint(t);
      queue.push({
        x: pt.x + subDx,
        y: pt.y,
        z: pt.z + subDz,
        yaw: pt.yaw,
        scale: Math.max(0.84, finalScale),
        duration: hopDuration,
        isBackward: step < 0,
      });
    }

    queue.push({
      x: finalSlot.x,
      y: finalSlot.y,
      z: finalSlot.z,
      yaw: finalSlot.yaw,
      scale: finalScale,
      duration: hopDuration,
      isBackward: step < 0,
    });

    return queue;
  }

  syncActors(actors, instant) {
    const layoutMap = computeNonOverlappingLayout(actors);
    const seenIds = new Set();

    for (let i = 0; i < actors.length; i += 1) {
      const actor = actors[i];
      seenIds.add(actor.id);
      const slot = layoutMap.get(actor.id);
      if (!slot) continue;

      const isOwnTeam = this.ownTeamId !== null && actor.teamId === this.ownTeamId;
      const targetScale = this._computeTargetScale(slot, isOwnTeam);
      const charDef = getCharacterById(actor.characterId);
      let entry = this.robotEntries.get(actor.id);

      if (!entry) {
        const chibi = createChibiActor(actor.characterId, this.outlineEnabled);
        chibi.group.position.set(slot.x, slot.y, slot.z);
        chibi.group.rotation.y = slot.yaw;
        chibi.group.scale.setScalar(targetScale);
        this.robotsGroup.add(chibi.group);

        entry = {
          chibi,
          characterId: actor.characterId,
          actor: { ...actor, color: charDef.shirt || charDef.primary },
          tileNumber: slot.tileNumber,
          current: {
            x: slot.x,
            y: slot.y,
            z: slot.z,
            yaw: slot.yaw,
            scale: targetScale,
          },
          target: {
            x: slot.x,
            y: slot.y,
            z: slot.z,
            yaw: slot.yaw,
            scale: targetScale,
          },
          hopQueue: [],
          activeHop: null,
          hopOffset: (i * 0.87) % (Math.PI * 2),
          landingSquash: 0,
        };
        this.robotEntries.set(actor.id, entry);
      } else {
        if (entry.characterId !== actor.characterId) {
          this.robotsGroup.remove(entry.chibi.group);
          const nextChibi = createChibiActor(actor.characterId, this.outlineEnabled);
          nextChibi.group.position.copy(entry.chibi.group.position);
          nextChibi.group.rotation.copy(entry.chibi.group.rotation);
          nextChibi.group.scale.copy(entry.chibi.group.scale);
          this.robotsGroup.add(nextChibi.group);
          entry.chibi = nextChibi;
          entry.characterId = actor.characterId;
        }

        entry.actor = { ...actor, color: charDef.shirt || charDef.primary };
        const prevTile = entry.tileNumber;
        entry.tileNumber = slot.tileNumber;
        entry.target = {
          x: slot.x,
          y: slot.y,
          z: slot.z,
          yaw: slot.yaw,
          scale: targetScale,
        };

        if (instant) {
          entry.hopQueue = [];
          entry.activeHop = null;
          entry.current = {
            x: slot.x,
            y: slot.y,
            z: slot.z,
            yaw: slot.yaw,
            scale: targetScale,
          };
          entry.chibi.group.position.set(slot.x, slot.y, slot.z);
          entry.chibi.group.rotation.y = slot.yaw;
          entry.chibi.group.scale.setScalar(targetScale);
        } else if (slot.tileNumber !== prevTile) {
          entry.activeHop = null;
          entry.hopQueue = this._buildTileHopQueue(prevTile, slot.tileNumber, slot, targetScale);
        }
      }
    }

    this.robotEntries.forEach((entry, id) => {
      if (!seenIds.has(id)) {
        this.robotsGroup.remove(entry.chibi.group);
        this.robotEntries.delete(id);
      }
    });

    this.perfMonitor.setActorCount(this.robotEntries.size);
  }

  /**
   * อัปเดตความเคลื่อนไหวเบา ๆ ของโลกลูกกวาด: ดาวหมุน ลูกโป่งส่าย เมฆลอย ฝุ่นประกาย
   */
  _updateAmbientWorld(dt) {
    const t = this.elapsedTime;
    const props = this.animatedProps;
    if (!props) return;

    // 1) ดาวทองบนปราสาทเส้นชัยหมุนและลอยเบา ๆ
    if (props.finishStar) {
      props.finishStar.rotation.y = t * 1.35;
      const baseY = props.finishStar.userData.baseY || 3.35;
      props.finishStar.position.y = baseY + Math.sin(t * 2.4) * 0.14;
    }

    // 2) ลูกโป่งส่าย และเมฆลอย (ขยับเฉพาะเมื่อเปิดของตกแต่งอยู่)
    if (this.decorationsEnabled) {
      for (let i = 0; i < props.balloons.length; i += 1) {
        const b = props.balloons[i];
        const bp = b.userData.basePos;
        if (!bp) continue;
        b.rotation.z = Math.sin(t * 1.5 + bp.phase) * 0.085;
        b.position.y = bp.y + Math.sin(t * 1.9 + bp.phase) * 0.18;
      }

      for (let i = 0; i < props.clouds.length; i += 1) {
        const c = props.clouds[i];
        const cp = c.userData.basePos;
        if (!cp) continue;
        c.position.x += cp.speed * dt;
        if (c.position.x > 25) {
          c.position.x = -25;
        }
        c.position.y = cp.y + Math.sin(t * 0.9 + (cp.phase || 0)) * 0.12;
      }
    }

    // 3) ฝุ่นประกายตอนตัวละครเดิน
    this.sparkleSystem.update(dt);
  }

  /**
   * ตรวจ FPS เฉลี่ยและลดคุณภาพอัตโนมัติตามลำดับเมื่อต่ำกว่า 30 FPS ต่อเนื่อง
   */
  _checkAutoQualityFallback(dt) {
    if (this.qualityLevel >= QUALITY_LEVELS.length - 1) return;
    if (this.perfMonitor.fpsSamples.length < 4) return;

    const avgFps = this.perfMonitor.getAverageFps();
    if (avgFps > 0 && avgFps < TARGET_MIN_FPS) {
      this.lowFpsElapsedSec += dt;
      if (this.lowFpsElapsedSec >= AUTO_DEGRADE_SUSTAIN_SEC) {
        this.stepDownQuality();
      }
    } else {
      this.lowFpsElapsedSec = Math.max(0, this.lowFpsElapsedSec - dt * 0.5);
    }
  }

  _animatePodium(dt) {
    if (!this.podiumBundle) return;
    const t = this.elapsedTime;
    const props = this.podiumBundle.animatedProps;

    if (props.star) {
      props.star.rotation.y = t * 1.4;
      const baseY = props.star.userData.baseY || 8.6;
      props.star.position.y = baseY + Math.sin(t * 2.2) * 0.16;
    }

    if (props.trophy) {
      props.trophy.rotation.y = Math.sin(t * 1.2) * 0.45;
      const baseY = props.trophy.userData.baseY !== undefined ? props.trophy.userData.baseY : -0.04;
      props.trophy.position.y = baseY + Math.sin(t * 2.6) * 0.05;
    }

    if (this.decorationsEnabled) {
      for (let i = 0; i < props.balloons.length; i += 1) {
        const b = props.balloons[i];
        const bp = b.userData.basePos;
        if (!bp) continue;
        b.rotation.z = Math.sin(t * 1.5 + bp.phase) * 0.085;
        b.position.y = bp.y + Math.sin(t * 1.9 + bp.phase) * 0.18;
      }

      for (let i = 0; i < props.clouds.length; i += 1) {
        const c = props.clouds[i];
        const cp = c.userData.basePos;
        if (!cp) continue;
        c.position.x += cp.speed * dt;
        if (c.position.x > 19) c.position.x = -19;
        c.position.y = cp.y + Math.sin(t * 0.9 + (cp.phase || 0)) * 0.12;
      }
    }

    this.podiumBundle.confetti.update(dt, t);

    const overlayActors = [];
    let ringIdx = 0;
    let crownIdx = 0;

    for (let i = 0; i < this.podiumEntries.length; i += 1) {
      const entry = this.podiumEntries[i];
      const p = entry.placement;
      const chibi = entry.chibi;
      const isOwnTeam = this.ownTeamId !== null && entry.actor.teamId === this.ownTeamId;
      const phase = p.phaseOffset || 0;

      chibi.setPose('celebrate');
      const bounce = Math.abs(Math.sin(t * 6.8 + phase));
      const jumpY = bounce * (p.isWinner ? 0.52 : 0.36);
      const tiltZ = Math.sin(t * 6.8 + phase) * 0.13;
      const stretchY = 0.95 + bounce * 0.11;
      const stretchX = 1.03 - bounce * 0.055;

      chibi.group.position.set(p.x, p.y, p.z);
      chibi.group.scale.setScalar(p.scale);
      chibi.group.rotation.y = Math.sin(t * 1.8 + phase) * 0.12;

      chibi.bodyRoot.position.y = jumpY / Math.max(0.4, p.scale);
      chibi.bodyRoot.scale.set(stretchX, stretchY, stretchX);
      chibi.bodyRoot.rotation.z = tiltZ;

      const shadowScale = Math.max(0.55, 1 - jumpY * 0.25);
      chibi.blobMesh.scale.set(shadowScale, 1, shadowScale);

      if (isOwnTeam && ringIdx < this.highlightRings.length) {
        const ring = this.highlightRings[ringIdx];
        ring.visible = true;
        ring.position.set(p.x, p.y + 0.055, p.z);
        const pulse = (0.98 + Math.sin(t * 5.0) * 0.08) * p.scale;
        ring.scale.set(pulse, 1, pulse);
        ringIdx += 1;
      }

      let has3DCrown = false;
      if (p.isWinner && crownIdx < this.leaderCrowns.length) {
        const crown = this.leaderCrowns[crownIdx];
        crown.visible = true;
        const crownBob = Math.sin(t * 4.4 + phase) * 0.08;
        const crownY = p.y + jumpY + chibi.headTopY * p.scale + 0.16 + crownBob;
        crown.position.set(p.x, crownY, p.z);
        crown.rotation.y = t * 1.5;
        crown.scale.setScalar(p.scale * 0.95);
        crownIdx += 1;
        has3DCrown = true;
      }

      const tagWorldY =
        p.y + jumpY + chibi.headTopY * p.scale + (has3DCrown ? 0.65 * p.scale : 0.18);

      overlayActors.push({
        id: entry.actor.id,
        name: entry.actor.name,
        teamId: entry.actor.teamId,
        color: entry.actor.color,
        isOwnTeam,
        isLeader: p.isWinner,
        isPodium: true,
        animMood: 'celebrate',
        isDisconnected: false,
        worldPos: { x: p.x, y: tagWorldY, z: p.z },
      });
    }

    for (let i = ringIdx; i < this.highlightRings.length; i += 1) {
      this.highlightRings[i].visible = false;
    }
    for (let i = crownIdx; i < this.leaderCrowns.length; i += 1) {
      this.leaderCrowns[i].visible = false;
    }

    this.renderer.render(this.scene, this.camera);
    this.perfMonitor.endFrame();
    this._checkAutoQualityFallback(dt);
    this.nameTagOverlay.render(this.camera, overlayActors);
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

    if (this.mode === 'podium') {
      this._animatePodium(dt);
      return;
    }

    this._updateAmbientWorld(dt);

    const smoothFactor = 1 - Math.exp(-9.0 * dt);
    const overlayActors = [];
    let ringIdx = 0;
    let crownIdx = 0;

    this.robotEntries.forEach((entry) => {
      const cur = entry.current;
      const tgt = entry.target;
      const chibi = entry.chibi;
      const isOwnTeam = this.ownTeamId !== null && entry.actor.teamId === this.ownTeamId;
      const isLeader = Boolean(entry.actor.isLeader);
      const mood = entry.actor.animMood || 'idle';

      let jumpY = 0;
      let stretchX = 1;
      let stretchY = 1;
      let tiltZ = 0;
      let extraYaw = 0;
      let isHopping = false;

      if (!entry.activeHop && entry.hopQueue.length > 0) {
        const nextWp = entry.hopQueue.shift();
        entry.activeHop = {
          fromX: cur.x,
          fromY: cur.y,
          fromZ: cur.z,
          fromScale: cur.scale,
          to: nextWp,
          elapsed: 0,
          duration: nextWp.duration || 0.34,
          isBackward: Boolean(nextWp.isBackward),
        };
        // ปล่อยฝุ่นประกายเบา ๆ ตอนกระโดดออกตัวจากช่อง
        this.sparkleSystem.emitBurst(cur.x, cur.y, cur.z, 5, entry.actor.color);
      }

      if (entry.activeHop) {
        isHopping = true;
        const hop = entry.activeHop;
        hop.elapsed += dt;
        const p = Math.min(1, hop.elapsed / hop.duration);
        const ease = p * p * (3 - 2 * p);
        cur.x = hop.fromX + (hop.to.x - hop.fromX) * ease;
        cur.y = hop.fromY + (hop.to.y - hop.fromY) * ease;
        cur.z = hop.fromZ + (hop.to.z - hop.fromZ) * ease;
        cur.scale = hop.fromScale + (hop.to.scale - hop.fromScale) * ease;

        const hopArc = hop.isBackward ? 0.62 : 0.95;
        jumpY = Math.sin(p * Math.PI) * hopArc;

        const airFactor = Math.sin(p * Math.PI);
        stretchY = 0.92 + airFactor * 0.2;
        stretchX = 1.05 - airFactor * 0.1;

        if (hop.isBackward) {
          tiltZ = Math.sin(p * Math.PI * 3) * 0.22;
        }

        const moveDx = hop.to.x - hop.fromX;
        const moveDz = hop.to.z - hop.fromZ;
        if (Math.hypot(moveDx, moveDz) > 0.05) {
          const moveYaw = hop.isBackward
            ? Math.atan2(-moveDx, -moveDz)
            : Math.atan2(moveDx, moveDz);
          cur.yaw = lerpAngle(cur.yaw, moveYaw, Math.min(1, dt * 16));
        }

        chibi.setPose(hop.isBackward ? 'confused' : 'normal');

        if (p >= 1) {
          cur.x = hop.to.x;
          cur.y = hop.to.y;
          cur.z = hop.to.z;
          cur.scale = hop.to.scale;
          entry.activeHop = null;
          entry.landingSquash = 1.0;
          // ปล่อยฝุ่นประกายลูกกวาดตอนแตะพื้นช่องใหม่
          this.sparkleSystem.emitBurst(cur.x, cur.y, cur.z, 7, 0xffd93b);
        }
      } else {
        const dx = tgt.x - cur.x;
        const dy = tgt.y - cur.y;
        const dz = tgt.z - cur.z;
        const dist = Math.hypot(dx, dz);

        if (dist > 0.015) {
          cur.x += dx * smoothFactor;
          cur.y += dy * smoothFactor;
          cur.z += dz * smoothFactor;
          cur.scale += (tgt.scale - cur.scale) * smoothFactor;
          jumpY = Math.min(0.28, dist * 0.35) * Math.abs(Math.sin(this.elapsedTime * 10 + entry.hopOffset));
        } else {
          cur.x = tgt.x;
          cur.y = tgt.y;
          cur.z = tgt.z;
          cur.scale += (tgt.scale - cur.scale) * smoothFactor;
        }
        cur.yaw = lerpAngle(cur.yaw, tgt.yaw, smoothFactor);

        if (entry.landingSquash > 0.01) {
          entry.landingSquash = Math.max(0, entry.landingSquash - dt * 6.5);
          stretchY = 1 - entry.landingSquash * 0.16;
          stretchX = 1 + entry.landingSquash * 0.12;
        }

        const t = this.elapsedTime;
        if (mood === 'celebrate') {
          chibi.setPose('celebrate');
          const bounce = Math.abs(Math.sin(t * 7.2 + entry.hopOffset));
          jumpY += bounce * 0.42;
          tiltZ = Math.sin(t * 7.2 + entry.hopOffset) * 0.13;
          stretchY *= 0.96 + bounce * 0.1;
          stretchX *= 1.03 - bounce * 0.05;
        } else if (mood === 'confused') {
          chibi.setPose('confused');
          extraYaw = Math.sin(t * 10.5 + entry.hopOffset) * 0.32;
          tiltZ = Math.sin(t * 5.2 + entry.hopOffset) * 0.16;
          stretchY *= 1 + Math.sin(t * 4.5 + entry.hopOffset) * 0.025;
        } else {
          chibi.setPose('normal');
          const breath = Math.sin(t * (isOwnTeam ? 4.2 : 3.0) + entry.hopOffset);
          stretchY *= 1 + breath * 0.03;
          stretchX *= 1 - breath * 0.018;
          tiltZ = Math.sin(t * 1.8 + entry.hopOffset) * 0.03;
          if (isOwnTeam) {
            jumpY += (breath * 0.5 + 0.5) * 0.08;
          }
        }
      }

      chibi.group.position.set(cur.x, cur.y, cur.z);
      chibi.group.scale.setScalar(cur.scale);
      chibi.group.rotation.y = cur.yaw + extraYaw;

      chibi.bodyRoot.position.y = jumpY / Math.max(0.4, cur.scale);
      chibi.bodyRoot.scale.set(stretchX, stretchY, stretchX);
      chibi.bodyRoot.rotation.z = tiltZ;

      const shadowScale = Math.max(0.55, 1 - jumpY * 0.28);
      chibi.blobMesh.scale.set(shadowScale, 1, shadowScale);

      if (isOwnTeam && ringIdx < this.highlightRings.length) {
        const ring = this.highlightRings[ringIdx];
        ring.visible = true;
        ring.position.set(cur.x, cur.y + 0.055, cur.z);
        const pulse = (0.98 + Math.sin(this.elapsedTime * 5.0) * 0.08) * cur.scale;
        ring.scale.set(pulse, 1, pulse);
        ringIdx += 1;
      }

      let has3DCrown = false;
      if (isLeader && crownIdx < this.leaderCrowns.length) {
        const crown = this.leaderCrowns[crownIdx];
        crown.visible = true;
        const crownBob = Math.sin(this.elapsedTime * 4.4 + entry.hopOffset) * 0.08;
        const crownY = cur.y + jumpY + chibi.headTopY * cur.scale + 0.14 + crownBob;
        crown.position.set(cur.x, crownY, cur.z);
        crown.rotation.y = this.elapsedTime * 1.5;
        crown.scale.setScalar(cur.scale * 0.95);
        crownIdx += 1;
        has3DCrown = true;
      }

      const tagWorldY =
        cur.y +
        jumpY +
        chibi.headTopY * cur.scale +
        (has3DCrown ? 0.62 * cur.scale : 0.12);

      overlayActors.push({
        id: entry.actor.id,
        name: entry.actor.name,
        teamId: entry.actor.teamId,
        color: entry.actor.color,
        isOwnTeam,
        isLeader,
        animMood: isHopping ? 'hop' : mood,
        isDisconnected: Boolean(entry.actor.isDisconnected),
        worldPos: { x: cur.x, y: tagWorldY, z: cur.z },
      });
    });

    for (let i = ringIdx; i < this.highlightRings.length; i += 1) {
      this.highlightRings[i].visible = false;
    }
    for (let i = crownIdx; i < this.leaderCrowns.length; i += 1) {
      this.leaderCrowns[i].visible = false;
    }

    this.renderer.render(this.scene, this.camera);
    this.perfMonitor.endFrame();
    this._checkAutoQualityFallback(dt);
    this.nameTagOverlay.render(this.camera, overlayActors);
  }
}
