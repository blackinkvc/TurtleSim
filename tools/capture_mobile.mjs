// 手机竖屏截图：390×844，检查安卓布局与底部标签栏。
// 用法：在仓库根目录运行 node tools/capture_mobile.mjs
// 若无外部 Chrome（9222）可用，脚本会自行拉起无头 Chrome（9333）。
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9333;

const stamp = new Date()
  .toLocaleString('sv-SE', { hour12: false })
  .replace(' ', '-')
  .replace(/:/g, '');
const dir = `docs/media/rounds/${stamp}-mobile`;
mkdirSync(dir, { recursive: true });

async function listTargets(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/list`);
  return response.json();
}

async function waitForCdp(port, tries = 40) {
  for (let index = 0; index < tries; index += 1) {
    try {
      return await listTargets(port);
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
  throw new Error(`CDP ${port} 未就绪`);
}

let chrome = null;
let targets;
try {
  targets = await listTargets(9222);
} catch {
  chrome = spawn(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${PORT}`,
      '--user-data-dir=C:\\Users\\pamphile\\AppData\\Local\\Temp\\turtlesim-headless',
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader',
      '--window-size=390,844',
      'http://localhost:5173/',
    ],
    { stdio: 'ignore' },
  );
  targets = await waitForCdp(PORT);
}

const activePort = chrome ? PORT : 9222;
const page = targets.find((tab) => tab.type === 'page' && tab.url.includes('5173'));
if (!page) {
  chrome?.kill();
  throw new Error('未找到 5173 页面，请确认 Vite dev 已启动');
}

const socket = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map();
let messageId = 0;

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = (messageId += 1);
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  const entry = pending.get(message.id);
  if (!entry) return;
  pending.delete(message.id);
  if (message.error) entry.reject(new Error(message.error.message));
  else entry.resolve(message.result);
});

await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true });
  return result.result.value;
}

async function shot(name) {
  const { data } = await send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
  });
  writeFileSync(`${dir}/${name}.png`, Buffer.from(data, 'base64'));
  console.log(`${dir}/${name}.png`);
}

await send('Page.enable');
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Emulation.setDeviceMetricsOverride', {
  width: 390,
  height: 844,
  deviceScaleFactor: 2,
  mobile: true,
});
await send('Page.navigate', { url: 'http://localhost:5173/' });
await new Promise((resolve) => setTimeout(resolve, 8000));

// 记录竖屏下的关键布局数据，便于定位遮挡问题
const metrics = await evaluate(`(() => {
  const rect = (selector) => {
    const node = document.querySelector(selector);
    if (!node) return null;
    const box = node.getBoundingClientRect();
    return { top: Math.round(box.top), bottom: Math.round(box.bottom), height: Math.round(box.height) };
  };
  const tabs = document.querySelector('.tabs');
  const meta = document.querySelector('.topbar-meta');
  const quality = document.querySelector('.quality');
  return {
    viewport: [window.innerWidth, window.innerHeight],
    docHeight: document.documentElement.scrollHeight,
    match900: window.matchMedia('(max-width: 900px)').matches,
    tabsPosition: tabs ? getComputedStyle(tabs).position : null,
    metaWidth: meta ? Math.round(meta.getBoundingClientRect().width) : null,
    metaWrap: meta ? getComputedStyle(meta).flexWrap : null,
    qualityWidth: quality ? Math.round(quality.getBoundingClientRect().width) : null,
    topbar: rect('.topbar'),
    tabs: rect('.tabs'),
    stage: rect('.stage'),
    panel: rect('.panel'),
  };
})()`);
console.log(JSON.stringify(metrics));

await shot('mobile-terrarium');

await evaluate(`window.scrollTo(0, document.body.scrollHeight)`);
await new Promise((resolve) => setTimeout(resolve, 800));
await shot('mobile-terrarium-panel');

for (const [name, key] of [
  ['mobile-codex', '物种图鉴'],
  ['mobile-market', '经营'],
  ['mobile-journal', '现实手账'],
]) {
  await evaluate(`
    [...document.querySelectorAll('.tab')]
      .find((button) => button.textContent.includes('${key}'))?.click()
  `);
  await new Promise((resolve) => setTimeout(resolve, 2200));
  await shot(name);
}

// 横屏检查：回到生态箱，切到 844×390
await evaluate(`
  [...document.querySelectorAll('.tab')]
    .find((button) => button.textContent.includes('生态箱'))?.click()
`);
await send('Emulation.setDeviceMetricsOverride', {
  width: 844,
  height: 390,
  deviceScaleFactor: 2,
  mobile: true,
});
await new Promise((resolve) => setTimeout(resolve, 2500));
await shot('mobile-landscape');

console.log(`mobile saved -> ${dir}`);
socket.close();
chrome?.kill();