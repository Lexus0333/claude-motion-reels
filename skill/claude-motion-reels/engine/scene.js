import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CONFIG } from './config.js';
import { wallCanvas, placeWall } from './wall.js';
const { createTypography, TEXT_START, CUTS, END, DURATION, IMAGES, FLYER, MUSIC, LYRIC_SOUND, TV } = await import(`./styles/${CONFIG.style}.js`);
import { createTelevision } from './tv.js';

const W = 1080, H = 1920;
const CHERRY = '#c4102f', CHERRY_DARK = '#4a0713', WHITE = '#f4f2f0';

// Single source of truth for sound design: [time, type, gain]. Visuals use the same times.
// The intro lasts 10 s on its own clock; it is played faster when the lyrics start earlier.
const warp = t => (TEXT_START >= 10 ? t * 10 / TEXT_START : t < 5.45 ? t * 8.2 / 5.45 : t < 5.95 ? 8.2 + (t - 5.45) * 1.14 / 0.5 : 9.34 + (t - 5.95) * 0.66 / (TEXT_START - 5.95));

// Intro effects, written on the intro's own 10 s clock: [time, type, gain].
const INTRO_SOUND = [
  [0.05, 'air', 0.8], [1.7, 'rise', 0.55], [2.75, 'air', 0.5], [4.95, 'rise', 0.45], [6.1, 'soft', 0.3], [7.2, 'air', 0.45], [8.16, 'air', 0.3],
];
function unwarp(old) {
  let low = 0, high = TEXT_START;
  for (let i = 0; i < 40; i++) { const mid = (low + high) / 2; if (warp(mid) < old) low = mid; else high = mid; }
  return low;
}
const SOUND = [
  ...INTRO_SOUND.map(([at, kind, gain]) => [unwarp(at), kind, gain]),
  [unwarp(9.4), 'riser', 0.45, TEXT_START],
  ...LYRIC_SOUND,
];

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const prog = (t, start, dur) => clamp((t - start) / dur);
const lerp = (a, b, k) => a + (b - a) * k;
const outExpo = k => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k));
const outCubic = k => 1 - Math.pow(1 - k, 3);
const inCubic = k => k * k * k;
const inOut = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const outBack = k => (k <= 0 ? 0 : 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2));
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 400);
scene.add(camera);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(6, 9, 14); scene.add(key);
const rim = new THREE.PointLight(0xff2448, 260, 60); rim.position.set(-9, 3, 4); scene.add(rim);
const rim2 = new THREE.PointLight(0xffd7c2, 34, 50); rim2.position.set(13, -9, 6); scene.add(rim2);

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h);
  draw(c.getContext('2d'), c.width, c.height);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}
/** A canvas that is redrawn during the animation. */
function liveCanvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return { g: c.getContext('2d'), tex };
}
// Flat graphics skip tone mapping so brand colours stay exact.
const flat = (map, extra = {}) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, ...extra });
const plane = (tex, w, extra) => new THREE.Mesh(new THREE.PlaneGeometry(w, w * tex.image.height / tex.image.width), flat(tex, extra));

const images = {};
const loadImage = name => new Promise((res, rej) => { const i = new Image(); i.onload = () => { images[name] = i; res(); }; i.onerror = () => rej(new Error('image ' + name)); i.src = `assets/${name}.png`; });
const imageTexture = name => { const i = images[name]; return canvasTexture(i.width, i.height, g => g.drawImage(i, 0, 0)); };

const FONT = { display: 'Unbounded', narrow: 'Oswald', text: 'Montserrat' };

/** Text on a plane at most `width` world units wide, extruded by stacking darker copies. */
function word(text, { size = 220, width = 11, color = WHITE, side = '#7d0b20', depth = 10, font = FONT.display, weight = 900 } = {}) {
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = `${weight} ${size}px ${font}`;
  const tw = probe.measureText(text).width + size * 0.3, th = size * 1.45;
  const make = fill => canvasTexture(tw, th, (g, w, h) => {
    g.font = `${weight} ${size}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = fill; g.fillText(text, w / 2, h / 2 + size * 0.04);
  });
  const worldW = Math.min(width, tw / 90);
  const group = new THREE.Group();
  const sideTex = make(side);
  for (let i = depth; i >= 1; i--) { const m = plane(sideTex, worldW); m.position.z = -i * 0.035; m.renderOrder = 10; group.add(m); }
  const front = plane(make(color), worldW); front.renderOrder = 11; group.add(front);
  return group;
}

function roundedShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function roundedPlane(w, h, r, material) {
  const geo = new THREE.ShapeGeometry(roundedShape(w, h, r), 24);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  return new THREE.Mesh(geo, material);
}
function fitText(g, text, x, y, size, maxWidth, font = FONT.display, weight = 900) {
  g.font = `${weight} ${size}px ${font}`;
  const k = Math.min(1, maxWidth / g.measureText(text).width);
  g.font = `${weight} ${size * k}px ${font}`; g.fillText(text, x, y);
}
/** Enamel street plate: rounded metal slab with a double border. */
function plate(w, h, bg, fg, draw) {
  const px = 110;
  const tex = canvasTexture(w * px, h * px, (g, cw, ch) => {
    const r = Math.min(cw, ch) * 0.16;
    const grad = g.createLinearGradient(0, 0, cw, ch);
    grad.addColorStop(0, bg[0]); grad.addColorStop(1, bg[1]);
    g.fillStyle = grad; g.beginPath(); g.roundRect(0, 0, cw, ch, r); g.fill();
    g.strokeStyle = fg; g.lineWidth = px * 0.09; g.beginPath(); g.roundRect(px * 0.2, px * 0.2, cw - px * 0.4, ch - px * 0.4, r * 0.75); g.stroke();
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    draw(g, cw, ch, px);
    const shine = g.createLinearGradient(0, 0, cw * 0.7, ch);
    shine.addColorStop(0.15, 'rgba(255,255,255,0.28)'); shine.addColorStop(0.42, 'rgba(255,255,255,0.03)'); shine.addColorStop(1, 'rgba(0,0,0,0.18)');
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = shine; g.fillRect(0, 0, cw, ch);
  });
  const group = new THREE.Group();
  const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(roundedShape(w, h, Math.min(w, h) * 0.16), { depth: 0.22, bevelEnabled: false }),
    new THREE.MeshStandardMaterial({ color: '#2b0a10', metalness: 0.7, roughness: 0.35 }));
  slab.position.z = -0.24; group.add(slab);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat(tex)); face.position.z = 0.01; group.add(face);
  return group;
}
let GLOW;
const glowTexture = () => canvasTexture(256, 256, g => {
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.35, 'rgba(255,255,255,0.35)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
});
function glow(color, size, alpha) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), flat(GLOW, { color, blending: THREE.AdditiveBlending }));
  m.userData.alpha = alpha; m.material.opacity = alpha; return m;
}

// ---------------------------------------------------------------- intro camera
// Choreography follows the reference reel: time, eye xyz, target xyz, camera up xyz.
const PATH = [
  [0.00, 0, 0, 118, 0, 0, 0, 0.48, 0.88, 0],
  [1.50, 1, -3, 60, 0, -0.2, 0, 0.10, 1, 0],
  [2.30, 5, -15, 36, 0, -1.9, 0.7, -0.10, 1, 0.1],
  [3.00, 4.5, -15.5, 14.5, 0, -3.0, 1.7, -0.20, 1, 0.2],
  [3.70, 3.2, -12.5, 7.6, -0.4, -1.2, 0.5, -0.16, 1, 0.3],
  [4.40, -3.0, -7.5, 9.0, -1.3, 1.8, 0.3, 0.12, 1, 0.3],
  [5.05, -6.5, -2.0, 12.0, -2.05, 3.6, 1.0, 0.18, 1, 0.2],
  [5.75, -12, 7.0, 11, -2.36, 4.1, 1.25, 0.2, 0.15, 1],
  [6.45, -5.0, 18, 11.5, -2.36, 4.1, 1.85, 0, -0.1, 1],
  [7.20, -1.4, 19.5, 11.5, -2.3, 4.1, 2.4, 0, -0.1, 1],
  [8.10, 0, 1.0, 34, 0, 0, 0, 0, 1, 0],
  [9.20, 0, 0, 28, 0, 0, 0, 0, 1, 0],
];
/** Cubic Hermite through uneven keys: position and speed stay continuous, so the camera never stops. */
function spline(t, column) {
  const n = PATH.length;
  let i = 0; while (i < n - 2 && t > PATH[i + 1][0]) i++;
  const slope = j => {
    const a = PATH[Math.max(0, j - 1)], b = PATH[Math.min(n - 1, j + 1)];
    return (b[column] - a[column]) / (b[0] - a[0]);
  };
  const [t0, t1] = [PATH[i][0], PATH[i + 1][0]], h = t1 - t0, u = clamp((t - t0) / h), u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * PATH[i][column] + (u3 - 2 * u2 + u) * h * slope(i)
    + (-2 * u3 + 3 * u2) * PATH[i + 1][column] + (u3 - u2) * h * slope(i + 1);
}
const vectorAt = (t, column) => new THREE.Vector3(spline(t, column), spline(t, column + 1), spline(t, column + 2));
const ease = k => k * k * k * (k * (k * 6 - 15) + 10);
const INTRO_END = 10.0, SAMPLES = 28;


// ---------------------------------------------------------------- phone
const PW = 7.15, PH = 14.67, SW = 6.75, SH = 14.32;
const onScreen = (x, y) => new THREE.Vector2((x / 1179 - 0.5) * SW, (0.5 - y / 2556) * SH);
function buildPhone() {
  const phone = new THREE.Group();
  const frame = new THREE.MeshPhysicalMaterial({ color: '#7a1428', metalness: 0.95, roughness: 0.24, clearcoat: 0.6 });
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(roundedShape(PW - 0.16, PH - 0.16, 1.08), { depth: 0.6, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 5, curveSegments: 32 }), frame);
  body.position.z = -0.6; phone.add(body);
  const bezel = roundedPlane(PW - 0.2, PH - 0.2, 1.05, new THREE.MeshBasicMaterial({ color: '#050505' }));
  bezel.position.z = 0.085; phone.add(bezel);
  const screen = roundedPlane(SW, SH, 0.9, new THREE.MeshBasicMaterial({ map: imageTexture('screen'), toneMapped: false }));
  screen.position.z = 0.095; phone.add(screen);
  const notch = roundedPlane(2.3, 0.56, 0.27, new THREE.MeshBasicMaterial({ color: '#000000' }));
  notch.position.set(0, SH / 2 - 0.25, 0.103); phone.add(notch);
  for (const [y, h] of [[3.9, 0.7], [2.5, 1.25], [1.0, 1.25]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, 0.34), frame); b.position.set(-PW / 2, y, -0.3); phone.add(b);
  }
  const power = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2, 0.34), frame); power.position.set(PW / 2, 2.4, -0.3); phone.add(power);

  const back = new THREE.Group(); back.rotation.y = Math.PI; back.position.z = -0.695; phone.add(back);
  back.add(roundedPlane(PW - 0.22, PH - 0.22, 1.04, new THREE.MeshPhysicalMaterial({ color: '#4d0712', metalness: 0.35, roughness: 0.55, clearcoat: 0.7, clearcoatRoughness: 0.42 })));
  const bump = new THREE.Mesh(new THREE.ExtrudeGeometry(roundedShape(3.45, 3.45, 0.85), { depth: 0.14, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 3 }),
    new THREE.MeshPhysicalMaterial({ color: '#64121f', metalness: 0.5, roughness: 0.2, clearcoat: 1 }));
  bump.position.set(-1.45, 4.95, 0); back.add(bump);
  const ring = new THREE.MeshPhysicalMaterial({ color: '#9d3045', metalness: 1, roughness: 0.18 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#0b0d14', metalness: 0.6, roughness: 0.04, clearcoat: 1 });
  for (const [x, y] of [[-2.22, 5.73], [-2.22, 4.17], [-0.68, 4.95]]) {
    const a = new THREE.Mesh(new THREE.CylinderGeometry(0.69, 0.69, 0.34, 48), ring); a.rotation.x = Math.PI / 2; a.position.set(x, y, 0.28); back.add(a);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.06, 48), glass); b.rotation.x = Math.PI / 2; b.position.set(x, y, 0.47); back.add(b);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.13, 24), new THREE.MeshBasicMaterial({ color: '#2a3a6a' })); dot.position.set(x, y, 0.505); back.add(dot);
  }
  const flash = new THREE.Mesh(new THREE.CircleGeometry(0.27, 32), new THREE.MeshStandardMaterial({ color: '#ffe7c4', emissive: '#554030', roughness: 0.3 })); flash.position.set(-0.55, 5.95, 0.21); back.add(flash);
  const logo = plane(imageTexture('logo_short'), 4.8); logo.position.set(0, -0.6, 0.03); back.add(logo);

  const shade = roundedPlane(SW, SH, 0.9, new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, depthWrite: false }));
  shade.position.z = 0.109; phone.add(shade);
  return { phone, shade };
}

// ---------------------------------------------------------------- build all
async function build() {
  await Promise.all(['screen', 'avatar', 'logo_short', 'wordmark', ...IMAGES].map(loadImage));
  await Promise.all([`900 100px ${FONT.display}`, `700 100px ${FONT.display}`, `700 100px ${FONT.narrow}`, `600 100px ${FONT.text}`, `800 100px ${FONT.text}`, '800 100px Inter', '600 100px Inter', '600 100px Unbounded', '700 100px Unbounded', '800 100px Unbounded', '400 100px "Marck Script"']
    .map(f => document.fonts.load(f, 'АБВabc019')));
  GLOW = glowTexture();
  const typography = createTypography(renderer, images);
  const add = o => (scene.add(o), o);

  // backdrops
  const studio = add(plane(canvasTexture(540, 960, (g, w, h) => {
    g.fillStyle = '#050304'; g.fillRect(0, 0, w, h);
    const r = g.createRadialGradient(w / 2, h * 0.47, 0, w / 2, h * 0.47, h * 0.58);
    r.addColorStop(0, '#5a0a1b'); r.addColorStop(0.45, '#25040c'); r.addColorStop(1, 'rgba(5,3,4,0)');
    g.fillStyle = r; g.fillRect(0, 0, w, h);
  }), 25.8)); studio.position.z = -42; studio.renderOrder = -20;

  const yard = add(plane(canvasTexture(1080, 1920, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#07040a'); sky.addColorStop(0.55, '#210710'); sky.addColorStop(0.8, '#3d0b14'); sky.addColorStop(1, '#0a0405');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    // panel houses with lit windows
    for (const [bx, by, bw, color] of [[-20, 760, 400, '#12070b'], [690, 640, 410, '#10060a'], [300, 1100, 460, '#180a0f']]) {
      g.fillStyle = color; g.fillRect(bx, by, bw, h - by);
      for (let y = by + 36; y < 1620; y += 74) for (let x = bx + 34; x < bx + bw - 40; x += 66) {
        const lit = rand();
        g.fillStyle = lit > 0.8 ? (lit > 0.94 ? 'rgba(255,214,150,0.75)' : 'rgba(255,150,90,0.38)') : 'rgba(255,255,255,0.035)';
        g.fillRect(x, y, 30, 40);
      }
    }
    const ground = g.createLinearGradient(0, 1560, 0, h); ground.addColorStop(0, 'rgba(8,3,5,0)'); ground.addColorStop(0.35, '#080305');
    g.fillStyle = ground; g.fillRect(0, 1560, w, h - 1560);
    const lamp = g.createRadialGradient(120, 520, 0, 120, 520, 520);
    lamp.addColorStop(0, 'rgba(255,190,120,0.45)'); lamp.addColorStop(1, 'rgba(255,190,120,0)');
    g.fillStyle = lamp; g.fillRect(0, 0, w, h);
  }), 25.0)); yard.position.z = -40; yard.renderOrder = -19;

  const bokeh = [];
  for (let i = 0; i < 34; i++) {
    const m = add(glow(rand() > 0.35 ? '#ff2a4c' : '#ffc49a', 0.6 + rand() * 2.8, 0.07 + rand() * 0.2));
    m.position.set((rand() - 0.5) * 24, (rand() - 0.5) * 40, -12 - rand() * 20); m.userData.phase = rand() * 6.28; bokeh.push(m);
  }
  const flakes = [];
  for (let i = 0; i < 260; i++) {
    const m = add(glow('#ffffff', 0.07 + rand() * 0.16, 0.25 + rand() * 0.5));
    m.userData.base = [(rand() - 0.5) * 18, rand() * 30, -10 + rand() * 18, 0.7 + rand() * 1.8, rand() * 6.28]; flakes.push(m);
  }

  // intro: phone, floating layers, counters
  const { phone, shade } = buildPhone(); add(phone);
  // Interface pieces lift straight out of their own places as thick slabs, like in the reference.
  const shadowAt = (x, y, w, h) => {
    const m = glow('#000000', 1, 0); m.material.blending = THREE.NormalBlending; m.position.set(x, y, 0.115); m.scale.set(w, h, 1); phone.add(m); return m;
  };
  const screenArt = images.screen;
  const tiles = [
    // screenshot box, lift height, start, corner radius, growth
    [[0, 1538, 391, 2058], 1.5, 1.72, 0.14, 0.08],
    [[394, 1538, 785, 2058], 2.9, 1.62, 0.14, 0.22],
    [[788, 1538, 1179, 2058], 2.0, 1.84, 0.14, 0.08],
    [[48, 1271, 581, 1366], 0.85, 2.05, 0.12, 0.0],
    [[597, 1271, 1131, 1366], 1.15, 2.15, 0.12, 0.0],
  ].map(([[x0, y0, x1, y1], height, start, radius, grow]) => {
    const w = (x1 - x0) / 1179 * SW - 0.04, h = w * (y1 - y0) / (x1 - x0), c = onScreen((x0 + x1) / 2, (y0 + y1) / 2);
    const art = canvasTexture((x1 - x0) * 2, (y1 - y0) * 2, (g, cw, ch) => g.drawImage(screenArt, x0, y0, x1 - x0, y1 - y0, 0, 0, cw, ch));
    const g = new THREE.Group();
    const side = new THREE.Mesh(new THREE.ExtrudeGeometry(roundedShape(w, h, radius), { depth: 0.12, bevelEnabled: false }),
      new THREE.MeshPhysicalMaterial({ color: '#7c1a2e', metalness: 0.9, roughness: 0.25 }));
    side.position.z = -0.13; g.add(side);
    g.add(roundedPlane(w, h, radius, new THREE.MeshBasicMaterial({ map: art, toneMapped: false })));
    phone.add(g);
    return { g, c, height, start, grow, shadow: shadowAt(c.x, c.y - 0.2, w * 1.7, h * 1.9) };
  });
  const avatarSpot = onScreen(177, 535);

  // avatar medallion
  const AR = 0.86;
  const medal = new THREE.Group(); medal.position.set(avatarSpot.x, avatarSpot.y, 0.12); phone.add(medal);
  const side = new THREE.Mesh(new THREE.CylinderGeometry(AR, AR, 0.2, 96), new THREE.MeshPhysicalMaterial({ color: '#e8e4e2', metalness: 0.8, roughness: 0.2, clearcoat: 1 }));
  side.rotation.x = Math.PI / 2; side.position.z = -0.11; medal.add(side);
  medal.add(new THREE.Mesh(new THREE.CircleGeometry(AR - 0.035, 96), new THREE.MeshBasicMaterial({ map: canvasTexture(1024, 1024, (g, w) => {
    g.drawImage(images.avatar, 0, 0, w, w);
  }), toneMapped: false })));
  const socket = new THREE.Mesh(new THREE.CircleGeometry(AR * 1.12, 96), new THREE.MeshBasicMaterial({ color: '#0b0e14', transparent: true, depthWrite: false, toneMapped: false }));
  socket.position.set(avatarSpot.x, avatarSpot.y + 0.03, 0.118); phone.add(socket);
  const RINGS = 7, RING_STEP = 0.23;
  const rings = Array.from({ length: RINGS }, () => {
    const g = new THREE.Group();
    for (const [tube, alpha] of [[0.012, 0.92], [0.05, 0.13]]) {
      const m = new THREE.Mesh(new THREE.TorusGeometry(AR * 1.1, tube, 10, 160),
        new THREE.MeshBasicMaterial({ color: tube < 0.02 ? '#ff7389' : '#ff1f45', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      m.userData.alpha = alpha; g.add(m);
    }
    phone.add(g); return g;
  });
  const shaftTexture = canvasTexture(8, 256, (g, w, h) => {
    const fade = g.createLinearGradient(0, 0, 0, h); fade.addColorStop(0, 'rgba(255,60,90,0.05)'); fade.addColorStop(1, 'rgba(255,40,75,0.9)');
    g.fillStyle = fade; g.fillRect(0, 0, w, h);
  });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(AR * 1.1, AR * 1.1, 1, 128, 1, true),
    new THREE.MeshBasicMaterial({ map: shaftTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
  shaft.rotation.x = Math.PI / 2; phone.add(shaft);
  const portal = glow('#ff2a50', AR * 3.1, 0); phone.add(portal);
  const ringGlow = glow('#ff1f45', 4.6, 0); ringGlow.position.set(avatarSpot.x, avatarSpot.y, 0.125); phone.add(ringGlow);

  // badge: a glossy rounded cube carrying the logo; later it is left alone in the middle of the frame
  const badge = add(new THREE.Group());
  const BS = 2.2;
  const box = new THREE.Mesh(new THREE.ExtrudeGeometry(roundedShape(BS - 0.16, BS - 0.16, 0.42), { depth: BS * 0.46, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 5, curveSegments: 24 }),
    new THREE.MeshPhysicalMaterial({ color: '#8e0c22', metalness: 0.45, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 }));
  box.position.z = -BS * 0.23; badge.add(box);
  for (const turn of [0, Math.PI]) {
    const face = plane(imageTexture('logo_short'), BS * 0.84); face.rotation.y = turn; face.position.z = (turn ? -1 : 1) * (BS * 0.23 + 0.1); face.renderOrder = 7;
    face.material.side = THREE.FrontSide; badge.add(face);
  }
  const badgeGlow = add(glow('#ff1f45', 9, 0));
  const logoFaces = badge.children.filter(child => child !== box);
  // While the cube waits for the voice: a lettered ring around it and echoes of its shape on every beat.
  const BEATS = [8.31, 8.71, 9.11, 9.5];
  const ringArt = canvasTexture(4096, 130, (g, w, h) => {
    g.textBaseline = 'middle'; g.fillStyle = '#ffffff'; g.font = `800 78px ${FONT.display}`;
    const line = CONFIG.ringText;
    const copies = 2, stretch = w / (g.measureText(line).width * copies);
    g.scale(stretch, 1); g.fillText(line.repeat(copies), 0, h / 2 + 4);
  });
  const orbitRing = new THREE.Group(); add(orbitRing);
  const orbitSpin = new THREE.Group(); orbitRing.add(orbitSpin);
  // The far half is drawn faint, the near half solid, so the ring reads as three-dimensional.
  for (const [faces, strength] of [[THREE.BackSide, 0.28], [THREE.FrontSide, 1]]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(4.05, 4.05, 0.82, 160, 1, true),
      new THREE.MeshBasicMaterial({ map: ringArt, transparent: true, depthWrite: false, side: faces, toneMapped: false }));
    m.userData.alpha = strength; m.renderOrder = 8; orbitSpin.add(m);
  }
  const flyers = (FLYER ? [0, 1, 2, 3, 4] : []).map(() => { const m = add(plane(imageTexture(FLYER), 2.3)); m.material.depthTest = true; m.renderOrder = 9; return m; });
  const echoArt = canvasTexture(640, 640, g => {
    g.strokeStyle = '#ff5a76'; g.lineWidth = 7; g.shadowColor = '#ff1f45'; g.shadowBlur = 26;
    g.beginPath(); g.roundRect(70, 70, 500, 500, 104); g.stroke();
  });
  const echoes = BEATS.map(() => { const m = add(plane(echoArt, 6.6, { blending: THREE.AdditiveBlending })); m.renderOrder = -2; return m; });
  const beatPulse = t => BEATS.reduce((sum, at) => sum + (t >= at ? Math.exp(-(t - at) * 11) : 0), 0);

  const outline = new THREE.CanvasTexture(wallCanvas('rgba(255,120,140,0.5)')); outline.colorSpace = THREE.SRGBColorSpace;
  outline.wrapS = outline.wrapT = THREE.RepeatWrapping; outline.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const wallHeight = 2 * 100 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(wallHeight * W / H * 1.04, wallHeight * 1.04), flat(outline));
  wall.position.z = -100; wall.renderOrder = -5; camera.add(wall);

  // film finish: vignette, grain, flash, fades
  const overlay = (tex, extra, order) => {
    const h = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const m = new THREE.Mesh(new THREE.PlaneGeometry(h * W / H * 1.02, h * 1.02), flat(tex, { depthTest: false, ...extra }));
    m.position.z = -1; m.renderOrder = order; camera.add(m); return m;
  };
  overlay(canvasTexture(540, 960, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, h * 0.24, w / 2, h / 2, h * 0.62); r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(0,0,0,0.72)');
    g.fillStyle = r; g.fillRect(0, 0, w, h);
  }), {}, 90);
  const grainTex = canvasTexture(512, 512, (g, w, h) => {
    const d = g.createImageData(w, h);
    for (let i = 0; i < d.data.length; i += 4) { const v = rand() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 11; }
    g.putImageData(d, 0, 0);
  });
  grainTex.wrapS = grainTex.wrapT = THREE.RepeatWrapping; grainTex.repeat.set(2.1, 3.75);
  overlay(grainTex, {}, 91);
  const white = overlay(null, { color: '#ffe9ec' }, 92);
  const black = overlay(null, { color: '#000000' }, 93);

  const flashes = [];
  const hits = [[9.18, 0.45], [11.02, 0.2], [11.32, 0.18], [12.68, 0.18], [14.62, 0.35], [14.86, 0.2], [15.96, 0.55], [17.02, 0.25]];

  /** Pop in along z, hold, then whip out sideways. Words appear exactly at their timestamp. */
  function slam(o, t, inAt, outAt, x, y, { from = 15, dur = 0.34, dir = -1, tilt = 0 } = {}) {
    const k = outExpo(prog(t, inAt, dur)), q = inCubic(prog(t, outAt - 0.14, 0.18));
    o.visible = t >= inAt && t < outAt;
    o.position.set(x + dir * q * 20, y, lerp(from, 0, k) + Math.max(0, t - inAt) * 0.18);
    o.rotation.set((1 - k) * 0.5, q * dir * 0.8 + Math.sin(t * 1.7) * 0.045, tilt + (1 - k) * -0.12 * dir);
  }

  function draw(t, lens = [0, 0]) {
    let sx = 0, sy = 0;
    for (const [at, power] of hits) { const a = t - at; if (a >= 0 && a < 0.45) { const e = power * Math.exp(-a * 10); sx += Math.sin(a * 83) * e; sy += Math.cos(a * 67) * e; } }
    if (t < INTRO_END) {
      // The intro camera is aimed at the end of draw(), after the phone and badge have moved.
    } else {
      camera.up.set(0, 1, 0);
      camera.position.set(sx + Math.sin(t * 0.7) * 0.12, sy + Math.cos(t * 0.55) * 0.1, 40);
      camera.lookAt(sx * 0.4, sy * 0.4, 0);
      studio.position.set(0, 0, -42); studio.quaternion.identity(); studio.scale.setScalar(1);
    }

    const inYard = false;
    yard.visible = inYard; studio.visible = !inYard;
    yard.scale.setScalar(1 + prog(t, 9.18, 7.5) * 0.09);
    bokeh.forEach(m => { m.visible = t >= INTRO_END; m.material.opacity = m.userData.alpha * (0.65 + 0.35 * Math.sin(t * 1.6 + m.userData.phase)); });
    flakes.forEach(m => {
      const [x, y, z, v, p] = m.userData.base;
      m.position.set(x + Math.sin(t * 0.9 + p) * 0.5, ((y - t * v) % 30 + 30) % 30 - 15, z);
      m.material.opacity = m.userData.alpha * (inYard ? 1 : t < INTRO_END ? 0.07 : 0.28);
    });

    // intro: one continuous shot. The phone tumbles in lit, layers lift in place, the camera does the flying.
    phone.visible = t < 8.0;
    shade.visible = false;
    const away = ease(prog(t, 7.2, 0.75));
    if (phone.visible) {
      const turn = 1 - Math.pow(1 - prog(t, 0, 1.75), 2.4);
      phone.rotation.set(
        lerp(1.25, 0, turn) + Math.sin(t * 0.7) * 0.02,
        lerp(-Math.PI * 2 - 0.5, 0, turn) + Math.sin(t * 0.55) * 0.05,
        lerp(-1.35, 0, turn) + Math.sin(t * 0.43) * 0.015);
      phone.position.set(-away * 14, -away * 22, -away * 45);

      tiles.forEach((tile, i) => {
        const k = ease(prog(t, tile.start, 1.15));
        const float = Math.sin(t * 1.5 + i * 1.3) * 0.1 * k;
        tile.g.position.set(tile.c.x * (1 + 0.05 * k), tile.c.y - 0.1 * k, 0.12 + tile.height * k + float);
        tile.g.rotation.set(Math.sin(t * 0.9 + i) * 0.02 * k, ((i % 3) - 1) * -0.05 * k, 0);
        tile.g.scale.setScalar(1 + tile.grow * k);
        tile.g.visible = k > 0.001;
        tile.shadow.material.opacity = 0.65 * k; tile.shadow.visible = k > 0.001;
      });

      // The avatar only lifts a little; then the rings climb out above it.
      const first = ease(prog(t, 1.9, 1.4)), second = ease(prog(t, 4.7, 1.1));
      const lift = 0.12 + 0.24 * first + 0.2 * second;
      const grown = 1 + 0.06 * first + 0.2 * second;
      medal.position.z = lift; medal.scale.setScalar(grown);
      let top = lift;
      rings.forEach((ring, i) => {
        const k = ease(prog(t, 4.95 + i * 0.13, 0.62));
        const z = lift + 0.03 + (i + 1) * RING_STEP * k + Math.sin(t * 2.6 - i * 0.7) * 0.018 * k;
        top = Math.max(top, z);
        ring.visible = k > 0.001;
        ring.position.set(avatarSpot.x, avatarSpot.y, z);
        ring.scale.setScalar(grown * (0.96 + 0.04 * k));
        // the top ring flares while the cube comes through it
        const flare = i === RINGS - 1 ? 1 + 1.6 * Math.exp(-Math.pow((t - 6.2) / 0.22, 2)) : 1;
        ring.children.forEach(m => { m.material.opacity = Math.min(1, k * m.userData.alpha * (0.5 + 0.5 * (i + 1) / RINGS) * flare); });
      });
      const open = ease(prog(t, 4.95, 1.2));
      shaft.visible = open > 0.001;
      shaft.position.set(avatarSpot.x, avatarSpot.y, (lift + top) / 2); shaft.scale.set(grown, Math.max(0.001, top - lift), grown);
      shaft.material.opacity = 0.13 * open;
      portal.position.set(avatarSpot.x, avatarSpot.y, top);
      portal.material.opacity = 0.75 * Math.exp(-Math.pow((t - 6.2) / 0.28, 2)); portal.visible = portal.material.opacity > 0.01;
      ringGlow.material.opacity = 0.75 * second;
      socket.material.opacity = ease(prog(t, 1.9, 0.5)); socket.visible = t >= 1.9;
    }

    // The badge grows out of the avatar, then flies to the middle and stays there alone.
    const born_ = ease(prog(t, 6.34, 0.86)), fly = ease(prog(t, 7.2, 1.0)), exit = Math.pow(prog(t, 9.34, 0.66), 2.6);
    badge.visible = t >= 6.04 && t < INTRO_END;
    wall.visible = t >= 7.6 && t < INTRO_END;
    badgeGlow.visible = badge.visible;
    if (badge.visible) {
      phone.updateMatrixWorld(true);
      const home = phone.localToWorld(new THREE.Vector3(avatarSpot.x, avatarSpot.y, medal.position.z + 0.03 + RINGS * RING_STEP + born_ * (2.22 - RINGS * RING_STEP)));
      badge.position.lerpVectors(home, new THREE.Vector3(0, 0, 0), fly);
      const size = Math.max(0.001, lerp(0.12 + 0.3 * ease(prog(t, 6.04, 0.5)) + 0.35 * born_, 2.35, fly) * (1 + Math.max(0, t - 8.2) * 0.025) * (1 - 0.93 * exit));
      badge.scale.set(size * (1 - 0.55 * exit), size, size);
      const spin = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        Math.sin(t * 1.7) * 0.12, (1 - ease(prog(t, 6.04, 0.75))) * 1.5 + Math.sin(t * 1.3) * 0.28 + ease(prog(t, 7.25, 1.2)) * Math.PI * 2 + exit * 1.45, Math.sin(t * 1.1) * 0.05 + exit * 1.9, 'ZYX'));
      badge.userData.spin = spin;
      badgeGlow.position.copy(badge.position).add(new THREE.Vector3(0, 0, -2.5)); badgeGlow.material.opacity = 0.45 * born_ * (1 - exit * 0.6);
    }
    // The cube forms in the top ring as a thin glowing sheet, turns to face us and turns solid.
    const solid = ease(prog(t, 6.08, 0.55));
    box.material.transparent = solid < 0.999; box.material.opacity = 0.2 + 0.8 * solid;
    box.material.emissive.set('#ff1f45'); box.material.emissiveIntensity = 1.4 * (1 - ease(prog(t, 6.2, 0.7)));
    logoFaces.forEach(face => { face.material.opacity = ease(prog(t, 6.2, 0.45)); });

    const pulse = beatPulse(t);
    if (badge.visible && t > BEATS[0] - 0.4) {
      // each beat: a short bump and a nod, alternating sides
      badge.scale.multiplyScalar(1 + 0.085 * pulse);
      const nod = BEATS.reduce((sum, at, i) => sum + (t >= at ? Math.exp(-(t - at) * 7) * Math.sin((t - at) * 17) * (i % 2 ? -1 : 1) : 0), 0);
      badge.userData.spin.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(nod * 0.06, nod * 0.2, nod * 0.11)));
    }
    const ringIn = ease(prog(t, 8.12, 0.5)), ringOut = ease(prog(t, 9.32, 0.5));
    orbitRing.visible = ringIn > 0 && t < INTRO_END;
    if (orbitRing.visible) {
      orbitRing.position.copy(badge.position).add(new THREE.Vector3(0, -1.6, 0));
      orbitRing.rotation.set(0.3 - 0.1 * Math.sin(t * 2.2), 0, -0.2 + 0.07 * Math.sin(t * 1.7));
      orbitRing.scale.setScalar(lerp(0.35, 1, outCubic(ringIn)) * (1 + 0.05 * pulse) * (1 + ringOut * 0.9));
      // steady turning that jumps forward on every beat
      orbitSpin.rotation.y = (t - 8.12) * 1.05 + BEATS.reduce((sum, at) => sum + 0.42 * ease(prog(t, at, 0.26)), 0) + (1 - ringIn) * -2.2 + ringOut * 1.6;
      orbitSpin.children.forEach(m => { m.material.opacity = m.userData.alpha * ringIn * (1 - ringOut); });
    }
    flyers.forEach((m, i) => {
      const come = ease(prog(t, 7.75 + i * 0.09, 0.6)), go = ease(prog(t, 9.3, 0.55));
      m.visible = come > 0.001 && t < INTRO_END;
      if (!m.visible) return;
      const angle = i * Math.PI * 2 / 5 + t * 1.7 + BEATS.reduce((sum, at) => sum + 0.5 * ease(prog(t, at, 0.26)), 0);
      const radius = lerp(11, 4.3, come) + go * 9;
      m.position.set(badge.position.x + Math.cos(angle) * radius, badge.position.y + Math.sin(angle * 2 + i) * 0.8 + [4.6, -4.4, 3.2, -5.6, 5.8][i], badge.position.z + Math.sin(angle) * radius);
      m.rotation.z = Math.sin(t * 2.4 + i) * 0.5 + i;
      m.scale.setScalar(Math.max(0.001, come * (1 + 0.12 * pulse))); m.material.opacity = come * (1 - go);
    });
    echoes.forEach((m, i) => {
      const age = prog(t, BEATS[i], 0.62);
      m.visible = age > 0 && age < 1 && t < INTRO_END;
      m.position.set(0, 0, -2.2);
      m.rotation.z = (i % 2 ? -1 : 1) * 0.28 * outCubic(age);
      m.scale.setScalar(0.85 + outCubic(age) * 0.95); m.material.opacity = 0.85 * Math.pow(1 - age, 1.6);
    });

    if (wall.visible) {
      wall.material.opacity = (0.55 + 0.4 * pulse) * ease(prog(t, 7.6, 0.6));
      placeWall(outline, t);
    }

    let f = 0; for (const [at, power] of flashes) { const a = t - at; if (a >= -0.03 && a < 0.5) f = Math.max(f, power * (a < 0 ? 1 + a / 0.03 : Math.exp(-a * 11))); }
    white.material.opacity = f; white.visible = f > 0.004;
    black.material.opacity = Math.max(1 - prog(t, 0, 0.3), inCubic(prog(t, DURATION - 0.22, 0.2)));
    black.visible = black.material.opacity > 0.004;
    grainTex.offset.set((Math.floor(t * 30) * 0.371) % 1, (Math.floor(t * 30) * 0.613) % 1);
    if (t < INTRO_END) {
      // The spline clock slows down smoothly instead of stopping, so there is no jolt before the cube lands.
      const HOLD = 6.9, EASE = 0.3;
      const path = t < HOLD ? t : HOLD + EASE * (1 - Math.exp(-(t - HOLD) / EASE));
      const from = vectorAt(path, 1).sub(vectorAt(path, 4));
      const k = ease(prog(t, 7.1, 1.25));
      const swing = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), new THREE.Vector3(0, 0, 1)), k);
      const offset = from.clone().applyQuaternion(swing).setLength(lerp(from.length(), 29, k));
      const focus = vectorAt(path, 4).lerp(badge.position, ease(prog(t, 7.1, 0.55)));
      const eye = focus.clone().add(offset);
      const up = vectorAt(path, 7).normalize().applyQuaternion(swing).lerp(new THREE.Vector3(0, 1, 0), ease(prog(t, 7.85, 0.6))).normalize();
      camera.up.copy(up); camera.position.copy(eye); camera.lookAt(focus);
      // Keep the lifted avatar upright for the viewer while the camera orbits the phone.
      const screenUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).applyQuaternion(phone.quaternion.clone().invert());
      medal.rotation.z = Math.atan2(-screenUp.x, screenUp.y) * ease(prog(t, 4.4, 1.2));
      // Depth of field: move the eye across a small aperture while it keeps aiming at the focus point.
      const aperture = 0.34 * ease(prog(t, 1.7, 1.1)) * (1 - 0.8 * ease(prog(t, 7.3, 0.8)));
      camera.position.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), lens[0] * aperture)
        .addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), lens[1] * aperture);
      camera.lookAt(focus);
      const forward = focus.clone().sub(eye).normalize();
      studio.position.copy(eye).addScaledVector(forward, 150); studio.quaternion.copy(camera.quaternion); studio.scale.setScalar(3.2);
    }
    // The badge always faces the camera, whichever side the camera flies in from.
    if (badge.visible && badge.userData.spin) badge.quaternion.copy(camera.quaternion).multiply(badge.userData.spin);
    renderer.render(scene, camera);
  }

  const film = document.createElement('canvas'); film.width = W; film.height = H;
  const television = createTelevision(renderer, film, TV);
  const paint = film.getContext('2d');
  window.renderFrame = t => {
    // Average several lens positions and moments inside the shutter: real depth of field and motion blur.
    for (let i = 0; i < SAMPLES; i++) {
      const radius = Math.sqrt((i + 0.5) / SAMPLES), angle = i * 2.39996;
      let moment = Math.max(0, t + (((i * 9) % SAMPLES) / SAMPLES - 0.5) / 60);
      // The cut between the two worlds stays hard: a frame never mixes them.
      moment = t < TEXT_START ? Math.min(TEXT_START - 0.001, moment) : Math.max(TEXT_START, moment);
      // A frame never mixes the two sides of a hard cut.
      for (const cut of [...CUTS, END]) if (t >= TEXT_START) moment = t >= cut ? Math.max(cut, moment) : Math.min(cut - 0.001, moment);
      const offset = [Math.cos(angle) * radius, Math.sin(angle) * radius];
      if (t < TEXT_START) draw(Math.min(INTRO_END - 0.001, warp(moment)), offset); else typography.draw(moment, offset);
      paint.globalAlpha = 1 / (i + 1); paint.drawImage(renderer.domElement, 0, 0);
    }
    paint.globalAlpha = 1;
    if (t < TEXT_START) return film.toDataURL('image/jpeg', 0.95);
    television.render(t);
    return renderer.domElement.toDataURL('image/jpeg', 0.95);
  };
}

build().then(() => { window.SOUND = SOUND; window.LENGTH = DURATION; window.MUSIC = MUSIC; window.ready = true; })
  .catch(e => { window.failed = String(e.stack || e); });
