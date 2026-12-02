/* The background of usewit.dev: the sky of Behind Wit (behind/index.html), the same picture drawn the same way.
   A spiral galaxy, its cloud drawn per pixel (log-polar noise wound along a log spiral, a thin ring of light round a dark
   eye, with thickness and dust), seen from above at an angle, with the page's words in its eye.
   It moves by itself and by nothing else: the cloud winds slowly round the eye, its colours change in their own time,
   and the view sways a very little. Nothing the visitor does starts, changes or hurries any of it: there is no pointer,
   click, key or scroll in this file. Half resolution, some twenty frames a second, nothing while the tab is hidden, one
   still frame for reduced motion, and the page's plain dark without WebGL. It starts from black, once it can draw. */
(function () {
  /* it is set going only after the page's first frame is on the screen, so the words never wait for it */
  requestAnimationFrame(function () { setTimeout(sky, 0); });
  function sky() {
  var cv = document.getElementById('sky'), root = document.documentElement; if (!cv) return;
  var reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  /* the shader is Behind Wit's, line for line */
  var FS = [
'precision highp float;',
'uniform vec2 uRes, uShift; uniform float uT, uTf, uGain, uCell, uStep, uNorm, uDust, uSE, uSD, uCap, uOc, uStar, uPix; uniform vec3 uE, uR, uU, uF; uniform vec4 uVeil;',
'float h2(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }',
'float nw(vec2 p, float P){ vec2 i = floor(p), f = fract(p); vec2 j = vec2(i.x, mod(i.y, P)), k = vec2(i.x, mod(i.y + 1., P)); f = f*f*(3. - 2.*f);',
'  return mix(mix(h2(j), h2(j + vec2(1., 0.)), f.x), mix(h2(k), h2(k + vec2(1., 0.)), f.x), f.y); }',
'float fw(vec2 p, float P, float oc){ float a = .5, s = 0., w = 0.; oc = max(oc, 1.); for (int k = 0; k < 5; k++) { float m = clamp(oc - float(k), 0., 1.); if (m <= 0.) break; s += a*m*nw(p, P); w += a*m; p *= 2.; P *= 2.; a *= .5; } return s/w*.96875; }',
'float fl(vec2 p, float P){ return .65*nw(p, P) + .35*nw(p*2., P*2.); }',
'float sq(float x){ return x*x; }',
'float vdc(float n){ float f = 0., b = .5; for (int i = 0; i < 4; i++) { f += b*mod(n, 2.); n = floor(n*.5); b *= .5; } return f; }',
'float erfa(float x){ float e = exp(-2.*abs(x)*(1.1283792 + .1009*x*x)); return sign(x)*(1. - e)/(1. + e); }',
'vec3 aces(vec3 x){ return clamp((x*(2.51*x + .03))/(x*(2.43*x + .59) + .14), 0., 1.); }',
/* the cloud at a point of the disc's plane: its light, and how much dust is there */
'vec3 cloud(vec2 hp, float oc, float gr, float rk, out float dust){',
'  float q = max(length(hp), 1e-3), rr = q/3.6, lr = log(rr), th = atan(hp.y, hp.x) + uT*.008;',
'  float sw = fract((th - 2.55*lr)/6.2831853), rho = lr*1.5 + uT*.014; vec2 q1 = vec2(rho*1.6, sw*6.);',
'  float wv = fw(q1*2. + vec2(7.3, 0.), 12., oc), n = fw(q1 + vec2(wv*1.3, wv*.8), 6., oc), fil = fw(vec2(rho*4.5 + wv*1.8, sw*24. + wv*1.5), 24., oc);',
'  float ridg = pow(1. - abs(2.*fil - 1.), 3.), arms = smoothstep(.36, .74, n);',
'  float ck = fl(vec2(rho*.7 + 3.1, sw*3.), 3.), ck2 = fl(vec2(rho*.9 + 8.3, sw*5.), 5.);',
/* colour clocks: each part of the cloud follows one of four slow clocks, so the colours change at different times */
'  vec2 dr = vec2(mix(sin(uT*.15), sin(uT*.097 + 2.), smoothstep(.3, .7, ck)), mix(cos(uT*.12 + 4.), cos(uT*.078 + 1.), smoothstep(.3, .7, ck2)));',
'  float hue = smoothstep(.38, .66, fw(vec2(rho*.8 + 5. + .32*dr.x, sw*3. + wv + .26*dr.y), 3., 3.));',
'  hue = clamp(hue + .3*smoothstep(.9, .4, rr) - .4*smoothstep(.95, 1.9, rr), 0., 1.);',
'  float hB = fl(vec2(rho*1.2 + 9. + .38*dr.y, sw*6. + wv*.6 - .32*dr.x), 6.), hC = fl(vec2(rho*1.7 + 14. - .36*dr.x, sw*4. + wv*.8 + .32*dr.y), 4.);',
'  vec3 cA = mix(vec3(.07, .36, .6), vec3(.07, .58, .7), smoothstep(.42, .62, hB)); cA = mix(cA, vec3(.42, .3, .9), smoothstep(.5, .68, hC));',
'  vec3 cB = mix(vec3(.95, .34, .3), vec3(.92, .28, .58), smoothstep(.46, .64, hC)); cB = mix(cB, vec3(1., .74, .4), smoothstep(.48, .7, hB)*smoothstep(1.1, .3, rr));',
'  float kf = fw(vec2(rho*6. + wv*2.2, sw*36. + wv*1.6), 36., min(oc, 4.)), knot = smoothstep(.64, .84, kf)*arms*smoothstep(1.6, 2.8, q)*smoothstep(1.25, .8, rr);',
'  float kt = .5 + .5*sin(uT*.035 + 18.85*ck), lum = .72 + .56*ck2;',
'  float eye = smoothstep(1., 1.7, q), rim = exp(-sq((q - 1.45)/.42)), fall = 1./(1. + rr*rr*.9), edge = smoothstep(2.7, 1.5, rr);',
'  vec3 wc = mix(cA, cB, hue); wc = mix(wc, vec3(1., .96, .92), clamp(rim*.85 + ridg*arms*.16*fall, 0., 1.));',
'  vec3 col = wc*((arms*(.08 + .5*ridg) + .02)*(.2 + .8*fall)*lum*1.5 + rim*.34*(.5 + .5*ridg))*eye;',
'  float rw = max(.03, 1.5*uPix/gr); col += vec3(exp(-sq((q - 1.05)/rw)), exp(-sq((q - 1.04)/rw)), exp(-sq((q - 1.03)/rw)))*.36*.03/rw*rk;',
'  col += mix(vec3(1., .46, .66), vec3(1., .93, .86), kt)*knot*(.3 + 1.3*kt*kt*kt)*(.12 + .5*ridg)*smoothstep(.06, .3, gr);',
'  dust = (.2 + .8*smoothstep(.36, .68, wv)*(1. - .55*arms))*smoothstep(1.25, 2.3, q)*edge;',
'  return col*edge*exp(-max(0., q - 3.8)/2.4);',
'}',
'void main(){',
'  vec2 nd = gl_FragCoord.xy/uRes*2. - 1. - uShift;',
'  vec3 rd = normalize(uF + uR*nd.x*uTf*uRes.x/uRes.y + uU*nd.y*uTf), col = vec3(0.); float Tr = 1.;',
/* the disc is a slab: its light is spread a little above and below the plane (SE), its dust more tightly (SD). A ray
   crosses it in up to five pieces; each piece's share of light and dust is integrated exactly across the slab's
   height, and the cloud is read once per piece, where the piece is nearest the plane */
'  float SE = uSE, SD = uSD; const float RM = 9.8;',
'  float a = dot(rd.xz, rd.xz), b = dot(uE.xz, rd.xz), c = dot(uE.xz, uE.xz) - RM*RM, D = b*b - a*c;',
'  if (D > 0. && a > 1e-8) {',
'    float sD = sqrt(D), t0 = max((-b - sD)/a, 0.), t1 = (-b + sD)/a, L = 2.6*SE;',
'    if (abs(rd.y) > 1e-6) { float ta = (-L - uE.y)/rd.y, tb = (L - uE.y)/rd.y; t0 = max(t0, min(ta, tb)); t1 = min(t1, max(ta, tb)); }',
'    else if (abs(uE.y) > L) t1 = -1.;',
'    if (t1 > t0) {',
'      float nf = clamp((t1 - t0)*sqrt(a)/uStep + 1., 1., 8.), gr = max(abs(rd.y), .02), y0 = uE.y + rd.y*t0, y1 = uE.y + rd.y*t1, W, Wd, du0 = 0., mw = 0.;',
'      if (abs(y1 - y0) > 1e-4) { W = .5*(erfa(y1/SE) - erfa(y0/SE))/rd.y; Wd = .5*(erfa(y1/SD) - erfa(y0/SD))/rd.y; }',
'      else { W = exp(-sq(y0/SE))/(SE*1.7724539)*(t1 - t0); Wd = exp(-sq(y0/SD))/(SD*1.7724539)*(t1 - t0); }',
'      vec3 acc = vec3(0.);',
/* the crossing is read at its middle first (where the ray meets the plane), then at more points in a nested order,
   each fading in as the crossing grows longer, so nothing jumps from one pixel to the next */
'      for (int k = 0; k < 8; k++) {',
'        float m = clamp(nf - float(k), 0., 1.); if (m <= 0.) break;',
'        float tk = mix(t0, t1, vdc(float(k + 1))), yk = uE.y + rd.y*tk, du, fr;',
'        vec3 e = cloud((uE + rd*tk).xz, (k == 0 ? uOc : uOc - 1.2) - 1.3*smoothstep(.25, .04, gr), gr, k == 0 ? 1. : 0., du);',
'        if (k == 0) du0 = du;',
'        fr = abs(yk - y0) > 1e-4 ? .5*(erfa(yk/SD) - erfa(y0/SD))/rd.y : exp(-sq(y0/SD))/(SD*1.7724539)*(tk - t0);',
'        float wk = m*exp(-sq(yk/SE));',
'        acc += e*wk*exp(-uDust*du0*min(fr, 7.)); mw += wk;',
'      }',
'      col = acc/max(mw, 1e-6)*min(W*uNorm, uCap); Tr = exp(-uDust*du0*min(Wd, 7.));',
'    }',
'  }',
/* a few stars, fixed in the sky, so they turn with the camera */
'  float lat = asin(clamp(rd.y, -1., 1.)), lon = atan(-rd.x, -rd.z);',
'  vec2 sc = vec2(lon*cos(lat), lat)/uCell, si = floor(sc), sf = fract(sc) - .5;',
'  float sb = step(uStar, h2(si + 3.1))*pow(h2(si + 11.7), 5.); vec2 so = (vec2(h2(si + 5.3), h2(si + 7.9)) - .5)*.55;',
'  col += mix(vec3(.72, .84, 1.), vec3(1., .86, .7), h2(si + 9.2))*sb*exp(-dot(sf - so, sf - so)*24.)*1.3*Tr;',
/* kept dark behind the text column */
'  col *= uGain*(1. - uVeil.z*smoothstep(uVeil.y + uVeil.w, uVeil.y - uVeil.w*.2, abs(gl_FragCoord.x - uVeil.x)));',
'  col = max(col, 0.); col = max(mix(vec3(dot(col, vec3(.3, .55, .15))), col, 1.35), 0.)*1.5; float mx = max(col.r, max(col.g, col.b));',
'  col = pow(mix(col/max(mx, 1e-5)*aces(vec3(mx)).r, aces(col), .42), vec3(1./2.2))*.9;',
'  col *= .965 + .07*h2(gl_FragCoord.xy + floor(uT*12.)*17.);',
'  gl_FragColor = vec4(col, 1.);',
'}'].join('\n');

  var gl = null, prog = null, U = {}, dead = false;
  function init() {
    try { gl = cv.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' }) || cv.getContext('experimental-webgl'); } catch (e) { gl = null; }
    if (!gl) return false;
    function sh(ty, src) { var o = gl.createShader(ty); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o) || 'shader'); return o; }
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 aP; void main(){ gl_Position = vec4(aP, 0., 1.); }'));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.bindAttribLocation(prog, 0, 'aP'); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
    } catch (e) { if (window.console) console.warn('usewit.dev: the sky is plain', e); gl = null; return false; }
    gl.useProgram(prog);
    ['uRes', 'uShift', 'uT', 'uTf', 'uGain', 'uCell', 'uStep', 'uNorm', 'uDust', 'uSE', 'uSD', 'uCap', 'uOc', 'uStar', 'uPix', 'uE', 'uR', 'uU', 'uF', 'uVeil'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    return true;
  }
  if (!init()) { root.classList.add('nogl'); return; }
  cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); dead = true; });
  cv.addEventListener('webglcontextrestored', function () { dead = !init(); if (dead) root.classList.add('nogl'); else if (reduce) still(); });

  /* where the words are: the eye sits behind them, as it sits behind the title on Behind Wit */
  var M = { mid: 0, h: 220, w: 520 }, Wv = 1, Hv = 1;
  function measure() {
    var box = cv.getBoundingClientRect(); Wv = Math.max(1, box.width); Hv = Math.max(1, box.height);
    var a = document.querySelector('main h1'), b = document.querySelector('main .apps') || document.querySelector('main .note') || a;
    if (a && b) {
      var ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(), w = 0; M.mid = (ra.top + rb.bottom) / 2 - box.top; M.h = rb.bottom - ra.top;
      [].forEach.call(document.querySelectorAll('main h1, main .btns, main .note'), function (el) { var r = document.createRange(); r.selectNodeContents(el); w = Math.max(w, r.getBoundingClientRect().width); });      // (how wide the words themselves are, not their boxes)
      M.w = Math.min(w || 520, Wv);
    } else { M.mid = Hv / 2; M.h = 220; M.w = 520; }
  }
  var scale = 0.5, LEVELS = [0.5, 0.4, 0.32], level = 0;
  function size() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2), k = Math.max(LEVELS[level], Math.min(0.75, LEVELS[level] * dpr));
    scale = k; cv.width = Math.max(32, Math.round(cv.clientWidth * k)); cv.height = Math.max(32, Math.round(cv.clientHeight * k));
  }

  /* the view: Behind Wit's own at the head of its page (from above at an angle, the eye behind the words), and its same
     allowances for a tall window. To that is added a sway so slow it is not seen as movement: a few degrees round the
     disc and a degree up and down, each on its own period, so the stars drift against the cloud and it never repeats */
  var T0 = performance.now(), Tfix = 40, K = { se: 0.1, sd: 0.036, cap: 8, step: 1.5, norm: 0.58, dust: 0.15, star: 0.987, tf: 0.2 };
  function camera(t) {
    var asp = Wv / Hv, el = 0.62, d = 6, ph = 0.07 * Math.sin(t * 0.031) + 0.03 * Math.sin(t * 0.0173 + 2.1);
    var tall = Math.max(0, 1 - Math.min(1, asp)); el += 0.55 * tall; d *= Math.min(2.4, Math.max(1, (1.45 - 0.4 * tall) / asp));
    d *= Math.min(1, Math.max(0.72, 0.5 * Hv / (M.h + 70)));
    /* and one more, which this page needs and that one does not: the words here are a block, not a title, so in a narrow
       window the view comes as near as it must for the eye to hold all of them (its ring then runs off the sides) */
    var need = Math.sqrt(Math.pow(M.w / 2 + 12, 2) + Math.pow((M.h / 2 + 12) / Math.sin(el), 2)) / 0.9; d = Math.min(d, 1.05 * (Hv / 2) / (need * K.tf));
    el += 0.016 * Math.sin(t * 0.043 + 1.3);
    var ce = Math.cos(el), E = [d * ce * Math.sin(ph), d * Math.sin(el), d * ce * Math.cos(ph)];
    var Fw = [-E[0] / d, -E[1] / d, -E[2] / d], R = [-Fw[2], 0, Fw[0]], rl = Math.hypot(R[0], R[2]); R = [R[0] / rl, 0, R[2] / rl];
    var Up = [R[1] * Fw[2] - R[2] * Fw[1], R[2] * Fw[0] - R[0] * Fw[2], R[0] * Fw[1] - R[1] * Fw[0]];
    return { E: E, F: Fw, R: R, U: Up, shift: 1 - 2 * (M.mid - Hv * 0.035) / Hv, d: 6 };      /* the ring's near side looks bigger, so its middle sits a little low: aim a little high */
  }
  var born = 0;                                  // when it first drew: it comes up from black from then, and not before
  function draw(now) {
    if (!gl || dead) return;
    var t = reduce ? Tfix : Tfix + (now - T0) / 1000, c = camera(t), tf = K.tf, up = 1;
    if (!reduce) { if (!born) born = now; up = Math.min(1, (now - born) / 1600); up = up * up * (3 - 2 * up); }
    gl.viewport(0, 0, cv.width, cv.height);
    gl.uniform2f(U.uRes, cv.width, cv.height);
    gl.uniform2f(U.uShift, 0, c.shift);
    gl.uniform1f(U.uT, t); gl.uniform1f(U.uTf, tf);
    gl.uniform1f(U.uGain, up);
    gl.uniform1f(U.uCell, 2.7 * 2 * tf / cv.height);
    gl.uniform1f(U.uStep, K.step); gl.uniform1f(U.uNorm, K.norm); gl.uniform1f(U.uDust, K.dust); gl.uniform1f(U.uSE, K.se); gl.uniform1f(U.uSD, K.sd); gl.uniform1f(U.uCap, K.cap); gl.uniform1f(U.uStar, K.star);
    gl.uniform1f(U.uOc, Math.max(2.5, Math.min(5, 5.3 - 1.5 * Math.log2(c.d / 6)))); gl.uniform1f(U.uPix, 2 * tf * Math.hypot(c.E[0], c.E[1], c.E[2]) / cv.height);
    gl.uniform3fv(U.uE, c.E); gl.uniform3fv(U.uF, c.F); gl.uniform3fv(U.uR, c.R); gl.uniform3fv(U.uU, c.U);
    gl.uniform4f(U.uVeil, cv.width / 2, 0, 0, 1);                // (Behind Wit darkens it behind its column of text; here the words are in the eye)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (!cv.classList.contains('on')) cv.classList.add('on');
  }

  /* the loop: its own clock, some twenty frames a second, fewer pixels if the machine cannot keep up, nothing while hidden */
  var raf = 0, last = 0, slow = 0, frames = 0, pend = false;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (document.hidden || dead) return;
    var gap = now - last; if (gap < 48) return;
    if (last && ++frames > 40 && level < LEVELS.length - 1) { slow = slow * 0.94 + (gap > 90 ? 0.06 : 0); if (slow > 0.5) { level++; slow = 0; frames = 0; size(); } }
    last = now; draw(now);
  }
  function still() { if (pend) return; pend = true; requestAnimationFrame(function (now) { pend = false; draw(now); }); }      // reduced motion: one frame, and again when the window changes
  function relayout() { measure(); size(); if (reduce) still(); }
  measure(); size();
  window.addEventListener('resize', relayout);
  window.addEventListener('load', relayout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);
  if (reduce) still(); else raf = requestAnimationFrame(frame);

  /* for looking at it by hand, and for tests: a still at a given time, and stopping the clock */
  window.__sky = {
    still: function (t) { Tfix = t == null ? 40 : t; var r = reduce; reduce = true; draw(performance.now()); reduce = r; },
    stop: function () { cancelAnimationFrame(raf); raf = 0; }
  };
  }
})();
