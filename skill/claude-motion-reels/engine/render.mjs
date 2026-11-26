// node render.mjs stills 1.0,2.5   -> preview frames
// node render.mjs video out.mp4     -> silent 30 fps video + events.json
import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { once } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = path.dirname(fileURLToPath(import.meta.url));

/** Google Chrome: the CHROME_PATH variable wins, otherwise the usual install places are tried. */
function findChrome() {
  const places = [process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA && `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'];
  const found = places.find(place => place && existsSync(place));
  if (!found) throw new Error('Google Chrome не найден. Укажите путь в переменной CHROME_PATH.');
  return found;
}
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff' };
const server = http.createServer(async (req, res) => {
  const file = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  try { const data = await readFile(file); res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' }); res.end(data); }
  catch { res.writeHead(404).end(); }
});
server.listen(0, '127.0.0.1'); await once(server, 'listening');
const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, args: [...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []), '--enable-gpu', '--ignore-gpu-blocklist'], protocolTimeout: 240000 });
try {
  const page = await browser.newPage();
  page.on('pageerror', e => console.error('page:', e.message));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warn') console.error('console:', m.text()); });
  await page.setViewport({ width: 540, height: 960 });
  await page.goto(`http://127.0.0.1:${server.address().port}/scene.html`);
  await page.waitForFunction('window.ready || window.failed', { timeout: 90000 });
  const failed = await page.evaluate('window.failed'); if (failed) throw new Error(failed);
  const frame = async t => Buffer.from((await page.evaluate(`window.renderFrame(${t})`)).split(',')[1], 'base64');
  const [mode, arg] = process.argv.slice(2);
  if (mode === 'stills') {
    await mkdir(path.join(root, 'preview'), { recursive: true });
    let i = 0;
    for (const t of arg.split(',').map(Number)) await writeFile(path.join(root, 'preview', `s${String(i++).padStart(2, '0')}.jpg`), await frame(t));
  } else {
    const length = await page.evaluate('window.LENGTH');
    await writeFile(path.join(root, 'events.json'), JSON.stringify({ length, events: await page.evaluate('window.SOUND'), music: await page.evaluate('window.MUSIC') }));
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', '30', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', arg], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = once(ff, 'close');
    const total = Math.round(length * 30); const started = Date.now();
    for (let i = 0; i < total; i++) {
      if (!ff.stdin.write(await frame(i / 30))) await once(ff.stdin, 'drain');
      if (i % 120 === 0) console.log(`frame ${i}/${total}, ${((Date.now() - started) / 1000).toFixed(0)} s`);
    }
    ff.stdin.end(); const [code] = await done; if (code) throw new Error('ffmpeg exit ' + code);
    console.log('done', arg);
  }
} finally { await browser.close(); server.close(); }
