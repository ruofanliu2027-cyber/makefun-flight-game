// Captures the four screenshots as real headless-Chromium renders of the
// game (deterministic ?shot= poses, 1280x720 JPEG) and smoke-tests actual
// play: start a mission from the menu, bank and climb, confirm the plane
// answers and no console errors appear. Usage: node shots-capture.mjs
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const policy = '/tmp/hatch-webgl-policy.txt';
writeFileSync(policy, 'hatch-webgl-all-origins-v1\n');
const policySha = createHash('sha256').update('hatch-webgl-all-origins-v1\n').digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn('/opt/meta-chromium/chrome', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  '--allow-file-access-from-files',
  `--hatch-webgl-allowed-domains-file=${policy}`,
  `--hatch-webgl-allowed-domains-sha256=${policySha}`,
  '--remote-debugging-port=9351',
  '--window-size=1280,720',
  'about:blank',
], { stdio: 'ignore' });

async function wsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch('http://127.0.0.1:9351/json/list');
      const page = (await res.json()).find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error('chromium did not start');
}

const ws = new WebSocket(await wsUrl());
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const pending = new Map();
const consoleErrors = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result); pending.delete(msg.id); }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
  }
});
const send = (method, params = {}) => new Promise((resolve) => {
  const id = ++seq;
  pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (res.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails));
  return res.result.value;
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
mkdirSync(join(here, 'screenshots'), { recursive: true });

const shots = [
  ['1-chase.jpg', 'chase'],
  ['2-cockpit.jpg', 'cockpit'],
  ['3-storm.jpg', 'storm'],
  ['4-menu.jpg', 'menu'],
];
for (const [name, shot] of shots) {
  await send('Page.navigate', { url: `file://${join(here, 'game', 'index.html')}?shot=${shot}` });
  await sleep(1400);
  const mode = await evaluate('window.__aeris && window.__aeris.state.mode');
  const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 84 });
  writeFileSync(join(here, 'screenshots', name), Buffer.from(data, 'base64'));
  console.log(name, 'mode=' + mode, Buffer.from(data, 'base64').length, 'bytes');
}

// Smoke test real play from the menu.
await send('Page.navigate', { url: `file://${join(here, 'game', 'index.html')}` });
await sleep(900);
await evaluate(`dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' }))`);
await sleep(300);
const before = await evaluate(`JSON.stringify({mode: __aeris.state.mode, alt: __aeris.state.plane.alt, heading: __aeris.state.plane.heading, y: __aeris.state.plane.y})`);
await evaluate(`dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' })); dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowUp' })); dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' }))`);
await sleep(2600);
await evaluate(`dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' })); dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowUp' })); dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyR' }))`);
const after = await evaluate(`JSON.stringify({mode: __aeris.state.mode, alt: Math.round(__aeris.state.plane.alt), heading: +__aeris.state.plane.heading.toFixed(3), y: Math.round(__aeris.state.plane.y), speed: Math.round(__aeris.state.plane.speed), fuel: +__aeris.state.plane.fuel.toFixed(1)})`);
console.log('smoke before', before);
console.log('smoke after ', after);
console.log('console errors:', consoleErrors.length ? consoleErrors : 'none');
ws.close();
chrome.kill();
if (consoleErrors.length) process.exit(1);
