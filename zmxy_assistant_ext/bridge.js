// 内容脚本（隔离世界）：运行在游戏 iframe 内，负责注入主世界引擎并把状态/指令与插件后台桥接
(() => {
  if (window.__ZM_BRIDGE__) return;
  window.__ZM_BRIDGE__ = true;

  const MAX_LOGS = 200;
  let pendingLogs = [];
  let logFlushTimer = null;
  let statusTimer = null;
  let lastStatus = null;
  let lastState = null;
  let cmdSeq = 0;
  const cmdWaiters = new Map();
  let autoResumedOnce = false;
  let autoResumeReadySeen = false;

  function postCmd(action, payload, timeoutMs = 8000) {
    return new Promise(resolve => {
      const cid = 'c' + Date.now() + '_' + (++cmdSeq);
      const timer = setTimeout(() => { cmdWaiters.delete(cid); resolve({ ok: false, msg: '游戏内引擎无响应（可能尚未加载完成）' }); }, timeoutMs);
      cmdWaiters.set(cid, result => { clearTimeout(timer); resolve(result); });
      window.postMessage({ __zmExtCmd: true, cid, action, ...(payload || {}) }, '*');
    });
  }

  // ---------- 注入主世界引擎 ----------
  function injectBundle() {
    if (document.querySelector('script[data-zm-bundle]')) return;
    const s = document.createElement('script');
    s.src = chrome.runtime.getURL('inject/bot_bundle.js');
    s.dataset.zmBundle = '1';
    s.onload = () => { try { s.remove(); } catch (e) {} };
    (document.head || document.documentElement).appendChild(s);
  }

  // ---------- 接收主世界消息 ----------
  window.addEventListener('message', e => {
    const d = e.data;
    if (!d || typeof d !== 'object') return;

    if (d.__zmExtCmdResp && cmdWaiters.has(d.__zmExtCmdResp)) {
      const cb = cmdWaiters.get(d.__zmExtCmdResp);
      cmdWaiters.delete(d.__zmExtCmdResp);
      cb(d.result);
      return;
    }

    if (!d.__zmExtEvt) return;
    if (d.__zmExtEvt === 'log') {
      const line = String((d.data && d.data.line) || '').slice(0, 300);
      if (line) {
        pendingLogs.push(line);
        if (!logFlushTimer) logFlushTimer = setTimeout(flushLogs, 800);
      }
      return;
    }
    if (d.__zmExtEvt === 'status') {
      lastStatus = d.data;
      if (!statusTimer) {
        statusTimer = setTimeout(() => {
          statusTimer = null;
          if (lastStatus) chrome.storage.local.set({ botStatus: lastStatus }).catch(() => {});
        }, 600);
      }
      return;
    }
    if (d.__zmExtEvt === 'state') {
      lastState = d.data || {};
      chrome.storage.local.set({ botState: lastState }).catch(() => {});
      return;
    }
    if (d.__zmExtEvt === 'ready') {
      chrome.storage.local.set({ botEngineReady: true, botEngineVersion: (d.data && d.data.version) || '', botState: { state: 'idle' } }).catch(() => {});
      chrome.runtime.sendMessage({ type: 'BRIDGE_HELLO', url: location.href, ready: true }).catch(() => {});
      return;
    }
    if (d.__zmExtEvt === 'auto_resume_save') {
      const info = d.data || {};
      chrome.storage.local.set({ botAutoResume: { active: true, ts: Date.now(), moduleId: info.moduleId || 'linglong', opts: info.opts || null } }).catch(() => {});
      return;
    }
    if (d.__zmExtEvt === 'auto_resume_clear') {
      chrome.storage.local.set({ botAutoResume: { active: false } }).catch(() => {});
      return;
    }
    if (d.__zmExtEvt === 'ended') {
      chrome.storage.local.set({ botAutoResume: { active: false }, botLastEnd: Object.assign({ ts: Date.now() }, d.data || {}) }).catch(() => {});
      return;
    }
    if (d.__zmExtEvt === 'auto_resume_ready') {
      if (autoResumeReadySeen) return;
      autoResumeReadySeen = true;
      chrome.storage.local.get(['botAutoResume']).then(({ botAutoResume }) => {
        if (!botAutoResume || !botAutoResume.active) return;
        if (Date.now() - (botAutoResume.ts || 0) > 30 * 60 * 1000) return;
        if (autoResumedOnce) return;
        autoResumedOnce = true;
        const opts = Object.assign({}, botAutoResume.opts || {}, { resumeOnly: true });
        postCmd('start', { moduleId: botAutoResume.moduleId || 'linglong', opts }).then(res => {
          flushLogs();
          if (res && res.ok) pendingLogs.push(`[${new Date().toLocaleTimeString('zh-CN', { hour12: false })}] [插件] 检测到重载前的自动通关任务，已自动续跑`);
        });
      }).catch(() => {});
    }
  });

  function flushLogs() {
    logFlushTimer = null;
    if (!pendingLogs.length) return;
    const batch = pendingLogs.splice(0, pendingLogs.length);
    chrome.storage.local.get(['botLogs']).then(({ botLogs }) => {
      const arr = Array.isArray(botLogs) ? botLogs : [];
      const merged = arr.concat(batch);
      while (merged.length > MAX_LOGS) merged.shift();
      chrome.storage.local.set({ botLogs: merged }).catch(() => {});
    }).catch(() => {});
  }

  // ---------- 接收插件后台/控制面板指令 ----------
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'BRIDGE_PING') {
      sendResponse({ ok: true, isGameBridge: true, url: location.href });
      return true;
    }
    if (msg.type === 'BRIDGE_CMD') {
      postCmd(msg.action, { moduleId: msg.moduleId, opts: msg.opts }, msg.action === 'status' ? 6000 : 9000).then(sendResponse);
      return true;
    }
  });

  injectBundle();
  chrome.runtime.sendMessage({ type: 'BRIDGE_HELLO', url: location.href, ready: false }).catch(() => {});
})();
