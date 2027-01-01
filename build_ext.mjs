// 从实战脚本 linglong_v2.mjs 原样抽取玲珑宝塔引擎，打包成浏览器插件主世界脚本
// 用法：node build_ext.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const SRC = fs.readFileSync(path.join(DIR, 'linglong_v2.mjs'), 'utf8');
const VERSION = '0.5.11';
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
  const stateInfo = { state: 'idle', startedAt: 0, paused: false, opts: null };

  function emit(evt, data) {
    try { window.postMessage({ __zmExtEvt: evt, data }, '*'); } catch (e) {}
  }

  function log(...a) {
    const msg = a.map(x => (typeof x === 'string' ? x : (() => { try { return JSON.stringify(x); } catch (e) { return String(x); } })())).join(' ');
    const line = '[' + new Date().toLocaleTimeString('zh-CN', { hour12: false }) + '] ' + msg;
    try { console.log('[ZM-LL]', msg); } catch (e) {}
    emit('log', { line });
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
    const num = Math.max(1, Math.min(20, Number(opts.num) || 1));
    const maxTickets = Math.max(0, Number(opts.maxTickets) || 0); // 默认 0：只用 VIP 免费次数，不花速通券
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
    if (!st.calId) return { ok: false, reason: '未取到当月签到活动 id' };
    try {
      const r = await afCall((ok, err) => netHandler.calendarSignIn(Number(st.calId), ok, err));
      log('[日历签到] 签到成功：' + JSON.stringify(r && (r.drops || r.info || r)).slice(0, 200));
      return { ok: true, claimed: '日历签到', drops: r && r.drops };
    } catch (e) {
      log('[日历签到] 失败：' + String((e && e.message) || e));
      return { ok: false, reason: String((e && e.message) || e) };
    }
  }

  // 2) 周签到（协议 getWeekSignReward）
  async function dailySignWeekRun() {
    const st = await dailyState();
    if (!st) return { ok: false, reason: '无法读取游戏日常状态，请确认已进入主城' };
    if (st.weekSignedToday) { log('[周签到] 今日（周' + st.dow + '）已签，无需重复'); return { ok: true, already: true }; }
    try {
      const r = await afCall((ok, err) => netHandler.getWeekSignReward(1021, st.dow, null, ok, err));
      log('[周签到] 签到成功（周' + st.dow + '）：' + JSON.stringify(r && (r.drops || r.info || r)).slice(0, 200));
      return { ok: true, claimed: '周签到', drops: r && r.drops };
    } catch (e) {
      log('[周签到] 失败：' + String((e && e.message) || e));
      return { ok: false, reason: String((e && e.message) || e) };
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
        log('[活跃度宝箱] 已领 ' + next + ' 档：' + JSON.stringify(r && r.drops).slice(0, 240));
        await sleep(400);
      } catch (e) { log('[活跃度宝箱] ' + next + ' 档领取失败：' + String((e && (e.message || e.error || JSON.stringify(e))) || e)); break; }
    }
    st = await dailyState();
    if (st) log('[活跃度宝箱] 当前活跃度 ' + st.activeVal + ' / 4000，已领 ' + JSON.stringify(st.weekReward));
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
      log('[每日免费礼包] 已领：' + JSON.stringify(r && (r.drops || r)).slice(0, 200));
      return { ok: true, claimed: '每日免费礼包', drops: r && r.drops };
    } catch (e) {
      log('[每日免费礼包] 失败：' + String((e && e.message) || e));
      return { ok: false, reason: String((e && e.message) || e) };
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
      log('[诸神免费礼] 已领：' + JSON.stringify(r && r.drops).slice(0, 200));
      return { ok: true, claimed: '诸神平台每日免费礼', drops: r && r.drops };
    } catch (e) {
      log('[诸神免费礼] 失败：' + String((e && e.message) || e));
      return { ok: false, reason: String((e && e.message) || e) };
    }
  }
  // ===== 邮件附件一键领取（零消耗，只领附件，不删除邮件） =====
  async function claimAllMails() {
    const idsRaw = await localG.ev('JSON.stringify((MailManager.getMail()||[]).filter(function(m){return m.mailContent&&m.mailContent.article&&!m.mailContent.article.hasFetch;}).map(function(m){return m.mailId;}))').catch(() => '[]');
    let list = []; try { list = JSON.parse(idsRaw || '[]'); } catch (e) {}
    if (!list.length) { log('[邮件] 当前没有未领取附件的邮件'); return { ok: true, claimedCount: 0, mailIds: [] }; }
    const r = await afCall((ok) => netHandler.fetchMails(list, function (res) {
      try { if (res && res.drops) ModelManager.giveItem(res.drops, { show: false }); } catch (e) {}
      ok(res);
    }), 15000);
    if (r && r.error) { log('[邮件] 领取返回提示：' + r.error); return { ok: false, reason: String(r.error), claimedCount: 0 }; }
    const fetched = (r && r.ids) || list;
    await localG.ev('(function(ids){try{for(var i=0;i<ids.length;i++){var m=MailManager.getMailById(ids[i]);if(m&&m.mailContent&&m.mailContent.article)m.mailContent.article.hasFetch=true;}}catch(e){}return 1;})(' + JSON.stringify(fetched) + ')').catch(() => {});
    const items = (r && r.drops && (r.drops.items || r.drops)) || [];
    log('[邮件] 已一键领取 ' + fetched.length + ' 封邮件附件，道具条目 ' + (Array.isArray(items) ? items.length : '若干'));
    return { ok: true, claimedCount: fetched.length, mailIds: fetched };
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
    if (!(await localG.ev('!!ModelManager.getUserEnergyIsOpen()').catch(() => false))) return { ok: false, reason: '活力未开启，速通无法获得掉落，已取消（可在游戏内开启活力后再试）' };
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
      log('[斗宠] 第 ' + fought + ' 场：' + (Number(r.ret) === 1 ? '胜利' : '失败') + '（对手战力 ' + bestP + '），耗时 ' + (Date.now() - t0) + 'ms，斗宠币 +' + gainedMoney + '，道具 ' + itemCount + ' 项' + (ca ? '，排名 ' + (ca.rank || '-') : '') + '，剩余奖励次数 ' + PetManager.getArenaLimit());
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
      log('[仙位竞技] 第 ' + fought + ' 场：' + (Number(r.ret) === 1 ? '胜利' : '失败') + '（对手战力 ' + bestP + '），耗时 ' + (Date.now() - t0) + 'ms，仙币 +' + gainedMoney + '，道具 ' + itemCount + ' 项' + (ca ? '，排名 ' + (ca.rank || '-') : '') + '，剩余奖励次数 ' + ArenaManager.getArenaLimit());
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
  function protoRawCall(fn, timeoutMs) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => { if (!settled) { settled = true; reject(new Error('协议响应超时')); } }, timeoutMs || 12000);
      const ok = r => { if (settled) return; settled = true; clearTimeout(timer); resolve(r); };
      const err = e => { if (settled) return; settled = true; clearTimeout(timer); reject(new Error(String((e && (e.error || e.message)) || e || '服务端拒绝'))); };
      try { fn(ok, err); } catch (e) { err(e); }
    });
  }

  async function protoClearRun(opts) {
    opts = opts || {};
    const stageId = Number(opts.stageId);
    if (!stageId) return { ok: false, reason: '缺少关卡 ID（stageId）' };
    if (!PROTO_SETTLE_TPL) return { ok: false, reason: '结算模板未加载' };
    if (typeof hex_md5 !== 'function') return { ok: false, reason: '页面缺少 hex_md5，无法签名' };
    const p = { stageId: stageId, params: { quicklyFight: true } };
    try { MUtil.checkCopyParam(p); } catch (e) {}
    log('[协议直通] 开始关卡 ' + stageId + '（enter → 拾取 → 结算 → 退出）');
    let t = null;
    try { t = await protoRawCall((ok, err) => copyHandler.enterSingleCopyNew(p, ok, err), 12000); } catch (e) { log('[协议直通] 进入副本异常：' + String((e && e.message) || e)); return { ok: false, reason: '进入副本异常：' + String((e && e.message) || e) }; }
    if (!t || !t.seed) return { ok: false, reason: '进入副本失败：' + JSON.stringify((t && (t.error || t.msg || t.code)) || t).slice(0, 120) };
    log('[协议直通] 进入成功 stageId=' + (t.stageId || '') + ' baseId=' + (t.baseId || '') + ' seed=' + t.seed);
    const drops = t.drops || {};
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
    if (plan.length) log('[协议直通] 掉落表共 ' + plan.length + ' 条，开始逐条拾取');
    let pickOk = 0, pickFail = 0;
    for (const e of plan) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      try {
        const r = await protoRawCall((ok, err) => copyHandler.catchItem(e.itemId, e.num, { keyId: e.keyId, index: e.index, dropKey: e.dropKey }, ok, err), 5000);
        if (r && r.code === 200) pickOk++; else pickFail++;
      } catch (e) { pickFail++; }
      await sleep(110);
    }
    if (plan.length) log('[协议直通] 拾取完成：成功 ' + pickOk + '，失败 ' + pickFail);
    await sleep(700);
    const e2 = JSON.parse(JSON.stringify(PROTO_SETTLE_TPL));
    e2.seed = t.seed; e2.finalSeed = Math.floor(Math.random() * 1e9); e2.ppppm = p.params.ppppm;
    if (stageId !== 990101) e2.stageIdRecoverys = undefined;
    const md5 = hex_md5(encodeURIComponent("q61D6NQhBO6rkWs157xT" + t.seed + JSON.stringify(e2)));
    let settle = null, settleErr = '';
    try { settle = await protoRawCall((ok, err) => copyHandler.gameSettle({ evaluate: 1, md5: md5, params: e2 }, ok, err), 12000); } catch (e) { settleErr = String((e && e.message) || e); }
    const out = { ok: false, stageId: stageId, enterStageId: t.stageId || null, enterCode: t.code || 200, pickOk: pickOk, pickFail: pickFail };
    if (settle && settle.code === 200) {
      out.ok = true;
      out.settleCode = 200;
      out.dropsItems = (settle.drops && settle.drops.items) || [];
      out.initDrops = settle.initDrops || [];
      out.allPickItems = settle.allPickItems || {};
      out.history = settle.copyHistory && settle.copyHistory[String(stageId)] ? settle.copyHistory[String(stageId)].num : null;
      if (settle.sundries) { out.limits = {}; for (const k of Object.keys(settle.sundries)) { if (/Limit$/.test(k)) out.limits[k] = settle.sundries[k]; } }
      log('[协议直通] 结算 200：到账 drops ' + out.dropsItems.length + ' 条 / initDrops ' + out.initDrops.length + ' 条，历史次数 ' + out.history);
    } else {
      out.reason = '结算被拒：' + (settleErr || JSON.stringify((settle && (settle.error || settle.code)) || settle).slice(0, 120));
      log('[协议直通] ' + out.reason);
    }
    await sleep(900);
    try { await new Promise(res => { copyHandler.gameExit(res, {}); setTimeout(res, 2500); }); out.exited = true; } catch (e3) {}
    return out;
  }

  // ===== 西行幻境协议通关（rogue_clear）：enter(1010) → 逐层逐关 enterRogueLikeNext → 每关 drops 全量 catchItem → 末关 md5 签名 gameSettle → gameExit =====
  // 实测：幻境奖励（丹气/丹元）直接入服务端丹气袋/丹元袋（dataMgr.curRecord.danqiBag / danyuanBag），拾取成功即到账；
  // 次数校验在 catchItem（rogueLikeLimit=0 时拾取报「次数不足」）。局内行囊道具带不出来，无需处理。
  // 次数规则：幻境入口关卡 1003~1022 每次进入「消耗 3 次奖励次数」（客户端 getIsConsume3() 判定，UI 文案「将消耗3次奖励次数」；
  //   文案「仅有2次幻境奖励次数，无法获得第三层的幻境奖励」）→ 一局完整幻境 = 3 层 (3 个幻境，每层出生+BOSS，逐层扣 1 次)。
  // 丹气来源：各关 dropDanqiBox：4007=丹气宝箱 / 4008=首领丹气宝箱 / 4014=首领丹元宝箱（BOSS 房为 [4008,4014]，丹气+丹元各一箱）。
  async function rogueClearRun(opts) {
    opts = opts || {};
    const stageId = Number(opts.stageId) || 1010;
    const needCount = (stageId >= 1003 && stageId <= 1022) ? 3 : 1; // getIsConsume3 范围
    const layers = Math.max(1, Math.min(6, Number(opts.layers) || 3)); // 一局完整幻境 3 层
    const maxStages = Math.max(1, Math.min(30, Number(opts.maxStages) || 24));
    const bagSnap = () => {
      try {
        const dq = (dataMgr.curRecord.danqiBag.items || []), dy = (dataMgr.curRecord.danyuanBag.items || []);
        return { danqi: dq.length, danyuan: dy.length, limit: dataMgr.curRecord.sundries.rogueLikeLimit,
          danqiIds: dq.map(x => x.id), danyuanIds: dy.map(x => x.id) };
      } catch (e) { return null; }
    };
    const isDanqi = (id) => /^18[12]\d{6}$/.test(String(id));
    const isDanyuan = (id) => /^1701\d{5}$/.test(String(id));
    const b0 = bagSnap();
    if (b0 && b0.limit !== undefined && Number(b0.limit) < needCount) {
      log('[幻境] 今日幻境次数不足（需 ' + needCount + ' 次，当前 ' + b0.limit + '），跳过执行；待明日刷新后再跑，绝不买次数');
      return { ok: false, reason: '今日幻境次数不足（需 ' + needCount + ' 次，当前 ' + b0.limit + '）', limit: b0.limit };
    }
    if (typeof hex_md5 !== 'function') return { ok: false, reason: '页面缺少 hex_md5，无法签名' };
    log('[幻境] 开始关卡 ' + stageId + '（丹气 ' + (b0 ? b0.danqi : '?') + ' / 丹元 ' + (b0 ? b0.danyuan : '?') + '，剩余次数 ' + (b0 ? b0.limit : '?') + '，本次将消耗 ' + needCount + ' 次）');
    const p = { stageId: stageId, params: { quicklyFight: true } };
    try { MUtil.checkCopyParam(p); } catch (e) {}
    let cur = null;
    try { cur = await protoRawCall((ok, err) => copyHandler.enterSingleCopyNew(p, ok, err), 12000); } catch (e) { log('[幻境] 进入异常：' + String((e && e.message) || e)); return { ok: false, reason: '进入异常：' + String((e && e.message) || e) }; }
    if (!cur || !cur.stageId) return { ok: false, reason: '进入失败：' + JSON.stringify((cur && (cur.error || cur.msg || cur.code)) || cur).slice(0, 120) };
    log('[幻境] 进入成功 第1关 stageId=' + cur.stageId);
    const planOf = (t) => {
      const drops = (t && t.drops) || {};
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
    };
    let pickOk = 0, pickFail = 0, firstErr = '';
    let danqiPick = 0, danyuanPick = 0;
    const staged = []; // 每关汇总
    let guard = 0, bossDone = 0;
    while (guard < maxStages) {
      guard++;
      const plan = planOf(cur);
      let sOk = 0, sFail = 0, sDq = 0, sDy = 0;
      for (const e of plan) {
        if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
        try {
          const r = await protoRawCall((ok, err) => copyHandler.catchItem(e.itemId, e.num, { keyId: e.keyId, index: e.index, dropKey: e.dropKey }, ok, err), 5000);
          if (r && r.code === 200) { pickOk++; sOk++; if (isDanqi(e.itemId)) { danqiPick++; sDq++; } else if (isDanyuan(e.itemId)) { danyuanPick++; sDy++; } }
          else { pickFail++; sFail++; }
        } catch (e) { pickFail++; sFail++; if (!firstErr) firstErr = String((e && e.message) || e); }
        await sleep(100);
      }
      let roomType = '';
      try { const sc = dataApi.stage.findById(cur.stageId); roomType = (sc && sc.roomType) || ''; } catch (e) {}
      if (roomType === 'BOSS') bossDone++;
      const limNow = (bagSnap() || {}).limit;
      staged.push({ stageId: cur.stageId, roomType: roomType, drops: plan.length, ok: sOk, fail: sFail, danqi: sDq, danyuan: sDy, limit: limNow });
      if (plan.length || roomType === 'BOSS') log('[幻境] 第' + guard + '关 ' + cur.stageId + (roomType === 'BOSS' ? '(BOSS)' : '') + ' 拾取 ' + sOk + '/' + plan.length + (sDq ? ' 丹气+' + sDq : '') + (sDy ? ' 丹元+' + sDy : '') + '，剩余次数 ' + limNow);
      if (plan.length && sOk === 0) log('[幻境] 本关拾取全部被拒（' + sFail + ' 条' + (firstErr ? '：' + firstErr : '') + '），按整局直通继续推进，不中断');
      if (bossDone >= layers) { log('[幻境] 已完成 ' + bossDone + ' 层，结束推进'); break; }
      let n = null;
      try { n = await protoRawCall((ok, err) => copyHandler.enterRogueLikeNext(cur.stageId, 0, {}, {}, ok, err), 10000); } catch (e) { log('[幻境] 下一关(' + cur.stageId + ')无后续：' + String((e && e.message) || e)); break; }
      if (!n || !n.stageId || n.stageId === cur.stageId) break;
      cur = n;
      await sleep(350);
    }
    log('[幻境] 拾取合计：成功 ' + pickOk + '，失败 ' + pickFail + (firstErr ? '（' + firstErr + '）' : '') + '；丹气 +' + danqiPick + '，丹元 +' + danyuanPick);
    await sleep(600);
    const out = { ok: pickOk > 0, stageId: stageId, needCount: needCount, layers: layers, stages: staged, pickOk: pickOk, pickFail: pickFail, danqiPick: danqiPick, danyuanPick: danyuanPick, bagBefore: b0 };
    // 末关结算（服务端只验 md5；结算为官方收尾，若被拒不影响已到账的丹气/丹元）
    if (pickOk > 0 && PROTO_SETTLE_TPL && cur && cur.seed) {
      try {
        const e2 = JSON.parse(JSON.stringify(PROTO_SETTLE_TPL));
        e2.seed = cur.seed; e2.finalSeed = Math.floor(Math.random() * 1e9); e2.ppppm = p.params.ppppm;
        if (stageId !== 990101) e2.stageIdRecoverys = undefined;
        const md5 = hex_md5(encodeURIComponent("q61D6NQhBO6rkWs157xT" + cur.seed + JSON.stringify(e2)));
        const settle = await protoRawCall((ok, err) => copyHandler.gameSettle({ evaluate: 1, md5: md5, params: e2 }, ok, err), 12000);
        if (settle && settle.code === 200) { out.settleCode = 200; out.history = settle.copyHistory && settle.copyHistory[String(stageId)] ? settle.copyHistory[String(stageId)].num : null; log('[幻境] 结算 200，历史 ' + out.history); }
        else log('[幻境] 结算未通过：' + JSON.stringify((settle && (settle.error || settle.code)) || settle).slice(0, 100));
      } catch (e) { log('[幻境] 结算异常（不影响已到账奖励）：' + String((e && e.message) || e)); }
    }
    await sleep(900);
    try { await new Promise(res => { copyHandler.gameExit(res, {}); setTimeout(res, 2500); }); out.exited = true; } catch (e3) {}
    await sleep(500);
    out.bagAfter = bagSnap();
    if (out.bagAfter && b0) log('[幻境] 完成：丹气 ' + b0.danqi + '→' + out.bagAfter.danqi + '，丹元 ' + b0.danyuan + '→' + out.bagAfter.danyuan + '，剩余次数 ' + out.bagAfter.limit);
    return out;
  }

  // ===== 万灵塔（pet_tower）：官方 quickFightAiCopy 内存推演逐关推进（enter 带 towerNum/clearId），打到打不过为止 =====
  // 实测：enterSingleCopyNew({stageId:999040101,towerNum:层,clearId:关,params:{quicklyFight:true}}) → 带 info → MUtil.quickFightAiCopy 推演 + gameSettle 服务端校验；
  // 首通（新 clearId）不扣奖励次数，失败(ret=0)无掉落且进度不变；掉落为 11300 宠物经验 + 宠物装备(petEquips)。
  async function petTowerRun(opts) {
    opts = opts || {};
    const maxFights = Math.max(1, Math.min(20, Number(opts.maxFights) || 8));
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
      try { if (r && r.drops) { ModelManager.giveItem(r.drops, { show: false }); dropsInfo = JSON.stringify(r.drops).slice(0, 200); } } catch (e) {}
      const opened = (r && r.openIndexs) || [];
      log('[宝库] 已开启 ' + opened.length + ' 个宝箱' + (dropsInfo ? '，奖励：' + dropsInfo : ''));
      return { ok: true, opened: opened.length, drops: r && r.drops };
    } catch (e) { log('[宝库] 开箱失败：' + String((e && e.message) || e)); return { ok: false, reason: String((e && e.message) || e) }; }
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
        if (r && Array.isArray(r.cost) && r.cost.length) { log('[幸运抽奖] 返回含消耗 ' + JSON.stringify(r.cost) + '，立即停止避免误扣'); break; }
        try { if (r && r.drops) ModelManager.giveItem(r.drops, { show: false }); } catch (e) {}
        try { if (r && r.info) ModelManager.setActivitiesPromotionsById(pid, r.info); } catch (e) {}
        drawn++; got.push(r && (r.drops || r.luckyDrawId));
        log('[幸运抽奖] 第' + (i + 1) + '抽：' + JSON.stringify((r && (r.drops || r.luckyDrawId)) || r).slice(0, 160));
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

  // ===== 悬赏任务协议流：getWantedTask → acceptWantedTask → 协议直通任务关 → completeWantedTask 领奖 =====
  async function wantedRun(opts) {
    opts = opts || {};
    const maxTimes = Math.max(1, Math.min(10, Number(opts.maxTimes) || 3));
    log('[悬赏] 开始悬赏任务协议流（最多 ' + maxTimes + ' 单，零消耗）');
    const done = [];
    for (let i = 0; i < maxTimes; i++) {
      if (window.__ZM_STOP_REQ__) throw new Error('__ZM_USER_STOP__');
      let g = null;
      try { g = await protoRawCall((ok) => netHandler.getWantedTask(ok), 8000); } catch (e) { log('[悬赏] 读取任务列表失败：' + String((e && e.message) || e)); break; }
      const tasks = (g && g.wantedTasks) || [];
      const task = tasks.find(t => t.taskState === 0) || tasks.find(t => t.taskState === -1);
      if (!task) { log('[悬赏] 没有可接/可完成的悬赏任务'); break; }
      log('[悬赏] 任务 ' + task.id + '（★' + task.star + ' ×' + task.multiply + '，状态 ' + task.taskState + '）');
      if (task.taskState === -1) {
        try {
          const a = await protoRawCall((ok, err) => netHandler.acceptWantedTask(task.id, ok), 8000);
          if (a && a.code !== 200) { log('[悬赏] 接取被拒：' + JSON.stringify(a).slice(0, 120)); break; }
          await sleep(300);
        } catch (e) { log('[悬赏] 接取异常：' + String((e && e.message) || e)); break; }
      }
      let clear = null;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try { clear = await protoClearRun({ stageId: task.id }); } catch (e) { clear = { ok: false, reason: String((e && e.message) || e) }; }
        if (clear && clear.ok) break;
        const why = String((clear && clear.reason) || '未知');
        if (attempt < 3 && /超时|频繁|战斗中/.test(why)) {
          log('[悬赏] 任务关进入未响应（' + why + '），' + (attempt * 4) + ' 秒后第 ' + (attempt + 1) + ' 次尝试');
          await sleep(attempt * 4000);
          try { await protoRawCall((ok) => copyHandler.gameExit(ok, {}), 4000); } catch (e) {}
          await sleep(800);
          continue;
        }
        break;
      }
      if (!clear || !clear.ok) { log('[悬赏] 任务关协议通关失败：' + ((clear && clear.reason) || '未知')); break; }
      await sleep(300);
      let r = null;
      try { r = await protoRawCall((ok, err) => netHandler.completeWantedTask(task.id, ok), 8000); } catch (e) { log('[悬赏] 领奖失败：' + String((e && e.message) || e)); break; }
      if (!r || r.code !== 200) { log('[悬赏] 领奖被拒：' + JSON.stringify(r).slice(0, 120)); break; }
      const items = (r.drops && r.drops.items) || [];
      done.push({ id: task.id, drops: items });
      log('[悬赏] 第 ' + (i + 1) + ' 单完成并领奖：' + items.map(x => x.itemType + ':' + x.id + '×' + (x.num || x.count)).join('、'));
      await sleep(1500);
    }
    log('[悬赏] 本次完成 ' + done.length + ' 单悬赏');
    return { ok: true, claimed: done.length, results: done };
  }

  const MODULES = {
    copy_fight: {
      ready: true,
      group: '主线 / 推图',
      name: '副本自动清关（真打）',
      hint: '实时战斗自动微操（找最近怪贴近+普攻放技能+踩出口门），自动处理战力确认与「坚持挑战」单人进本框；支持传入关卡 ID 进本（stageId，如幻境 1001），或已在战斗场景中时直接接管。打完或超时自动走官方结算/退关链回城，绝不卡死。',
      run: async (opts) => copyFightRun(opts || {}),
    },
    proto_clear: {
      ready: true,
      group: '主线 / 推图',
      name: '协议直通副本（填关卡ID）',
      hint: '协议直通：enterSingleCopyNew 进本 → 按掉落表逐条 catchItem 拾取 → md5 签名 gameSettle 结算 → gameExit 退出，全程不进战斗场景。实测适用于噩梦 991201、守护昆仑 999140302、兜率宫 999180201 等普通副本；填 stageId（如 991201）即可，服务端会校验等级与前置主线。',
      run: async (opts) => protoClearRun(opts || {}),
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
      run: async (opts) => autoFightFastRun(opts || {}),
    },
    linglong: {
      ready: true,
      group: '副本通关',
      name: '玲珑宝塔',
      hint: '原生接口 SacredTowerManager / MUtil.enterCopy，纯规则自动通关（已实测）。',
      run: async (opts) => {
        const rewardId = opts.rewardId || 3;
        const mode = opts.mode || 1;
        const runOpts = {
          maxRooms: (opts.maxRooms === 0 || opts.maxRooms === '0') ? 0 : (Number(opts.maxRooms) || 14),
          level: opts.level,
          rewardId,
          mode,
          plan: Array.isArray(opts.plan) && opts.plan.length > 1 ? opts.plan : null,
          triesPerLevel: Number(opts.triesPerLevel) || 6,
          firstTries: opts.firstTries || null,
          maxBossEngagements: Number(opts.maxBossEngagements) || 6,
          resumeOnly: !!opts.resumeOnly,
          farmOnly: !!opts.farmOnly,
          bossOnly: !!opts.bossOnly,
          downgrade: opts.downgrade !== false,
          verboseStatus: false,
        };
        return autoRun(runOpts);
      },
    },
    // ---- 以下为已探明原生接口、待接入实现的模块（参考 zmws 开源清单） ----
    mainline: {
      ready: true,
      group: '主线 / 推图',
      name: '主线自动推关',
      hint: '直接进本真打（约 30 秒/关），打不过自动退上一关；修复结算/退关链，活力关闭时可打但无掉落。',
      run: async (opts) => mainlineRun(Object.assign({ maxStages: 30, stageTimeout: 240000, fallbackBack: true }, opts || {})),
    },
    mainline_sweep: {
      ready: true,
      group: '主线 / 推图',
      name: '关卡速通（协议扫荡）',
      hint: '官方 netHandler.sweepingCopy 毫秒级结算（不进副本）：需已通关 + 战力达标。低阶幻境（如 1001~1005 白骨~车迟幻境）官方速通配 0 券免费且免活力、每次 +50 活跃；普通主线关耗活力；罗汉堂关（如 999020101）耗罗汉堂次数免活力；其余关卡券上限默认 0（绝不擅自花速通券）。',
      run: async (opts) => mainlineSweepRun(opts || {}),
    },
    pet_tower: {
      ready: true,
      group: 'PVP / 竞技',
      name: '万灵塔（养灵塔）',
      hint: '官方 quickFightAiCopy 内存推演逐关推进（enter 带 towerNum/clearId）：读当前层进度，按关卡顺序挑战未通关卡，胜利掉落宠物经验(11300)与宠物装备(petEquips)；首通不扣奖励次数；打不过(ret=0)自动停止，零消耗、不进战斗场景。',
      run: async (opts) => petTowerRun(opts || {}),
    },
    league_donate: {
      ready: true,
      group: '日常 / 资源',
      name: '联盟灵魂捐献',
      hint: '仅灵魂档 id=1（1000 灵魂/次，得联盟贡献与经验）：硬编码只做灵魂档，绝不触碰元宝档（id=2，300 元宝/次）和点券档（id=3，500 点券/次），次数不超过今日剩余免费灵魂次数上限。需已加入联盟。',
      run: async (opts) => leagueDonateRun(opts || {}),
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
      run: async (opts) => petArenaRun(opts || {}),
    },
    arena: {
      ready: true,
      group: 'PVP / 竞技',
      name: '仙位竞技（快速推演）',
      hint: '官方 quickFightAiCopy 快速推演 + gameSettle 服务端结算（同时兼容 copyHistory 直结）：自动挑战力最低对手，留在主城后台运行，不进副本、不弹结算窗、不耗活力/速通券（输赢均发仙币与经验）。默认打满今日剩余奖励次数（5 次），并自动领取已达成的未领段位首达奖励（含元宝）。带 12 秒防刷间隔与限流退避，打满 5 次约 1 分钟无报错飘字。',
      run: async (opts) => arenaRun(opts || {}),
    },
    world_boss: { ready: false, group: 'PVP / 竞技', name: '世界 BOSS', hint: '原生接口 netHandler.getWorldBossRoom / enterWorldBossRoom' },
    wanted: {
      ready: true,
      group: '日常 / 资源',
      name: '悬赏任务（协议领奖）',
      hint: '悬赏协议流：getWantedTask 读任务 → acceptWantedTask 接取 → 协议直通任务关（enter+结算，type 7 特殊玩法关服务端也放行且无掉落）→ completeWantedTask 领奖（实测发放大量灵魂/角色经验/宠物经验/坐骑经验/道具）。每单完成后服务端自动刷新新任务，可连续完成；默认最多 3 单，零消耗。',
      run: async (opts) => wantedRun(opts || {}),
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
    emit('auto_resume_save', { moduleId, opts });
    emit('state', { state: 'running' });
    log('插件引擎启动模块：' + mod.name);
    currentPromise = mod.run(opts).then(res => {
      stateInfo.state = 'idle';
      stopMicro();
      log('本次运行正常结束：' + JSON.stringify(res));
      emit('state', { state: 'idle' });
      emit('ended', { result: res || { passed: true } });
      return res;
    }).catch(err => {
      stateInfo.state = 'idle';
      stopMicro();
      const msg = String((err && err.message) || err);
      if (msg.indexOf('__ZM_USER_STOP__') >= 0) log('已按用户指令停止脚本');
      else log('运行异常中断：' + msg);
      emit('state', { state: 'idle' });
      emit('ended', { stopped: msg.indexOf('__ZM_USER_STOP__') >= 0, error: msg });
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

  window.__ZM_ENGINE__ = { version: ${JSON.stringify(VERSION)}, start, stop, pause, resume, getStatusSnapshot, modules: MODULE_CATALOG };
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
