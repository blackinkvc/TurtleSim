// 建模选型截图：整页 10 套候选 + 每套单独特写。
// 用法：node tools/capture_model_lab.mjs
import { mkdirSync, writeFileSync } from 'node:fs';

const stamp = new Date()
  .toLocaleString('sv-SE', { hour12: false })
  .replace(' ', '-')
  .replace(/:/g, '');
const dir = `docs/media/rounds/${stamp}-model-lab`;
mkdirSync(dir, { recursive: true });

const tabs = await (await fetch('http://127.0.0.1:9222/json/list')).json();
const page = tabs.find((tab) => tab.type === 'page' && tab.url.includes('5173'));
if (!page) throw new Error('未找到 5173 页面，请确认 Chrome 带 --remote-debugging-port=9222 启动');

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

async function shot(name, clip) {
  const { data } = await send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    captureBeyondViewport: true,
    ...(clip ? { clip: { ...clip, scale: 1 } } : {}),
  });
  writeFileSync(`${dir}/${name}.png`, Buffer.from(data, 'base64'));
  console.log(`${dir}/${name}.png`);
}

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', {
  width: 1440,
  height: 1000,
  deviceScaleFactor: 1,
  mobile: false,
});
await send('Page.navigate', { url: 'http://localhost:5173/#model-lab' });
await new Promise((resolve) => setTimeout(resolve, 8000));

const metrics = await send('Page.getLayoutMetrics');
const size = metrics.cssContentSize ?? metrics.contentSize;
await shot('model-lab', {
  x: 0,
  y: 0,
  width: size.width,
  height: Math.min(size.height, 2600),
});

const cards = await evaluate(`
  [...document.querySelectorAll('.lab-card')].map((card) => {
    const box = card.getBoundingClientRect();
    const no = card.querySelector('.lab-no')?.textContent ?? '';
    const name = card.querySelector('.lab-text strong')?.textContent ?? '';
    return { no, name, x: box.x, y: box.y, width: box.width, height: box.height };
  })
`);

for (const card of cards) {
  await shot(`variant-${card.no}-${card.name}`, {
    x: card.x,
    y: card.y,
    width: card.width,
    height: card.height,
  });
}

console.log(`lab saved -> ${dir}`);
socket.close();
