// Lyric typography: every word lives in one 3D space and a single camera travels between them.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { wallCanvas, placeWall } from '../wall.js';

const W = 1080, H = 1920, FOV = 30;
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
export const TEXT_START = 6.38;
// Hard switches of light: dark, cherry, white, dark again.
export const CUTS = [7.2, 8.68, 9.44, 10.72, 11.72, 12.9];
const END = 13.95;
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

  // ------------------------------------------------------------ layout: Oladushki, swag in grandma's kitchen
  const dim = { face: ['#3d2a31', '#0d0709'], side: '#a98f97', shadow: 0.28 };
  const white = { face: ['#ffffff', '#e6d9d4'], side: '#7d6a70' };
  const red = { face: ['#ee1f45', '#a20a25'], side: '#4d020f' };
  const gold = { face: ['#fff3b0', '#e59a12'], side: '#6e3f00' };

  const go = word('ПОЕХАЛИ!', { y: 0, size: 2.2, weight: 900, ...red, shadow: 0.3, depth: 22, bend: 0.03 });

  const smelled = word('теперь', { x: 26, y: 2.1, size: 1.35, weight: 700, ...white, depth: 8 });
  const smelledBox = slab(smelled, INK);
  const swag = word('СТИЛЬНО', { x: 26.2, y: -0.35, size: 2.2, weight: 900, ...gold, glow: '#ffb81f', depth: 24, bend: 0.03 });
  const russian = word('Очень', { x: 26.6, y: -2.9, size: 1.4, ...white, depth: 8 });
  const russianBox = slab(russian, CHERRY);

  const baked = word('смотри как', { x: 8, y: -18, size: 1.7, ...white, glow: '#ffffff', depth: 16, bend: 0.03 });
  const pancakes = word('вкусно', { x: 8, y: -29.9, size: 3.5, script: true, ...red, shadow: 0.22, depth: 12 });

  const where = word('А это', { x: -12, y: -17.0, size: 2.2, ...white, glow: '#ffffff', depth: 16 });
  const were = word('ВИДЕЛ?', { x: -11.6, y: -19.7, size: 1.45, weight: 900, ...gold, glow: '#ffb81f', depth: 18 });

  const again = word('это всё', { x: -12, y: -33.3, size: 1.5, weight: 700, ...white, depth: 14 });
  const visiting = word('ТВОЙ РОЛИК', { x: -11.7, y: -35.6, size: 1.65, weight: 900, ...gold, depth: 22, bend: 0.028 });
  const at = word('и', { x: -12, y: -37.7, size: 1.6, weight: 700, ...white, depth: 12 });

  // A stack of pancakes with butter and a glossy cherry (the cherry from the logo).
  const sun = new THREE.DirectionalLight(0xfff1d0, 2.6); sun.position.set(5, 9, 12); scene.add(sun);
  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x7a2a1a, 1.5));
  const food = (colour, rough, extra = {}) => new THREE.MeshStandardMaterial({ color: colour, roughness: rough, metalness: 0.02, transparent: true, ...extra });
  // The stack is made from a transparent PNG of the key object.
  const photo = images.pancake;
  const photoTexture = make(photo.width, photo.height, g => g.drawImage(photo, 0, 0));
  const PH_W = 7.3, PH_H = PH_W * photo.height / photo.width;
  const pile = new THREE.Group(); pile.position.set(8, -36.7, 0); scene.add(pile);
  const layers = [0, 1, 2, 3, 4].map(i => {
    const g = new THREE.Group();
    const shade = quad(PH_W * 1.04, PH_H * 1.04, material(photoTexture, { color: '#2a0d00' }), 13 + i * 0.2);
    shade.material.opacity = 0.35; shade.position.set(0.08, -0.22, -0.02);
    const face = quad(PH_W, PH_H, material(photoTexture), 13.1 + i * 0.2); g.add(shade, face);
    pile.add(g); return g;
  });
  const topping = new THREE.Group(); topping.rotation.x = 0.45; pile.add(topping);
  const butter = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.42, 0.9), food('#ffe27a', 0.3)); butter.position.set(-0.85, 0.2, 0.5); butter.rotation.y = 0.5; topping.add(butter);
  const jam = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), food('#9c0a24', 0.12)); jam.scale.set(1.35, 0.16, 1.05); jam.position.set(0.4, 0.04, -0.1); topping.add(jam);
  const berry = new THREE.Mesh(new THREE.SphereGeometry(0.62, 48, 32), food('#b80a2a', 0.08, { metalness: 0.2 })); berry.position.set(0.6, 0.66, 0.05); topping.add(berry);
  const stalk = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0.6, 1.18, 0.05), new THREE.Vector3(0.7, 2.1, 0), new THREE.Vector3(1.5, 2.35, 0)), 32, 0.06, 10), food('#6fae1e', 0.35)); topping.add(stalk);
  topping.children.forEach((m, i) => { m.renderOrder = 15 + i * 0.1; });

  /** Cross-stitch lettering: the word is sampled on a coarse grid and every cell becomes an X of thread. */
  function stitched(text, width, x, y) {
    const rows = 13, probe = make(8, 8, () => {}).image.getContext('2d'); probe.font = `900 ${rows}px Unbounded`;
    const cols = Math.ceil(probe.measureText(text).width) + 4, small = document.createElement('canvas'); small.width = cols; small.height = rows + 16;
    const s = small.getContext('2d'); s.font = probe.font; s.textAlign = 'center'; s.textBaseline = 'middle'; s.fillText(text, cols / 2, small.height / 2 + 1);
    for (let i = 0; i < cols; i++) {
      // folk border: a zigzag with dots
      const wave = Math.abs((i % 6) - 3);
      s.fillRect(i, 1 + wave, 1, 1); s.fillRect(i, small.height - 2 - wave, 1, 1);
      if (i % 6 === 3) { s.fillRect(i, 3, 1, 1); s.fillRect(i, small.height - 4, 1, 1); }
    }
    const data = s.getImageData(0, 0, cols, small.height).data, cell = 24;
    const art = make(cols * cell, small.height * cell, g => {
      g.lineCap = 'round';
      for (let j = 0; j < small.height; j++) for (let i = 0; i < cols; i++) {
        if (data[(j * cols + i) * 4 + 3] < 120) continue;
        const px = i * cell, py = j * cell;
        for (const [colour, lw, dy] of [['rgba(40,0,6,0.4)', 7.4, 3], [(i + j) % 5 ? '#8c0016' : '#bd0c2c', 6.6, 0], ['rgba(255,170,185,0.5)', 1.7, -1]]) {
          g.strokeStyle = colour; g.lineWidth = lw; g.beginPath();
          g.moveTo(px + 4, py + 4 + dy); g.lineTo(px + cell - 4, py + cell - 4 + dy);
          g.moveTo(px + cell - 4, py + 4 + dy); g.lineTo(px + 4, py + cell - 4 + dy); g.stroke();
        }
      }
    });
    const m = quad(width, width * art.image.height / art.image.width, material(art), 21);
    m.geometry.translate(width / 2, 0, 0); m.position.set(x - width / 2, y, 0); scene.add(m); return m;
  }
  const grandma = stitched('ГОТОВО!', 12.1, -12, -51);

  // "Поехали": a wheel rolls in, spins on the spot and tears away, dragging the word with it.
  const R = 3.5, GROUND = -8.1;
  const wheelArt = images.wheel;
  const wheel = quad(R * 2, R * 2, material(make(wheelArt.width, wheelArt.height, g => g.drawImage(wheelArt, 0, 0))), 26);
  const wheelShadow = quad(R * 2.3, R * 0.42, material(make(256, 64, g => {
    const r = g.createRadialGradient(128, 32, 0, 128, 32, 128); r.addColorStop(0, 'rgba(30,8,12,0.55)'); r.addColorStop(1, 'rgba(30,8,12,0)');
    g.save(); g.scale(1, 0.25); g.translate(0, 96); g.fillStyle = r; g.fillRect(0, -96, 256, 256); g.restore();
  })), 24);
  const puffArt = make(256, 256, g => {
    for (let i = 0; i < 26; i++) {
      const a = i * 2.39996, d = Math.sqrt(i / 26) * 66, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d;
      const r = g.createRadialGradient(x, y, 0, x, y, 54); r.addColorStop(0, 'rgba(255,255,255,0.5)'); r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, 256, 256);
    }
  });
  const puffs = Array.from({ length: 30 }, (_, i) => { const m = quad(2.9, 2.9, material(puffArt, { color: i % 3 ? '#6f5a60' : '#a98f95' }), i % 4 ? 25 : 27); scene.add(m); return m; });
  // tyre tread left on the "road"
  const treadArt = make(1024, 128, (g, w, h) => {
    g.fillStyle = 'rgba(28,10,14,0.86)';
    for (let x = 0; x < w; x += 34) for (const [y, skew] of [[14, 12], [52, -12], [90, 12]]) {
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 20, y); g.lineTo(x + 20 + skew, y + 24); g.lineTo(x + skew, y + 24); g.fill();
    }
  });
  const tread = quad(1, 0.95, material(treadArt), 23); tread.geometry.translate(0.5, 0, 0); scene.add(tread);
  scene.add(wheelShadow, wheel);

  function drive(t) {
    const u = t - TEXT_START, on = t >= TEXT_START - 0.06 && t < CUTS[0];
    wheel.visible = wheelShadow.visible = tread.visible = on;
    puffs.forEach(m => { m.visible = false; });
    go.group.scale.set(1, 1, 1);
    if (!on) return;
    const arrive = outCubic(prog(u, 0, 0.26)), launch = Math.pow(prog(u, 0.52, 0.3), 2.2);
    const spinOut = Math.max(0, u - 0.22), rumble = u > 0.24 && u < 0.54 ? Math.sin(u * 190) * 0.07 : 0;
    const x = lerp(-13, -2.2, arrive) + launch * 19;
    const hop = Math.abs(Math.sin(prog(u, 0.22, 0.16) * Math.PI)) * 0.35;
    wheel.position.set(x, GROUND + R + hop + rumble, 0.4);
    // rolling on the way in, then spinning far faster than it moves
    wheel.rotation.z = -((lerp(-13, -2.2, arrive) + 13) / R + spinOut * 19 + spinOut * spinOut * 26);
    wheelShadow.position.set(x, GROUND + 0.05, 0.3);
    const from = lerp(-13, -2.2, arrive);
    tread.position.set(-9.5, GROUND - 0.1, 0.1);
    tread.scale.x = Math.max(0.001, x + 9.5);
    treadArt.repeat.x = Math.min(1, tread.scale.x / 19);
    puffs.forEach((m, i) => {
      const born = 0.2 + i * 0.016, age = u - born;
      if (age < 0 || age > 0.6) return;
      const origin = born > 0.52 ? lerp(-13, -2.2, outCubic(prog(born, 0, 0.26))) + Math.pow(prog(born, 0.52, 0.3), 2.2) * 19 : from;
      m.visible = true;
      m.position.set(origin - R * 0.6 - age * (6 + (i % 4) * 2.2) + (i % 4 ? 0 : 1.2), GROUND + 0.8 + age * (2.2 + (i % 5) * 0.9) + (i % 2) * 0.5, 0.2 + (i % 3) * 0.4);
      m.scale.setScalar(0.65 + age * 4.2); m.rotation.z = i + age * 2;
      m.material.opacity = Math.min(1, age * 16) * Math.pow(1 - age / 0.6, 0.9) * (i % 4 ? 1 : 0.7);
    });
    // the word leans into the start and is dragged away
    go.group.position.x = go.x + launch * 15 + (launch > 0 ? 0 : rumble * 0.7);
    go.group.scale.set(1 + launch * 0.55, 1 - launch * 0.12, 1);
    go.group.rotation.z = -launch * 0.08;
  }

  // Cherry juice runs from the last word.
  const juice = new THREE.MeshBasicMaterial({ color: '#c90f31', transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const drips = [0.07, 0.16, 0.22, 0.34, 0.43, 0.52, 0.6, 0.71, 0.8, 0.86, 0.94].map((f, i) => {
    const g = new THREE.Group(); g.position.set(pancakes.x + (f - 0.5) * pancakes.width * 0.9, pancakes.y - 1.15, -0.01); scene.add(g);
    const r = 0.055 + ((i * 37) % 5) * 0.014;
    const stem = quad(r * 1.15, 1, juice, 19); const drop = new THREE.Mesh(new THREE.CircleGeometry(r, 24), juice); drop.renderOrder = 19;
    g.add(stem, drop);
    return { g, stem, drop, length: 0.35 + ((i * 53) % 9) * 0.17, start: 9.85 + ((i * 29) % 7) * 0.05 };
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
  const endGroup = new THREE.Group(); endGroup.position.set(10, -68, 0); scene.add(endGroup);
  const picture = (name, width) => { const i = images[name]; return quad(width, width * i.height / i.width, material(make(i.width, i.height, g => g.drawImage(i, 0, 0))), 22); };
  const halo = quad(20, 20, material(make(256, 256, g => {
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, 'rgba(255,40,75,0.55)'); r.addColorStop(1, 'rgba(255,40,75,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  }), { blending: THREE.AdditiveBlending }), 15);
  const emblem = picture('logo_short', 7.4); emblem.position.y = 2.2;
  const wordmark = picture('wordmark', 8.4); wordmark.position.y = -1.9;
  endGroup.add(halo, emblem, wordmark);
  const link = word(CONFIG.link, { x: 10, y: -72.4, size: 0.55, weight: 600, face: PINK, side: '#4d0a17', depth: 4, bend: 0 });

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
  // grandma's checked oilcloth, golden butter and linen
  const gingham = make(540, 960, (g, w, h) => {
    g.fillStyle = '#fbf0e8'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(190,14,46,0.4)';
    for (let x = 0; x < w; x += 108) g.fillRect(x, 0, 54, h);
    for (let y = 0; y < h; y += 120) g.fillRect(0, y, w, 60);
  });
  gingham.wrapS = gingham.wrapT = THREE.RepeatWrapping;
  const radial = stops => make(540, 960, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h * 0.47, 20, w / 2, h * 0.47, h * 0.62);
    stops.forEach(([at, c]) => r.addColorStop(at, c)); g.fillStyle = r; g.fillRect(0, 0, w, h);
  });
  const linen = make(540, 960, (g, w, h) => {
    g.fillStyle = '#efe2d2'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 5) { g.fillStyle = 'rgba(120,86,60,0.1)'; g.fillRect(0, y, w, 2); }
    for (let x = 0; x < w; x += 5) { g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(x, 0, 2, h); }
    const r = g.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, h * 0.6); r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(80,30,20,0.4)'); g.fillStyle = r; g.fillRect(0, 0, w, h);
  });
  const ginghamBack = screenQuad(gingham, 2.2);
  const butterBack = screenQuad(radial([[0, '#fff6d2'], [0.45, '#fbd877'], [0.78, '#e39a1f'], [1, '#6e3302']]), 2.4);
  const linenBack = screenQuad(linen, 2.6);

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
  const [C1, C2, C3, C4, C5, C6] = CUTS;
  // start time, travel time (0 = hard cut), framing.
  const MOVES = [
    [TEXT_START, 0.45, framing(0, -2.2, go.width * 1.22, -0.035, 0.12, 0.06)],
    [C1, 0, framing(26, 1.7, smelled.width * 1.9, 0.1, -0.3, 0.1)],
    [7.58, 0.3, framing(26.15, 0.4, swag.width * 1.17, -0.07, 0.36, -0.11)],
    [8.02, 0.32, framing(26.3, -0.9, Math.max(swag.width, russian.width + 1.4) * 1.18, 0.055, -0.3, 0.1)],
    [C2, 0, framing(8, -18, baked.width * 1.2, -0.12, 0.3, 0.12)],
    [C3, 0, framing(8, -31.5, pancakes.width * 1.16, 0.06, -0.24, 0)],
    [9.78, 0.8, framing(8, -33.4, pancakes.width * 1.3, -0.045, 0.2, 0.07)],
    [C4, 0, framing(-12, -17.1, where.width * 1.4, 0.1, -0.34, 0.08)],
    [11.18, 0.3, framing(-11.8, -18.5, were.width * 1.17, -0.065, 0.33, -0.13)],
    [C5, 0, framing(-12, -33.4, again.width * 1.35, -0.1, 0.42, 0.1)],
    [12.12, 0.3, framing(-11.8, -35.1, visiting.width * 1.17, 0.07, -0.34, -0.1)],
    [12.74, 0.16, framing(-11.9, -36.3, visiting.width * 1.3, -0.03, 0.2, 0.13)],
    [C6, 0, framing(-12, -51, 13.2, -0.05, 0.2, -0.07)],
    [END, 0.72, framing(10, -68.2, 12.4, 0, 0, 0)],
  ];
  const START = framing(-1.4, 0, go.width * 0.9, -0.55, 0.3, 0.1);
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
    if (t < END) { c.yaw += side * held * 0.16; c.roll += side * held * 0.025; }
    return c;
  }

  const all = [go, smelled, swag, russian, baked, pancakes, where, were, again, visiting, at, link];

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
    // Every word appears with the voice (isolated vocal track).
    reveal(go, t, TEXT_START - 0.05, { each: 0.018, dur: 0.16, until: C1 });
    drive(t);
    openSlab(smelledBox, t, C1, C2); reveal(smelled, t, C1 + 0.08, { each: 0.014, until: C2, style: 'slide' });
    reveal(swag, t, 7.6, { each: 0.04, dur: 0.28, until: C2, style: 'flip' });
    openSlab(russianBox, t, 8.02, C2); reveal(russian, t, 8.12, { each: 0.012, until: C2 });
    reveal(baked, t, C2 + 0.01, { each: 0.034, dur: 0.28, until: C3, style: 'drop' });
    reveal(pancakes, t, C3 + 0.02, { dur: 0.3, until: C4 });
    reveal(where, t, C4, { dur: 0.2, until: C5, style: 'punch' });
    reveal(were, t, 11.2, { each: 0.026, until: C5, style: 'flip' });
    reveal(again, t, C5 + 0.02, { dur: 0.2, until: C6, style: 'slide' });
    reveal(visiting, t, 12.14, { dur: 0.24, until: C6, style: 'punch' });
    reveal(at, t, 12.78, { dur: 0.14, until: C6, style: 'drop' });
    // pancakes fall one after another and bounce; butter, jam and the cherry land last
    pile.visible = t >= C3 && t < C4;
    if (pile.visible) {
      layers.forEach((g, i) => {
        const start = 9.47 + i * 0.13, raw = prog(t, start, 0.22), after = t - start - 0.22;
        const bounce = after > 0 ? Math.abs(Math.sin(after * 16)) * 0.45 * Math.exp(-after * 9) : 0;
        const squash = after > 0 ? 0.28 * Math.exp(-after * 13) * Math.cos(after * 30) : 0;
        const base = 1 - i * 0.035;
        g.visible = raw > 0;
        g.position.set(((i % 2) - 0.5) * 0.34, i * 0.86 - 2.0 + (1 - raw * raw) * 11 + bounce, i * 0.12);
        g.scale.set(base * (1 + squash * 0.4), base * (1 - squash), base * (1 + squash * 0.4));
        g.rotation.z = ((i % 3) - 1) * 0.07 + (1 - raw) * (i % 2 ? 0.8 : -0.8);
        g.children.forEach(m => { m.scale.x = i % 2 ? -1 : 1; });
      });
      const fall = prog(t, 10.14, 0.2), settle = t - 10.34;
      topping.visible = fall > 0;
      topping.position.set(0, 2.55 + (1 - fall * fall) * 8, 0.9); topping.position.y += 0 + (settle > 0 ? Math.abs(Math.sin(settle * 17)) * 0.3 * Math.exp(-settle * 9) : 0);
      pile.rotation.y = -0.22 + (t - C3) * 0.34;
    }
    // the stitched word is sewn from left to right
    const sewn = Math.max(0.001, clamp((t - C6) / 0.55));
    grandma.visible = t >= C6 && t < END + 0.25;
    grandma.scale.x = sewn; grandma.material.map.repeat.x = sewn;
    drips.forEach(d => {
      const k = outCubic(prog(t, d.start, 0.75)), len = d.length * k;
      d.g.visible = t >= d.start && t < CUTS[3];
      d.stem.scale.y = Math.max(0.001, len); d.stem.position.y = -len / 2; d.drop.position.y = -len; d.drop.scale.set(1, 1.35, 1);
    });

    endGroup.visible = t >= END + 0.05;
    const e = outCubic(prog(t, END + 0.15, 0.6)), mark = outCubic(prog(t, END + 0.7, 0.65));
    emblem.material.opacity = e; emblem.scale.setScalar(lerp(1.3, 1, outQuint(prog(t, END + 0.15, 0.8))));
    emblem.rotation.y = (1 - outQuint(prog(t, END + 0.15, 0.9))) * -1.5;
    wordmark.material.opacity = mark; wordmark.scale.setScalar(lerp(1.14, 1, mark));
    halo.material.opacity = e * (0.85 + 0.15 * Math.sin(t * 2.4));
    reveal(link, t, END + 1.3, { each: 0.016, dur: 0.22 });

    // Light switches like channels: white -> dark -> cherry -> white -> dark.
    const mode = t < C1 ? 'cream' : t < C2 ? 'gingham' : t < C3 ? 'dark' : t < C4 ? 'butter' : t < C5 ? 'dark' : t < C6 ? 'cherry' : t < END ? 'linen' : 'dark';
    lightBack.visible = whiteWall.visible = mode === 'cream';
    darkBack.visible = darkWall.visible = mode === 'dark';
    redBack.visible = redWall.visible = mode === 'cherry';
    ginghamBack.visible = mode === 'gingham'; butterBack.visible = mode === 'butter'; linenBack.visible = mode === 'linen';
    gingham.offset.set(c.x * 0.012 + t * 0.03, c.y * 0.01 - t * 0.02);
    whiteWall.material.opacity = 0.42; darkWall.material.opacity = 0.22; redWall.material.opacity = 0.7;
    for (const wall of [redWall, whiteWall, darkWall]) placeWall(wall.material.map, t, c.x * 0.004, c.y * 0.003);
    lensMask.visible = false; pulse.visible = false;
    black.material.opacity = smooth(prog(t, 16.95, 0.33)); black.visible = black.material.opacity > 0.003;

    renderer.render(scene, camera);
  }
  return { draw };
}

// ---- timing of this style (seconds). Rewrite for your song.
export { END };
export const DURATION = 17.3;
export const IMAGES = ['pancake', 'wheel'], FLYER = 'pancake';
export const MUSIC = { fadeStart: 13.82, songEnd: 14.09, bpm: 145 };
export const LYRIC_SOUND = [
  [6.3, 'engine', 1.0], [6.58, 'tyres', 1.0],
  [6.38, 'sub', 0.65], [7.2, 'soft', 0.45], [7.58, 'air', 0.35], [8.02, 'tick', 0.4], [8.68, 'soft', 0.45], [9.44, 'air', 0.35],
  [9.69, 'soft', 0.3], [9.82, 'soft', 0.32], [9.95, 'soft', 0.34], [10.08, 'soft', 0.36], [10.34, 'soft', 0.5],
  [10.72, 'sub', 0.5], [11.16, 'air', 0.35], [11.72, 'tick', 0.45], [12.1, 'air', 0.35], [12.9, 'soft', 0.5],
  [13.92, 'air', 0.5], [14.65, 'soft', 0.3], [15.3, 'tick', 0.3],
];
export const TV = {
  calmFrom: 14.3,
  bulges: [[6.38, 0.9], [7.2, 0.7], [7.6, 0.9], [8.04, 0.45], [8.68, 0.8], [9.44, 0.9], [10.34, 0.35], [10.72, 0.8], [11.22, 0.5], [11.72, 0.8], [12.14, 0.9], [12.9, 0.7], [14.05, 0.7]],
  glitches: [[6.38, 0.8], [7.2, 0.7], [8.68, 0.8], [9.44, 0.6], [10.72, 1.0], [11.72, 0.8], [12.9, 0.85], [13.98, 0.6]],
};
