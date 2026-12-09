// หน้าจอนักเรียน 4 ขั้นก่อนเริ่มแข่ง: เข้าห้อง > เลือกตัวละคร > จับคู่ > รอคุณครูเริ่มเกม
// UI ภาษาไทยทั้งหมด สไตล์ของเล่นสีสด อ่านง่ายสำหรับ ป.2–ป.3

import { ROBOT_CHARACTERS, getCharacterById } from '../../../shared/characters.js';
import { iconSvg } from './icons.js';

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderRobotAvatarBadge(characterId) {
  const ch = getCharacterById(characterId);
  const shirt = escapeHtml(ch.shirt || ch.primary);
  const skin = escapeHtml(ch.skin || '#ffdfc4');
  const hair = escapeHtml(ch.hair || '#4a2a1a');
  const accent = escapeHtml(ch.accent || '#ffd93b');
  const style = ch.style || 'pigtails';

  let backHair = '';
  let topAccessory = '';

  if (style === 'pigtails') {
    backHair =
      '<ellipse cx="14" cy="36" rx="7" ry="10" fill="' + hair + '" stroke="#4a2a55" stroke-width="2.4"/>' +
      '<ellipse cx="50" cy="36" rx="7" ry="10" fill="' + hair + '" stroke="#4a2a55" stroke-width="2.4"/>' +
      '<circle cx="17" cy="28" r="3.2" fill="' + accent + '" stroke="#4a2a55" stroke-width="1.6"/>' +
      '<circle cx="47" cy="28" r="3.2" fill="' + accent + '" stroke="#4a2a55" stroke-width="1.6"/>';
  } else if (style === 'cap') {
    topAccessory =
      '<path d="M16 25 C18 11 46 11 48 25 Z" fill="' + shirt + '" stroke="#4a2a55" stroke-width="2.4"/>' +
      '<rect x="18" y="21" width="32" height="5" rx="2.5" fill="' + shirt + '" stroke="#4a2a55" stroke-width="2.2"/>' +
      '<circle cx="32" cy="13" r="3" fill="' + accent + '" stroke="#4a2a55" stroke-width="1.6"/>';
  } else if (style === 'bun') {
    backHair =
      '<circle cx="32" cy="13" r="7.5" fill="' + hair + '" stroke="#4a2a55" stroke-width="2.4"/>' +
      '<circle cx="38" cy="17" r="3.5" fill="' + accent + '" stroke="#4a2a55" stroke-width="1.6"/>';
  } else if (style === 'spiky') {
    backHair =
      '<polygon points="22,22 18,9 29,18" fill="' + hair + '" stroke="#4a2a55" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<polygon points="27,18 32,6 37,18" fill="' + hair + '" stroke="#4a2a55" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<polygon points="35,18 46,9 42,22" fill="' + hair + '" stroke="#4a2a55" stroke-width="2.2" stroke-linejoin="round"/>';
  } else if (style === 'catEars') {
    backHair =
      '<polygon points="17,24 14,9 27,18" fill="' + shirt + '" stroke="#4a2a55" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<polygon points="18,21 16.5,13 24,18" fill="' + accent + '"/>' +
      '<polygon points="47,24 50,9 37,18" fill="' + shirt + '" stroke="#4a2a55" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<polygon points="46,21 47.5,13 40,18" fill="' + accent + '"/>';
  } else if (style === 'partyHat') {
    topAccessory =
      '<polygon points="24,20 32,5 40,20" fill="' + accent + '" stroke="#4a2a55" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<circle cx="32" cy="5" r="3.2" fill="' + shirt + '" stroke="#4a2a55" stroke-width="1.6"/>';
  } else if (style === 'bigBow') {
    topAccessory =
      '<ellipse cx="24" cy="15" rx="7" ry="4.5" transform="rotate(-15 24 15)" fill="' + shirt + '" stroke="#4a2a55" stroke-width="2"/>' +
      '<ellipse cx="40" cy="15" rx="7" ry="4.5" transform="rotate(15 40 15)" fill="' + shirt + '" stroke="#4a2a55" stroke-width="2"/>' +
      '<circle cx="32" cy="16" r="3.2" fill="' + accent + '" stroke="#4a2a55" stroke-width="1.6"/>';
  } else if (style === 'beret') {
    topAccessory =
      '<ellipse cx="30" cy="16" rx="16" ry="6.5" transform="rotate(-10 30 16)" fill="' + shirt + '" stroke="#4a2a55" stroke-width="2.2"/>' +
      '<rect x="27" y="8" width="3" height="5" rx="1.5" transform="rotate(-12 28 10)" fill="' + accent + '" stroke="#4a2a55" stroke-width="1.2"/>';
  }

  return (
    '<div class="chibi-avatar-wrap" aria-hidden="true">' +
    '<svg class="chibi-avatar-svg" viewBox="0 0 64 64" width="56" height="56">' +
    backHair +
    // ลำตัวเสื้อจิ๋ว
    '<path d="M21 58 C21 47 43 47 43 58 Z" fill="' + shirt + '" stroke="#4a2a55" stroke-width="2.4"/>' +
    '<circle cx="32" cy="54" r="2.4" fill="#ffffff"/>' +
    // หูซ้าย-ขวา
    '<circle cx="15.5" cy="36" r="3.5" fill="' + skin + '" stroke="#4a2a55" stroke-width="2"/>' +
    '<circle cx="48.5" cy="36" r="3.5" fill="' + skin + '" stroke="#4a2a55" stroke-width="2"/>' +
    // หัวโตกลมน่ารัก
    '<ellipse cx="32" cy="35" rx="16.5" ry="15.5" fill="' + skin + '" stroke="#4a2a55" stroke-width="2.4"/>' +
    // ผมครอบบนและหน้าม้า
    '<path d="M15.5 33 C16 17 48 17 48.5 33 C43 26 37 28 32 25 C27 28 21 26 15.5 33 Z" fill="' + hair + '" stroke="#4a2a55" stroke-width="2.2" stroke-linejoin="round"/>' +
    topAccessory +
    // ตาโตเป็นประกาย + แววตา 2 จุด
    '<ellipse cx="25.5" cy="36.5" rx="3.2" ry="4.1" fill="#2b1b3d"/>' +
    '<circle cx="26.6" cy="35.1" r="1.2" fill="#ffffff"/>' +
    '<circle cx="24.8" cy="38" r="0.65" fill="#ffffff"/>' +
    '<ellipse cx="38.5" cy="36.5" rx="3.2" ry="4.1" fill="#2b1b3d"/>' +
    '<circle cx="39.6" cy="35.1" r="1.2" fill="#ffffff"/>' +
    '<circle cx="37.8" cy="38" r="0.65" fill="#ffffff"/>' +
    // แก้มชมพูระเรื่อ
    '<ellipse cx="20.5" cy="40.5" rx="3.2" ry="1.9" fill="#ff8c9e" opacity="0.88"/>' +
    '<ellipse cx="43.5" cy="40.5" rx="3.2" ry="1.9" fill="#ff8c9e" opacity="0.88"/>' +
    // ปากยิ้มน่ารัก
    '<path d="M29 42.2 Q32 45.2 35 42.2" fill="none" stroke="#b23a55" stroke-width="2.1" stroke-linecap="round"/>' +
    '</svg>' +
    '</div>'
  );
}

export class StudentScreens {
  constructor(mountEl) {
    this.mountEl = mountEl;
    this.handlers = {};
    this.selectedCharDraft = ROBOT_CHARACTERS[0].id;
    this.localStep = 'join'; // 'join' | 'character' | 'pair' | 'waiting'
    this.lastRenderKey = '';

    this.mountEl.addEventListener('submit', (ev) => {
      const form = ev.target.closest('form[data-form="join"]');
      if (!form) return;
      ev.preventDefault();
      const codeInput = form.querySelector('input[name="roomCode"]');
      const nickInput = form.querySelector('input[name="nickname"]');
      if (this.handlers.onJoin) {
        this.handlers.onJoin(
          codeInput ? codeInput.value.trim().toUpperCase() : '',
          nickInput ? nickInput.value.trim() : ''
        );
      }
    });

    this.mountEl.addEventListener('click', (ev) => {
      const btn = ev.target.closest('button[data-action]');
      if (!btn || btn.disabled) return;
      const action = btn.getAttribute('data-action');

      if (action === 'pick-char') {
        const cid = btn.getAttribute('data-char');
        this.selectedCharDraft = cid;
        if (this.handlers.onSelectCharacter) {
          this.handlers.onSelectCharacter(cid, false);
        }
      } else if (action === 'confirm-char') {
        if (this.handlers.onSelectCharacter) {
          this.handlers.onSelectCharacter(this.selectedCharDraft, true);
        }
        this.localStep = 'pair';
      } else if (action === 'go-char') {
        this.localStep = 'character';
        if (this.handlers.onRequestRerender) this.handlers.onRequestRerender();
      } else if (action === 'go-pair') {
        this.localStep = 'pair';
        if (this.handlers.onRequestRerender) this.handlers.onRequestRerender();
      } else if (action === 'set-solo') {
        this.localStep = 'waiting';
        if (this.handlers.onSetSolo) this.handlers.onSetSolo();
      } else if (action === 'send-invite') {
        const targetId = btn.getAttribute('data-target');
        if (this.handlers.onSendInvite) this.handlers.onSendInvite(targetId);
      } else if (action === 'accept-invite') {
        const fromId = btn.getAttribute('data-from');
        this.localStep = 'waiting';
        if (this.handlers.onRespondInvite) this.handlers.onRespondInvite(fromId, true);
      } else if (action === 'decline-invite') {
        const fromId = btn.getAttribute('data-from');
        if (this.handlers.onRespondInvite) this.handlers.onRespondInvite(fromId, false);
      } else if (action === 'cancel-invite') {
        if (this.handlers.onCancelInvite) this.handlers.onCancelInvite();
      } else if (action === 'unpair') {
        this.localStep = 'pair';
        if (this.handlers.onUnpair) this.handlers.onUnpair();
      } else if (action === 'resume-session') {
        if (this.handlers.onResumeSavedSession) this.handlers.onResumeSavedSession();
      } else if (action === 'forget-session') {
        if (this.handlers.onForgetSavedSession) this.handlers.onForgetSavedSession();
      }
    });
  }

  setHandlers(handlers) {
    this.handlers = Object.assign({}, this.handlers, handlers);
  }

  resetToJoin() {
    this.localStep = 'join';
    this.lastRenderKey = '';
  }

  hide() {
    if (this.lastRenderKey !== '__HIDDEN__') {
      this.lastRenderKey = '__HIDDEN__';
      this.mountEl.innerHTML = '';
      this.mountEl.style.display = 'none';
    }
  }

  /**
   * แสดงหน้าจอตามสถานะห้อง: เข้าห้อง > เลือกตัวละคร > จับคู่ > รอ
   */
  render({ wsStatus, roomState, savedSession, errorMessage, noticeMessage }) {
    // ถ้าเริ่มเกมหรือจบเกมแล้ว ซ่อนหน้าจอ Lobby เพื่อเปิดทางให้กระดาน 3D
    if (roomState && roomState.status !== 'LOBBY') {
      this.hide();
      return;
    }

    this.mountEl.style.display = 'flex';

    // หาข้อมูลตัวเองในห้อง
    let me = null;
    if (roomState && roomState.viewerPlayerId) {
      for (let i = 0; i < roomState.players.length; i += 1) {
        if (roomState.players[i].id === roomState.viewerPlayerId) {
          me = roomState.players[i];
          break;
        }
      }
    }

    // กำหนดขั้นหน้าจอปัจจุบันให้สอดคล้องกับสถานะจากเซิร์ฟเวอร์
    let activeStep = 'join';
    if (me) {
      this.selectedCharDraft = me.characterId || this.selectedCharDraft;
      if (this.localStep === 'join') {
        if (!me.characterConfirmed) activeStep = 'character';
        else if (me.mode === 'pair' || me.mode === 'solo') activeStep = 'waiting';
        else activeStep = 'pair';
        this.localStep = activeStep;
      } else if (me.mode === 'pair' && this.localStep === 'pair') {
        this.localStep = 'waiting';
        activeStep = 'waiting';
      } else {
        activeStep = this.localStep;
      }
    } else {
      this.localStep = 'join';
      activeStep = 'join';
    }

    // ป้องกันการเขียนทับช่องพิมพ์ชื่อ/รหัสห้องเวลาสถานะ ws เปลี่ยนขณะพิมพ์
    if (activeStep === 'join') {
      const joinKey = [
        'join',
        wsStatus,
        savedSession ? savedSession.roomCode + ':' + savedSession.nickname : 'none',
        errorMessage || '',
        noticeMessage || '',
      ].join('|');
      if (joinKey === this.lastRenderKey) return;
      // เก็บค่าที่กำลังพิมพ์ไว้ก่อน render ใหม่
      const oldCodeEl = this.mountEl.querySelector('input[name="roomCode"]');
      const oldNickEl = this.mountEl.querySelector('input[name="nickname"]');
      const draftCode = oldCodeEl ? oldCodeEl.value : '';
      const draftNick = oldNickEl ? oldNickEl.value : '';

      this.lastRenderKey = joinKey;
      this.mountEl.innerHTML = this._renderJoinScreen({
        wsStatus,
        savedSession,
        errorMessage,
        noticeMessage,
        draftCode,
        draftNick,
      });
      return;
    }

    const stateKey = JSON.stringify({
      activeStep,
      wsStatus,
      roomCode: roomState.roomCode,
      grade: roomState.grade,
      players: roomState.players,
      invites: roomState.invites,
      lobbyTeams: roomState.lobbyTeams,
      errorMessage: errorMessage || '',
      noticeMessage: noticeMessage || '',
    });
    if (stateKey === this.lastRenderKey) return;
    this.lastRenderKey = stateKey;

    if (activeStep === 'character') {
      this.mountEl.innerHTML = this._renderCharacterScreen(roomState, me, errorMessage);
    } else if (activeStep === 'pair') {
      this.mountEl.innerHTML = this._renderPairingScreen(roomState, me, errorMessage);
    } else {
      this.mountEl.innerHTML = this._renderWaitingScreen(roomState, me, errorMessage);
    }
  }

  _renderStepper(activeStep) {
    const steps = [
      { key: 'join', label: '1. เข้าห้อง' },
      { key: 'character', label: '2. เลือกตัวละคร' },
      { key: 'pair', label: '3. จับคู่ / เดี่ยว' },
      { key: 'waiting', label: '4. รอเริ่มเกม' },
    ];
    const order = { join: 0, character: 1, pair: 2, waiting: 3 };
    const curIdx = order[activeStep] || 0;

    let html = '<div class="step-bar">';
    for (let i = 0; i < steps.length; i += 1) {
      const cls =
        i < curIdx ? 'step-chip done' : i === curIdx ? 'step-chip active' : 'step-chip';
      html += '<span class="' + cls + '">' + steps[i].label + '</span>';
    }
    html += '</div>';
    return html;
  }

  _renderJoinScreen({ wsStatus, savedSession, errorMessage, noticeMessage, draftCode, draftNick }) {
    const connText =
      wsStatus === 'connected'
        ? 'เชื่อมต่อเซิร์ฟเวอร์ห้องคอมแล้ว'
        : wsStatus === 'reconnecting'
        ? 'กำลังเชื่อมต่อเซิร์ฟเวอร์ใหม่...'
        : 'กำลังเชื่อมต่อเซิร์ฟเวอร์...';

    const savedCardHtml = savedSession
      ? '<div class="saved-session-box">' +
        '<div><strong>พบห้องเดิมจากเครื่องนี้:</strong> ห้อง <b>' +
        escapeHtml(savedSession.roomCode) +
        '</b> (ชื่อ <b>' +
        escapeHtml(savedSession.nickname) +
        '</b>)</div>' +
        '<div class="saved-session-actions">' +
        '<button type="button" class="primary-btn small" data-action="resume-session">กลับเข้าห้องเดิม</button>' +
        '<button type="button" class="ghost-btn small" data-action="forget-session">เข้าห้องใหม่</button>' +
        '</div>' +
        '</div>'
      : '';

    const noticeHtml = noticeMessage
      ? '<div class="alert-box info">' + escapeHtml(noticeMessage) + '</div>'
      : '';
    const errHtml = errorMessage
      ? '<div class="alert-box error">' + escapeHtml(errorMessage) + '</div>'
      : '';

    return (
      '<div class="lobby-card join-card">' +
      '<div class="lobby-brand">' +
      '<h1 class="icon-heading">' +
      iconSvg('star', 30) +
      ' Robo-Loop Speedway</h1>' +
      '<p>เกมกระดานตอบคำถาม วิชาวิทยาการคำนวณ ป.2–ป.3</p>' +
      '</div>' +
      this._renderStepper('join') +
      noticeHtml +
      errHtml +
      savedCardHtml +
      '<form class="join-form" data-form="join">' +
      '<label class="field-group">' +
      '<span>รหัสห้องเรียน (ดูจากหน้าจอคุณครู)</span>' +
      '<input type="text" name="roomCode" maxlength="6" autocomplete="off" placeholder="เช่น AB3K" value="' +
      escapeHtml(draftCode) +
      '" required />' +
      '</label>' +
      '<label class="field-group">' +
      '<span>ชื่อเล่นของนักเรียน (ห้ามซ้ำกับเพื่อน)</span>' +
      '<input type="text" name="nickname" maxlength="16" autocomplete="off" placeholder="เช่น ต้นกล้า" value="' +
      escapeHtml(draftNick) +
      '" required />' +
      '</label>' +
      '<button type="submit" class="primary-btn large"' +
      (wsStatus === 'connected' ? '' : ' disabled') +
      '>' +
      iconSvg('play', 24) +
      ' เข้าห้องเรียน</button>' +
      '</form>' +
      '<div class="join-footer">' +
      '<span class="conn-dot ' +
      escapeHtml(wsStatus) +
      '">' +
      connText +
      '</span>' +
      '<a class="teacher-link" href="/teacher">' +
      iconSvg('crown', 16) +
      ' สำหรับคุณครู (สร้าง/คุมห้อง)</a>' +
      '</div>' +
      '</div>'
    );
  }

  _renderCharacterScreen(roomState, me, errorMessage) {
    const errHtml = errorMessage
      ? '<div class="alert-box error">' + escapeHtml(errorMessage) + '</div>'
      : '';

    let gridHtml = '<div class="char-grid">';
    for (let i = 0; i < ROBOT_CHARACTERS.length; i += 1) {
      const ch = ROBOT_CHARACTERS[i];
      const isSelected = ch.id === this.selectedCharDraft;
      gridHtml +=
        '<button type="button" class="char-card' +
        (isSelected ? ' selected' : '') +
        '" data-action="pick-char" data-char="' +
        ch.id +
        '">' +
        renderRobotAvatarBadge(ch.id) +
        '<span class="char-name">' +
        escapeHtml(ch.name) +
        '</span>' +
        '<span class="char-style-tag">' +
        escapeHtml(ch.styleLabel || '') +
        '</span>' +
        '</button>';
    }
    gridHtml += '</div>';

    return (
      '<div class="lobby-card wide-card">' +
      '<div class="lobby-top-meta">' +
      '<span>ห้อง <strong>' +
      escapeHtml(roomState.roomCode) +
      '</strong> • ชั้น <strong>' +
      escapeHtml(roomState.grade) +
      '</strong></span>' +
      '<span>สวัสดี <strong>' +
      escapeHtml(me.name) +
      '</strong> (เพื่อนในห้อง ' +
      roomState.playerCount +
      ' / ' +
      roomState.maxPlayers +
      ' คน)</span>' +
      '</div>' +
      this._renderStepper('character') +
      '<h2 class="section-title">เลือกตัวละครจิบิประจำตัวของคุณ</h2>' +
      errHtml +
      gridHtml +
      '<div class="lobby-actions">' +
      '<button type="button" class="primary-btn large" data-action="confirm-char">' +
      iconSvg('check', 24) +
      ' ยืนยันตัวละครนี้ ไปขั้นจับคู่ ' +
      iconSvg('arrowRight', 24) +
      '</button>' +
      '</div>' +
      '</div>'
    );
  }

  _renderPairingScreen(roomState, me, errorMessage) {
    const errHtml = errorMessage
      ? '<div class="alert-box error">' + escapeHtml(errorMessage) + '</div>'
      : '';

    // คำเชิญที่เพื่อนส่งมาหาเรา
    const incomingInvites = [];
    let outgoingInvite = null;
    for (let i = 0; i < roomState.invites.length; i += 1) {
      const inv = roomState.invites[i];
      if (inv.toPlayerId === me.id) incomingInvites.push(inv);
      if (inv.fromPlayerId === me.id) outgoingInvite = inv;
    }

    let incomingHtml = '';
    if (incomingInvites.length > 0) {
      incomingHtml += '<div class="invite-inbox"><h3>มีเพื่อนชวนจับคู่กับคุณ!</h3>';
      for (let i = 0; i < incomingInvites.length; i += 1) {
        const inv = incomingInvites[i];
        incomingHtml +=
          '<div class="invite-row">' +
          '<span><strong>' +
          escapeHtml(inv.fromName) +
          '</strong> ชวนคุณจับคู่เป็นทีมเดียวกัน</span>' +
          '<div class="invite-btns">' +
          '<button type="button" class="primary-btn small" data-action="accept-invite" data-from="' +
          escapeHtml(inv.fromPlayerId) +
          '">ตอบรับจับคู่</button>' +
          '<button type="button" class="danger-btn small" data-action="decline-invite" data-from="' +
          escapeHtml(inv.fromPlayerId) +
          '">ปฏิเสธ</button>' +
          '</div>' +
          '</div>';
      }
      incomingHtml += '</div>';
    }

    let outgoingHtml = '';
    if (outgoingInvite) {
      outgoingHtml =
        '<div class="outgoing-box">' +
        '<span>กำลังรอ <strong>' +
        escapeHtml(outgoingInvite.toName) +
        '</strong> ตอบรับคำเชิญจับคู่...</span>' +
        '<button type="button" class="ghost-btn small" data-action="cancel-invite">ยกเลิกคำเชิญ</button>' +
        '</div>';
    }

    // รายชื่อเพื่อนที่ยังไม่มีคู่ (สามารถชวนจับคู่ได้)
    const availablePeers = [];
    for (let i = 0; i < roomState.players.length; i += 1) {
      const p = roomState.players[i];
      if (p.id !== me.id && !p.partnerId && p.connected) {
        availablePeers.push(p);
      }
    }

    let peersHtml = '';
    if (availablePeers.length === 0) {
      peersHtml =
        '<div class="empty-note">ยังไม่มีเพื่อนว่างสำหรับจับคู่ในตอนนี้ — สามารถรอเพื่อนเข้าห้อง หรือกด "เล่นเดี่ยว" ได้เลย</div>';
    } else {
      peersHtml = '<div class="peer-grid">';
      for (let i = 0; i < availablePeers.length; i += 1) {
        const p = availablePeers[i];
        const ch = getCharacterById(p.characterId);
        const alreadySent = outgoingInvite && outgoingInvite.toPlayerId === p.id;
        peersHtml +=
          '<div class="peer-card">' +
          renderRobotAvatarBadge(p.characterId) +
          '<div class="peer-info">' +
          '<strong>' +
          escapeHtml(p.name) +
          '</strong>' +
          '<span>' +
          escapeHtml(ch.name) +
          (p.mode === 'solo' ? ' (เลือกเดี่ยวไว้)' : '') +
          '</span>' +
          '</div>' +
          '<button type="button" class="primary-btn small" data-action="send-invite" data-target="' +
          escapeHtml(p.id) +
          '"' +
          (alreadySent ? ' disabled' : '') +
          '>' +
          (alreadySent ? 'ส่งคำเชิญแล้ว' : 'ชวนจับคู่') +
          '</button>' +
          '</div>';
      }
      peersHtml += '</div>';
    }

    return (
      '<div class="lobby-card wide-card">' +
      '<div class="lobby-top-meta">' +
      '<span>ห้อง <strong>' +
      escapeHtml(roomState.roomCode) +
      '</strong> • ชั้น <strong>' +
      escapeHtml(roomState.grade) +
      '</strong></span>' +
      '<span>ทีมพร้อมตอนนี้ <strong>' +
      roomState.teamCount +
      ' ทีม</strong> (ต้องอย่างน้อย 2 ทีม)</span>' +
      '</div>' +
      this._renderStepper('pair') +
      '<h2 class="section-title">เลือกจับคู่กับเพื่อน หรือเล่นเดี่ยว</h2>' +
      '<p class="section-sub">ทีมคู่จะสลับกันตอบและทอยลูกเต๋าคนละรอบ (ถ้าอีกคนหลุด เพื่อนที่เหลือเล่นแทนได้)</p>' +
      errHtml +
      incomingHtml +
      outgoingHtml +
      peersHtml +
      '<div class="lobby-actions split">' +
      '<button type="button" class="ghost-btn" data-action="go-char">← เปลี่ยนตัวละคร</button>' +
      '<button type="button" class="accent-btn large" data-action="set-solo">เล่นเดี่ยว (ไปหน้ารอเริ่มเกม) →</button>' +
      '</div>' +
      '</div>'
    );
  }

  _renderWaitingScreen(roomState, me, errorMessage) {
    const errHtml = errorMessage
      ? '<div class="alert-box error">' + escapeHtml(errorMessage) + '</div>'
      : '';

    let partner = null;
    if (me.partnerId) {
      for (let i = 0; i < roomState.players.length; i += 1) {
        if (roomState.players[i].id === me.partnerId) {
          partner = roomState.players[i];
          break;
        }
      }
    }

    // แจ้งคำเชิญเข้าแม้ตอนอยู่หน้ารอแบบเดี่ยว (เผื่อเพื่อนชวนก่อนเริ่มเกม)
    let quickInviteHtml = '';
    if (!partner) {
      for (let i = 0; i < roomState.invites.length; i += 1) {
        const inv = roomState.invites[i];
        if (inv.toPlayerId === me.id) {
          quickInviteHtml +=
            '<div class="invite-row">' +
            '<span><strong>' +
            escapeHtml(inv.fromName) +
            '</strong> ชวนคุณจับคู่!</span>' +
            '<div class="invite-btns">' +
            '<button type="button" class="primary-btn small" data-action="accept-invite" data-from="' +
            escapeHtml(inv.fromPlayerId) +
            '">ตอบรับ</button>' +
            '<button type="button" class="danger-btn small" data-action="decline-invite" data-from="' +
            escapeHtml(inv.fromPlayerId) +
            '">ปฏิเสธ</button>' +
            '</div>' +
            '</div>';
        }
      }
    }

    const myTeamBox = partner
      ? '<div class="my-team-summary pair">' +
        renderRobotAvatarBadge(me.characterId) +
        '<span class="plus-sign">+</span>' +
        renderRobotAvatarBadge(partner.characterId) +
        '<div class="my-team-text">' +
        '<span class="team-badge">ทีมคู่พร้อมแข่ง</span>' +
        '<strong>' +
        escapeHtml(me.name) +
        ' &amp; ' +
        escapeHtml(partner.name) +
        '</strong>' +
        '</div>' +
        '</div>'
      : '<div class="my-team-summary solo">' +
        renderRobotAvatarBadge(me.characterId) +
        '<div class="my-team-text">' +
        '<span class="team-badge solo">ทีมเดี่ยวพร้อมแข่ง</span>' +
        '<strong>' +
        escapeHtml(me.name) +
        '</strong>' +
        '</div>' +
        '</div>';

    let teamsListHtml = '<div class="waiting-teams-grid">';
    for (let i = 0; i < roomState.lobbyTeams.length; i += 1) {
      const t = roomState.lobbyTeams[i];
      const isMine = t.memberIds.indexOf(me.id) !== -1;
      teamsListHtml +=
        '<div class="waiting-team-pill' +
        (isMine ? ' mine' : '') +
        '">' +
        '<span class="wt-type">' +
        (t.type === 'pair' ? 'คู่' : 'เดี่ยว') +
        '</span>' +
        '<span>' +
        escapeHtml(t.name) +
        '</span>' +
        '</div>';
    }
    teamsListHtml += '</div>';

    return (
      '<div class="lobby-card wide-card">' +
      '<div class="lobby-top-meta">' +
      '<span>ห้อง <strong>' +
      escapeHtml(roomState.roomCode) +
      '</strong> • ชั้น <strong>' +
      escapeHtml(roomState.grade) +
      '</strong></span>' +
      '<span>ผู้เล่น ' +
      roomState.playerCount +
      ' คน • <strong>' +
      roomState.teamCount +
      ' ทีม</strong></span>' +
      '</div>' +
      this._renderStepper('waiting') +
      '<h2 class="section-title">พร้อมแล้ว! รอคุณครูกดเริ่มเกม</h2>' +
      errHtml +
      (quickInviteHtml ? '<div class="invite-inbox">' + quickInviteHtml + '</div>' : '') +
      myTeamBox +
      '<div class="waiting-roster-box">' +
      '<h3>ทีมทั้งหมดในห้องตอนนี้ (' +
      roomState.lobbyTeams.length +
      ' ทีม)</h3>' +
      teamsListHtml +
      '</div>' +
      '<div class="lobby-actions split">' +
      '<button type="button" class="ghost-btn" data-action="go-char">เปลี่ยนตัวละคร</button>' +
      (partner
        ? '<button type="button" class="danger-btn" data-action="unpair">ยกเลิกจับคู่</button>'
        : '<button type="button" class="ghost-btn" data-action="go-pair">ไปหน้าจับคู่กับเพื่อน</button>') +
      '</div>' +
      '</div>'
    );
  }
}
