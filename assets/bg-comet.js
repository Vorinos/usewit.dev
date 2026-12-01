/* The background of usewit.dev: a comet, after Cristian Gloor's photograph of C/2022 E3 (ZTF).
   A small hard white nucleus in a compact green coma; from it a long tail runs up to the left: a broad cream dust tail,
   bright at the head and fading out, and beside it a thin blue-grey ion tail of fine streamers, kinked and twisted where
   the solar wind has bent it. Nothing here is a picture. The streamers are a field of threads worked out once on the GPU;
   each frame lays them out along the tail, lets them stream outward, sends kinks up the tail, and bends them where the
   pointer passes through. The stars are points, drawn sharp at the screen's own resolution and added as light.
   Clicking "Open in browser" flies down the tail, through the coma, into the dark.
   WebGL (2 or 1); without it, a still sky on a 2D canvas. */
(function () {
  /* Where the comet sits in a window W x H (CSS px): its nucleus, the way the tail points, and L, the length at which
     the tail would leave the photograph's frame. Everything about the comet itself is measured in L. */
  function frame(W, H) {
    var nx, ny, ex, ey, r = W / H;
    if (r >= 1.15) { nx = W * 0.795; ny = H * 0.80; ex = W * 0.20; ey = -H * 0.02; }
    else if (r >= 0.8) { nx = W * 0.80; ny = H * 0.83; ex = W * 0.16; ey = -H * 0.01; }
    else { nx = W * 0.78; ny = H * 0.795; ex = W * 0.12; ey = -H * 0.005; }
    var dx = ex - nx, dy = ey - ny, l = Math.sqrt(dx * dx + dy * dy);
    return { nx: nx, ny: ny, ax: dx / l, ay: dy / l, L: l };
  }

  /* The ion tail's centre and half-width at S (0 at the nucleus, 1 at the frame's edge), across the tail in L: it leaves
     the head on the dust tail's near side and drifts away from it, widening. Shared by the shader and the pointer. */
  var ION = { c0: 0.010, c1: -0.062, w0: 0.005, w1: 0.030 };
  function ionC(S) { return ION.c0 + ION.c1 * Math.max(S, 0); }
  function ionW(S) { return ION.w0 + ION.w1 * Math.max(S, 0); }

  /* The pointer's gusts live on a small grid along the tail (S) and across the ion tail (u, its own half-widths). */
  var G = { ns: 64, nu: 16, s0: -0.05, s1: 1.35, u0: -2.6, u1: 2.6, max: 0.03 };

  /* Stars: one tile of sky, repeated if the window is wider. */
  var TILE = 2048, MARGIN = 48;

  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hash1(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function sstep(a, b, x) { var t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

  /* The sky's stars, by flux (linear light, a fully lit CSS pixel = 1) and colour: most white, some warm, a few blue.
     How bright they run is the photograph's own spread: the share of its stars that peak above each level (of 255). */
  var PEAKS = [[6, 1], [12, 0.78], [20, 0.68], [30, 0.59], [50, 0.43], [80, 0.26], [120, 0.13], [180, 0.05], [260, 0.012], [420, 0.0015]];
  function makeStars() {
    var R = rng(20221), n = 5400, pos = new Float32Array(n * 4), col = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      var pr = Math.max(R(), 0.0015), j = 1;
      while (j < PEAKS.length - 1 && PEAKS[j][1] > pr) j++;
      var a = PEAKS[j - 1], b = PEAKS[j], t = Math.log(pr / a[1]) / Math.log(b[1] / a[1]);
      var peak = Math.exp(Math.log(a[0]) + (Math.log(b[0]) - Math.log(a[0])) * Math.min(1, Math.max(0, t)));
      var f = 1.9 * Math.pow(peak / 255, 2.2) / 0.6;
      var k = R(), c;
      if (k < 0.13) { var w = R(); c = [1, 0.80 - 0.14 * w, 0.56 - 0.20 * w]; }            // warm: yellow to orange
      else if (k < 0.21) { c = [0.70, 0.83, 1]; }                                       // faintly blue
      else { var v = R() * 0.08; c = [1, 0.985 - v * 0.3, 0.95 - v * 0.2 + (R() - 0.5) * 0.06]; }
      pos[i * 4] = R() * TILE; pos[i * 4 + 1] = R() * TILE; pos[i * 4 + 2] = f; pos[i * 4 + 3] = R();
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
    }
    return { n: n, pos: pos, col: col };
  }

  var start = function (cv) {
    var reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    var gl = null, attrs = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'low-power' };
    try { gl = cv.getContext('webgl2', attrs) || cv.getContext('webgl', attrs); } catch (e) { gl = null; }
    if (!gl) { still(cv); return function () {}; }
    try { return run(cv, gl, reduce); }
    catch (err) {
      if (window.console) console.warn('bg-comet:', err);
      var lc = gl.getExtension('WEBGL_lose_context'); if (lc) lc.loseContext();
      var c2 = cv.cloneNode(false); cv.parentNode.replaceChild(c2, cv); still(c2);
      return function () {};
    }
  };

  function run(cv, gl, reduce) {
    var dead = false, visible = true, raf = 0, ro = null, io = null, offs = [];
    function on(t, e, f, o) { t.addEventListener(e, f, o); offs.push(function () { t.removeEventListener(e, f, o); }); }
    function stop() {
      dead = true; if (raf) cancelAnimationFrame(raf); raf = 0;
      if (ro) ro.disconnect(); if (io) io.disconnect();
      offs.forEach(function (f) { f(); });
      var lc = gl.getExtension('WEBGL_lose_context'); if (lc) lc.loseContext();
    }

    /* ---------- shaders ---------- */
    var FHEAD = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n' +
      'float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\n' +
      'const vec3 SKY = vec3(0.0165, 0.0165, 0.0215);\n' +
      'vec3 tone(vec3 x){ return SKY + pow(max(1.0 - exp(-x), vec3(0.0)), vec3(1.0 / 2.2)) * (1.0 - SKY); }\n' +
      'vec3 untone(vec3 d){ vec3 c = clamp((d - SKY) / (1.0 - SKY), 0.0, 0.995); return -log(1.0 - pow(c, vec3(2.2))); }\n';
    var DEFS = '#define P_PERIOD 2.0\n' +
      '#define ION_C0 ' + ION.c0.toFixed(4) + '\n#define ION_C1 ' + ION.c1.toFixed(4) + '\n#define ION_W0 ' + ION.w0.toFixed(4) + '\n#define ION_W1 ' + ION.w1.toFixed(4) + '\n' +
      '#define G_S0 ' + G.s0.toFixed(3) + '\n#define G_S1 ' + G.s1.toFixed(3) + '\n#define G_U0 ' + G.u0.toFixed(3) + '\n#define G_U1 ' + G.u1.toFixed(3) + '\n' +
      '#define G_NS ' + G.ns.toFixed(1) + '\n#define G_NU ' + G.nu.toFixed(1) + '\n#define G_MAX ' + G.max.toFixed(4) + '\n';
    var FULL_VS = 'attribute vec2 aP; void main(){ gl_Position = vec4(aP, 0.0, 1.0); }';

    function shader(type, src) {
      var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    function program(vs, fs, attribs) {
      var p = gl.createProgram();
      gl.attachShader(p, shader(gl.VERTEX_SHADER, vs)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, FHEAD + DEFS + fs));
      (attribs || ['aP']).forEach(function (a, i) { gl.bindAttribLocation(p, i, a); });
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
      var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (var i = 0; i < n; i++) { var name = gl.getActiveUniform(p, i).name; u[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, name); }
      return { p: p, u: u };
    }

    /* The threads, worked out once: one period of the ion tail's streamers along its length (v), across it (u, -2..2 of
       its half-widths). r: fine threads, the zero lines of stretched gradient noise; g: broad bundles of them;
       b: the dust tail's faint striations; a: knots and thinning along the length. */
    var PATTERN = program(FULL_VS, `
uniform vec2 uSize;
vec2 gr(vec2 i, float py){ i.y = mod(i.y, py); float a = 6.2831853 * h12(i + 0.5); return vec2(cos(a), sin(a)); }
float gn(vec2 p, float py){
  vec2 i = floor(p), f = fract(p);
  vec2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(gr(i, py), f), b = dot(gr(i + vec2(1.0, 0.0), py), f - vec2(1.0, 0.0));
  float c = dot(gr(i + vec2(0.0, 1.0), py), f - vec2(0.0, 1.0)), d = dot(gr(i + vec2(1.0, 1.0), py), f - vec2(1.0, 1.0));
  return 1.414 * mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}
float ridge(float n, float k){ return pow(clamp(1.0 - abs(n), 0.0, 1.0), k); }
void main(){
  vec2 q = gl_FragCoord.xy / uSize;
  float u = q.x * 4.0 - 2.0, v = q.y;
  // the threads lean, bunch and spread like smoke: the field is folded at three scales before they are drawn
  float uw = u + 0.18 * gn(vec2(u * 0.9 + 3.1, v * 7.0), 7.0) + 0.09 * gn(vec2(u * 2.0 - 1.3, v * 16.0), 16.0) + 0.035 * gn(vec2(u * 4.5 + 8.0, v * 34.0), 34.0);
  // threads: soft ridges that come and go along their length
  float th = 1.00 * ridge(gn(vec2(uw * 2.3, v * 8.0), 8.0), 2.5) * smoothstep(-0.55, 0.6, gn(vec2(uw * 1.3 + 4.0, v * 13.0), 13.0))
           + 0.70 * ridge(gn(vec2(uw * 4.6 + 11.0, v * 14.0), 14.0), 3.0) * smoothstep(-0.55, 0.6, gn(vec2(uw * 2.2 + 9.0, v * 19.0), 19.0))
           + 0.45 * ridge(gn(vec2(uw * 8.5 + 37.0, v * 24.0), 24.0), 4.0)
           + 0.25 * ridge(gn(vec2(uw * 15.0 + 71.0, v * 36.0), 36.0), 5.0);
  // strands: a few broad bundles of them, with gaps between
  float bu = 0.6 * ridge(gn(vec2(uw * 1.4 + 5.0, v * 6.0), 6.0), 1.8) + 0.5 * ridge(gn(vec2(uw * 2.5 + 1.0, v * 10.0), 10.0), 2.2);
  bu *= 0.5 + 0.5 * smoothstep(-0.5, 0.5, gn(vec2(uw * 1.1 + 2.0, v * 9.0), 9.0));
  // the dust's striations: short, wavering, broken fibres
  float us = u + 0.12 * gn(vec2(u * 1.3 + 7.0, v * 9.0), 9.0) + 0.04 * gn(vec2(u * 3.7, v * 23.0), 23.0);
  float st = 0.45 * ridge(gn(vec2(us * 8.0 + 3.0, v * 9.0), 9.0), 2.5) * smoothstep(-0.5, 0.5, gn(vec2(u * 3.0 + 1.0, v * 14.0), 14.0))
           + 0.35 * ridge(gn(vec2(us * 17.0 + 17.0, v * 14.0), 14.0), 3.0) * smoothstep(-0.5, 0.5, gn(vec2(u * 5.0 + 6.0, v * 21.0), 21.0))
           + 0.30 * (0.5 + 0.5 * gn(vec2(u * 9.0 + 2.0, v * 40.0), 40.0));
  // knots and thinning along the length
  float kn = 0.5 + 0.45 * gn(vec2(uw * 1.4 + 2.0, v * 14.0), 14.0) + 0.25 * gn(vec2(uw * 3.1, v * 29.0), 29.0);
  gl_FragColor = vec4(clamp(th * 0.5, 0.0, 1.0), clamp(bu, 0.0, 1.0), clamp(st, 0.0, 1.0), clamp(kn, 0.0, 1.0));
}`);

    /* The comet itself, soft parts only, at a reduced resolution: dust, ion tail and coma, in linear light, then
       toned like a long exposure. */
    var TAIL = program(FULL_VS, `
uniform sampler2D uPat, uGust;
uniform vec2 uRes, uVC, uN, uA, uOH, uOT;
uniform float uQ, uL, uT, uFlow, uHead, uExpo, uFade;
uniform vec3 uCam;
uniform vec4 uK1, uK2;
uniform vec2 uSw, uLean;
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h12(i), h12(i + vec2(1.0, 0.0)), f.x), mix(h12(i + vec2(0.0, 1.0)), h12(i + vec2(1.0, 1.0)), f.x), f.y); }
float gs(float x, float w){ return exp(-x * x / (w * w)); }
// a kink travelling up the tail: beyond it the ion tail is set aside (k.y), braided for a short stretch (k.z), and
// thinned just past it, as if the tail had been cut (k.w)
void kink(vec4 k, float S, float u0, inout float off, inout float tw, inout float wid, inout float dim){
  float x = S - k.x;
  off += k.y * smoothstep(-0.022, 0.03, x) * (1.0 - 0.55 * smoothstep(0.02, 0.45, x));
  float win = smoothstep(-0.01, 0.025, x) * (1.0 - smoothstep(0.06, 0.15, x));
  tw += k.z * win * (1.7 * (vn(vec2(x * 70.0 - uT * 0.05, u0 * 1.2 + k.x * 31.0)) - 0.5) + 0.5 * sin(x * 90.0 + u0 * 1.4));
  wid += 16.0 * abs(k.y) * smoothstep(0.0, 0.16, x);
  dim *= (1.0 + 2.2 * abs(k.y) / 0.016 * 0.35 * gs(x + 0.012, 0.012)) * (1.0 - k.w * gs(x - 0.02, 0.018));
}
void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uQ;
  p = uCam.xy + (p - uVC) / uCam.z;
  vec2 nr = vec2(-uA.y, uA.x);
  float s0 = dot(p - uN - uOH, uA) / uL;
  vec2 d = p - uN - mix(uOH, uOT, smoothstep(0.0, 1.0, s0));
  float S = dot(d, uA) / uL, T = dot(d, nr) / uL, r = length(d) / uL;
  float Sp = max(S, 0.0);
  // most of the window is empty sky: where neither tail nor coma can put light (allowing for the farthest any kink,
  // gust, lean or sway can carry the ion tail), skip the work
  float sqe = pow(Sp + 0.004, 0.6), w2e = 0.02 + 0.078 * sqe, tde = T - (0.003 + 0.032 * Sp);
  bool dustOff = S < -0.03 || tde > 3.0 * w2e || tde < -2.6 * w2e;
  bool ionOff = S < 0.0 || Sp > 1.55 || abs(T - (ION_C0 + ION_C1 * Sp)) > 2.9 * (ION_W0 + ION_W1 * Sp) + 0.075;
  if (dustOff && ionOff && r > 0.13) {
    gl_FragColor = vec4(SKY * uFade + (h12(gl_FragCoord.xy + 17.0) - 0.5) / 255.0, 1.0);
    return;
  }

  // dust: a smooth fan, sharper on the ion side, faint striations converging on the head
  float Td = T - (0.003 + 0.032 * Sp);
  float sq = pow(Sp + 0.004, 0.6);
  float w1 = 0.016 + 0.06 * sq, w2 = 0.02 + 0.078 * sq;
  float x1 = abs(Td / w1 * (Td < 0.0 ? 1.12 : 1.0)), x2 = Td / w2 * (Td < 0.0 ? 1.25 : 1.08);
  float ud = Td / (0.026 + 0.085 * sq);
  float st = texture2D(uPat, vec2(clamp(ud * 0.2 + 0.5, 0.0, 1.0), (pow(Sp + 0.01, 0.8) - uFlow * 0.22) / P_PERIOD + 0.5)).b;
  float dl = 1.74 * exp(-Sp / 0.080) * exp(-x1 * x1 * x1) + 0.032 * exp(-Sp / 0.29) * exp(-x2 * x2);
  float sb = min(S, 0.0) / 0.008;
  dl *= exp(-sb * sb) * mix(0.62 + 0.75 * st, 1.0, max(0.5 * exp(-Sp / 0.05), 1.0 - 1.0 / (uCam.z * uCam.z)));
  vec3 dust = dl * mix(vec3(0.90, 1.0, 0.78), vec3(1.0, 0.96, 0.66), smoothstep(0.05, 0.6, Sp));

  // ion tail: streamers laid along the tail, flowing out, kinked, braided, bent by gusts
  float ic = ION_C0 + ION_C1 * Sp, iw = ION_W0 + ION_W1 * Sp;
  float u0 = (T - ic) / iw;
  float off = 0.0, tw = 0.0, wid = 1.0, dim = 1.0;
  kink(uK1, S, u0, off, tw, wid, dim);
  kink(uK2, S, u0, off, tw, wid, dim);
  off += uSw.x * Sp * Sp * sin(uT * 0.11 + 0.5) + uSw.y * Sp * sin(uT * 0.07 - Sp * 4.0);
  off += uLean.y * gs(Sp - uLean.x, 0.35) * smoothstep(0.0, 0.15, Sp);
  vec2 gc = vec2((S - G_S0) / (G_S1 - G_S0) * (G_NS - 1.0) + 0.5, (u0 - G_U0) / (G_U1 - G_U0) * (G_NU - 1.0) + 0.5) / vec2(G_NS, G_NU);
  vec4 gq = texture2D(uGust, gc);
  off += ((gq.r * 65280.0 + gq.g * 255.0) / 65535.0 * 2.0 - 1.0) * G_MAX;
  float iwk = iw * wid;
  float ui = (T - ic - off - tw) / iwk;
  float vF = pow(Sp + 0.015, 0.8);
  vec4 A = texture2D(uPat, vec2(ui * 0.25 + 0.5, (vF - uFlow) / P_PERIOD));
  vec4 B = texture2D(uPat, vec2(0.55 - ui * 0.2, (vF * 1.27 - uFlow * 0.78 + 0.41) / P_PERIOD));
  float th = 0.62 * A.r + 0.38 * B.r, bun = 0.6 * A.g + 0.4 * B.g, kn = 0.6 * A.a + 0.4 * B.a;
  float fz = (A.g - 0.45) * 0.6;
  float env = smoothstep(-1.5, -0.65, ui + fz) * smoothstep(1.6, 0.35, ui - fz);
  float body = 0.015 * pow(Sp + 0.1, -0.75) * smoothstep(0.0, 0.07, S) * (1.0 - smoothstep(1.2, 1.5, Sp));
  float ionL = body * env * (0.3 + 1.3 * bun * bun) * (0.45 + 1.1 * th) * (0.35 + 1.3 * kn * kn);
  // the brightest filament, along the ion tail's outer edge, from the head to past the middle
  float de = (ui + 0.9) * iwk, se = 0.0024 + 0.003 * Sp;
  float edge = 0.22 * exp(-Sp / 0.38) * smoothstep(0.012, 0.06, S) * (1.0 - 0.8 * smoothstep(0.46, 0.66, Sp)) * (1.0 - smoothstep(0.7, 1.1, Sp));
  edge *= (0.8 * gs(de, se) + 0.35 * gs(de - 2.2 * se, se * 0.8)) * (0.65 + 0.5 * th) * (0.75 + 0.5 * kn);
  vec3 ion = (ionL + edge) * dim * mix(vec3(0.72, 0.93, 1.0), vec3(0.52, 0.76, 1.0), smoothstep(0.1, 0.8, Sp));

  // coma: green C2 glow, compact, round a small hard white core; its fine structure turns very slowly
  vec2 dr = d / max(length(d), 1e-4);
  float ca = cos(uT * 0.006), sa = sin(uT * 0.006);
  vec2 rd = vec2(ca * dr.x - sa * dr.y, sa * dr.x + ca * dr.y);
  float jet = 0.9 + 0.2 * vn(rd * 2.2 + vec2(r * 55.0 - uT * 0.01, 3.0));
  float teal = (2.9 * gs(r, 0.0132) + 0.27 * exp(-r / 0.010)) * jet * (1.0 - 0.3 * smoothstep(0.0, 0.03, S));
  float core = 7.3 * gs(r, 0.0059);
  vec3 head = (teal * vec3(0.11, 1.0, 0.80) + core * vec3(1.0, 1.0, 0.97)) * uHead;

  vec3 c = tone((dust + ion + head) * uExpo) * uFade;
  c += (h12(gl_FragCoord.xy + 17.0) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`);

    var FINAL = program(FULL_VS, `
uniform sampler2D uTail;
uniform vec2 uRes;
void main(){
  vec3 c = texture2D(uTail, gl_FragCoord.xy / uRes).rgb;
  c += (h12(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`);

    /* The stars: each a point of light with the shape a lens gives it (a tight core, a faint halo, and on the bright ones
       four short spikes), stretched into a short streak while the view rushes forward. Added to what is behind it as light. */
    var STAR_VS = `
attribute vec4 aS;
attribute vec3 aC;
uniform vec2 uTile, uRep, uOff, uView, uF;
uniform float uDpr, uZ, uZ0, uMaxPt, uB;
varying vec3 vC;
varying vec4 vP;
varying vec2 vSeg;
void main(){
  vec2 p = mod(aS.xy + uOff, uTile) + uRep - ${MARGIN.toFixed(1)};
  vec2 q = uF + (p - uF) * uZ, q0 = uF + (p - uF) * uZ0;
  vec2 seg = (q - q0) * uDpr;
  float f = aS.z * uB;
  float sig = 0.45 * uDpr;
  float spk = f > 0.45 ? (1.0 + 2.4 * sqrt(f)) * uDpr * (0.8 + 0.4 * aS.w) : 0.0;
  float halo = f > 0.3 ? 3.2 * sig * (1.0 + sqrt(f)) : 0.0;
  float R = max(max(3.3 * sig, spk * 1.4), halo * 2.5) + length(seg) * 0.5 + 0.75;
  float size = min(2.0 * ceil(R), uMaxPt);
  vec2 c = (q - seg * 0.5 / uDpr);
  gl_Position = vec4(c / uView * 2.0 - 1.0, 0.0, 1.0);
  gl_Position.y = -gl_Position.y;
  gl_PointSize = size;
  vC = aC * f * uDpr * uDpr;
  vP = vec4(sig, spk, halo, size);
  vSeg = seg;
}`;
    var STARS = program(STAR_VS, `
uniform sampler2D uBg;
uniform vec2 uRes;
uniform float uFade;
varying vec3 vC;
varying vec4 vP;
varying vec2 vSeg;
void main(){
  vec2 x = (gl_PointCoord - 0.5) * vP.w;
  float l2 = dot(vSeg, vSeg), len = sqrt(l2);
  float h = l2 > 0.01 ? clamp(dot(x + vSeg * 0.5, vSeg) / l2, 0.0, 1.0) : 0.5;
  vec2 dd = x + vSeg * 0.5 - vSeg * h;
  float r2 = dot(dd, dd), s = vP.x;
  float spread = 1.0 / (1.0 + len / (2.5066 * s));
  float psf = exp(-0.5 * r2 / (s * s)) / (6.2832 * s * s) * spread;
  float hs = max(vP.z, 1e-3);
  float halo = vP.z > 0.0 ? 0.03 * exp(-0.5 * r2 / (hs * hs)) / (6.2832 * hs * hs) : 0.0;
  float spikes = 0.0;
  if (vP.y > 0.0) {
    float k = 0.006 / s;
    spikes = k * (exp(-0.5 * dd.y * dd.y / (0.45 * 0.45)) * exp(-abs(dd.x) / (0.32 * vP.y)) + exp(-0.5 * dd.x * dd.x / (0.45 * 0.45)) * exp(-abs(dd.y) / (0.32 * vP.y)));
    spikes *= spread;
  }
  vec3 L = vC * (psf + halo + spikes);
  vec3 bd = texture2D(uBg, gl_FragCoord.xy / uRes).rgb;
  vec3 o = tone(untone(bd / max(uFade, 1e-3)) + L) * uFade;
  gl_FragColor = vec4(max(o - bd, 0.0), 1.0);
}`, ['aS', 'aC']);

    /* ---------- resources ---------- */
    var quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    function texture(w, h, minF, magF, wrapS, wrapT, data) {
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data || null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minF); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magF);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT);
      return t;
    }
    function target(w, h) {
      var t = texture(w, h, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE);
      var f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { tex: t, fb: f, w: w, h: h };
    }
    function draw(P, T, set) {
      gl.useProgram(P.p);
      if (T) { gl.bindFramebuffer(gl.FRAMEBUFFER, T.fb); gl.viewport(0, 0, T.w, T.h); }
      else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height); }
      var unit = 0;
      set(P.u, function (name, tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(P.u[name], unit); unit++; });
      gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // the threads: worked out once, then mipmapped (they are seen squeezed near the head and spread out far from it)
    var PS = 1024, pat = texture(PS, PS, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE, gl.REPEAT);
    var patFb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, patFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pat, 0);
    draw(PATTERN, { fb: patFb, w: PS, h: PS }, function (u) { gl.uniform2f(u.uSize, PS, PS); });
    gl.bindTexture(gl.TEXTURE_2D, pat); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    var aniso = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    gl.deleteFramebuffer(patFb);

    // the gust grid, kept on the CPU and sent up as 16-bit values split over two bytes (they filter linearly all the same)
    var gD = new Float32Array(G.ns * G.nu), gV = new Float32Array(G.ns * G.nu), gT = new Float32Array(G.ns * G.nu), gBytes = new Uint8Array(G.ns * G.nu * 4), gLive = false;
    var gust = texture(G.ns, G.nu, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE);
    function uploadGust() {
      for (var i = 0; i < gD.length; i++) {
        var v = Math.round((Math.max(-1, Math.min(1, gD[i] / G.max)) * 0.5 + 0.5) * 65535);
        gBytes[i * 4] = v >> 8; gBytes[i * 4 + 1] = v & 255; gBytes[i * 4 + 2] = 0; gBytes[i * 4 + 3] = 255;
      }
      gl.bindTexture(gl.TEXTURE_2D, gust);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, G.ns, G.nu, gl.RGBA, gl.UNSIGNED_BYTE, gBytes);
    }
    uploadGust();

    var stars = makeStars();
    var starBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, starBuf); gl.bufferData(gl.ARRAY_BUFFER, stars.pos, gl.STATIC_DRAW);
    var colBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, colBuf); gl.bufferData(gl.ARRAY_BUFFER, stars.col, gl.STATIC_DRAW);
    var maxPt = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1] || 64;

    /* ---------- sizes ---------- */
    // sharpness: the screen's own pixels up to 2 for the stars, and the soft comet at a fraction of a CSS pixel;
    // both step down by themselves if frames run slow
    var LEVELS = [{ d: 2, q: 1 }, { d: 1.5, q: 0.75 }, { d: 1, q: 0.62 }, { d: 1, q: 0.5 }], level = 0;
    var W = 1, H = 1, dpr = 1, q = 1, tail = null, F = frame(1, 1), fresh = true;
    function layout() {
      fresh = true;                                     // the soft comet must be drawn anew before it is next shown
      var lv = LEVELS[level];
      dpr = Math.min(window.devicePixelRatio || 1, lv.d);
      W = Math.max(1, cv.clientWidth); H = Math.max(1, cv.clientHeight);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      q = Math.min(lv.q, dpr);
      var tw = Math.max(1, Math.round(W * q)), th = Math.max(1, Math.round(H * q));
      if (!tail || tail.w !== tw || tail.h !== th) {
        if (tail) { gl.deleteTexture(tail.tex); gl.deleteFramebuffer(tail.fb); }
        tail = target(tw, th);
      }
      F = frame(W, H);
    }

    /* ---------- motion ---------- */
    var clock = 0, flow = 0;
    var KP = 120, KS0 = 0.18, KS1 = 1.35, K0 = (0.6 - KS0) / (KS1 - KS0);     // kinks: one leaves the head every 60 s
    function kink(ph, seed) {
      var m = Math.floor(ph), a = ph - m, live = sstep(0, 0.3, a) * (1 - sstep(0.86, 1, a));
      return [KS0 + (KS1 - KS0) * a, -(0.009 + 0.007 * hash1(m * 1.37 + seed)) * live,
              (0.0024 + 0.0018 * hash1(m * 2.71 + seed + 5)) * sstep(0.04, 0.32, a) * (1 - sstep(0.84, 1, a)),
              (0.22 + 0.36 * hash1(m * 3.33 + seed + 9)) * live];
    }

    // where a point on the screen sits on the comet (the shader's own mapping, at rest)
    function onComet(x, y) {
      var a = [F.ax, F.ay], n = [-F.ay, F.ax];
      var hx = x - F.nx - par.hx, hy = y - F.ny - par.hy;
      var s0 = (hx * a[0] + hy * a[1]) / F.L, k = sstep(0, 1, s0);
      var dx = x - F.nx - (par.hx + (par.tx_ - par.hx) * k), dy = y - F.ny - (par.hy + (par.ty_ - par.hy) * k);
      var S = (dx * a[0] + dy * a[1]) / F.L, T = (dx * n[0] + dy * n[1]) / F.L;
      return { S: S, T: T, u: (T - ionC(S)) / ionW(S) };
    }

    /* ---------- pointer: parallax and gusts ---------- */
    var par = { tx: 0, ty: 0, x: 0, y: 0, hx: 0, hy: 0, tx_: 0, ty_: 0, sx: 0, sy: 0 };
    var ptr = { x: 0, y: 0, px: null, py: null, t: -1e9, on: false };
    function moveTo(cx, cy) {
      var r = cv.getBoundingClientRect();
      ptr.x = cx - r.left; ptr.y = cy - r.top; ptr.t = performance.now(); ptr.on = true;
      par.tx = Math.max(-1, Math.min(1, ptr.x / r.width * 2 - 1)); par.ty = Math.max(-1, Math.min(1, ptr.y / r.height * 2 - 1));
    }
    function away() { par.tx = 0; par.ty = 0; ptr.on = false; ptr.px = null; }
    if (!reduce) {
      on(window, 'pointermove', function (e) { moveTo(e.clientX, e.clientY); }, { passive: true });
      on(window, 'pointerdown', function (e) { moveTo(e.clientX, e.clientY); ptr.px = null; }, { passive: true });
      on(window, 'pointerup', function (e) { if (e.pointerType === 'touch') away(); }, { passive: true });
      on(window, 'touchmove', function (e) { var t = e.touches && e.touches[0]; if (t && performance.now() - ptr.t > 60) moveTo(t.clientX, t.clientY); }, { passive: true });
      on(window, 'touchend', function () { away(); }, { passive: true });
      on(document, 'mouseout', function (e) { if (!e.relatedTarget) away(); });
      on(window, 'blur', away);
    }

    // a push of the pointer across the tail: the streamers under it are given a sideways speed
    function push(x0, y0, x1, y1, dt) {
      var n = [-F.ay, F.ax], vx = (x1 - x0) / dt, vy = (y1 - y0) / dt;
      var vn = (vx * n[0] + vy * n[1]) / F.L, cap = 1.2;
      if (vn > cap) vn = cap; else if (vn < -cap) vn = -cap;
      var steps = Math.max(1, Math.min(6, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 24)));
      for (var k = 0; k < steps; k++) {
        var f = (k + 0.5) / steps, c = onComet(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f);
        if (c.S < -0.03 || c.S > 1.3 || Math.abs(c.u) > 3) continue;
        for (var i = 0; i < G.ns; i++) {
          var S = G.s0 + (G.s1 - G.s0) * i / (G.ns - 1), ws = Math.exp(-Math.pow((S - c.S) / 0.04, 2));
          if (ws < 0.01) continue;
          for (var j = 0; j < G.nu; j++) {
            var u = G.u0 + (G.u1 - G.u0) * j / (G.nu - 1), w = ws * Math.exp(-Math.pow((u - c.u) / 0.85, 2));
            gV[j * G.ns + i] += 1.3 * vn * w * dt / steps;
          }
        }
      }
      gLive = true;
    }
    // the streamers spring back, ripple, and are carried away from the head as they do
    function gustStep(dt) {
      var ns = G.ns, ds = (G.s1 - G.s0) / (ns - 1), c2 = 0.05 * 0.05, k = 6, damp = 1.1, adv = 0.075 * dt / ds, big = 0;
      for (var j = 0; j < G.nu; j++) {
        var o = j * ns;
        for (var i = 0; i < ns; i++) {
          var a = gD[o + Math.max(0, i - 1)], b = gD[o + i], c = gD[o + Math.min(ns - 1, i + 1)];
          var v = gV[o + i] + dt * (c2 * (a - 2 * b + c) / (ds * ds) - k * b - damp * gV[o + i]);
          gV[o + i] = 0.045 * Math.tanh(v / 0.045);
        }
        for (i = 0; i < ns; i++) gD[o + i] += dt * gV[o + i];
        for (i = ns - 1; i >= 0; i--) {                       // carried outward
          var x = i - adv, i0 = Math.floor(x), fr = x - i0;
          var d0 = i0 < 0 ? 0 : gD[o + i0], d1 = i0 + 1 < 0 ? 0 : gD[o + Math.min(ns - 1, i0 + 1)];
          var v0 = i0 < 0 ? 0 : gV[o + i0], v1 = i0 + 1 < 0 ? 0 : gV[o + Math.min(ns - 1, i0 + 1)];
          gT[o + i] = d0 + (d1 - d0) * fr; gV[o + i] = v0 + (v1 - v0) * fr;
        }
        for (i = 0; i < ns; i++) { gD[o + i] = gT[o + i]; big = Math.max(big, Math.abs(gD[o + i]), Math.abs(gV[o + i])); }
      }
      if (big < 1e-6) { gD.fill(0); gV.fill(0); gLive = false; }
    }

    /* ---------- the button that opens the app ---------- */
    var hover = 0, hoverT = 0, btn = document.querySelector('a[data-warp]'), lean = [0.4, 0];
    function leanFor() {                                    // which way the streamers lean to point at the button
      if (!btn) return;
      var r = btn.getBoundingClientRect(), c = cv.getBoundingClientRect(), x = r.left + r.width / 2 - c.left, y = r.top + r.height / 2 - c.top;
      var dx = x - F.nx, dy = y - F.ny, S = (dx * F.ax + dy * F.ay) / F.L, T = (-dx * F.ay + dy * F.ax) / F.L;
      S = Math.max(0.1, Math.min(0.9, S));
      lean = [S, (T > ionC(S) ? 1 : -1) * 0.008];
    }
    var warp = null, WARP = 1.2;
    function go(href) { try { window.location.href = href; } catch (e) {} }

    /* ---------- one frame ---------- */
    var odd = false;
    function render(cam, soft) {
      var k1 = kink(clock / KP + K0, 1), k2 = kink(clock / KP + K0 + 0.5, 2);
      if (soft !== false || fresh) draw(TAIL, tail, function (u, tex) {
        tex('uPat', pat); tex('uGust', gust);
        gl.uniform2f(u.uRes, tail.w, tail.h); gl.uniform1f(u.uQ, tail.w / W);
        gl.uniform2f(u.uVC, W / 2, H / 2); gl.uniform3f(u.uCam, cam.x, cam.y, cam.z);
        gl.uniform2f(u.uN, F.nx, F.ny); gl.uniform2f(u.uA, F.ax, F.ay); gl.uniform1f(u.uL, F.L);
        gl.uniform2f(u.uOH, par.hx, par.hy); gl.uniform2f(u.uOT, par.tx_, par.ty_);
        gl.uniform1f(u.uT, clock); gl.uniform1f(u.uFlow, flow);
        gl.uniform4f(u.uK1, k1[0], k1[1], k1[2], k1[3]); gl.uniform4f(u.uK2, k2[0], k2[1], k2[2], k2[3]);
        gl.uniform2f(u.uSw, 0.0028, 0.0016); gl.uniform2f(u.uLean, lean[0], lean[1] * hover);
        gl.uniform1f(u.uHead, 1 + 0.22 * hover); gl.uniform1f(u.uExpo, cam.e); gl.uniform1f(u.uFade, cam.f);
      });
      fresh = false;
      draw(FINAL, null, function (u, tex) { tex('uTail', tail.tex); gl.uniform2f(u.uRes, cv.width, cv.height); });
      // stars, as light added to what is already there
      gl.useProgram(STARS.p);
      var su = STARS.u;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tail.tex); gl.uniform1i(su.uBg, 0);
      gl.uniform2f(su.uRes, cv.width, cv.height); gl.uniform1f(su.uFade, cam.f);
      gl.uniform2f(su.uTile, TILE, TILE); gl.uniform2f(su.uView, W, H); gl.uniform1f(su.uDpr, dpr); gl.uniform1f(su.uMaxPt, maxPt);
      gl.uniform2f(su.uOff, par.sx, par.sy); gl.uniform2f(su.uF, cam.fx, cam.fy); gl.uniform1f(su.uZ, cam.sz); gl.uniform1f(su.uZ0, cam.sz0); gl.uniform1f(su.uB, cam.sb);
      gl.bindBuffer(gl.ARRAY_BUFFER, starBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, colBuf); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      var nx = Math.ceil((W + 2 * MARGIN) / TILE), ny = Math.ceil((H + 2 * MARGIN) / TILE);
      for (var ix = 0; ix < nx; ix++) for (var iy = 0; iy < ny; iy++) { gl.uniform2f(su.uRep, ix * TILE, iy * TILE); gl.drawArrays(gl.POINTS, 0, stars.n); }
      gl.disable(gl.BLEND); gl.disableVertexAttribArray(1);
    }
    var REST = { x: 0, y: 0, z: 1, e: 1, f: 1, fx: 0, fy: 0, sz: 1, sz0: 1, sb: 1 };
    function rest() { REST.x = W / 2; REST.y = H / 2; REST.fx = W / 2; REST.fy = H / 2; return REST; }

    /* The flight into the app: the view slides down the tail toward the head and rushes in, faster and faster; the
       stars stretch a little; the coma swells past and everything goes to black. */
    function warpCam(k) {
      var e = Math.pow(k, 2.3), z = Math.exp(Math.log(26) * e);
      var m = sstep(0, 0.82, k);
      var vx = W / 2 - F.nx - par.hx, vy = H / 2 - F.ny - par.hy, s = vx * F.ax + vy * F.ay, t = -vx * F.ay + vy * F.ax;
      var cs = s * (1 - m), ct = t * (1 - m * m);
      var cx = F.nx + par.hx + F.ax * cs - F.ay * ct, cy = F.ny + par.hy + F.ay * cs + F.ax * ct;
      var nxs = W / 2 + (F.nx + par.hx - cx) * z, nys = H / 2 + (F.ny + par.hy - cy) * z;
      var zs = 1 + 0.22 * (z - 1) / 25, zs0 = 1 + 0.22 * (Math.exp(Math.log(26) * Math.pow(Math.max(0, k - 0.07), 2.3)) - 1) / 25;
      return { x: cx, y: cy, z: z, e: 1 + 0.25 * sstep(0.2, 0.6, k) - 1.2 * sstep(0.6, 0.95, k), f: 1 - sstep(0.64, 0.97, k),
               fx: nxs, fy: nys, sz: zs, sz0: zs0, sb: 1 - sstep(0.55, 0.92, k) };
    }

    var last = 0, slow = 0, seen = 0;
    function tick(now) {
      raf = 0;
      if (dead) return;
      var rawDt = last ? (now - last) : 16.7; last = now;
      var dt = Math.min(0.05, rawDt / 1000);
      if (warp) {
        var k = Math.min(1, (now - warp.t0) / (WARP * 1000));
        var cam = warpCam(k);
        flow += dt * 0.0085 * (1 + 40 * k * k);
        if (cam.e < 0) cam.e = 0;
        render(cam);
        if (k >= 1) { if (!warp.gone) { warp.gone = true; go(warp.href); } return; }
        schedule(); return;
      }
      if (document.hidden || !visible) { last = 0; return; }
      if (++seen > 30 && level < LEVELS.length - 1) { slow = slow * 0.95 + (rawDt > 24 ? 1 : 0) * 0.05; if (slow > 0.5) { level++; slow = 0; seen = 0; layout(); leanFor(); } }
      clock += dt;
      hover += (hoverT - hover) * (1 - Math.exp(-dt / 0.35));
      flow += dt * 0.0085 * (1 + 0.7 * hover);
      // parallax: the stars far, the tail nearer, the head nearest
      var e = 1 - Math.exp(-dt / 0.9);
      par.x += (par.tx - par.x) * e; par.y += (par.ty - par.y) * e;
      par.hx = -14 * par.x; par.hy = -9 * par.y; par.tx_ = -7 * par.x; par.ty_ = -4.5 * par.y;
      par.sx = -3.5 * par.x + clock * 0.55 * F.ax; par.sy = -2.2 * par.y + clock * 0.55 * F.ay;
      // the pointer's gust
      if (ptr.on) {
        if (ptr.px !== null && (ptr.px !== ptr.x || ptr.py !== ptr.y)) push(ptr.px, ptr.py, ptr.x, ptr.y, Math.max(dt, 1 / 120));
        ptr.px = ptr.x; ptr.py = ptr.y;
      }
      if (gLive) { gustStep(dt); uploadGust(); }
      // while nothing is being touched the soft comet changes by a fraction of a pixel a frame: redraw it every other
      // frame then (the stars, which drift, every frame)
      var calm = !gLive && Math.abs(par.tx - par.x) + Math.abs(par.ty - par.y) < 0.004 && Math.abs(hoverT - hover) < 0.004;
      odd = !odd;
      render(rest(), !calm || odd);
      schedule();
    }
    function schedule() { if (!raf && !dead && (warp || (visible && !document.hidden))) raf = requestAnimationFrame(tick); }

    layout(); leanFor();
    if (window.ResizeObserver) { ro = new ResizeObserver(function () { layout(); leanFor(); if (reduce) render(rest()); }); ro.observe(cv); }
    else on(window, 'resize', function () { layout(); leanFor(); if (reduce) render(rest()); });
    if (reduce) { render(rest()); return stop; }
    if (window.IntersectionObserver) { io = new IntersectionObserver(function (e) { visible = e[e.length - 1].isIntersecting; schedule(); }); io.observe(cv); }
    on(document, 'visibilitychange', schedule);
    on(window, 'pageshow', function (e) {                // back from the app (back/forward cache): as it was
      if (warp || e.persisted) { warp = null; document.documentElement.classList.remove('warping'); hoverT = 0; hover = 0; last = 0; schedule(); }
    });
    if (btn) {
      var hov = function (v) { return function () { hoverT = v; }; };
      on(btn, 'pointerenter', function () { leanFor(); hoverT = 1; }); on(btn, 'pointerleave', hov(0)); on(btn, 'focus', hov(1)); on(btn, 'blur', hov(0));
      on(btn, 'click', function (e) {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (dead || gl.isContextLost()) return;                       // no sky to fly through: just go
        e.preventDefault();
        if (warp) return;
        warp = { t0: performance.now(), href: btn.href, gone: false };
        document.documentElement.classList.add('warping');
        setTimeout(function () { if (warp && !warp.gone) { warp.gone = true; go(warp.href); } }, WARP * 1000 + 700);
        schedule();
      });
    }
    on(cv, 'webglcontextlost', function (e) { e.preventDefault(); dead = true; if (raf) cancelAnimationFrame(raf); raf = 0; });
    schedule();
    return stop;
  }

  /* Without WebGL: the same sky, still, on a 2D canvas. */
  function still(cv) {
    var g = cv.getContext && cv.getContext('2d');
    if (!g) { cv.style.background = '#040405'; return; }
    var S = makeStars();
    function paint() {
      var W = Math.max(1, cv.clientWidth), H = Math.max(1, cv.clientHeight), d = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(W * d); cv.height = Math.round(H * d); g.setTransform(d, 0, 0, d, 0, 0);
      g.fillStyle = '#040405'; g.fillRect(0, 0, W, H);
      var F = frame(W, H), L = F.L, k = 6, lo = document.createElement('canvas');
      // the tail, drawn small and enlarged smoothly, which softens it the way the real thing is soft
      lo.width = Math.ceil(W / k); lo.height = Math.ceil(H / k);
      var lg = lo.getContext('2d');
      lg.scale(1 / k, 1 / k); lg.translate(F.nx, F.ny); lg.rotate(Math.atan2(F.ay, F.ax)); lg.globalCompositeOperation = 'lighter';
      function wedge(len, w0, w1, o0, o1, rgb, stops) {
        var gr = lg.createLinearGradient(0, 0, len * L, 0);
        stops.forEach(function (st) { gr.addColorStop(st[0], 'rgba(' + rgb + ',' + st[1] + ')'); });
        lg.fillStyle = gr; lg.beginPath();
        lg.moveTo(0, (o0 - w0) * L); lg.quadraticCurveTo(len * L * 0.45, (o0 + (o1 - o0) * 0.6 - w1 * 0.8) * L, len * L, (o1 - w1) * L);
        lg.lineTo(len * L, (o1 + w1) * L); lg.quadraticCurveTo(len * L * 0.45, (o0 + (o1 - o0) * 0.6 + w1 * 0.8) * L, 0, (o0 + w0) * L);
        lg.closePath(); lg.fill();
      }
      wedge(1.3, 0.02, 0.11, 0.0, 0.05, '200,196,160', [[0, 0.16], [0.25, 0.07], [0.6, 0.025], [1, 0]]);
      wedge(0.75, 0.012, 0.06, 0.0, 0.025, '250,248,228', [[0, 0.95], [0.08, 0.6], [0.22, 0.2], [0.45, 0.05], [1, 0]]);
      wedge(1.3, 0.006, 0.045, 0.004, -0.06, '150,182,220', [[0, 0.3], [0.3, 0.16], [0.7, 0.07], [1, 0]]);
      g.globalCompositeOperation = 'lighter'; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(lo, 0, 0, lo.width * k, lo.height * k);
      var rg = g.createRadialGradient(F.nx, F.ny, 0, F.nx, F.ny, L * 0.035);
      rg.addColorStop(0, 'rgba(255,255,250,1)'); rg.addColorStop(0.18, 'rgba(225,255,245,0.95)'); rg.addColorStop(0.4, 'rgba(60,200,170,0.45)'); rg.addColorStop(1, 'rgba(20,120,110,0)');
      g.fillStyle = rg; g.fillRect(F.nx - L * 0.04, F.ny - L * 0.04, L * 0.08, L * 0.08);
      for (var j = 0; j < S.n; j++) {
        var x = S.pos[j * 4] - MARGIN, y = S.pos[j * 4 + 1] - MARGIN, fl = S.pos[j * 4 + 2];
        if (x < -4 || y < -4 || x > W + 4 || y > H + 4) continue;
        var a = Math.min(1, Math.pow(fl * 1.6, 0.45)), rr = 0.45 + Math.min(1.6, Math.sqrt(fl) * 0.7);
        g.fillStyle = 'rgba(' + Math.round(255 * S.col[j * 3]) + ',' + Math.round(255 * S.col[j * 3 + 1]) + ',' + Math.round(255 * S.col[j * 3 + 2]) + ',' + a.toFixed(3) + ')';
        g.beginPath(); g.arc(x, y, rr, 0, 6.2832); g.fill();
      }
      g.globalCompositeOperation = 'source-over';
    }
    paint();
    if (window.ResizeObserver) new ResizeObserver(paint).observe(cv); else window.addEventListener('resize', paint);
  }

  var cv = document.getElementById('art');
  if (cv) start(cv);
})();
