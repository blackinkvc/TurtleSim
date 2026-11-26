// 帧率验收：在 1920x1080 低画质下连续采样 10 分钟，输出统计报告。
// 用法：node tools/acceptance.mjs [秒数] [间隔秒]
import { mkdirSync, writeFileSync } from 'node:fs';

const totalSeconds = Number(process.argv[2] ?? 600);
const stepSeconds = Number(process.argv[3] ?? 5);
const outDir = 'docs/acceptance';
mkdirSync(outDir, { recursive: true });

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

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', {
  width: 1920,
  height: 1080,
  deviceScaleFactor: 1,
  mobile: false,
});
await send('Page.navigate', { url: 'http://localhost:5173/' });
await new Promise((resolve) => setTimeout(resolve, 6000));

// 切到低画质档
await evaluate(`(() => {
  const select = document.querySelector('.quality select');
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
  setter.call(select, 'low');
  select.dispatchEvent(new Event('change', { bubbles: true }));
  return select.value;
})()`);
await new Promise((resolve) => setTimeout(resolve, 2500));

// 可选：切到指定生态箱套件（水龟 / 雨林）
const kit = process.argv[4] ?? '水龟';
const kitSwitched = await evaluate(`(() => {
  const button = [...document.querySelectorAll('.kit-switch button')].find((b) => b.textContent.includes(${JSON.stringify(kit)}));
  if (!button) return false;
  button.click();
  return true;
})()`);
await new Promise((resolve) => setTimeout(resolve, 2500));
console.log(`kit=${kit} switched=${kitSwitched}`);

const samples = [];
const startedAt = Date.now();
const sampleCount = Math.floor(totalSeconds / stepSeconds);

for (let index = 0; index < sampleCount; index += 1) {
  const raw = await evaluate(`(() => {
    const strong = document.querySelectorAll('.perf-hud strong');
    return JSON.stringify({
      fps: Number(strong[0]?.textContent ?? 0),
      draws: Number(strong[1]?.textContent ?? 0),
      tris: Number((strong[2]?.textContent ?? '0').replace(/,/g, '')),
      quality: document.querySelector('.quality select')?.value ?? '?'
    });
  })()`);
  const sample = JSON.parse(raw);
  samples.push({ at: index * stepSeconds, ...sample });

  // 每分钟点一次投喂，覆盖进食动画分支
  if (index > 0 && index % 12 === 0) {
    await evaluate(`[...document.querySelectorAll('button.food')].at(-1)?.click()`);
  }

  if (index % 12 === 0) {
    console.log(`t=${index * stepSeconds}s fps=${sample.fps} draws=${sample.draws} tris=${sample.tris}`);
  }
  await new Promise((resolve) => setTimeout(resolve, stepSeconds * 1000));
}

socket.close();

const elapsed = (Date.now() - startedAt) / 1000;
const fpsValues = samples.map((item) => item.fps).filter((value) => value > 0);
const sorted = [...fpsValues].sort((a, b) => a - b);
const avg = fpsValues.reduce((sum, value) => sum + value, 0) / (fpsValues.length || 1);
const p5 = sorted[Math.floor(sorted.length * 0.05)] ?? 0;
const min = sorted[0] ?? 0;

const report = {
  viewport: '1920x1080',
  quality: 'low',
  kit,
  plannedSeconds: totalSeconds,
  elapsedSeconds: Math.round(elapsed),
  samples: samples.length,
  qualityValues: [...new Set(samples.map((item) => item.quality))],
  fps: { min, p5, avg: Math.round(avg * 10) / 10, max: sorted.at(-1) ?? 0 },
  verdict:
    samples.length === 0 || samples.some((item) => item.quality !== 'low')
      ? 'invalid-quality'
      : min >= 60
        ? 'pass-60'
        : min >= 45
          ? 'pass-low-end'
          : 'fail',
  series: samples,
};

const KIT_SLUG = {
  水龟: '',
  雨林: '-rainforest',
  沼泽: '-marsh',
  沙漠: '-desert',
  溪流: '-stream',
  保育: '-nursery',
};
const suffix = KIT_SLUG[kit] ?? '-kit';
writeFileSync(
  `${outDir}/acceptance-report${suffix}.json`,
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify({ ...report, series: undefined }, null, 2));
