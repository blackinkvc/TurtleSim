// P5 真实 Tauri WebView 验收：手账录入 / 连续记录 / 照片 / 导出 / 执照考试 / 图谱。
// 用法：node tools/e2e_p5.mjs（需 Tauri dev 以 --remote-debugging-port=9223 启动）
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const DEVTOOLS = 'http://127.0.0.1:9223';
const OUT = path.join('docs', 'media', 'rounds', `${new Date().toISOString().slice(0, 10)}-p5-live`);
mkdirSync(OUT, { recursive: true });

const tabs = await (await fetch(`${DEVTOOLS}/json/list`)).json();
const page = tabs.find((tab) => tab.type === 'page' && tab.url.includes('5173'));
if (!page) throw new Error('未找到 5173 页面，请确认 Tauri dev 带调试端口启动');

const socket = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map();
let messageId = 0;
const errors = [];

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = (messageId += 1);
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.method === 'Runtime.exceptionThrown') {
    errors.push(message.params?.exceptionDetails?.text ?? 'runtime exception');
  }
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

await send('Runtime.enable');
await send('Page.enable');
await send('DOM.enable');

async function js(expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  }
  return result.result.value;
}

async function waitFor(expression, label, timeout = 12000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await js(expression)) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`等待超时：${label}`);
}

async function shot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(data, 'base64'));
}

async function openTab(label) {
  await js(
    `[...document.querySelectorAll('button.tab')].find((b) => b.textContent.includes(${JSON.stringify(label)})).click()`,
  );
  await js(`(() => { const el = document.querySelector('.layout'); if (el) el.scrollTop = 0; })()`);
  await new Promise((resolve) => setTimeout(resolve, 700));
}

const SET_FIELD = `
  const setField = (scope, needle, value) => {
    const label = [...scope.querySelectorAll('label')].find((item) => item.textContent.includes(needle));
    if (!label) throw new Error('缺少字段：' + needle);
    const el = label.querySelector('input, select, textarea');
    if (!el) throw new Error('缺少控件：' + needle);
    const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype
      : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
`;

// 只读模式：仅截图并打印当前手账，用于快速核对格式
if (process.argv.includes('--shot')) {
  await openTab('现实手账');
  await shot('journal-format');
  console.log((await js(`document.querySelector('.journal-detail')?.innerText`))?.slice(0, 500));
  socket.close();
  process.exit(0);
}

// 1. 现实手账：录入一只龟
await openTab('现实手账');
await js(`(() => {
  const form = document.querySelector('.journal-form');
  ${SET_FIELD}
  setField(form, '昵称', '小缘');
  setField(form, '购入日期', '2026-11-20');
  setField(form, '价格', '680');
  setField(form, '甲长', '78');
  setField(form, '体重', '96');
  setField(form, '备注', '来自本地繁育者，状态活跃');
  return true;
})()`);

// 照片：在页面内用 canvas 生成一张有效 PNG，再写入 file input
await js(`(async () => {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 240;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#2f4a37';
  ctx.fillRect(0, 0, 320, 240);
  ctx.fillStyle = '#8fb383';
  ctx.beginPath();
  ctx.ellipse(160, 130, 90, 60, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d9c39a';
  ctx.beginPath();
  ctx.arc(220, 95, 26, 0, Math.PI * 2);
  ctx.fill();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const file = new File([blob], 'turtle.png', { type: 'image/png' });
  const input = document.querySelector('.journal-form input[type=file]');
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return input.files.length;
})()`);
try {
  await waitFor(`document.querySelector('.photo-preview') != null`, '照片预览');
} catch (cause) {
  console.log('照片调试：', await js(`document.querySelector('.journal-form input[type=file]')?.files.length`));
  console.log((await js(`document.querySelector('.journal')?.innerText`)).slice(0, 700));
  throw cause;
}

await js(
  `[...document.querySelectorAll('.journal-form button')].find((b) => b.textContent.includes('保存到现实手账')).click()`,
);
await waitFor(`document.querySelector('.pet-list')?.innerText.includes('小缘')`, '手账出现小缘');
await js(`document.querySelector('.pet-row')?.click()`);
await waitFor(`document.querySelector('.log-compose') != null`, '日常记录面板');

// 2. 连续记录：投喂 / 换水 / 两次测量
async function addLog(kind, note, weight, shell) {
  await js(`(() => {
    const scope = document.querySelector('.log-compose');
    ${SET_FIELD}
    setField(scope, '备注', ${JSON.stringify(note)});
    if (${JSON.stringify(weight)} !== '') setField(scope, '本次体重', ${JSON.stringify(weight)});
    if (${JSON.stringify(shell)} !== '') setField(scope, '本次甲长', ${JSON.stringify(shell)});
    return true;
  })()`);
  await new Promise((resolve) => setTimeout(resolve, 200));
  await js(
    `[...document.querySelector('.log-compose').querySelectorAll('button')].find((b) => b.textContent.includes(${JSON.stringify(kind)})).click()`,
  );
  await new Promise((resolve) => setTimeout(resolve, 800));
}

await addLog('投喂', '吃了三片菜叶，晒背 30 分钟', '', '');
await addLog('换水', '换水一半，水温 26℃', '', '');
await addLog('测量', '第一次称重', '97.5', '78.4');
await addLog('测量', '第二次称重', '99.2', '79.0');

const timelineCount = await js(`document.querySelectorAll('.log-timeline li').length`);
if (timelineCount < 4) throw new Error(`时间线记录不足：${timelineCount}`);
const chartCount = await js(`document.querySelectorAll('.mini-chart svg').length`);
if (chartCount < 2) throw new Error(`体重/甲长曲线未生成：${chartCount}`);
await shot('journal-live');

// 3. 导出备份并校验
await js(
  `[...document.querySelectorAll('button.chip-action')].find((b) => b.textContent.includes('导出备份')).click()`,
);
await waitFor(`document.querySelector('.save-meta') != null`, '导出路径');
const backupPath = (await js(`document.querySelector('.save-meta').innerText`))
  .replace('最近备份：', '')
  .trim();
if (!existsSync(backupPath)) throw new Error(`备份文件不存在：${backupPath}`);
const backup = readFileSync(backupPath, 'utf8');
if (!backup.includes('小缘') || !backup.includes('data:image/')) {
  throw new Error('备份内容缺少龟或照片数据');
}

// 4. 执照考试全对
await openTab('保护');
await js(
  `[...document.querySelectorAll('button')].find((b) => b.textContent.includes('开始执照考试')).click()`,
);
await waitFor(`document.querySelectorAll('.exam-list > li').length > 0`, '考试题目');
const answers = [1, 2, 1, 1, 2, 1, 1, 1, 1, 1, 1, 1];
await js(`(() => {
  const answers = ${JSON.stringify(answers)};
  const items = [...document.querySelectorAll('.exam-list > li')];
  if (items.length !== answers.length) throw new Error('题库题数异常：' + items.length);
  items.forEach((item, index) => item.querySelectorAll('.exam-options button')[answers[index]].click());
  return items.length;
})()`);
await new Promise((resolve) => setTimeout(resolve, 400));
await js(
  `[...document.querySelectorAll('.exam-actions button')].find((b) => b.textContent.includes('交卷')).click()`,
);
await waitFor(`document.querySelector('.exam-head span')?.innerText.includes('通过')`, '考试通过');
const examText = await js(`document.querySelector('.exam-head span').innerText`);
const licenseText = await js(`document.querySelector('.keeper-license .level-head strong').innerText`);
if (!licenseText.includes('Lv.1')) throw new Error(`执照未升级：${licenseText}`);
await shot('protection-live');

// 5. 演化图谱与图鉴
await openTab('演化图谱');
const chips = await js(`document.querySelectorAll('.evo-chip').length`);
if (chips < 40) throw new Error(`演化图谱物种不足：${chips}`);
await shot('evolution-live');

await openTab('物种图鉴');
const codexCards = await js(`document.querySelectorAll('.codex-grid > *').length`);
const intros = await js(`document.querySelectorAll('.codex-intro').length`);
if (intros === 0) throw new Error('科普卡没有介绍文字');
await shot('codex-live');

const report = {
  timelineCount,
  chartCount,
  backupPath,
  backupBytes: backup.length,
  examText,
  licenseText,
  chips,
  codexCards,
  intros,
  errors,
};
writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log('P5 LIVE E2E OK');
console.log(JSON.stringify(report, null, 2));
socket.close();
