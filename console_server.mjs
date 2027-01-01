// 手机控制台执行器：本地 HTTP(:8765) <-> CDP(:9337 无头 Chrome 游戏页里的 __ZM_ENGINE__)
// 启动：node console_server.mjs   （或 _bg.mjs 后台运行）
// 环境变量：ZM_PORT(默认 8765) / HL_PORT(CDP 端口, 默认 9337) / ZM_TOKEN(可选，简单鉴权)
import http from 'node:http';
import dgram from 'node:dgram';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.join(DIR, 'console_app');
const PORT = Number(process.env.ZM_PORT || 8765);
const CDP_PORT = Number(process.env.HL_PORT || 9337);
const TOKEN = process.env.ZM_TOKEN || '';

// ---------------------------------------------------------------- CDP 连接（常驻 + 自动重连）
let ws = null, wsConn = null, msgSeq = 0;
const pending = new Map();
let targetInfo = { url: '', id: '' };

function resetConn(err) {
  const w = ws; ws = null;
  for (const [, p] of pending) { clearTimeout(p.timer); try { p.reject(err || new Error('CDP 连接断开')); } catch (e) {} }
  pending.clear();
  try { if (w) w.close(); } catch (e) {}
}

async function findGameTarget() {
  const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`, { signal: AbortSignal.timeout(3500) });
  const list = await r.json();
  return list.find(t => t.type === 'iframe' && (t.url || '').includes('client-zmxyol')) || null;
}

function ensureConn() {
  if (ws && ws.readyState === 1) return Promise.resolve(ws);
  if (wsConn) return wsConn;
  wsConn = (async () => {
    const t = await findGameTarget();
    if (!t) throw new Error('未找到游戏页面（9337 无头实例未启动，或游戏 iframe 尚未加载）');
    const w = new WebSocket(t.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      const tm = setTimeout(() => rej(new Error('连接游戏页面超时')), 8000);
      w.onopen = () => { clearTimeout(tm); res(); };
      w.onerror = () => { clearTimeout(tm); rej(new Error('连接游戏页面失败')); };
    });
    w.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch (err) { return; }
      if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); clearTimeout(p.timer); p.resolve(m); }
    };
    w.onclose = () => { if (ws === w) resetConn(new Error('游戏页面连接已断开')); };
    ws = w;
    targetInfo = { url: t.url || '', id: t.id || '' };
    return w;
  })();
  wsConn.catch(() => {}).finally(() => { wsConn = null; });
  return wsConn;
}

let queue = Promise.resolve();
function serial(fn) {
  const p = queue.then(fn, fn);
  queue = p.then(() => {}, () => {});
  return p;
}

async function evalGame(expression, timeoutMs = 30000) {
  return serial(async () => {
    const w = await ensureConn();
    const id = ++msgSeq;
    const resp = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('页面执行超时（' + timeoutMs + 'ms）')); }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      try {
        w.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
      } catch (e) { clearTimeout(timer); pending.delete(id); reject(e); }
    });
    const r = resp.result;
    if (r && r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error((d.exception && d.exception.description) || d.text || '页面执行异常');
    }
    return r && r.result ? r.result.value : undefined;
  });
}

// ---------------------------------------------------------------- 页面内桥：缓存引擎发出的日志/结束事件/状态
const BRIDGE_FN = `function(){
  var b = window.__ZM_BRIDGE__;
  if (b && b.v === 1) return b;
  b = window.__ZM_BRIDGE__ = { v: 1, seq: 0, logs: [], last: null, state: 'idle', moduleId: '', startedAt: 0 };
  window.addEventListener('message', function(e){
    var d = e.data; if (!d || !d.__zmExtEvt) return;
    if (d.__zmExtEvt === 'log') {
      b.seq++;
      b.logs.push({ i: b.seq, t: Date.now(), line: (d.data && d.data.line) || '' });
      if (b.logs.length > 600) b.logs.splice(0, b.logs.length - 600);
    } else if (d.__zmExtEvt === 'ended') {
      b.last = { t: Date.now(), data: d.data || {} };
      b.state = 'idle';
    } else if (d.__zmExtEvt === 'state') {
      b.state = (d.data && d.data.state) || 'idle';
    }
  });
  return b;
}`;

const logsExpr = since => `(function(){
  var b = (${BRIDGE_FN})();
  var since = ${Number(since) || 0};
  var out = [];
  for (var i = 0; i < b.logs.length; i++) { if (b.logs[i].i > since) out.push(b.logs[i]); }
  var eng = window.__ZM_ENGINE__;
  return { seq: b.seq, state: b.state, moduleId: b.moduleId, startedAt: b.startedAt, logs: out, last: b.last,
           hasEngine: !!eng, engineVersion: eng ? eng.version : null };
})()`;

const STATUS_EXPR = `(function(){
  var out = { engine: null, scene: '', inCity: false, account: null, sundries: null, modules: null };
  var eng = window.__ZM_ENGINE__;
  if (eng) { out.engine = eng.version; out.modules = eng.modules || null; }
  try {
    var s = cc.director.getRunningScene();
    out.scene = (s && s.name) || '';
    var vis = function(n){ while (n && n !== s) { if (!n.active || n.visible === false) return false; n = n.getParent(); } return true; };
    var cityNames = { btn_town: 1, btn_chapt: 1, btn_stageChallenge: 1 };
    var f = function(n, d){ if (!n || d > 10 || out.inCity) return; if (cityNames[n.name] && vis(n)) { out.inCity = true; return; } (n.children || []).forEach(function(c){ f(c, d + 1); }); };
    f(s, 0);
  } catch (e) {}
  try {
    var r = dataMgr.curRecord;
    if (r) {
      out.account = { name: r.name || '', lv: r.lv || 0, money: r.money || 0, bindMoney: r.bindMoney || 0,
        leagueContribute: r.leagueContribute || 0,
        danqi: (r.danqiBag && r.danqiBag.items || []).length,
        danyuan: (r.danyuanBag && r.danyuanBag.items || []).length };
      out.sundries = r.sundries || null;
    }
  } catch (e) {}
  return out;
})()`;

const runExpr = (id, opts) => `(function(){
  var b = (${BRIDGE_FN})();
  var eng = window.__ZM_ENGINE__;
  if (!eng) return { ok: false, msg: '游戏页面内未找到引擎（请确认 9337 实例已注入脚本并加载完成）' };
  var r = eng.start(${JSON.stringify(String(id))}, ${JSON.stringify(opts || {})});
  if (r && r.ok) { b.moduleId = ${JSON.stringify(String(id))}; b.startedAt = Date.now(); b.last = null; b.state = 'running'; }
  return r;
})()`;

const ctlExpr = action => `(function(){
  var eng = window.__ZM_ENGINE__;
  if (!eng) return { ok: false, msg: '游戏页面内未找到引擎' };
  return eng.${action}();
})()`;

let statusCache = { t: 0, v: null };
async function getStatus() {
  if (statusCache.v && Date.now() - statusCache.t < 2000) return statusCache.v;
  const v = await evalGame(STATUS_EXPR, 15000);
  statusCache = { t: Date.now(), v };
  return v;
}

// ---------------------------------------------------------------- HTTP
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, x-zm-token',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function sendJson(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > 1e6) { reject(new Error('body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const p = u.pathname;

  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return; }

  try {
    if (p === '/api/ping') return sendJson(res, 200, { ok: true, app: 'xiaomengbao', now: Date.now() });

    if (TOKEN && p.startsWith('/api/') && p !== '/api/ping') {
      const tk = req.headers['x-zm-token'] || u.searchParams.get('token') || '';
      if (tk !== TOKEN) return sendJson(res, 401, { ok: false, error: 'unauthorized（需要 token）' });
    }

    if (p === '/api/status') {
      try {
        const st = await getStatus();
        return sendJson(res, 200, { ok: true, now: Date.now(), cdp: { port: CDP_PORT, target: targetInfo }, ...st });
      } catch (e) {
        return sendJson(res, 200, { ok: false, now: Date.now(), error: String((e && e.message) || e) });
      }
    }

    if (p === '/api/logs') {
      const since = Number(u.searchParams.get('since') || 0);
      try {
        const d = await evalGame(logsExpr(since), 15000);
        return sendJson(res, 200, { ok: true, now: Date.now(), ...d });
      } catch (e) {
        return sendJson(res, 200, { ok: false, now: Date.now(), error: String((e && e.message) || e) });
      }
    }

    if (p === '/api/run' && req.method === 'POST') {
      let body = {};
      try { body = JSON.parse((await readBody(req)) || '{}'); } catch (e) { return sendJson(res, 400, { ok: false, msg: '请求体不是合法 JSON' }); }
      const id = String(body.id || '').trim();
      const opts = body.opts && typeof body.opts === 'object' && !Array.isArray(body.opts) ? body.opts : {};
      if (!id) return sendJson(res, 400, { ok: false, msg: '缺少模块 id' });
      try {
        statusCache.t = 0;
        const r = await evalGame(runExpr(id, opts), 20000);
        return sendJson(res, 200, r && typeof r === 'object' ? r : { ok: false, msg: '引擎返回异常' });
      } catch (e) {
        return sendJson(res, 200, { ok: false, msg: String((e && e.message) || e) });
      }
    }

    if (p === '/api/stop' || p === '/api/pause' || p === '/api/resume') {
      const action = p.slice(5);
      try {
        const r = await evalGame(ctlExpr(action), 15000);
        return sendJson(res, 200, r && typeof r === 'object' ? r : { ok: false, msg: '引擎返回异常' });
      } catch (e) {
        return sendJson(res, 200, { ok: false, msg: String((e && e.message) || e) });
      }
    }

    if (p.startsWith('/api/')) return sendJson(res, 404, { ok: false, error: 'not found' });

    // 静态文件
    if (req.method === 'GET' || req.method === 'HEAD') {
      let rel = p === '/' ? '/index.html' : p;
      rel = decodeURIComponent(rel);
      const fp = path.join(APP_DIR, rel);
      if (!fp.startsWith(APP_DIR)) { res.writeHead(403); res.end('forbidden'); return; }
      let st = null;
      try { st = fs.statSync(fp); } catch (e) {}
      if (!st || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('not found'); return; }
      const ext = path.extname(fp).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': rel === '/index.html' || rel === '/sw.js' ? 'no-cache' : 'public, max-age=3600',
        ...CORS,
      });
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(fp).pipe(res);
      return;
    }

    res.writeHead(405); res.end('method not allowed');
  } catch (e) {
    try { sendJson(res, 500, { ok: false, error: String((e && e.message) || e) }); } catch (err) {}
  }
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = [];
  try {
    const ifs = os.networkInterfaces();
    for (const k of Object.keys(ifs)) for (const a of ifs[k] || []) if (a.family === 'IPv4' && !a.internal) ips.push(a.address);
  } catch (e) {}
  console.log('[console] listening on 0.0.0.0:' + PORT);
  console.log('[console] 本机访问: http://127.0.0.1:' + PORT);
  ips.forEach(ip => console.log('[console] 手机访问(同一WiFi): http://' + ip + ':' + PORT));
  console.log('[console] CDP 端口: ' + CDP_PORT + (TOKEN ? ' | token 已启用' : ''));
});

// ---------------------------------------------------------------- UDP 局域网发现（手机 APP 广播找电脑端）
// 手机发 "ZM_DISCOVER" 到 UDP 8765（广播），电脑端回 {"app":"xiaomengbao","port":8765}
const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
udp.on('message', (msg, rinfo) => {
  try {
    const s = msg.toString('utf8', 0, Math.min(msg.length, 64));
    if (s.indexOf('ZM_DISCOVER') !== 0) return;
    const buf = Buffer.from(JSON.stringify({ app: 'xiaomengbao', port: PORT }), 'utf8');
    udp.send(buf, rinfo.port, rinfo.address, () => {});
  } catch (e) {}
});
udp.on('error', e => { console.log('[udp] discovery error: ' + ((e && e.message) || e)); });
udp.bind(PORT, () => {
  try { udp.setBroadcast(true); } catch (e) {}
  console.log('[udp] discovery listening :' + PORT);
});
