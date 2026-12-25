/**
 * MangustPro Video Decoder Worker
 * Runs WebCodecs VideoDecoder + OffscreenCanvas WebGL 2 rendering off the main thread
 * for zero-jank 60fps streaming on Tesla MCU2/MCU3 and Laptop browsers.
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
let currentCodec = 'avc1.42E01F';
let extraConfig = null;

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
  const w = frame.displayWidth || currentWidth;
  const h = frame.displayHeight || currentHeight;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    if (gl) gl.viewport(0, 0, w, h);
  }

  if (gl) {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  } else if (ctx2d) {
    ctx2d.drawImage(frame, 0, 0, w, h);
  }

  frame.close();
  frameCount++;
  const now = performance.now();
  if (now - lastStatsAt >= 1500) {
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

function configureDecoder(codecId, width, height, configBytes) {
  if (typeof VideoDecoder === 'undefined') {
    self.postMessage({ type: 'error', message: 'WebCodecs VideoDecoder не підтримується в цьому браузері' });
    return;
  }
  resetDecoder();
  currentWidth = width || 1280;
  currentHeight = height || 720;
  // Codec strings for Annex-B H.264 (avc1) and H.265 (hev1/hvc1)
  currentCodec = codecId === 2 ? 'hev1.1.6.L93.B0' : 'avc1.42E028';
  extraConfig = configBytes && configBytes.byteLength > 0 ? new Uint8Array(configBytes) : null;

  decoder = new VideoDecoder({
    output: drawFrame,
    error: (err) => {
      self.postMessage({ type: 'recover', reason: String(err?.message || err) });
      awaitingKeyFrame = true;
    },
  });

  decoder.configure({
    codec: currentCodec,
    codedWidth: currentWidth,
    codedHeight: currentHeight,
    optimizeForLatency: true,
    hardwareAcceleration: 'prefer-hardware',
  });
  configured = true;
  awaitingKeyFrame = true;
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

    let payload = new Uint8Array(msg.data);
    if (isKey && extraConfig && extraConfig.byteLength > 0) {
      // Prepend Annex-B SPS/PPS/VPS config to keyframe for maximum decoder resilience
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
      // Drop backlog if decoder queue builds up for lowest automotive latency
      if (decoder.decodeQueueSize > 3 && !isKey) return;
      decoder.decode(chunk);
      if (isKey) awaitingKeyFrame = false;
    } catch (err) {
      awaitingKeyFrame = true;
      self.postMessage({ type: 'recover', reason: String(err?.message || err) });
    }
    return;
  }

  if (msg.type === 'reset') {
    resetDecoder();
  }
};
