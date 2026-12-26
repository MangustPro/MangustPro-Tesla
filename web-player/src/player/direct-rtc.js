/**
 * MangustPro Zero-Config Direct WebRTC P2P + E2E Encrypted MQTT Signaling.
 *
 * - Exchanges only tiny AES-256-GCM encrypted WebRTC SDP Offer/Answer packets over
 *   free public WSS MQTT brokers under unguessable SHA-256 derived topics.
 * - Transfers all video, audio, touch, GPS, and app-list binary packets directly P2P
 *   over WebRTC DataChannel (local Wi-Fi / Hotspot UDP when on same network).
 * - Matches native Go Pion (`webrtc_bridge.go`) 0xFE / 0xFF 16 KB chunk framing byte-for-byte.
 */

const BROKERS = [
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
];

const ICE_SERVERS = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
];

const PACKET_SINGLE = 0xFE;
const PACKET_CHUNKED = 0xFF;
const MAX_CHUNK_BYTES = 16000;
const MAX_CHUNK_GROUPS = 32;

const textEnc = new TextEncoder();
const textDec = new TextDecoder();

function randomHex(byteLen = 16) {
  const b = crypto.getRandomValues(new Uint8Array(byteLen));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

function uint8ToB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function b64ToUint8(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', textEnc.encode(text));
  return new Uint8Array(buf);
}

export async function deriveTopic(secret, channel) {
  const hash = await sha256(`mangustpro-topic-v1:${secret}`);
  const hex32 = Array.from(hash.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  return `mangustpro/v1/${hex32}/${channel}`;
}

async function deriveAesKey(secret) {
  const raw = await sha256(`mangustpro-aes-v1:${secret}`);
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptJson(secret, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(secret);
  const plain = textEnc.encode(JSON.stringify(obj));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  const combined = new Uint8Array(12 + ct.byteLength);
  combined.set(iv, 0);
  combined.set(ct, 12);
  return uint8ToB64(combined);
}

export async function decryptJson(secret, payloadText) {
  try {
    const raw = b64ToUint8(String(payloadText || '').trim());
    if (raw.byteLength <= 28) return null;
    const iv = raw.subarray(0, 12);
    const ct = raw.subarray(12);
    const key = await deriveAesKey(secret);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return JSON.parse(textDec.decode(plain));
  } catch {
    return null;
  }
}

class ChunkAssembler {
  #groups = new Map();

  feed(arrayBuf) {
    const bytes = arrayBuf instanceof Uint8Array ? arrayBuf : new Uint8Array(arrayBuf);
    if (!bytes.byteLength) return null;
    if (bytes[0] === PACKET_SINGLE) {
      return bytes.slice(1).buffer;
    }
    if (bytes[0] === PACKET_CHUNKED) {
      if (bytes.byteLength < 7) return null;
      const msgId = (bytes[1] << 8) | bytes[2];
      const idx = (bytes[3] << 8) | bytes[4];
      const total = (bytes[5] << 8) | bytes[6];
      if (total <= 0 || total > 512 || idx < 0 || idx >= total) return null;

      let grp = this.#groups.get(msgId);
      if (!grp || grp.total !== total) {
        if (this.#groups.size >= MAX_CHUNK_GROUPS) {
          const oldest = this.#groups.keys().next().value;
          if (oldest !== undefined) this.#groups.delete(oldest);
        }
        grp = { total, received: 0, chunks: new Array(total) };
        this.#groups.set(msgId, grp);
      }
      if (!grp.chunks[idx]) {
        grp.chunks[idx] = bytes.slice(7);
        grp.received++;
      }
      if (grp.received < grp.total) return null;

      let totalLen = 0;
      for (const c of grp.chunks) totalLen += c.byteLength;
      const merged = new Uint8Array(totalLen);
      let off = 0;
      for (const c of grp.chunks) {
        merged.set(c, off);
        off += c.byteLength;
      }
      this.#groups.delete(msgId);
      return merged.buffer;
    }
    return bytes.slice().buffer;
  }
}

function encodeMqttStr(s) {
  const b = textEnc.encode(s);
  const out = new Uint8Array(2 + b.byteLength);
  out[0] = (b.byteLength >> 8) & 0xFF;
  out[1] = b.byteLength & 0xFF;
  out.set(b, 2);
  return out;
}

function encodeVarLen(n) {
  const out = [];
  do {
    let d = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) d |= 0x80;
    out.push(d);
  } while (n > 0);
  return new Uint8Array(out);
}

function concatBytes(...arrays) {
  let len = 0;
  for (const a of arrays) len += a.byteLength;
  const out = new Uint8Array(len);
  let off = 0;
  for (const a of arrays) {
    out.set(a, off);
    off += a.byteLength;
  }
  return out;
}

function mqttPacket(type, body) {
  return concatBytes(new Uint8Array([type]), encodeVarLen(body.byteLength), body);
}

class MqttWsConn {
  #url;
  #ws = null;
  #ready = false;
  #packetId = 1;
  #rxBuf = new Uint8Array(0);
  #pingTimer = null;
  #closed = false;

  constructor(url, { onConnected, onMessage, onClose }) {
    this.#url = url;
    this.onConnected = onConnected;
    this.onMessage = onMessage;
    this.onClose = onClose;
  }

  get ready() { return this.#ready; }

  connect() {
    if (this.#closed) return;
    try {
      const ws = new WebSocket(this.#url, 'mqtt');
      ws.binaryType = 'arraybuffer';
      this.#ws = ws;

      ws.onopen = () => {
        const cid = encodeMqttStr(`mp_w_${randomHex(5)}`);
        const vh = concatBytes(encodeMqttStr('MQTT'), new Uint8Array([4, 2, 0, 30]));
        ws.send(mqttPacket(0x10, concatBytes(vh, cid)));
        this.#pingTimer = setInterval(() => {
          if (this.#ready && ws.readyState === WebSocket.OPEN) {
            try { ws.send(new Uint8Array([0xC0, 0x00])); } catch {}
          }
        }, 20_000);
      };

      ws.onmessage = (ev) => {
        if (!(ev.data instanceof ArrayBuffer)) return;
        this.#feedBytes(new Uint8Array(ev.data));
      };

      ws.onerror = () => {
        this.#ready = false;
      };

      ws.onclose = () => {
        clearInterval(this.#pingTimer);
        this.#ready = false;
        if (!this.#closed) this.onClose?.();
      };
    } catch {
      this.#ready = false;
      if (!this.#closed) this.onClose?.();
    }
  }

  subscribe(topics) {
    if (!this.#ready || !this.#ws || this.#ws.readyState !== WebSocket.OPEN || !topics.length) return;
    const pid = this.#packetId++;
    if (this.#packetId > 65000) this.#packetId = 1;
    const parts = [new Uint8Array([(pid >> 8) & 0xFF, pid & 0xFF])];
    for (const t of topics) parts.push(encodeMqttStr(t), new Uint8Array([0]));
    this.#ws.send(mqttPacket(0x82, concatBytes(...parts)));
  }

  publish(topic, payloadText) {
    if (!this.#ready || !this.#ws || this.#ws.readyState !== WebSocket.OPEN) return false;
    this.#ws.send(mqttPacket(0x30, concatBytes(encodeMqttStr(topic), textEnc.encode(payloadText))));
    return true;
  }

  #feedBytes(chunk) {
    this.#rxBuf = concatBytes(this.#rxBuf, chunk);
    let offset = 0;
    const all = this.#rxBuf;
    while (offset + 2 <= all.byteLength) {
      const b0 = all[offset];
      let remLen = 0;
      let mult = 1;
      let pos = offset + 1;
      let lenOk = false;
      while (pos < all.byteLength) {
        const enc = all[pos++];
        remLen += (enc & 127) * mult;
        if ((enc & 128) === 0) { lenOk = true; break; }
        mult *= 128;
        if (mult > 2097152) { offset = all.byteLength; break; }
      }
      if (!lenOk || pos + remLen > all.byteLength) break;

      const body = all.subarray(pos, pos + remLen);
      const pktType = (b0 >> 4) & 0x0F;
      if (pktType === 2 && body.byteLength >= 2 && body[1] === 0) {
        this.#ready = true;
        this.onConnected?.(this);
      } else if (pktType === 3 && body.byteLength >= 2) {
        const qos = (b0 >> 1) & 0x03;
        const tLen = (body[0] << 8) | body[1];
        let p = 2 + tLen;
        if (p <= body.byteLength) {
          const topic = textDec.decode(body.subarray(2, 2 + tLen));
          if (qos > 0) p += 2;
          if (p <= body.byteLength) {
            this.onMessage?.(topic, textDec.decode(body.subarray(p)));
          }
        }
      }
      offset = pos + remLen;
    }
    this.#rxBuf = offset > 0 ? all.slice(offset) : all;
  }

  close() {
    this.#closed = true;
    this.#ready = false;
    clearInterval(this.#pingTimer);
    try { this.#ws?.close(); } catch {}
    this.#ws = null;
  }
}

class SignalingPool {
  #conns = new Map();
  #topics = new Set();
  #closed = false;
  #timers = new Set();
  #onMessage;
  #onReady;

  constructor({ onMessage, onReady }) {
    this.#onMessage = onMessage;
    this.#onReady = onReady;
    for (const url of BROKERS) this.#connectUrl(url, 0);
  }

  #connectUrl(url, delayMs) {
    if (this.#closed) return;
    const t = setTimeout(() => {
      this.#timers.delete(t);
      if (this.#closed) return;
      this.#conns.get(url)?.close();
      const conn = new MqttWsConn(url, {
        onConnected: (c) => {
          const list = [...this.#topics];
          if (list.length) c.subscribe(list);
          this.#onReady?.();
        },
        onMessage: (topic, payload) => this.#onMessage?.(topic, payload),
        onClose: () => {
          if (!this.#closed && this.#conns.get(url) === conn) {
            this.#connectUrl(url, 3500);
          }
        },
      });
      this.#conns.set(url, conn);
      conn.connect();
    }, delayMs);
    this.#timers.add(t);
  }

  subscribe(topic) {
    this.#topics.add(topic);
    for (const c of this.#conns.values()) {
      if (c.ready) c.subscribe([topic]);
    }
  }

  publish(topic, payloadText) {
    let ok = false;
    for (const c of this.#conns.values()) {
      if (c.ready && c.publish(topic, payloadText)) ok = true;
    }
    return ok;
  }

  get hasReadyBroker() {
    for (const c of this.#conns.values()) {
      if (c.ready) return true;
    }
    return false;
  }

  close() {
    this.#closed = true;
    for (const t of this.#timers) clearTimeout(t);
    this.#timers.clear();
    for (const c of this.#conns.values()) c.close();
    this.#conns.clear();
  }
}

export class DirectRtcLink {
  #callbacks;
  #pairPool = null;
  #rtcPool = null;
  #pc = null;
  #dc = null;
  #assembler = new ChunkAssembler();
  #nextMsgId = 1;
  #secret = '';
  #offerTopic = '';
  #answerTopic = '';
  #sessionId = '';
  #answerApplied = false;
  #closed = false;
  #retryTimer = null;

  constructor(callbacks) {
    this.#callbacks = callbacks;
  }

  get connected() {
    return Boolean(this.#dc && this.#dc.readyState === 'open');
  }

  async waitForPairing(code, { onPaired, onStatus }) {
    this.stopPairing();
    if (!globalThis.crypto?.subtle) {
      onStatus?.('Потрібен HTTPS (https://mangustpro.github.io/MangustPro-Tesla/) для захищеного QR-підключення');
      return;
    }
    const clean = String(code || '').replace(/\D/g, '');
    if (clean.length !== 6) return;
    const pairKey = `pair:${clean}`;
    const replyTopic = await deriveTopic(pairKey, 'reply');
    let settled = false;

    onStatus?.('Готово до сканування QR або введення 6 цифр у MangustPro…');

    this.#pairPool = new SignalingPool({
      onReady: () => {
        this.#pairPool?.subscribe(replyTopic);
      },
      onMessage: async (topic, payload) => {
        if (settled || topic !== replyTopic) return;
        const msg = await decryptJson(pairKey, payload);
        if (msg?.type === 'paired' && msg.pairSecret) {
          settled = true;
          this.stopPairing();
          onPaired?.(msg.pairSecret, msg.deviceName || 'Android');
        }
      },
    });
    this.#pairPool.subscribe(replyTopic);
  }

  stopPairing() {
    this.#pairPool?.close();
    this.#pairPool = null;
  }

  async connect(pairSecret) {
    this.close();
    if (!globalThis.crypto?.subtle || !globalThis.RTCPeerConnection) {
      this.#callbacks.onStatus?.('error', 'WebRTC / WebCrypto потребує HTTPS браузера');
      return;
    }
    this.#closed = false;
    this.#secret = pairSecret;
    this.#offerTopic = await deriveTopic(pairSecret, 'offer');
    this.#answerTopic = await deriveTopic(pairSecret, 'answer');

    this.#callbacks.onStatus?.('connecting', 'Пошук вашого Android через P2P…');

    this.#rtcPool = new SignalingPool({
      onReady: () => {
        this.#rtcPool?.subscribe(this.#answerTopic);
        if (!this.connected && !this.#pc) this.#attemptOffer();
      },
      onMessage: async (topic, payload) => {
        if (this.#closed || topic !== this.#answerTopic) return;
        const msg = await decryptJson(this.#secret, payload);
        if (!msg || msg.type !== 'answer' || msg.sessionId !== this.#sessionId || !msg.sdp) return;
        if (this.#answerApplied || !this.#pc) return;
        this.#answerApplied = true;
        clearTimeout(this.#retryTimer);
        this.#callbacks.onStatus?.('connecting', 'Відповідь отримано · P2P з’єднання…');
        // Watchdog if ICE/DTLS stalls after answer instead of killing active handshake after 4.8s
        this.#retryTimer = setTimeout(() => {
          if (!this.#closed && !this.connected) {
            this.#scheduleRetry(1500);
          }
        }, 12_000);
        try {
          await this.#pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp });
        } catch {
          this.#scheduleRetry(2500);
        }
      },
    });
    this.#rtcPool.subscribe(this.#answerTopic);
    this.#attemptOffer();
  }

  async #attemptOffer() {
    if (this.#closed || this.connected) return;
    clearTimeout(this.#retryTimer);
    this.#cleanupPeer();

    if (!this.#rtcPool?.hasReadyBroker) {
      this.#retryTimer = setTimeout(() => this.#attemptOffer(), 900);
      return;
    }

    this.#sessionId = `s_${randomHex(8)}`;
    this.#answerApplied = false;
    const mySession = this.#sessionId;

    const pc = new RTCPeerConnection({
      iceServers: ICE_SERVERS,
      bundlePolicy: 'max-bundle',
    });
    this.#pc = pc;

    const dc = pc.createDataChannel('mangust-stream', { ordered: true });
    dc.binaryType = 'arraybuffer';
    this.#dc = dc;

    dc.onopen = async () => {
      if (this.#closed || this.#pc !== pc) return;
      clearTimeout(this.#retryTimer);
      const label = await this.#detectTransportLabel(pc);
      this.#callbacks.onStatus?.('online', label);
      this.#callbacks.onOpen?.();
    };

    dc.onmessage = (ev) => {
      if (this.#pc !== pc || !(ev.data instanceof ArrayBuffer)) return;
      const packet = this.#assembler.feed(ev.data);
      if (packet) this.#callbacks.onPacketRaw?.(packet);
    };

    dc.onclose = () => {
      if (this.#pc !== pc || this.#closed) return;
      this.#callbacks.onClose?.();
      this.#callbacks.onStatus?.('offline', 'P2P-сеанс завершено — перепідключення…');
      this.#scheduleRetry(1000);
    };

    pc.oniceconnectionstatechange = () => {
      if (this.#pc !== pc || this.#closed) return;
      if (pc.iceConnectionState === 'checking') {
        this.#callbacks.onStatus?.('connecting', 'Перевірка локального P2P маршруту…');
      } else if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
        this.#callbacks.onStatus?.('connecting', 'P2P маршрут знайдено · відкриття каналу…');
      } else if (pc.iceConnectionState === 'failed') {
        this.#callbacks.onStatus?.('offline', 'P2P маршрут не вдався · повтор…');
        this.#scheduleRetry(2500);
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.#pc !== pc || this.#closed) return;
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.#callbacks.onClose?.();
        this.#scheduleRetry(2500);
      }
    };

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (pc.iceGatheringState !== 'complete') {
        await new Promise((resolve) => {
          let done = false;
          const finish = () => { if (!done) { done = true; clearTimeout(maxT); clearTimeout(hostT); resolve(); } };
          let hostT = null;
          const maxT = setTimeout(finish, 650);
          pc.onicecandidate = (ev) => {
            if (!ev.candidate) { finish(); return; }
            if (ev.candidate.type === 'srflx') { finish(); return; }
            if (ev.candidate.type === 'host' && !hostT) {
              hostT = setTimeout(finish, 260);
            }
          };
          pc.onicegatheringstatechange = () => {
            if (pc.iceGatheringState === 'complete') finish();
          };
        });
      }
      if (this.#closed || this.#pc !== pc || this.#sessionId !== mySession) return;

      const encrypted = await encryptJson(this.#secret, {
        type: 'offer',
        sessionId: mySession,
        sdp: pc.localDescription.sdp,
      });
      const published = this.#rtcPool?.publish(this.#offerTopic, encrypted);
      if (!published) {
        this.#retryTimer = setTimeout(() => {
          if (!this.#closed && !this.connected && !this.#answerApplied && this.#pc === pc) {
            this.#attemptOffer();
          }
        }, 700);
        return;
      }
      this.#callbacks.onStatus?.('connecting', 'Очікування MangustPro на Android…');

      // Fast retry if phone has NOT answered yet
      this.#retryTimer = setTimeout(() => {
        if (!this.#closed && !this.connected && !this.#answerApplied && this.#pc === pc) {
          this.#attemptOffer();
        }
      }, 2400);
    } catch {
      this.#scheduleRetry(3000);
    }
  }

  async #detectTransportLabel(pc) {
    try {
      const stats = await pc.getStats();
      for (const report of stats.values()) {
        if (report.type === 'candidate-pair' && report.nominated && report.state === 'succeeded') {
          const local = stats.get(report.localCandidateId);
          if (local?.candidateType === 'host' || local?.candidateType === 'prflx') {
            return 'Локально · WebRTC P2P';
          }
          return 'WebRTC P2P';
        }
      }
    } catch {}
    return 'WebRTC P2P';
  }

  #scheduleRetry(delayMs) {
    clearTimeout(this.#retryTimer);
    if (this.#closed) return;
    this.#cleanupPeer();
    this.#retryTimer = setTimeout(() => this.#attemptOffer(), delayMs);
  }

  sendBinary(uint8Array) {
    if (!this.#dc || this.#dc.readyState !== 'open') return false;
    const payload = uint8Array instanceof Uint8Array ? uint8Array : new Uint8Array(uint8Array);
    if (payload.byteLength <= MAX_CHUNK_BYTES) {
      const pkt = new Uint8Array(1 + payload.byteLength);
      pkt[0] = PACKET_SINGLE;
      pkt.set(payload, 1);
      this.#dc.send(pkt);
      return true;
    }
    const total = Math.ceil(payload.byteLength / MAX_CHUNK_BYTES);
    const msgId = this.#nextMsgId++ & 0xFFFF;
    for (let i = 0; i < total; i++) {
      const start = i * MAX_CHUNK_BYTES;
      const end = Math.min(start + MAX_CHUNK_BYTES, payload.byteLength);
      const slice = payload.subarray(start, end);
      const pkt = new Uint8Array(7 + slice.byteLength);
      pkt[0] = PACKET_CHUNKED;
      pkt[1] = (msgId >> 8) & 0xFF;
      pkt[2] = msgId & 0xFF;
      pkt[3] = (i >> 8) & 0xFF;
      pkt[4] = i & 0xFF;
      pkt[5] = (total >> 8) & 0xFF;
      pkt[6] = total & 0xFF;
      pkt.set(slice, 7);
      this.#dc.send(pkt);
    }
    return true;
  }

  #cleanupPeer() {
    if (this.#dc) { try { this.#dc.close(); } catch {} this.#dc = null; }
    if (this.#pc) { try { this.#pc.close(); } catch {} this.#pc = null; }
  }

  close() {
    this.#closed = true;
    clearTimeout(this.#retryTimer);
    this.#cleanupPeer();
    this.#rtcPool?.close();
    this.#rtcPool = null;
  }
}
