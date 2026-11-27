// 造型风格截图：逐个切换 10 套建模，截生态箱特写。
import { mkdirSync, writeFileSync } from 'node:fs';

const stamp = new Date()
  .toLocaleString('sv-SE', { hour12: false })
  .replace(' ', '-')
  .replace(/:/g, '');
const dir = `docs/media/rounds/${stamp}-styles`;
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
  height: 960,
  deviceScaleFactor: 1,
  mobile: false,
});
await send('Page.navigate', { url: 'http://localhost:5173/' });
await new Promise((resolve) => setTimeout(resolve, 7000));

await evaluate(`
  document.querySelectorAll('.focus-switch button')[1]?.click()
`);
await new Promise((resolve) => setTimeout(resolve, 1600));

const styles = await evaluate(`
  [...document.querySelectorAll('.model-style')].map((button) => ({
    no: button.querySelector('span')?.textContent ?? '',
    name: button.querySelector('strong')?.textContent ?? '',
  }))
`);

const stage = await evaluate(`
  (() => {
    const box = document.querySelector('.stage')?.getBoundingClientRect();
    return box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null;
  })()
`);

await shot('style-panel', {
  x: stage.x,
  y: stage.y,
  width: 1440 - stage.x,
  height: Math.min(900, stage.height + 260),
});

for (const item of styles) {
  await evaluate(`
    [...document.querySelectorAll('.model-style')]
      .find((button) => button.textContent.includes('${item.name}'))?.click()
  `);
  await new Promise((resolve) => setTimeout(resolve, 1400));
  await shot(`style-${item.no}-${item.name}`, stage);
}

console.log(`styles saved -> ${dir}`);
socket.close();
