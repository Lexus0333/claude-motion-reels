// Old-television finish for the lyric part: fisheye bulge, colour fringes, scanlines, grain, short glitches.
import * as THREE from 'three';

// [time, strength] — the picture bulges harder while the camera jumps, and tears for a moment on light switches.
const fragment = /* glsl */`
  uniform sampler2D picture;
  uniform float time, bulge, glitch, calm;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  // Fisheye: the middle swells toward the viewer, the corners are pulled in. Zoomed so no edge shows.
  vec2 lens(vec2 uv, float k) {
    vec2 p = uv - 0.5;
    p.x *= 0.5625;
    float r2 = dot(p, p);
    float corner = 0.5625 * 0.5625 * 0.25 + 0.25;
    p *= (1.0 + k * r2 * 2.2) / (1.0 + k * corner * 1.35);
    p.x /= 0.5625;
    return p + 0.5;
  }

  void main() {
    vec2 uv = vUv;
    // glitch: a few horizontal bands slide sideways
    float frame = floor(time * 30.0);
    float band = floor(uv.y * 26.0);
    float torn = step(0.78, hash(vec2(band, frame))) * glitch;
    uv.x += (hash(vec2(band + 7.0, frame)) - 0.5) * 0.11 * torn;
    // a faint wobble of single lines, like a tired tube
    uv.x += (hash(vec2(floor(uv.y * 480.0), frame)) - 0.5) * 0.0012 * calm;

    vec2 base = lens(uv, bulge);
    vec2 direction = base - 0.5;
    float fringe = 0.0042 * calm + 0.016 * glitch;
    vec2 shift = direction * fringe * 1.6 + vec2(fringe * 0.35, 0.0);
    vec3 colour;
    colour.r = texture2D(picture, base + shift).r;
    colour.g = texture2D(picture, base).g;
    colour.b = texture2D(picture, base - shift).b;

    // soft bloom of bright areas
    vec3 halo = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.785398;
      halo += max(texture2D(picture, base + vec2(cos(a), sin(a) * 0.5625) * 0.011).rgb - 0.62, 0.0);
    }
    colour += halo * 0.022;

    // grade: slightly lifted blacks, gentle contrast, warm highlights against cool shadows
    colour = mix(colour, colour * colour * (3.0 - 2.0 * colour), 0.28 * calm);
    float light = dot(colour, vec3(0.299, 0.587, 0.114));
    colour += mix(vec3(-0.004, 0.004, 0.018), vec3(0.016, 0.004, -0.012), light) * calm;
    colour = colour * (1.0 - 0.065 * calm) + 0.018 * calm;

    // scanlines and a slow rolling bar
    colour *= 1.0 - 0.075 * calm * (0.5 + 0.5 * sin(vUv.y * 1920.0 * 1.5708));
    colour *= 1.0 + 0.035 * calm * smoothstep(0.12, 0.0, abs(fract(vUv.y * 0.9 + time * 0.23) - 0.5));
    // electronic noise: fine grain with a little coloured speckle
    vec2 cell = floor(vUv * vec2(540.0, 960.0));
    float grain = hash(cell + frame * 1.37) - 0.5;
    vec3 chroma = vec3(hash(cell + frame * 2.11), hash(cell + frame * 3.07), hash(cell + frame * 4.31)) - 0.5;
    colour += (grain * 0.085 + chroma * 0.035) * (0.45 + 0.55 * calm) * (1.0 + glitch);
    // darker, rounded edges of the tube
    vec2 p = (vUv - 0.5) * vec2(1.0, 1.08);
    colour *= 1.0 - 0.32 * calm * smoothstep(0.34, 0.74, length(p));
    gl_FragColor = vec4(clamp(colour, 0.0, 1.0), 1.0);
  }
`;

export function createTelevision(renderer, source, timing) {
  const { bulges: BULGES, glitches: GLITCHES, calmFrom } = timing;
  const picture = new THREE.CanvasTexture(source);
  picture.colorSpace = THREE.NoColorSpace; picture.generateMipmaps = false; picture.minFilter = THREE.LinearFilter;
  picture.wrapS = picture.wrapT = THREE.MirroredRepeatWrapping;
  const uniforms = { picture: { value: picture }, time: { value: 0 }, bulge: { value: 0 }, glitch: { value: 0 }, calm: { value: 1 } };
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms, fragmentShader: fragment, depthTest: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  })));
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  // A kick rises almost at once and dies away quickly.
  const kick = (t, at, fall) => { const a = t - at; return a < -0.05 ? 0 : a < 0 ? 1 + a / 0.05 : Math.exp(-a * fall); };

  return {
    render(t) {
      picture.needsUpdate = true;
      // The end card is cleaner so the logo and the link stay crisp.
      const calm = 1 - 0.6 * Math.min(1, Math.max(0, (t - calmFrom) / 0.9));
      let bulge = 0.075 * calm, glitch = 0;
      for (const [at, power] of BULGES) bulge += 0.12 * power * kick(t, at, 7.5);
      for (const [at, power] of GLITCHES) glitch = Math.max(glitch, power * kick(t, at, 17));
      uniforms.time.value = t; uniforms.bulge.value = bulge; uniforms.glitch.value = glitch; uniforms.calm.value = calm;
      renderer.render(scene, camera);
    },
  };
}
