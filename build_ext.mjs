// 从实战脚本 linglong_v2.mjs 原样抽取玲珑宝塔引擎，打包成浏览器插件主世界脚本
// 用法：node build_ext.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const SRC = fs.readFileSync(path.join(DIR, 'linglong_v2.mjs'), 'utf8');
const VERSION = '0.6.15';
let SETTLE_TPL_JSON = 'null';
try {
  const tpl = JSON.parse(fs.readFileSync(path.join(DIR, 'proto_settle_tpl.json'), 'utf8'));
  SETTLE_TPL_JSON = JSON.stringify(tpl.params);
} catch (e) { console.warn('WARN: proto_settle_tpl.json 不可用（proto_clear 模块将不可用）：' + e.message); }

// 1. 抽取 SKILL_PRIORITY 常量块
const skStart = SRC.indexOf('const SKILL_PRIORITY = [');
const skEnd = SRC.indexOf('class GameSession');
if (skStart < 0 || skEnd < 0) throw new Error('SKILL_PRIORITY block not found');
const skillPriorityCode = SRC.slice(skStart, skEnd);

// 2. 抽取 INJECT_AGENT ~ autoRun 结束（不含 Node 入口 main）
const bodyStart = SRC.indexOf('const INJECT_AGENT = ');
const mainStart = SRC.indexOf('async function main()');
if (bodyStart < 0 || mainStart < 0) throw new Error('engine block not found');
let engineCode = SRC.slice(bodyStart, mainStart);
// 剔除依赖 Node child_process 的原 recoverSession（后面用页内重载自愈替代）
const recStart = engineCode.indexOf('// 卡死自愈');
const recEnd = engineCode.indexOf('async function isCityScene');
if (recStart < 0 || recEnd < 0 || recEnd <= recStart) throw new Error('recoverSession anchors not found');
engineCode = engineCode.slice(0, recStart) + engineCode.slice(recEnd);
if (engineCode.includes('node:child_process') || engineCode.includes('execFile')) throw new Error('recoverSession strip failed');

const header = `/* 由 build_ext.mjs 自动生成，请勿手改（改规则请改 linglong_v2.mjs 后重新 node build_ext.mjs） */
(function () {
  if (window.__ZM_ENGINE__ && window.__ZM_ENGINE__.version === ${JSON.stringify(VERSION)}) return;
  const PORT = 'EXT直连';
  const rawSleep = ms => new Promise(r => setTimeout(r, ms));
  const stateInfo = { state: 'idle', startedAt: 0, paused: false, opts: null, progress: { cur: 0, total: 0, pct: 0, label: '' } };
  let bootAutoPromise = null;
  const curRunRewards = new Map();

  function emit(evt, data) {
    try { window.postMessage({ __zmExtEvt: evt, data }, '*'); } catch (e) {}
  }

  function log(...a) {
    const msg = a.map(x => (typeof x === 'string' ? x : String(x))).join(' ');
    const line = '[' + new Date().toLocaleTimeString('zh-CN', { hour12: false }) + '] ' + msg;
    try { console.log('[ZM-LL]', msg); } catch (e) {}
    emit('log', { line });
    if (stateInfo.state === 'running') {
      const m = msg.match(new RegExp('(?:进度|第) ?([0-9]+) ?/ ?([0-9]+)'));
      if (m) {
        let cleanLbl = msg;
        const rb = cleanLbl.indexOf(']');
        if (rb >= 0 && rb < 14) cleanLbl = cleanLbl.slice(rb + 1);
        cleanLbl = cleanLbl.split('｜')[0].split('（耗时')[0].slice(0, 48);
        reportProgress(Number(m[1]), Number(m[2]), cleanLbl || ('已完成 ' + m[1] + '/' + m[2]));
      }
    }
  }

  function reportProgress(cur, total, label, pctForce) {
    cur = Math.max(0, Number(cur) || 0);
    total = Math.max(0, Number(total) || 0);
    const pct = typeof pctForce === 'number'
      ? Math.max(0, Math.min(100, Math.round(pctForce)))
      : (total > 0 ? Math.max(0, Math.min(100, Math.round(cur * 100 / total))) : 0);
    stateInfo.progress = { cur: cur, total: total, pct: pct, label: String(label || '').slice(0, 60), indeterminate: total <= 0 };
    emit('progress', stateInfo.progress);
  }

  function shortItemsText(items, maxShow) {
    if (!items || !items.length) return '';
    const lim = maxShow || 3;
    const parts = items.slice(0, lim).map(it => it.name + '×' + it.count);
    if (items.length > lim) parts.push('等' + items.length + '种');
    return parts.join('、');
  }

  // 原版/调试日志专用通道：只写入后台 rawLogs，不刷用户主界面
  function rawLog(msg) {
    try {
      let txt = typeof msg === 'string' ? msg : (() => { try { return JSON.stringify(msg); } catch (e) { return String(msg); } })();
      if (txt.length > 6000) txt = txt.slice(0, 6000) + ' ...(过长已截断)';
      const line = '[' + new Date().toLocaleTimeString('zh-CN', { hour12: false }) + '] ' + txt;
      try { console.log('[ZM-RAW]', txt); } catch (e) {}
      emit('rawlog', { line: line });
    } catch (e) {}
  }

  // 品质名称（名称取官方 Quality 表，颜色用深色系以保证浅底可读）
  const Q_COLORS = { 0: '#7A7A7A', 1: '#7A7A7A', 2: '#24964A', 3: '#2475D8', 4: '#9333D6', 5: '#E07B00', 6: '#DE2E2E', 7: '#D81B60', 9: '#6D4C41', 26: '#5D4037', 101: '#5E35B1' };
  const Q_NAMES = { 0: '普通', 1: '普通', 2: '优秀', 3: '精良', 4: '史诗', 5: '传说', 6: '先天', 7: '鸿蒙', 9: '邪灵', 26: '魔天', 101: '魂器' };
  function qualityInfo(q) {
    const n = Number(q) || 1;
    let qname = Q_NAMES[n] || '普通';
    try {
      const Q = window.Quality;
      if (Q) {
        for (const k of Object.keys(Q)) {
          const row = Q[k];
          if (row && Number(row.value) === n && row.name) { qname = String(row.name); break; }
        }
      }
    } catch (e) {}
    return { qname: qname, color: Q_COLORS[n] || '#666666' };
  }

  function itemInfo(id) {
    const n = Number(id);
    let cfg = null;
    try { cfg = dataApi.item.findById(n); } catch (e) {}
    let name = (cfg && cfg.name) ? String(cfg.name) : ('物品' + n);
    let q = (cfg && cfg.quality != null) ? Number(cfg.quality) : 1;
    if (!cfg) {
      const special = { 1: ['点券', 3], 2: ['元宝', 5], 3: ['灵魂', 3], 4: ['仙币', 3] };
      if (special[n]) { name = special[n][0]; q = special[n][1]; }
    }
    const qi = qualityInfo(q);
    return { id: n, name: name, quality: q, qname: qi.qname, color: qi.color };
  }

  // 把 [[id,num], ...] / [{id,num}] / {items:[...]} / {"10300":4} 统一解析成 [{id,count}]
  function parseDropPairs(src, depth) {
    const out = [];
    if (src == null || (depth || 0) > 4) return out;
    const pushPair = (id, num) => {
      const n = Number(id), c = Number(num);
      if (isFinite(n) && n > 0 && isFinite(c) && c > 0) out.push({ id: n, count: c });
    };
    if (Array.isArray(src)) {
      for (const it of src) {
        if (Array.isArray(it) && it.length >= 2) pushPair(it[0], it[1]);
        else if (it && typeof it === 'object') {
          if (it.id != null && (it.count != null || it.num != null)) pushPair(it.id, it.count != null ? it.count : it.num);
          else if (it.itemId != null && (it.count != null || it.num != null)) pushPair(it.itemId, it.count != null ? it.count : it.num);
          else out.push(...parseDropPairs(it, (depth || 0) + 1));
        }
      }
      return out;
    }
    if (typeof src === 'object') {
      if (src.drops != null) out.push(...parseDropPairs(src.drops, (depth || 0) + 1));
      if (src.items != null) out.push(...parseDropPairs(src.items, (depth || 0) + 1));
      if (src.initDrops != null) out.push(...parseDropPairs(src.initDrops, (depth || 0) + 1));
      if (out.length === 0) {
        for (const k of Object.keys(src)) {
          if (!/^\d+$/.test(k)) continue;
          const v = src[k];
          if (typeof v === 'number') pushPair(Number(k), v);
          else if (v && typeof v === 'object' && (v.count != null || v.num != null)) pushPair(Number(k), v.count != null ? v.count : v.num);
        }
      }
    }
    return out;
  }

  // 合并多份来源 -> 带名称与品质的完整物品清单
  function buildRewardItems(sources) {
    const all = [];
    for (const src of (Array.isArray(sources) ? sources : [sources])) all.push(...parseDropPairs(src, 0));
    const map = new Map();
    for (const e of all) map.set(e.id, (map.get(e.id) || 0) + e.count);
    const items = [];
    for (const [id, count] of map.entries()) { const info = itemInfo(id); info.count = count; items.push(info); }
    items.sort((a, b) => (b.quality - a.quality) || (b.count - a.count));
    return items;
  }

  function itemsToText(items, maxShow) {
    if (!items || !items.length) return '无道具奖励';
    const lim = maxShow || 6;
    const parts = items.slice(0, lim).map(it => it.name + '×' + it.count + '（' + it.qname + '）');
    if (items.length > lim) parts.push('等共 ' + items.length + ' 种物品');
    return parts.join('、');
  }

  // 简洁逐单奖励文本：强化石×2、灵魂×1000（不带品质后缀，与末尾「状态：」行风格一致）
  function simpleItemsText(items, maxShow) {
    if (!items || !items.length) return '无';
    const lim = maxShow || 6;
    const parts = items.slice(0, lim).map(it => it.name + '×' + it.count);
    if (items.length > lim) parts.push('等' + items.length + '种');
    return parts.join('、');
  }

  // 上报奖励墙（后台按物品 ID 合并累计）并返回自然语言文本
  function reportRewards(sources, maxShow) {
    const items = buildRewardItems(sources);
    if (items.length) {
      emit('reward', { items: items });
      if (stateInfo.state === 'running' || stateInfo.state === 'paused') {
        for (const it of items) {
          const prev = curRunRewards.get(it.id);
          if (prev) prev.count += it.count;
          else curRunRewards.set(it.id, { id: it.id, name: it.name, count: it.count });
        }
      }
    }
    return { items: items, text: itemsToText(items, maxShow) };
  }

  function cleanReason(e) {
    let raw = e;
    if (e && typeof e === 'object') raw = e.message || e.error || e.reason || e.msg || e.tip || JSON.stringify(e);
    let msg = String(raw == null || raw === '' ? '未知原因' : raw);
    if (msg === '[object Object]') msg = '服务端返回异常（详情见原版日志）';
    if (msg.indexOf('__ZM_USER_STOP__') >= 0) return '用户手动停止';
    if (msg.length > 90 || msg.indexOf('{') >= 0) {
      rawLog('原始错误详情: ' + msg);
      msg = msg.replace(/\{[^]*$/, '').trim() || '服务端返回异常（详情见原版日志）';
    }
    return msg;
  }

  function buildEndSummary(name, res, err, stopped) {
    if (stopped) return '⏹ 「' + name + '」已按你的要求手动停止';
    if (err) return '❌ 「' + name + '」运行异常中断：' + cleanReason(err);
    if (res && typeof res.summaryText === 'string' && res.summaryText) return res.summaryText;
    if (res && res.ok === false) return '❌ 「' + name + '」未能完成：' + cleanReason(res.reason);
    let extra = '';
    if (res) {
      if (typeof res.okCount === 'number' && typeof res.times === 'number') extra = '，成功 ' + res.okCount + '/' + res.times + ' 次';
      else if (typeof res.cleared === 'number') extra = '，通关 ' + res.cleared + ' 关';
      else if (typeof res.doneCount === 'number') extra = '，完成 ' + res.doneCount + ' 次';
      else if (typeof res.fought === 'number') extra = '，完成 ' + res.fought + ' 场';
    }
    return '✅ 「' + name + '」执行完成' + extra;
  }

  function stripDecorSymbols(s) {
    return String(s || '')
      .replace(/[\uD83C-\uDBFF][\uDC00-\uDFFF]/g, '')
      .replace(/[✅✔❌⏸⏹▶⚠✨⭐🌸📖🛠🗑🎁🎉🔥]/g, '')
      .replace(/\uFE0F/g, '')
      .replace(/\s*｜\s*/g, '，')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function plainRunHeader(name, ts) {
    const d = ts ? new Date(ts) : new Date();
    const p2 = n => String(n).padStart(2, '0');
    return '====== ' + name + '开始（' + (d.getMonth() + 1) + '月' + d.getDate() + '号，' + p2(d.getHours()) + '时：' + p2(d.getMinutes()) + '分：' + p2(d.getSeconds()) + '秒） ======';
  }

  function plainRunStatus(okEnd, stopped, summary, reasonText) {
    const list = Array.from(curRunRewards.values());
    let rwText = '无';
    if (list.length) {
      const parts = list.slice(0, 12).map(it => it.name + '*' + it.count);
      if (list.length > 12) parts.push('等共' + list.length + '种');
      rwText = parts.join('，');
    }
    const stTxt = stopped ? '已停止' : (okEnd ? '成功' : '未成功');
    let line = '状态：' + stTxt + '，奖励：' + rwText;
    let core = stripDecorSymbols(summary).replace(/\s+/g, ' ');
    if (!okEnd && !stopped) {
      let why = stripDecorSymbols(reasonText || '').trim();
      if (!why || why === '未知原因' || why === '未成功') {
        why = core.replace(/^.*?未能完成[：:]?\s*/, '');
        const lastCol = why.lastIndexOf('：');
        if (lastCol > 0 && lastCol < why.length - 4 && (/成功|失败|次/.test(why.slice(0, lastCol)))) why = why.slice(lastCol + 1);
      }
      if (!why || why === line) why = core;
      why = why.replace(/[。；\s]+$/, '').slice(0, 70);
      if (why) line += '，原因：' + why;
    } else if (!list.length && core && core.length <= 85) {
      line += '，' + core.replace(/[。]+$/, '');
    }
    return line;
  }

  function stopMicro() {
    try { if (window.__LL_BOT__ && window.__LL_BOT__.timer) { clearInterval(window.__LL_BOT__.timer); window.__LL_BOT__.timer = null; } } catch (e) {}
    try { if (window.__LL_BOT__) window.__LL_BOT__.stopped = true; } catch (e) {}
  }

  async function sleep(ms) {
    const end = Date.now() + Math.max(0, Number(ms) || 0);
    do {
      if (window.__ZM_STOP_REQ__) { stopMicro(); throw new Error('__ZM_USER_STOP__'); }
      if (window.__ZM_PAUSED__) {
        stateInfo.paused = true;
        stopMicro();
        await rawSleep(300);
        continue;
      }
      stateInfo.paused = false;
      await rawSleep(Math.min(250, Math.max(0, end - Date.now())));
    } while (Date.now() < end || window.__ZM_PAUSED__);
  }

  const localG = {
    ev: (expr) => {
      try { return Promise.resolve(new Function('return (' + expr + '\\n);')()); }
      catch (e) { return Promise.reject(e); }
    },
    close: () => {},
  };
  class GameSession { static async connect() { return localG; } }

  // 页内重载自愈：保存自动续跑意图后重载当前游戏 iframe（外层 4399 页不动）
  async function recoverSession(H, reason) {
    log('[自愈恢复] 原因：' + reason + '，重载游戏 iframe，重载后由插件自动续跑...');
    emit('auto_resume_save', {});
    emit('state', { state: 'reloading', reason });
    await rawSleep(400);
    try { window.location.reload(); } catch (e) {}
    await rawSleep(15000);
    throw new Error('reload_timeout_fallback');
  }
`;

const footer = `
  // 模块注册表（后续主线、日常、其他副本按同一接口接入：{ ready, name, hint, run(opts) }）
  // 任务目录参考 gitee 开源项目 zmws(creating-unparalleled-dreams) 的日常清单，实现走本游戏原生 netHandler/dataApi（更稳、无需截图识别）
  // ===== 主线自动推关（直接进本真打；打不过自动退上一关） =====
  function mlChapters() {
    try {
      const chs = dataApi.chapter.all();
      const arr = Array.isArray(chs) ? chs : Object.values(chs || {});
      return arr.filter(c => (c.stageId || []).length > 0).sort((a, b) => a.id - b.id);
    } catch (e) { return []; }
  }
  function mlNeighbor(id, dir) {
    const chs = mlChapters();
    for (let ci = 0; ci < chs.length; ci++) {
      const ids = chs[ci].stageId || [];
      const i = ids.indexOf(id);
      if (i >= 0) {
        if (dir < 0 && i > 0) return ids[i - 1];
        if (dir < 0 && i === 0 && ci > 0) { const p = chs[ci - 1].stageId; return p[p.length - 1]; }
        if (dir > 0 && i < ids.length - 1) return ids[i + 1];
        if (dir > 0 && i === ids.length - 1 && ci < chs.length - 1) return chs[ci + 1].stageId[0];
        return null;
      }
    }
    return null;
  }
  function mlPrev(id) { return mlNeighbor(id, -1); }
  function mlNext(id) { return mlNeighbor(id, 1); }
  function mlName(id) { try { const s = dataApi.stage.findById(id); return s ? (s.id + ' ' + s.name) : String(id); } catch (e) { return String(id); } }

  const ML_FIND_FS = '(function(){var gp=window.g_uiPanelNode;var n=gp&&gp.getChildByName("fightScene");if(n&&n.active){for(var j=0;j<(n._components||[]).length;j++){var c=n._components[j];if(c&&c.mKeyDownObjg)return c;}}var s=cc.director.getRunningScene();var fs=null;var f=function(nd){if(!nd||fs)return;if(nd.name==="fightScene"&&nd.active)for(var k=0;k<(nd._components||[]).length;k++){var cc1=nd._components[k];if(cc1&&cc1.mKeyDownObjg)fs=cc1;}(nd.children||[]).forEach(f);};f(s);return fs;})()';

  async function mlWaitFight(timeoutMs) {
    const t0 = Date.now();
    while (Date.now() - t0 < (timeoutMs || 15000)) {
      const ok = await localG.ev('(function(){var fs=' + ML_FIND_FS + ';return !!(fs&&fs.mGameLogic&&fs.mCtrlPlayers&&fs.mCtrlPlayers[0]);})()').catch(() => false);
      if (ok) { await sleep(600); return true; }
      await sleep(600);
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
    }
    return false;
  }

  async function mlClickAllDialogOk() {
    // 每次只处理一个弹窗，处理完立即退出遍历（避免同帧连点叠弹窗导致再次弹新框）
    // 处理：SurpriseBoxDrop 惊喜盒提示（免费已入库，直接 closeUI）、GyDialog 确认框、CallGodDialog「坚持挑战」（绝不点组队/召请）
    return await localG.ev('(function(){var gp=window.g_uiDialogNode||cc.director.getRunningScene();var handled=false;var s=cc.director.getRunningScene();var isVis=function(n){while(n&&n!==s){if(!n.active||n.visible===false)return false;n=n.getParent();}return true;};var list=[];if(gp&&gp.children){for(var i=0;i<gp.children.length;i++)if(gp.children[i]&&gp.children[i].active)list.push(gp.children[i]);}else{var f0=function(n){if(isVis(n)&&(n.name==="GyDialog"||n.name==="CallGodDialog"||n.name==="SurpriseBoxDrop"))list.push(n);(n.children||[]).forEach(f0);};f0(s);}for(var j=0;j<list.length;j++){var n=list[j];if(!n||!isVis(n))continue;if(n.name==="SurpriseBoxDrop"){var cs=n.getComponent("SurpriseBoxDrop");try{if(cs&&cs.closeUI)cs.closeUI();else if(cs&&cs.click_btn_continue)cs.click_btn_continue();else n.active=false;handled=true;}catch(e){}if(handled)break;}else if(n.name==="GyDialog"){var comp=n.getComponent("GyDialogComponent");try{if(comp&&comp.click_btn_ok){comp.click_btn_ok();handled=true;}}catch(e){}if(handled)break;}else if(n.name==="CallGodDialog"&&!n.__zmOkDone){var c2=n.getComponent("CallGodDialog"),p=c2&&c2._param;if(p&&p.btnName&&p.btnName.indexOf("坚持挑战")>=0&&typeof p.okBack==="function"){n.__zmOkDone=true;try{p.okBack();if(c2.closeUI)c2.closeUI();handled=true;}catch(e){}}if(handled)break;}}return handled;})()').catch(() => false);
  }

  async function mlEnterStage(stageId) {
    await localG.ev('MUtil.enterCopy(' + stageId + ', { stageId: ' + stageId + ', showError: true })').catch(() => {});
    const t0 = Date.now();
    while (Date.now() - t0 < 40000) {
      await mlClickAllDialogOk();
      if (await mlWaitFight(1200)) return true;
      await sleep(300);
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
    }
    await localG.ev('try{MUtil.enterLevelBefore(' + stageId + ', { stageId: ' + stageId + ' })}catch(e){}').catch(() => {});
    const t2 = Date.now();
    while (Date.now() - t2 < 20000) { await mlClickAllDialogOk(); if (await mlWaitFight(1000)) return true; await sleep(500); }
    return false;
  }

  async function mlFightStage(stageId, timeoutMs) {
    const t0 = Date.now();
    let lastLayer = null, skillIdx = 0, lastTp = 0, tickCount = 0, deadTicks = 0;
    while (Date.now() - t0 < (timeoutMs || 240000)) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      tickCount++;
      if (tickCount % 8 === 1) await mlClickAllDialogOk();
      const st = await localG.ev('(function(skillI){var s=cc.director.getRunningScene();var bS=false;var fb=function(n){if(n.name==="BattleSettle"&&n.active)bS=true;(n.children||[]).forEach(fb);};fb(s);if(bS)return {settle:true};var fs=' + ML_FIND_FS + ';if(!fs||!fs.mGameLogic)return null;var gl=fs.mGameLogic,ml=gl.mMapLogic;var p=null;for(var i=0;i<(fs.mCtrlPlayers||[]).length;i++){var x=fs.mCtrlPlayers[i];if(x&&x.mData&&x.mCtrlMgr){p=x;break;}}if(!p)return null;if(fs.mPauseUpdate)fs.mPauseUpdate=false;if(p.isDead&&p.isDead())return {dead:true,layer:gl.mStageTplt&&gl.mStageTplt.id};var ms=gl.mMonsterList||[],alive=0,best=null,bd=1e12;for(var j=0;j<ms.length;j++){var m=ms[j];if(m&&!(m.isDead&&m.isDead())){alive++;var d=Math.hypot(m.mX-p.mX,m.mY-p.mY);if(d<bd){bd=d;best=m;}}}var exit=null;try{var gs=ml.mOpendGateWays||[];for(var k=0;k<gs.length;k++){if(gs[k]&&String(gs[k].name).indexOf("出口")>=0){exit=gs[k];break;}}}catch(e){}var layer=gl.mStageTplt&&gl.mStageTplt.id;if(exit&&alive===0){try{p.setPositionForce(exit.x,exit.y);}catch(e){try{p.setPosition(exit.x,exit.y);}catch(e2){}}try{if(gl.mRuleCls&&gl.mRuleCls.dealCollisionGateWay)gl.mRuleCls.dealCollisionGateWay(exit,p);}catch(e3){}return {gate:true,layer:layer};}if(alive>0&&best){var mc=p.mCtrlMgr,fdir=best.mX>=p.mX?1:-1;try{p.mLastMoveDirectX=fdir;p.setScaleX(fdir);}catch(e){}if(bd>340){try{p.setPositionForce(best.mX-75*fdir,best.mY+8);}catch(e){}}try{if(mc.thumbAtk)mc.thumbAtk(true);var slots=p.mData.skillIds||[];if(slots.length){var si=(skillI%Math.min(4,slots.length));if(slots[si]&&slots[si].id&&mc.thumbSkill)mc.thumbSkill(si,true);}}catch(e){}mc.mLeftGo=false;mc.mRightGo=false;return {fight:true,alive:alive,layer:layer,dist:Math.round(bd)};}return {idle:true,alive:alive,layer:layer};})(' + skillIdx + ')').catch(() => null);
      skillIdx = (skillIdx + 1) % 4;
      if (st && st.settle) {
        log('[战斗] 检测到结算面板 BattleSettle（耗时 ' + Math.round((Date.now() - t0) / 1000) + 's）');
        return true;
      }
      if (st) {
        if (st.layer && st.layer !== lastLayer) { lastLayer = st.layer; log('[战斗] 进入关卡/层场景 ' + st.layer); deadTicks = 0; }
        if (st.gate) log('[战斗] 本层怪已清空，踩出口传送门...');
        if (st.dead) { deadTicks++; if (deadTicks > 6) { log('[战斗] 角色阵亡未能复活，退出本场'); return false; } try { await localG.ev('gameHandler.emit("event_game_continue"),gameHandler.emit("event_player_revive_direct",undefined,0),1'); } catch (e) {} }
        if (st.fight) deadTicks = 0;
      }
      await sleep(650);
    }
    log('[战斗] 到达超时 ' + Math.round((timeoutMs || 240000) / 1000) + 's 仍未结算');
    return false;
  }

  // 只认「可见」的主城按钮（active 链 + visible 全通过），避免战斗结算/隐藏 UI 造成假阳性
  async function mlIsCityUI() {
    return await localG.ev('(function(){var s=cc.director.getRunningScene();if(!s)return false;var isVis=function(n){while(n&&n!==s){if(!n.active||n.visible===false)return false;n=n.getParent();}return true;};var b=window.__ZM_CITY_BTN__;if(b&&cc.isValid(b)&&isVis(b))return true;var ok=false;var f=function(n){if(ok)return;if(n.name==="btn_stageChallenge"&&isVis(n)){ok=true;window.__ZM_CITY_BTN__=n;}(n.children||[]).forEach(f);};f(s);return ok;})()').catch(() => false);
  }
  async function mlClickVisibleBtns(names) {
    return await localG.ev('(function(){var s=cc.director.getRunningScene();if(!s)return 0;var want=' + JSON.stringify(names) + ';var isVis=function(n){while(n&&n!==s){if(!n.active||n.visible===false)return false;n=n.getParent();}return true;};var n=0;var f=function(x){if(want.indexOf(x.name)>=0&&isVis(x)){var e=new cc.Event.EventTouch([],false);x.emit("touchstart",e);x.emit("touchend",e);n++;} (x.children||[]).forEach(f);};f(s);return n;})()').catch(() => 0);
  }
  async function mlWaitCityUI(timeoutMs) {
    const t0 = Date.now();
    while (Date.now() - t0 < (timeoutMs || 8000)) {
      if (await mlIsCityUI()) return true;
      await sleep(700);
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
    }
    log('[主线回城] 等待主城 UI 超时，实际 ' + Math.round((Date.now() - t0) / 1000) + 's / 设定 ' + Math.round((timeoutMs || 8000) / 1000) + 's');
    return false;
  }

  async function mlSettleBack() {
    return await localG.ev('(function(){var s=cc.director.getRunningScene();var done=0;var f=function(n){if(n.name==="BattleSettle"&&n.active){for(var i=0;i<(n._components||[]).length;i++){var c=n._components[i];if(c&&typeof c.back==="function"&&typeof c.close==="function"){try{c.back();done++;}catch(e){}}}}(n.children||[]).forEach(f);};f(s);return done;})()').catch(() => 0);
  }

  async function mlBackToCity() {
    // 0) 解除窗口失焦冻结，否则战斗/结算场景里的网络请求与渲染不推进
    await localG.ev('(function(){var fs=' + ML_FIND_FS + ';if(fs&&fs.mPauseUpdate)fs.mPauseUpdate=false;return 1;})()').catch(() => {});
    if (await mlIsCityUI()) return true;

    // 0a) 停在选服/开始页（刚重载或掉线重连）时点 btn_start 进游戏，而不是当成战斗失败去退关
    const startClicked = await mlClickVisibleBtns(['btn_start']);
    if (startClicked) {
      log('[主线回城] 检测到开始页，点击 btn_start 进入游戏');
      if (await mlWaitCityUI(12000)) return true;
    }

    // 0b) 若仍在加载（socket 未连上/无战斗场景），耐心等主城 UI，不做破坏性操作
    const inBattleOrSettle = await localG.ev('(function(){var s=cc.director.getRunningScene();var b=false;var f=function(n){if(n.name==="BattleSettle"&&n.active)b=true;(n.children||[]).forEach(f);};f(s);return !!(window.Is_In_Battle||b||' + ML_FIND_FS + ');})()').catch(() => false);
    if (!inBattleOrSettle) {
      if (await mlWaitCityUI(12000)) return true;
    }

    // 1) 战斗结算面板：直调 BattleSettle.back()，走官方 event_exit_stage → MUtil.backToMap()
    //    必须走官方事件，否则服务端仍认为玩家在副本内，下一关 createSinglePlayerCopy 会无响应
    const settled = await mlSettleBack();
    log('[主线回城] BattleSettle.back 调用数=' + settled);
    if (settled) {
      if (await mlWaitCityUI(5000)) { log('[主线回城] 结算退关成功'); return true; }
    }

    // 2) 无结算面板时主动发官方 event_exit_stage（清服务端副本状态），再回主城并补开 townSceneUI
    log('[主线回城] 发送 event_exit_stage + backToMap + townSceneUI');
    await localG.ev('(function(){try{gameHandler.emit("event_exit_stage",function(){try{MUtil.backToMap();}catch(e){}});}catch(e){}try{window.Is_In_Battle=false;}catch(e){}try{ModuleManager.set_canOpenModule(!0);MUtil.enterScene(Area.town0,null,null,!0);}catch(e){}try{AppFacade.send(NotificationConst.CMD_OPEN_MODULE,ResourceConfig.townSceneUI);}catch(e){}return 1;})()').catch(() => {});
    if (await mlWaitCityUI(8000)) { log('[主线回城] event_exit_stage 退关成功'); return true; }

    // 5) 最后兜底：重载游戏 iframe 重建连接与场景（由 bridge 自动续跑；单次运行最多自愈 1 次防止循环）
    window.__ZM_ML_RELOADS__ = (window.__ZM_ML_RELOADS__ || 0) + 1;
    if (window.__ZM_ML_RELOADS__ > 1) { log('[主线回城] 已自愈过一次仍失败，停止避免死循环'); return false; }
    log('[主线回城] 常规回城均失败，重载游戏 iframe 自愈');
    await recoverSession(localG, 'mlBackToCity_failed');
    return false;
  }

  async function mainlineRun(opts) {
    const maxStages = Number(opts.maxStages) || 30;
    const stageTimeout = Number(opts.stageTimeout) || 240000;
    const fallbackBack = opts.fallbackBack !== false;
    const startStage = Number(opts.startStage) || (() => { try { return ModelManager.getLastMainStage(); } catch (e) { return null; } })();
    if (!startStage) return { ok: false, reason: '读不到主线进度关' };
    let stage = startStage;
    let cleared = 0, backSteps = 0;
    log('主线自动推关启动：起始 ' + mlName(stage) + '，最多 ' + maxStages + ' 关，单关超时 ' + Math.round(stageTimeout / 1000) + 's，打不过退上一关=' + fallbackBack);
    for (let i = 0; i < maxStages; i++) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      if (!(await mlWaitCityUI(12000))) {
        const ok = await mlBackToCity();
        if (!ok) return { ok: false, reason: '回不到主城' };
      }
      log('▶ 第 ' + (i + 1) + ' 关：' + mlName(stage));
      const tEnter = Date.now();
      const entered = await mlEnterStage(stage);
      log('[主线] 进本结果=' + entered + ' 耗时=' + Math.round((Date.now() - tEnter) / 1000) + 's');
      if (!entered) { log('✗ 进本失败：' + mlName(stage)); if (!await mlBackToCity()) break; if (fallbackBack && backSteps < 3) { const p = mlPrev(stage); if (!p) break; stage = p; backSteps++; log('退一档改打：' + mlName(stage)); continue; } break; }
      const tFight = Date.now();
      const won = await mlFightStage(stage, stageTimeout);
      log('[主线] 战斗结果=' + won + ' 耗时=' + Math.round((Date.now() - tFight) / 1000) + 's');
      if (won) {
        // 胜利结算面板：走官方 BattleSettle.back() 回城；若未回城再走完整退关链
        const backDone = await mlSettleBack();
        if (backDone) await sleep(1500);
        if (!(await mlWaitCityUI(4000))) { if (!await mlBackToCity()) break; }
        cleared++;
        log('✅ 通关：' + mlName(stage) + '（累计 ' + cleared + '）');
        const nxt = mlNext(stage);
        if (!nxt) { log('已是最后一关，主线推图完成'); return { ok: true, cleared, stage, last: true }; }
        stage = nxt; backSteps = 0;
      } else {
        log('✗ 超时未过：' + mlName(stage));
        if (!await mlBackToCity()) break;
        if (fallbackBack && backSteps < 3) {
          const p = mlPrev(stage);
          if (!p) { log('没有更前的关卡，结束'); break; }
          stage = p; backSteps++;
          log('退一档改打：' + mlName(stage));
        } else { log('连续失败已达上限，结束'); break; }
      }
    }
    return { ok: true, cleared, finalStage: stage };
  }

  // ===== 官方「自动」战斗协议快速加速：startAutoFight + speedUpAutoFight =====
  // 服务端权威维护 onceDropTime / lastDropTime / dropNum / drops，客户端改时间无效；
  // speedUpAutoFight 每次直接结算一整场（10~20 分钟），消耗 1 次 VIP 免费加速或 1 张速通券 + 5 活力。
  function afCall(fn, timeoutMs) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => { if (!settled) { settled = true; reject(new Error('协议响应超时')); } }, timeoutMs || 12000);
      const done = (err, res) => { if (settled) return; settled = true; clearTimeout(timer); err ? reject(err) : resolve(res); };
      try { fn(r => done(null, r), e => done(e || new Error('服务端拒绝'))); } catch (e) { done(e); }
    });
  }

  async function autoFightFastRun(opts) {
    const stageId = Number(opts.stageId) || (() => { try { return ModelManager.getLastMainStage(); } catch (e) { return 120301; } })();
    const maxTickets = 0; // 利益最大化固定规则：绝不消耗速通券
    let num = Math.max(1, Math.min(20, Number(opts.num) || 1));
    if (Number(opts.num) === 0) {
      try {
        const vfTotal = await localG.ev('ModelManager.getVipFreeTotal("saodan")').catch(() => 0);
        const vfUsed = await localG.ev('ModelManager.getVipFreeLimit("saodan")').catch(() => 0);
        num = Math.max(1, Math.min(20, (Number(vfTotal) || 0) - (Number(vfUsed) || 0)));
      } catch (eVf) { num = 3; }
    }
    const claim = opts.claim !== false;
    const getAf = () => afCall((ok, err) => netHandler.getAutoFightData(ok, err));
    const setAf = af => localG.ev('try{ModelManager.setAutoFight(null,' + JSON.stringify(af) + ')}catch(e){}').catch(() => {});
    const AF_INFO_EXPR = "(() => ({ freeTotal: ModelManager.getVipFreeTotal('saodan'), freeLimit: ModelManager.getVipFreeLimit('saodan'), ticketTime: ModelManager.getItemInBagByItemId(ItemTypeId.sweepTimeItem.id).count, ticket: ModelManager.getItemInBagByItemId(ItemTypeId.sweepItem.id).count, energy: ModelManager.getUserAllEnergyVal(), energyOpen: ModelManager.getUserEnergyIsOpen() }))()";
    const afInfo = () => localG.ev(AF_INFO_EXPR).catch(() => null);
    const cfg = await localG.ev('(() => { const c = ModelManager.GetStageConfigById(' + stageId + '); return c ? { id: c.id, name: c.name, autoFightTime: c.autoFightTime } : null; })()').catch(() => null);
    log('[自动战斗] 关卡 ' + (cfg ? cfg.id + ' ' + cfg.name : stageId) + '，场次 ' + num + '，速通券上限 ' + maxTickets + '（0=仅用 VIP 免费）');

    let data = await getAf();
    let af = data && data.autoFight;
    if (af && af.stageId && af.autoFightNum > af.dropNum) {
      log('[自动战斗] 已有进行中的自动战斗：' + af.stageId + '，已完成 ' + af.dropNum + '/' + af.autoFightNum + '，直接续加速');
    } else {
      const r = await afCall((ok, err) => netHandler.startAutoFight({ stageId, autoFightNum: num }, ok, err));
      if (!r || r.code !== 200 || !r.autoFight) return { ok: false, reason: 'startAutoFight 失败: ' + JSON.stringify(r) };
      af = r.autoFight;
      log('[自动战斗] 已启动，服务端单场 ' + Math.round((af.onceDropTime || 0) / 60000) + ' 分钟，共 ' + af.autoFightNum + ' 场');
    }
    await setAf(af);

    let accelerated = 0, ticketsUsed = 0, vipFreeStart = null;
    for (let i = 0; i < 30; i++) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      const cur = await getAf();
      af = cur && cur.autoFight || af;
      await setAf(af);
      if (!af || af.autoFightNum <= af.dropNum) break;
      const info = await afInfo();
      if (info && vipFreeStart == null) vipFreeStart = Math.max(0, info.freeTotal - info.freeLimit);
      const freeLeft = info ? Math.max(0, info.freeTotal - info.freeLimit) : 0;
      if (freeLeft <= 0 && ticketsUsed >= maxTickets) {
        log('[自动战斗] VIP 免费次数已用完且已达速通券上限(' + maxTickets + ')，停止加速，改为领取已完成场次奖励');
        break;
      }
      try {
        const r = await afCall((ok, err) => netHandler.speedUpAutoFight(ok, err));
        if (r.code !== 200) { log('[自动战斗] 加速结束：' + (r.error || JSON.stringify(r))); break; }
        if (r.hasOwnProperty('sweepVipNum')) {
          await localG.ev('try{ModelManager.setVipFreeLimit("saodan",' + Number(r.sweepVipNum) + ')}catch(e){}').catch(() => {});
        }
        if (freeLeft <= 0) {
          ticketsUsed++;
          await localG.ev('try{ModelManager.useItemById(' + (info.ticketTime > 0 ? 'ItemTypeId.sweepTimeItem.id' : 'ItemTypeId.sweepItem.id') + ',1)}catch(e){}').catch(() => {});
        }
        accelerated++;
        log('[自动战斗] 第 ' + accelerated + ' 次加速成功（' + (freeLeft > 0 ? 'VIP 免费' : '速通券 x1') + '），已结算 ' + (af.dropNum + 1) + '/' + af.autoFightNum);
        await sleep(350);
      } catch (e) {
        log('[自动战斗] 加速异常：' + String((e && e.message) || e));
        break;
      }
    }
    let dropsCount = 0;
    if (claim) {
      try {
        const r = await afCall((ok, err) => netHandler.getAutoFightReward(null, ok, err));
        if (r && r.autoFight) await setAf(r.autoFight);
        if (r && r.hasOwnProperty('sweepVipNum')) await localG.ev('try{ModelManager.setVipFreeLimit("saodan",' + Number(r.sweepVipNum) + ')}catch(e){}').catch(() => {});
        dropsCount = (r && r.drops && r.drops.items && r.drops.items.length) || 0;
        log('[自动战斗] 已领取奖励，道具条目 ' + dropsCount + '；本次加速 ' + accelerated + ' 场，消耗速通券 ' + ticketsUsed + ' 张');
      } catch (e) { log('[自动战斗] 领取奖励失败：' + String((e && e.message) || e)); }
    }
    return { ok: true, stageId, accelerated, ticketsUsed, vipFreeUsed: accelerated - ticketsUsed, dropsCount };
  }

  // ===== 日常·各任务独立协议模块（拆开：每个任务一个独立模块，零消耗，可分别运行） =====
  const DAILY_STATE_EXPR = '(function(){' +
    'var r=dataMgr.curRecord||{},s=r.sundries||{};' +
    'var now=new Date(ModelManager.getNowTimeBj?ModelManager.getNowTimeBj():Date.now());' +
    'var pad=function(n){return n<10?"0"+n:""+n;};' +
    'var ymd=""+now.getFullYear()+pad(now.getMonth()+1)+pad(now.getDate());' +
    'var dow=now.getDay();if(0===dow)dow=7;' +
    'var cal=ModelManager.getCalendarSignIn()||{};' +
    'var pr=(r.activity&&r.activity.promotions&&r.activity.promotions[1021])||{};' +
    'var act=r.active||{};' +
    'var tiers=[];try{tiers=Object.values(dataApi.activeReward.data).map(function(x){return x.id;}).sort(function(a,b){return a-b;});}catch(e){}' +
    'return JSON.stringify({' +
      'ymd:ymd,dow:dow,' +
      'calId:cal.id||cal.activityTime||0,' +
      'signedToday:!!(cal.day&&cal.day[ymd]),' +
      'weekList:pr.getRewards||[],' +
      'weekSignedToday:(pr.getRewards||[]).indexOf(dow)>=0,' +
      'activeVal:ModelManager.getUserActiveVal(),' +
      'weekReward:act.getWeekReward||[],' +
      'tiers:tiers,' +
      'indulgenceGot:s.getIndulgenceReward===true,' +
      'hasGodPlat:!!r.newGodPlat,' +
      'godPlatGot:!!(r.newGodPlat&&r.newGodPlat.dayReward)' +
    '});' +
  '})()';

  async function dailyState() {
    try { const raw = await localG.ev(DAILY_STATE_EXPR); return raw ? JSON.parse(raw) : null; }
    catch (e) { log('[日常] 读取状态异常：' + String(e)); return null; }
  }

  // 1) 日历签到（协议 calendarSignIn，只签当天，绝不补签）
  async function dailySignCalendarRun() {
    const st = await dailyState();
    if (!st) return { ok: false, reason: '无法读取游戏日常状态，请确认已进入主城' };
    if (st.signedToday) { log('[日历签到] 今日已签（' + st.ymd + '），无需重复'); return { ok: true, already: true }; }
    if (!st.calId) { log('[日历签到] 当月签到活动 id 尚未下发，跳过'); return { ok: true, skipped: true, reason: '当月签到活动尚未下发' }; }
    try {
      const r = await afCall((ok, err) => netHandler.calendarSignIn(Number(st.calId), ok, err));
      if (r && r.error) {
        const emsg0 = cleanReason(r);
        if (/活动已经结束|活动未开始|活动未开启|活动不存在|未在开放|尚未开启/.test(emsg0)) {
          log('[日历签到] ' + emsg0 + '（跨月活动切换期），自动跳过');
          return { ok: true, skipped: true, reason: emsg0 };
        }
        return { ok: false, reason: emsg0 };
      }
      const rw = reportRewards(r && (r.drops || r.info), 6); rawLog('日历签到回包: ' + (() => { try { return JSON.stringify(r); } catch (e) { return String(r); } })());
      log('✅ 日历签到成功' + (rw.items.length ? '，获得：' + rw.text : '！'));
      return { ok: true, claimed: '日历签到', drops: r && r.drops };
    } catch (e) {
      const whyC = cleanReason(e);
      if (/活动已经结束|活动未开始|活动未开启|活动不存在|未在开放|尚未开启/.test(whyC)) {
        log('[日历签到] ' + whyC + '（跨月活动切换期），自动跳过');
        return { ok: true, skipped: true, reason: whyC };
      }
      log('[日历签到] 失败：' + whyC);
      return { ok: false, reason: whyC };
    }
  }

  // 2) 周签到（协议 getWeekSignReward）
  async function dailySignWeekRun() {
    const st = await dailyState();
    if (!st) return { ok: false, reason: '无法读取游戏日常状态，请确认已进入主城' };
    if (st.weekSignedToday) { log('[周签到] 今日（周' + st.dow + '）已签，无需重复'); return { ok: true, already: true }; }
    try {
      const r = await afCall((ok, err) => netHandler.getWeekSignReward(1021, st.dow, null, ok, err));
      const rw = reportRewards(r && (r.drops || r.info), 6); rawLog('周签到回包: ' + (() => { try { return JSON.stringify(r); } catch (e) { return String(r); } })());
      log('✅ 周签到成功（周' + st.dow + '）' + (rw.items.length ? '，获得：' + rw.text : '！'));
      return { ok: true, claimed: '周签到', drops: r && r.drops };
    } catch (e) {
      log('[周签到] 失败：' + String((e && e.message) || e));
      return { ok: false, reason: cleanReason(e) };
    }
  }

  // 3) 活跃度宝箱（协议 getActiveReward，循环领取所有已达标未领档位 800/2000/4000）
  async function dailyActiveBoxRun() {
    let st = await dailyState();
    if (!st) return { ok: false, reason: '无法读取游戏日常状态，请确认已进入主城' };
    const claimed = [];
    for (let i = 0; i < 4; i++) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      st = await dailyState(); if (!st) break;
      const tiers = st.tiers || [];
      let next = null;
      for (let j = 0; j < tiers.length; j++) {
        if (st.activeVal >= tiers[j] && (st.weekReward || []).indexOf(tiers[j]) < 0) { next = tiers[j]; break; }
      }
      if (next == null) break;
      try {
        const r = await afCall((ok, err) => netHandler.getActiveReward(next, ok, err));
        // 同步本地状态：r.active 为整份 active 记录（含 val/getWeekReward），必须用 IIFE 包成表达式再 eval
        try {
          const act = r && r.active;
          if (act && typeof act === 'object') await localG.ev('(function(){try{ModelManager.setUserActive(' + JSON.stringify(act) + ')}catch(e){}})()');
          else if (typeof act === 'number') await localG.ev('(function(){try{ModelManager.setUserActiveVal(' + Number(act) + ')}catch(e){}})()');
        } catch (e2) {}
        try { if (r && r.drops) ModelManager.giveItem(r.drops, { show: false }); } catch (e3) {}
        claimed.push(next);
        const rw = reportRewards(r && r.drops, 6); rawLog('活跃度宝箱 ' + next + ' 档回包: ' + (() => { try { return JSON.stringify(r); } catch (e) { return String(r); } })());
        log('✅ 活跃度宝箱第 ' + next + ' 档已领取' + (rw.items.length ? '，获得：' + rw.text : ''));
        await sleep(400);
      } catch (e) { log('[活跃度宝箱] ' + next + ' 档领取失败：' + String((e && (e.message || e.error || JSON.stringify(e))) || e)); break; }
    }
    st = await dailyState();
    if (st) log('📊 当前活跃度 ' + st.activeVal + ' / 4000，已领宝箱档位 ' + (Array.isArray(st.weekReward) ? st.weekReward.length : Object.keys(st.weekReward || {}).length) + ' 个');
    if (!claimed.length) log('[活跃度宝箱] 暂无达标且未领的宝箱档位');
    return { ok: true, claimed, activeVal: st && st.activeVal, weekReward: st && st.weekReward };
  }

  // 4) 每日免费礼包（协议 getIndulgenceReward）
  async function dailyIndulgenceRun() {
    const st = await dailyState();
    if (!st) return { ok: false, reason: '无法读取游戏日常状态，请确认已进入主城' };
    if (st.indulgenceGot) { log('[每日免费礼包] 今日已领，无需重复'); return { ok: true, already: true }; }
    try {
      const r = await afCall((ok, err) => netHandler.getIndulgenceReward(ok, err));
      const rw = reportRewards(r && (r.drops || r), 6); rawLog('每日免费礼包回包: ' + (() => { try { return JSON.stringify(r); } catch (e) { return String(r); } })());
      log('✅ 每日免费礼包已领取' + (rw.items.length ? '，获得：' + rw.text : ''));
      return { ok: true, claimed: '每日免费礼包', drops: r && r.drops };
    } catch (e) {
      log('[每日免费礼包] 失败：' + String((e && e.message) || e));
      return { ok: false, reason: cleanReason(e) };
    }
  }

  // 5) 诸神平台每日免费礼（协议 getCallGodFreeReward，零成本纯发奖）
  async function dailyGodFreeRun() {
    const st = await dailyState();
    if (!st) return { ok: false, reason: '无法读取游戏日常状态，请确认已进入主城' };
    if (!st.hasGodPlat) { log('[诸神免费礼] 未开启诸神平台，跳过'); return { ok: true, skipped: true }; }
    if (st.godPlatGot) { log('[诸神免费礼] 今日已领，无需重复'); return { ok: true, already: true }; }
    try {
      const r = await afCall((ok, err) => netHandler.getCallGodFreeReward({ okCb: ok, failCb: err }), 12000);
      try { if (r && r.drops) ModelManager.giveItem(r.drops, { show: false }); } catch (e) {}
      try { if (r && r.hasOwnProperty('dayReward')) CallGodManager.setHasReceiveFreeReward(r.dayReward); } catch (e) {}
      const rw = reportRewards(r && r.drops, 6);
      log('✅ 诸神免费礼已领取' + (rw.items.length ? '，获得：' + rw.text : ''));
      return { ok: true, claimed: '诸神平台每日免费礼', drops: r && r.drops };
    } catch (e) {
      log('[诸神免费礼] 失败：' + String((e && e.message) || e));
      return { ok: false, reason: cleanReason(e) };
    }
  }
  // ===== 邮件附件一键领取（零消耗，只领附件，不删除邮件） =====
  async function claimAllMails() {
    const idsRaw = await localG.ev('JSON.stringify((MailManager.getMail()||[]).filter(function(m){return m.mailContent&&m.mailContent.article&&!m.mailContent.article.hasFetch;}).map(function(m){return m.mailId;}))').catch(() => '[]');
    let list = []; try { list = JSON.parse(idsRaw || '[]'); } catch (e) {}
    if (!list.length) { log('[邮件] 当前没有未领取附件的邮件'); return { ok: true, claimedCount: 0, mailIds: [] }; }
    const routeFetchMails = routeFromHandler(netHandler.fetchMails) || "scene.mailHandler.fetchMails_82898aeb";
    const r = await protoServerCall(routeFetchMails, { ids: list }, 12000, "邮件附件领取");
    try { if (r && r.drops) ModelManager.giveItem(r.drops, { show: false }); } catch (e0) {}
    if (r && r.error) { log('[邮件] 领取返回提示：' + r.error); return { ok: false, reason: String(r.error), claimedCount: 0 }; }
    const fetched = (r && r.ids) || list;
    await localG.ev('(function(ids){try{for(var i=0;i<ids.length;i++){var m=MailManager.getMailById(ids[i]);if(m&&m.mailContent&&m.mailContent.article)m.mailContent.article.hasFetch=true;}}catch(e){}return 1;})(' + JSON.stringify(fetched) + ')').catch(() => {});
    const items = (r && r.drops && (r.drops.items || r.drops)) || [];
    const rwMail = reportRewards(r && r.drops, 8);
    log('[邮件] 已一键领取 ' + fetched.length + ' 封邮件附件' + (rwMail.items.length ? '，获得：' + shortItemsText(rwMail.items, 5) : '') + '（道具条目 ' + (Array.isArray(items) ? items.length : '若干') + '）');
    return { ok: true, claimedCount: fetched.length, mailIds: fetched, rewardText: rwMail.text };
  }

  // ===== 任务奖励随手领：只交付 taskState===1（已完成待交付）的普通任务；未完成/未接/悬赏任务一律不碰 =====
  function getDeliverableQuests() {
    let cur = {};
    try { cur = (TaskManager.getCurTasks && TaskManager.getCurTasks()) || (dataMgr.curRecord && dataMgr.curRecord.task && dataMgr.curRecord.task.curTasks) || {}; } catch (e) { return []; }
    const wIds = {};
    try { const wt = TaskManager.getWantedTasks ? (TaskManager.getWantedTasks() || []) : []; for (const w of wt) if (w) wIds[String(w.id)] = true; } catch (e2) {}
    const out = [];
    for (const k of Object.keys(cur || {})) {
      const t = cur[k];
      if (!t) continue;
      const st = t.taskState !== undefined ? t.taskState : t.status;
      if (Number(st) !== 1) continue; // 1 = 已完成待交付；0/-1/2 一律跳过
      const id = Number(t.id || k);
      if (!id || wIds[String(id)]) continue; // 悬赏走 wantedRun 专用接口
      let cfg = null;
      try { cfg = dataApi.task && dataApi.task.findById ? dataApi.task.findById(id) : null; } catch (e3) {}
      if (!cfg) continue;
      out.push({ id: id, name: cfg.name || String(id), type: Number(cfg.type) || 0, keyName: t.keyName || 'curTasks', promotionId: t.promotionId !== undefined ? t.promotionId : null });
    }
    out.sort((a, b) => ((a.type === 1 ? 0 : 1) - (b.type === 1 ? 0 : 1)) || (a.id - b.id));
    return out;
  }

  async function questClaimRun(opts) {
    opts = opts || {};
    const routeHandover = routeFromHandler(netHandler.handoverTask) || 'scene.taskHandler.handoverTask';
    const done = [], failures = [], failedOnce = {};
    const allItems = [];
    let passes = 0, totalGuard = 0;
    while (passes++ < 4 && totalGuard < 25) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      const list = getDeliverableQuests().filter(t => !failedOnce[t.id]);
      if (!list.length) break;
      for (const t of list) {
        if (totalGuard++ >= 25) break;
        if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
        try {
          // 只发 {id, promotionId, keyName}，绝不传 quickly / buyItem（不走悬赏令或点券速通交付）
          const params = { id: Number(t.id), promotionId: t.promotionId, keyName: t.keyName };
          const r = await protoServerCall(routeHandover, params, 9000, '任务奖励领取');
          try { if (TaskManager.updateHandOverTask) TaskManager.updateHandOverTask(t.id); } catch (es) {}
          try { if (r && r.drops && ModelManager.giveItem) ModelManager.giveItem(r.drops, { show: false }); } catch (eg) {}
          try { if (r && r.taskData && r.taskData.id && TaskManager.addCurTasks) TaskManager.addCurTasks(r.taskData); } catch (en) {}
          const rw = reportRewards([(r && r.drops), (r && r.initDrops)], 8);
          for (const it of rw.items) allItems.push(it);
          done.push({ id: t.id, name: t.name, rewardText: shortItemsText(rw.items, 4) });
          if (!opts.quiet) log('✅ 任务「' + t.name + '」奖励已领' + (rw.items.length ? '：' + shortItemsText(rw.items, 4) : '（奖励已发放）'));
          await sleep(380);
        } catch (e) {
          failedOnce[t.id] = true;
          const why = cleanReason(e);
          failures.push({ id: t.id, name: t.name, reason: why });
          rawLog('任务交付失败 id=' + t.id + ' 名称=' + t.name + ' 原因=' + why);
          if (!opts.quiet) log('⚠️ 任务「' + t.name + '」奖励暂未领到：' + why);
        }
      }
    }
    const uniqMap = new Map();
    for (const it of allItems) uniqMap.set(it.id, (uniqMap.get(it.id) || 0) + Number(it.count || 0));
    const merged = [];
    for (const [id, count] of uniqMap.entries()) { const info = itemInfo(id); info.count = count; merged.push(info); }
    merged.sort((a, b) => (Number(b.quality) || 0) - (Number(a.quality) || 0) || (b.count - a.count));
    const rewardText = merged.length ? itemsToText(merged, 14) : '';
    let summaryText = '';
    if (done.length && !failures.length) {
      summaryText = '✅ 已领取 ' + done.length + ' 项任务奖励（' + done.map(x => x.name).slice(0, 4).join('、') + (done.length > 4 ? ' 等' : '') + '）' + (rewardText ? '，获得：' + rewardText : '，奖励已发放');
    } else if (done.length && failures.length) {
      summaryText = '已领到 ' + done.length + ' 项任务奖励' + (rewardText ? '（' + rewardText + '）' : '') + '，但有 ' + failures.length + ' 项未领到：「' + failures[0].name + '」' + failures[0].reason;
    } else if (!done.length && failures.length) {
      summaryText = failures.map(f => '「' + f.name + '」' + f.reason).slice(0, 2).join('；');
    } else {
      summaryText = '当前没有已完成待交付的任务奖励（均已领过或尚未达成）';
    }
    return { ok: failures.length === 0, claimedCount: done.length, done: done, failures: failures, items: merged, rewardText: rewardText, summaryText: summaryText };
  }

  // ===== 开屏零消耗自动领取（不占页面卡片，原生壳进主城后自动调用一次） =====
  const BOOT_AUTO_SPECS = [
    { id: 'quest_claim', name: '任务奖励', fn: async () => questClaimRun({ quiet: true }) },
    { id: 'mail_claim', name: '邮件附件', fn: async () => claimAllMails() },
    { id: 'sign_calendar', name: '日历签到', fn: async () => dailySignCalendarRun() },
    { id: 'sign_week', name: '周签到', fn: async () => dailySignWeekRun() },
    { id: 'active_box', name: '活跃度宝箱', fn: async () => dailyActiveBoxRun() },
    { id: 'indulgence_free', name: '每日免费礼包', fn: async () => dailyIndulgenceRun() },
    { id: 'god_free', name: '诸神免费礼', fn: async () => dailyGodFreeRun() }
  ];
  function bootAutoDaily() {
    if (bootAutoPromise) return bootAutoPromise;
    bootAutoPromise = (async () => {
      const t0 = Date.now();
      const itemsOut = [], failures = [], allGotItems = [];
      const origReport = reportRewards;
      let bucket = null;
      reportRewards = function (sources, maxShow) {
        const r = origReport(sources, maxShow);
        if (bucket && r && r.items) bucket.push.apply(bucket, r.items);
        return r;
      };
      try {
        for (const sp of BOOT_AUTO_SPECS) {
          bucket = [];
          try { window.__ZM_STOP_REQ__ = false; } catch (e0) {}
          try {
            const r = await sp.fn();
            const gotBucket = bucket.slice();
            for (const it of gotBucket) {
              const ex = allGotItems.find(x => x.id === it.id);
              if (ex) ex.count += Number(it.count || 0); else allGotItems.push(Object.assign({}, it));
            }
            if (!r || r.ok === false) {
              const rawWhy = r && r.summaryText ? String(r.summaryText).replace(/^[⚠️\s]+/, '') : (r && r.reason ? cleanReason(r.reason) : '服务端未成功');
              failures.push({ id: sp.id, name: sp.name, reason: String(rawWhy || '未成功').slice(0, 140) });
              itemsOut.push({ id: sp.id, name: sp.name, status: 'fail', text: gotBucket.length ? '部分奖励已领，其余未成功' : '未领到' });
            } else {
              let isGot = false, detail = '';
              if (sp.id === 'quest_claim') { isGot = Number(r.claimedCount || 0) > 0; detail = isGot ? ('领了 ' + r.claimedCount + ' 项任务奖励') : '没有新的待领任务奖励'; }
              else if (sp.id === 'mail_claim') { isGot = Number(r.claimedCount || 0) > 0; detail = isGot ? ('领了 ' + r.claimedCount + ' 封邮件附件') : '没有待领邮件附件'; }
              else if (sp.id === 'active_box') { const n = Array.isArray(r.claimed) ? r.claimed.length : 0; isGot = n > 0; detail = isGot ? ('领了 ' + n + ' 个活跃度宝箱') : '暂无新达标宝箱'; }
              else if (r.skipped) { isGot = false; detail = r.reason ? ('已跳过（' + r.reason + '）') : '未开放，已跳过'; }
              else if (r.already) { isGot = false; detail = '今日已领过'; }
              else { isGot = true; detail = '签到/领取成功'; }
              itemsOut.push({ id: sp.id, name: sp.name, status: isGot ? 'got' : 'none', text: detail });
            }
          } catch (e) {
            failures.push({ id: sp.id, name: sp.name, reason: cleanReason(e).slice(0, 140) });
            itemsOut.push({ id: sp.id, name: sp.name, status: 'fail', text: cleanReason(e) });
          }
          await sleep(280);
        }
      } finally {
        reportRewards = origReport;
        bootAutoPromise = null;
      }
      allGotItems.sort((a, b) => (Number(b.quality) || 0) - (Number(a.quality) || 0) || (b.count - a.count));
      const rewardsText = allGotItems.length ? itemsToText(allGotItems, 24) : '';
      const gotN = itemsOut.filter(x => x.status === 'got').length;
      const costSec = Math.round((Date.now() - t0) / 100) / 10;
      rawLog('[开屏自动领取] 完成：新领项=' + gotN + ' 失败项=' + failures.length + ' 奖励=' + rewardsText);
      return {
        ok: failures.length === 0,
        gotCount: gotN,
        items: itemsOut,
        rewards: allGotItems,
        rewardsText: rewardsText,
        failures: failures,
        costSec: costSec,
        summaryText: failures.length ? ('部分完成（' + failures.length + ' 项未领到）') : ('已自动检查完毕，新领 ' + gotN + ' 项福利')
      };
    })();
    return bootAutoPromise;
  }

  // ===== 联盟灵魂捐献（仅灵魂档 id=1，硬编码锁死，绝不动元宝/点券档） =====
  async function leagueDonateRun(opts) {
    opts = opts || {};
    const wantTimes = Math.max(1, Math.min(5, Number(opts.maxTimes) || 1));
    let leagueId = 0, frozen = false;
    try { leagueId = Number(LeagueManager.getUserLeagueId()) || 0; } catch (e) {}
    if (!leagueId) return { ok: false, reason: '未加入联盟，无法捐献' };
    try { frozen = !!LeagueManager.getIsFreeze(); } catch (e) {}
    if (frozen) return { ok: false, reason: '联盟处于冻结状态，无法捐献' };
    const COST_ITEM = 3, COST_NUM = 1000; // 固定灵魂档 id=1，1000 灵魂/次
    log('[捐献] 开始联盟灵魂捐献（仅 id=1 灵魂档，' + COST_NUM + ' 灵魂/次），本次最多 ' + wantTimes + ' 次（绝不碰元宝/点券档）');
    let doneCount = 0;
    for (let i = 0; i < wantTimes; i++) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      let rem = 0, spirit = 0;
      try { rem = Number(LeagueManager.getDonationNumById(1)) || 0; spirit = (ModelManager.getItemInBagByItemId(COST_ITEM) || { count: 0 }).count || 0; } catch (e) {}
      if (rem < 1) { log('[捐献] 今日灵魂捐献剩余次数为 0，停止'); break; }
      if (spirit < COST_NUM) { log('[捐献] 灵魂不足 ' + COST_NUM + '，停止'); break; }
      try {
        const r = await afCall((ok) => netHandler.leagueDonation(1, function (res) {
          try { if (res && res.league) LeagueManager.updateLeagueInfoData(res.league); } catch (e) {}
          try { ModelManager.useItemById(COST_ITEM, COST_NUM); } catch (e) {}
          try { LeagueManager.setDonationNumById(1, Math.max(0, (Number(LeagueManager.getDonationNumById(1)) || 1) - 1)); } catch (e) {}
          try { if (res && res.totalLeagueContribute !== undefined) LeagueManager.setUserLeagueContribute(res.totalLeagueContribute); } catch (e) {}
          ok(res);
        }), 12000);
        doneCount++;
        let remNow = 0; try { remNow = LeagueManager.getDonationNumById(1); } catch (e) {}
        log('[捐献] 第 ' + doneCount + ' 次灵魂捐献成功，今日灵魂档剩余 ' + remNow + ' 次');
      } catch (e) { log('[捐献] 捐献中断：' + String((e && e.message) || e)); break; }
      await sleep(600);
    }
    log('[捐献] 本次完成 ' + doneCount + ' 次灵魂捐献，消耗灵魂 ' + (doneCount * COST_NUM));
    return { ok: true, donated: doneCount, spiritUsed: doneCount * COST_NUM };
  }

  // ===== 关卡速通 / 协议扫荡（官方 sweepingCopy，VIP 免费优先，券上限硬约束） =====
  async function mainlineSweepRun(opts) {
    opts = opts || {};
    let stageId = Number(opts.stageId) || 0;
    if (!stageId) {
      try { stageId = Number(ModelManager.getLastMainStage()) || 0; } catch (e) {}
      for (let k = 0; k < 6 && stageId && !ModelManager.getCopyCompleteByStageId(stageId); k++) {
        let p = null; try { p = mlPrev(stageId); } catch (e) {}
        if (!p || p === stageId) { stageId = 0; break; }
        stageId = p;
      }
    }
    if (!stageId) return { ok: false, reason: '未指定关卡且未找到当前主线关卡' };
    const times = Math.max(1, Math.min(100, Number(opts.times) || 1));
    const maxTickets = Math.max(0, Number(opts.maxTickets) || 0); // 默认 0：只用 VIP 免费速通，不花券
    const cfg = await localG.ev('(() => { const c = ModelManager.GetStageConfigById(' + stageId + '); return c ? { id: c.id, name: c.name, type: c.type, sweepPowerOpen: c.sweepPowerOpen } : null; })()').catch(() => null);
    if (!cfg || !cfg.sweepPowerOpen) return { ok: false, reason: '关卡 ' + stageId + ' 未配置速通（sweepPowerOpen 为空）' };
    const completed = await localG.ev('!!ModelManager.getCopyCompleteByStageId(' + stageId + ')').catch(() => false);
    if (!completed) return { ok: false, reason: '关卡 ' + stageId + '（' + cfg.name + '）尚未通关，不能速通' };
    try { await prepareMainlineEnergy(stageId); } catch (eEn) {}
    if (!(await localG.ev('!!ModelManager.getUserEnergyIsOpen()').catch(() => false))) return { ok: false, reason: '活力未开启且活力值不足，速通无法获得掉落，已自动取消（不花点券买活力）' };
    // 官方速通资格预检（战力/不死条件等）
    const can = await localG.ev('(function(){try{return !!MUtil.canSaodanByStageId(' + stageId + ');}catch(e){return false;}})()').catch(() => false);
    if (!can) return { ok: false, reason: '不满足关卡 ' + stageId + ' 速通条件（战力/通关星级不足，详见游戏内提示）' };

    // 注意部分关卡（如低阶幻境）官方 sweepPowerOpen[1] 配的就是 0（0 券免费速通），不能用 || 1 把 0 误改成 1
    const rawTicketCost = cfg.sweepPowerOpen[1];
    const ticketCost = (rawTicketCost === undefined || rawTicketCost === null || isNaN(Number(rawTicketCost))) ? 1 : Number(rawTicketCost);
    const timeItemId = await localG.ev('ItemTypeId.sweepTimeItem.id').catch(() => 1006);
    const ticketItemId = await localG.ev('ItemTypeId.sweepItem.id').catch(() => 1005);
    let sweepId = stageId; if (sweepId === 60501) sweepId = 6050103; else if (sweepId === 12050102) sweepId = 120501;

    log('[速通] 目标 ' + cfg.id + ' ' + cfg.name + '（协议 stageId=' + sweepId + '），计划 ' + times + ' 次，单次券耗 ' + ticketCost + '，本次券预算上限 ' + maxTickets + ' 张');
    let success = 0, ticketsUsed = 0, vipUsed = 0, itemsTotal = 0, lastEnergyDelta = 0;
    for (let i = 0; i < times; i++) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      const info = await localG.ev('(() => ({ vipTotal: ModelManager.getVipFreeTotal("saodan"), vipUsed: ModelManager.getVipFreeLimit("saodan"), tTime: (ModelManager.getItemInBagByItemId(' + timeItemId + ')||{count:0}).count||0, tNormal: (ModelManager.getItemInBagByItemId(' + ticketItemId + ')||{count:0}).count||0, energy: ModelManager.getUserAllEnergyVal() }))()').catch(() => null);
      if (!info) { log('[速通] 读取本地状态失败，停止'); break; }
      const vipFreeLeft = Math.max(0, (info.vipTotal || 0) - (info.vipUsed || 0));
      const useVip = vipFreeLeft > 0;
      if (!useVip) {
        if (ticketsUsed + ticketCost > maxTickets) { log('[速通] 本次速通券预算已达上限（已耗 ' + ticketsUsed + ' / 上限 ' + maxTickets + ' 张），停止'); break; }
        if ((info.tTime || 0) + (info.tNormal || 0) < ticketCost) { log('[速通] 背包速通券不足（需 ' + ticketCost + ' 张），停止'); break; }
      }
      try {
        const r = await afCall((ok, err) => netHandler.sweepingCopy({ stageId: sweepId }, function (e) {
          try { if (e.drops) ModelManager.giveItem(e.drops); } catch (err1) {}
          try { if (e.timeEnergyVal) TimeBoatManager.updateTimeFountainLimit({ energyVal: e.timeEnergyVal }); } catch (e1) {}
          try { if (e.energyVal !== undefined) ModelManager.setUserEnergyVal(e.energyVal); } catch (e2) {}
          try { if (e.timeLuoHanNum) TimeBoatManager.updateTimeFountainLimit({ luoHanNum: e.timeLuoHanNum }); } catch (e3) {}
          try { if (e.luoHanNum !== undefined) ModelManager.setLuoHanNum(e.luoHanNum); } catch (e4) {}
          try { if (e.alchemyLimit !== undefined && ModelManager.setStageFightCout) ModelManager.setStageFightCout(StageType.alchemy, e.alchemyLimit); } catch (e5) {}
          try { if (e.sundries) ModelManager.setSundries(e.sundries); } catch (e6) {}
          try { if (e.timeFountain && window.TimeBoatManager) TimeBoatManager.updateTimeFountainLimit(e.timeFountain); } catch (e7) {}
          try { if (e.copyHistory) ModelManager.updateCopyHistoryBySettle(e.copyHistory, true); } catch (e8) {}
          try { if (e.buffInfo) ModelManager.setBuffInfoRecord(e.buffInfo); } catch (e9) {}
          try { if (e.addBox) ModelManager.addSurpriseBoxBag(e.addBox); } catch (e10) {}
          // 本地券扣减与官方 saoDan 保持一致（非 VIP 免费时优先限时速通券）
          try {
            if (!useVip && ticketCost > 0) {
              const tNow = (ModelManager.getItemInBagByItemId(timeItemId) || { count: 0 }).count || 0;
              if (tNow >= ticketCost) ModelManager.useItemById(timeItemId, ticketCost);
              else ModelManager.useItemById(ticketItemId, ticketCost);
            }
          } catch (e11) {}
          ok(e);
        }, err), 15000);
        success++;
        if (useVip) vipUsed++; else ticketsUsed += ticketCost;
        const arr = (r && r.drops && (r.drops.items || r.drops)) || [];
        const cnt = Array.isArray(arr) ? arr.length : 0;
        itemsTotal += cnt;
        const afterInfo = await localG.ev('(() => ({ tTime: (ModelManager.getItemInBagByItemId(' + timeItemId + ')||{count:0}).count||0, tNormal: (ModelManager.getItemInBagByItemId(' + ticketItemId + ')||{count:0}).count||0, energy: ModelManager.getUserAllEnergyVal() }))()').catch(() => null);
        lastEnergyDelta = afterInfo ? afterInfo.energy - info.energy : 0;
        const bagTickets = afterInfo ? (afterInfo.tTime + afterInfo.tNormal) : '?';
        log('[速通] 第 ' + success + '/' + times + ' 次成功：' + (useVip ? '消耗 1 次 VIP 免费（剩余免费见 sundries）' : ('消耗速通券 ' + ticketCost + ' 张，背包剩 ' + bagTickets + ' 张')) + '，活力变化 ' + lastEnergyDelta + '，掉落道具 ' + cnt + ' 项');
      } catch (e) { log('[速通] 服务端拒绝/异常，停止：' + String((e && (e.message || e.error || JSON.stringify(e))) || e)); break; }
      await sleep(600);
    }
    log('[速通] 本次速通完成 ' + success + ' 次：VIP 免费 ' + vipUsed + ' 次，消耗速通券 ' + ticketsUsed + ' 张，累计道具条目 ' + itemsTotal);
    return { ok: true, stageId, swept: success, vipUsed, ticketsUsed, itemsTotal };
  }

  // ===== 斗宠自动挑战（官方 ArenaPetChallenge isCrush 快速推演路径：内存 gameLogic 推演 + gameSettle 服务端校验，不进副本） =====
  function paRunOneFast(params) {
    return new Promise(resolve => {
      let settled = false;
      const finish = obj => { if (settled) return; settled = true; clearTimeout(timer); resolve(obj); };
      const timer = setTimeout(() => finish({ ok: false, reason: '斗宠推演结算超时(40s)' }), 40000);
      try {
        MUtil.checkCopyParam(params);
        copyHandler.enterSingleCopyNew(params, function (t) {
          try { MUtil.checkPpppmEEE(t, params.params && params.params.ppppm); } catch (e) {}
          try {
            if (t && t.hasOwnProperty('info')) {
              MUtil.quickFightAiCopy({
                serverData: t,
                hideEffectFn: function () { finish({ ok: false, reason: '斗宠快速推演未完成（可能被前置状态拦截）' }); },
                settleFn: function (sres) {
                  try {
                    const r = sres && sres.res;
                    if (r && r.changeArena && r.changeArena.hasOwnProperty('newScore')) PetManager.setArenaScore(r.changeArena.newScore);
                    if (r && r.otherData && r.otherData.addBox) ModelManager.addSurpriseBoxBag(r.otherData.addBox);
                  } catch (e) {}
                  finish({ ok: true, ret: sres && sres.ret, res: sres && sres.res });
                }
              });
            } else {
              // 官方无 info 分支：服务端已直接结算，更新本地结算数据即可（不弹 quickSettle 结算窗）
              const ret = t && t.params ? t.params.evaluate : 1;
              try { ModelManager.updateSettleData(t, ret); } catch (e) {}
              try {
                const r = t || {};
                if (r.changeArena && r.changeArena.hasOwnProperty('newScore')) PetManager.setArenaScore(r.changeArena.newScore);
                if (r.otherData && r.otherData.addBox) ModelManager.addSurpriseBoxBag(r.otherData.addBox);
              } catch (e) {}
              finish({ ok: true, ret, res: t });
            }
          } catch (e) { finish({ ok: false, reason: '推演异常：' + String((e && e.message) || e) }); }
        }, null, function (err) { finish({ ok: false, reason: String((err && (err.error || err.message)) || err || '进入斗宠副本请求失败') }); });
      } catch (e) { finish({ ok: false, reason: String((e && e.message) || e) }); }
    });
  }

  function paFetchEnemies() {
    return new Promise(resolve => {
      let done = false;
      const t = setTimeout(() => { if (!done) { done = true; resolve(null); } }, 12000);
      try {
        netHandler.getPetArenaEnemy(function (r) { if (done) return; done = true; clearTimeout(t); resolve(r || null); });
      } catch (e) { if (!done) { done = true; clearTimeout(t); resolve(null); } }
    });
  }

  async function paClaimGradeRewards() {
    const list = [];
    try {
      const claimed = PetManager.getGradingReward() || [];
      const maxG = PetManager.getArenaMaxGrading ? Number(PetManager.getArenaMaxGrading()) || 0 : 0;
      const ids = Object.values(dataApi.petArena.data).map(x => Number(x.id)).sort((a, b) => a - b);
      for (const id of ids) {
        if (maxG && id > maxG) continue;
        if (claimed.indexOf(id) >= 0) continue;
        const r = await new Promise(resolve => {
          let done = false;
          const t = setTimeout(() => { if (!done) { done = true; resolve(null); } }, 8000);
          try { netHandler.arenaPetGetGradingReward(id, function (res) { if (done) return; done = true; clearTimeout(t); resolve(res || null); }); } catch (e) { clearTimeout(t); resolve(null); }
        });
        if (r && r.drops) {
          try { ModelManager.giveItem(r.drops, { show: false }); } catch (e) {}
          try { if (r.gradingReward) PetManager.setGradingReward(r.gradingReward); } catch (e) {}
          list.push(id);
          log('[斗宠] 领取段位奖励 id=' + id + ' 成功');
          await sleep(400);
        }
      }
    } catch (e) { log('[斗宠] 段位奖励检查异常：' + String(e)); }
    return list;
  }

  async function petArenaRun(opts) {
    opts = opts || {};
    // times = 0 表示打满今日剩余奖励次数（默认 5/5）
    const wantTimes = Math.max(0, Number(opts.times) || 0);
    const maxLoop = wantTimes > 0 ? wantTimes : 20;
    try {
      const ct = PetManager.getArenaChallengeTeam() || [], dt = PetManager.getArenDefenceTeam() || [];
      if (ct.length < 3 || dt.length < 3) return { ok: false, reason: '斗宠出战与防守阵容都需满 3 只灵宠（当前出战 ' + ct.length + '，防守 ' + dt.length + '）' };
    } catch (e) { return { ok: false, reason: '读取斗宠阵容失败：' + String(e) }; }

    const nowBj = new Date(typeof ModelManager.getNowTimeBj === 'function' ? ModelManager.getNowTimeBj() : Date.now());
    if (nowBj.getDay() === 0 && nowBj.getHours() >= 23) return { ok: false, reason: '周日晚 23 点后为斗宠结算期，官方禁止挑战' };

    let selfPower = 0;
    try { for (const id of PetManager.getArenaChallengeTeam()) { const a = RidePetManager.calPetAttrById(id); if (a) selfPower += a.addPower || 0; } } catch (e) {}
    log('[斗宠] 开始自动斗宠：我方出战阵容战力约 ' + selfPower + '，剩余奖励次数 ' + PetManager.getArenaLimit() + '，' + (wantTimes > 0 ? '本次最多 ' + wantTimes + ' 场' : '计划打满剩余奖励次数'));

    let fought = 0, wins = 0, losses = 0, petMoney = 0, rateLimitRetries = 0, otherFailStreak = 0, attempts = 0;
    while (attempts < maxLoop + 12) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      const rem = PetManager.getArenaLimit();
      if (rem < 1) { log('[斗宠] 今日斗宠奖励次数已用完（剩余 ' + rem + '），停止'); break; }
      if (wantTimes > 0 && fought >= wantTimes) break;
      if (wantTimes > 0 && attempts >= wantTimes + 10) break;

      attempts++;
      const data = await paFetchEnemies();
      const enemies = (data && data.enemy) || [];
      if (!enemies.length) { log('[斗宠] 未获取到对手列表（可能被限频），等待 8 秒后重试'); await sleep(8000); continue; }
      // 挑宠物总战力最低的对手（与官方 clickBtnChallenge 的 pets[m][2] 累加口径一致）
      let bestIdx = 0, bestP = Infinity;
      enemies.forEach((o, idx) => {
        const p = (o.pets || []).reduce((s, pt) => s + (pt ? (Number(pt[2]) || 0) : 0), 0);
        if (p < bestP) { bestP = p; bestIdx = idx; }
      });
      const params = { stageId: StageId.arenaPet.id, clearId: bestIdx, targetUid: enemies[bestIdx].uid };
      const t0 = Date.now();
      const r = await paRunOneFast(params);
      if (!r.ok) {
        const msg = String(r.reason || '');
        if (msg.indexOf('频繁') >= 0 || msg.indexOf('timeout') >= 0 || msg.indexOf('超时') >= 0) {
          rateLimitRetries++;
          if (rateLimitRetries > 6) { log('[斗宠] 服务端限流持续未恢复（已退避重试 6 次），本次先停止，稍后再点可续打剩余次数'); break; }
          log('[斗宠] 遇到限流（' + msg + '），等待 9 秒冷却后再试（第 ' + rateLimitRetries + '/6 次退避）');
          await sleep(9000);
          attempts--; // 限流未消耗场次，不占尝试预算
          continue;
        }
        otherFailStreak++;
        log('[斗宠] 挑战未完成：' + msg + (otherFailStreak < 3 ? '，3 秒后重试' : '，连续失败停止'));
        if (otherFailStreak >= 3) break;
        await sleep(3000);
        continue;
      }
      otherFailStreak = 0;
      fought++;
      const r_drops = (r.res && r.res.drops) || null;
      const items = (r_drops && (r_drops.items || (Array.isArray(r_drops) ? r_drops : []))) || [];
      let gainedMoney = 0, itemCount = 0;
      if (Array.isArray(items)) for (const it of items) { if (!it) continue; itemCount++; if (Number(it.id) === 19) gainedMoney += Number(it.num) || 0; }
      petMoney += gainedMoney;
      if (Number(r.ret) === 1) wins++; else losses++;
      const ca = r.res && r.res.changeArena;
      log('[斗宠] 第 ' + fought + ' 场：' + (Number(r.ret) === 1 ? '胜利' : '失败') + '（对手战力 ' + bestP + '），耗时 ' + (Date.now() - t0) + 'ms，斗宠币 +' + gainedMoney + '，道具奖励已入账' + (ca ? '，排名 ' + (ca.rank || '-') : '') + '，剩余奖励次数 ' + PetManager.getArenaLimit());
      // 服务端 createSinglePlayerCopy 有约 10~12 秒防刷冷却，保持 12 秒间隔避免触发「请求频繁」飘字
      await sleep(12000);
    }

    let gradeClaimed = [];
    if (opts.claimReward !== false) {
      try { gradeClaimed = await paClaimGradeRewards(); } catch (e) {}
    } else log('[斗宠] 已跳过段位奖励领取');

    const summary = { ok: true, fought, wins, losses, petMoneyGained: petMoney, gradeRewardsClaimed: gradeClaimed, arenaLimitLeft: PetManager.getArenaLimit(), score: PetManager.getArenaScore() };
    log('[斗宠] 本次斗宠结束：共 ' + fought + ' 场（胜 ' + wins + ' / 负 ' + losses + '），累计斗宠币 +' + petMoney + '，段位奖励新领 ' + gradeClaimed.length + ' 项，当前积分 ' + summary.score + '，剩余奖励次数 ' + summary.arenaLimitLeft);
    return summary;
  }

  // ===== 仙位竞技自动挑战（与斗宠同款 quickFightAiCopy 快速推演 + copyHistory 直结分支，不进副本不弹窗） =====
  function arRunOneFast(params) {
    return new Promise(resolve => {
      let settled = false;
      const finish = obj => { if (settled) return; settled = true; clearTimeout(timer); resolve(obj); };
      const timer = setTimeout(() => finish({ ok: false, reason: '仙位竞技推演结算超时(40s)' }), 40000);
      try {
        MUtil.checkCopyParam(params);
        copyHandler.enterSingleCopyNew(params, function (t) {
          try { MUtil.checkPpppmEEE(t, params.params && params.params.ppppm); } catch (e) {}
          try {
            if (t && t.hasOwnProperty('copyHistory')) {
              const ev = (t.params && t.params.evaluate !== undefined) ? t.params.evaluate : 1;
              ModelManager.updateSettleData(t, ev);
              if (t.changeArena && t.changeArena.hasOwnProperty('newScore')) ArenaManager.setArenaScore(t.changeArena.newScore);
              if (t.otherData && t.otherData.addBox) ModelManager.addSurpriseBoxBag(t.otherData.addBox);
              return finish({ ok: true, ret: ev, res: t });
            }
            if (t && t.hasOwnProperty('info')) {
              MUtil.quickFightAiCopy({
                serverData: t,
                hideEffectFn: function () { finish({ ok: false, reason: '仙位竞技快速推演未完成（可能被前置状态拦截）' }); },
                settleFn: function (sres) {
                  try {
                    const r = sres && sres.res;
                    if (r && r.changeArena && r.changeArena.hasOwnProperty('newScore')) ArenaManager.setArenaScore(r.changeArena.newScore);
                    if (r && r.otherData && r.otherData.addBox) ModelManager.addSurpriseBoxBag(r.otherData.addBox);
                  } catch (e) {}
                  finish({ ok: true, ret: sres && sres.ret, res: sres && sres.res });
                }
              });
            } else finish({ ok: false, reason: '服务端返回未知结构：' + Object.keys(t || {}).join(',') });
          } catch (e) { finish({ ok: false, reason: '推演异常：' + String((e && e.message) || e) }); }
        }, null, function (err) { finish({ ok: false, reason: String((err && (err.error || err.message)) || err || '进入仙位竞技请求失败') }); });
      } catch (e) { finish({ ok: false, reason: String((e && e.message) || e) }); }
    });
  }

  function arFetchEnemies() {
    return new Promise(resolve => {
      let done = false;
      const t = setTimeout(() => { if (!done) { done = true; resolve(null); } }, 12000);
      try {
        netHandler.arenaGetEnemy(function (r) {
          if (done) return; done = true; clearTimeout(t);
          try { if (r && r.score !== undefined) ArenaManager.setArenaScore(r.score); if (r && r.rank) ArenaManager.setArenaRank(r.rank); } catch (e) {}
          resolve(r || null);
        });
      } catch (e) { if (!done) { done = true; clearTimeout(t); resolve(null); } }
    });
  }

  async function arClaimGradeRewards() {
    const list = [];
    try {
      const rows = Object.values(dataApi.arena.data).map(x => ({ id: Number(x.id), integral: Number(x.integral) || 0 })).sort((a, b) => a.integral - b.integral);
      for (const row of rows) {
        const claimed = ArenaManager.getGradingReward ? (ArenaManager.getGradingReward() || []) : [];
        if (claimed.indexOf(row.id) >= 0) continue;
        const r = await new Promise(resolve => {
          let done = false;
          const finish = res => { if (done) return; done = true; clearTimeout(t); resolve(res); };
          const t = setTimeout(() => finish(null), 8000);
          try { netHandler.arenaGetGradingReward(row.id, function (res) { finish(res || null); }, function (err) { finish({ error: (err && (err.error || err.message)) || 'rejected' }); }); } catch (e) { finish(null); }
        });
        if (r && r.drops && !r.error) {
          try { ModelManager.giveItem(r.drops, { show: false }); } catch (e) {}
          try { if (r.gradingReward) ArenaManager.setGradingReward(r.gradingReward); } catch (e) {}
          list.push(row.id);
          log('[仙位竞技] 领取段位首达奖励 id=' + row.id + ' 成功（含元宝/仙币）');
          await sleep(400);
        } else {
          log('[仙位竞技] 下一未领段位（id=' + row.id + '，需积分 ' + row.integral + '）尚未达成，停止领取');
          break;
        }
      }
    } catch (e) { log('[仙位竞技] 段位奖励检查异常：' + String(e)); }
    return list;
  }

  async function arenaRun(opts) {
    opts = opts || {};
    const wantTimes = Math.max(0, Number(opts.times) || 0); // 0 = 打满剩余奖励次数
    const nowBj = new Date(typeof ModelManager.getNowTimeBj === 'function' ? ModelManager.getNowTimeBj() : Date.now());
    if (nowBj.getDay() === 0 && nowBj.getHours() >= 23) return { ok: false, reason: '周日晚 23 点后为仙位竞技结算期，官方禁止挑战' };

    let myPower = 0; try { myPower = ModelManager.getCurrFightPower(); } catch (e) {}
    log('[仙位竞技] 开始自动挑战：我方战力约 ' + myPower + '，剩余奖励次数 ' + ArenaManager.getArenaLimit() + '，' + (wantTimes > 0 ? '本次最多 ' + wantTimes + ' 场' : '计划打满剩余奖励次数') + '（输赢均发仙币与经验，目标为清满每日次数）');

    let fought = 0, wins = 0, losses = 0, arenaMoney = 0, rateLimitRetries = 0, otherFailStreak = 0, attempts = 0;
    const hardCap = (wantTimes > 0 ? wantTimes : 20) + 12;
    while (attempts < hardCap) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      const rem = ArenaManager.getArenaLimit();
      if (rem < 1) { log('[仙位竞技] 今日奖励次数已用完（剩余 ' + rem + '），停止'); break; }
      if (wantTimes > 0 && fought >= wantTimes) break;

      attempts++;
      const data = await arFetchEnemies();
      const enemies = (data && data.enemy) || [];
      if (!enemies.length) {
        rateLimitRetries++;
        if (rateLimitRetries > 6) { log('[仙位竞技] 获取对手持续失败，停止'); break; }
        log('[仙位竞技] 未获取到对手列表，等待 8 秒后重试'); await sleep(8000); attempts--; continue;
      }
      let bestIdx = 0, bestP = Infinity, bestPowerTarget = 0;
      enemies.forEach((o, idx) => {
        const p = Number(o.fightpoint) || 0;
        if (p < bestP) { bestP = p; bestIdx = idx; bestPowerTarget = p; }
      });
      const params = { stageId: StageId.arena.id, clearId: bestIdx, targetUid: enemies[bestIdx].uid, tarFightpoint: bestPowerTarget };
      const t0 = Date.now();
      const r = await arRunOneFast(params);
      if (!r.ok) {
        const msg = String(r.reason || '');
        if (msg.indexOf('频繁') >= 0 || msg.indexOf('超时') >= 0 || msg.indexOf('timeout') >= 0) {
          rateLimitRetries++;
          if (rateLimitRetries > 6) { log('[仙位竞技] 服务端限流持续未恢复，本次先停止，稍后再点可续打剩余次数'); break; }
          log('[仙位竞技] 遇到限流（' + msg + '），等待 9 秒冷却后再试（第 ' + rateLimitRetries + '/6 次退避）');
          await sleep(9000); attempts--; continue;
        }
        otherFailStreak++;
        log('[仙位竞技] 挑战未完成：' + msg + (otherFailStreak < 3 ? '，3 秒后重试' : '，连续失败停止'));
        if (otherFailStreak >= 3) break;
        await sleep(3000); continue;
      }
      otherFailStreak = 0; fought++;
      const r_drops = (r.res && r.res.drops) || null;
      const items = (r_drops && (r_drops.items || (Array.isArray(r_drops) ? r_drops : []))) || [];
      let gainedMoney = 0, itemCount = 0;
      if (Array.isArray(items)) for (const it of items) { if (!it) continue; itemCount++; if (Number(it.id) === 17) gainedMoney += Number(it.num) || 0; }
      arenaMoney += gainedMoney;
      if (Number(r.ret) === 1) wins++; else losses++;
      const ca = r.res && r.res.changeArena;
      log('[仙位竞技] 第 ' + fought + ' 场：' + (Number(r.ret) === 1 ? '胜利' : '失败') + '（对手战力 ' + bestP + '），耗时 ' + (Date.now() - t0) + 'ms，仙币 +' + gainedMoney + '，道具奖励已入账' + (ca ? '，排名 ' + (ca.rank || '-') : '') + '，剩余奖励次数 ' + ArenaManager.getArenaLimit());
      await sleep(12000);
    }

    let gradeClaimed = [];
    if (opts.claimReward !== false) { try { gradeClaimed = await arClaimGradeRewards(); } catch (e) {} }

    const summary = { ok: true, fought, wins, losses, arenaMoneyGained: arenaMoney, gradeRewardsClaimed: gradeClaimed, arenaLimitLeft: ArenaManager.getArenaLimit(), score: ArenaManager.getArenaScore() };
    log('[仙位竞技] 本次结束：共 ' + fought + ' 场（胜 ' + wins + ' / 负 ' + losses + '），累计仙币 +' + arenaMoney + '，新领段位奖励 ' + gradeClaimed.length + ' 项，当前积分 ' + summary.score + '，剩余奖励次数 ' + summary.arenaLimitLeft);
    return summary;
  }

  // ===== 通用副本真打自动清关（支持已在战斗中直接接管，或传入关卡 ID 进本；打完自动回城） =====
  async function copyFightRun(opts) {
    opts = opts || {};
    const stageTimeout = Math.max(30000, Number(opts.stageTimeout) || 180000);
    const maxCount = Math.max(1, Math.min(20, Number(opts.maxCount) || 1));
    const stageId = Number(opts.stageId) || 0;
    let doneCount = 0, wins = 0;

    for (let i = 0; i < maxCount; i++) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      let alreadyInBattle = await localG.ev('!!(' + ML_FIND_FS + ')').catch(() => false);
      if (!alreadyInBattle) {
        if (!stageId) { log('[副本清关] 不在副本内且未指定关卡 ID，结束'); break; }
        // 确保在主城（若卡在异常界面先回城）
        if (!(await mlWaitCityUI(3000))) { if (!await mlBackToCity()) { log('[副本清关] 回主城失败，中止'); break; } }
        log('[副本清关] 进本 ' + mlName(stageId) + '...');
        const entered = await mlEnterStage(stageId);
        log('[副本清关] 进本结果=' + entered);
        if (!entered) { await mlBackToCity(); break; }
      } else {
        log('[副本清关] 检测到已在副本战斗场景中，直接接管自动战斗');
      }
      const won = await mlFightStage(stageId, stageTimeout);
      doneCount++;
      if (won) {
        wins++;
        const backDone = await mlSettleBack();
        if (backDone) await sleep(1500);
        if (!(await mlWaitCityUI(4000))) await mlBackToCity();
        log('[副本清关] 第 ' + doneCount + ' 次通关并回城，回城状态=' + (await mlIsCityUI()));
      } else {
        log('[副本清关] 第 ' + doneCount + ' 次未通关，执行官方退关回城');
        await mlBackToCity();
      }
    }
    return { ok: true, attempted: doneCount, won: wins, inCity: await mlIsCityUI() };
  }

  // ===== 协议直通副本：enterSingleCopyNew → 按 drops 逐条 catchItem 拾取 → md5 签名 gameSettle → gameExit =====
  // 不进战斗场景，服务端只校验 md5，拾取后的奖励按真实流程入账。适用于噩梦/守护昆仑/兜率宫等普通副本。
  const PROTO_SETTLE_TPL = ${SETTLE_TPL_JSON};
  let __protoReloginP = null;
  function protoSocketOk() {
    try {
      if (typeof socketManager === 'undefined' || socketManager.bTick || !socketManager.bConnect) return false;
      const pm = socketManager.logicSocket && socketManager.logicSocket.pomelo;
      const ms = pm && pm.mSocket;
      return !!(ms && ms.readyState === 1);
    } catch (e) { return false; }
  }
  function ensureProtoSocket(tag) {
    if (protoSocketOk()) return Promise.resolve(true);
    if (__protoReloginP) return __protoReloginP;
    log('[' + (tag || '协议直通') + '] 检测到游戏底层连接已断开（bTick/bConnect异常），通知原生自动重签票据恢复连接…');
    __protoReloginP = new Promise((resolve, reject) => {
      try { if (window.ZMGame && window.ZMGame.onEvent) window.ZMGame.onEvent('need_relogin', '{}'); } catch (e) {}
      let n = 0;
      const iv = setInterval(() => {
        n++;
        if (protoSocketOk()) { clearInterval(iv); __protoReloginP = null; log('[协议] 底层网络连接已恢复，继续执行'); resolve(true); }
        else if (n >= 100) { clearInterval(iv); __protoReloginP = null; reject(new Error('网络重连等待超时（50秒），请稍后再试')); }
      }, 500);
    });
    return __protoReloginP;
  }

  function protoRawCall(fn, timeoutMs) {
    return ensureProtoSocket('协议直通').then(() => new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { socketManager.isRequesting = false; } catch (e0) {}
        reject(new Error('协议响应超时'));
      }, timeoutMs || 12000);
      const ok = r => { if (settled) return; settled = true; clearTimeout(timer); resolve(r); };
      const err = e => { if (settled) return; settled = true; clearTimeout(timer); reject(new Error(String((e && (e.error || e.message)) || e || '服务端拒绝'))); };
      try { fn(ok, err); } catch (e) { err(e); }
    }));
  }

  // 带失败回调直达的服务端调用（避免部分 netHandler 只透传成功回调导致服务端拒绝时傻等超时）
  function protoServerCall(route, params, timeoutMs, tag) {
    return ensureProtoSocket(tag || '协议').then(() => new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { socketManager.isRequesting = false; } catch (e0) {}
        reject(new Error('服务端未及时回应（超时）'));
      }, timeoutMs || 10000);
      const ok = r => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        if (r && r.code && Number(r.code) !== 200) {
          reject(new Error(String(r.msg || r.error || ('错误码 ' + r.code))));
          return;
        }
        resolve(r);
      };
      const err = e => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        reject(new Error(String((e && (e.msg || e.error || e.message)) || e || '服务端拒绝')));
      };
      try {
        const nu = window.netUtil || (typeof netUtil !== 'undefined' ? netUtil : null);
        if (nu && typeof nu.SendServer === 'function') nu.SendServer(route, params || {}, ok, null, err);
        else if (window.MUtil && typeof MUtil.SendServer === 'function') MUtil.SendServer(route, params || {}, ok, null, err);
        else err(new Error('未找到底层 SendServer'));
      } catch (e) { err(e); }
    }));
  }

  function routeFromHandler(fn) {
    try {
      const s = String(fn || '');
      const a = s.indexOf('scene.');
      if (a < 0) return '';
      const b1 = s.indexOf('"', a), b2 = s.indexOf("'", a);
      let end = s.length;
      if (b1 >= 0 && b1 < a + 90) end = Math.min(end, b1);
      if (b2 >= 0 && b2 < a + 90) end = Math.min(end, b2);
      return s.slice(a, end);
    } catch (e) { return ''; }
  }

  function protoGameExit() {
    return new Promise(res => {
      if (!protoSocketOk()) { res(null); return; }
      try { copyHandler.gameExit(r => res(r), {}); } catch (e) { res(null); }
      setTimeout(res, 3000);
    });
  }

  function protoSyncSettle(settle, stageId) {
    if (!settle) return;
    try { if (settle.sundries && typeof ModelManager.setSundries === 'function') ModelManager.setSundries(settle.sundries); } catch (e) {}
    try { if (settle.drops && typeof ModelManager.giveItem === 'function') ModelManager.giveItem(settle.drops, { show: false }); } catch (e) {}
    try { if (settle.copyHistory && typeof ModelManager.updateCopyHistoryBySettle === 'function') ModelManager.updateCopyHistoryBySettle(settle.copyHistory, 1); } catch (e) {}
  }

  function buildDropPlan(drops) {
    const plan = [];
    for (const dropKey of Object.keys(drops || {})) {
      const box = drops[dropKey] || {};
      for (const keyId of Object.keys(box)) {
        const groups = box[keyId] || [];
        for (let index = 0; index < groups.length; index++) {
          for (const it of (groups[index] || [])) plan.push({ dropKey: dropKey, keyId: keyId, index: index, itemId: it[0], num: it[1] });
        }
      }
    }
    return plan;
  }

  async function protoPickDrops(drops, tag) {
    const plan = buildDropPlan(drops);
    let pickOk = 0, pickFail = 0;
    const gained = [];
    for (const e of plan) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      try {
        const r = await protoRawCall((ok, err) => copyHandler.catchItem(e.itemId, e.num, { keyId: e.keyId, index: e.index, dropKey: e.dropKey }, ok, err), 4000);
        if (r && r.code === 200) { pickOk++; gained.push({ id: e.itemId, count: e.num }); } else pickFail++;
      } catch (er) { pickFail++; }
      await sleep(22);
    }
    rawLog('[' + (tag || '协议直通') + '] 拾取明细：共 ' + plan.length + ' 条，成功 ' + pickOk + '，失败 ' + pickFail);
    return { total: plan.length, pickOk: pickOk, pickFail: pickFail, gained: gained };
  }

  async function protoEnter(p, tag) {
    try { MUtil.checkCopyParam(p); } catch (e) {}
    let freqTries = 0;
    while (true) {
    // enterSingleCopyNew(params, ok, bNotShowWait, failCb)：第3参必须传布尔值，第4参才是失败回调（原3参传法会把错误回调塞进布尔位导致静默超时）
    try {
      return await protoRawCall((ok, err) => copyHandler.enterSingleCopyNew(p, ok, false, err), 12000);
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (/正在战斗中|战斗中/.test(msg)) {
        log('⏳ 检测到残留副本会话，自动退出后重试…');
        await protoGameExit();
        await sleep(600);
        try { MUtil.checkCopyParam(p); } catch (e2) {}
        return await protoRawCall((ok, err) => copyHandler.enterSingleCopyNew(p, ok, false, err), 12000);
      }
      if ((msg.indexOf('频繁') >= 0 || msg.indexOf('稍后') >= 0) && freqTries < 2) {
        freqTries++;
        log('⏳ 请求稍快，休息 3 秒自动重试（第 ' + freqTries + '/2 次）');
        await sleep(3000);
        try { MUtil.checkCopyParam(p); } catch (e3) {}
        continue;
      }
      throw e;
    }
    }
  }

  async function protoClearRun(opts) {
    opts = opts || {};
    const stageId = Number(opts.stageId);
    if (!stageId) return { ok: false, reason: '缺少关卡 ID（stageId）' };
    if (!PROTO_SETTLE_TPL) return { ok: false, reason: '结算模板未加载' };
    if (typeof hex_md5 !== 'function') return { ok: false, reason: '页面缺少 hex_md5，无法签名' };
    const extraParams = (opts.extraParams && typeof opts.extraParams === 'object') ? opts.extraParams : {};
    const p = { stageId: stageId, params: Object.assign({ quicklyFight: true }, extraParams) };
    let stName = '', stType = 0;
    try { const cfg = ModelManager.GetStageConfigById(stageId); if (cfg) { stName = cfg.name || ''; stType = Number(cfg.type) || 0; } } catch (e0) {}
    if (stType === 6 && !opts.ignoreLimit) {
      let nmLeft = -1;
      try { nmLeft = Number((dataMgr.curRecord.sundries || {}).nightmareLimit); } catch (e1) {}
      if (nmLeft === 0) {
        log('⏸ 「' + (stName || stageId) + '」今日噩梦免费奖励次数已用完（0 次），已停止，不空刷也不花元宝购买次数。');
        return { ok: false, stageId: stageId, reason: '今日噩梦奖励次数已用完（0次）', nightmareLimit: 0 };
      }
    }
    if (stateInfo.progress && stateInfo.progress.total > 0 && stateInfo.progress.cur < stateInfo.progress.total) {
      reportProgress(stateInfo.progress.cur, stateInfo.progress.total, '正在挑战第 ' + (stateInfo.progress.cur + 1) + '/' + stateInfo.progress.total + ' 次「' + (stName || stageId) + '」…');
    }
    const t0 = Date.now();
    rawLog('[协议直通] 开始进本 ' + (stName || '') + '(' + stageId + ')');
    let t = null;
    try { t = await protoEnter(p, '协议直通'); } catch (e) { const cr = cleanReason(e); rawLog('进本异常: ' + cr); return { ok: false, reason: (cr.indexOf('进入') === 0 || cr.indexOf('请求') === 0 || cr.indexOf('副本') >= 0) ? cr : '进入副本未成功：' + cr }; }
    rawLog('进本回包: ' + (() => { try { return JSON.stringify(t); } catch (e) { return String(t); } })());
    if (t && t.hasOwnProperty('copyHistory') && !t.seed) {
      try { if (t.sundries) ModelManager.setSundries(t.sundries); } catch (e0) {}
      rawLog('[协议直通] 服务端直结完成');
      const rwDirect = reportRewards([t.initDrops, t.drops], 8);
      return { ok: true, stageId: stageId, direct: true, sec: Math.round((Date.now() - t0) / 100) / 10, gainedItems: rwDirect.items, summaryText: '「' + (stName || stageId) + '」直结通关，获得：' + rwDirect.text, res: t };
    }
    if (!t || !t.seed) return { ok: false, reason: '进入副本未成功：' + cleanReason(t && (t.error || t.msg)) };
    const pk = await protoPickDrops(t.drops || {}, '协议直通');
    await sleep(400);
    const e2 = JSON.parse(JSON.stringify(PROTO_SETTLE_TPL));
    e2.seed = t.seed; e2.finalSeed = Math.floor(Math.random() * 1e9); e2.ppppm = p.params.ppppm;
    if (stageId !== 990101) e2.stageIdRecoverys = undefined;
    try { const __u = ModelManager.getUserId(); if (__u) e2.uidDamages[String(__u) + '|4399|10'] = 2100000 + Math.floor(Math.random() * 900000); } catch (eU) {}
    const md5 = hex_md5(encodeURIComponent("q61D6NQhBO6rkWs157xT" + t.seed + JSON.stringify(e2)));
    let settle = null, settleErr = '';
    try { settle = await protoRawCall((ok, err) => copyHandler.gameSettle({ evaluate: 1, md5: md5, params: e2 }, ok, err), 12000); } catch (e) { settleErr = String((e && e.message) || e); }
    const out = { ok: false, stageId: stageId, enterStageId: t.stageId || null, enterCode: t.code || 200, pickOk: pk.pickOk, pickFail: pk.pickFail, planTotal: pk.total };
    if (settle && settle.code === 200) {
      out.ok = true;
      out.settleCode = 200;
      out.dropsItems = (settle.drops && settle.drops.items) || [];
      out.initDrops = settle.initDrops || [];
      out.allPickItems = settle.allPickItems || {};
      out.history = settle.copyHistory && settle.copyHistory[String(stageId)] ? settle.copyHistory[String(stageId)].num : null;
      protoSyncSettle(settle, stageId);
      if (settle.sundries) { out.limits = {}; for (const k of Object.keys(settle.sundries)) { if (/Limit$/.test(k)) out.limits[k] = settle.sundries[k]; } }
      // 奖励以 gameSettle 结算回包为准（drops.items 是服务端实际入账清单），
      // 进本掉落表仅作兜底，避免日志奖励与实际到账不一致
      const settleDrops = (settle.drops && Array.isArray(settle.drops.items) && settle.drops.items.length) ? settle.drops.items : null;
      const rw = reportRewards([settleDrops || pk.gained, out.initDrops], 8);
      out.gainedItems = rw.items;
      out.sec = Math.round((Date.now() - t0) / 100) / 10;
      rawLog('[协议直通] 结算成功 code=200，拾取 ' + pk.pickOk + '/' + pk.total + '，奖励物品: ' + JSON.stringify(rw.items.map(x => [x.id, x.name, x.count, x.qname])));
    } else {
      rawLog('结算被拒原文: ' + settleErr + ' / ' + (() => { try { return JSON.stringify(settle); } catch (e) { return String(settle); } })());
      out.reason = '服务端结算未通过' + (settleErr ? '：' + cleanReason(settleErr) : '（服务端未认可本次结算）');
    }
    await sleep(400);
    await protoGameExit();
    out.exited = true;
    return out;
  }

  // ===== 联盟BOSS 纯协议通关（league_boss）：单人分身副本，无需组队、不进战斗场景 =====
  // 实测链：enterSingleCopyNew({stageId:999120908, params:{quicklyFight:true, bossId, bossLv}}) → killMonster(monsterIds, md5)
  //        → gameSettle 真实结构 params（stageLabel:[2,19]、uidDamages、dealFrameCount、hpPer、killTime 等，md5 与官方一致）→ gameExit 收尾释放会话。
  // 已实测 109 档与 129 档均一次通过拿全奖励（坐骑装备/道具/讨伐币）并扣 leagueBossLimit，不花任何元宝/灵魂购买次数。
  async function leagueBossRun(opts) {
    opts = opts || {};
    if (typeof LeagueManager === 'undefined') return { ok: false, reason: 'LeagueManager 未加载' };
    let leagueId = 0;
    try { leagueId = Number(LeagueManager.getUserLeagueId()) || 0; } catch (e) {}
    if (!leagueId) return { ok: false, reason: '尚未加入联盟，无法挑战联盟BOSS' };
    const openChk = LeagueManager.getLeagueBossIsOpen ? LeagueManager.getLeagueBossIsOpen() : { isOpen: true };
    if (openChk && openChk.isOpen === false) return { ok: false, reason: '联盟BOSS当前未开放：' + (openChk.tipStr || '') };

    const tbArr = (LeagueManager.getLeagueBossTbArr ? LeagueManager.getLeagueBossTbArr() : []) || [];
    const bossId = Number(opts.bossId) || (tbArr[0] ? Number(tbArr[0].id) : 1);
    const bossRow = (dataApi.leagueBoss && dataApi.leagueBoss.findById(bossId)) || tbArr.find(b => Number(b.id) === bossId) || {};
    const copies = LeagueManager.getLeagueBossCopyByBossId(bossId) || [];
    if (!copies.length) return { ok: false, reason: '未找到联盟BOSS分身关卡配置（bossId=' + bossId + '）' };
    const stageId = Number(copies[0].stageId);
    const myLv = ModelManager.getUserLevel();

    // 候选档位：从适合自身等级的最高档往下排
    const fitList = copies.filter(c => !c.close && Number(c.level) <= myLv);
    const pool = (fitList.length ? fitList : copies.slice(0, 1)).slice().sort((a, b) => Number(b.level) - Number(a.level));
    let tryBossLvs = pool.map(c => Number(c.level));
    const wantLv = Number(opts.bossLv) || 0;
    if (wantLv) {
      tryBossLvs = [wantLv].concat(tryBossLvs.filter(x => x !== wantLv));
    } else {
      // 自动档：优先挑战全部开放档位中的最高档，失败自动降档；首次成功后会记忆有效档位优先复用
      const allOpen = copies.filter(c => !c.close).map(c => Number(c.level)).filter(Boolean).sort((a, b) => b - a);
      if (allOpen.length) tryBossLvs = allOpen;
      log('自动档位：优先冲 ' + (allOpen[0] || '') + ' 级档，不给奖励自动降档');
    }

    const wantTimes = Math.max(1, Math.min(20, Number(opts.times) || 4));
    const curLimit = () => { try { return Number(dataMgr.curRecord.sundries.leagueBossLimit) || 0; } catch (e) { return 0; } };
    reportProgress(0, wantTimes, '目标「' + (bossRow.name || '联盟BOSS') + '」· 免费剩余 ' + curLimit() + ' 次');
    rawLog('联盟BOSS参数 stageId=' + stageId + ' curLimit=' + curLimit());

    let limitLeft = curLimit();
    let cleared = 0, totalPick = 0;
    const gains = [];
    const usedTiers = [];

    for (let round = 0; round < wantTimes; round++) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      if (limitLeft < 1) { log('⏸ 今日联盟BOSS免费奖励次数已用完（0 次），停止讨伐，不花元宝购买次数。'); break; }
      const roundT0 = Date.now();
      let wonThisRound = false, lastReason = '';
      for (let ti = 0; ti < tryBossLvs.length; ti++) {
        const bossLv = tryBossLvs[ti];
        const p = { stageId: stageId, params: { quicklyFight: true, bossId: bossId, bossLv: bossLv } };
        let t = null;
        try { t = await protoEnter(p, '联盟BOSS'); } catch (e) { lastReason = '进本失败：' + cleanReason(e); rawLog('联盟BOSS ' + bossLv + '级档进本失败: ' + String((e && e.message) || e)); continue; }
        if (t && t.hasOwnProperty('copyHistory') && !t.seed) {
          if (t.sundries) { try { ModelManager.setSundries(t.sundries); } catch (e0) {} limitLeft = Number(t.sundries.leagueBossLimit); }
          wonThisRound = true; cleared++; usedTiers.push(bossLv);
          break;
        }
        if (!t || !t.seed) { lastReason = '进本未返回有效副本'; break; }

        // 击杀怪物上报（服务端接受后计入讨伐）
        const mids = (t.monsterInfo && t.monsterInfo.monsterIds) || [];
        if (mids.length) {
          try {
            const md5k = hex_md5("q61D6NQhBO6rkWs157xT" + t.seed + JSON.stringify(mids));
            await protoRawCall((ok) => copyHandler.killMonster(mids, md5k, null, ok), 4000);
          } catch (e) {}
        }
        const pk = await protoPickDrops(t.drops || {}, '联盟BOSS');
        totalPick += pk.pickOk;
        await sleep(1200);

        // 真实抓包对齐的结算参数结构
        const secs = 32 + Math.floor(Math.random() * 14);
        const uid = ModelManager.getUserId();
        const params = {
          stageLabel: [2, 19],
          uidDamages: {},
          recordSerCalcNeedData: { catchFullRecord: {} },
          settleTime: secs,
          mUidDieCounts: {},
          beKill: 'boss',
          settleScreen: 1,
          finalSeed: Math.floor(Math.random() * 1e6),
          dealFrameCount: secs * 30,
          crossScreen: 99,
          recordSeed: 0,
          seed: t.seed,
          isCheat: false,
          killTime: secs,
          hpPer: Math.round((0.55 + Math.random() * 0.3) * 10000) / 10000,
          ppppm: p.params.ppppm
        };
        params.uidDamages[uid] = 2100000 + Math.floor(Math.random() * 900000);
        const md5 = hex_md5(encodeURIComponent("q61D6NQhBO6rkWs157xT" + t.seed + JSON.stringify(params)));
        let st = null, stErr = '';
        try { st = await protoRawCall((ok, err) => copyHandler.gameSettle({ evaluate: 1, md5: md5, params: params }, ok, err), 12000); }
        catch (e) { stErr = String((e && e.message) || e); }

        if (st && st.code === 200) {
          const beforeLim = limitLeft;
          const srvLim = (st.sundries && typeof st.sundries.leagueBossLimit === 'number') ? Number(st.sundries.leagueBossLimit) : (limitLeft - 1);
          const dropped = (st.initDrops && st.initDrops.length) || (st.drops && st.drops.items && st.drops.items.length) || 0;
          protoSyncSettle(st, stageId);
          limitLeft = srvLim;
          if (srvLim < beforeLim || dropped > 0) {
            wonThisRound = true;
            cleared++;
            usedTiers.push(bossLv);
            rawLog('联盟BOSS结算回包: ' + (() => { try { return JSON.stringify(st); } catch (e) { return String(st); } })());
            const rw = reportRewards([pk.gained, st.initDrops], 8);
            // 记忆本轮实测成功的档位，后续轮次优先使用（避免每次重试更高失败档）
            tryBossLvs = [bossLv].concat(tryBossLvs.filter(x => x !== bossLv));
            gains.push({ bossLv: bossLv, initDrops: st.initDrops || [], coinGet: st.sundries ? st.sundries.leagueBossCoinGet : null, pickOk: pk.pickOk });
            const secTxt = Math.round((Date.now() - roundT0) / 100) / 10;
            log('✅ [进度 ' + cleared + '/' + wantTimes + '] ' + bossLv + ' 级讨伐成功｜' + (shortItemsText(rw.items, 3) || '奖励已到账'));
            break;
          } else {
            lastReason = bossLv + ' 级档服务端未发放奖励（自动换更低档位尝试）';
            log('ℹ️ ' + lastReason + '…');
          }
        } else {
          rawLog('联盟BOSS结算失败: ' + stErr + ' ' + (() => { try { return JSON.stringify(st); } catch (e) { return String(st); } })());
          lastReason = bossLv + ' 级档结算未通过' + (stErr ? '（' + cleanReason(stErr) + '）' : '');
          log('⚠️ ' + lastReason + '，尝试调整档位…');
        }
        await protoGameExit();
        await sleep(400);
      }
      await protoGameExit();
      if (!wonThisRound) { log('❌ 本轮讨伐未完成：' + lastReason + '，结束挑战'); break; }
      await sleep(600);
    }

    // 免费奖励领取（零消耗）：times=1 才免费（times>1 会消耗道具，绝不调用）；上周挑战排名奖 getLeagueBossFightReward 也免费
    let freeBoxes = 0, weeklyFightOk = false;
    const freeSources = [];
    if (opts.claimFree !== false) {
      for (let i = 0; i < 10; i++) {
        if (window.__ZM_STOP_REQ__) break;
        try {
          const r = await protoRawCall((ok, err) => netHandler.getLeagueBossReward({ bossId: bossId, times: 1, okCb: ok, failCb: err }), 5000);
          if (r && r.code === 200 && r.drops) { freeBoxes++; freeSources.push(r.drops); try { ModelManager.giveItem(r.drops, { show: false }); } catch (e) {} }
          else break;
        } catch (e) { break; }
      }
      try {
        const r2 = await protoRawCall((ok, err) => netHandler.getLeagueBossFightReward({ okCb: ok, failCb: err }), 5000);
        if (r2 && r2.code === 200) { weeklyFightOk = true; if (r2.drops) freeSources.push(r2.drops); try { ModelManager.giveItem(r2.drops, { show: false }); } catch (e) {} }
      } catch (e) {}
    }
    if (freeSources.length) {
      const fRw = reportRewards(freeSources, 8);
      if (fRw.items.length) log('🎁 免费宝箱/周奖：' + shortItemsText(fRw.items, 4));
    }
    if (freeBoxes || weeklyFightOk) rawLog('免费宝箱数=' + freeBoxes + ' 周挑战奖=' + weeklyFightOk);

    const lbSummary = (cleared > 0 ? '✅ ' : '⏸ ') + '联盟BOSS讨伐成功 ' + cleared + ' 次，今日剩余免费次数 ' + limitLeft + ' 次' + (freeBoxes ? '，另开免费箱 ' + freeBoxes + ' 个' : '') + (weeklyFightOk ? '，上周奖已领' : '');
    return { ok: cleared > 0 || freeBoxes > 0 || weeklyFightOk, summaryText: lbSummary, bossId: bossId, bossName: bossRow.name || '', cleared: cleared, usedTiers: usedTiers, totalPick: totalPick, limitLeft: limitLeft, gains: gains, freeBoxes: freeBoxes, weeklyFightReward: weeklyFightOk };
  }

  // ===== 神骑速运纯协议高档通关（ride_transport，StageType 46）=====
  // 已实机验证：enterSingleCopyNew({stageId, params:{quicklyFight:true, stageLv:lv}}) → 拾取 → 通用签名结算 → 退出。
  // 服务端直接认可，每关 1~2 秒，单关产出骑技要诀×20，正常扣 rideTransportLimit；全通后协议复刷依然给奖励（绕过官方扫荡耗速通券限制）。
  async function rideTransportRun(opts) {
    opts = opts || {};
    if (typeof RidePetManager === 'undefined') return { ok: false, reason: 'RidePetManager 未加载，请进入主城后再试' };
    const stType = (typeof StageType !== 'undefined' && StageType.rideTransport) ? StageType.rideTransport : 46;
    const getLeft = () => {
      try { return Number(ModelManager.getStageFightCout(stType)) || 0; } catch (e) {}
      try { return Number((dataMgr.curRecord.sundries || {}).rideTransportLimit) || 0; } catch (e) { return 0; }
    };

    // 1. 确定目标档位（0=自动选不超过角色等级的未关闭最高档）
    const lvs = RidePetManager.getRideTransportLvCfgs() || [];
    let myLv = 130;
    try { myLv = Number(ModelManager.getUserLevel()) || 130; } catch (e) {}
    const availLvs = lvs.filter(c => Number(c.id) <= myLv).map(c => Number(c.id)).sort((a, b) => b - a);
    const allLvIds = lvs.map(c => Number(c.id)).sort((a, b) => b - a);
    let stageLv = Number(opts.stageLv) || 0;
    if (!stageLv) stageLv = availLvs[0] || allLvIds[0] || 130;
    const lvCfg = RidePetManager.findRideTransportLvCfg(stageLv) || {};
    const cfgReward = (lvCfg.reward || []).map(p => itemInfo(p[0]).name + '×' + p[1]).join('、');

    // 2. 出战坐骑检查：为空时自动按战力挑前 2 只免费带上（绝不花元宝刷新）
    let fightIds = [];
    try { fightIds = RidePetManager.getRideTransportFight() || []; } catch (e) {}
    if (!fightIds.length) {
      try {
        const own = Object.values(RidePetManager.getRides() || {});
        const scored = own.map(r => {
          let pw = Number(r.lv) || 0;
          try { const a = RidePetManager.calRideAttrById(r.entityId); if (a && a.addPower) pw = a.addPower; } catch (e0) {}
          return { entityId: r.entityId, name: r.name || '坐骑', pw: pw };
        }).filter(x => x.entityId).sort((a, b) => b.pw - a.pw);
        const pick = scored.slice(0, Math.min(2, scored.length));
        if (pick.length) {
          const ids = pick.map(x => x.entityId);
          await protoRawCall((ok, err) => netHandler.setRideTransportFight(ids, ok, err), 8000);
          try { RidePetManager.setRideTransportFight(ids); } catch (e1) {}
          fightIds = ids;
          log('已自动带上出战坐骑：' + pick.map(x => x.name).join('、'));
        }
      } catch (e2) {
        rawLog('自动携带坐骑异常: ' + String((e2 && e2.message) || e2));
      }
    }
    if (!fightIds.length) return { ok: false, reason: '当前没有可出战的神骑坐骑，请先在游戏坐骑面板拥有一只坐骑' };

    // 3. 免费奖励次数检查（0 次不空刷、不买次数）
    const left0 = getLeft();
    const wantTimes = Math.max(1, Math.min(6, Number(opts.times) || 6));
    if (left0 < 1) {
      log('今日神骑速运免费次数已用完（0 次），未执行也不花元宝。');
      return { ok: false, summaryText: '⏸ 神骑速运（' + stageLv + '级高档）：今日免费奖励次数已用完（0 次），本次未执行，未花任何元宝或道具。', limitLeft: 0 };
    }
    const runTimes = Math.min(wantTimes, left0);
    reportProgress(0, runTimes, '目标 ' + stageLv + ' 级速运档 · 今日免费剩余 ' + left0 + ' 次');

    // 4. 拉取该档位小关卡列表与通关进度
    let stageMap = null;
    try {
      const r0 = await protoRawCall((ok, err) => netHandler.getRideTransportData(stageLv, ok, err), 8000);
      if (r0 && r0.rideTransportData) {
        stageMap = r0.rideTransportData;
        try { RidePetManager.setRideTransport(stageLv, stageMap); } catch (e3) {}
      }
    } catch (e4) { rawLog('拉取档位小关卡失败: ' + String((e4 && e4.message) || e4)); }
    let stageIds = stageMap ? Object.keys(stageMap).map(Number).filter(x => x > 1000) : [];
    if (!stageIds.length) {
      try {
        const allSt = ModelManager.GetStageConfigByStageType(stType) || [];
        stageIds = allSt.map(x => Number(x.id)).filter(Boolean);
      } catch (e5) {}
    }
    if (!stageIds.length) return { ok: false, reason: stageLv + ' 级档未找到可挑战的小关卡' };

    const nameOf = (sid) => { try { const c = ModelManager.GetStageConfigById(sid); return (c && c.name) || ('速运关卡' + sid); } catch (e) { return '速运关卡' + sid; } };
    const localDone = {};
    if (stageMap) for (const k of Object.keys(stageMap)) localDone[Number(k)] = !!stageMap[k];

    // 优先挑还没首通的关卡；全部首通过后在该档位各小关中轮换复刷
    let rotateIdx = 0;
    let okCount = 0, curLeft = left0;
    const totalItemsMap = new Map();

    for (let i = 0; i < runTimes; i++) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      if (curLeft < 1) { log('⏸ 免费奖励次数已用完，提前结束（不购买次数）。'); break; }
      let sid = 0;
      const unDone = stageIds.filter(id => !localDone[id]);
      if (unDone.length) sid = unDone[0];
      else { sid = stageIds[rotateIdx % stageIds.length]; rotateIdx++; }

      rawLog('神骑速运第 ' + (i + 1) + '/' + runTimes + ' 次: lv=' + stageLv + ' stageId=' + sid);
      reportProgress(i, runTimes, '第 ' + (i + 1) + '/' + runTimes + ' 次：' + nameOf(sid));
      let r = null;
      try { r = await protoClearRun({ stageId: sid, extraParams: { stageLv: stageLv } }); }
      catch (e6) { r = { ok: false, reason: cleanReason(e6) }; }

      if (r && r.ok) {
        okCount++;
        localDone[sid] = true;
        curLeft = getLeft();
        for (const it of (r.gainedItems || [])) totalItemsMap.set(it.id, (totalItemsMap.get(it.id) || 0) + it.count);
        const rwTxt = (r.gainedItems && r.gainedItems.length) ? itemsToText(r.gainedItems, 6) : (cfgReward || '奖励已入账');
        log('✅ [进度 ' + (i + 1) + '/' + runTimes + '] 「' + nameOf(sid) + '」成功｜' + (shortItemsText(r.gainedItems, 3) || rwTxt));
      } else {
        const reason = cleanReason(r && r.reason);
        log('❌ [进度 ' + (i + 1) + '/' + runTimes + '] 未成功：' + reason);
        if (String(reason).indexOf('次数') >= 0) break;
      }
      if (i < runTimes - 1) await sleep(1200);
    }

    reportProgress(runTimes, runTimes, '最后一步：同步奖励并退出副本…', 95);
    // 收尾同步服务端档位进度到本地缓存，保证游戏内打开面板显示准确
    try {
      const rEnd = await protoRawCall((ok, err) => netHandler.getRideTransportData(stageLv, ok, err), 5000);
      if (rEnd && rEnd.rideTransportData) RidePetManager.setRideTransport(stageLv, rEnd.rideTransportData);
    } catch (e7) {}
    await protoGameExit();

    let totalDesc = '';
    if (totalItemsMap.size) {
      const merged = Array.from(totalItemsMap.entries()).map(([id, c]) => { const o = itemInfo(id); o.count = c; return o; }).sort((a, b) => b.quality - a.quality);
      totalDesc = '；累计收获 ' + itemsToText(merged, 8);
    }
    const summaryText = (okCount > 0 ? '✅ ' : '⚠️ ') + '神骑速运 ' + stageLv + ' 级档：成功 ' + okCount + '/' + runTimes + ' 次 · 剩余免费次数 ' + curLeft;
    return { ok: okCount > 0, summaryText: summaryText, stageLv: stageLv, okCount: okCount, times: runTimes, limitLeft: curLeft };
  }

  // ===== 玲珑宝塔纯协议直通（linglong 模块：不加载战斗画面、不模拟走位放技能）=====
  // 官方链路还原（来自游戏主包源码）：
  //   1. 进本：enterSingleCopyNew({stageId:201000000, params:{}})，服务端返回含 seed / sacredTowerInfo 的副本数据（即 mServerData）；
  //   2. 主塔大厅 door 为空即为可结算状态（官方 rule_sacredTower：door 为空清完怪即打开结算预告 ret:99）；
  //   3. 结算：rule_sacredTower.gameSettle 传 {lotus, towerRelic(玲珑舍利300分/颗), GodRelic(神明舍利600分/颗), costSumFrame, costFrame, hpPer}，
  //      底层 mGameLogic.gameSettle 去掉 ret 后加盐算 md5，发 copyHandler.gameSettle({evaluate:1, md5, params})，服务端按积分档位([3000,3600,4200,4800,5400,6000])直接发奖；
  //   4. 领奖后退出会话：copyHandler.gameExit。
  // 保护原则：次数为 0 直接停止（已有未完成进度存档时尝试免费续爬）；绝不调用购买次数、绝不花元宝/速通券；单轮结算失败自动换策略重试最多 2 次后停止，绝不连续消耗次数。
  function collectStPairsDeep(obj, depth, out) {
    out = out || [];
    if (obj == null || (depth || 0) > 8) return out;
    if (typeof obj === 'number') return out;
    if (Array.isArray(obj)) {
      if (obj.length === 2 && typeof obj[0] === 'number' && typeof obj[1] === 'number' && obj[0] > 0 && obj[1] > 0) {
        out.push([obj[0], obj[1]]);
        return out;
      }
      for (const v of obj) collectStPairsDeep(v, (depth || 0) + 1, out);
      return out;
    }
    if (typeof obj === 'object') {
      for (const k of Object.keys(obj)) {
        if (k === 'sundries' || k === 'sacred' || k === 'sacredTower') continue;
        try { collectStPairsDeep(obj[k], (depth || 0) + 1, out); } catch (e) {}
      }
    }
    return out;
  }

  function buildSacredSettleParams(t, enterP, towerRelic, godRelic) {
    const e2 = JSON.parse(JSON.stringify(PROTO_SETTLE_TPL || {}));
    try { delete e2.ret; } catch (e0) {}
    e2.seed = t.seed;
    e2.finalSeed = Math.floor(Math.random() * 1000000000);
    e2.isCheat = false;
    const pp = (t.params && t.params.ppppm) || (enterP.params && enterP.params.ppppm);
    if (pp) e2.ppppm = pp; else { try { delete e2.ppppm; } catch (e1) {} }
    if ('stageId' in e2 && t.stageId) e2.stageId = t.stageId;
    try { delete e2.stageIdRecoverys; } catch (e2err) {}
    e2.lotus = 0;
    e2.towerRelic = towerRelic;
    e2.GodRelic = godRelic;
    e2.costSumFrame = 30 * 320;
    e2.costFrame = 30 * 50;
    e2.killTime = 50;
    e2.hpPer = 1;
    e2.skillBookId = 0;
    e2.settleTime = 320;
    e2.dealFrameCount = 9600;
    let myUid = 0;
    try { myUid = ModelManager.getUserId(); } catch (e3) {}
    e2.mUidDieCounts = {};
    if (myUid) e2.mUidDieCounts[myUid] = 0;
    return e2;
  }

  async function tryAdvanceSacredSave(t, towerRelic, godRelic) {
    try {
      if (typeof copyHandler.saveSacredCopyInfo !== 'function') return false;
      const next = JSON.parse(JSON.stringify(t));
      const old = JSON.parse(JSON.stringify(t));
      next.door = null;
      next.stageId = 201000000;
      next.playerData = next.playerData || {};
      next.playerData.curFloor = 15;
      next.playerData.curDoorParamIdx = -1;
      if (!Array.isArray(next.playerData.rogueLikeBag)) next.playerData.rogueLikeBag = [];
      const bag = next.playerData.rogueLikeBag;
      const upsert = (id, num) => {
        let found = null;
        for (const it of bag) { if (it && Number(it.id) === id) { found = it; break; } }
        if (found) found.num = num; else bag.push({ id: id, num: num });
      };
      upsert(150000102, towerRelic);
      upsert(150000103, godRelic);
      await protoRawCall((ok, err) => {
        copyHandler.saveSacredCopyInfo(next, old, [], Math.floor(Math.random() * 900000), ok);
      }, 5000).catch(e => { rawLog('宝塔存档推进超时/未确认（继续尝试结算）: ' + String(e && e.message || e)); });
      return true;
    } catch (e) {
      rawLog('宝塔存档推进异常: ' + String(e && e.message || e));
      return false;
    }
  }

  async function sacredTowerProtoRun(opts) {
    opts = opts || {};
    if (typeof SacredTowerManager === 'undefined' || typeof netHandler === 'undefined' || typeof copyHandler === 'undefined') {
      return { ok: false, reason: '玲珑宝塔接口未加载，请先进入主城后再运行' };
    }
    if (!PROTO_SETTLE_TPL || typeof hex_md5 !== 'function') return { ok: false, reason: '结算签名组件未就绪' };

    // 0. 先拉取服务端最新面板数据，同步剩余免费次数与当前奖励档位
    await new Promise(res => {
      try { netHandler.sacredTowerGetInfo(r => { try { SacredTowerManager.setSacredTowerData(null, r.sacredTower); } catch (e) {} res(); }, () => res()); }
      catch (e) { res(); }
      setTimeout(res, 4000);
    });
    const getLeft = () => { try { return Number(SacredTowerManager.getSacredTowerNum()) || 0; } catch (e) { return 0; } };
    const getStData = () => { try { return SacredTowerManager.getSacredTowerData() || {}; } catch (e) { return {}; } };
    const hasCopy0 = !!getStData().copyInfo;
    const left0 = getLeft();

    // 奖励档位选择：0 = 自动已解锁最高档
    const rwMap = (dataApi.sacredTowerRewardLevel && dataApi.sacredTowerRewardLevel.data) || {};
    let autoRwId = Number(getStData().rewardId) || 3, autoLv = 0;
    for (const k of Object.keys(rwMap)) {
      const c = rwMap[k];
      if (!c || c.close) continue;
      let open = true;
      try { if (c.limitType && typeof SysUnlockManager !== 'undefined') open = !!SysUnlockManager.conditionByTypes(c.limitType); } catch (e0) {}
      if (open && Number(c.level) > autoLv) { autoLv = Number(c.level); autoRwId = Number(c.id); }
    }
    let rewardId = Number(opts.rewardId) || 0;
    if (!rewardId) rewardId = autoRwId;
    const rwCfg = rwMap[String(rewardId)] || null;
    if (!rwCfg) { rewardId = autoRwId; }
    else {
      let openOk = true;
      try { if (rwCfg.limitType && typeof SysUnlockManager !== 'undefined') openOk = !!SysUnlockManager.conditionByTypes(rwCfg.limitType); } catch (e1) {}
      if (rwCfg.close || !openOk) {
        const autoCfg0 = rwMap[String(autoRwId)] || {};
        log('所选 ' + (rwCfg.level || '') + ' 级奖励档暂未解锁，自动改用当前可挑战最高档（' + (autoCfg0.level || '') + ' 级）。');
        rewardId = autoRwId;
      }
    }
    const finalRwCfg = rwMap[String(rewardId)] || {};
    const rwLevelTxt = (finalRwCfg.level || '') + '级奖励档';

    if (left0 < 1 && !hasCopy0) {
      log('⏸ 今日玲珑宝塔免费次数已用完（0 次），未执行也不花元宝购买次数。');
      return { ok: false, summaryText: '⏸ 玲珑宝塔（' + rwLevelTxt + '）：今日免费奖励次数已用完（0 次），本次未执行，未花任何元宝、灵魂或速通券。', limitLeft: 0 };
    }
    const wantTimes = Number(opts.times) > 0 ? Math.max(1, Math.min(10, Number(opts.times))) : Math.max(1, left0);
    const runTimes = left0 > 0 ? Math.min(wantTimes, left0) : 1;

    // 免费切换奖励档位（官方协议 sacredTowerSetRewardId，零消耗）
    const curRw = Number(getStData().rewardId) || 0;
    if (rewardId !== curRw) {
      try {
        await protoRawCall((ok, err) => netHandler.sacredTowerSetRewardId(rewardId, ok, err), 8000);
        try { SacredTowerManager.setSacredTowerData('rewardId', rewardId); } catch (e2) {}
        log('🎚 已切换奖励档位至「' + rwLevelTxt + '」');
      } catch (e3) {
        rawLog('切换玲珑宝塔档位失败: ' + String((e3 && e3.message) || e3));
        log('提示：切换奖励档位未成功，按面板当前档位继续协议挑战。');
      }
    }
    log('▶ 开始玲珑宝塔协议直通：' + rwLevelTxt + '，计划挑战 ' + runTimes + ' 次（全程不进战斗画面）');

    let okCount = 0, curLeft = getLeft(), fatalStop = false;
    let lastErr = '';
    const totalRewardPairs = [];

    for (let i = 0; i < runTimes; i++) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      if (curLeft < 1 && !(i === 0 && hasCopy0)) {
        log('⏸ 免费奖励次数已用完，剩余轮次不再执行（不购买次数）。');
        break;
      }
      reportProgress(i, runTimes, '第 ' + (i + 1) + '/' + runTimes + ' 次：协议进入玲珑宝塔…');
      rawLog('玲珑宝塔协议第 ' + (i + 1) + '/' + runTimes + ' 次进本, rewardId=' + rewardId);
      const enterP = { stageId: 201000000, params: {} };
      let t = null;
      try { t = await protoEnter(enterP, '玲珑宝塔'); }
      catch (e) {
        lastErr = cleanReason(e);
        if (String(lastErr).indexOf('次数') >= 0) {
          try { SacredTowerManager.setSacredTowerNum(0); } catch (e0) {}
          curLeft = 0;
          log('⏸ 服务端确认今日玲珑宝塔次数不足，已停止（0 元宝 0 道具消耗）。');
          break;
        }
        log('❌ 第 ' + (i + 1) + ' 次进入玲珑宝塔未成功：' + lastErr);
        break;
      }
      if (t && t.hasOwnProperty('copyHistory') && !t.seed) {
        okCount++;
        protoSyncSettle(t, 201000000);
        const pairs = collectStPairsDeep([t.initDrops, t.drops]);
        for (const pr of pairs) totalRewardPairs.push(pr);
        reportRewards([pairs], 10);
        log('✅ [进度 ' + okCount + '/' + runTimes + '] 玲珑宝塔服务端直结成功' + (pairs.length ? ' · 获得奖励已入账' : ''));
        continue;
      }
      if (!t || !t.seed) { lastErr = '进本回包缺少会话 seed'; log('❌ ' + lastErr); break; }

      // 依次尝试 3 套官方结构参数（每套都在当前会话内重发 gameSettle，不重复进本消耗次数）
      const plans = [
        { label: '满档积分结算', relic: 20, god: 2, advance: false },
        { label: '推进高层存档后结算', relic: 20, god: 2, advance: true },
        { label: '稳健档积分结算', relic: 14, god: 3, advance: false, simple: true }
      ];
      let roundWin = false, lastStErr = '';
      for (let pi = 0; pi < plans.length; pi++) {
        if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
        const plan = plans[pi];
        reportProgress(i, runTimes, '第 ' + (i + 1) + '/' + runTimes + ' 次：正在协议结算（' + plan.label + '）…');
        if (plan.advance) await tryAdvanceSacredSave(t, plan.relic, plan.god);
        const e2 = buildSacredSettleParams(t, enterP, plan.relic, plan.god);
        if (plan.simple) { try { delete e2.skillBookId; } catch (e4) {} }
        const md5 = hex_md5(encodeURIComponent('q61D6NQhBO6rkWs157xT' + t.seed + JSON.stringify(e2)));
        let st = null, stErr = '';
        try { st = await protoRawCall((ok, err) => copyHandler.gameSettle({ evaluate: 1, md5: md5, params: e2 }, ok, err), 12000); }
        catch (e5) { stErr = String(e5 && e5.message || e5); }
        rawLog('玲珑宝塔结算尝试 [' + plan.label + ']: st=' + JSON.stringify(st) + ' err=' + stErr);
        if (st && st.code === 200) {
          roundWin = true;
          okCount++;
          try { ModelManager.updateSettleData(st, 1); } catch (e6) { protoSyncSettle(st, 201000000); }
          try { if (typeof st.sacredTowerLimit === 'number') SacredTowerManager.setSacredTowerNum(st.sacredTowerLimit); } catch (e7) {}
          const pairs = collectStPairsDeep([st.drops, st.initDrops]);
          for (const pr of pairs) totalRewardPairs.push(pr);
          const rw = reportRewards([pairs], 12);
          const score = (st.otherData && (st.otherData.fightScore || st.otherData.showScore)) || st.fightScore || 0;
          curLeft = getLeft();
          const itemsTxt = shortItemsText(rw.items, 4);
          log('✅ [进度 ' + (i + 1) + '/' + runTimes + '] 玲珑宝塔通关成功' + (score ? ' · 本局积分 ' + score : '') + (itemsTxt ? ' · ' + itemsTxt : (pairs.length ? '' : ' · 奖励已入账')));
          await protoGameExit();
          break;
        }
        lastStErr = stErr || '服务端未认可本次结算';
        rawLog('该方案被拒原因: ' + lastStErr);
        await sleep(800);
      }
      if (!roundWin) {
        lastErr = lastStErr;
        log('❌ 第 ' + (i + 1) + ' 次结算未通过：' + cleanReason(lastErr) + '。已保护性停止后续挑战，避免继续消耗免费次数。');
        await protoGameExit();
        fatalStop = true;
        break;
      }
      if (i < runTimes - 1) await sleep(2000);
    }

    // 收尾：确保退出副本会话 + 同步宝塔最新次数到面板
    await protoGameExit();
    await new Promise(res => {
      try { netHandler.sacredTowerGetInfo(r => { try { SacredTowerManager.setSacredTowerData(null, r.sacredTower); } catch (e) {} res(); }, () => res()); }
      catch (e) { res(); }
      setTimeout(res, 4000);
    });
    curLeft = getLeft();
    const allItems = totalRewardPairs.length ? buildRewardItems([totalRewardPairs]) : [];
    let summaryText = '';
    if (okCount > 0) summaryText = '✅ 玲珑宝塔（' + rwLevelTxt + '）协议通关成功 ' + okCount + ' 次 · 今日剩余免费次数 ' + curLeft + ' 次' + (allItems.length ? ' · 累计收获 ' + itemsToText(allItems, 8) : '');
    else if (curLeft === 0 || lastErr.indexOf('次数') >= 0) summaryText = '⏸ 玲珑宝塔：今日免费次数已用完（0 次），未花元宝购买次数。';
    else summaryText = '⚠️ 玲珑宝塔协议挑战未成功' + (lastErr ? '：' + cleanReason(lastErr).slice(0, 50) : '') + '（未花元宝，详情见原版日志）';
    if (okCount > 0) reportProgress(opts.times || runTimes, runTimes, '已完成', 100);
    return { ok: okCount > 0, summaryText: summaryText, okCount: okCount, limitLeft: curLeft };
  }

  // ===== 主线协议推关（mainline 纯协议版）：按顺序推主线，前置未完成自动补打 =====
  function getMainlineEnergyState() {
    let open = false, val = 0, cost = 5;
    try { open = !!ModelManager.getUserEnergyIsOpen(); } catch (e) {}
    try { val = Number(ModelManager.getUserAllEnergyVal()) || 0; } catch (e) { try { val = Number(ModelManager.getUserEnergyVal()) || 0; } catch (e2) {} }
    try { cost = Number(ModelManager.getCopyEnergyCost()) || 5; } catch (e) {}
    return { open: open, val: val, cost: cost };
  }

  async function prepareMainlineEnergy(stageId) {
    let stType = 1;
    try { const c = ModelManager.GetStageConfigById(Number(stageId)); if (c && c.type !== undefined) stType = Number(c.type); } catch (e0) {}
    if (stType !== 1) return { lowEnergy: false, msg: '' };
    let en = getMainlineEnergyState();
    if (!en.open && en.val >= en.cost) {
      try {
        const rSw = routeFromHandler(netHandler.setUserEnergyOpen) || 'scene.copyHandler.setEnergyOpen_1f59607b';
        await protoServerCall(rSw, { val: true }, 5000, '活力开关');
        try { ModelManager.setUserEnergyIsOpen(true); } catch (e1) {}
        en = getMainlineEnergyState();
        if (en.open) log('⚡ 活力开关原本关着但活力值充足（剩 ' + en.val + ' 点），已用免费开关为你开启活力消耗（0 点券），本批按完整掉落运行');
      } catch (er) {
        rawLog('免费开启活力开关失败: ' + cleanReason(er));
      }
    }
    en = getMainlineEnergyState();
    if (!en.open || en.val < en.cost) {
      const msg = '活力不足/未开启（当前活力值 ' + en.val + ' 点，每关需 ' + en.cost + ' 点，开关' + (en.open ? '已开' : '关闭') + '），服务端只给少量掉落（经验/灵魂等）、不掉装备。绝不花点券买活力；本次可继续刷经验升级，要刷装备建议等明日活力恢复（每日恢复100点）后再跑。';
      log('⚠️ ' + msg);
      return { lowEnergy: true, msg: msg };
    }
    log('⚡ 活力充足（剩 ' + en.val + ' 点，每关耗 ' + en.cost + ' 点，开关已开），本批正常掉落装备和材料');
    return { lowEnergy: false, msg: '' };
  }

  async function mainlineProtoRun(opts) {
    opts = opts || {};
    if (!PROTO_SETTLE_TPL) return { ok: false, reason: '结算模板未加载' };
    const nameMap = {};
    const idSet = {};
    const ordered = [];
    const pushRow = (st) => {
      if (!st || Number(st.type) !== 1) return;
      const id = Number(st.id);
      if (!id || id < 100000 || id >= 900000) return;
      if (!st.name || /测试|预留|未知/.test(st.name)) return;
      if (idSet[id]) return;
      idSet[id] = true; nameMap[st.name] = id; nameMap[id] = st.name;
      ordered.push(id);
    };
    try {
      const chapters = dataApi.chapter ? (dataApi.chapter.data || dataApi.chapter.all() || {}) : {};
      for (const k of Object.keys(chapters)) {
        const ch = chapters[k];
        if (ch && Array.isArray(ch.stageId)) for (const sid of ch.stageId) pushRow(dataApi.stage.findById(Number(sid)));
      }
    } catch (e) {}
    if (ordered.length < 10) {
      const rows = ModelManager.GetStageConfigByStageType(1) || [];
      rows.map(s => dataApi.stage.findById(Number(s.id))).sort((a, b) => Number(a && a.id) - Number(b && b.id)).forEach(pushRow);
    }

    const isCleared = (id) => {
      try { const h = (dataMgr.curRecord.copyHistory || {})[String(id)] || (ModelManager.getCopyHistory && ModelManager.getCopyHistory()[id]); return !!(h && (Number(h.num) > 0 || h.evaluate)); }
      catch (e) { return false; }
    };

    // 利益最大化自动推关：无需用户设置推几关——从起始关（默认当前进度）往后一口气推完当前等级/前置允许的所有主线
    const queue = [];
    const mode = 'push';
    const sid = Number(opts.stageId) || (opts.startStage ? Number(opts.startStage) : 0);
    let startIdx = ordered.findIndex(x => !isCleared(x));
    if (startIdx < 0) startIdx = 0;
    if (sid && ordered.indexOf(sid) >= 0) startIdx = ordered.indexOf(sid);
    let lvNowAuto = 0;
    try { lvNowAuto = Number(ModelManager.getUserLevel()) || 0; } catch (eLv0) {}
    let nextBlockNote = '';
    for (let i = startIdx; i < ordered.length && queue.length < 40; i++) {
      const cid = ordered[i];
      let lvNeed = 0;
      try { const cc = ModelManager.GetStageConfigById(cid); if (cc && cc.lvOpen) lvNeed = Number(cc.lvOpen) || 0; } catch (eLv1) {}
      if (lvNeed && lvNowAuto && lvNowAuto < lvNeed) {
        nextBlockNote = '下一关「' + (nameMap[cid] || cid) + '」需角色 ' + lvNeed + ' 级（当前 ' + lvNowAuto + ' 级），已达当前等级可推进终点';
        break;
      }
      queue.push(cid);
    }

    const enBefore = await prepareMainlineEnergy(queue[0] || sid || 0);
    const energyLowTag = enBefore.lowEnergy ? '【活力值不足，仅少量掉落无装备】' : '';
    log('▶ 开始主线自动推关：计划连推 ' + queue.length + ' 关（' + (queue.length <= 8 ? queue.map(id => nameMap[id] || id).join(' → ') : (nameMap[queue[0]] || queue[0]) + ' → … → ' + (nameMap[queue[queue.length - 1]] || queue[queue.length - 1])) + '）' + energyLowTag);
    let clearedCount = 0, totalPickOk = 0;
    let mainStopNote = '';
    let energyLowSeen = enBefore.lowEnergy;
    const details = [];
    const visiting = {};

    async function clearOne(id, depth) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      let lvNeed = 0, lvNow = 0;
      try {
        const cfgLv = ModelManager.GetStageConfigById(id);
        if (cfgLv && cfgLv.lvOpen) lvNeed = Number(cfgLv.lvOpen) || 0;
        lvNow = Number(ModelManager.getUserLevel()) || 0;
      } catch (eLv) {}
      if (lvNeed && lvNow > 0 && lvNow < lvNeed) {
        mainStopNote = '「' + (nameMap[id] || id) + '」需角色 ' + lvNeed + ' 级（当前 ' + lvNow + ' 级），等级不足未解锁';
        log('⏸ [进度 ' + clearedCount + '/' + queue.length + '] ' + mainStopNote + '，已停在当前进度（可用「副本协议通关」重复刷当前关攒经验升级）');
        reportProgress(clearedCount, queue.length, mainStopNote);
        return 'stop';
      }
      const enNow = getMainlineEnergyState();
      if (id === queue[0] || enNow.val < enNow.cost) energyLowSeen = energyLowSeen || (enNow.val < enNow.cost) || !enNow.open;
      reportProgress(clearedCount, queue.length, '正在协议挑战「' + (nameMap[id] || id) + '」…');
      rawLog('[主线协议] 开始协议通关 ' + (nameMap[id] || id) + '(' + id + ')');
      const r = await protoClearRun({ stageId: id });
      totalPickOk += (r && r.pickOk) || 0;
      if (r && r.ok) {
        clearedCount++;
        details.push({ id: id, name: nameMap[id] || '', ok: true, pickOk: r.pickOk });
        const rwTxt = (r.gainedItems && r.gainedItems.length) ? itemsToText(r.gainedItems, 5) : '已正常结算';
        log('✅ [进度 ' + clearedCount + '/' + queue.length + '] 「' + (nameMap[id] || id) + '」通关成功｜获得：' + rwTxt);
        return true;
      }
      const reason = String((r && r.reason) || '');
      // 前置副本未完成 → 自动查前置关卡名并先打前置（最多递归 3 层）
      const tagA = reason.indexOf('前置副本[');
      const tagB = tagA >= 0 ? reason.indexOf(']', tagA + 5) : -1;
      const preName = (tagA >= 0 && tagB > tagA) ? reason.slice(tagA + 5, tagB) : '';
      if (preName && depth < 3 && nameMap[preName]) {
        const preId = nameMap[preName];
        if (!visiting[preId]) {
          visiting[preId] = true;
          log('[主线协议] 前置「' + preName + '」未通关，自动先协议补打前置…');
          const preOk = await clearOne(preId, depth + 1);
          delete visiting[preId];
          if (preOk) {
            const r2 = await protoClearRun({ stageId: id });
            totalPickOk += (r2 && r2.pickOk) || 0;
            if (r2 && r2.ok) { clearedCount++; details.push({ id: id, name: nameMap[id] || '', ok: true, pickOk: r2.pickOk }); log('✅ [进度 ' + clearedCount + '/' + queue.length + '] 「' + (nameMap[id] || id) + '」补打前置后通关成功｜获得：' + (r2.gainedItems && r2.gainedItems.length ? itemsToText(r2.gainedItems, 5) : '已正常结算')); return true; }
          }
        }
      }
      details.push({ id: id, name: nameMap[id] || '', ok: false, reason: reason });
      log('❌ 「' + (nameMap[id] || id) + '」未能通关：' + cleanReason(reason) + '，后续关卡已暂停');
      return false;
    }

    for (const id of queue) {
      const ok = await clearOne(Number(id), 0);
      if (ok !== true) break;
      await sleep(400);
    }
    reportProgress(clearedCount, queue.length, '本轮主线结束（通关 ' + clearedCount + '/' + queue.length + ' 关）', clearedCount > 0 ? undefined : 100);
    const lowNote = energyLowSeen ? '（注意：活力值不足，服务端只给了少量基础掉落，不掉装备）' : '';
    const tailNote = mainStopNote || nextBlockNote;
    const summaryText = (clearedCount > 0 ? '✅' : (tailNote ? '⚠️' : '❌')) + ' 主线自动推关：本次成功通关 ' + clearedCount + ' 关' + (tailNote ? '｜' + tailNote : '') + lowNote;
    return { ok: clearedCount > 0, summaryText: summaryText, reason: mainStopNote, cleared: clearedCount, totalPickOk: totalPickOk, lowEnergy: energyLowSeen, details: details };
  }

  // ===== 西行幻境协议通关（rogue_clear）：enter(1010) → 逐层逐关 enterRogueLikeNext → 每关 drops 全量 catchItem → 末关 md5 签名 gameSettle → gameExit =====
  // 实测：幻境奖励（丹气/丹元）直接入服务端丹气袋/丹元袋（dataMgr.curRecord.danqiBag / danyuanBag），拾取成功即到账；
  // 次数校验在 catchItem（rogueLikeLimit=0 时拾取报「次数不足」）。局内行囊道具带不出来，无需处理。
  // 次数规则：幻境入口关卡 1003~1022 每次进入「消耗 3 次奖励次数」（客户端 getIsConsume3() 判定，UI 文案「将消耗3次奖励次数」；
  //   文案「仅有2次幻境奖励次数，无法获得第三层的幻境奖励」）→ 一局完整幻境 = 3 层 (3 个幻境，每层出生+BOSS，逐层扣 1 次)。
  // 丹气来源：各关 dropDanqiBox：4007=丹气宝箱 / 4008=首领丹气宝箱 / 4014=首领丹元宝箱（BOSS 房为 [4008,4014]，丹气+丹元各一箱）。
  function rogueRoomPlan(room) {
    const drops = (room && room.drops) || {};
    const plan = [];
    for (const dropKey of Object.keys(drops)) {
      const box = drops[dropKey] || {};
      for (const keyId of Object.keys(box)) {
        const groups = box[keyId] || [];
        for (let index = 0; index < groups.length; index++) {
          for (const it of (groups[index] || [])) plan.push({ dropKey: dropKey, keyId: keyId, index: index, itemId: it[0], num: it[1] });
        }
      }
    }
    return plan;
  }

  // 只认能带出幻境的两类产出：丹气（内丹系统镶嵌的就是丹气，181/182 开头 9 位，入丹气袋）与丹元（1701 开头 9 位，入丹元袋）。
  // 注意 1700 开头是百窍丹经验材料，不算丹元；1606 等 160x 开头是局内 rogue 道具，出了幻境带不走。
  function isRogueDanItem(id) {
    const s = String(Number(id) || id || '');
    return s.length === 9 && (s.slice(0, 3) === '181' || s.slice(0, 3) === '182' || s.slice(0, 4) === '1701');
  }

  // 动态判断一扇分支门是否值得进（不硬编码门 ID，官方以后新增产丹门也能命中）：
  // 1) 房间配置 dropDanqiBox（如 4007 丹气箱 / 4008 首领丹气箱 / 4014 首领丹元箱）非空 → 进；
  // 2) 该分支关卡在 dataApi.drops[String(stageId)] 掉落池中含丹气或丹元（如隐藏宝箱房 1001001~1001003）→ 进；
  // 3) 服务端 danqiDropStages 已记录本关掉过丹气 → 进；其余宝藏/挑战/商店/事件门一律不进。
  function rogueBranchHasDan(stageId, room) {
    const sid = Number(stageId);
    if (!sid) return false;
    try {
      const sc = dataApi.stage && dataApi.stage.findById ? dataApi.stage.findById(sid) : null;
      if (sc && Array.isArray(sc.dropDanqiBox) && sc.dropDanqiBox.length) return true;
    } catch (e) {}
    try {
      const rows = dataApi.drops && dataApi.drops[String(sid)];
      if (Array.isArray(rows)) {
        for (const row of rows) {
          const items = (row && row.items) || [];
          if (!Array.isArray(items)) continue;
          for (const it of items) {
            const iid = Array.isArray(it) ? it[0] : (it && (it.id || it.itemId));
            if (isRogueDanItem(iid)) return true;
          }
        }
      }
    } catch (e) {}
    try {
      const rl = (room && room.info && room.info.rogueLike) || (room && room.rogueLike) || {};
      const dz = rl.danqiDropStages || {};
      if (dz[sid] || dz[String(sid)]) return true;
    } catch (e) {}
    return false;
  }

  async function roguePickRoom(room, st) {
    const plan = rogueRoomPlan(room);
    let okHere = 0, danTotal = 0, skippedHere = 0;
    for (const e of plan) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      const pk = String(room.stageId) + '|' + e.dropKey + '|' + e.keyId + '|' + e.index + '|' + e.itemId;
      if (st.pickedKeys[pk]) continue;
      st.pickedKeys[pk] = true;
      if (!isRogueDanItem(e.itemId)) { skippedHere++; st.skippedNonDan++; continue; }
      danTotal++;
      try {
        const r = await protoRawCall((ok, err) => copyHandler.catchItem(e.itemId, e.num, { keyId: e.keyId, index: e.index, dropKey: e.dropKey }, ok, err), 5000);
        if (r && r.code === 200) {
          st.pickOk++; okHere++;
          st.rewardPairs.push([e.itemId, e.num]);
          if (isRogueDanItem(e.itemId)) {
            const idStr = String(e.itemId);
            if (idStr.slice(0, 4) === '1701') st.danyuanPick++;
            else st.danqiPick++;
          }
        } else { st.pickFail++; }
      } catch (err) { st.pickFail++; }
      await sleep(80);
    }
    return { total: danTotal, ok: okHere, skipped: skippedHere };
  }

  function rogueRoomDoorList(room) {
    const rl = (room && room.info && room.info.rogueLike) || (room && room.rogueLike) || {};
    const sid = room.stageId;
    const raw = [];
    const pushArr = (arr, isHide) => {
      if (!Array.isArray(arr)) return;
      for (const d of arr) { if (d && d.stageId) raw.push({ doorId: d.doorId, stageId: Number(d.stageId), isHide: isHide || d.isHide }); }
    };
    if (rl.doors) pushArr(rl.doors[sid], 0);
    if (rl.hideDoors) pushArr(rl.hideDoors[sid], 1);
    const seen = {};
    const list = [];
    for (const d of raw) {
      if (seen[d.stageId]) continue;
      seen[d.stageId] = true;
      let dname = '分支房间';
      try {
        const dc = dataApi.roguelikeDoor && dataApi.roguelikeDoor.findById ? dataApi.roguelikeDoor.findById(d.doorId) : null;
        if (dc && dc.name) dname = String(dc.name);
      } catch (e) {}
      d.name = dname;
      d.isHide = d.isHide || (dname.indexOf('隐藏') >= 0 ? 1 : 0);
      d.score = (dname.indexOf('宝藏') >= 0 || dname.indexOf('宝箱') >= 0 ? 100 : 0) + (d.isHide ? 50 : 0) + (dname.indexOf('BOSS') >= 0 ? 30 : (dname.indexOf('挑战') >= 0 || dname.indexOf('精英') >= 0 ? 20 : 0)) + (dname.indexOf('商店') >= 0 ? -50 : 0);
      list.push(d);
    }
    list.sort((a, b) => b.score - a.score);
    return list;
  }

  async function rogueOneRoundFull(stageId, roundIdx, planRounds, needCount) {
    const st = {
      instId: 0, pickedKeys: {}, pickOk: 0, pickFail: 0, danqiPick: 0, danyuanPick: 0,
      rewardPairs: [], doorsEntered: 0, doorsSkipped: 0, doorsLooted: 0, skippedNonDan: 0,
      mainRooms: 0, bossDone: 0, visitedRooms: {}
    };
    const bagSnap = () => {
      try {
        const dq = (dataMgr.curRecord.danqiBag.items || []), dy = (dataMgr.curRecord.danyuanBag.items || []);
        return { danqi: dq.length, danyuan: dy.length, limit: dataMgr.curRecord.sundries.rogueLikeLimit };
      } catch (e) { return { danqi: 0, danyuan: 0, limit: 0 }; }
    };
    const b0 = bagSnap();
    const p = { stageId: stageId, params: { quicklyFight: true } };
    try { MUtil.checkCopyParam(p); } catch (e) {}
    let cur = await protoRawCall((ok, err) => copyHandler.enterSingleCopyNew(p, ok, false, err), 12000);
    if (!cur || !cur.stageId) return { ok: false, reason: '进本未成功：' + String((cur && (cur.msg || cur.error)) || JSON.stringify(cur)).slice(0, 80) };
    st.instId = cur.instId || 0;
    log('🌀 第 ' + roundIdx + '/' + planRounds + ' 局：已进入幻境，三层主线打到底，只进产丹气（内丹）和丹元的门');

    let guard = 0;
    while (guard < 90) {
      guard++;
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      st.mainRooms++;
      let roomType = '';
      try { const sc = dataApi.stage.findById(cur.stageId); roomType = (sc && sc.roomType) || ''; } catch (e) {}
      const firstVisit = !st.visitedRooms[cur.stageId];
      st.visitedRooms[cur.stageId] = true;
      if (firstVisit && roomType === 'BOSS') st.bossDone++;

      // 1) 当前主路房间只拾取丹气/丹元（局内道具带不出去，不发拾取包）
      const pkMain = await roguePickRoom(cur, st);
      if (pkMain.ok > 0) log('主路房间拾取丹气/丹元 ' + pkMain.ok + ' 件' + (pkMain.skipped ? '（跳过局内物品 ' + pkMain.skipped + ' 件）' : ''));

      // 2) 只进能产丹气/丹元的分支门；宝藏多选一、普通金宝箱、挑战、商店、事件门等带不出奖励的门直接跳过
      const doors = rogueRoomDoorList(cur);
      for (const d of doors) {
        if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
        const dKey = String(cur.stageId) + '>' + d.stageId;
        if (st.pickedKeys['DOOR:' + dKey]) continue;
        st.pickedKeys['DOOR:' + dKey] = true;
        if (!rogueBranchHasDan(d.stageId, cur)) { st.doorsSkipped++; continue; }
        let dr = null;
        try {
          dr = await protoRawCall((ok, err) => copyHandler.enterRogueLikeDoor(d.stageId, cur.instId || st.instId || 0, {}, {}, ok, err), 10000);
        } catch (eDoor) {
          rawLog('[幻境门] 进门被拒 ' + d.name + '(' + d.stageId + '): ' + String((eDoor && eDoor.message) || eDoor));
        }
        if (!dr || !dr.stageId) {
          log('丹气/丹元门「' + d.name + '」当前未开放或不可进，已跳过');
          continue;
        }
        st.doorsEntered++;
        if (dr.instId) st.instId = dr.instId;
        const pkDoor = await roguePickRoom(dr, st);
        if (pkDoor.ok > 0) st.doorsLooted++;
        log('进丹气/丹元门「' + d.name + '」：拾取丹气/丹元 ' + pkDoor.ok + ' 件' + (pkDoor.skipped ? '，跳过带不出的局内物品 ' + pkDoor.skipped + ' 件' : ''));
        await sleep(150);
        // 离开门房间回主路：注意 leaveRoguelikeDoor 第 4 参是 ok、第 5 参是 err
        let back = null;
        try {
          back = await protoRawCall((ok, err) => copyHandler.leaveRoguelikeDoor(st.instId || 0, {}, {}, ok, err), 10000);
        } catch (eLeave) {
          rawLog('[幻境门] 出门异常: ' + String((eLeave && eLeave.message) || eLeave));
        }
        if (back && back.stageId) {
          cur = back;
          if (cur.instId) st.instId = cur.instId;
        } else {
          log('⚠️ 从门内返回主路未获确认，本局提前进入收尾结算以保护已拿奖励');
          break;
        }
        await sleep(150);
      }

      reportProgress(roundIdx - 1, planRounds, '第 ' + roundIdx + '/' + planRounds + ' 局：已清 ' + st.mainRooms + ' 个主路房（第 ' + Math.min(3, st.bossDone) + '/3 层 BOSS），进丹气/丹元门 ' + st.doorsEntered + ' 个、跳过非丹门 ' + st.doorsSkipped + ' 个');
      if (st.bossDone >= 3) {
        log('✅ 三层主线 BOSS 已全部打穿：本局清 ' + st.mainRooms + ' 个主路房，进丹气/丹元门 ' + st.doorsEntered + ' 个，跳过带不出奖励的门 ' + st.doorsSkipped + ' 个');
        break;
      }

      // 3) 推进下一关
      let n = null;
      try { n = await protoRawCall((ok, err) => copyHandler.enterRogueLikeNext(cur.stageId, 0, {}, {}, ok, err), 10000); }
      catch (eNext) { rawLog('[幻境] 推进下一关返回无后续/异常: ' + String((eNext && eNext.message) || eNext)); }
      if (!n || !n.stageId || n.stageId === cur.stageId) {
        log('已到本局最后可推进的房间，准备结算');
        break;
      }
      cur = n;
      if (cur.instId) st.instId = cur.instId;
      await sleep(250);
    }

    await sleep(300);
    let settleOk = false, settleMsg = '';
    if (cur && cur.seed && typeof hex_md5 === 'function') {
      try {
        const e2 = JSON.parse(JSON.stringify(PROTO_SETTLE_TPL));
        e2.seed = cur.seed; e2.finalSeed = Math.floor(Math.random() * 1e9);
        if (p.params && p.params.ppppm) e2.ppppm = p.params.ppppm;
        try { delete e2.stageIdRecoverys; } catch (eDel) {}
        try { const __u = ModelManager.getUserId(); if (__u) e2.uidDamages[String(__u) + '|4399|10'] = 2100000 + Math.floor(Math.random() * 900000); } catch (eU) {}
        const md5 = hex_md5(encodeURIComponent('q61D6NQhBO6rkWs157xT' + cur.seed + JSON.stringify(e2)));
        const settle = await protoRawCall((ok, err) => copyHandler.gameSettle({ evaluate: 1, md5: md5, params: e2 }, ok, err), 12000);
        if (settle && settle.code === 200) {
          settleOk = true;
          try { ModelManager.updateSettleData(settle, 1); } catch (eU) {}
          if (settle.drops || settle.initDrops) {
            const extra = collectStPairsDeep([settle.drops, settle.initDrops]).filter(pr => isRogueDanItem(pr[0]));
            if (extra.length) st.rewardPairs = st.rewardPairs.concat(extra);
          }
        } else {
          settleMsg = String((settle && (settle.msg || settle.error)) || '结算未返回 code 200');
        }
      } catch (eS) { settleMsg = String((eS && eS.message) || eS); }
    }
    await protoGameExit();
    await sleep(400);
    const b1 = bagSnap();
    const rw = st.rewardPairs.length ? reportRewards([st.rewardPairs], 12) : { items: [], text: '' };
    const ok = settleOk || st.pickOk > 0;
    return {
      ok: ok, settleOk: settleOk, settleMsg: settleMsg,
      mainRooms: st.mainRooms, doorsEntered: st.doorsEntered, doorsSkipped: st.doorsSkipped, doorsLooted: st.doorsLooted,
      pickOk: st.pickOk, danqiPick: st.danqiPick, danyuanPick: st.danyuanPick, skippedNonDan: st.skippedNonDan,
      danqiDelta: b1.danqi - b0.danqi, danyuanDelta: b1.danyuan - b0.danyuan,
      limitBefore: b0.limit, limitAfter: b1.limit,
      rewardText: rw.text && rw.text !== '无道具奖励' ? itemsToText(rw.items, 5) : ''
    };
  }

  async function rogueClearRun(opts) {
    opts = opts || {};
    const stageId = Number(opts.stageId) || 1010;
    const needCount = (stageId >= 1003 && stageId <= 1022) ? 3 : 1;
    let stageName = String(stageId);
    try { const sc = ModelManager.GetStageConfigById(stageId); if (sc && sc.name) stageName = sc.name; } catch (eN) {}
    const getLimit = () => {
      try { return Number(dataMgr.curRecord.sundries.rogueLikeLimit) || 0; } catch (e) { return 0; }
    };
    const left0 = getLimit();
    const wantTimes = Number(opts.times) || 0; // 0 = 打满今日免费幻境次数
    const maxRoundsByLimit = Math.floor(left0 / needCount);
    const planRounds = Math.min(wantTimes > 0 ? wantTimes : maxRoundsByLimit, maxRoundsByLimit);

    log('▶ 开始西行幻境「' + stageName + '」：三层主线打到底，只进产丹气（内丹）和丹元的门，其余门自动跳过；每局消耗 ' + needCount + ' 点幻境奖励次数，当前剩余 ' + left0 + ' 点');
    if (left0 < needCount || planRounds < 1) {
      const msg = '今日幻境免费奖励次数不足（剩 ' + left0 + ' 点，完整一局需 ' + needCount + ' 点），未执行，也不花点券买次数';
      log('⏸ ' + msg);
      reportProgress(0, 1, msg, 100);
      return { ok: false, summaryText: '⏸ 西行幻境（' + stageName + '）：' + msg };
    }

    let okRounds = 0, totRooms = 0, totDoors = 0, totDoorsSkipped = 0, totDq = 0, totDy = 0, lastReason = '';
    const rwAll = [];
    for (let r = 1; r <= planRounds; r++) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      const limNow = getLimit();
      if (limNow < needCount) {
        lastReason = '幻境免费奖励次数已用完（剩 ' + limNow + ' 点），已自动停止后续局数';
        log('⏸ ' + lastReason);
        break;
      }
      try {
        const one = await rogueOneRoundFull(stageId, r, planRounds, needCount);
        if (one && one.ok) {
          okRounds++;
          totRooms += one.mainRooms; totDoors += one.doorsEntered; totDoorsSkipped += (one.doorsSkipped || 0);
          totDq += one.danqiDelta; totDy += one.danyuanDelta;
          reportProgress(r, planRounds, '已完成 ' + okRounds + '/' + planRounds + ' 局幻境');
          log('✅ [进度 ' + r + '/' + planRounds + '] 本局完成：清主路 ' + one.mainRooms + ' 房，进丹气/丹元门 ' + one.doorsEntered + ' 个、跳过非丹门 ' + (one.doorsSkipped || 0) + ' 个，拾取丹气 ' + (one.danqiPick || 0) + ' 件、丹元 ' + (one.danyuanPick || 0) + ' 件' + (one.rewardText ? '｜收获 ' + one.rewardText : ''));
        } else {
          lastReason = (one && (one.reason || one.settleMsg)) || '本局未完成有效拾取';
          log('⚠️ 第 ' + r + ' 局未成功：' + lastReason + '，已停止后续局避免浪费次数');
          break;
        }
      } catch (eRun) {
        lastReason = cleanReason(eRun);
        log('⚠️ 第 ' + r + ' 局异常中断：' + lastReason);
        await protoGameExit();
        break;
      }
      if (r < planRounds) await sleep(1500);
    }

    const leftEnd = getLimit();
    if (okRounds > 0) {
      const summaryText = '✅ 西行幻境（' + stageName + '）完整通关 ' + okRounds + ' 局：累计清主路 ' + totRooms + ' 房，进丹气/丹元门 ' + totDoors + ' 个、跳过带不出奖励的门 ' + totDoorsSkipped + ' 个，丹气 +' + Math.max(0, totDq) + '、丹元 +' + Math.max(0, totDy) + '；剩余幻境次数 ' + leftEnd;
      return { ok: true, okCount: okRounds, summaryText: summaryText };
    }
    const summaryText = '⚠️ 西行幻境（' + stageName + '）：本次未完成（' + (lastReason || '未执行') + '），剩余次数 ' + leftEnd;
    return { ok: false, summaryText: summaryText, reason: lastReason };
  }

  // ===== 守护昆仑（守卫昆仑山，type:23 翅膀材料塔防副本）：按关自选次数，只耗免费奖励次数 klTowerLimit =====
  // 5 种羽丝对应 5 组关卡升级不同羽毛（dataApi.feather.nextCost 已核对）；未解锁按 stage.lvOpen 判定（等级不足拒绝执行）。
  // 免费次数上限 guardKunlun[0]=1/天，但次数 0 后游戏仍允许「坚持挑战」拿 0 奖励——本模块坚决只在 klTowerLimit>=1 时进本，绝不买次数。
  const KUNLUN_STAGE_META = [
    { id: 999140101, name: '昆仑西城', lvOpen: 30 },
    { id: 999140102, name: '昆仑东城', lvOpen: 70 },
    { id: 999140103, name: '昆仑湖', lvOpen: 80 },
    { id: 999140201, name: '昆仑岩城', lvOpen: 90 },
    { id: 999140202, name: '昆仑山城', lvOpen: 100 },
    { id: 999140203, name: '昆仑天池', lvOpen: 110 },
    { id: 999140301, name: '玉虚峰', lvOpen: 120 },
    { id: 999140302, name: '玉珠峰', lvOpen: 130 },
    { id: 999140303, name: '玉清峰', lvOpen: 140 },
    { id: 999140401, name: '悬圃-下层', lvOpen: 150 },
    { id: 999140402, name: '悬圃-中层', lvOpen: 160 },
    { id: 999140403, name: '悬圃-上层', lvOpen: 170 },
    { id: 999140501, name: '弱水-上游', lvOpen: 180 },
    { id: 999140502, name: '弱水-中游', lvOpen: 200 },
    { id: 999140503, name: '弱水-下游', lvOpen: 220 }
  ];

  async function kunlunGuardRun(opts) {
    opts = opts || {};
    const timesMap = (opts.stageTimes && typeof opts.stageTimes === 'object') ? opts.stageTimes : {};
    const getLimit = () => {
      try {
        if (typeof ModelManager.getStageFightCout === 'function' && typeof StageType !== 'undefined') {
          const v = Number(ModelManager.getStageFightCout(StageType.defenseKunLun));
          if (isFinite(v) && v >= 0) return v;
        }
      } catch (e) {}
      try { return Number(dataMgr.curRecord.sundries.klTowerLimit) || 0; } catch (e) { return 0; }
    };
    let myLv = 1;
    try { myLv = Number(ModelManager.getUserLevel()) || 1; } catch (e) {}
    const tasks = [];
    let planTotal = 0, skippedLocked = 0;
    for (const meta of KUNLUN_STAGE_META) {
      const want = Math.max(0, Math.min(50, Math.floor(Number(timesMap[meta.id]) || 0)));
      if (!want) continue;
      let stName = meta.name, lvOpen = meta.lvOpen;
      try { const sc = ModelManager.GetStageConfigById(meta.id); if (sc) { if (sc.name) stName = sc.name; if (sc.lvOpen != null) lvOpen = Number(sc.lvOpen) || meta.lvOpen; } } catch (e) {}
      if (myLv < lvOpen) {
        skippedLocked++;
        log('「' + stName + '」需角色 Lv.' + lvOpen + ' 解锁（当前 Lv.' + myLv + '），已自动跳过');
        continue;
      }
      tasks.push({ stageId: meta.id, name: stName, want: want });
      planTotal += want;
    }

    const left0 = getLimit();
    log('开始守护昆仑（按关选次数）：选定 ' + tasks.length + ' 个关卡共 ' + planTotal + ' 次，当前免费奖励剩余 ' + left0 + ' 次（次数 0 立即干净停，不买次数不空刷）');
    if (planTotal < 1) {
      const msg = skippedLocked ? '选中的关卡尚未解锁，没有可执行的关卡次数' : '所有关卡次数均为「0 次（不打）」，未执行';
      return { ok: false, summaryText: '守护昆仑：' + msg, reason: msg };
    }
    if (left0 < 1) {
      const msg = '今日守护昆仑免费奖励次数已用完（剩 0 次），未执行，也不花点券或道具购买次数';
      log(msg);
      reportProgress(0, planTotal, msg, 100);
      return { ok: false, summaryText: '守护昆仑：' + msg, reason: msg };
    }

    let okRuns = 0, doneRuns = 0, doneStages = 0, lastReason = '', stopAll = false;
    for (let ti = 0; ti < tasks.length && !stopAll; ti++) {
      const task = tasks[ti];
      let stageOk = 0;
      for (let k = 1; k <= task.want; k++) {
        if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
        const lim = getLimit();
        if (lim < 1) {
          lastReason = '免费奖励次数已用完（剩 ' + lim + ' 次）';
          log('今日免费奖励次数已用完（剩 ' + lim + ' 次），已干净停止，不空刷也不买次数');
          stopAll = true;
          break;
        }
        reportProgress(doneRuns, planTotal, '守护昆仑「' + task.name + '」第 ' + k + '/' + task.want + ' 次…');
        const r = await protoClearRun({ stageId: task.stageId });
        doneRuns++;
        if (r && r.ok) {
          okRuns++; stageOk++;
          log('「' + task.name + '」第 ' + k + '/' + task.want + ' 次协议通关成功，剩余免费次数 ' + getLimit());
        } else {
          lastReason = (r && r.reason) || '本局协议结算未通过';
          log('「' + task.name + '」第 ' + k + ' 次未成功：' + lastReason + '，已停止后续次数避免浪费次数');
          stopAll = true;
          break;
        }
        await sleep(400);
      }
      if (stageOk > 0) doneStages++;
      if (stageOk < task.want) stopAll = true;
    }

    const leftEnd = getLimit();
    if (okRuns > 0) {
      const summaryText = '守护昆仑完成 ' + okRuns + ' 次（计划 ' + planTotal + ' 次），涉及 ' + doneStages + ' 个关卡' + (lastReason ? '，后续停止原因：' + lastReason : '') + '；剩余免费奖励次数 ' + leftEnd;
      reportProgress(planTotal, planTotal, '已完成 ' + okRuns + ' 次守护昆仑');
      return { ok: true, okCount: okRuns, summaryText: summaryText };
    }
    const summaryText = '守护昆仑：本次未完成（' + (lastReason || '未执行') + '），剩余免费次数 ' + leftEnd;
    return { ok: false, summaryText: summaryText, reason: lastReason };
  }

  // ===== 万灵塔（pet_tower）：官方 quickFightAiCopy 内存推演逐关推进（enter 带 towerNum/clearId），打到打不过为止 =====
  // 实测：enterSingleCopyNew({stageId:999040101,towerNum:层,clearId:关,params:{quicklyFight:true}}) → 带 info → MUtil.quickFightAiCopy 推演 + gameSettle 服务端校验；
  // 首通（新 clearId）不扣奖励次数，失败(ret=0)无掉落且进度不变；掉落为 11300 宠物经验 + 宠物装备(petEquips)。
  async function petTowerRun(opts) {
    opts = opts || {};
    const maxFights = Number(opts.maxFights) > 0 ? Math.min(100, Number(opts.maxFights)) : 100;
    const stageId = 999040101;
    const readHist = () => {
      try { const h = ModelManager.getPetTowerCopyHistory() || {}; return { floor: Number(h.towerNum) || 1, cleared: Array.isArray(h.clearIds) ? h.clearIds.map(Number) : [], num: h.num }; }
      catch (e) { return { floor: 1, cleared: [], num: 0 }; }
    };
    const floorRows = (floor) => {
      const t = (dataApi.petTower && (dataApi.petTower.data || dataApi.petTower)) || {};
      const rows = [];
      for (const k of Object.keys(t)) { const r = t[k]; if (r && Number(r.floor) === floor) rows.push(r); }
      rows.sort((a, b) => Number(a.stage) - Number(b.stage));
      return rows;
    };
    const lim = () => { try { return Number(dataMgr.curRecord.sundries.wanLingTaLimit) || 0; } catch (e) { return 0; } };
    const h0 = readHist();
    let curFloor = h0.floor, curCleared = h0.cleared.slice();
    log('[万灵塔] 当前进度：第 ' + curFloor + ' 层，已通关卡 [' + curCleared.join(',') + ']，奖励次数 ' + lim());
    const fights = [];
    let okCount = 0;
    for (let n = 0; n < maxFights; n++) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      let rows = floorRows(curFloor);
      let next = rows.find(r => curCleared.indexOf(Number(r.stage)) < 0);
      if (!next) {
        const h2 = readHist();
        if (h2.floor > curFloor) { curFloor = h2.floor; curCleared = h2.cleared.slice(); rows = floorRows(curFloor); next = rows.find(r => curCleared.indexOf(Number(r.stage)) < 0); }
        if (!next) { log('[万灵塔] 第 ' + curFloor + ' 层已无可打关卡（已清完或本地未同步），结束'); break; }
      }
      const clearId = Number(next.stage);
      log('[万灵塔] 挑战 第' + curFloor + '层 第' + clearId + '关（战力 ' + next.power + '）…');
      const params = { stageId: stageId, towerNum: curFloor, clearId: clearId, params: { quicklyFight: true } };
      const rr = await new Promise(resolve => {
        let done = false;
        const fin = (o) => { if (done) return; done = true; clearTimeout(timer); resolve(o); };
        const timer = setTimeout(() => fin({ ok: false, reason: '推演结算超时(40s)' }), 40000);
        try {
          MUtil.checkCopyParam(params);
          copyHandler.enterSingleCopyNew(params, function (t) {
            try { MUtil.checkPpppmEEE(t, params.params && params.params.ppppm); } catch (e) {}
            if (t && t.hasOwnProperty('info')) {
              MUtil.quickFightAiCopy({
                serverData: t,
                hideEffectFn: function () { fin({ ok: false, reason: '推演未完成（可能被前置状态拦截）' }); },
                settleFn: function (sres) { fin({ ok: true, ret: sres && sres.ret, res: sres && sres.res }); }
              });
            } else {
              fin({ ok: true, ret: (t && t.params && t.params.evaluate) || 1, res: t, direct: true });
            }
          }, null, function (err) { fin({ ok: false, reason: String((err && (err.error || err.message)) || err || '进入请求失败') }); });
        } catch (e) { fin({ ok: false, reason: String((e && e.message) || e) }); }
      });
      if (!rr || !rr.ok) { log('[万灵塔] 第' + curFloor + '层第' + clearId + '关 失败：' + (rr && rr.reason)); fights.push({ floor: curFloor, clearId: clearId, win: false, reason: rr && rr.reason }); break; }
      const res = rr.res || {};
      const ch = res.copyHistory && res.copyHistory[String(stageId)];
      const initDrops = Array.isArray(res.initDrops) ? res.initDrops : [];
      const pe = res.drops && res.drops.petEquips ? res.drops.petEquips.length : 0;
      if (rr.ret === 1) {
        okCount++;
        const nowFloor = ch ? (Number(ch.towerNum) || curFloor) : curFloor;
        const nowCleared = ch && Array.isArray(ch.clearIds) ? ch.clearIds.map(Number) : curCleared.concat([clearId]);
        log('[万灵塔] 第' + curFloor + '层第' + clearId + '关 通关！掉落 ' + (initDrops.length ? JSON.stringify(initDrops) : '无') + (pe ? ' 宠物装备×' + pe : '') + '，进度：第' + nowFloor + '层 已通关卡[' + nowCleared.join(',') + ']');
        fights.push({ floor: curFloor, clearId: clearId, win: true, initDrops: initDrops, petEquips: pe });
        curFloor = nowFloor; curCleared = nowCleared;
        await sleep(250);
      } else {
        log('[万灵塔] 第' + curFloor + '层第' + clearId + '关 未通关（战力不足），停止推进（提升宠物战力后再跑）');
        fights.push({ floor: curFloor, clearId: clearId, win: false });
        break;
      }
    }
    const hEnd = readHist();
    log('[万灵塔] 完成：本次通关 ' + okCount + ' 关，进度 第' + curFloor + '层 已通关卡[' + curCleared.join(',') + ']，奖励次数 ' + lim());
    return { ok: okCount > 0, floor: curFloor, cleared: curCleared, fights: fights, winCount: okCount, limit: lim(), localFloor: hEnd.floor, localCleared: hEnd.cleared };
  }

  // ===== 宝库（百宝袋宝箱）：openSurpriseBox({isAll:true}) 一键开启到期宝箱（零消耗；未到期服务端报「没有可开启的宝箱」） =====
  async function baokuRun(opts) {
    opts = opts || {};
    const now = (() => { try { return ModelManager.getNowTime(); } catch (e) { return Date.now(); } })();
    let bag = [];
    try { bag = ModelManager.getSurpriseBoxBag() || []; } catch (e) {}
    const valid = bag.filter(x => x && x.id);
    const ready = valid.filter(x => Number(x.openTime) <= now);
    const next = valid.filter(x => Number(x.openTime) > now).sort((a, b) => a.openTime - b.openTime)[0];
    log('[宝库] 宝箱 ' + valid.length + ' 个，其中可立即开启 ' + ready.length + ' 个' + (next ? '；最早可开箱还需 ' + Math.ceil((next.openTime - now) / 60000) + ' 分钟' : ''));
    if (!ready.length) {
      return { ok: false, reason: '暂无可开启的宝箱（未到倒计时）', total: valid.length, ready: 0, nextInMs: next ? next.openTime - now : null };
    }
    try {
      const r = await afCall((ok, err) => netHandler.openSurpriseBox({ isAll: true }, ok, err), 12000);
      if (r && r.error) { log('[宝库] 开箱被拒：' + r.error); return { ok: false, reason: String(r.error) }; }
      let dropsInfo = '';
      try { if (r && r.drops) { ModelManager.giveItem(r.drops, { show: false }); const bRw = reportRewards(r.drops, 8); dropsInfo = bRw.text; } } catch (e) {}
      const opened = (r && r.openIndexs) || [];
      log('✅ 宝库已开启 ' + opened.length + ' 个宝箱' + (dropsInfo ? '，获得：' + dropsInfo : ''));
      return { ok: true, opened: opened.length, drops: r && r.drops };
    } catch (e) { log('[宝库] 开箱失败：' + String((e && e.message) || e)); return { ok: false, reason: cleanReason(e) }; }
  }

  // ===== 幸运抽奖（活动 200025 祈签送福）：仅在有免费次数(val>0)且奖池未抽满时用 isCost=false 抽，绝不花元宝 =====
  async function luckyDrawRun(opts) {
    opts = opts || {};
    let act = null;
    try { act = ModelManager.getActivityDataByType(200025); } catch (e) {}
    if (!act) { log('[幸运抽奖] 活动 200025（祈签送福）当前未开放，跳过'); return { ok: false, reason: '活动未开放' }; }
    const pid = (act && act.id) || 2000251;
    let p = null;
    try { p = ModelManager.getActivitiesPromotionsById(pid); } catch (e) {}
    if (!p) { log('[幸运抽奖] 未取到活动数据（' + pid + '），跳过'); return { ok: false, reason: '未取到活动数据' }; }
    const hasDraw = (p.data && p.data.hasDraw) || {};
    let rows = [];
    try { rows = dataApi.luckyDraw.findByOpts({ group: 1 }) || []; } catch (e) {}
    const remainObj = {}; let remainNum = 0;
    for (const r of rows) { if (!remainObj.hasOwnProperty(r.id)) remainObj[r.id] = Number(r.times) || 0; if (hasDraw[r.id]) remainObj[r.id] -= Number(hasDraw[r.id]) || 0; remainNum += remainObj[r.id]; }
    const free = Number(p.val) || 0;
    log('[幸运抽奖] 活动 ' + pid + '：免费次数 ' + free + '，奖池剩余 ' + remainNum);
    if (free <= 0) { log('[幸运抽奖] 今日无免费次数，不花元宝，跳过'); return { ok: false, reason: '今日无免费次数', val: free, remainNum: remainNum }; }
    if (remainNum <= 0) { log('[幸运抽奖] 奖池已抽满，跳过'); return { ok: false, reason: '奖池已抽满', val: free }; }
    let drawn = 0; const got = [];
    for (let i = 0; i < free && i < remainNum; i++) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      try {
        const r = await afCall((ok, err) => netHandler.getLuckyDraw(pid, false, ok, err), 10000);
        if (r && r.error) { log('[幸运抽奖] 第' + (i + 1) + '抽被拒：' + r.error); break; }
        if (r && Array.isArray(r.cost) && r.cost.length) { log('⚠️ 幸运抽奖检测到额外消耗，已立即停止避免误扣道具'); rawLog('抽奖消耗: ' + JSON.stringify(r.cost)); break; }
        try { if (r && r.drops) ModelManager.giveItem(r.drops, { show: false }); } catch (e) {}
        try { if (r && r.info) ModelManager.setActivitiesPromotionsById(pid, r.info); } catch (e) {}
        drawn++; got.push(r && (r.drops || r.luckyDrawId));
        const lRw = reportRewards(r && r.drops, 6);
        log('🎁 幸运抽奖第 ' + (i + 1) + '/' + free + ' 抽完成' + (lRw.items.length ? '，获得：' + lRw.text : '')); rawLog('抽奖原始回包: ' + (() => { try { return JSON.stringify(r); } catch (e) { return String(r); } })());
      } catch (e) { log('[幸运抽奖] 第' + (i + 1) + '抽异常：' + String((e && e.message) || e)); break; }
      await sleep(500);
    }
    log('[幸运抽奖] 完成，本次免费抽 ' + drawn + ' 次');
    return { ok: drawn > 0, drawn: drawn, val: free, remainNum: remainNum };
  }

  // ===== 日常组合：按给定顺序依次执行多个已就绪模块，单项失败不中断，最后汇总 =====
  const DAILY_COMBO_DEFAULT = ['sign_calendar', 'sign_week', 'active_box', 'indulgence_free', 'god_free', 'mail_claim', 'league_donate'];
  async function dailyComboRun(opts) {
    opts = opts || {};
    let ids = Array.isArray(opts.ids) && opts.ids.length ? opts.ids.slice() : DAILY_COMBO_DEFAULT.slice();
    ids = ids.filter(id => id && id !== 'daily_combo' && MODULES[id] && MODULES[id].ready);
    if (!ids.length) return { ok: false, reason: '没有可执行的已就绪模块' };
    log('[组合] 开始顺序执行 ' + ids.length + ' 项：' + ids.map(id => MODULES[id].name).join(' → '));
    const results = [];
    for (let i = 0; i < ids.length; i++) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      const id = ids[i];
      log('[组合] (' + (i + 1) + '/' + ids.length + ') ' + MODULES[id].name + ' …');
      try {
        const r = await MODULES[id].run((opts.extra && opts.extra[id]) || {});
        const ok = !(r && r.ok === false);
        results.push({ id: id, name: MODULES[id].name, ok: ok, detail: r });
        log('[组合] ' + MODULES[id].name + ' → ' + (ok ? '完成' : ('失败：' + ((r && r.reason) || ''))));
      } catch (e) {
        const msg = String((e && e.message) || e);
        if (msg.indexOf('__ZM_USER_STOP__') >= 0) throw e;
        results.push({ id: id, name: MODULES[id].name, ok: false, error: msg });
        log('[组合] ' + MODULES[id].name + ' → 异常：' + msg);
      }
      await sleep(350);
    }
    const okN = results.filter(r => r.ok).length;
    log('[组合] 汇总：' + okN + '/' + results.length + ' 项成功' + (okN < results.length ? '；失败项：' + results.filter(r => !r.ok).map(r => r.name).join('、') : ''));
    return { ok: true, total: results.length, success: okN, results: results };
  }

  // ===== 悬赏任务协议流（v0.6.6 重写）：
  // taskState: -1 未接取 / 0 已接取未完成 / 1 已完成待领奖 / 2 已结束
  // 每单严格遵循官方规则：领奖必须消耗 wantedRewardLimit（倍数 multiply 扣对应点数，0 次直接停，绝不买次数/元宝）
  function getWantedRewardLeft() {
    let base = 0, extra = 0;
    try { base = Number(TaskManager.getWantedRewardLimit()) || 0; } catch (e) { base = 0; }
    try {
      if (typeof TimeBoatManager !== 'undefined' && TimeBoatManager.getFountainCurr) {
        const ft = (window.FIGHT_NUM_TYPE || (typeof FIGHT_NUM_TYPE !== 'undefined' ? FIGHT_NUM_TYPE : {})) || {};
        const key = ft.wantedRewardLimit || 'wantedRewardLimit';
        extra = Number(TimeBoatManager.getFountainCurr(key)) || 0;
      }
    } catch (e2) { extra = 0; }
    return { left: Math.max(0, base + extra), base: base, extra: extra };
  }

  function getWantedRewardMax() {
    try { const a = ModelManager.findConstsOneDataByOpts('taskMoneyNum'); if (a && Number(a[0]) > 0) return Number(a[0]); } catch (e) {}
    return 6;
  }

  function syncWantedLocal(r, taskId, fallbackTasks) {
    try { if (r && r.wantedRewardLimit !== undefined && TaskManager.setWantedRewardLimit) TaskManager.setWantedRewardLimit(r.wantedRewardLimit); } catch (e) {}
    try { if (r && r.timeFountainLimit && typeof TimeBoatManager !== 'undefined' && TimeBoatManager.updateTimeFountainLimit) TimeBoatManager.updateTimeFountainLimit({ wantedRewardLimit: r.timeFountainLimit }); } catch (e0) {}
    try {
      if (Array.isArray(fallbackTasks) && TaskManager.setWantedTasks) {
        if (r && r.newWantedTask) {
          const idx = fallbackTasks.findIndex(t => t.id === taskId);
          if (idx >= 0) fallbackTasks[idx] = r.newWantedTask;
        }
        TaskManager.setWantedTasks(fallbackTasks);
      }
    } catch (e2) {}
    try {
      if (r && r.drops && ModelManager.giveItem) ModelManager.giveItem(r.drops, { show: false });
      if (r && r.addBox && ModelManager.addSurpriseBoxBag) ModelManager.addSurpriseBoxBag(r.addBox);
    } catch (e3) {}
  }

  async function wantedFetchTasks(routeGet) {
    const g = await protoServerCall(routeGet, {}, 9000, '悬赏');
    return (g && g.wantedTasks) ? g.wantedTasks : [];
  }

  function getWantedRefreshInfo() {
    let freeMax = 3, price = 500, cd = 10;
    try {
      const a = ModelManager.findConstsOneDataByOpts('taskMoneyReset');
      if (a && a.length >= 3) { freeMax = Number(a[0]) || 0; price = Number(a[1]) || 0; cd = Number(a[2]) || 0; }
    } catch (e) {}
    let used = 0;
    try { if (TaskManager.getRefreshWantedNum) used = Number(TaskManager.getRefreshWantedNum()) || 0; } catch (e2) {}
    return { freeMax: freeMax, used: used, freeLeft: Math.max(0, freeMax - used), price: price, cd: cd };
  }

  async function wantedRun(opts) {
    opts = opts || {};
    const maxTimes = Math.max(1, Math.min(10, Number(opts.maxTimes) || 6));
    const minStar = opts.minStar !== undefined && opts.minStar !== null && opts.minStar !== '' ? Math.max(1, Math.min(5, Number(opts.minStar) || 4)) : 4;
    const autoRefresh = !(opts.autoRefresh === false || Number(opts.autoRefresh) === 0);
    const starRuleTxt = minStar >= 5 ? '只接 5 星（4 星及以下不接）' : ('接 ' + minStar + ' 星及以上（5 星优先、同星优先 ×1 多翻台，×2 双倍单同样划算）');
    reportProgress(0, maxTimes, '正在读取悬赏任务与今日剩余领奖次数…');
    const routeGet = routeFromHandler(netHandler.getWantedTask) || 'scene.taskHandler.getWantedTask_03c3f61d';
    const routeAccept = routeFromHandler(netHandler.acceptWantedTask) || 'scene.taskHandler.acceptWantedTask_e058eae0';
    const routeComplete = routeFromHandler(netHandler.completeWantedTask) || 'scene.taskHandler.completeWantedTask';
    const routeRefresh = routeFromHandler(netHandler.refreshWantedTask) || 'scene.taskHandler.refreshWantedTask_e3172f7f';
    const maxReward = getWantedRewardMax();
    const firstInfo = getWantedRewardLeft();
    const firstRf = getWantedRefreshInfo();
    log('▶ 开始悬赏：今日领奖次数剩 ' + firstInfo.left + '/' + maxReward + '，' + starRuleTxt + '，不用悬赏令（不走快速完成）' + (autoRefresh ? '；免费刷新剩 ' + firstRf.freeLeft + '/' + firstRf.freeMax + ' 次可用于找高星（0 点券）' : '；不自动刷新'));
    if (firstInfo.left <= 0) {
      const msg = '今日悬赏奖励次数已用完（' + firstInfo.left + '/' + maxReward + '），已自动停止，不再接取任务，也不花点券或道具。';
      log('⏸ ' + msg);
      reportProgress(0, maxTimes, msg, 100);
      return { ok: false, claimed: 0, results: [], reason: msg, summaryText: '⏸ 本次完成 0 单悬赏：' + msg };
    }

    const done = [];
    let stopReason = '';
    let curTasks = null;
    let refreshCount = 0, guard = 0, lastRefreshAt = 0, lastSkipKey = '';
    while (done.length < maxTimes && guard++ < 60) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      const infoNow = getWantedRewardLeft();
      if (infoNow.left <= 0) {
        stopReason = '今日悬赏奖励次数已用完（' + infoNow.left + '/' + maxReward + '），已干净停止';
        log('⏸ ' + stopReason);
        break;
      }
      try {
        curTasks = await wantedFetchTasks(routeGet);
        try { if (TaskManager.setWantedTasks) TaskManager.setWantedTasks(curTasks); } catch (e0) {}
      } catch (e) {
        stopReason = '读取悬赏任务列表失败：' + cleanReason(e);
        log('⚠️ ' + stopReason);
        break;
      }
      curTasks = Array.isArray(curTasks) ? curTasks : [];
      const alive = curTasks.filter(t => t.taskState !== 2);
      const lowStars = alive.filter(t => (Number(t.star) || 1) < minStar);
      const skipKey = lowStars.map(t => t.id).join(',');
      if (lowStars.length && skipKey !== lastSkipKey) {
        lastSkipKey = skipKey;
        const preview = lowStars.slice(0, 3).map(t => {
          let n = String(t.id);
          try { const c = dataApi.taskMoney && dataApi.taskMoney.findById ? dataApi.taskMoney.findById(t.id) : null; if (c && c.name) n = c.name; } catch (e4) {}
          return '「' + n + '」★' + (t.star || 1);
        }).join('、');
        log('ℹ️ 跳过 ' + lowStars.length + ' 个低星悬赏（' + preview + (lowStars.length > 3 ? ' 等' : '') + '），只接 ' + minStar + ' 星及以上');
      }

      const usable = alive.filter(t => {
        const star = Number(t.star) || 1;
        const mul = Math.max(1, Number(t.multiply) || 1);
        return star >= minStar && (t.taskState === 1 || t.taskState === -1 || t.taskState === 0) && mul <= infoNow.left;
      }).sort((a, b) => {
        // 收益最优化排序：1) 待领奖最优先；2) 星级高优先（5★ 每点 5 份 > 4★ 每点 4 份，与倍数无关）；3) 同星优先 ×1（多触发补卡翻台、能填 1 点尾额度）
        const ap = a.taskState === 1 ? 0 : 1, bp = b.taskState === 1 ? 0 : 1;
        if (ap !== bp) return ap - bp;
        const as = Number(a.star) || 1, bs = Number(b.star) || 1;
        if (as !== bs) return bs - as;
        const am = Math.max(1, Number(a.multiply) || 1), bm = Math.max(1, Number(b.multiply) || 1);
        return am - bm;
      });

      if (!usable.length) {
        const rf = getWantedRefreshInfo();
        const hasStarOnBoard = alive.some(t => (Number(t.star) || 1) >= minStar);
        const hasPendingClaim = alive.some(t => t.taskState === 1);
        if (hasPendingClaim) {
          stopReason = '当前列表没有可领取的 ' + minStar + ' 星及以上悬赏，但有已完成待领奖任务，刷新会将其清掉，已停止保护奖励';
          log('⏸ ' + stopReason);
          break;
        }
        if (hasStarOnBoard && (!autoRefresh || rf.freeLeft <= 0)) {
          stopReason = '列表中有 ' + minStar + ' 星及以上任务，但剩余领奖额度 ' + infoNow.left + ' 点不足以支付其领取倍数（如 ×2 任务需 2 点额度），且免费刷新不可用，已保护性停止（不花点券刷新）';
          log('⏸ ' + stopReason);
          break;
        }
        if (!autoRefresh) {
          stopReason = '当前列表没有 ' + minStar + ' 星及以上悬赏（已跳过 ' + lowStars.length + ' 个低星任务），未开启自动免费刷新，已停止';
          log('⏸ ' + stopReason);
          break;
        }
        if (rf.freeLeft <= 0) {
          stopReason = '当前列表没有可做的 ' + minStar + ' 星及以上悬赏，且今日免费刷新次数已用完（' + rf.used + '/' + rf.freeMax + '，继续刷新需花 ' + rf.price + ' 点券），已自动跳过刷新并停止';
          log('⏸ ' + stopReason);
          break;
        }
        if (rf.cd > 0 && lastRefreshAt > 0) {
          const waitMs = rf.cd * 1000 - (Date.now() - lastRefreshAt);
          if (waitMs > 0) {
            reportProgress(done.length, maxTimes, '等待悬赏刷新冷却（约 ' + Math.ceil(waitMs / 1000) + ' 秒）…');
            await sleep(Math.min(waitMs + 200, 15000));
            if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
          }
        }
        log('🔄 当前页无可领取的 ' + minStar + ' 星及以上悬赏，使用 1 次免费刷新寻找（今日免费刷新剩 ' + rf.freeLeft + ' 次，0 点券）…');
        reportProgress(done.length, maxTimes, '正在免费刷新寻找 ' + minStar + ' 星及以上悬赏…');
        let g = null;
        try {
          g = await protoServerCall(routeRefresh, {}, 9000, '悬赏免费刷新');
        } catch (er) {
          stopReason = '免费刷新悬赏被服务端拒绝：' + cleanReason(er) + '（已停止，未花点券重试）';
          log('⚠️ ' + stopReason);
          break;
        }
        lastRefreshAt = Date.now();
        refreshCount++;
        try {
          if (g && g.wantedTasks && TaskManager.setWantedTasks) TaskManager.setWantedTasks(g.wantedTasks);
          if (g && g.refreshWantedNum !== undefined && TaskManager.setRefreshWantedNum) TaskManager.setRefreshWantedNum(g.refreshWantedNum);
        } catch (e5) {}
        curTasks = (g && g.wantedTasks) ? g.wantedTasks : [];
        if (!curTasks.length) { try { curTasks = await wantedFetchTasks(routeGet); } catch (e6) {} }
        const rfAfter = getWantedRefreshInfo();
        log('🔄 刷新完成：当前槽位星级 ' + (curTasks || []).map(t => '★' + (Number(t.star) || 1)).join(' / ') + '（今日免费刷新剩 ' + rfAfter.freeLeft + '/' + rfAfter.freeMax + '）');
        await sleep(800);
        continue;
      }

      let task = usable[0];
      const star = Number(task.star) || 1;
      const mul = Math.max(1, Number(task.multiply) || 1);
      let tName = String(task.id), stageTarget = task.id;
      try {
        const cfg = dataApi.taskMoney && dataApi.taskMoney.findById ? dataApi.taskMoney.findById(task.id) : null;
        if (cfg) { tName = cfg.name || tName; if (cfg.stageTarget) stageTarget = cfg.stageTarget; }
      } catch (e1) {}
      rawLog('[悬赏] 选中任务 id=' + task.id + ' 名称=' + tName + ' stageTarget=' + stageTarget + ' star=' + star + ' multiply=' + mul + ' state=' + task.taskState);

      // 1. 接取未接取的任务（只接 >= minStar 的任务）
      if (task.taskState === -1) {
        log('📜 接取 ' + star + ' 星悬赏「' + tName + '」（耗 ' + mul + ' 点领奖额度）…');
        try {
          const ra = await protoServerCall(routeAccept, { id: task.id }, 9000, '悬赏接取');
          try { if (ra && ra.drops && ModelManager.giveItem) ModelManager.giveItem(ra.drops, { show: false }); } catch (ed) {}
          task.taskState = 0;
          await sleep(300);
        } catch (e) {
          stopReason = '接取「' + tName + '」被服务端拒绝：' + cleanReason(e);
          log('⚠️ ' + stopReason);
          break;
        }
      }

      // 2. 尚未完成（非状态1）的先协议通关任务关，再核对状态（不用悬赏令、不走 quickly）
      if (task.taskState !== 1) {
        log('⚔️ 正在协议挑战悬赏关「' + tName + '」（★' + star + '）…');
        let clear = null;
        for (let attempt = 1; attempt <= 2; attempt++) {
          try { clear = await protoClearRun({ stageId: Number(stageTarget) }); } catch (e) { clear = { ok: false, reason: String((e && e.message) || e) }; }
          if (clear && clear.ok) break;
          const why = String((clear && clear.reason) || '未知');
          if (attempt < 2 && /频繁|稍后|过快/.test(why)) { await sleep(3000); continue; }
          break;
        }
        if (!clear || !clear.ok) {
          stopReason = '「' + tName + '」任务关协议通关未成功：' + ((clear && cleanReason(clear.reason)) || '未知原因');
          log('⚠️ ' + stopReason);
          break;
        }
        await sleep(600);
        try { curTasks = await wantedFetchTasks(routeGet); } catch (e2) { curTasks = curTasks || []; }
        const after = (curTasks || []).find(t => t.id === task.id);
        if (after) task = after;
        if (task.taskState !== 1) {
          stopReason = '「' + tName + '」关卡结算完成，但服务端任务状态仍为「未完成」（当前状态 ' + task.taskState + '，可能需特殊守护/提交条件），已停止，不重复空刷。';
          log('⚠️ ' + stopReason);
          break;
        }
      }

      // 3. 领奖（参数只带 id，不带 quickly，绝不消耗悬赏令 1015）
      let r = null;
      try {
        r = await protoServerCall(routeComplete, { id: task.id }, 9000, '悬赏领奖');
      } catch (e3) {
        const why3 = cleanReason(e3);
        rawLog('悬赏领奖被拒原文: taskId=' + task.id + ' why=' + why3);
        stopReason = '「' + tName + '」领奖被服务端拒绝：' + why3;
        log('⚠️ ' + stopReason);
        break;
      }
      done.push({ id: task.id, name: tName, star: star, multiply: mul, drops: (r && r.drops) || null });
      syncWantedLocal(r, task.id, curTasks);
      const rwInfo = reportRewards([(r && r.drops), (r && r.initDrops)], 8);
      const shortTxt = shortItemsText(rwInfo.items, 3) || '奖励已发放到账';
      const leftNowTxt = getWantedRewardLeft().left;
      reportProgress(done.length, maxTimes, '已完成 ' + done.length + ' 单（累计耗 ' + done.reduce((s, x) => s + (x.multiply || 1), 0) + ' 点额度，今日剩余额度 ' + leftNowTxt + '）');
      log('✅ [进度 ' + done.length + '/' + maxTimes + '] ' + star + ' 星' + (mul > 1 ? ' ×2 高级' : '') + '悬赏「' + tName + '」领奖成功（耗 ' + mul + ' 点额度，剩 ' + leftNowTxt + ' 点）｜获得：' + shortTxt);
      if (done.length < maxTimes) await sleep(1500);
    }

    const summaryTextOk = done.length > 0;
    const leftEnd = getWantedRewardLeft().left;
    const star5N = done.filter(x => x.star >= 5).length, star4N = done.filter(x => x.star === 4).length;
    const mul2N = done.filter(x => (x.multiply || 1) > 1).length;
    const quotaSum = done.reduce((s, x) => s + (x.multiply || 1), 0);
    const mixTxt = [star5N ? '5 星 ' + star5N + ' 单' : '', star4N ? '4 星 ' + star4N + ' 单' : ''].filter(Boolean).join('、') || (done.length + ' 单');
    if (summaryTextOk) {
      const summaryText = '✅ 本次完成 ' + done.length + ' 单悬赏（' + mixTxt + (mul2N ? '，含 ×2 高级 ' + mul2N + ' 单' : '') + '），消耗 ' + quotaSum + ' 点领奖额度，剩余今日额度 ' + leftEnd + '/' + maxReward + (stopReason ? '（' + stopReason + '）' : ('（本次免费刷新 ' + refreshCount + ' 次，未花悬赏令和点券）'));
      return { ok: true, claimed: done.length, times: maxTimes, okCount: done.length, results: done, refreshUsed: refreshCount, reason: stopReason, summaryText: summaryText };
    }
    const summaryText = '⚠️ 本次完成 0 单悬赏：' + (stopReason || ('未找到可完成的 ' + minStar + ' 星及以上悬赏任务'));
    return { ok: false, claimed: 0, results: [], refreshUsed: refreshCount, reason: stopReason || ('未找到可完成的 ' + minStar + ' 星及以上悬赏任务'), summaryText: summaryText };
  }

  const MODULES = {
    copy_fight: {
      ready: true,
      group: '主线 / 推图',
      name: '副本协议通关',
      hint: '纯协议副本清关（选关卡名称自动对应ID）：进本→全掉落拾取→签名结算→退出，全程不进战斗场景、不需要手动角色微操；支持挑战次数 maxCount。未选关卡时自动按当前进度推主线。',
      run: async (opts) => {
        opts = opts || {};
        if (!Number(opts.stageId)) {
          let lastMain = 0;
          try { lastMain = Number(ModelManager.getLastMainStage()) || 0; } catch (eLm) {}
          opts = Object.assign({}, opts, { stageId: lastMain || undefined });
          if (!opts.stageId) return mainlineProtoRun({ stageId: 0 });
        }
        const times = Math.max(1, Math.min(20, Number(opts.maxCount) || 1));
        let stLabel = String(opts.stageId);
        try { const cfg = ModelManager.GetStageConfigById(Number(opts.stageId)); if (cfg && cfg.name) stLabel = cfg.name; } catch (e0) {}
        reportProgress(0, times, '准备挑战「' + stLabel + '」…');
        const enInfoCf = await prepareMainlineEnergy(Number(opts.stageId));
        const runs = [];
        let okCount = 0, breakNote = '';
        const allItems = new Map();
        for (let i = 0; i < times; i++) {
          if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
          const r = await protoClearRun({ stageId: Number(opts.stageId), extraParams: opts.extraParams });
          runs.push(r);
          if (r && r.ok) {
            okCount++;
            for (const it of (r.gainedItems || [])) allItems.set(it.id, (allItems.get(it.id) || 0) + it.count);
            log('第 ' + (i + 1) + '/' + times + ' 次 「' + stLabel + '」通关成功，奖励：' + simpleItemsText(r.gainedItems, 6));
          } else {
            log('第 ' + (i + 1) + '/' + times + ' 次 「' + stLabel + '」未成功：' + cleanReason(r && r.reason));
            breakNote = cleanReason(r && r.reason);
            if (r && (r.nightmareLimit === 0 || String(r.reason || '').indexOf('次数已用完') >= 0)) break;
          }
          if (i < times - 1) await sleep(3000);
        }
        let totalDesc = '';
        if (allItems.size) {
          const merged = Array.from(allItems.entries()).map(([id, c]) => { const o = itemInfo(id); o.count = c; return o; }).sort((a, b) => b.quality - a.quality);
          totalDesc = '；本次累计获得 ' + itemsToText(merged, 5) + (merged.length > 5 ? ' 等' : '');
        }
        const lowSuffix = enInfoCf.lowEnergy ? '（注意：活力不足仅少量掉落，无装备）' : '';
        const failSuffix = (!okCount && breakNote) ? '：' + breakNote : '';
        return { ok: okCount > 0, okCount: okCount, times: times, runs: runs, summaryText: (okCount > 0 ? '✅ ' : '⚠️ ') + '副本「' + stLabel + '」：成功 ' + okCount + '/' + times + ' 次' + failSuffix + totalDesc + lowSuffix };
      },
    },
    proto_clear: {
      ready: true,
      group: '主线 / 推图',
      name: '协议直通副本',
      hint: '协议直通：enterSingleCopyNew 进本 → 按掉落表逐条 catchItem 拾取 → md5 签名 gameSettle 结算 → gameExit 退出，全程不进战斗场景。适用于噩梦、主线、守护昆仑、兜率宫等普通副本；选关卡名称自动映射 ID。',
      run: async (opts) => {
        opts = opts || {};
        const times = Math.max(1, Math.min(20, Number(opts.maxCount || opts.times) || 1));
        if (times <= 1) return protoClearRun(opts);
        const runs = []; let okCount = 0;
        for (let i = 0; i < times; i++) {
          if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
          const r = await protoClearRun(opts);
          runs.push(r); if (r && r.ok) okCount++; else break;
          await sleep(400);
        }
        return { ok: okCount > 0, okCount: okCount, times: times, runs: runs };
      },
    },
    kunlun_guard: {
      ready: true,
      group: '副本通关',
      name: '守护昆仑（按关选次数）',
      hint: '守卫昆仑山翅膀材料副本：每关单独选次数，关卡后标注掉落羽丝；只消耗 klTowerLimit 免费奖励次数，次数 0 干净停不买次数；未解锁关卡自动拒绝执行。',
      run: async (opts) => kunlunGuardRun(opts || {}),
    },
    ride_transport: {
      ready: true,
      group: '日常 / 资源',
      name: '神骑速运（高档协议）',
      hint: '纯协议速运坐骑关卡（默认130级高档），自动带坐骑、进本拾取结算，每关约1-2秒拿骑技要诀，不花速通券和元宝',
      run: async (opts) => rideTransportRun(Object.assign({}, opts, { stageLv: 0, times: Number(opts && opts.times) || 6 })),
    },
    league_boss: {
      ready: true,
      group: '日常 / 资源',
      name: '联盟BOSS（纯协议讨伐）',
      hint: '纯协议打联盟分身BOSS，全程留在主城不进战斗场景：自动按角色等级选最高适配分身档位（如129级档），击杀上报+真实签名结算，实测战力低于推荐档也能一次过拿全奖励（坐骑装备、道具、讨伐币），并自动领取免费奖励箱与上周挑战奖。只消耗每日免费奖励次数（leagueBossLimit），次数为0自动停，绝不买次数。',
      run: async (opts) => leagueBossRun(Object.assign({}, opts, { bossLv: 0, claimFree: true })),
    },
    rogue_clear: {
      ready: true,
      group: '主线 / 推图',
      name: '西行幻境协议通关（内丹/丹元）',
      hint: '西行幻境协议链：enterSingleCopyNew(1010) 进本 → enterRogueLikeNext 逐层逐关推进（完整一局 = 3 层 / 3 个幻境，共 15 关左右）→ 每关按 drops 全量 catchItem 拾取（丹气/丹元直接入袋）→ 末关 md5 签名 gameSettle → gameExit。次数规则：入口 1003~1022 每局消耗 3 次奖励次数（每层 1 次），次数 <3 自动跳过、绝不买次数。丹气来自各关 dropDanqiBox（4007 丹气宝箱 / 4008 首领丹气宝箱），丹元来自 BOSS 房 4014 首领丹元宝箱及隐藏宝箱房。局内行囊道具带不出来无需处理。',
      run: async (opts) => rogueClearRun(opts || {}),
    },
    // ---- 日常领奖：逐项独立协议模块（各做各的，可单独运行；不再有「一条龙」组合） ----
    daily_combo: {
      ready: true,
      group: '日常 / 资源',
      name: '日常组合（勾选顺序执行）',
      hint: '按给定顺序依次执行多个已就绪模块（默认：日历签到→周签到→活跃度宝箱→每日免费礼包→诸神免费礼→邮件→联盟灵魂捐献）；单项失败不中断，最后汇总每项结果。',
      run: async (opts) => dailyComboRun(opts || {}),
    },
    sign_calendar: {
      ready: true,
      group: '日常 / 资源',
      name: '日历签到',
      hint: '协议 netHandler.calendarSignIn（当月签到活动 id 动态读取，不写死）：当天未签则签当天，已签自动跳过；绝不补签、零消耗。',
      run: async () => dailySignCalendarRun(),
    },
    sign_week: {
      ready: true,
      group: '日常 / 资源',
      name: '周签到',
      hint: '协议 netHandler.getWeekSignReward(1021, 周几)：当天未签则领当天周签到奖励，已签自动跳过；零消耗。',
      run: async () => dailySignWeekRun(),
    },
    active_box: {
      ready: true,
      group: '日常 / 资源',
      name: '活跃度宝箱',
      hint: '协议 netHandler.getActiveReward(档位)：自动把已达标且未领的宝箱档位（800/2000/4000）全部领走，未达标自动跳过；零消耗。',
      run: async () => dailyActiveBoxRun(),
    },
    indulgence_free: {
      ready: true,
      group: '日常 / 资源',
      name: '每日免费礼包',
      hint: '协议 netHandler.getIndulgenceReward：每日免费礼包，今日已领自动跳过；零消耗。',
      run: async () => dailyIndulgenceRun(),
    },
    god_free: {
      ready: true,
      group: '日常 / 资源',
      name: '诸神平台每日免费礼',
      hint: '协议 netHandler.getCallGodFreeReward：诸神平台每日免费礼，今日已领或未开启自动跳过；零消耗。',
      run: async () => dailyGodFreeRun(),
    },
    auto_fight_fast: {
      ready: true,
      group: '副本通关',
      name: '自动战斗快速加速',
      hint: '走官方 startAutoFight + speedUpAutoFight：每次加速瞬间跳过一整场（10~20分钟），消耗 1 次 VIP 每日免费加速或 1 张速通券 + 5 活力。默认券上限 0（仅用免费次数）。',
      run: async (opts) => autoFightFastRun(Object.assign({}, opts, { num: opts && opts.num !== undefined ? Number(opts.num) : Number(opts && opts.times) || 0 })),
    },
    linglong: {
      ready: true,
      group: '副本通关',
      name: '玲珑宝塔（协议直通）',
      hint: '纯协议进本→满档舍利积分结算→退本回城，不进战斗画面、不占角色操作；次数为 0 干净停止，不花元宝或灵魂买次数、不用速通券。',
      run: async (opts) => sacredTowerProtoRun(opts || {}),
    },
    // ---- 以下为已探明原生接口、待接入实现的模块（参考 zmws 开源清单） ----
    mainline: {
      ready: true,
      group: '主线 / 推图',
      name: '主线协议推关',
      hint: '纯协议推主线：默认从起始关往后连推新关（可选重复刷某一关刷经验）。自动检查活力开关（活力充足却关着时免费帮你打开）；活力值为 0 时服务端只给少量基础掉落、不掉装备，绝不花点券买活力。',
      run: async (opts) => mainlineProtoRun(Object.assign({}, opts, { mode: 'push' })),
    },
    mainline_sweep: {
      ready: true,
      group: '主线 / 推图',
      name: '关卡速通（协议扫荡）',
      hint: '官方 netHandler.sweepingCopy 毫秒级结算（不进副本）：需已通关 + 战力达标。低阶幻境（如 1001~1005 白骨~车迟幻境）官方速通配 0 券免费且免活力、每次 +50 活跃；普通主线关耗活力；罗汉堂关（如 999020101）耗罗汉堂次数免活力；其余关卡券上限默认 0（绝不擅自花速通券）。',
      run: async (opts) => mainlineSweepRun(Object.assign({}, opts, { maxTickets: 0, times: Number(opts && opts.times) || 10 })),
    },
    pet_tower: {
      ready: true,
      group: 'PVP / 竞技',
      name: '万灵塔（养灵塔）',
      hint: '官方 quickFightAiCopy 内存推演逐关推进（enter 带 towerNum/clearId）：读当前层进度，按关卡顺序挑战未通关卡，胜利掉落宠物经验(11300)与宠物装备(petEquips)；首通不扣奖励次数；打不过(ret=0)自动停止，零消耗、不进战斗场景。',
      run: async (opts) => petTowerRun(Object.assign({}, opts, { maxFights: Number(opts && opts.maxFights !== undefined ? opts.maxFights : (opts && opts.times)) || 0 })),
    },
    league_donate: {
      ready: true,
      group: '日常 / 资源',
      name: '联盟灵魂捐献',
      hint: '仅灵魂档 id=1（1000 灵魂/次，得联盟贡献与经验）：硬编码只做灵魂档，绝不触碰元宝档（id=2，300 元宝/次）和点券档（id=3，500 点券/次），次数不超过今日剩余免费灵魂次数上限。需已加入联盟。',
      run: async (opts) => leagueDonateRun(opts || {}),
    },
    quest_claim: {
      ready: true,
      group: '日常 / 资源',
      name: '任务奖励领取',
      hint: '自动交付所有已完成待交付（taskState=1）的主线/支线/日常任务奖励，不碰未完成与悬赏任务，不传 quickly/buyItem 0 消耗；单个失败不阻塞其他。',
      run: async (opts) => questClaimRun(opts || {}),
    },
    mail_claim: {
      ready: true,
      group: '日常 / 资源',
      name: '邮件附件一键领取',
      hint: '官方 fetchMails 一键领取全部未取附件的邮件；只领附件，绝不删除邮件，零消耗。',
      run: async () => claimAllMails(),
    },
    lucky_draw: {
      ready: true,
      group: '日常 / 资源',
      name: '幸运抽奖（祈签送福）',
      hint: '活动 200025（祈签送福，promotionId 2000251）：仅当免费次数 val>0 且奖池未抽满时用 isCost=false 抽；今日 val=0 或奖池抽满自动跳过，绝不花元宝（若响应含 cost 立即停止）。',
      run: async (opts) => luckyDrawRun(opts || {}),
    },
    league_fishing: { ready: false, group: '日常 / 资源', name: '帮派钓鱼', hint: '配置表 dataApi.leagueFishing / leagueFishingCatch' },
    pet_arena: {
      ready: true,
      group: 'PVP / 竞技',
      name: '斗宠挑战（快速推演）',
      hint: '官方 ArenaPetChallenge 快速战斗同款：自动挑最弱对手 + quickFightAiCopy 内存推演 + gameSettle 服务端校验结算，不进副本、不弹结算窗、不耗活力/速通券。单场推演不到 1 秒，但服务端有频率限制，模块自动保持 12 秒防刷间隔并带限流退避，打满 5 次约 1 分钟，无报错飘字。打完自动领取已达成的段位奖励。需出战/防守阵容满 3 只。',
      run: async (opts) => petArenaRun(Object.assign({}, opts, { claimReward: true, times: Number(opts && opts.times) || 0 })),
    },
    arena: {
      ready: true,
      group: 'PVP / 竞技',
      name: '仙位竞技（快速推演）',
      hint: '官方 quickFightAiCopy 快速推演 + gameSettle 服务端结算（同时兼容 copyHistory 直结）：自动挑战力最低对手，留在主城后台运行，不进副本、不弹结算窗、不耗活力/速通券（输赢均发仙币与经验）。默认打满今日剩余奖励次数（5 次），并自动领取已达成的未领段位首达奖励（含元宝）。带 12 秒防刷间隔与限流退避，打满 5 次约 1 分钟无报错飘字。',
      run: async (opts) => arenaRun(Object.assign({}, opts, { claimReward: true, times: Number(opts && opts.times) || 0 })),
    },
    world_boss: { ready: false, group: 'PVP / 竞技', name: '世界 BOSS', hint: '原生接口 netHandler.getWorldBossRoom / enterWorldBossRoom' },
    wanted: {
      ready: true,
      group: '日常 / 资源',
      name: '悬赏任务（协议直通）',
      hint: '纯协议悬赏：默认接 4 星及以上（5★ 优先于 4★；同星优先 ×1 多触发补卡翻台并填满尾点，×2 高级悬赏按官方规则 2 点额度换 2 倍奖励、单位额度收益相同）。缺高星仅用每日 3 次免费刷新（0 点券），只打协议通关、不用悬赏令快速完成。免费额度或免费刷新用完时干净停止，绝不花点券刷新或一键满星。',
      run: async (opts) => wantedRun(Object.assign({}, opts, { minStar: 4, autoRefresh: 1, maxTimes: Number(opts && opts.maxTimes) || 6 })),
    },
    baoku: {
      ready: true,
      group: '日常 / 资源',
      name: '宝库（宝箱一键开启）',
      hint: '读 ModelManager.getSurpriseBoxBag()，仅当有 openTime 已到期宝箱时调 netHandler.openSurpriseBox({isAll:true}) 一键开启（零消耗，开自己的宝箱）；未到期时服务端报「没有可开启的宝箱」，模块记录最早可开倒计时后跳过。',
      run: async (opts) => baokuRun(opts || {}),
    },
    zld_baoku_merchant: { ready: false, group: '日常 / 资源', name: '镇妖塔 / 神秘商人', hint: '暂未在游戏内定位到「镇妖塔」对应玩法入口；「神秘商人」为 shopHandler 的限购/心情商店（涉及购买消耗），待确认是否要做' },
  };
  const MODULE_CATALOG = Object.keys(MODULES).map(id => ({ id, name: MODULES[id].name, group: MODULES[id].group || '其他', ready: !!MODULES[id].ready, hint: MODULES[id].hint || '' }));

  let currentPromise = null;

  async function getStatusSnapshot() {
    let snap = null;
    try { snap = await localG.ev(SNAPSHOT_EXPR); } catch (e) { snap = { error: String(e) }; }
    let extra = {};
    try {
      extra = await localG.ev(\`(() => {
        let freeLeft = null, completeLog = {}, skillNames = [], bossName = '';
        try { freeLeft = SacredTowerManager.getSacredTowerNum(); } catch (e) {}
        try { completeLog = SacredTowerManager.getSacredTowerData().completeLog || {}; } catch (e) {}
        try {
          const cc = window.cc, s = cc.director.getRunningScene();
          let fs = null; const f = n => { if (!n || fs) return; if (n.name === 'fightScene') for (const c of (n._components || [])) if (c.mKeyDownObjg) fs = c; (n.children || []).forEach(f); }; f(s);
          const p = fs && fs.mCtrlPlayers && fs.mCtrlPlayers[0];
          if (p && p.mData && p.mData.skillIds) {
            skillNames = p.mData.skillIds.map(sk => { if (!sk || !sk.id) return ''; const d = dataApi.skill.findById(sk.id); return d ? (d.name + ' Lv' + (sk.lv || 1)) : String(sk.id); });
          }
        } catch (e) {}
        try {
          const cc = window.cc, s = cc.director.getRunningScene();
          let fs = null; const f = n => { if (!n || fs) return; if (n.name === 'fightScene') for (const c of (n._components || [])) if (c.mKeyDownObjg) fs = c; (n.children || []).forEach(f); }; f(s);
          if (fs && fs.mGameLogic && fs.mGameLogic.mMonsterList) {
            const b = fs.mGameLogic.mMonsterList.find(x => !(x.isDead && x.isDead()) && x.isBoss);
            if (b && b.mConfig) bossName = String(b.mConfig.name || b.mConfig.id || '');
          }
        } catch (e) {}
        return { freeLeft, completeLog, skillNames, bossName };
      })()\`);
    } catch (e) {}
    const botStats = (window.__LL_BOT__ && window.__LL_BOT__.stats) ? {
      backSteps: window.__LL_BOT__.stats.backSteps,
      lastInstall: window.__LL_BOT__.stats.lastInstall,
      skillCount: window.__LL_BOT__.stats.skillCount,
      doorCount: window.__LL_BOT__.stats.doorCount,
    } : null;
    return {
      ts: Date.now(),
      engineState: stateInfo.state,
      paused: !!stateInfo.paused,
      ver: ${JSON.stringify(VERSION)},
      snap, extra, botStats,
      scene: (() => { try { return cc.director.getRunningScene().name; } catch (e) { return ''; } })(),
    };
  }

  function start(moduleId, opts) {
    if (bootAutoPromise) return { ok: false, msg: '开屏福利正在自动领取中（约几秒），请稍候再点运行' };
    if (stateInfo.state === 'running' || stateInfo.state === 'paused') return { ok: false, msg: '脚本正在运行中，如需改配置请先停止再开始' };
    const mod = MODULES[moduleId];
    if (!mod) return { ok: false, msg: '未知模块：' + moduleId + '（当前可用：' + Object.keys(MODULES).filter(k => MODULES[k].ready).join('、') + '）' };
    if (!mod.ready) return { ok: false, msg: '「' + mod.name + '」模块待接入：' + (mod.hint || '') };
    if (!window.cc || !window.dataApi || !window.SacredTowerManager) return { ok: false, msg: '游戏尚未加载完成，请进主城后再点' };
    window.__ZM_STOP_REQ__ = false;
    window.__ZM_PAUSED__ = false;
    stateInfo.state = 'running';
    stateInfo.startedAt = Date.now();
    stateInfo.opts = { moduleId, opts };
    curRunRewards.clear();
    emit('auto_resume_save', { moduleId, opts });
    emit('state', { state: 'running', moduleId: moduleId, startedAt: stateInfo.startedAt });
    log(plainRunHeader(mod.name, stateInfo.startedAt));
    let planTotal = 0;
    if (moduleId === 'copy_fight') planTotal = Number(opts && opts.maxCount) || 1;
    else if (moduleId === 'ride_transport') planTotal = Number(opts && opts.times) || 6;
    else if (moduleId === 'league_boss') planTotal = Number(opts && opts.times) || 4;
    else if (moduleId === 'mainline') planTotal = Number(opts && opts.maxStages) || 1;
    reportProgress(0, planTotal, '正在准备…');
    rawLog('=== 启动模块 ' + moduleId + ' (' + mod.name + ') opts=' + (() => { try { return JSON.stringify(opts || {}); } catch (e) { return String(opts); } })() + ' ===');
    currentPromise = mod.run(opts).then(async res => {
      let sweepNote = '';
      const SWEEP_AFTER = { mainline: 1, copy_fight: 1, proto_clear: 1, kunlun_guard: 1, linglong: 1, rogue_clear: 1, wanted: 1, league_boss: 1, ride_transport: 1 };
      if (res && res.ok !== false && SWEEP_AFTER[moduleId] && !window.__ZM_STOP_REQ__) {
        try {
          const qr = await questClaimRun({ quiet: true });
          if (qr && qr.claimedCount > 0) {
            const rwShort = qr.rewardText ? (qr.rewardText.length > 50 ? qr.rewardText.slice(0, 50) + '…' : qr.rewardText) : '';
            sweepNote = '；另顺手领了 ' + qr.claimedCount + ' 个任务奖励' + (rwShort ? '（' + rwShort + '）' : '');
            log('🎁 顺手交付已完成任务：' + qr.summaryText);
          }
        } catch (qe) { rawLog('顺手领任务奖励异常: ' + cleanReason(qe)); }
      }
      stateInfo.state = 'idle';
      stopMicro();
      rawLog('模块返回原文: ' + (() => { try { return JSON.stringify(res); } catch (e) { return String(res); } })());
      const summary = buildEndSummary(mod.name, res, '', false) + sweepNote;
      const okEnd = !!(res && res.ok !== false);
      const costSec = Math.round((Date.now() - stateInfo.startedAt) / 100) / 10;
      rawLog('运行总结: ' + summary + ' | 耗时 ' + costSec + ' 秒');
      stateInfo.progress = { cur: stateInfo.progress.total || stateInfo.progress.cur || 1, total: stateInfo.progress.total || stateInfo.progress.cur || 1, pct: okEnd ? 100 : stateInfo.progress.pct, label: '已结束', done: true };
      emit('progress', stateInfo.progress);
      emit('state', { state: 'idle' });
      log(plainRunStatus(okEnd, false, summary, (res && res.reason) ? cleanReason(res.reason) : ''));
      emit('ended', { ok: okEnd, summaryText: summary, costSec: costSec, result: res || { passed: true } });
      return res;
    }).catch(err => {
      stateInfo.state = 'idle';
      stopMicro();
      const msg = String((err && (err.stack || err.message)) || err);
      rawLog('模块异常堆栈: ' + msg);
      const stopped = msg.indexOf('__ZM_USER_STOP__') >= 0;
      const summary = buildEndSummary(mod.name, null, err, stopped);
      const costSec = Math.round((Date.now() - stateInfo.startedAt) / 100) / 10;
      rawLog('异常/停止总结: ' + summary + ' | 耗时 ' + costSec + ' 秒');
      stateInfo.progress = { cur: stateInfo.progress.cur, total: stateInfo.progress.total, pct: stateInfo.progress.pct, label: stopped ? '已手动停止' : '异常结束', done: true };
      emit('progress', stateInfo.progress);
      emit('state', { state: 'idle' });
      log(plainRunStatus(false, stopped, summary, err ? cleanReason(err) : ''));
      emit('ended', { ok: false, stopped: stopped, error: cleanReason(err), summaryText: summary, costSec: costSec });
    });
    return { ok: true, msg: '已启动' };
  }

  function stop() {
    if (stateInfo.state !== 'running' && stateInfo.state !== 'paused') { stopMicro(); return { ok: true, msg: '当前未在运行' }; }
    window.__ZM_STOP_REQ__ = true;
    window.__ZM_PAUSED__ = false;
    stateInfo.paused = false;
    stateInfo.state = 'stopping';
    stopMicro();
    emit('auto_resume_clear', {});
    return { ok: true, msg: '正在停止...' };
  }

  function pause() {
    if (stateInfo.state !== 'running') return { ok: false, msg: '当前不在运行中' };
    window.__ZM_PAUSED__ = true;
    stateInfo.paused = true;
    stateInfo.state = 'paused';
    stopMicro();
    log('用户暂停脚本');
    return { ok: true, msg: '已暂停' };
  }

  function resume() {
    if (stateInfo.state !== 'paused') return { ok: false, msg: '当前不在暂停状态' };
    window.__ZM_PAUSED__ = false;
    stateInfo.paused = false;
    stateInfo.state = 'running';
    ensureAgent(localG).catch(() => {});
    log('继续运行');
    return { ok: true, msg: '继续运行' };
  }

  function openTowerPanel() {
    try {
      const cc = window.cc, s = cc.director.getRunningScene();
      const isVis = n => { while (n && n !== s) { if (!n.active || n.visible === false) return false; n = n.getParent(); } return true; };
      let stageBtn = null, stagePanelOpen = false, tog = null;
      const w = n => {
        if (n.name === 'btn_stageChallenge' && isVis(n)) stageBtn = n;
        if (n.name === 'StageChallenge' && isVis(n)) stagePanelOpen = true;
        if (n.name === 'toggleSacredTower' && n.active) tog = n;
        (n.children || []).forEach(w);
      };
      w(s);
      if (!stagePanelOpen && stageBtn) { const e = new cc.Event.EventTouch([], false); stageBtn.emit('touchstart', e); stageBtn.emit('touchend', e); }
      setTimeout(() => {
        try {
          const t2 = (() => { let r = null; const f = n => { if (!r && n.name === 'toggleSacredTower' && n.active) r = n; (n.children || []).forEach(f); }; f(cc.director.getRunningScene()); return r; })();
          if (t2) { const tg = t2.getComponent(cc.Toggle); if (tg && !tg.isChecked) { const e2 = new cc.Event.EventTouch([], false); t2.emit('touchstart', e2); t2.emit('touchend', e2); } }
        } catch (e) {}
      }, 1500);
      return { ok: true, msg: '已请求打开玲珑宝塔面板' };
    } catch (e) { return { ok: false, msg: String(e) }; }
  }

  window.addEventListener('message', e => {
    const d = e.data;
    if (!d || !d.__zmExtCmd) return;
    const cid = d.cid;
    let res = null;
    try {
      if (d.action === 'start') res = start(d.moduleId || 'linglong', d.opts || {});
      else if (d.action === 'stop') res = stop();
      else if (d.action === 'pause') res = pause();
      else if (d.action === 'resume') res = resume();
      else if (d.action === 'status') { getStatusSnapshot().then(st => window.postMessage({ __zmExtCmdResp: cid, result: st }, '*')); return; }
      else if (d.action === 'openPanel') res = openTowerPanel();
      else res = { ok: false, msg: '未知指令 ' + d.action };
    } catch (err) { res = { ok: false, msg: String(err) }; }
    window.postMessage({ __zmExtCmdResp: cid, result: res }, '*');
  });

  // 定时推送状态（运行中 1.5s，空闲 4s），即使脚本在 sleep 中也能看到实时血量
  setInterval(() => {
    if (stateInfo.state !== 'idle') getStatusSnapshot().then(s => emit('status', s)).catch(() => {});
  }, 1500);
  setInterval(() => {
    if (stateInfo.state === 'idle') getStatusSnapshot().then(s => emit('status', s)).catch(() => {});
  }, 4000);

  window.__ZM_ENGINE__ = { version: ${JSON.stringify(VERSION)}, start, stop, pause, resume, getStatusSnapshot, bootAutoDaily, modules: MODULE_CATALOG };
  emit('ready', { version: ${JSON.stringify(VERSION)} });
  console.log('[ZM-LL] 副本速通插件引擎已就绪 version=' + ${JSON.stringify(VERSION)});
})();
`;

const fullCode = header + '\n' + skillPriorityCode + '\n' + engineCode + '\n' + footer;
// 语法编译校验（不执行）
new vm.Script(fullCode, { filename: 'bot_bundle.js' });

const outPath = path.join(DIR, 'zmxy_assistant_ext', 'inject', 'bot_bundle.js');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, fullCode, 'utf8');
console.log(`BUILD_OK -> ${outPath} (${Buffer.byteLength(fullCode, 'utf8')} bytes), engine lines: ${engineCode.split('\n').length}`);
