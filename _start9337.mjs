// 静默启动 9337 前台 Chrome（不抢窗口焦点/键鼠），并加载本地插件
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = 9337;
const CHROME_EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const FG_PROFILE = 'C:/Users/lenovo/AppData/Local/zmxy-watch-profile';
const GAME_URL = 'https://www.4399.com/flash/210650.htm';
const EXT_DIR = path.join(DIR, 'zmxy_assistant_ext');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fetchJson = async url => { try { const r = await fetch(url); return r.ok ? await r.json() : null; } catch { return null; } };

async function wsCall(wsUrl, method, params = {}) {
  return new Promise(resolve => {
    const ws = new WebSocket(wsUrl);
    const timer = setTimeout(() => { try { ws.close(); } catch {} resolve(null); }, 8000);
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method, params }));
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id === 1) { clearTimeout(timer); try { ws.close(); } catch {} resolve(m.result || null); } };
    ws.onerror = () => { clearTimeout(timer); resolve(null); };
  });
}

let v = await fetchJson(`http://127.0.0.1:${PORT}/json/version`);
if (!v) {
  const args = [
    '--headless=new',
    '--mute-audio',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${FG_PROFILE}`,
    '--profile-directory=Default',
    '--no-first-run', '--no-default-browser-check',
    '--disable-blink-features=AutomationControlled',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--disable-features=IntensiveWakeUpThrottling,CalculateNativeWinOcclusion',
    '--enable-unsafe-extension-debugging',
    '--window-size=1280,860', '--window-position=-32000,-32000',
    '--no-sandbox', GAME_URL,
  ];
  if (!args.includes('--headless=new')) throw new Error('REFUSE: 9337 必须以 --headless=new 启动，禁止任何可见窗口');
  const child = spawn(CHROME_EXE, args, { detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
  for (let i = 0; i < 60; i++) {
    v = await fetchJson(`http://127.0.0.1:${PORT}/json/version`);
    if (v && v.webSocketDebuggerUrl) break;
    await sleep(500);
  }
}
if (!v) { console.log('CDP_START_FAILED'); process.exit(1); }
console.log('CDP_OK', v.Browser || '');
if (process.argv.includes('--reload-ext')) {
  const r = await wsCall(v.webSocketDebuggerUrl, 'Extensions.loadUnpacked', { path: EXT_DIR });
  console.log('EXT_LOAD', JSON.stringify(r));
}
const list = (await fetchJson(`http://127.0.0.1:${PORT}/json/list`)) || [];
console.log('TARGETS', list.map(t => `${t.type}:${(t.url || '').slice(0, 80)}`).join(' | '));
