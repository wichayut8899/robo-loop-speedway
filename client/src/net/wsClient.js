// WebSocket Client ฝั่งเบราว์เซอร์ (รองรับ Chrome 109) พร้อมระบบต่อใหม่อัตโนมัติ

export class WsClient {
  constructor(opts) {
    const o = opts || {};
    this.onMessage = typeof o.onMessage === 'function' ? o.onMessage : () => {};
    this.onStatusChange = typeof o.onStatusChange === 'function' ? o.onStatusChange : () => {};
    this.onOpen = typeof o.onOpen === 'function' ? o.onOpen : () => {};

    this.ws = null;
    this.closedByUser = false;
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.pingTimer = null;
  }

  _buildWsUrl() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return protocol + '//' + window.location.host + '/ws';
  }

  connect() {
    this.closedByUser = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this._openSocket();
  }

  _openSocket() {
    if (this.closedByUser) return;
    this.onStatusChange('connecting');

    const ws = new WebSocket(this._buildWsUrl());
    this.ws = ws;

    ws.addEventListener('open', () => {
      if (this.ws !== ws) return;
      this.reconnectAttempts = 0;
      this.onStatusChange('connected');
      this._startPing();
      this.onOpen();
    });

    ws.addEventListener('message', (ev) => {
      if (this.ws !== ws) return;
      try {
        const msg = JSON.parse(ev.data);
        this.onMessage(msg);
      } catch (_err) {
        // ละเว้นข้อความที่ parse ไม่ได้
      }
    });

    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      this._stopPing();
      this.ws = null;
      if (this.closedByUser) {
        this.onStatusChange('disconnected');
        return;
      }
      this.onStatusChange('reconnecting');
      const delay = Math.min(4000, 600 + this.reconnectAttempts * 500);
      this.reconnectAttempts += 1;
      this.reconnectTimer = setTimeout(() => {
        this._openSocket();
      }, delay);
    });

    ws.addEventListener('error', () => {
      // close event จะจัดการ reconnect ต่อให้เอง
    });
  }

  _startPing() {
    this._stopPing();
    this.pingTimer = setInterval(() => {
      this.send('PING', { ts: Date.now() });
    }, 15000);
  }

  _stopPing() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  send(type, payload) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      this.ws.send(JSON.stringify({ type, payload: payload || {} }));
      return true;
    } catch (_err) {
      return false;
    }
  }

  close() {
    this.closedByUser = true;
    this._stopPing();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch (_err) {
        // ignore
      }
      this.ws = null;
    }
  }
}

export function loadSavedSession(storageKey) {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_err) {
    return null;
  }
}

export function saveSession(storageKey, data) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(data));
  } catch (_err) {
    // ignore storage quota errors
  }
}

export function clearSession(storageKey) {
  try {
    window.localStorage.removeItem(storageKey);
  } catch (_err) {
    // ignore
  }
}
