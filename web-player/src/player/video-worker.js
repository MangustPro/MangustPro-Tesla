/**
 * MangustPro Video Decoder Worker
 * Runs WebCodecs VideoDecoder + OffscreenCanvas WebGL 2 rendering off the main thread
 * with dynamic H.264 SPS profile/level parsing and artifact-free keyframe recovery.
 */

let canvas = null;
let gl = null;
let ctx2d = null;
let texture = null;
let decoder = null;
let configured = false;
let awaitingKeyFrame = true;
let frameCount = 0;
let lastStatsAt = performance.now();
let currentWidth = 1280;
let currentHeight = 720;
let currentCodecId = 1;
let currentCodec = 'avc1.64002a';
let extraConfig = null;
let lastRecoverAt = 0;

function hex2(b) {
  return (b & 0xFF).toString(16).padStart(2, '0');
}

/**
 * Parses exact Annex-B H.264 SPS (NAL type 7) bytes [profile_idc, constraint_flags, level_idc]
 * so Chrome/VideoToolbox/VAAPI hardware decoders match Qualcomm/Exynos High/Main/Baseline streams 1:1.
 */
function parseAvcCodecFromAnnexB(bytes) {
  if (!bytes || bytes.byteLength < 7) return 'avc1.64002a';
  for (let i = 0; i < bytes.byteLength - 6; i++) {
    let scLen = 0;
    if (bytes[i] === 0 && bytes[i + 1] === 0 && bytes[i + 2] === 1) scLen = 3;
    else if (bytes[i] === 0 && bytes[i + 1] === 0 && bytes[i + 2] === 0 && bytes[i + 3] === 1) scLen = 4;
    if (scLen > 0) {
      const nalIdx = i + scLen;
      if (nalIdx + 3 < bytes.byteLength && (bytes[nalIdx] & 0x1F) === 7) {
        const profile = bytes[nalIdx + 1];
        const compat = bytes[nalIdx + 2];
        const level = bytes[nalIdx + 3];
        return `avc1.${hex2(profile)}${hex2(compat)}${hex2(level)}`;
      }
    }
  }
  return 'avc1.64002a';
}

function payloadHasParameterSet(bytes, codecId) {
  if (!bytes || bytes.byteLength < 5) return false;
  const limit = Math.min(bytes.byteLength - 4, 64);
  for (let i = 0; i < limit; i++) {
    let scLen = 0;
    if (bytes[i] === 0 && bytes[i + 1] === 0 && bytes[i + 2] === 1) scLen = 3;
    else if (bytes[i] === 0 && bytes[i + 1] === 0 && bytes[i + 2] === 0 && bytes[i + 3] === 1) scLen = 4;
    if (scLen > 0) {
      const nal = bytes[i + scLen];
      if (codecId === 2) {
        const t = (nal >> 1) & 0x3F;
        if (t === 32 || t === 33) return true; // HEVC VPS/SPS
      } else {
        if ((nal & 0x1F) === 7) return true; // AVC SPS
      }
    }
  }
  return false;
}

function requestRecover(reason) {
  awaitingKeyFrame = true;
  const now = performance.now();
  if (now - lastRecoverAt > 500) {
    lastRecoverAt = now;
    self.postMessage({ type: 'recover', reason });
  }
}

function initWebGL(offscreen) {
  const context = offscreen.getContext('webgl2', {
    alpha: false,
    antialias: false,
    desynchronized: true,
    powerPreference: 'high-performance',
  });
  if (!context) return false;

  const vsSrc = `#version 300 es
    const vec2 pos[4] = vec2[](vec2(-1,-1), vec2(1,-1), vec2(-1,1), vec2(1,1));
    const vec2 uv[4] = vec2[](vec2(0,1), vec2(1,1), vec2(0,0), vec2(1,0));
    out vec2 vUv;
    void main() {
      gl_Position = vec4(pos[gl_VertexID], 0.0, 1.0);
      vUv = uv[gl_VertexID];
    }`;
  const fsSrc = `#version 300 es
    precision mediump float;
    uniform sampler2D uTex;
    in vec2 vUv;
    out vec4 outColor;
    void main() {
      outColor = texture(uTex, vUv);
    }`;

  const compile = (type, src) => {
    const sh = context.createShader(type);
    context.shaderSource(sh, src);
    context.compileShader(sh);
    return sh;
  };
  const prog = context.createProgram();
  context.attachShader(prog, compile(context.VERTEX_SHADER, vsSrc));
  context.attachShader(prog, compile(context.FRAGMENT_SHADER, fsSrc));
  context.linkProgram(prog);
  context.useProgram(prog);

  texture = context.createTexture();
  context.bindTexture(context.TEXTURE_2D, texture);
  context.texParameteri(context.TEXTURE_2D, context.TEXTURE_WRAP_S, context.CLAMP_TO_EDGE);
  context.texParameteri(context.TEXTURE_2D, context.TEXTURE_WRAP_T, context.CLAMP_TO_EDGE);
  context.texParameteri(context.TEXTURE_2D, context.TEXTURE_MIN_FILTER, context.LINEAR);
  context.texParameteri(context.TEXTURE_2D, context.TEXTURE_MAG_FILTER, context.LINEAR);

  gl = context;
  return true;
}

function drawFrame(frame) {
  if (!canvas) {
    frame.close();
    return;
  }
  const w = frame.displayWidth || frame.codedWidth || currentWidth;
  const h = frame.displayHeight || frame.codedHeight || currentHeight;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    if (gl) gl.viewport(0, 0, w, h);
  }

  if (gl && !gl.isContextLost()) {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  } else if (ctx2d) {
    ctx2d.drawImage(frame, 0, 0, w, h);
  }

  frame.close();
  frameCount++;
  const now = performance.now();
  if (now - lastStatsAt >= 1200) {
    const fps = Math.round((frameCount * 1000) / (now - lastStatsAt));
    self.postMessage({ type: 'stats', fps, width: w, height: h });
    frameCount = 0;
    lastStatsAt = now;
  }
}

function resetDecoder() {
  if (decoder) {
    try { decoder.close(); } catch {}
    decoder = null;
  }
  configured = false;
  awaitingKeyFrame = true;
}

async function configureDecoder(codecId, width, height, configBytes) {
  if (typeof VideoDecoder === 'undefined') {
    self.postMessage({ type: 'error', message: 'WebCodecs VideoDecoder не підтримується в цьому браузері' });
    return;
  }
  resetDecoder();
  currentCodecId = codecId;
  currentWidth = width || 1280;
  currentHeight = height || 720;
  extraConfig = configBytes && configBytes.byteLength > 0 ? new Uint8Array(configBytes) : null;
  currentCodec = codecId === 2 ? 'hev1.1.6.L93.B0' : parseAvcCodecFromAnnexB(extraConfig);

  let cfg = {
    codec: currentCodec,
    codedWidth: currentWidth,
    codedHeight: currentHeight,
    optimizeForLatency: true,
    hardwareAcceleration: 'prefer-hardware',
  };

  try {
    const sup = await VideoDecoder.isConfigSupported(cfg);
    if (!sup?.supported) {
      cfg = {
        codec: currentCodec,
        codedWidth: currentWidth,
        codedHeight: currentHeight,
        optimizeForLatency: true,
        hardwareAcceleration: 'no-preference',
      };
    }
  } catch {}

  decoder = new VideoDecoder({
    output: drawFrame,
    error: (err) => {
      requestRecover(String(err?.message || err));
    },
  });

  try {
    decoder.configure(cfg);
    configured = true;
    awaitingKeyFrame = true;
  } catch (err) {
    requestRecover(String(err?.message || err));
  }
}

self.onmessage = (event) => {
  const msg = event.data;
  if (msg.type === 'init') {
    canvas = msg.canvas;
    if (!initWebGL(canvas)) {
      ctx2d = canvas.getContext('2d', { alpha: false });
    }
    self.postMessage({ type: 'ready', renderer: gl ? 'webgl2' : '2d' });
    return;
  }

  if (msg.type === 'config') {
    configureDecoder(msg.codec, msg.width, msg.height, msg.data);
    return;
  }

  if (msg.type === 'frame') {
    if (!configured || !decoder || decoder.state !== 'configured') return;
    const isKey = Boolean(msg.isKey);
    if (awaitingKeyFrame && !isKey) return;

    // NEVER drop a single P-frame and keep decoding subsequent P-frames (causes severe H.264 artifacts)!
    // If decoder falls behind, cleanly wait for the next IDR keyframe.
    if (decoder.decodeQueueSize > 6 && !isKey) {
      requestRecover('backlog');
      return;
    }

    let payload = new Uint8Array(msg.data);
    if (isKey && extraConfig && extraConfig.byteLength > 0 && !payloadHasParameterSet(payload, currentCodecId)) {
      const merged = new Uint8Array(extraConfig.byteLength + payload.byteLength);
      merged.set(extraConfig, 0);
      merged.set(payload, extraConfig.byteLength);
      payload = merged;
    }

    try {
      const chunk = new EncodedVideoChunk({
        type: isKey ? 'key' : 'delta',
        timestamp: msg.timestampUs || performance.now() * 1000,
        data: payload,
      });
      decoder.decode(chunk);
      if (isKey) awaitingKeyFrame = false;
    } catch (err) {
      requestRecover(String(err?.message || err));
    }
    return;
  }

  if (msg.type === 'reset') {
    resetDecoder();
  }
};
