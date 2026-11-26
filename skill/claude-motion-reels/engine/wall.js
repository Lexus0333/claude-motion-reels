import { CONFIG } from './config.js';

/** Outline lettering. Only the outer contour is kept, so overlapping glyph parts leave no stray lines. */
export function wallCanvas(color) {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
  const g = c.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.font = '900 190px Unbounded'; g.strokeStyle = color; g.lineWidth = 6;
  // A short word is repeated so that every row stays wider than the frame.
  let line = CONFIG.brandWord.toUpperCase();
  while (g.measureText(line).width < 1300) line += ' ' + CONFIG.brandWord.toUpperCase();
  const rows = [...Array(8).keys()].map(r => [540 + (r % 2 ? -90 : 90), 120 + r * 240]);
  rows.forEach(([x, y]) => g.strokeText(line, x, y));
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
  rows.forEach(([x, y]) => g.fillText(line, x, y));
  return c;
}
/** Screen-space window into the wall; the same numbers are used before and after the cut. */
export function placeWall(tex, t, x = 0, y = 0) {
  const zoom = 0.676;
  tex.repeat.set(zoom, zoom);
  tex.offset.set((1 - zoom) / 2 + x, (((1 - zoom) / 2 + t * 0.045 + y) % 1 + 1) % 1);
}
