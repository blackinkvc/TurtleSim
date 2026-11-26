// 通过 Chrome DevTools Protocol 截取页面帧序列，供归档视频使用。
// 用法：node tools/capture_preview.mjs <outDir> <frames> <intervalMs>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const outDir = process.argv[2] ?? 'tools/out/frames';
const frameCount = Number(process.argv[3] ?? 120);
const intervalMs = Number(process.argv[4] ?? 110);

mkdirSync(outDir, { recursive: true });

const tabs = await (await fetch('http://127.0.0.1:9222/json/list')).json();
const page = tabs.find((tab) => tab.type === 'page' && tab.url.includes('5173'));
if (!page) {
  throw new Error('未找到 5173 页面，请确认 Chrome 已带 --remote-debugging-port=9222 启动');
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

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', {
  width: 1280,
  height: 800,
  deviceScaleFactor: 1,
  mobile: false,
});

// 等待 3D 场景首帧与动画稳定
await new Promise((resolve) => setTimeout(resolve, 2500));

for (let index = 0; index < frameCount; index += 1) {
  const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const name = `frame-${String(index).padStart(4, '0')}.png`;
  writeFileSync(join(outDir, name), Buffer.from(data, 'base64'));
  if (index + 1 < frameCount) {
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

socket.close();
console.log(`captured ${frameCount} frames -> ${outDir}`);
