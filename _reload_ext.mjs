// 重新加载插件到 9337 无头 Chrome（确保使用项目目录里的最新 zmxy_assistant_ext），并刷新游戏页
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DIR = path.dirname(fileURLToPath(import.meta.url));
const EXT = path.join(DIR, 'zmxy_assistant_ext').replace(/\\/g, '/');
const PORT = Number(process.env.HL_PORT || 9337);

const v = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
const ws = new WebSocket(v.webSocketDebuggerUrl);
await new Promise(r => { ws.onopen = r; });
const res = await new Promise(resolve => {
  ws.send(JSON.stringify({ id: 1, method: 'Extensions.loadUnpacked', params: { path: EXT } }));
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id === 1) resolve(m); };
});
console.log('EXT:', JSON.stringify(res.result || res.error), EXT);
ws.close();
const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = list.find(t => t.type === 'page');
const pw = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => { pw.onopen = r; });
pw.send(JSON.stringify({ id: 1, method: 'Page.navigate', params: { url: 'https://www.4399.com/flash/210650.htm' } }));
await new Promise(r => setTimeout(r, 14000));
console.log('PAGE_RELOADED');
pw.close();
process.exit(0);
