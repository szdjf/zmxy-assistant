// 通用截图：node design/shot.mjs <url> <out.png> [viewportW] [viewportH] [full:1]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const [, , URL = 'http://127.0.0.1:8765/', OUT = 'design/shot.png', W = '390', H = '844', FULL = '0'] = process.argv;
const PORT = 9446, prof = 'C:/Users/lenovo/AppData/Local/zmxy-shot-tmp';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const child = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, '--window-size=' + W + ',' + H, 'about:blank'], { detached: true, stdio: 'ignore', windowsHide: true });
child.unref();
let list = null;
for (let i = 0; i < 40; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/list`); list = await r.json(); if (list.some(t => t.type === 'page')) break; } catch (e) {} await sleep(300); }
const page = list.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Emulation.setDeviceMetricsOverride', { width: Number(W), height: Number(H), deviceScaleFactor: 2, mobile: true });
await send('Page.enable');
await send('Page.navigate', { url: URL });
await sleep(4200);
if (FULL === '1') {
  const m = await send('Page.getLayoutMetrics');
  const h = Math.min(Math.ceil(m.result?.cssContentSize?.height || Number(H)), 3000);
  await send('Emulation.setDeviceMetricsOverride', { width: Number(W), height: h, deviceScaleFactor: 1, mobile: true });
  await sleep(400);
}
const cap = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(OUT, Buffer.from(cap.result.data, 'base64'));
console.log('SHOT_OK', OUT, fs.statSync(OUT).size);
try { ws.close(); } catch (e) {}
try { process.kill(child.pid); } catch (e) {}
process.exit(0);
