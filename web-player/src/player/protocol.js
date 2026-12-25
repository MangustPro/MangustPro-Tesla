/**
 * MangustPro Binary Wire Protocol
 * Shared between Android StreamingService, Cloud WebRTC DataChannel, and Tesla Web Player.
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const PacketType = {
  // Client -> Phone
  RESIZE: 0x10,
  TOUCH_MOVE_MULTI: 0x11,
  TOUCH_DOWN: 0x20,     // 0x20 | slot (0..3)
  TOUCH_UP: 0x30,       // 0x30 | slot (0..3)
  KEY_EVENT: 0x40,
  LOCATION: 0x50,
  PROCESSOR_INFO: 0x60,
  TEXT_COMMIT: 0x70,
  CONTROL_JSON: 0x7f,

  // Phone -> Client
  VIDEO_CONFIG: 0x01,   // codec + width + height + SPS/PPS/VPS
  VIDEO_KEYFRAME: 0x02,
  VIDEO_DELTA: 0x03,
  AUDIO_PCM: 0x04,
  AUDIO_OPUS: 0x05,
  SERVER_JSON: 0x0f,
};

export const CodecId = {
  H264: 1,
  HEVC: 2,
};

export const ANDROID_KEYCODES = {
  Enter: 66, NumpadEnter: 66, Backspace: 67, Delete: 112, Tab: 61, Space: 62, Escape: 111,
  ArrowUp: 19, ArrowDown: 20, ArrowLeft: 21, ArrowRight: 22, Home: 122, End: 123,
  PageUp: 92, PageDown: 93, Insert: 124, ShiftLeft: 59, ShiftRight: 60,
  ControlLeft: 113, ControlRight: 114, AltLeft: 57, AltRight: 58, MetaLeft: 117, MetaRight: 118,
  CapsLock: 115, Minus: 69, Equal: 70, BracketLeft: 71, BracketRight: 72,
  Backslash: 73, Semicolon: 74, Quote: 75, Backquote: 68, Comma: 55, Period: 56, Slash: 76,
  BrowserBack: 4, MediaPlayPause: 85, MediaPlay: 126, MediaPause: 127,
  MediaNext: 87, MediaPrevious: 88, AudioVolumeUp: 24, AudioVolumeDown: 25,
};

export function processorPacket(cores = navigator.hardwareConcurrency || 4) {
  return Uint8Array.of(PacketType.PROCESSOR_INFO | Math.min(Math.max(cores, 1), 15));
}

export function resizePacket(width, height) {
  const w = Math.max(320, Math.min(3840, Math.round(width)));
  const h = Math.max(240, Math.min(2160, Math.round(height)));
  const buf = new Uint8Array(5);
  const view = new DataView(buf.buffer);
  buf[0] = PacketType.RESIZE;
  view.setUint16(1, w, false);
  view.setUint16(3, h, false);
  return buf;
}

export function touchDownPacket(slot, x, y, timestampMs = Date.now() & 0xffff) {
  const buf = new Uint8Array(7);
  const view = new DataView(buf.buffer);
  buf[0] = PacketType.TOUCH_DOWN | (slot & 0x03);
  view.setUint16(1, Math.max(0, Math.round(x)), false);
  view.setUint16(3, Math.max(0, Math.round(y)), false);
  view.setUint16(5, timestampMs & 0xffff, false);
  return buf;
}

export function touchUpPacket(slot, x, y, timestampMs = Date.now() & 0xffff) {
  const buf = new Uint8Array(7);
  const view = new DataView(buf.buffer);
  buf[0] = PacketType.TOUCH_UP | (slot & 0x03);
  view.setUint16(1, Math.max(0, Math.round(x)), false);
  view.setUint16(3, Math.max(0, Math.round(y)), false);
  view.setUint16(5, timestampMs & 0xffff, false);
  return buf;
}

export function touchMovePacket(activeTouches, changedMask) {
  const buf = new Uint8Array(19);
  const view = new DataView(buf.buffer);
  buf[0] = PacketType.TOUCH_MOVE_MULTI;
  buf[1] = changedMask & 0x0f;
  let activeMask = 0;
  for (const t of activeTouches) {
    if (t.slot < 0 || t.slot > 3) continue;
    activeMask |= (1 << t.slot);
    view.setUint16(3 + t.slot * 4, Math.max(0, Math.round(t.x)), false);
    view.setUint16(5 + t.slot * 4, Math.max(0, Math.round(t.y)), false);
  }
  buf[2] = activeMask;
  return buf;
}

export function mapDomKeyToAndroid(code) {
  if (ANDROID_KEYCODES[code] !== undefined) return ANDROID_KEYCODES[code];
  if (/^Key[A-Z]$/.test(code)) return code.charCodeAt(3) - 65 + 29;
  if (/^(Digit|Numpad)[0-9]$/.test(code)) return Number(code.slice(-1)) + 7;
  if (/^F([1-9]|1[0-2])$/.test(code)) return Number(code.slice(1)) + 130;
  return 0;
}

export function androidKeyPacket(action, keyCode) {
  // action: 0 = down, 1 = up, 2 = press (down+up)
  const buf = new Uint8Array(4);
  const view = new DataView(buf.buffer);
  buf[0] = PacketType.KEY_EVENT;
  buf[1] = action & 0xff;
  view.setUint16(2, keyCode & 0xffff, false);
  return buf;
}

export function textCommitPacket(text) {
  const encoded = textEncoder.encode(text);
  const buf = new Uint8Array(1 + encoded.length);
  buf[0] = PacketType.TEXT_COMMIT;
  buf.set(encoded, 1);
  return buf;
}

export function locationPacket({ lat, lon, speed = 0, bearing = 0, accuracy = 5, altitude = 0, timestamp = Date.now() }) {
  const buf = new Uint8Array(41);
  const view = new DataView(buf.buffer);
  buf[0] = PacketType.LOCATION;
  view.setFloat64(1, lat, false);
  view.setFloat64(9, lon, false);
  view.setFloat32(17, speed, false);
  view.setFloat32(21, bearing, false);
  view.setFloat32(25, accuracy, false);
  view.setFloat32(29, altitude, false);
  view.setFloat64(33, timestamp, false);
  return buf;
}

export function controlJsonPacket(payload) {
  const encoded = textEncoder.encode(JSON.stringify(payload));
  const buf = new Uint8Array(1 + encoded.length);
  buf[0] = PacketType.CONTROL_JSON;
  buf.set(encoded, 1);
  return buf;
}

/**
 * Decode an incoming binary packet from the phone/cloud streamer.
 */
export function parseServerPacket(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  if (bytes.length < 1) return null;
  const type = bytes[0];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (type === PacketType.VIDEO_CONFIG && bytes.length >= 10) {
    return {
      type: 'video-config',
      codec: bytes[1],
      width: view.getUint16(2, false),
      height: view.getUint16(4, false),
      fps: bytes[6],
      data: bytes.subarray(10),
    };
  }
  if ((type === PacketType.VIDEO_KEYFRAME || type === PacketType.VIDEO_DELTA) && bytes.length >= 9) {
    const tsUs = Number(view.getBigUint64(1, false));
    return {
      type: type === PacketType.VIDEO_KEYFRAME ? 'video-key' : 'video-delta',
      timestampUs: tsUs,
      data: bytes.subarray(9),
    };
  }
  if ((type === PacketType.AUDIO_PCM || type === PacketType.AUDIO_OPUS) && bytes.length >= 9) {
    const tsUs = Number(view.getBigUint64(1, false));
    return {
      type: type === PacketType.AUDIO_OPUS ? 'audio-opus' : 'audio-pcm',
      timestampUs: tsUs,
      data: bytes.subarray(9),
    };
  }
  if (type === PacketType.SERVER_JSON) {
    try {
      return {
        type: 'json',
        payload: JSON.parse(textDecoder.decode(bytes.subarray(1))),
      };
    } catch {
      return null;
    }
  }
  return null;
}
