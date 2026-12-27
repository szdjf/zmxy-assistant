// Service Worker：记录游戏 iframe 的 (tabId, frameId)，为控制面板路由指令
const gameFrames = new Map(); // key `${tabId}:${frameId}` -> { tabId, frameId, url, ts }

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'BRIDGE_HELLO' && sender.tab) {
    const key = `${sender.tab.id}:${sender.frameId || 0}`;
    gameFrames.set(key, { tabId: sender.tab.id, frameId: sender.frameId || 0, url: msg.url || '', ts: Date.now(), ready: !!msg.ready });
    sendResponse({ ok: true });
    return true;
  }

  if (msg.type === 'ROUTE_CMD') {
    routeCmd(msg).then(sendResponse).catch(e => sendResponse({ ok: false, msg: String(e) }));
    return true;
  }

  if (msg.type === 'OPEN_BIG_PANEL') {
    chrome.tabs.create({ url: chrome.runtime.getURL('popup.html?big=1') });
    sendResponse({ ok: true });
    return true;
  }
});

async function discoverFrames() {
  const tabs = await chrome.tabs.query({});
  for (const t of tabs) {
    if (!t.url || !/4399\.com|3304399\.net/.test(t.url)) continue;
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: t.id, allFrames: true },
        world: 'ISOLATED',
        func: () => ({ href: location.href, hasBridge: !!window.__ZM_BRIDGE__ }),
      });
      for (const r of results || []) {
        const href = r && r.result && r.result.href || '';
        if (/client-zmxyol/.test(href)) {
          const key = `${t.id}:${r.frameId || 0}`;
          gameFrames.set(key, { tabId: t.id, frameId: r.frameId || 0, url: href, ts: Date.now(), ready: !!(r.result && r.result.hasBridge) });
        }
      }
    } catch (e) {
      // 退路：对顶层尝试 BRIDGE_PING
      try { await chrome.tabs.sendMessage(t.id, { type: 'BRIDGE_PING' }); } catch (e2) {}
    }
  }
  await new Promise(r => setTimeout(r, 300));
}

async function routeCmd(msg) {
  const action = msg.action;
  if (action === 'discover') {
    await discoverFrames();
    return { ok: true, frames: [...gameFrames.values()].filter(f => /client-zmxyol/.test(f.url)) };
  }

  // 清理已关闭的标签页
  const alive = [];
  for (const [key, f] of [...gameFrames.entries()]) {
    try { await chrome.tabs.get(f.tabId); alive.push([key, f]); } catch (e) { gameFrames.delete(key); }
  }

  let candidates = alive.map(([, f]) => f).filter(f => /client-zmxyol/.test(f.url));
  if (!candidates.length) {
    await discoverFrames();
    candidates = [...gameFrames.values()].filter(f => /client-zmxyol/.test(f.url));
  }
  if (!candidates.length) {
    return { ok: false, msg: '未检测到造梦无双游戏页面，请先在 Chrome 打开 4399 造梦无双并进入主城' };
  }
  // 优先最近活跃的 frame
  candidates.sort((a, b) => (b.ts || 0) - (a.ts || 0));

  let lastErr = null;
  for (const f of candidates) {
    try {
      const res = await chrome.tabs.sendMessage(f.tabId, {
        type: 'BRIDGE_CMD',
        action,
        moduleId: msg.moduleId,
        opts: msg.opts,
      }, { frameId: f.frameId });
      if (res !== undefined) return res;
    } catch (e) { lastErr = String(e && e.message || e); }
  }
  return { ok: false, msg: '游戏 iframe 尚未就绪' + (lastErr ? '：' + lastErr.slice(0, 120) : '') };
}
