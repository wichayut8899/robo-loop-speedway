// หน้าจอนักเรียน 4 ขั้นก่อนเริ่มแข่ง: เข้าห้อง > เลือกตัวละคร > จับคู่ > รอคุณครูเริ่มเกม
// UI ภาษาไทยทั้งหมด สไตล์ของเล่นสีสด อ่านง่ายสำหรับ ป.2–ป.3

import { ROBOT_CHARACTERS, getCharacterById } from '../../../shared/characters.js';

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderRobotAvatarBadge(characterId) {
  const ch = getCharacterById(characterId);
  return (
    '<div class="robot-preview-badge" style="background:' +
    ch.primary +
    ';border-color:' +
    ch.visor +
    '">' +
    '<div class="robot-preview-visor" style="background:' +
    ch.visor +
    '">' +
    '<span class="robot-eye"></span><span class="robot-eye"></span>' +
    '</div>' +
    '<div class="robot-preview-chest" style="background:' +
    ch.secondary +
    '"></div>' +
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
      '<h1>Robo-Loop Speedway</h1>' +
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
      '>เข้าห้องเรียน</button>' +
      '</form>' +
      '<div class="join-footer">' +
      '<span class="conn-dot ' +
      escapeHtml(wsStatus) +
      '">' +
      connText +
      '</span>' +
      '<a class="teacher-link" href="/teacher">สำหรับคุณครู (สร้าง/คุมห้อง)</a>' +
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
      '<h2 class="section-title">เลือกหุ่นยนต์ประจำตัวของคุณ</h2>' +
      errHtml +
      gridHtml +
      '<div class="lobby-actions">' +
      '<button type="button" class="primary-btn large" data-action="confirm-char">ยืนยันหุ่นยนต์นี้ ไปขั้นจับคู่ →</button>' +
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
