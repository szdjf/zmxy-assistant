// 调用 Kimi（magpie HTTP 直连 intern-inkstone/kimi-k3.1-pro，流式）产出可爱风控制台设计稿
// 用法：node design/kimi_call.mjs   → 写 design/kimi-r2.md（正文）与 design/kimi-r2.reasoning.txt
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const spec = fs.readFileSync(path.join(DIR, 'spec.md'), 'utf8');
const img1 = fs.readFileSync(path.join(DIR, 'current-390.png')).toString('base64');
const img2 = fs.readFileSync('E:/壁纸/小嫂嫂1.png').toString('base64');

const prompt = `你是资深前端设计师，擅长把工具型页面做得又可爱又好用。用户要做一个叫「小梦宝」的手机 App 控制台（可爱风），给一个游戏协议自动化执行器当遥控器。

下面附了完整设计规格（spec.md），以及两张参考图：
- 第一张 current-390.png 是现状（深色工程师风，用户不喜欢，要彻底换成可爱风），只用来了解信息结构，不要沿用它的视觉；
- 第二张是用户喜欢的可爱氛围参考（柔白粉彩、软萌、干净）。

请按 spec 的硬约束产出第一版完整 index.html：单文件、内联 CSS/JS、无外部依赖（不联网）、手机竖屏 390×844 优先、内置 mock 数据（包含 20+ 模块、运行中状态、日志滚动、结果 toast 等）。
审美和设计决策以你为准，我不干预你的审美。输出格式：先 3~5 条设计思路，然后用一个 html 代码块（三个反引号加 html）给出完整 index.html。

===== spec.md =====
${spec}`;

const body = {
  model: (process.env.KIMI_MODEL || 'group/kimi'),
  messages: [
    { role: 'system', content: '你是资深前端设计师，直接给出可落地的完整代码。' },
    { role: 'user', content: [
      { type: 'text', text: prompt },
      { type: 'image_url', image_url: { url: 'data:image/png;base64,' + img1 } },
      { type: 'image_url', image_url: { url: 'data:image/png;base64,' + img2 } },
    ] },
  ],
  temperature: 1,
  max_tokens: 32000,
  stream: true,
};

const t0 = Date.now();
console.log('[kimi] request start', new Date().toISOString());
const res = await fetch('http://127.0.0.1:3425/v1/chat/completions', {
  method: 'POST',
  headers: { 'Authorization': 'Bearer magpie', 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
console.log('[kimi] http', res.status, res.statusText);
if (!res.ok) {
  const txt = await res.text();
  console.log('[kimi] ERR body:', txt.slice(0, 1000));
  process.exit(1);
}

const reader = res.body.getReader();
const dec = new TextDecoder();
let buf = '', content = '', reasoning = '';
for (;;) {
  const { done, value } = await reader.read();
  if (done) break;
  buf += dec.decode(value, { stream: true });
  let idx;
  while ((idx = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (!line.startsWith('data:')) continue;
    const dat = line.slice(5).trim();
    if (!dat || dat === '[DONE]') continue;
    try {
      const j = JSON.parse(dat);
      const d = j.choices && j.choices[0] && j.choices[0].delta;
      if (d) { if (d.content) content += d.content; if (d.reasoning_content) reasoning += d.reasoning_content; }
      if (j.error) console.log('[kimi] stream error', JSON.stringify(j.error).slice(0, 400));
    } catch (e) {}
  }
}
console.log('[kimi] done in', ((Date.now() - t0) / 1000).toFixed(1) + 's; content=' + content.length + ' reasoning=' + reasoning.length);
fs.writeFileSync(path.join(DIR, 'kimi-r2.md'), content, 'utf8');
fs.writeFileSync(path.join(DIR, 'kimi-r2.reasoning.txt'), reasoning, 'utf8');
