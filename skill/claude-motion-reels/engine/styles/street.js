// Lyric typography: every word lives in one 3D space and a single camera travels between them.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { wallCanvas, placeWall } from '../wall.js';

const W = 1080, H = 1920, FOV = 30;
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
export const TEXT_START = 10.0;
// Hard switches of light: dark, cherry, white, dark again.
export const CUTS = [13.28, 14.42, 14.98, 15.5];
const INK = '#1b1216', CHERRY = '#c4102f', PINK = '#ff8a9c', WHITE = '#f6f1ef';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const prog = (t, s, d) => clamp((t - s) / d);
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = k => k * k * k * (k * (k * 6 - 15) + 10);
const outCubic = k => 1 - Math.pow(1 - k, 3);
const outQuint = k => 1 - Math.pow(1 - k, 5);

export function createTypography(renderer, images) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, W / H, 0.1, 600);
  scene.add(camera);
  const anisotropy = renderer.capabilities.getMaxAnisotropy();

  const texture = canvas => {
    const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy; return t;
  };
  const make = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); draw(c.getContext('2d'), c.width, c.height); return texture(c);
  };
  const material = (map, extra = {}) => new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const quad = (w, h, mat, order) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.renderOrder = order; return m; };

  /**
   * An extruded word wrapped around a bulging surface. `size` is the font size in world units.
   * `face` is one colour or [top, bottom]; `side` is the colour of the extrusion.
   */
  function word(text, { x = 0, y = 0, size = 2, face = INK, weight = 800, side = '#8d7680', depth = 14, glow = null, shadow = 0, bend = 0.016, order = 20, script = false } = {}) {
    const px = 240, unit = size / px, tracking = script ? 0 : -0.03 * px;
    const font = script ? `400 ${px}px "Marck Script"` : `${weight} ${px}px Unbounded`;
    const probe = document.createElement('canvas').getContext('2d'); probe.font = font;
    const widths = [...text].map((_, i) => probe.measureText(text.slice(0, i + 1)).width + tracking * (i + 1));
    const total = widths[widths.length - 1];
    const group = new THREE.Group(); group.position.set(x, y, 0); scene.add(group);
    // Handwriting stays one piece so the joins between letters survive.
    const letters = (script ? [text] : [...text]).map((ch, i) => {
      const left = i ? widths[i - 1] : 0;
      const pad = px * (glow ? 0.55 : 0.22), cw = probe.measureText(ch).width + pad * 2, chh = px * 1.4 + pad * 2;
      const paint = (fill, blur = 0) => make(cw, chh, g => {
        g.font = font; g.textBaseline = 'middle';
        if (Array.isArray(fill)) {
          const grad = g.createLinearGradient(0, chh * 0.3, 0, chh * 0.72);
          grad.addColorStop(0, fill[0]); grad.addColorStop(1, fill[1]); g.fillStyle = grad;
        } else g.fillStyle = fill;
        if (blur) { g.shadowColor = g.fillStyle; g.shadowBlur = blur; }
        g.fillText(ch, pad, chh / 2);
        if (blur) g.fillText(ch, pad, chh / 2);
      });
      const holder = new THREE.Group();
      const home = script ? 0 : (left - total / 2 + cw / 2 - pad) * unit;
      const parts = [];
      const part = (map, z, dy, layer, alpha = 1, extra) => {
        const m = quad(cw * unit, chh * unit, material(map, extra), layer); m.position.set(0, dy, z); m.userData.alpha = alpha; parts.push(m);
      };
      if (shadow) part(paint('rgba(60,20,32,0.01)'), -size * 0.3, -size * 0.1, order - 4, 0);
      if (shadow) {
        const soft = make(cw, chh, g => { g.font = font; g.textBaseline = 'middle'; g.filter = `blur(${px * 0.07}px)`; g.fillStyle = '#3c101c'; g.fillText(ch, pad, chh / 2); });
        part(soft, -size * 0.34, -size * 0.14, order - 3, shadow);
      }
      if (glow) part(paint(glow, px * 0.26), -size * 0.1, 0, order - 2, 0.5, { blending: THREE.AdditiveBlending });
      const sideTex = paint(side);
      for (let k = depth; k >= 1; k--) part(sideTex, -k * size * 0.011, -k * size * 0.0022, order - 1);
      part(paint(face), 0, 0, order);
      if (script) parts.forEach(m => {
        const half = m.geometry.parameters.width / 2; m.geometry.translate(half, 0, 0); m.position.x -= half; m.material.map = m.material.map.clone();
      });
      parts.forEach(m => holder.add(m));
      group.add(holder);
      return { holder, parts, home, z: -bend * home * home, turn: Math.atan(2 * bend * home) };
    });
    return { group, letters, width: total * unit, size, x, y, script };
  }

  /**
   * Letters arrive one after another. Styles: rise, flip (turning cards), drop (fall and bounce),
   * punch (the whole word flies in from the camera), slide (sweeps in from the left).
   */
  function reveal(w, t, at, { each = 0.016, dur = 0.2, until = 1e9, style = 'rise' } = {}) {
    w.group.visible = t >= at - 0.001 && t < until;
    const alpha = (parts, a) => parts.forEach(m => { m.material.opacity = a * (m.userData.alpha ?? 1); });
    if (w.script) {
      // Written from left to right.
      const k = outCubic(prog(t, at, dur + 0.16)), shown = Math.max(0.001, k);
      w.letters[0].holder.visible = k > 0.001;
      w.letters[0].holder.position.set(0, -(1 - k) * w.size * 0.08, 0);
      w.letters[0].parts.forEach(m => { m.scale.x = shown; m.material.map.repeat.x = shown; });
      alpha(w.letters[0].parts, clamp(k * 3));
      return;
    }
    const whole = outQuint(prog(t, at, 0.34));
    w.group.position.z = style === 'punch' ? (1 - whole) * 22 : 0;
    w.group.position.x = w.x + (style === 'slide' ? -(1 - whole) * w.width * 1.1 : 0);
    w.group.rotation.set(style === 'punch' ? (1 - whole) * -0.5 : 0, style === 'slide' ? (1 - whole) * 1.1 : 0, style === 'punch' ? (1 - whole) * 0.45 : 0);
    w.letters.forEach((l, i) => {
      const raw = prog(t, at + (style === 'punch' ? 0 : i * each), dur), k = outCubic(raw), q = 1 - k;
      l.holder.visible = raw > 0;
      let dx = 0, dy = 0, dz = 0, rx = 0, ry = 0, rz = 0;
      if (style === 'rise') { dx = q * 0.14; dy = -q * 0.42; dz = q * 0.7; rx = q * 0.9; rz = -q * 0.35; }
      if (style === 'flip') { ry = -q * 2.2; dz = q * 0.9; }
      if (style === 'drop') { const b = raw < 1 ? Math.sin(raw * Math.PI) * (1 - raw) : 0; dy = q * q * 1.5 + b * 0.22; rz = q * (i % 2 ? 0.5 : -0.5); }
      l.holder.position.set(l.home + dx * w.size, dy * w.size, l.z + dz * w.size);
      l.holder.rotation.set(rx, l.turn + ry, rz);
      alpha(l.parts, clamp(raw * 2.4));
    });
  }

  /** Highlight box: a thin upright line that opens into a slab behind the word. */
  function slab(target, color) {
    const m = quad(1, 1, new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }), 12);
    m.position.set(target.x, target.y, -0.02); scene.add(m);
    return { m, w: target.width + target.size * 0.5, h: target.size * 1.22 };
  }
  function openSlab(s, t, at, until) {
    const grow = outQuint(prog(t, at, 0.12)), widen = outQuint(prog(t, at + 0.1, 0.34));
    s.m.visible = t >= at && t < until;
    s.m.scale.set(Math.max(0.07, s.w * widen), Math.max(0.001, s.h * grow), 1);
    s.m.rotation.z = (1 - widen) * -0.14;
  }

  // ------------------------------------------------------------ layout: each phrase lives in its own place
  const dim = { face: ['#3d2a31', '#0d0709'], side: '#a98f97', shadow: 0.28 };
  const white = { face: ['#ffffff', '#d9cdd0'], side: '#7d6a70' };
  const red = { face: ['#ee1f45', '#a20a25'], side: '#4d020f' };

  const born = word('Сегодня', { y: 1.65, size: 1.7, ...dim });
  const inWord = word('я', { y: -0.45, size: 1.15, weight: 700, ...dim });
  const twentieth = word('покажу', { y: -0.45, size: 1.15, weight: 700, ...white, depth: 8 });
  const boxWidth = twentieth.width + twentieth.size * 0.55, rowWidth = inWord.width + 0.35 + boxWidth, rowX = 1.7;
  inWord.x = rowX - rowWidth / 2 + inWord.width / 2; inWord.group.position.x = inWord.x;
  twentieth.x = rowX + rowWidth / 2 - boxWidth / 2; twentieth.group.position.x = twentieth.x;
  const twentiethBox = slab(twentieth, CHERRY);
  const maternity = word('МОНТАЖ', { x: -0.9, y: -3.0, size: 2.25, ...red, shadow: 0.25, bend: 0.024 });

  const second = word('который', { x: 26, y: 0.8, size: 1.45, ...dim, bend: 0.022 });
  const hospital = word('СОБРАЛ', { x: 26.6, y: -1.3, size: 1.3, weight: 700, ...white, depth: 8 });
  const hospitalBox = slab(hospital, INK);

  const how = word('ВСЁ', { x: 26, y: -17.6, size: 3.4, ...white, glow: '#ffffff', depth: 18, bend: 0.04 });
  const say = word('сделано', { x: 26.3, y: -20.1, size: 1.3, weight: 700, face: ['#ffb3bf', '#ff6079'], side: '#7d172b', glow: '#ff4764' });

  const me = word('Я', { x: 8, y: -18, size: 7.2, weight: 900, face: ['#ffffff', '#e6d6da'], side: '#5a0412', depth: 26 });
  const must = word('Просто', { x: -12, y: -18, size: 2.1, ...dim, depth: 20, bend: 0.03 });
  const thisWord = word('кодом', { x: -12, y: -34, size: 5.0, script: true, face: ['#ffd0d8', '#ff5f7a'], side: '#6d0d20', glow: '#ff4764', depth: 10 });
  const proud = word('СМОТРИ', { x: 10, y: -34, size: 1.85, ...red, face: ['#ff3a5c', '#c00d2d'], glow: '#ff1f45', depth: 22, bend: 0.028 });

  // Cherry juice runs from the last word.
  const juice = new THREE.MeshBasicMaterial({ color: '#c90f31', transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const drips = [0.07, 0.16, 0.22, 0.34, 0.43, 0.52, 0.6, 0.71, 0.8, 0.86, 0.94].map((f, i) => {
    const g = new THREE.Group(); g.position.set(proud.x + (f - 0.5) * proud.width, proud.y - 0.72, -0.01); scene.add(g);
    const r = 0.055 + ((i * 37) % 5) * 0.014;
    const stem = quad(r * 1.15, 1, juice, 19); const drop = new THREE.Mesh(new THREE.CircleGeometry(r, 24), juice); drop.renderOrder = 19;
    g.add(stem, drop);
    return { g, stem, drop, length: 0.35 + ((i * 53) % 9) * 0.17, start: 16.16 + ((i * 29) % 7) * 0.035 };
  });

  // Pulse line that runs under "больницы".
  const pulseCanvas = document.createElement('canvas'); pulseCanvas.width = 1200; pulseCanvas.height = 260;
  const pulseTex = texture(pulseCanvas);
  const pulse = quad(9.6, 9.6 * 260 / 1200, material(pulseTex), 11); pulse.position.set(26, -3.2, 0); scene.add(pulse);
  const beat = [[0, 130], [330, 130], [365, 105], [400, 130], [450, 130], [480, 170], [520, 18], [565, 240], [600, 130], [720, 130], [765, 92], [815, 130], [1200, 130]];
  function drawPulse(k) {
    const g = pulseCanvas.getContext('2d'); g.clearRect(0, 0, 1200, 260);
    g.strokeStyle = CHERRY; g.lineWidth = 9; g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath(); g.moveTo(...beat[0]);
    for (let i = 1; i < beat.length; i++) {
      const [ax, ay] = beat[i - 1], [bx, by] = beat[i], f = bx <= 1200 * k ? 1 : clamp((1200 * k - ax) / (bx - ax));
      g.lineTo(lerp(ax, bx, f), lerp(ay, by, f)); if (f < 1) break;
    }
    g.stroke(); pulseTex.needsUpdate = true;
  }

  // End card
  const endGroup = new THREE.Group(); endGroup.position.set(10, -52, 0); scene.add(endGroup);
  const picture = (name, width) => { const i = images[name]; return quad(width, width * i.height / i.width, material(make(i.width, i.height, g => g.drawImage(i, 0, 0))), 22); };
  const halo = quad(20, 20, material(make(256, 256, g => {
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, 'rgba(255,40,75,0.55)'); r.addColorStop(1, 'rgba(255,40,75,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  }), { blending: THREE.AdditiveBlending }), 15);
  const emblem = picture('logo_short', 7.4); emblem.position.y = 2.2;
  const wordmark = picture('wordmark', 8.4); wordmark.position.y = -1.9;
  endGroup.add(halo, emblem, wordmark);
  const link = word(CONFIG.link, { x: 10, y: -56.4, size: 0.55, weight: 600, face: PINK, side: '#4d0a17', depth: 4, bend: 0 });

  // ------------------------------------------------------------ backdrop and lens
  const light = make(540, 960, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h * 0.47, 20, w / 2, h * 0.47, h * 0.62);
    r.addColorStop(0, '#fbf6f4'); r.addColorStop(0.45, '#e6d9d8'); r.addColorStop(0.75, '#a89296'); r.addColorStop(1, '#4c3a40');
    g.fillStyle = r; g.fillRect(0, 0, w, h);
  });
  const dark = make(540, 960, (g, w, h) => {
    g.fillStyle = '#050203'; g.fillRect(0, 0, w, h);
    const r = g.createRadialGradient(w / 2, h * 0.5, 0, w / 2, h * 0.5, h * 0.5);
    r.addColorStop(0, 'rgba(90,8,26,0.5)'); r.addColorStop(1, 'rgba(90,8,26,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h);
  });
  const screenQuad = (map, order) => {
    const h = 2 * TAN; const m = quad(h * W / H * 1.04, h * 1.04, material(map), order); m.position.z = -1; camera.add(m); return m;
  };
  const lightBack = screenQuad(light, 0), darkBack = screenQuad(dark, 3);
  const redBack = screenQuad(make(540, 960, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h * 0.47, 0, w / 2, h * 0.47, h * 0.6);
    r.addColorStop(0, '#e01b40'); r.addColorStop(0.6, '#a50c29'); r.addColorStop(1, '#3d0310');
    g.fillStyle = r; g.fillRect(0, 0, w, h);
  }), 0.5);
  const wallOf = (color, order) => { const tex = texture(wallCanvas(color)); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; return screenQuad(tex, order); };
  const redWall = wallOf('rgba(255,120,140,0.5)', 0.8);
  const whiteWall = wallOf('rgba(150,60,78,0.55)', 2);
  const darkWall = wallOf('rgba(255,120,140,0.5)', 4);
  const lensCanvas = document.createElement('canvas'); lensCanvas.width = 540; lensCanvas.height = 960;
  const lensTex = texture(lensCanvas);
  const lensMask = screenQuad(lensTex, 60);
  let lensState = -1;
  /** Black surround that squeezes the picture into a bulging lens and releases it. */
  function drawLens(k) {
    if (Math.abs(k - lensState) < 0.002) return; lensState = k;
    const g = lensCanvas.getContext('2d'); g.clearRect(0, 0, 540, 960);
    g.globalCompositeOperation = 'source-over'; g.fillStyle = '#030102'; g.fillRect(0, 0, 540, 960);
    g.globalCompositeOperation = 'destination-out'; g.filter = 'blur(7px)';
    g.beginPath(); g.ellipse(270, 480, lerp(900, 400, k), lerp(1200, 125, k), 0, 0, Math.PI * 2); g.fill();
    g.filter = 'none'; lensTex.needsUpdate = true;
  }
  const black = screenQuad(null, 70); black.material.color.set('#000000');

  // ------------------------------------------------------------ camera
  // A framing: centre, visible width in world units, roll, yaw, pitch.
  const framing = (x, y, width, roll = 0, yaw = 0, pitch = 0) => ({ x, y, d: width / (2 * TAN * W / H), roll, yaw, pitch });
  const rowLeft = Math.min(born.x - born.width / 2, rowX - rowWidth / 2), rowRight = Math.max(born.x + born.width / 2, rowX + rowWidth / 2);
  // start time, travel time (0 = hard cut), framing. Every beat moves in a different way.
  const MOVES = [
    [TEXT_START, 0.7, framing(born.x, 1.65, born.width * 1.2, -0.03, 0.13, 0.07)],
    [10.44, 0.34, framing((rowLeft + rowRight) / 2, 0.25, (rowRight - rowLeft) * 1.2, 0.06, -0.3, -0.09)],        // whip right
    [11.18, 0.34, framing(maternity.x, -2.75, maternity.width * 1.15, -0.1, 0.36, 0.17)], // punch down-left
    [11.68, 0.44, framing(26, 0.8, second.width * 1.2, 0.055, -0.4, 0.03)],            // long sideways whip
    [12.5, 0.34, framing(26.3, -0.7, Math.max(second.width, hospital.width + 1.6) * 1.18, -0.07, 0.28, -0.17)],
    [CUTS[0], 0, framing(26, -17.6, how.width * 1.42, 0.14, -0.32, 0.12)],
    [13.7, 0.32, framing(26.2, -19.2, say.width * 1.2, -0.06, 0.34, -0.13)],
    [CUTS[1], 0, framing(8, -18, 8.2, -0.12, 0.3, 0.12)],
    [CUTS[2], 0, framing(-12, -18, must.width * 1.17, 0.07, -0.46, -0.07)],
    [CUTS[3], 0, framing(-12, -34, thisWord.width * 1.2, -0.08, 0.34, 0.15)],
    [15.86, 0.36, framing(10, -34.1, proud.width * 1.13, 0.035, -0.28, -0.12)],       // whip right
    [16.66, 0.72, framing(10, -52.2, 12.4, 0, 0, 0)],
  ];
  const START = framing(born.x - 1.2, 1.65, born.width * 0.95, -0.55, 0.3, 0.1);
  function frame(t) {
    const c = { ...START };
    let last = TEXT_START, side = 1;
    for (const [at, dur, to] of MOVES) {
      if (t < at) break;
      const k = dur === 0 ? 1 : at === TEXT_START ? outQuint(prog(t, at, dur)) : smooth(prog(t, at, dur));
      for (const key of Object.keys(to)) c[key] = lerp(c[key], to[key], k);
      last = at + dur * 0.5; side = -Math.sign(to.yaw || 1);
    }
    // After a hard cut the camera is still travelling: it settles in from closer and more turned.
    for (const at of CUTS) {
      const a = t - at;
      if (a >= 0 && a < 0.5) { const e = Math.exp(-a * 11); c.d *= 1 + 0.3 * e; c.roll += 0.12 * e; c.yaw += 0.3 * e * side; }
    }
    // Never freeze: keep turning around the words while they are held.
    const held = Math.max(0, t - last);
    c.d *= 1 - 0.05 * held / (1 + held * 0.5);
    if (t < 16.66) { c.yaw += side * held * 0.16; c.roll += side * held * 0.025; }
    return c;
  }

  const all = [born, inWord, twentieth, maternity, second, hospital, how, say, me, must, thisWord, proud, link];

  function draw(t, lens = [0, 0]) {
    const c = frame(t);
    camera.position.set(c.x + Math.sin(c.yaw) * Math.cos(c.pitch) * c.d, c.y + Math.sin(c.pitch) * c.d, Math.cos(c.yaw) * Math.cos(c.pitch) * c.d);
    camera.up.set(Math.sin(c.roll), Math.cos(c.roll), 0);
    const focus = new THREE.Vector3(c.x, c.y, 0);
    camera.lookAt(focus);
    const aperture = 0.035;
    camera.position.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), lens[0] * aperture)
      .addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), lens[1] * aperture);
    camera.lookAt(focus);

    all.forEach(w => { w.group.visible = false; });
    // Every word appears with the voice, measured on the isolated vocal track.
    const [DARK, CHERRY_CUT, WHITE_CUT, NIGHT] = CUTS;
    reveal(born, t, TEXT_START - 0.05, { each: 0.012, dur: 0.16, until: 12.2 });
    reveal(inWord, t, 10.54, { until: 12.2, style: 'flip' });
    openSlab(twentiethBox, t, 10.56, 12.2); reveal(twentieth, t, 10.68, { each: 0.012, until: 12.2, style: 'slide' });
    reveal(maternity, t, 11.28, { until: 12.2, style: 'punch' });
    reveal(second, t, 11.9, { each: 0.02, dur: 0.28, until: DARK, style: 'flip' });
    openSlab(hospitalBox, t, 12.54, DARK); reveal(hospital, t, 12.66, { each: 0.012, until: DARK });
    // The dark box grows until it swallows the frame: that is the switch to night.
    const swallow = Math.pow(prog(t, DARK - 0.17, 0.17), 3);
    hospitalBox.m.scale.multiplyScalar(1 + swallow * 60);
    hospitalBox.m.renderOrder = swallow > 0 ? 30 : 12;
    pulse.visible = t >= 12.7 && t < DARK - 0.12; if (pulse.visible) drawPulse(prog(t, 12.72, 0.45));
    reveal(how, t, 13.34, { until: CHERRY_CUT, style: 'punch' });
    reveal(say, t, 13.76, { each: 0.034, dur: 0.3, until: CHERRY_CUT, style: 'drop' });
    reveal(me, t, CHERRY_CUT, { dur: 0.14, until: WHITE_CUT, style: 'punch' });
    reveal(must, t, WHITE_CUT, { dur: 0.2, until: NIGHT, style: 'slide' });
    reveal(thisWord, t, NIGHT + 0.01, { dur: 0.2, until: 15.98 });
    reveal(proud, t, 15.9, { each: 0.034, dur: 0.24, until: 16.98, style: 'drop' });
    drips.forEach(d => {
      const k = outCubic(prog(t, d.start, 0.75)), len = d.length * k;
      d.g.visible = t >= d.start && t < 16.98;
      d.stem.scale.y = Math.max(0.001, len); d.stem.position.y = -len / 2; d.drop.position.y = -len; d.drop.scale.set(1, 1.35, 1);
    });

    endGroup.visible = t >= 16.7;
    const e = outCubic(prog(t, 16.82, 0.6)), mark = outCubic(prog(t, 17.42, 0.65));
    emblem.material.opacity = e; emblem.scale.setScalar(lerp(1.3, 1, outQuint(prog(t, 16.82, 0.8))));
    emblem.rotation.y = (1 - outQuint(prog(t, 16.82, 0.9))) * -1.5;
    wordmark.material.opacity = mark; wordmark.scale.setScalar(lerp(1.14, 1, mark));
    halo.material.opacity = e * (0.85 + 0.15 * Math.sin(t * 2.4));
    reveal(link, t, 18.1, { each: 0.016, dur: 0.22 });

    // Light switches like channels: white -> dark -> cherry -> white -> dark.
    const mode = t < CUTS[0] ? 'white' : t < CUTS[1] ? 'dark' : t < CUTS[2] ? 'cherry' : t < CUTS[3] ? 'white' : 'dark';
    lightBack.visible = whiteWall.visible = mode === 'white';
    darkBack.visible = darkWall.visible = mode === 'dark';
    redBack.visible = redWall.visible = mode === 'cherry';
    whiteWall.material.opacity = 0.42; darkWall.material.opacity = 0.22; redWall.material.opacity = 0.7;
    for (const wall of [redWall, whiteWall, darkWall]) placeWall(wall.material.map, t, c.x * 0.004, c.y * 0.003);
    const squeeze = smooth(prog(t, 11.58, 0.24)) * (1 - smooth(prog(t, 11.9, 0.34)));
    lensMask.visible = squeeze > 0.003; if (lensMask.visible) drawLens(squeeze);
    black.material.opacity = smooth(prog(t, 20.22, 0.34)); black.visible = black.material.opacity > 0.003;

    renderer.render(scene, camera);
  }
  return { draw };
}

// ---- timing of this style (seconds). Rewrite for your song.
export const END = 16.66, DURATION = 20.6;
export const IMAGES = [], FLYER = null;
export const MUSIC = { fadeStart: 16.52, songEnd: 16.81, bpm: 151.5 };
export const LYRIC_SOUND = [
  [10.0, 'sub', 0.5], [10.44, 'air', 0.3], [10.56, 'tick', 0.4], [11.16, 'air', 0.35], [11.64, 'air', 0.5], [12.54, 'tick', 0.4],
  [13.16, 'air', 0.45], [13.28, 'soft', 0.5], [14.42, 'soft', 0.55], [14.98, 'tick', 0.45], [15.5, 'soft', 0.4],
  [15.9, 'sub', 0.75], [16.62, 'air', 0.5], [17.45, 'soft', 0.35], [18.1, 'tick', 0.3],
];
export const TV = {
  calmFrom: 17.0,
  bulges: [[10.0, 0.9], [10.5, 0.5], [11.24, 0.8], [11.78, 1.0], [12.56, 0.4], [13.28, 1.0], [13.76, 0.4], [14.42, 0.9], [14.98, 0.7], [15.5, 0.8], [15.95, 0.9], [16.75, 0.7]],
  glitches: [[10.0, 0.8], [11.72, 0.45], [13.28, 1.0], [14.42, 0.9], [14.98, 0.7], [15.5, 0.85], [16.68, 0.6]],
};
