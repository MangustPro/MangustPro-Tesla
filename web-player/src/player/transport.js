/**
 * MangustPro Unified Transport Layer
 * Supports:
 * 1. Zero-Config Direct WebRTC P2P (QR / 6-digit E2E MQTT signaling -> Local LAN/Hotspot UDP P2P)
 * 2. Direct Local WebSocket (WS/WSS) over Android Hotspot OR USB adb forward (127.0.0.1:8080)
 * 3. Self-Hosted MangustPro Cloud (WebRTC DataChannel + QR/6-digit pairing)
 */

import { parseServerPacket, processorPacket } from './protocol.js';
import { DirectRtcLink } from './direct-rtc.js';

export class MangustTransport {
  #ws = null;
  #pc = null;
  #dc = null;
  #direct = null;
  #mode = 'disconnected';
  #url = '';
  #reconnectTimer = null;
  #explicitClose = false;

  constructor(callbacks) {
    this.cb = callbacks;
  }

  get connected() {
    return (this.#ws && this.#ws.readyState === WebSocket.OPEN) ||
           (this.#dc && this.#dc.readyState === 'open') ||
           Boolean(this.#direct && this.#direct.connected);
  }

  get mode() {
    return this.#mode;
  }

  connectDirectP2P(pairSecret) {
    this.disconnect();
    this.#explicitClose = false;
    this.#mode = 'direct-p2p';
    this.#direct = new DirectRtcLink({
      onStatus: (state, text) => this.cb.onStatus?.(state, text),
      onOpen: () => {
        this.sendBinary(processorPacket());
        this.cb.onOpen?.();
      },
      onClose: () => {
        this.cb.onClose?.();
      },
      onPacketRaw: (buf) => {
        const pkt = parseServerPacket(buf);
        if (pkt) this.cb.onPacket?.(pkt);
      },
    });
    this.#direct.connect(pairSecret);
  }

  connectLocal(url) {
    this.disconnect();
    this.#explicitClose = false;
    this.#url = url;
    this.#mode = 'local';
    this.cb.onStatus?.('connecting', `Підключення до ${url}…`);

    try {
      const ws = new WebSocket(url);
      ws.binaryType = 'arraybuffer';
      this.#ws = ws;

      ws.onopen = () => {
        clearTimeout(this.#reconnectTimer);
        this.cb.onStatus?.('online', `Локально · ${url}`);
        this.sendBinary(processorPacket());
        this.cb.onOpen?.();
      };

      ws.onmessage = (ev) => {
        if (ev.data instanceof ArrayBuffer) {
          const pkt = parseServerPacket(ev.data);
          if (pkt) this.cb.onPacket?.(pkt);
        } else if (typeof ev.data === 'string') {
          try {
            this.cb.onPacket?.({ type: 'json', payload: JSON.parse(ev.data) });
          } catch {}
        }
      };

      ws.onerror = () => {
        this.cb.onStatus?.('error', `Не вдалося підключитися до ${url}`);
      };

      ws.onclose = () => {
        if (this.#ws === ws) {
          this.#ws = null;
          this.cb.onClose?.();
          this.cb.onStatus?.('offline', 'З’єднання перервано — перепідключення…');
          if (!this.#explicitClose && this.#mode === 'local' && this.#url) {
            clearTimeout(this.#reconnectTimer);
            const target = this.#url;
            this.#reconnectTimer = setTimeout(() => {
              if (!this.#explicitClose) this.connectLocal(target);
            }, 3000);
          }
        }
      };
    } catch (err) {
      this.cb.onStatus?.('error', String(err.message || err));
    }
  }

  async autoDiscover() {
    // Same-origin first (when Web Player is served directly by MangustPro APK!)
    const candidates = [];
    if (location.hostname && location.hostname !== 'localhost') {
      const wsScheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
      candidates.push(`${wsScheme}//${location.host}/stream`);
    }
    // Common Android hotspot & USB adb forward endpoints for laptop testing
    candidates.push(
      'ws://127.0.0.1:8080/stream',
      'ws://192.168.43.1:8080/stream',
      'wss://192.168.43.1:8443/stream',
      'ws://192.168.137.1:8080/stream',
      'ws://192.168.100.1:8080/stream',
    );

    for (const url of candidates) {
      const ok = await this.#probeWs(url, 1200);
      if (ok) {
        this.connectLocal(url);
        return url;
      }
    }
    this.cb.onStatus?.('offline', 'Телефон не знайдено. Перевірте точку доступу або adb forward.');
    return null;
  }

  #probeWs(url, timeoutMs) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { ws.close(); } catch {}
        resolve(v);
      };
      const timer = setTimeout(() => finish(false), timeoutMs);
      let ws;
      try {
        ws = new WebSocket(url);
        ws.onopen = () => finish(true);
        ws.onerror = () => finish(false);
      } catch {
        finish(false);
      }
    });
  }

  async connectCloudWebRtc(cloudBaseUrl, sessionToken) {
    this.disconnect();
    this.#mode = 'cloud';
    const wsBase = cloudBaseUrl.replace(/^http/, 'ws').replace(/\/$/, '');
    this.cb.onStatus?.('connecting', 'З’єднання з MangustPro Cloud (WebRTC)…');

    const sigWs = new WebSocket(`${wsBase}/ws/signaling?role=player&token=${encodeURIComponent(sessionToken)}`);
    this.#ws = sigWs;

    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    this.#pc = pc;

    const dc = pc.createDataChannel('mangust-stream', { ordered: false, maxRetransmits: 0 });
    dc.binaryType = 'arraybuffer';
    this.#dc = dc;

    dc.onopen = () => {
      this.cb.onStatus?.('online', 'MangustPro Cloud · WebRTC');
      this.sendBinary(processorPacket());
      this.cb.onOpen?.();
    };
    dc.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) {
        const pkt = parseServerPacket(ev.data);
        if (pkt) this.cb.onPacket?.(pkt);
      }
    };
    dc.onclose = () => this.cb.onClose?.();

    pc.onicecandidate = (e) => {
      if (e.candidate && sigWs.readyState === WebSocket.OPEN) {
        sigWs.send(JSON.stringify({ type: 'ice', candidate: e.candidate }));
      }
    };

    sigWs.onopen = async () => {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      sigWs.send(JSON.stringify({ type: 'offer', sdp: offer.sdp }));
    };

    sigWs.onmessage = async (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'answer' && msg.sdp) {
          await pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp });
        } else if (msg.type === 'ice' && msg.candidate) {
          await pc.addIceCandidate(msg.candidate);
        }
      } catch {}
    };
  }

  sendBinary(uint8Array) {
    if (this.#mode === 'direct-p2p' && this.#direct) {
      return this.#direct.sendBinary(uint8Array);
    }
    if (this.#dc && this.#dc.readyState === 'open') {
      this.#dc.send(uint8Array);
      return true;
    }
    if (this.#ws && this.#ws.readyState === WebSocket.OPEN && this.#mode === 'local') {
      this.#ws.send(uint8Array);
      return true;
    }
    return false;
  }

  disconnect() {
    this.#explicitClose = true;
    clearTimeout(this.#reconnectTimer);
    if (this.#direct) { try { this.#direct.close(); } catch {} this.#direct = null; }
    if (this.#dc) { try { this.#dc.close(); } catch {} this.#dc = null; }
    if (this.#pc) { try { this.#pc.close(); } catch {} this.#pc = null; }
    if (this.#ws) { try { this.#ws.close(); } catch {} this.#ws = null; }
    this.#mode = 'disconnected';
  }
}
