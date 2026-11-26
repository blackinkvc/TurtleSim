// 每轮截图留档：生态箱（三物种）与图鉴首屏，按时间戳落盘到 docs/media/rounds/。
// 用法：node tools/capture_round.mjs <轮次标签>
import { mkdirSync, writeFileSync } from 'node:fs';

const label = process.argv[2] ?? 'round';
const stamp = new Date()
  .toLocaleString('sv-SE', { hour12: false })
  .replace(' ', '-')
  .replace(/:/g, '');
const dir = `docs/media/rounds/${stamp}-${label}`;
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

async function shot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  writeFileSync(`${dir}/${name}.png`, Buffer.from(data, 'base64'));
  console.log(`${dir}/${name}.png`);
}

async function fullShot(name) {
  const metrics = await send('Page.getLayoutMetrics');
  const size = metrics.cssContentSize ?? metrics.contentSize;
  const { data } = await send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    captureBeyondViewport: true,
    clip: {
      x: 0,
      y: 0,
      width: size.width,
      height: Math.min(size.height, 2400),
      scale: 1,
    },
  });
  writeFileSync(`${dir}/${name}.png`, Buffer.from(data, 'base64'));
  console.log(`${dir}/${name}.png`);
}

async function openTab(label) {
  await evaluate(
    `[...document.querySelectorAll('button.tab')].find((b) => b.textContent.includes('${label}')).click()`,
  );
  await evaluate(
    `(() => { const el = document.querySelector('.layout'); if (el) el.scrollTop = 0; return el ? el.scrollTop : -1; })()`,
  );
  await new Promise((resolve) => setTimeout(resolve, 1200));
}

async function setKit(label) {
  await evaluate(
    `[...document.querySelectorAll('.kit-switch button')].find((b) => b.textContent.includes('${label}')).click()`,
  );
  await new Promise((resolve) => setTimeout(resolve, 2600));
}

async function setFocus(label) {
  await evaluate(
    `[...document.querySelectorAll('.focus-switch button')].find((b) => b.textContent.includes('${label}')).click()`,
  );
  await new Promise((resolve) => setTimeout(resolve, 1600));
}

async function openCodex() {
  await openTab('图鉴');
  await new Promise((resolve) => setTimeout(resolve, 2200));
}

async function codexSpecies(name) {
  await openCodex();
  await evaluate(
    `[...document.querySelectorAll('.codex-row')].find((row) => row.textContent.includes('${name}'))?.click()`,
  );
  await new Promise((resolve) => setTimeout(resolve, 1800));
}

async function pickSpecies(name) {
  await codexSpecies(name);
  await evaluate(`document.querySelector('.codex-sheet-foot button')?.click()`);
  await new Promise((resolve) => setTimeout(resolve, 3200));
}

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', {
  width: 1280,
  height: 800,
  deviceScaleFactor: 1,
  mobile: false,
});
await send('Page.navigate', { url: 'http://localhost:5173/' });
await new Promise((resolve) => setTimeout(resolve, 6000));

await shot('terrarium-mauremys');
await setFocus('特写');
await shot('terrarium-closeup');
await setFocus('全景');
await setKit('雨林');
await shot('terrarium-rainforest');
await setKit('沼泽');
await shot('terrarium-marsh');
await setKit('沙漠');
await shot('terrarium-desert');
await setKit('溪流');
await shot('terrarium-stream');
await setKit('保育');
await shot('terrarium-nursery');
await setKit('水龟');

// 摆放三件装饰，记录布局效果
for (const label of ['晒石', '沉木', '水草']) {
  await evaluate(
    `[...document.querySelectorAll('.decor-row button')].find((b) => b.textContent.includes('${label}'))?.click()`,
  );
  await new Promise((resolve) => setTimeout(resolve, 600));
}
await shot('terrarium-decor');

// 环境面板：滚动到适配度与设备区域
await evaluate(`(() => {
  const panel = document.querySelector('.panel');
  if (panel) panel.scrollTop = 430;
  return panel ? panel.scrollTop : -1;
})()`);
await new Promise((resolve) => setTimeout(resolve, 700));
await shot('terrarium-environment');

await openTab('经营');
await shot('market');
const marketNote = await evaluate(
  `document.querySelector('.market .note')?.textContent ?? document.querySelector('.market h2')?.textContent ?? ''`,
);
console.log('market:', marketNote);
await openTab('基因');
await shot('genetics');
await fullShot('genetics-full');
await evaluate(
  `(() => { const el = document.querySelector('.layout'); if (el) el.scrollTop = 620; return el ? el.scrollTop : -1; })()`,
);
await new Promise((resolve) => setTimeout(resolve, 500));
await shot('genetics-lower');
const geneticsNote = await evaluate(
  `document.querySelector('.genetics .note')?.textContent ?? document.querySelector('.genetics h2')?.textContent ?? ''`,
);
console.log('genetics:', geneticsNote);
await openCodex();
await shot('codex');

// 图鉴：代表物种的四阶段标本台，核对壳形、四肢与体长比例
const codexWatch = [
  ['中华草龟', 'mauremys'],
  ['黄缘闭壳龟', 'cuora'],
  ['红耳龟', 'trachemys'],
  ['大鳄龟', 'macrochelys'],
  ['苏卡达陆龟', 'sulcata'],
  ['辐射陆龟', 'radiata'],
  ['绿海龟', 'mydas'],
  ['棱皮龟', 'dermochelys'],
  ['中华鳖', 'pelodiscus'],
  ['始祖龟', 'archelon'],
];
for (const [name, key] of codexWatch) {
  await codexSpecies(name);
  await shot(`codex-${key}`);
  const sizes = await evaluate(
    `[...document.querySelectorAll('.codex-stage-chip strong')].map((n) => n.textContent).join(' / ')`,
  );
  console.log(`codex ${key}:`, sizes);
}

await openTab('演化图谱');
await shot('evolution');
await fullShot('evolution-full');
await openTab('现实手账');
await shot('real-journal');
await fullShot('real-journal-full');
await openTab('保护');
await shot('protection');
await fullShot('protection-full');

await pickSpecies('黄缘闭壳龟');
await shot('terrarium-cuora');
await pickSpecies('红耳龟');
await shot('terrarium-trachemys');
await pickSpecies('中华草龟');
await shot('terrarium-mauremys-final');

const perf = await evaluate(`(() => {
  const strong = document.querySelectorAll('.perf-hud strong');
  return JSON.stringify({
    fps: Number(strong[0]?.textContent ?? 0),
    draws: Number(strong[1]?.textContent ?? 0),
    tris: Number((strong[2]?.textContent ?? '0').replace(/,/g, '')),
    quality: document.querySelector('.quality select')?.value ?? '?'
  });
})()`);
console.log('perf:', perf);
console.log(`round saved -> ${dir}`);
socket.close();
