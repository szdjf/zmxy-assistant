/**
 * 《造梦无双》玲珑宝塔 · 纯脚本自动通关 v2.2（零 AI / 零前台键鼠 / 后台运行）
 * ==============================================================================
 * 原理：CDP 直连无头 Chrome（默认端口 9336）中的游戏 iframe，直接调用游戏 Cocos 引擎接口。
 *   - 房间导航：规则类 mRuleCls.dealCollisionGateWay + event_sacredTower_enter_stage（游戏原生）
 *   - 确定性刷怪：官方 towerStage 的 monsterGroupId + entityCfgProvider 预载 + initSacredTowerMonster
 *   - 战斗微操：页内 window.__LL_BOT__（setInterval 160ms）直调玩家 mCtrlMgr.thumbAtk / thumbSkill / jump
 *   - 三选一/装技能：原生组件 chooseProNodeCls / chooseProHandle 的 click 方法（带超时兜底防卡死）
 *   - 结算弹窗：SacredTowerSettle 原生回调（win->click_win_sure，fail->click_fail_sure，last->click_las_reset）
 *   - 重开副本：MUtil.enterCopy(firstStageId, {stageId:firstStageId, showError:true})（原生开局路径）
 *
 * 等级概念区分（游戏原生）：
 *   - rewardId：奖励等级。1=80级, 2=90级, 3=100级（用户本周所选），4=110级 …
 *   - challengeId：挑战模式。1..5 对应模式一~五（当前账号选的是 5）。
 *   降级优先按奖励等级降：100级(rewardId=3) -> 90级(rewardId=2) -> 80级(rewardId=1)。
 *
 * 用法：
 *   node linglong_v2.mjs --status
 *   node linglong_v2.mjs --auto [--max-rooms 16] [--tries 2] [--level 100] [--mode 5]
 *   node linglong_v2.mjs --auto --no-downgrade     # 只在当前奖励等级重试，不降级
 *   node linglong_v2.mjs --auto --farm-only        # 只刷层养技能，不打塔主
 *   node linglong_v2.mjs --auto --boss-only        # 直接传送塔主开打
 *   node linglong_v2.mjs --difficulty 3            # 设置奖励等级 rewardId（1=80,2=90,3=100）
 *   node linglong_v2.mjs --mode 5                  # 设置挑战模式 challengeId
 *   node linglong_v2.mjs --reset                   # 重置当前宝塔进度（1000 灵魂）
 */
import fs from "node:fs";

const PORT = Number(process.env.HL_PORT || 9336);
const ARG = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LOG_FILE = process.env.LL_LOG_FILE || "linglong_v2_live.log";
const log = (...a) => {
  const msg = a.map(x => (typeof x === "string" ? x : JSON.stringify(x))).join(" ");
  const line = `[${new Date().toLocaleTimeString("zh-CN", { hour12: false })}] ${msg}\n`;
  try { process.stdout.write(line); } catch (e) {}
  try { fs.appendFileSync(LOG_FILE, line); } catch (e) {}
};

function getArgNum(flag, def) {
  const i = ARG.indexOf(flag);
  return i >= 0 && ARG[i + 1] !== undefined ? Number(ARG[i + 1]) : def;
}

// 三选一技能优先级：法系 _f（原地施法/远程/护盾）优先；武系 _w（前冲滑行、升龙跳、跳劈）会破坏站位，低分避装
const SKILL_PRIORITY = [
  [1, ["预留", "物理模组", "寒霜拳"]],
  [99, ["地动山摇", "赤凤降世", "真气爆发", "晶霜吹雪"]], // pos4 大招 0 蓝耗最高优先
  [94, ["烈焰掌", "焚烧大地"]], // 单位蓝耗伤害最高的普通法系
  [90, ["天道谴落", "震地击", "破土巨岩", "玄冰破"]],
  [94, ["晶霜吹雪", "陨石天降"]],
  [92, ["赤凤降世", "漫天冰凌"]],
  [90, ["冰封之墙", "烈火轰爆"]],
  [88, ["玄石护体", "破土巨岩"]],
  [85, ["焚烧大地", "莲花护盾"]],
  [82, ["岩魔弹", "玄冰破", "震地击"]],
  [78, ["烈焰掌"]],
  [72, ["真气直拳"]],
  [12, ["冥焰震荡", "寒冰护体", "藕身冲撞", "烈火穿行", "寒冰幻影", "岩魔冲撞", "破空拳", "飞霜拳", "飞炎拳", "岩炮弹"]],
  [12, ["星落踢击", "冰霜踏地", "火焰滚轮", "岩落崩踢"]],
];

class GameSession {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pend = new Map();
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id && this.pend.has(m.id)) { this.pend.get(m.id)(m); this.pend.delete(m.id); }
    };
  }
  static async connect() {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const t = list.find(x => x.type === "iframe" && (x.url || "").includes("client-zmxyol"));
    if (!t) throw new Error("未找到游戏 iframe（请先确认无头浏览器 9336 已登录并进入游戏）");
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    return new GameSession(ws);
  }
  send(method, params = {}) {
    const i = ++this.id;
    return new Promise((res, rej) => {
      const timer = setTimeout(() => {
        if (this.pend.has(i)) { this.pend.delete(i); rej(new Error("CDP timeout")); }
      }, 30000);
      this.pend.set(i, m => { clearTimeout(timer); res(m); });
      this.ws.send(JSON.stringify({ id: i, method, params }));
    });
  }
  async ev(expression) {
    const r = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
    return r.result?.result?.value;
  }
  close() { try { this.ws.close(); } catch (e) {} }
}

// 页内常驻战斗/面板微操代理（换场景 window 不重载，跨房间持续生效）
const INJECT_AGENT = `(function(cfg){
  // 保护：截图预览清理函数在半初始化场景下会因 StageUI 为空抛异常并中断原生进门流程
  if (window.CaptureManager && window.CaptureManager.clear && !window.__CM_SAFE__) {
    window.__CM_SAFE__ = true;
    const oc = window.CaptureManager.clear;
    window.CaptureManager.clear = function () { try { oc.apply(this, arguments); } catch (e) {} };
  }
  if (window.__LL_BOT__ && window.__LL_BOT__.timer) clearInterval(window.__LL_BOT__.timer);
  const SKILL_PRIORITY = ${JSON.stringify(SKILL_PRIORITY)};
  const scoreName = (name) => {
    if (!name || /预留|物理模组/.test(name)) return 1;
    // 按 entityAction 硬判定：凡含 _w 的武系位移/跳劈技一律 10 分（防止漏写名字靠默认分混进构筑）
    try {
      if (typeof dataApi !== 'undefined' && dataApi.sacredTowerSkill) {
        if (!window.__W_SKILL_NAMES__) {
          window.__W_SKILL_NAMES__ = {};
          for (const s of Object.values(dataApi.sacredTowerSkill.data || {})) {
            if (!s || window.__W_SKILL_NAMES__[s.name]) continue;
            const c = dataApi.skill.findById(Number(s.skillId)) || {};
            if (/_w/.test(String(c.entityAction || ''))) window.__W_SKILL_NAMES__[s.name] = true;
          }
        }
        if (window.__W_SKILL_NAMES__[name]) return 10;
      }
    } catch (e) {}
    // 未列名技能：缓存表判定非自残 _f 法系给 45 保底可装空槽，其余给 25（低于 30 装槽线），O(1) 不影响 tick 性能
    let best = 25;
    try {
      if (!window.__F_SKILL_NAMES__ && typeof dataApi !== 'undefined' && dataApi.sacredTowerSkill) {
        window.__F_SKILL_NAMES__ = {};
        for (const s of Object.values(dataApi.sacredTowerSkill.data || {})) {
          if (!s || !s.name || window.__F_SKILL_NAMES__[s.name]) continue;
          const c = dataApi.skill.findById(Number(s.skillId)) || {};
          if (/_f/.test(String(c.entityAction || ''))) window.__F_SKILL_NAMES__[s.name] = true;
        }
      }
      if (window.__F_SKILL_NAMES__ && window.__F_SKILL_NAMES__[name] && !/冥焰震荡|寒冰护体/.test(name)) best = 45;
    } catch (e) {}
    for (const [p, kws] of SKILL_PRIORITY) if (kws && kws.some(k => name.includes(k))) { best = Math.max(best, p); }
    return best;
  };
  const findFs = (s) => {
    let fs = null;
    const f = n => { if (!n || fs) return; if (n.name === 'fightScene') for (const c of (n._components || [])) if (c.mKeyDownObjg) fs = c; (n.children || []).forEach(f); };
    f(s); return fs;
  };
  const B = {
    cfg,
    timer: null,
    lastScene: null, fs: null,
    stats: { picks: 0, installs: 0, revives: 0, itemsUsed: 0, boxes: 0, lastPick: '', lastInstall: '', err: '' },
    ts: { panel: 0, revive: 0, jump: 0, skill: 0, item: 0, dodgeUntil: 0, pauseSince: 0, prAction: 0 },
    prLastSig: '', prTryCount: 0,
    reviveIdx: 0, roomRevives: 0, lastDeadTs: 0,
    skillMap: null,
    buildSkillMap() {
      if (this.skillMap) return this.skillMap;
      const m = {};
      try {
        const t = dataApi.sacredTowerSkill;
        const all = typeof t.all === 'function' ? t.all() : (t.mDatas || {});
        const arr = Array.isArray(all) ? all : Object.values(all);
        for (const x of arr) {
          if (!x) continue;
          if (typeof x.skillId === 'number') m[x.skillId] = { name: x.name || '', pos: x.skillPos };
        }
      } catch (e) {}
      this.skillMap = m; return m;
    },
    skillInfo(id) {
      if (!id) return null;
      const m = this.buildSkillMap();
      if (m[id]) return m[id];
      // 兼容对象 skillId（普攻系列）不在此列，兜底查 item 名
      return null;
    },
    // 三选一综合打分：塔技技能书 + 宝具（攻击/吸血/暴击）+ 特殊法宝被动 + 秘钥
    scoreChoice(id, slots, p) {
      let stCfg = null, rog = null;
      try { stCfg = id && dataApi.sacredTowerSkill.findById(id); } catch (e) {}
      try { rog = id && dataApi.rogueItem && dataApi.rogueItem.findById(id); } catch (e) {}
      if (!stCfg && !rog) return { sc: 20, name: '' };
      const name = (stCfg && stCfg.name) || (rog && rog.name) || '';
      if (stCfg) {
        let sc = scoreName(name);
        const pos = typeof stCfg.skillPos === 'number' ? stCfg.skillPos : -2;
        // 空槽必补：空槽技能书哪怕是最低档 _f 法系，也必须压过回魔晶石等装备（否则缺槽缺大招，BOSS 战打不出输出）
        if (pos >= 0 && pos < slots.length && slots[pos] && !slots[pos].id && sc >= 30) sc = Math.max(sc + 140, 201);
        if (rog && rog.Level) sc += rog.Level * 3;
        return { sc, name };
      }
      if (rog) {
        const t = rog.type, L = rog.Level || 1;
        if (t === 'starStone') {
          let scSt = 84 + L;
          if (/法力涌动/.test(name)) scSt = 114 + L;          // 回蓝星石核心：蓝耗续航命脉
          else if (/斩妖聚灵/.test(name)) scSt = 109 + L;      // 聚灵回蓝
          else if (/嗜血幡/.test(name)) scSt = 105 + L;        // 嗜血续航
          else if (/攻击回复|妙手回春|生命涌动|受击回血/.test(name)) scSt = 98 + L;
          else if (/破军|武圣|以攻为守|寸劲/.test(name)) scSt = 96 + L;
          return { sc: scSt, name };
        }
        if (t === 'consumable' || t === 'medicament') {
          let scMed = 82;
          if (/回魔/.test(name)) scMed = 108;                 // 回魔药直接补蓝续航
          else if (/狂暴/.test(name)) scMed = 104;             // 狂暴药加攻
          else if (/治疗/.test(name)) scMed = 92;
          return { sc: scMed, name };
        }
        if (t === 'keyRoom') return { sc: 76, name };
        let sc = 45;
        if (t === 'attribute') {
          const attrs = rog.attribute || [];
          if (attrs.includes('healMp')) sc = 128 + L * 4;                       // 回魔晶石最优先：直接堆每秒回蓝突破BOSS回血线
          else if (attrs.length === 1 && attrs[0] === 'atk') sc = 114 + L * 4;   // 攻击晶石次优先：放大单发技能伤害
          else if (attrs.includes('mp') && !attrs.includes('atk')) sc = 98 + L * 3; // 魔法晶石：扩大蓝池上限
          else if (attrs.length === 1 && attrs[0] === 'crit') sc = 92 + L * 3;   // 暴击手镯
          else if (attrs.includes('healHp')) sc = 78 + L * 2;                    // 回血手镯
          else if (attrs.includes('hp') || attrs.includes('def')) sc = 66 + L * 2;
          else if (attrs.includes('spd')) sc = 52;
          else sc = 58; // 头巾类双属性（带一个负属性）
        } else if (t === 'SpecialProp') {
          if (/嗜血爪/.test(name)) sc = 106 + L * 3;                             // 攻击吸血（BOSS 战核心续航）
          else if (/元阳项链/.test(name)) sc = 94 + L * 2;                        // 生命恢复（血少回得快）
          else if (/破冰利剑/.test(name)) sc = 90;                                // 冰系目标必暴
          else if (/静心念珠/.test(name)) sc = 84;                                // 治疗与护盾增强
          else if (/血魄元幡|野火锁链|熔火刀|焰爆锤|炽焰丹珠|紫绶仙衣|乾坤护心甲/.test(name)) sc = 80 + L * 2;
          else sc = 70;
        }
        // 同组持有检查：包内已持有同级/低级时 addItem 会走升级替换，接近满级则不浪费三选一
        if (p && p.mBag && p.mBag.mBagGroupObj && rog.itemGroup) {
          const held = p.mBag.mBagGroupObj[rog.itemGroup];
          if (held && held.id) {
            const hc = dataApi.rogueItem.findById(held.id);
            const hLv = (hc && hc.Level) || 1;
            if (hLv >= 12) sc = Math.min(sc, 15);
          }
        }
        return { sc, name };
      }
      return { sc: 40, name };
    },
    // 贴近并触发原生拾取（F 键等价）：优先按技能/宝具/秘钥等非消耗品顺序拾取
    pickupDropsTick(now, gl, p, mc, minGap) {
      // 地面技能书全部捡取：pr 面板统一分流（好书换装/补空槽，垃圾 _w 入包或喂当前好书升级），背包好书再由 equipBestBaggedBooks 自动装备
      const drops = (gl.mDropItems || []).filter(it => it && !it.isDestroy && !it.dieType && typeof it.mX === 'number');
      if (!drops.length) return 0;
      const prio = (it) => {
        let r = null;
        try { r = it.mConfig && dataApi.rogueItem.findById(it.mConfig.id); } catch (e) {}
        if (!r) return 3;
        if (r.type === 'keyRoom' || r.type === 'key' || r.type === 'lotus') return 0; // 钥匙与复活替身优先
        if (r.type === 'attribute' || r.type === 'SpecialProp' || r.type === 'starStone' || r.type === 'consumable' || r.type === 'medicament') return 1;
        if (r.type === 'skill') return 2;
        return 4;
      };
      drops.sort((a, b) => prio(a) - prio(b) || Math.hypot(a.mX - p.mX, a.mY - p.mY) - Math.hypot(b.mX - p.mX, b.mY - p.mY));
      const d = drops[0];
      const dist = Math.hypot(d.mX - p.mX, d.mY - p.mY);
      if (dist > 35) {
        try { p.setPositionForce(d.mX, d.mY + 4); } catch (e) {}
        return drops.length;
      }
      if (now - (this.ts.pickup || 0) > (minGap || 280)) {
        this.ts.pickup = now;
        try {
          if (p.mCurShowItem && !p.mCurShowItem.isDestroy) {
            mc.catchItem();
          } else {
            const ok = p.doValCatchRogueLikeItem(d);
            let rType = '';
            try { const r = dataApi.rogueItem.findById(d.mConfig.id); rType = r ? r.type : ''; } catch (e0) {}
            // 原生 skill 类型成功也固定返回 false，绝不能因此放弃销毁；其余物品连续失败 >=8 次才放弃兜底
            const key = d.entityId || d;
            this._pickFails = this._pickFails || new Map();
            if (ok) { this._pickFails.delete(key); }
            else {
              const n = (this._pickFails.get(key) || 0) + 1;
              this._pickFails.set(key, n);
              if (n >= 8 && rType !== 'skill' && !d.m_bInReplaceState && typeof gl.clearItemsPlayerInCheck_2 === 'function') {
                try { gl.clearItemsPlayerInCheck_2(p, d); } catch (e2) {}
              }
            }
          }
          this.stats.pickedDrops = (this.stats.pickedDrops || 0) + 1;
        } catch (e) { try { mc.catchItem(); } catch (e3) {} }
      }
      return drops.length;
    },
    // 205xxx 特殊宝箱寻宝房：直飞宝箱点原生开箱 + 扫拾掉落物
    tickSpecialRoom(fs, now, mc, p, ml, gl) {
      mc.mLeftGo = false; mc.mRightGo = false;
      const stId = ml.mStageTplt && ml.mStageTplt.id;
      if (!this.spRoom || this.spRoom.id !== stId) this.spRoom = { id: stId, startedAt: now, lastAct: 0, lastBoxOpen: 0, doneSince: 0 };
      const sp = this.spRoom;
      const allObj = ml.mStageObjectAllList && ml.mStageObjectAllList.length ? ml.mStageObjectAllList : (ml.mStageObjectList || []);
      const boxes = allObj.filter(o => o && !o.dieType && o.mX !== undefined && (
        (o.mConfig && (o.mConfig.canOpen || o.mConfig.id === 4501)) || (o.mMapData && (o.mMapData.isDropBox || o.mMapData.RandomIds))
      ));
      const tp = (x, y) => { try { p.setPositionForce(x, y); } catch (e) { try { p.setPosition(x, y); } catch (e2) {} } };
      if (boxes.length) {
        sp.doneSince = 0;
        if (now - sp.lastAct > 700) {
          sp.lastAct = now;
          const b = boxes[0];
          tp(b.mX - 20, b.mY + 12);
          try { b.open(false); } catch (e1) { try { b.open(); } catch (e2) {} }
          try { mc.thumbAtk(true); } catch (e3) {}
          this.stats.boxes++;
          sp.lastBoxOpen = now;
        }
        return;
      }
      // 宝箱都开过了：贴近并触发 F 拾取（技能书入包/弹 pr 面板都会由 handlePanels 收尾）
      const dropLen = this.pickupDropsTick(now, gl, p, mc, 260);
      if (sp.lastDropLen !== dropLen) { sp.lastDropLen = dropLen; sp.lastDropChg = now; }
      if (!sp.lastDropChg) sp.lastDropChg = now;
      // 无掉落 1.2 秒后（或掉落卡住 5 秒无变化）标记完成，交由监督送回主塔
      if (!dropLen && now - Math.max(sp.lastBoxOpen, sp.startedAt) > 1200) {
        window.__LL_SPECIAL_DONE__ = stId;
      } else if (dropLen && now - sp.lastDropChg > 5000) {
        window.__LL_SPECIAL_DONE__ = stId;
      } else if (now - sp.startedAt > 20000) {
        window.__LL_SPECIAL_DONE__ = stId;
      }
    },
    ensureFs() {
      const cc = window.cc, s = cc && cc.director && cc.director.getRunningScene();
      if (!s) return null;
      // openGame 复用同一个 Scene 实例只换 fightScene 子节点，必须校验 fightScene 节点本身
      if (s !== this.lastScene || !this.fs || !this.fs.node || !this.fs.node.active || !this.fs.mGameLogic) {
        this.lastScene = s; this.fs = findFs(s); this.uiCache = null; this.lastDeadTs = 0; this.roomRevives = 0; this.spRoom = null; window.__LL_SPECIAL_DONE__ = 0;
      } else {
        // 防止同一场景树内换入了新的 fightScene 节点
        const cur = findFs(s);
        if (cur && cur !== this.fs) { this.fs = cur; this.uiCache = null; this.lastDeadTs = 0; this.roomRevives = 0; this.spRoom = null; window.__LL_SPECIAL_DONE__ = 0; }
      }
      return this.fs;
    },
    findPanels() {
      if (this.uiCache && Date.now() - this.uiCache.t < 2000) {
        const c1 = this.uiCache.ch, c2 = this.uiCache.pr;
        const ok1 = c1 && c1.node && c1.node.active, ok2 = c2 && c2.node && c2.node.active;
        if (ok1 || ok2) return this.uiCache;
      }
      let ch = null, pr = null;
      const root = window.g_uiDialogNode;
      if (root) {
        const w = n => {
          if (!n || (ch && pr)) return;
          for (const c of (n._components || [])) {
            if (!ch && c.clickLayoutItem && c.itemIds) ch = c;
            if (!pr && c.click_btnCompose && c.click_btnChange) pr = c;
          }
          (n.children || []).forEach(w);
        };
        w(root);
      }
      this.uiCache = { ch, pr, t: Date.now() };
      return this.uiCache;
    },
    handlePanels(fs) {
      const now = Date.now();
      if (now - this.ts.panel < 500) return false;
      this.ts.panel = now;
      const { ch, pr } = this.findPanels();
      try {
        // 玲珑宝塔通关预览面板（ret=99 node_trailer）：自动点击「确定结算」发送 event_sacred_game_settle
        if (now - (this.ts.trailerTs || 0) > 5000) {
          let stComp = null;
          const ws = n => { if (stComp) return; for (const c of (n._components || [])) if (c.click_tra_settle && c.node) stComp = c; (n.children || []).forEach(ws); };
          ws(cc.director.getRunningScene());
          if (stComp && stComp.node.active && stComp.node.activeInHierarchy) {
            const tr = stComp.node.children.find(x => x.name === 'node_trailer');
            if (tr && tr.active) {
              this.ts.trailerTs = now;
              this.stats.lastInstall = '自动点击通关确定结算';
              stComp.click_tra_settle();
              return true;
            }
          }
        }
        if (ch && ch.node && ch.node.active && ch.itemIds && ch.itemIds.length) {
          const p = fs.mCtrlPlayers[0];
          const slots = (p.mData && p.mData.skillIds) || [];
          let bestIdx = 0, bestS = -1e9, bestName = '';
          for (let i = 0; i < ch.itemIds.length; i++) {
            const id = ch.itemIds[i] && ch.itemIds[i][0];
            const r0 = this.scoreChoice(id, slots, p);
            const nm = r0.name || ((dataApi.item.findById(id) || {}).name || '');
            const sc = r0.sc + Math.random() * 0.2;
            if (sc > bestS) { bestS = sc; bestIdx = i; bestName = nm; }
          }
          ch.clickLayoutItem(bestIdx);
          this.stats.picks++; this.stats.lastPick = bestName;
          this.prLastSig = ''; this.prTryCount = 0;
          return true;
        }
        if (pr && pr.node && pr.node.active) {
          const sig = String(pr.curId) + '->' + String(pr.newId);
          if (sig !== this.prLastSig) { this.prLastSig = sig; this.prTryCount = 0; this.ts.prAction = now; }
          const bookName = (id) => {
            if (!id) return '';
            try {
              const n = Number(id);
              const direct = dataApi.sacredTowerSkill.findById(n);
              if (direct && direct.name) return direct.name;
              const info = this.skillInfo(n); // 兼容传入 6000... 技能 ID
              if (info && info.name) return info.name;
              const r = dataApi.rogueItem && dataApi.rogueItem.findById(n);
              if (r && r.attributeValue) {
                const c2 = dataApi.sacredTowerSkill.findById(Number(r.attributeValue));
                if (c2 && c2.name) return c2.name;
              }
            } catch (e) {}
            return '';
          };
          const curName = bookName(pr.curId), newName = bookName(pr.newId);
          const curSc = curName ? scoreName(curName) : 0, newSc = newName ? scoreName(newName) : -1; // 查不到名字给 -1，绝不装槽（入包或喂好书）
          if (this.prTryCount === 0 || now - this.ts.prAction > 3500) {
            this.ts.prAction = now;
            this.prTryCount++;
            if (!pr.curId) {
              if (newSc < 30) {
                pr.click_btnPutPackage(); // 空槽也不装 _w 突进/跳拳垃圾（装了会占坑且永不释放），留位置给 _f 护盾/输出
                this.stats.lastInstall = '拒装位移入包:' + (newName || pr.newId);
              } else {
                pr.click_btnChange(); // 空槽直接装备 _f 新书
                this.stats.lastInstall = '装备:' + (newName || pr.newId);
              }
            } else if (curSc < 30 && newSc < 30) {
              pr.click_btnPutPackage(); // 两边都是 _w 位移技：入包即可，别给禁放的突进技喂经验
              this.stats.lastInstall = '垃圾位移书入包';
            } else if (curSc < 30 && newSc >= 30) {
              pr.click_btnChange(); // _w 突进/跳拳槽遇到任何 _f 法系书直接换装
              this.stats.lastInstall = '换装汰换位移:' + (newName || pr.newId);
            } else if (this.prTryCount === 1 && curSc < 70 && newSc >= curSc + 20) {
              pr.click_btnChange(); // 低分垃圾技能换高分技能（注意 replace 会重置 lv=1，故仅低等级时换）
              this.stats.lastInstall = '换装:' + (newName || pr.newId);
            } else if (this.prTryCount <= 3) {
              pr.click_btnCompose(); // 融合：把新书经验灌给当前技能升级
              this.stats.lastInstall = '融合:' + (curName || pr.curId) + '<-' + (newName || '');
            } else if (this.prTryCount === 4) {
              pr.click_btnPutPackage(); // 入包（例如满级溢出或书模型异常）
              this.stats.lastInstall = '入包:' + (newName || pr.newId);
            } else {
              const p = fs.mCtrlPlayers[0];
              gameHandler.emit('event_close_replace_skill_panel', p.entityId);
              gameHandler.emit('event_game_continue');
              this.stats.lastInstall = '关闭面板兜底';
            }
            this.stats.installs++;
          }
          return true;
        }
      } catch (e) { this.stats.err = 'panel:' + e; }
      return false;
    },
    tick() {
      const fs = this.ensureFs();
      if (!fs || !fs.mGameLogic || !fs.mCtrlPlayers || !fs.mCtrlPlayers[0]) return;
      const gl = fs.mGameLogic, ml = gl.mMapLogic, p = fs.mCtrlPlayers[0], mc = p.mCtrlMgr;
      this._lastMc = mc;
      const now = Date.now();

      // 死亡处理：适度尝试原生替身复活（每房间最多 4 次，避免烧光背包道具）
      if (p.isDead()) {
        mc.mLeftGo = false; mc.mRightGo = false;
        if (!this.lastDeadTs) { this.lastDeadTs = now; this.roomRevives = 0; }
        if (now - this.ts.revive > 4000) {
          this.ts.revive = now;
          // 直接找背包里实际有库存的替身槽位（0/1/2 对应 mReburnItems），避免试空槽浪费 5 秒
          const rc = gl.mRuleCls;
          const reb = (rc && rc.mReburnItems) || [150000101, 150000102, 150000103];
          let useIdx = -1;
          try { for (let i = 0; i < reb.length; i++) { if (p.mBag.getItemCount(reb[i]) > 0) { useIdx = i; break; } } } catch (e) {}
          if (useIdx < 0) useIdx = this.roomRevives < 1 ? 0 : -1; // 查不到库存时最多试一次 0 号槽
          if (useIdx >= 0) {
            this.roomRevives++;
            gameHandler.emit('event_game_continue');
            gameHandler.emit('event_player_revive_direct', undefined, useIdx);
            this.stats.revives++;
          }
        }
        return;
      }
      this.lastDeadTs = 0;

      // 背包好书自动换装：背包里任何比当前槽位高出 15 分的 _f 法系书（或补空槽），发原生事件直接装备，旧书自动退回背包
      if (now - (this.ts.bagEquip || 0) > 3500) {
        try {
          this.ts.bagEquip = now;
          const bagList = (p.mBag && p.mBag.mBagList) || [];
          const slotsNow = (p.mData && p.mData.skillIds) || [];
          const curScOf = (pos) => {
            const s = slotsNow[pos];
            if (!s || !s.id) return -1;
            let nm = '';
            try { nm = (dataApi.skill.findById(Number(s.id)) || {}).desName || ''; } catch (e) {}
            if (!nm) { try { nm = (this.skillInfo(s.id) || {}).name || ''; } catch (e) {} }
            return nm ? scoreName(nm) : 0;
          };
          let bestBook = null;
          for (const it of bagList) {
            if (!it || !it.id) continue;
            const r = dataApi.rogueItem && dataApi.rogueItem.findById(Number(it.id));
            if (!r || r.type !== 'skill') continue;
            const stRow = dataApi.sacredTowerSkill.findById(Number(r.attributeValue || it.id)) || dataApi.sacredTowerSkill.findById(Number(it.id));
            if (!stRow || typeof stRow.skillPos !== 'number' || stRow.skillPos < 0 || stRow.skillPos > 4) continue;
            const pos = stRow.skillPos, sc = scoreName(stRow.name || '');
            if (sc < 30) continue; // 只自动装 _f 法系/护盾/大招，_w 位移一律留包里
            const gain = sc - curScOf(pos);
            if (gain >= 15 && (!bestBook || gain > bestBook.gain)) bestBook = { id: Number(it.id), pos, sc, gain, name: stRow.name };
          }
          if (bestBook) {
            gameHandler.emit('event_sacred_equip_item_skill', bestBook.id);
            this.stats.lastInstall = '背包换装:' + bestBook.name + '(+' + bestBook.gain + ')';
            this.stats.installs++;
            this.ts.bagEquip = now + 2500;
          }
        } catch (e) {}
      }

      // 暂停时处理三选一/换技能面板；长时间非技能面板暂停则尝试恢复
      if (gl.m_bPause || gl.m_bPauseOp) {
        mc.mLeftGo = false; mc.mRightGo = false;
        if (!this.ts.pauseSince) this.ts.pauseSince = now;
        const did = this.handlePanels(fs);
        if (!did && now - this.ts.pauseSince > 10000) {
          const { ch, pr } = this.findPanels();
          const hasSettle = (function () { let f = false; const w = n => { if (f) return; for (const c of (n._components || [])) if (c.click_fail_sure && n.active) f = true; (n.children || []).forEach(w); }; w(cc.director.getRunningScene()); return f; })();
          if (!hasSettle && !(ch && ch.node.active) && !(pr && pr.node.active)) gameHandler.emit('event_game_continue');
        }
        return;
      }
      this.ts.pauseSince = 0;

      // 非暂停时也主动处理残留的三选一/换技能面板（内部自带 500ms 节流）
      if (this.handlePanels(fs)) {
        mc.mLeftGo = false; mc.mRightGo = false;
        return;
      }

      mc.mLeftGo = false; mc.mRightGo = false;
      mc.mUpGo = false; mc.mDownGo = false;
      mc.mAtkIsPush = false; // 不保持按住，避免松手状态残留；普攻用 thumbAtk(true) 单发
      const hp = p.mProp.getHp(), maxHp = p.mProp.getMaxHp();

      // 到点松开技能长按标记（延迟 220ms，绝不在同帧松开导致蓄力/连招取消）
      if (!this.skillUpDue) this.skillUpDue = {};
      for (const k of Object.keys(this.skillUpDue)) {
        if (now >= this.skillUpDue[k]) {
          try { mc.thumbSkillUp(Number(k), 0, 0); } catch (e) {}
          delete this.skillUpDue[k];
        }
      }

      // 自动喝药：遍历快捷药槽实际药品类型（含回魔/狂暴/治疗，原逻辑只盯 0/1 槽且只看血导致从不喝蓝药）
      const drinkBySlot = (wantType, hpNeed, mpNeed, minGap) => {
        if (now - (this.ts['item_' + wantType] || 0) < minGap) return false;
        const arr = p.mData.item || [];
        for (let s = 0; s < arr.length; s++) {
          const it = arr[s];
          if (!it || !(it.num > 0)) continue;
          const iid = Number(it.reallyId || it.id);
          const rc = dataApi.rogueItem.findById(iid) || {};
          const nm = rc.name || (dataApi.item.findById(iid) || {}).name || '';
          const t = rc.type || '';
          const isMp = /回魔/.test(nm) || /healMp|addMp/i.test(JSON.stringify(rc.scriptId || ''));
          const isHeal = /治疗/.test(nm);
          const isBuff = /狂暴/.test(nm);
          if ((wantType === 'mp' && isMp && mpNeed) || (wantType === 'hp' && isHeal && hpNeed) || (wantType === 'buff' && isBuff) || (wantType === 'anyMed' && (t === 'medicament') && (isMp ? mpNeed : (isHeal ? hpNeed : true)))) {
            this.ts['item_' + wantType] = now;
            try { p.useItem(s, true); this.stats.itemsUsed++; } catch (e) {}
            return true;
          }
        }
        return false;
      };
      if (maxHp && hp < maxHp * 0.55) drinkBySlot('hp', true, false, 2500);
      const curMpNow = p.mProp.getMp ? p.mProp.getMp() : 0;
      if (curMpNow < 4000) drinkBySlot('mp', false, true, 2000);
      if (ml.mScreen && ml.mScreen.idx === 13) drinkBySlot('buff', false, false, 15000);

      const alive = (gl.mMonsterList || []).filter(m => !(m.isDead && m.isDead()));
      const stageId = ml.mStageTplt && ml.mStageTplt.id;
      const isHub = stageId === 201000000;
      const isHubBossScreen = isHub && ml.mScreen && ml.mScreen.idx === 13;

      // 205xxx 宝箱寻宝特殊房：不开战，直接开箱拾取
      if (stageId >= 205000000 && stageId < 206000000) {
        this.tickSpecialRoom(fs, now, mc, p, ml, gl);
        return;
      }

      // 主塔非 BOSS 屏：站稳交给 Node 监督选门/传送，不追打枢纽内 NPC/木桩
      if (isHub && !isHubBossScreen) return;

      // 第 13 屏塔主已死且「出口」门已开：立即走进出口触发原生 event_sacred_finish（绝不站着等或补召 BOSS）
      if (isHubBossScreen && now - (this.ts.exitDoor || 0) > 6000) {
        try {
          const exitG = (ml.mOpendGateWays || []).find(g => g && g.name === '出口');
          if (exitG) {
            const bossCfgId = (gl.mServerData && gl.mServerData.sacredTowerInfo && gl.mServerData.sacredTowerInfo.sacredTowerBoss) || 6200301;
            const anyBossAlive = (gl.mMonsterList || []).some(m => m && !(m.isDead && m.isDead()) && m.mConfig && m.mConfig.id === bossCfgId);
            if (!anyBossAlive) {
              this.ts.exitDoor = now;
              mc.mLeftGo = false; mc.mRightGo = false;
              try { p.setPositionForce(exitG.x, exitG.y); } catch (e) { try { p.setPosition(exitG.x, exitG.y); } catch (e2) {} }
              if (gl.mRuleCls && gl.mRuleCls.dealCollisionGateWay) gl.mRuleCls.dealCollisionGateWay(exitG, p);
              this.stats.lastInstall = '塔主已死自动踩出口通关';
              return;
            }
          }
        } catch (e) {}
      }

      // 技能释放：交给原生 getReleaseSkillState 把关 CD/蓝耗/SP/动作；
      // 释放瞬间临时把 mLeftGo/mRightGo 指向目标 X（thumbSkill 内部 restOperateXSpd 据此 setDirect 转身），返回后还原左右键。
      const castSkill = (minGap, mpFloor, faceX, faceY, noMp) => {
        const slots = p.mData.skillIds || [];
        const n = slots.length;
        if (!n) return false;
        const gapOk = now - this.ts.skill >= (minGap || 380);
        const curMp = p.mProp.getMp ? p.mProp.getMp() : 0;
        const badCast = (id) => {
          try {
            const cfg = dataApi.skill.findById(Number(id)) || {};
            if (/_w/.test(String(cfg.entityAction || ''))) return true; // 武系突进/升龙/跳劈破坏背身站位
          } catch (e) {}
          const info = this.skillInfo(id);
          if (info && /冥焰震荡|寒冰护体/.test(info.name)) return true; // 自残灼烧 / 自冻2秒不可操作
          return false;
        };
        const doCast = (i, noFace) => {
          if (badCast(slots[i] && slots[i].id)) return false;
          const fdir = (!noFace && typeof faceX === 'number' && Math.abs(faceX - p.mX) > 6) ? (faceX > p.mX ? 1 : -1) : 0;
          if (fdir) {
            mc.mLeftGo = fdir < 0; mc.mRightGo = fdir > 0;
            p.mLastMoveDirectX = fdir;
            try { p.setScaleX(fdir); } catch (e) {}
            this.faceHold = { dir: fdir, until: Date.now() + 240 }; // 覆盖原生异步释放帧的朝向（纯朝向不驱动位移）
          }
          try { mc.thumbSkill(i, true); } catch (e) { return false; }
          this.skillUpDue[i] = now + 220;
          this.ts.skill = now;
          this.skillRot = (i + 1) % n;
          return true;
        };
        // 1) 大招优先：第 5 槽（index 4）零蓝耗、吃满 SP；BOSS 无敌帧（noMp）绝不浪费满怒气
        if (!noMp && now - this.ts.skill >= 240) {
          for (let i = 0; i < n; i++) {
            if (i !== 4) continue;
            const s = slots[i];
            if (!s || !s.id) continue;
            let st = null;
            try { st = mc.getReleaseSkillState(i); } catch (e) { continue; }
            if (st) continue;
            if (typeof faceY === 'number' && Math.abs(faceY - p.mY) > 170) continue;
            if (typeof faceX === 'number' && Math.abs(faceX - p.mX) > 1000) continue;
            if (doCast(i)) return true;
          }
        }
        if (noMp) return false; // BOSS 无敌帧/赶路穿背阶段不浪费蓝耗与朝向锁
        // 2) 护盾常驻改「周期性攒蓝」：每 16s 若护盾就绪则优先攒到 ~2950 蓝放护盾（不再永远被低蓝耗掏空而放不出护盾）；
        //    非攒盾窗口则放开蓝耗把剩余回蓝全部转成输出。
        let shieldIdx = -1;
        for (let i = 0; i < n; i++) {
          const s = slots[i];
          if (!s || !s.id) continue;
          let nm = '';
          try { nm = (this.skillInfo(s.id) || {}).name || ''; } catch (e) {}
          if (/玄石护体|莲花护盾/.test(nm)) { shieldIdx = i; break; }
        }
        const shieldGap = hp < maxHp * 0.55 ? 6000 : (hp < maxHp * 0.85 ? 12000 : 28000);
        if (shieldIdx >= 0 && now - (this.ts.shieldTs || 0) > shieldGap) {
          let shSt = null;
          try { shSt = mc.getReleaseSkillState(shieldIdx); } catch (e) {}
          if (!shSt) {
            if (curMp >= 2950) { if (doCast(shieldIdx, true)) { this.ts.shieldTs = now; return true; } }
          }
        }
        if (mpFloor && curMp < mpFloor) return false;
        if (!gapOk) return false;
        const order = [];
        for (let k = 0; k < n; k++) order.push(k);
        const scOfSlot = (idx) => {
          try { const nm = (this.skillInfo(slots[idx].id) || {}).name || ''; return scoreName(nm); } catch (e) { return 0; }
        };
        order.sort((a, b) => scOfSlot(b) - scOfSlot(a));
        for (let k = 0; k < order.length; k++) {
          const i = order[k];
          const s = slots[i];
          if (!s || !s.id) continue;
          const scSlot = scOfSlot(i);
          // 蓝耗按真实 consumeMp 判定（order 已按分数降序，高分技永远先吃蓝，低分便宜技用剩余蓝补刀，避免 4500 门槛卡死 900 蓝技能）
          const shieldSaving = shieldIdx >= 0 && now - (this.ts.shieldTs || 0) > shieldGap && i !== shieldIdx && (hp < maxHp * 0.85) ? 400 : 0;
          let realMpCost = 0;
          try {
            const cfg = dataApi.skill.findById(Number(s.id));
            const util = gl.mGameLogicUtil || (gl.mGameLogic && gl.mGameLogic.mGameLogicUtil);
            const tplt = util && util.getSkillLevelTplt ? util.getSkillLevelTplt(cfg, s.lv || 1) : null;
            if (tplt && mc.getConsumeMp) realMpCost = mc.getConsumeMp(Number(s.id), tplt, s.lv || 1) || 0;
            else if (tplt) realMpCost = tplt.consumeMp || 0;
          } catch (e) {}
          const tierMp = realMpCost > 0 ? (realMpCost + 60) : (mpFloor || 0);
          if (curMp < tierMp) continue;
          let st = null;
          try { st = mc.getReleaseSkillState(i); } catch (e) { continue; }
          if (st) continue;
          if (doCast(i)) return true;
        }
        return false;
      };

      // 普攻：仅在怪进入近战可及距离时按（~270ms 点按）；普攻自身 isSkilling 也为 true，不能误当塔技锁死
      const pressAtk = (inReach) => {
        if (inReach === false) return;
        const curCfg = p.mSkillState && p.mSkillState.cfg;
        const isBasicAnim = curCfg && String(curCfg.id).startsWith('60001');
        if (!isBasicAnim && p.isSkilling() && !mc.mSkillCanSwitch) return;
        if (now - (this.ts.atk || 0) < 270) return;
        this.ts.atk = now;
        try { mc.thumbAtk(true); } catch (e) {}
      };

      // 坐标方向：mY 越小越靠下。怪在下方(ady<-120)用 fall() 下穿平台，在上方(ady>85)跳跃上台
      const steerToward = (tx, ty, comfort) => {
        const adx = tx - p.mX, ady = ty - p.mY;
        p.mLastMoveDirectX = adx >= 0 ? 1 : -1;
        if (ady < -120) {
          if (p.m_bInFloor && now - (this.ts.fall || 0) > 450) { this.ts.fall = now; try { mc.fall(); } catch (e) {} }
          if (Math.abs(adx) > 75) { if (adx > 0) mc.mRightGo = true; else mc.mLeftGo = true; }
        } else if (ady > 85) {
          if (Math.abs(adx) > 65) { if (adx > 0) mc.mRightGo = true; else mc.mLeftGo = true; }
          if (p.m_bInFloor && Math.abs(adx) < 340 && now - this.ts.jump > 480) { this.ts.jump = now; try { mc.jump(); } catch (e) {} }
        } else {
          if (Math.abs(adx) > (comfort || 110)) { if (adx > 0) mc.mRightGo = true; else mc.mLeftGo = true; }
        }
        if (p.mX < 180 && mc.mLeftGo) { mc.mLeftGo = false; mc.mRightGo = true; }
      };

      // 防卡地形兜底：3.8s 位移 <45px 且目标仍较远时，用不清动作状态的 setPositionForce 贴过去一次
      const unstuckAssist = (m) => {
        if (!this.stuckInfo) this.stuckInfo = { x: p.mX, y: p.mY, t: now };
        if (now - this.stuckInfo.t > 3800) {
          const moved = Math.hypot(p.mX - this.stuckInfo.x, p.mY - this.stuckInfo.y);
          this.stuckInfo = { x: p.mX, y: p.mY, t: now };
          if (moved < 45 && m && Math.hypot(m.mX - p.mX, m.mY - p.mY) > 140) {
            const bf = m.mScaleX || 1;
            try { p.setPositionForce(m.mX - bf * 120, m.mY); } catch (e) { try { p.setPosition(m.mX - bf * 120, m.mY); } catch (e2) {} }
          }
        }
      };

      if (!alive.length) {
        // 清场后扫拾地面掉落（秘钥/宝具等），确保 exitRoomToHub 前进包
        this.pickupDropsTick(now, gl, p, mc, 260);
        return;
      }

      alive.sort((a, b) => Math.hypot(a.mX - p.mX, a.mY - p.mY) - Math.hypot(b.mX - p.mX, b.mY - p.mY));
      let m = alive[0];
      if (isHubBossScreen) {
        const boss = alive.find(x => x.isBoss || (x.mConfig && /^6200/.test(String(x.mConfig.id))));
        if (boss) m = boss;
        // 实验开关：BOSS 屏优先击杀召唤出来的五鬼小怪（验证小怪是否是 BOSS 回血来源）
        try {
          if (typeof window !== 'undefined' && window.__LL_KITE_TARGET__ === 'minion') {
            const mn = alive.find(x => x && x.mConfig && /^620060[2-5]$/.test(String(x.mConfig.id)));
            if (mn) m = mn;
          }
        } catch (e) {}
      }
      const dx = m.mX - p.mX, dy = m.mY - p.mY;

      if (isHubBossScreen || m.isBoss) {
        // ===== 力之鬼专用远程风筝模式：法系塔技射程 4080px，力之鬼近战圈仅 275~375px =====
        try {
          const bdxK = m.mX - p.mX, bdyK = m.mY - p.mY;
          const adxK = Math.abs(bdxK), adyK = Math.abs(bdyK);
          const bCfgK = (m.mSkillState && m.mSkillState.cfg) || {};
          const bSkIdK = Number(bCfgK.id || 0);
          const bInvK = !!bCfgK.invincible || bSkIdK === 62006010101 || bSkIdK === 62006010102;
          if (bInvK) {
            // 无敌/封禁期：撤离到 ~780px 安全圈外，横跳躲全屏落石，不浪费蓝耗
            mc.mLeftGo = false; mc.mRightGo = false;
            const dirK = p.mX <= m.mX ? -1 : 1;
            const farX = Math.max(250, Math.min(2130, m.mX + dirK * 1080));
            if (Math.abs(p.mX - farX) > 130 && now - (this.ts.kiteTp || 0) > 800) {
              this.ts.kiteTp = now;
              try { p.setPositionForce(farX, m.mY); } catch (e) {}
            } else {
              if (dirK < 0) mc.mLeftGo = true; else mc.mRightGo = true;
              if (now - (this.ts.jumpK || 0) > 650) { this.ts.jumpK = now; try { mc.jump(); } catch (e) {} }
            }
            return;
          }
          const bFaceK = m.mScaleX || 1;
          // 实测：默认站位 490px 才能让岩魔弹命中（lockRange 4080 只是锁定范围，不是伤害射程；1080px 处 4 分钟 0 伤害）
          // 只有 BOSS 正在放 62006010601（穿刺 1000px 射程）时才撤到 1100 外
          const kiteDistCfg = (typeof window !== 'undefined' && Number(window.__LL_KITE_DIST__) >= 300) ? Number(window.__LL_KITE_DIST__) : 490;
          const distK = bSkIdK === 62006010601 ? 1100 : kiteDistCfg;
          let kiteX = m.mX - bFaceK * distK;
          if (kiteX < 230) kiteX = Math.min(2130, m.mX + distK);
          if (kiteX > 2130) kiteX = Math.max(230, m.mX - distK);
          // 位置修正：过近/跨层/贴墙/定期回正（施法动作中且距离安全时不打断）
          const needKiteTp = adxK < (distK - 70) || adyK > 90 || p.mX < 175 || p.mX > 2175 || (now - (this.ts.kiteRepos || 0) > 2400 && (!p.isSkilling() || adxK < (distK - 50)));
          if (needKiteTp && Math.abs(p.mX - kiteX) > 70) {
            try { p.setPositionForce(kiteX, m.mY); } catch (e) {}
            this.ts.kiteRepos = now;
          }
          mc.mLeftGo = false; mc.mRightGo = false;
          p.mLastMoveDirectX = bdxK >= 0 ? 1 : -1;
          try { p.setScaleX(bdxK >= 0 ? 1 : -1); } catch (e) {}
          // 远程风筝免伤期不放护盾（玄石/莲花护体耗 2700+ 蓝纯浪费）：只放 0蓝大招 + 高蓝效攻击技
          const slotsK = p.mData.skillIds || [];
          const curMpK = p.mProp.getMp();
          if (!this._kiteSkillIds || now - (this.ts.kiteMapTs || 0) > 8000) {
            this._kiteSkillIds = {};
            for (let i = 0; i < slotsK.length; i++) {
              const sid = slotsK[i] && slotsK[i].id; if (!sid) continue;
              const c = dataApi.skill.findById(Number(sid)) || {};
              let mp = 999; try { const util = gl.mGameLogicUtil || (gl.mGameLogic && gl.mGameLogic.mGameLogicUtil); const tplt = util && util.getSkillLevelTplt ? util.getSkillLevelTplt(c, slotsK[i].lv || 1) : null; mp = mc.getConsumeMp ? mc.getConsumeMp(Number(sid), tplt, slotsK[i].lv || 1) : (tplt && tplt.consumeMp) || 900; } catch (e) {}
              // 真实蓝效 = (skillLevel 最高档基础伤害 + 当前atk×加成) / 真实蓝耗；护体/纯增益技能 dmg≈0 自动排除
              let dmgK = 0;
              try {
                const atkNow = p.mProp.getAtk ? p.mProp.getAtk() : 0;
                const rows = Object.values(dataApi.skillLevel.data || {}).filter(r => r && String(r.id).startsWith(String(sid)));
                if (rows.length) {
                  const top = rows.reduce((a, b) => ((b.roleLevel || 0) > (a.roleLevel || 0) ? b : a));
                  dmgK = (top.damageAddVal || 0) + atkNow * (top.damageAddPer || 0);
                }
              } catch (eD) {}
              const effK = dmgK > 0 && mp > 0 ? dmgK / mp : (dmgK > 0 ? 999 : -1);
              this._kiteSkillIds[i] = { mp: mp || 900, act: String(c.entityAction || ''), dmg: dmgK, eff: effK, nm: String(c.desName || '') };
            }
            this.ts.kiteMapTs = now;
          }
          // A) 第 5 槽大招：独立冷却检测，好了就放
          const kiteMode = (typeof window !== 'undefined' && window.__LL_KITE_MODE__) || 'all';
          if ((kiteMode === 'all' || kiteMode === 'ult') && slotsK[4] && slotsK[4].id && now - (this.ts.ultK || 0) >= 500) {
            let stU = null; try { stU = mc.getReleaseSkillState(4); } catch (e) { stU = 1; }
            if (!stU) {
              p.mLastMoveDirectX = bdxK >= 0 ? 1 : -1; try { p.setScaleX(bdxK >= 0 ? 1 : -1); } catch (e) {}
              mc.mLeftGo = bdxK < 0; mc.mRightGo = bdxK > 0;
              try { mc.thumbSkill(4, true); this.stats.ultCasts = (this.stats.ultCasts || 0) + 1; } catch (e) {}
              setTimeout(() => { try { mc.thumbSkillUp(4, 0, 0); } catch (e) {} }, 200);
              this.ts.ultK = now; this.skillUpDue[4] = now + 220;
              mc.mLeftGo = false; mc.mRightGo = false;
              return;
            }
          }
          // B) 高蓝效攻击技序列：直接按 skillLevel 真实伤害/真实蓝耗 的比值排序（自动分辨岩魔弹>震地击>天道谴落，护体为负直接跳过）
          const effRank = i => { const k = this._kiteSkillIds[i]; return k && k.eff != null ? k.eff : 50; };
          const orderK = [];
          for (let i = 0; i < Math.min(4, slotsK.length); i++) if (slotsK[i] && slotsK[i].id) orderK.push(i);
          orderK.sort((a, b) => effRank(b) - effRank(a));
          let kited = false;
          // BOSS 实战实测：490px 处只有岩魔弹稳定命中 8.2k/发；震地击/天道谴落在该距离几乎全空（每发仅 ~1.1k），蓝空即停手也别浪费蓝
          const allowSkillK = (i) => (kiteMode === 'all' ? /岩魔弹/.test(String((this._kiteSkillIds[i] || {}).nm || '')) : (kiteMode.indexOf('only') === 0 ? i === Number(kiteMode.slice(4)) : false));
          if (now - (this.ts.atkKite || 0) >= 450) {
            for (const i of orderK) {
              if (!allowSkillK(i)) continue;
              if (effRank(i) < 0) continue;
              const infoK = this._kiteSkillIds[i] || { mp: 950 };
              if (curMpK < infoK.mp + 5) continue;
              let stI = null; try { stI = mc.getReleaseSkillState(i); } catch (e) { continue; }
              if (stI) continue;
              const fdirK = bdxK >= 0 ? 1 : -1;
              mc.mLeftGo = fdirK < 0; mc.mRightGo = fdirK > 0;
              p.mLastMoveDirectX = fdirK; try { p.setScaleX(fdirK); } catch (e) {}
              this.faceHold = { dir: fdirK, until: now + 240 };
              try { mc.thumbSkill(i, true); this.stats.spellCasts = (this.stats.spellCasts || 0) + 1; } catch (e) {}
              setTimeout(() => { try { mc.thumbSkillUp(i, 0, 0); } catch (e) {} }, 200);
              this.skillUpDue[i] = now + 220;
              this.ts.atkKite = now;
              mc.mLeftGo = false; mc.mRightGo = false;
              kited = true;
              break;
            }
          }
          // C) 任何技能都放不出时（蓝空/全冷却）补普攻「破岩拳」：0 蓝耗、每击 +17 SP 攒第 5 槽大招（实验模式 only*/ult 下关闭普攻便于归因）
          if (!kited && (kiteMode === 'all' || kiteMode === 'noSkill') && now - (this.ts.atkKite2 || 0) >= 330) {
            let atkOk = true;
            try { if (p.isSkilling && p.isSkilling() && !mc.mSkillCanSwitch) atkOk = false; } catch (e) {}
            if (atkOk) {
              try { mc.thumbAtk(true); this.stats.kiteAtk = (this.stats.kiteAtk || 0) + 1; } catch (e) {}
              this.ts.atkKite2 = now;
            }
          }
          mc.mLeftGo = false; mc.mRightGo = false;
          this.stats.kiteBoss = (this.stats.kiteBoss || 0) + 1;
          return;
        } catch (eKite) {}
      }
      if (isHubBossScreen || m.isBoss) {
        // BOSS 战背身微操 v3：
        // - 龙须虎 10101(0-250)/10301(0-650)/10401(300-680) 全为前向判定，背后任意距离都安全；
        // - relX = (pX-bX)*bossFace < 0 即已在背后：稳在背侧 ~155px 处（<195px 平 A 圈持续白嫖输出攒 SP），不随意乱穿；
        // - 仍在正面时：不边退边打（避免 faceHold 罚站），直接全速穿背，卡住 1.2s 用 setPositionForce 瞬移过身；
        // - bossInv 无敌遁地阶段及结束后 1.5s 内持续撤到 ~650px，不立刻回冲接敌方的出土爆发。
        const curMp = p.mProp.getMp ? p.mProp.getMp() : 0;
        const bossInvNow = !!(m.mSkillState && m.mSkillState.cfg && m.mSkillState.cfg.invincible);
        if (bossInvNow) this.ts.invUntil = now + 2000;
        const effInv = bossInvNow || now < (this.ts.invUntil || 0);
        const bossFace = m.mScaleX || 1;
        const adxAbs = Math.abs(dx), adyAbs = Math.abs(dy);
        const relX = (p.mX - m.mX) * bossFace; // >0 在正面，<0 在背后
        const XMIN = 108, XMAX = 2308; // 物理墙内沿 bb_r=80 / bb_l=2336，留 28px 余量，避免贴墙 BOSS 背身点被夹到正面
        const backX = Math.max(XMIN, Math.min(XMAX, m.mX - bossFace * 165));

        // 原生跳跃辅助（攻略滞空躲地面爪击/抓取/落山冲击）：跳跃接口会自查硬直/控制状态，直接调用安全
        const doJump = () => { try { if (mc.jump) mc.jump(); } catch (e) {} };

        if (effInv) {
          // 封禁镇压（lockRange [-2040,-1280,4080,2560] 全屏落石砸旧位置）：绝不停在原地！
          // 在 260~2140 之间持续横向高速跑动（优先远离 BOSS，近墙折返），并每 0.65s 跳跃，让锁定落点全部落空。
          let dirRun = (p.mX < m.mX) ? -1 : 1;
          if (p.mX < 320) dirRun = 1;
          else if (p.mX > 2080) dirRun = -1;
          else if (Math.abs(p.mX - m.mX) > 900 && Math.abs(p.mX - 1200) > 700) dirRun = (p.mX < 1200) ? 1 : -1;
          mc.mLeftGo = dirRun < 0; mc.mRightGo = dirRun > 0;
          if (now - (this.ts.jumpTs || 0) > 650) { this.ts.jumpTs = now; doJump(); }
          p.mLastMoveDirectX = dirRun;
          try { p.setScaleX(dx >= 0 ? 1 : -1); } catch (e) {}
          unstuckAssist(m);
          return;
        }

        // 低血拉扯恢复带：血 <38% 退到 BOSS 680px 判定圈外（~820px）并跳跃躲避飞石落点，回到 >60% 再回背身
        if (hp < maxHp * 0.50) this._hpRecoverUntil = now + 8000;
        const inRecover = now < (this._hpRecoverUntil || 0) && hp < maxHp * 0.72;
        if (inRecover) {
          // 低血恢复不往 BOSS 正面跑（10201 前向 4130px 追不上才奇怪）：瞬移到背侧 420px 站稳远程输出回血
          let backSafeX = Math.max(XMIN, Math.min(XMAX, m.mX - bossFace * 420));
          if ((backSafeX - m.mX) * bossFace > -60) backSafeX = m.mX;
          try { p.setPositionForce(backSafeX, m.mY); } catch (e) {}
          mc.mLeftGo = false; mc.mRightGo = false;
          try { p.setScaleX(dx >= 0 ? 1 : -1); } catch (e) {}
          castSkill(560, 1050, m.mX, m.mY, false);
          return;
        }

        const behind = relX < -20;
        if (adyAbs > 110) {
          steerToward(backX, m.mY, 45);
        } else if (behind) {
          const toB = backX - p.mX;
          // 只在小偏离时微调；方向始终不往 BOSS 正面穿回去
          if (Math.abs(toB) > 35) {
            if (toB > 0) { mc.mRightGo = true; mc.mLeftGo = false; } else { mc.mLeftGo = true; mc.mRightGo = false; }
          } else {
            mc.mLeftGo = false; mc.mRightGo = false;
            try { if (p.m_bInFloor) p.setDirect(0, 0); } catch (e) {}
          }
        } else {
          // BOSS 转身后玩家落在正面：10201 前向 50-4130 超宽判定会立即起手连控（绝影爪+撕裂爪一套打到死）。
          // 用 setPositionForce 零延迟瞬移到新背侧 backX（仅穿位一次，非持续瞬移），让 BOSS 正面技能全部打空。
          const tpX = ((backX - m.mX) * bossFace < 0) ? backX : m.mX;
          try { p.setPositionForce(tpX, m.mY); } catch (e) {}
          mc.mLeftGo = false; mc.mRightGo = false;
          this.stats.backSteps = (this.stats.backSteps || 0) + 1;
        }
        if (p.mX < 150) { mc.mLeftGo = false; mc.mRightGo = true; }
        if (p.mX > 2250) { mc.mRightGo = false; mc.mLeftGo = true; }

        p.mLastMoveDirectX = dx >= 0 ? 1 : -1;
        try { p.setScaleX(dx >= 0 ? 1 : -1); } catch (e) {}
        // 背后稳态或超远距离安全位才放蓝耗/SP 技能（正面赶路不放，防止定身吃 10401）
        if (relX < 35 || adxAbs > 700) {
          castSkill(560, 1050, m.mX, m.mY, false);
        }
        if (adxAbs < 195 && adyAbs < 125) {
          const prevL = mc.mLeftGo, prevR = mc.mRightGo;
          mc.mLeftGo = dx < 0; mc.mRightGo = dx > 0;
          pressAtk(true);
          mc.mLeftGo = prevL; mc.mRightGo = prevR;
        }
        // 搬山小山/地形卡顿跳跃脱困：有移动指令但 700ms 位移 <15px 时起跳翻越（不再纯瞬移撞石头）
        if (mc.mLeftGo || mc.mRightGo) {
          if (!this._posWatch || Math.abs(p.mX - this._posWatch.x) > 18) this._posWatch = { x: p.mX, t: now };
          else if (now - this._posWatch.t > 700) {
            this._posWatch.t = now;
            doJump();
            setTimeout(() => { try { if (p.m_bInFloor === false) p.setPositionForce(p.mX + (mc.mRightGo ? 70 : -70), p.mY); } catch (e) {} }, 180);
          }
        }
        unstuckAssist(m);
      } else {
        // 普通房低血保命：短撤并继续输出
        if (hp < maxHp * 0.2) {
          if (dx > 0) mc.mLeftGo = true; else mc.mRightGo = true;
          if (p.mX < 180) { mc.mLeftGo = false; mc.mRightGo = true; }
          castSkill(420, 0, m.mX, m.mY);
          return;
        }

        // 优先打同高度/好够的怪，降低跨层折返；漏下高台怪用 fall 追下去
        let target = m, bestScore = 1e9;
        for (const cand of alive) {
          const cdx = Math.abs(cand.mX - p.mX), cdy = cand.mY - p.mY;
          const sc = cdx + Math.abs(cdy) * 1.2 + (Math.abs(cdy) > 120 ? 140 : 0);
          if (sc < bestScore) { bestScore = sc; target = cand; }
        }
        // 全场怪总血 7s 无下降且怪未进贴身圈：直接贴到目标同高度（不清动作状态），专治高台/游走残怪拖时间
        const hpSum = Math.round(alive.reduce((s, c) => s + (c.mProp ? c.mProp.getHp() : 0), 0));
        if (this.hpSumTrack !== hpSum) { this.hpSumTrack = hpSum; this.ts.hpChg = now; }
        const gapX = target.mX - p.mX, gapY = target.mY - p.mY;
        if (now - (this.ts.hpChg || now) > 7000 && (Math.abs(gapX) > 170 || Math.abs(gapY) > 90)) {
          this.ts.hpChg = now;
          const side = p.mX < target.mX ? -1 : 1;
          try { p.setPositionForce(target.mX + side * 50, target.mY); } catch (e) {}
          p.mLastMoveDirectX = target.mX >= p.mX ? 1 : -1;
          const prevL = mc.mLeftGo, prevR = mc.mRightGo;
          mc.mLeftGo = target.mX < p.mX; mc.mRightGo = target.mX > p.mX;
          try { mc.thumbAtk(true); this.ts.atk = now; } catch (e) {}
          mc.mLeftGo = prevL; mc.mRightGo = prevR;
          castSkill(360, 0, target.mX, target.mY);
          return;
        }
        steerToward(target.mX, target.mY, 65);
        castSkill(600, 1150, target.mX, target.mY); // 普通房蓝回线约1100，保持法系技能常放
        pressAtk(Math.abs(target.mX - p.mX) < 195 && Math.abs(target.mY - p.mY) < 125);
        unstuckAssist(target);
      }
    },
    applyMovement() {
      const mc = this._lastMc;
      if (!mc || !mc.mPlayer) return;
      const p = mc.mPlayer;
      const fh = (this.faceHold && Date.now() < this.faceHold.until && this.faceHold.dir) ? this.faceHold.dir : 0;
      const wantL = !fh && !!mc.mLeftGo, wantR = !fh && !!mc.mRightGo && !wantL;
      const next = (p.isDead() || (p.isUnControl && p.isUnControl())) ? 0 : (wantL ? -1 : (wantR ? 1 : 0));
      const cur = this.moveDir || 0;
      try {
        if (next !== cur) {
          if (cur > 0) mc.thumbRightEnd();
          if (cur < 0) mc.thumbLeftEnd();
          if (next > 0) mc.thumbRightStart();
          else if (next < 0) mc.thumbLeftStart();
          this.moveDir = next;
        }
        // setDirect 只是单次 setVelX，会被物理阻尼衰减；原生靠每帧重刷，故每个 tick 刷新一次速度
        if (next !== 0 && !p.isDead()) {
          mc.mRightGo = next > 0; mc.mLeftGo = next < 0;
          p.setDirect(next, 0);
        }
        // faceHold 只提供朝向键给技能延迟帧转身，不驱动位移（避免放技能时被推向 BOSS 正面）
        if (fh) { mc.mLeftGo = fh < 0; mc.mRightGo = fh > 0; }
      } catch (e) {}
    },
    start() { if (this.timer) clearInterval(this.timer); this.timer = setInterval(() => { try { this.tick(); } catch (e) { this.stats.err = String(e); } finally { try { this.applyMovement(); } catch (e2) {} } }, 100); }
  };
  window.__LL_BOT__ = B;
  B.start();
  return { started: true };
})`;

const FIND_FS_JS = `let fs = null; const f = n => { if (!n || fs) return; if (n.name === 'fightScene') for (const c of (n._components || [])) if (c.mKeyDownObjg) fs = c; (n.children || []).forEach(f); }; f(s);`;

const SNAPSHOT_EXPR = `(() => {
  const cc = window.cc, s = cc && cc.director && cc.director.getRunningScene();
  if (!s) return { phase: 'no_scene' };
  ${FIND_FS_JS}
  const isVis = n => { while (n && n !== s) { if (!n.active || n.visible === false) return false; n = n.getParent(); } return true; };
  const labels = [];
  const w = n => { const l = n.getComponent && cc.Label && n.getComponent(cc.Label); if (l && l.string && isVis(n) && l.string.length < 60) labels.push(String(l.string).trim()); (n.children || []).forEach(w); };
  w(s);

  // SacredTowerSettle 结算面板精确状态
  let settleInfo = null;
  const ws = n => {
    if (settleInfo) return;
    for (const c of (n._components || [])) {
      if (c.click_fail_sure && c.node) {
        const ch = name => { const k = n.children.find(x => x.name === name); return !!(k && k.active); };
        settleInfo = { nodeActive: c.node.active, ret: c._retType, win: c.node.active && ch('node_win'), fail: c.node.active && ch('node_fail'), last: c.node.active && ch('node_last'), trailer: c.node.active && ch('node_trailer') };
        return;
      }
    }
    (n.children || []).forEach(ws);
  };
  ws(s);

  const d = SacredTowerManager.getSacredTowerData() || {};
  const rw = d.rewardId ? dataApi.sacredTowerRewardLevel.findById(d.rewardId) : null;
  const base = {
    rewardId: d.rewardId, rewardLevel: rw ? rw.level : null,
    challengeId: d.challengeId, hasCopyInfo: !!d.copyInfo, weekResetNum: d.weekResetNum,
    settle: settleInfo, labels: [...new Set(labels)].slice(0, 25),
    botStats: window.__LL_BOT__ ? window.__LL_BOT__.stats : null
  };

  if (!fs || !fs.mGameLogic || !fs.mCtrlPlayers || !fs.mCtrlPlayers[0]) {
    return Object.assign({ phase: 'loading_or_ui', tpltId: null }, base);
  }
  const gl = fs.mGameLogic, ml = gl.mMapLogic, p = fs.mCtrlPlayers[0];
  const sd = gl.mServerData || {}, pd = sd.playerData || {};
  const alive = (gl.mMonsterList || []).filter(m => !(m.isDead && m.isDead()));
  const doorInfos = pd.sacredDoorInfos || {};
  const finishList = Object.keys(doorInfos).filter(k => doorInfos[k] && doorInfos[k].isFinish);
  const tpltId = ml.mStageTplt && ml.mStageTplt.id;
  const skillNames = (p.mData.skillIds || []).map(sk => {
    if (!sk || !sk.id) return 0;
    return sk.id;
  });

  return Object.assign({
    phase: tpltId === 201000000 ? 'hub' : 'room',
    tpltId, stageType: ml.mStageTplt && ml.mStageTplt.type, subType: ml.mStageTplt && ml.mStageTplt.subType,
    screenIdx: ml.mScreen && ml.mScreen.idx,
    curFloor: pd.curFloor, paramIdx: pd.curDoorParamIdx,
    hp: Math.round(p.mProp.getHp()), maxHp: Math.round(p.mProp.getMaxHp()), mp: Math.round(p.mProp.getMp()),
    dead: p.isDead(), paused: !!gl.m_bPause,
    skillIds: skillNames,
    skillLvs: (p.mData.skillIds || []).map(s => s && s.lv),
    alive: alive.length,
    mtrig: ml.mTriggerMonsterPoints ? ml.mTriggerMonsterPoints.length : -1,
    pendingTrig: ml.mPendingMonsterTriggers ? ml.mPendingMonsterTriggers.length : 0,
    bosses: alive.filter(m => m.isBoss || (m.mConfig && /^6200/.test(String(m.mConfig.id)))).map(m => ({ id: m.mConfig.id, name: m.mConfig.name, hp: Math.round(m.mProp.getHp()), maxHp: Math.round(m.mProp.getMaxHp()), x: Math.round(m.mX) })),
    bossAlive: (() => { const bid = (gl.mServerData && gl.mServerData.sacredTowerInfo && gl.mServerData.sacredTowerInfo.sacredTowerBoss) || 6200301; return alive.some(m => m.mConfig && m.mConfig.id === bid); })(),
    exitOpen: !!(ml.mOpendGateWays || []).find(g => g && g.name === '出口'),
    expect: window.__LL_EXPECT__ || null,
    spawnMark: window.__LL_SPAWN_MARK__ || null,
    finishCount: finishList.length,
    spDone: window.__LL_SPECIAL_DONE__ || 0,
    atk: p.mProp.getAtk ? Math.round(p.mProp.getAtk()) : null
  }, base);
})()`;

// 读取枢纽候选门列表
const HUB_DOORS_EXPR = `(() => {
  const cc = window.cc, s = cc.director.getRunningScene();
  ${FIND_FS_JS}
  if (!fs || !fs.mGameLogic) return { doors: [], keyNum: 0 };
  const gl = fs.mGameLogic, ml = gl.mMapLogic, sd = gl.mServerData || {}, pd = sd.playerData || {};
  const ts = (sd.sacredTowerInfo && sd.sacredTowerInfo.towerStage) || {};
  const doorInfos = pd.sacredDoorInfos || {};
  let keyItem = null;
  try { keyItem = fs.mCtrlPlayers[0].mBag.getItemByType && fs.mCtrlPlayers[0].mBag.getItemByType('keyRoom'); } catch (e) {}
  const out = [];
  for (const g of ml.mOpendGateWays) {
    if (!g.door || !g.name) continue;
    const parts = g.name.split('_');
    const F = Number(parts[parts.length - 1]);
    if (!F) continue;
    const rooms = ts[F] || [];
    const ri = rooms.find(r => r.paramIdx === g.door.paramIdx) || {};
    const di = doorInfos[g.name] || {};
    out.push({ name: g.name, floor: F, stageId: ri.stageId || g.bId, paramIdx: g.door.paramIdx, entityId: g.door.entityId,
      mg: ri.monsterGroupId || 0, locked: !!g.door.isLock, isFinish: !!(di.isFinish) });
  }
  return { doors: out, keyNum: keyItem ? keyItem.num : 0 };
})()`;

async function ensureAgent(g) {
  return g.ev(`${INJECT_AGENT}(${JSON.stringify({})})`);
}

// 原生进入枢纽指定门（先对齐 mScreen.idx 保证 curFloor 正确）
async function enterHubDoor(g, door) {
  return g.ev(`(() => {
    const cc = window.cc, s = cc.director.getRunningScene(); ${FIND_FS_JS}
    if (!fs || !fs.mGameLogic) return { ok: false, reason: 'no fs' };
    const ml = fs.mGameLogic.mMapLogic, rc = fs.mGameLogic.mRuleCls, p = fs.mCtrlPlayers[0];
    const gate = ml.mOpendGateWays.find(x => x.name === ${JSON.stringify(door.name)});
    if (!gate) return { ok: false, reason: 'gate missing' };
    window.__LL_EXPECT__ = { name: gate.name, floor: ${door.floor}, paramIdx: ${door.paramIdx}, stageId: ${door.stageId}, mg: ${door.mg}, enteredAt: Date.now() };
    window.__LL_SPAWN_MARK__ = null;
    window.__LL_SPECIAL_DONE__ = 0;
    ml.mScreen.idx = ${door.floor};
    if (p.mProp && p.mProp.setHp) { p.mProp.setHp(p.mProp.getMaxHp()); p.mProp.setMp(p.mProp.getMaxMp()); }
    try { rc.dealCollisionGateWay(gate, p); return { ok: true, name: gate.name, stageId: ${door.stageId}, mg: ${door.mg} }; }
    catch (e) { return { ok: false, reason: String(e).slice(0, 200) }; }
  })()`).catch(e => ({ ok: false, reason: String(e).slice(0, 200) }));
}

// 传送至塔主房（地图内传送 boss传送 -> 传送点1）
async function teleportToBoss(g, noSpawn) {
  return g.ev(`(() => {
    const NO_SPAWN = ${noSpawn ? 'true' : 'false'};
    const cc = window.cc, s = cc.director.getRunningScene(); ${FIND_FS_JS}
    if (!fs || !fs.mGameLogic) return { ok: false, reason: 'no fs' };
    const ml = fs.mGameLogic.mMapLogic, gl = fs.mGameLogic, p = fs.mCtrlPlayers[0];
    window.__LL_SPAWN_MARK__ = null;
    // 绝不再走 ml.dealCollisionGateWay（实测其分支会调 mGameLogic.pause() 导致后续战斗冻结）
    if (!ml.mScreen || ml.mScreen.idx !== 13) {
      const gate = (ml.mOpendGateWays || []).find(x => x.name === 'boss传送');
      if (gate) { try { ml.dealCollisionGateWay(gate, p); } catch (e) {} }
      else { try { gameHandler.emit('event_sacred_quick_to_ground', 13); } catch (e) {} }
      // 原生传送门部分分支会 pause，立刻恢复非暂停
      try { gameHandler.emit('event_game_continue'); if (gl.m_bPause && gl.restart) gl.restart(true); gl.m_bPause = false; } catch (e) {}
      return { ok: true, navigated: true };
    }
    // 确保无模态面板时游戏处于非暂停态
    const aliveB = (gl.mMonsterList || []).some(m => m && !(m.isDead && m.isDead()) && (m.isBoss || (m.mProp && m.mProp.getMaxHp && m.mProp.getMaxHp() > 1000000)));
    if (!aliveB && !NO_SPAWN) {
      try { if (gl.m_bPause) { gameHandler.emit('event_game_continue'); if (gl.restart) gl.restart(true); gl.m_bPause = false; } } catch (e) {}
      // 若 BOSS 已被系统回收，直接用原生 finalBoss 刷怪点补召（补召前强制清零计数，避免非击杀回收残留计数卡死）
      try {
        const mc = ml.mMapCtg && ml.mMapCtg.triggers && ml.mMapCtg.triggers.manCreater;
        const key = mc && Object.keys(mc).find(k => mc[k].finalBoss || mc[k].isBoss);
        if (key) {
          if (ml.mPointMonsterCounts) ml.mPointMonsterCounts[key] = 0;
          const t = JSON.parse(JSON.stringify(mc[key]));
          t.count = 1; t.delay = 0;
          ml.pointGenerateMonster(t, -1);
          return { ok: true, nativeSpawned: true };
        }
      } catch (e) { return { ok: false, err: String(e) }; }
    }
    return { ok: true };
  })()`);
}

// 塔主被回收/未刷新时，用地图自带 finalBoss 刷怪点走原生 pointGenerateMonster 重新召唤
async function respawnBossNative(g) {
  return g.ev(`(() => {
    const cc = window.cc, s = cc.director.getRunningScene(); ${FIND_FS_JS}
    if (!fs || !fs.mGameLogic) return { ok: false, reason: 'no fs' };
    const ml = fs.mGameLogic.mMapLogic, gl = fs.mGameLogic;
    // 已有原生结算面板（含死亡动画未弹框前的 m_bPause / mSettleData）时绝不补召
    if (gl.m_bPause || gl.mSettleData || gl.mStageOver) return { ok: true, pausedOrSettling: true };
    const aliveBosses = (gl.mMonsterList || []).filter(m => m && !(m.isDead && m.isDead()) && (m.isBoss || (m.mConfig && /^6200/.test(String(m.mConfig.id)))));
    if (aliveBosses.length) return { ok: true, already: true, count: aliveBosses.length };
    if (!ml.mScreen || ml.mScreen.idx !== 13) {
      try { gameHandler.emit('event_sacred_quick_to_ground', 13); } catch (e) {}
      return { ok: false, reason: 'not screen 13, quick_to_ground sent' };
    }
    const mc = ml.mMapCtg && ml.mMapCtg.triggers && ml.mMapCtg.triggers.manCreater;
    if (!mc) return { ok: false, reason: 'no manCreater' };
    const key = Object.keys(mc).find(k => mc[k].finalBoss || mc[k].isBoss);
    if (!key) return { ok: false, reason: 'no boss point' };
    if (ml.mPointMonsterCounts) ml.mPointMonsterCounts[key] = 0;
    const t = JSON.parse(JSON.stringify(mc[key]));
    t.count = 1; t.delay = 0;
    const res = ml.pointGenerateMonster(t, -1);
    return { ok: !!res, spawned: true };
  })()`);
}

// 确定性确保当前战斗房刷怪
async function ensureRoomSpawn(g, st) {
  return g.ev(`(async () => {
    const cc = window.cc, s = cc.director.getRunningScene(); ${FIND_FS_JS}
    if (!fs || !fs.mGameLogic) return { ok: false, reason: 'no gl' };
    const gl = fs.mGameLogic, ml = gl.mMapLogic, sd = gl.mServerData || {}, pd = sd.playerData || {};
    const tpltId = ml.mStageTplt.id;
    const expect = window.__LL_EXPECT__;
    const spawnKey = tpltId + ':' + (pd.curFloor) + ':' + (pd.curDoorParamIdx) + ':' + (expect ? expect.enteredAt : 0);
    if (window.__LL_SPAWN_MARK__ === spawnKey) return { ok: true, skipped: 'already_marked' };
    if ((gl.mMonsterList && gl.mMonsterList.length) || (ml.mTriggerMonsterPoints && ml.mTriggerMonsterPoints.length)) {
      window.__LL_SPAWN_MARK__ = spawnKey;
      return { ok: true, skipped: 'already_spawned_native' };
    }
    let mg = 0;
    const ts = sd.sacredTowerInfo && sd.sacredTowerInfo.towerStage || {};
    if (expect && expect.stageId === tpltId && expect.mg) mg = expect.mg;
    if (!mg && pd.curFloor && pd.curDoorParamIdx >= 0) {
      const arr = ts[pd.curFloor + 1] || [];
      const r = arr.find(x => x.paramIdx === pd.curDoorParamIdx);
      if (r && r.monsterGroupId) mg = r.monsterGroupId;
    }
    if (!mg) {
      for (const k of Object.keys(ts)) {
        const r = (ts[k] || []).find(x => x.stageId === tpltId && x.monsterGroupId && (!pd.curDoorParamIdx || x.paramIdx === pd.curDoorParamIdx));
        if (r) { mg = r.monsterGroupId; break; }
      }
    }
    window.__LL_SPAWN_MARK__ = spawnKey;
    if (!mg) return { ok: true, noMg: true };
    const ids = new Set();
    let g0 = dataApi.sacredTowerRoomMonster.findById(mg), guard = 0;
    while (g0 && guard++ < 12) {
      for (const k of ['monsterIds1', 'monsterIds2']) if (g0[k]) Object.values(g0[k]).forEach(v => ids.add(v));
      g0 = g0.link ? dataApi.sacredTowerRoomMonster.findById(g0.link) : null;
    }
    const files = new Set();
    for (const id of ids) { const M = dataApi.monster.findById(id); if (M && M.cfgFile) files.add(M.cfgFile); }
    await Promise.all([...files].map(name => new Promise(res => {
      if (window.entityCfgProvider.get1(name)) return res();
      cc.loader.loadRes('entityCtg/' + name, (err, asset) => {
        if (!err && asset && asset.json) entityCfgProvider.save(name, JSON.parse(JSON.stringify(asset.json)));
        res();
      });
    })));
    ml.mMapUtils.initSacredTowerMonster(mg);
    return { ok: true, spawnedMg: mg, pts: ml.mTriggerMonsterPoints.length, cfgFiles: files.size };
  })()`);
}

// 从战斗房经出口门回枢纽
async function exitRoomToHub(g) {
  return g.ev(`(() => {
    const cc = window.cc, s = cc.director.getRunningScene(); ${FIND_FS_JS}
    if (!fs || !fs.mGameLogic) return { ok: false };
    try {
      gameHandler.emit('event_game_continue');
      const ml = fs.mGameLogic.mMapLogic, rc = fs.mGameLogic.mRuleCls, p = fs.mCtrlPlayers[0];
      const gate = ml.mOpendGateWays.find(x => x.bId === 201000000);
      window.__LL_SPAWN_MARK__ = null;
      ml.mScreen.idx = 2;
      if (gate) { rc.dealCollisionGateWay(gate, p); return { ok: true, way: 'gate' }; }
      gameHandler.emit('event_sacredTower_enter_stage', p.entityId, { bId: 201000000, door: null }, true);
      return { ok: true, way: 'event' };
    } catch (e) { return { ok: false, reason: String(e).slice(0, 200) }; }
  })()`).catch(e => ({ ok: false, reason: String(e).slice(0, 200) }));
}

// 设置奖励等级 rewardId（1=80级, 2=90级, 3=100级 ...）
async function setRewardId(g, id) {
  await g.ev(`(() => {
    window.__diffRes = null;
    netHandler.sacredTowerSetRewardId(${id}, r => { window.__diffRes = { ok: true, r }; SacredTowerManager.setSacredTowerData('rewardId', ${id}); }, e => { window.__diffRes = { ok: false, e }; });
    return 1;
  })()`);
  await sleep(1500);
  return g.ev('window.__diffRes');
}

// 设置挑战模式 challengeId（1..5）
async function setChallengeId(g, id) {
  await g.ev(`(() => {
    window.__modeRes = null;
    netHandler.sacredTowerSetChallengeId(${id}, r => { window.__modeRes = { ok: true, r }; SacredTowerManager.setSacredTowerData('challengeId', ${id}); }, e => { window.__modeRes = { ok: false, e }; });
    return 1;
  })()`);
  await sleep(1500);
  return g.ev('window.__modeRes');
}

// 兼容旧命令：--difficulty N 设置奖励等级 rewardId
const setDifficulty = setRewardId;

async function resetProgress(g) {
  await g.ev(`(() => {
    window.__resetRes = null;
    SacredTowerManager.deleteCopyInfo(r => { window.__resetRes = { ok: true }; }, e => { window.__resetRes = { ok: false, e }; });
    return 1;
  })()`);
  for (let i = 0; i < 20; i++) {
    await sleep(500);
    const r = await g.ev('window.__resetRes');
    if (r) return r;
  }
  return { ok: false, reason: 'reset timeout' };
}

// 关闭所有宝塔结算面板（用原生按钮方法，不弹二次确认框）
async function closeSettleNative(g, action) {
  return g.ev(`(() => {
    const cc = window.cc, s = cc.director.getRunningScene(); let comp = null;
    const f = n => { if (comp) return; for (const c of (n._components || [])) if (c.click_fail_sure && c.node && c.node.active) comp = c; (n.children || []).forEach(f); }; f(s);
    if (!comp) return { ok: false, reason: 'no active settle' };
    if (${JSON.stringify(action)} === 'win') comp.click_win_sure();
    else if (${JSON.stringify(action)} === 'fail') comp.click_fail_sure();
    else if (${JSON.stringify(action)} === 'last_reset') comp.click_las_reset();
    else comp.click_btn_close();
    return { ok: true, did: ${JSON.stringify(action)} };
  })()`);
}

// 直接通过原生 enterCopy 进入宝塔首关（主塔枢纽 201000000）
async function enterFreshCopy(g) {
  return g.ev(`(() => {
    gameHandler.emit('event_game_continue');
    MUtil.enterCopy(SacredTowerManager.firstStageId, { stageId: SacredTowerManager.firstStageId, showError: true });
    return { ok: true };
  })()`);
}

// 从主城/入口开启玲珑宝塔（兼容旧入口流程）
async function startFromOutside(g) {
  // 优先走原生 enterCopy，避免入口面板和二次确认框的不确定性
  const d = await g.ev(`(() => { const d = SacredTowerManager.getSacredTowerData(); return { hasCopy: !!d.copyInfo, inTower: (function(){ try { return !!cc.director.getRunningScene().getChildByName('game'); } catch(e){ return false; } })() }; })()`).catch(() => ({ hasCopy: false }));
  if (d.hasCopy) await resetProgress(g);
  await enterFreshCopy(g);
  await sleep(4000);
  // 若弹出 ret=77（本周已完成该等级）提示，直接点原生「重新挑战」
  await g.ev(`(() => {
    const cc = window.cc, s = cc.director.getRunningScene(); let comp = null;
    const f = n => { if (comp) return; for (const c of (n._components || [])) if (c.click_las_reset && c.node && c.node.active) comp = c; (n.children || []).forEach(f); }; f(s);
    if (comp && comp.node_last && comp.node_last.active) { comp.click_las_reset(); return 'las_reset'; }
    return 'none';
  })()`).catch(() => {});
  return { ok: true };
}

// 等待离开当前副本场景（回到主城/非战斗场景）
async function waitLeftCopy(g, timeoutMs = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const s = await g.ev(`(() => {
      const cc = window.cc, sc = cc && cc.director.getRunningScene(); if (!sc) return 'no_scene';
      ${FIND_FS_JS}
      return fs && fs.mGameLogic ? 'fight' : 'out';
    })()`).catch(() => 'out');
    if (s !== 'fight') return true;
    await sleep(800);
  }
  return false;
}

// 轮询等待快照满足条件（每次仅一次快速 CDP evaluate）
async function waitForSnap(g, pred, timeoutMs = 30000, label = '') {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < timeoutMs) {
    try { last = await g.ev(SNAPSHOT_EXPR); } catch (e) { last = { phase: 'err', err: String(e).slice(0, 80) }; }
    if (last && pred(last)) return { ok: true, st: last, waitedMs: Date.now() - t0 };
    await sleep(700);
  }
  return { ok: false, st: last, waitedMs: Date.now() - t0 };
}

async function isInFightCopy(g) {
  try {
    return !!(await g.ev(`(() => { const s = window.cc && cc.director.getRunningScene(); if (!s) return false; ${FIND_FS_JS} return !!(fs && fs.mGameLogic); })()`));
  } catch (e) { return false; }
}

async function closeSettleNativeIfLast(g) {
  await g.ev(`(() => {
    const cc = window.cc, s = cc.director.getRunningScene(); let comp = null;
    const f = n => { if (comp) return; for (const c of (n._components || [])) if (c.click_las_reset && c.node && c.node.active) comp = c; (n.children || []).forEach(f); }; f(s);
    if (comp && comp.node_last && comp.node_last.active) { comp.click_las_reset(); return 'las_reset'; }
    return 'none';
  })()`).catch(() => {});
}

// 卡死自愈：调用已验证的 relogin_9336.mjs 强制重载外层页并重建游戏场景，再重连 CDP
async function recoverSession(H, reason) {
  log(`[自愈恢复] 原因：${reason}，执行 relogin_9336.mjs 强制重载外层页...`);
  try { H.g.close(); } catch (e) {}
  const { execFile } = await import('node:child_process');
  await new Promise(resolve => {
    execFile(process.execPath, ['relogin_9336.mjs'], { cwd: process.cwd(), timeout: 360000, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (stdout) log('[relogin]', String(stdout).trim().split('\n').slice(-4).join(' | ').slice(0, 500));
      if (err) log('[relogin] err:', String(err.message || err));
      resolve();
    });
  });
  let ng = null;
  for (let i = 0; i < 20; i++) {
    try { ng = await GameSession.connect(); break; } catch (e) { await sleep(2000); }
  }
  if (!ng) throw new Error('自愈后无法连接游戏 iframe');
  H.g = ng;
  // 若停在选服页补点 btn_start
  await ng.ev(`(() => {
    const s = window.cc && cc.director.getRunningScene(); if (!s) return 0; let b = null;
    const f = n => { if (b) return; if (n.name === 'btn_start' && n.active) b = n; (n.children || []).forEach(f); }; f(s);
    if (b) { const e = new cc.Event.EventTouch([], false); b.emit('touchstart', e); b.emit('touchend', e); return 1; } return 0;
  })()`).catch(() => 0);
  await waitForCity(H.g, 20000);
  await ensureAgent(H.g).catch(() => {});
  return H.g;
}

async function isCityScene(g) {
  try {
    return !!(await g.ev(`(() => {
      const s = window.cc && cc.director.getRunningScene(); if (!s) return false;
      let btn = false; const f = n => { if (btn) return; if (n.name === 'btn_stageChallenge' && n.active) btn = true; (n.children || []).forEach(f); }; f(s);
      return btn;
    })()`));
  } catch (e) { return false; }
}

async function waitForCity(g, timeoutMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (await isCityScene(g)) { await sleep(800); return true; }
    await sleep(900);
  }
  return false;
}

// 以服务端权威数据为准执行清档 + 设置挑战模式/奖励档，杜绝本地 copyInfo 未同步导致“挑战中无法重置”或续旧局
async function ensureServerCleanCopy(g, curRewardId, curMode) {
  for (let attempt = 0; attempt < 4; attempt++) {
    // 1) 拉服务端最新 sacredTower 数据
    await g.ev(`new Promise(resolve => {
      window.__srvFetchDone = false;
      try {
        netHandler.sacredTowerGetInfo(r => {
          try { SacredTowerManager.setSacredTowerData(null, r.sacredTower); } catch (e) {}
          window.__srvFetchDone = { ok: true, copyInfo: !!(r.sacredTower && r.sacredTower.copyInfo), challengeId: r.sacredTower && r.sacredTower.challengeId, rewardId: r.sacredTower && r.sacredTower.rewardId };
          resolve(1);
        }, e => { window.__srvFetchDone = { ok: false, e }; resolve(0); });
      } catch (e) { window.__srvFetchDone = { ok: false, err: String(e) }; resolve(0); }
      setTimeout(() => resolve(0), 6000);
    })`).catch(() => null);

    // 2) 若服务端仍有副本，删除并等回调，再复查
    const hasCopy = await g.ev(`!!(window.SacredTowerManager && SacredTowerManager.getSacredTowerData() && SacredTowerManager.getSacredTowerData().copyInfo)`).catch(() => true);
    if (hasCopy) {
      const rr = await resetProgress(g).catch(e => ({ ok: false, err: String(e) }));
      log(`服务端清档结果：${JSON.stringify(rr).slice(0, 200)}`);
      await sleep(800);
      // 再次从服务端确认副本已删除
      const afterDel = await g.ev(`new Promise(resolve => {
        netHandler.sacredTowerGetInfo(r => {
          try { SacredTowerManager.setSacredTowerData(null, r.sacredTower); } catch (e) {}
          resolve({ copyInfo: !!(r.sacredTower && r.sacredTower.copyInfo), challengeId: r.sacredTower && r.sacredTower.challengeId, rewardId: r.sacredTower && r.sacredTower.rewardId });
        }, e => resolve({ err: e && e.error }));
        setTimeout(() => resolve({ timeout: true }), 6000);
      })`).catch(() => null);
      if (!afterDel || afterDel.copyInfo || afterDel.err || afterDel.timeout) {
        log(`服务端清档复查未通过：${JSON.stringify(afterDel)}`);
        await sleep(1500);
        continue;
      }
    }

    // 3) 切奖励档与挑战模式（每次检查错误回调；失败则下一轮先再清档）
    const info0 = await g.ev(`(() => { const d = SacredTowerManager.getSacredTowerData() || {}; return { rewardId: d.rewardId, challengeId: d.challengeId }; })()`).catch(() => ({}));
    if (curRewardId != null && info0.rewardId !== curRewardId) {
      const rwRes = await setRewardId(g, curRewardId).catch(e => ({ ok: false, err: String(e) }));
      log(`设置奖励档 rewardId=${curRewardId}：${JSON.stringify(rwRes).slice(0, 160)}`);
      if (!rwRes || !rwRes.ok) { await sleep(1000); continue; }
    }
    if (curMode != null && info0.challengeId !== curMode) {
      let chRes = await setChallengeId(g, curMode).catch(e => ({ ok: false, err: String(e) }));
      if (!chRes || !chRes.ok) {
        log(`设置挑战模式 challengeId=${curMode} 首次失败：${JSON.stringify(chRes).slice(0, 160)}，重试一次`);
        await sleep(1000);
        chRes = await setChallengeId(g, curMode).catch(e => ({ ok: false, err: String(e) }));
      }
      log(`设置挑战模式 challengeId=${curMode}：${JSON.stringify(chRes).slice(0, 160)}`);
      if (!chRes || !chRes.ok) { await sleep(1000); continue; }
    }

    // 4) 最终服务端权威校验：无 copyInfo 且 rewardId/challengeId 与目标完全一致
    const verify = await g.ev(`new Promise(resolve => {
      netHandler.sacredTowerGetInfo(r => {
        try { SacredTowerManager.setSacredTowerData(null, r.sacredTower); } catch (e) {}
        const s = r.sacredTower || {};
        resolve({ ok: !s.copyInfo && (${curRewardId == null ? 'true' : `s.rewardId === ${curRewardId}`}) && (${curMode == null ? 'true' : `s.challengeId === ${curMode}`}), rewardId: s.rewardId, challengeId: s.challengeId, hasCopy: !!s.copyInfo });
      }, e => resolve({ ok: false, err: e && e.error }));
      setTimeout(() => resolve({ ok: false, timeout: true }), 6000);
    })`).catch(() => null);
    if (verify && verify.ok) return true;
    log(`服务端最终校验未过：${JSON.stringify(verify)}`);
    await sleep(1200);
  }
  return false;
}

// 查询本周剩余免费次数与服务端通关记录（只读，绝不购买次数或消耗重置货币）
async function queryTowerQuota(g, rewardId) {
  return g.ev(`new Promise(resolve => {
    const done = (srv) => {
      let freeLeft = -1;
      try { freeLeft = SacredTowerManager.getSacredTowerNum(); } catch (e) {}
      if (freeLeft == null || isNaN(freeLeft)) { try { freeLeft = dataMgr.curRecord.sundries.klTowerLimit; } catch (e2) {} }
      const d = (typeof SacredTowerManager !== 'undefined' && SacredTowerManager.getSacredTowerData) ? SacredTowerManager.getSacredTowerData() : null;
      const completeLog = (srv && srv.completeLog) || (d && d.completeLog) || {};
      const rid = ${rewardId == null ? 'null' : Number(rewardId)};
      const hasCopy = !!(srv && srv.copyInfo);
      resolve({
        freeLeft,
        hasCopy,
        alreadyCompleted: !!(rid != null && completeLog && completeLog[String(rid)]),
        completedRewardIds: Object.keys(completeLog || {})
      });
    };
    try {
      if (typeof netHandler !== 'undefined' && netHandler.sacredTowerGetInfo) {
        let finished = false;
        netHandler.sacredTowerGetInfo(r => {
          if (finished) return; finished = true;
          const st = r && r.sacredTower;
          try { if (st) SacredTowerManager.setSacredTowerData(null, st); } catch (e) {}
          done(st);
        }, () => { if (!finished) { finished = true; done(null); } });
        setTimeout(() => { if (!finished) { finished = true; done(null); } }, 5000);
      } else done(null);
    } catch (e) { done(null); }
  })`).catch(() => ({ freeLeft: -1, hasCopy: false, alreadyCompleted: false, completedRewardIds: [] }));
}

// 开启干净新局并等待落到主塔枢纽（带 3 轮递进自愈）
async function startCleanRun(H, curRewardId, curMode) {
  for (let round = 0; round < 3; round++) {
    let g = H.g;
    await ensureAgent(g).catch(() => {});
    const pre = await g.ev(SNAPSHOT_EXPR).catch(() => null);
    if (pre && pre.settle && pre.settle.win) {
      await closeSettleNative(g, 'win'); await sleep(3500);
      await waitForCity(g, 15000);
      return { ok: true, alreadyWon: true };
    }
    if (pre && pre.settle && pre.settle.fail) {
      await closeSettleNative(g, 'fail'); await sleep(3000);
      await waitForCity(g, 18000);
    }
    if (pre && pre.settle && pre.settle.last) {
      // 注意：click_las_reset 会立即重进旧副本，这里仅关闭结算框后继续走清档流程，绝不直接复用旧副本
      await closeSettleNative(g, 'last_reset');
      await sleep(2500);
      g = H.g;
    }

    // 次数预检：本周免费次数为 0 且服务端无进行中副本时直接优雅退出（不触发清档/不消耗任何货币）
    const quota = await queryTowerQuota(g, curRewardId);
    if (quota && quota.freeLeft === 0 && !quota.hasCopy) {
      log(`本周免费挑战次数已耗尽（getSacredTowerNum()=0），服务端已完成奖励档记录=${JSON.stringify(quota.completedRewardIds)}，不再重试`);
      return { ok: false, noTimes: true, ...quota };
    }

    if (!(await isCityScene(g))) {
      if (await isInFightCopy(g)) {
        // 用原生 event_exit_stage 正确通知服务端退出副本再回城
        await g.ev(`(() => {
          try { gameHandler.emit('event_game_continue'); } catch (e) {}
          try {
            gameHandler.emit('event_exit_stage', function () {
              try { ModuleManager.destoryPrefabs(ResourceConfig.SceneLoading.name); } catch (e) {}
              MUtil.backToMap();
            });
            return 'ev_exit';
          } catch (e) { try { MUtil.backToMap(); return 'fallback'; } catch (e2) { return 'err'; } }
        })()`).catch(() => {});
      } else {
        // 外部场景：若是选服页先点 btn_start
        await g.ev(`(() => { const s=window.cc&&cc.director.getRunningScene(); if(!s)return 0; let b=null; const f=n=>{if(b)return; if(n.name==='btn_start'&&n.active)b=n;(n.children||[]).forEach(f);};f(s); if(b){const e=new cc.Event.EventTouch([],false);b.emit('touchstart',e);b.emit('touchend',e);return 1;}return 0; })()`).catch(() => 0);
      }
      const gotCity = await waitForCity(g, 22000);
      if (!gotCity) {
        log(`第 ${round + 1} 轮：不在主城且 22s 未回到主城，执行强制重载自愈`);
        await recoverSession(H, 'cannot reach main city cleanly');
        g = H.g;
      }
    }

    // 若重载后直接落在旧副本主塔 hub，仍必须执行服务端清档与切模式，不能当干净新局直接复用
    const freshOk = await ensureServerCleanCopy(g, curRewardId, curMode);
    if (!freshOk) {
      log(`第 ${round + 1} 轮：服务端清档/切模式校验未通过，继续下一轮自愈`);
      continue;
    }

    const rw = await g.ev(`(() => { const d = SacredTowerManager.getSacredTowerData(); const r = dataApi.sacredTowerRewardLevel.findById(d.rewardId); return { rewardId: d.rewardId, level: r && r.level, mode: d.challengeId }; })()`);
    log(`开启新一局：奖励等级 ${rw.level}级 (rewardId=${rw.rewardId})，模式 ${rw.mode}`);
    await enterFreshCopy(g);
    let w = await waitForSnap(g, s => s.phase === 'hub' && !s.dead, 30000);
    if (!w.ok) {
      await closeSettleNativeIfLast(g);
      w = await waitForSnap(H.g, s => s.phase === 'hub' && !s.dead, 20000);
    }
    if (w.ok) return { ok: true, st: w.st };
    // 进塔失败兜底复查：若服务端免费次数为 0 且无副本，说明进塔请求被「次数不足」拒绝
    const postQuota = await queryTowerQuota(H.g, curRewardId);
    if (postQuota && postQuota.freeLeft === 0 && !postQuota.hasCopy) {
      log(`enterFreshCopy 未落到主塔且本周免费次数为 0（进塔被「次数不足」拒绝），已完成奖励档=${JSON.stringify(postQuota.completedRewardIds)}，停止重试`);
      return { ok: false, noTimes: true, ...postQuota };
    }
    log(`第 ${round + 1} 轮 enterFreshCopy 后未落到主塔，继续下一轮自愈`);
  }
  return { ok: false };
}

// 主自动流程
async function autoRun(opts) {
  const H = { g: await GameSession.connect() };
  await H.g.ev(`window.SacredTowerManager && !SacredTowerManager.getSacredTowerData() ? new Promise(r => SacredTowerManager.getSacredTowerInfo(() => r(1), () => r(0))) : 1`).catch(() => {});
  log(`已连接游戏 (${PORT})，auto maxRooms=${opts.maxRooms} triesPerLevel=${opts.triesPerLevel} downgrade=${opts.downgrade} startLevel=${opts.level || '当前'} mode=${opts.mode || '当前'}`);

  let curRewardId = opts.rewardId || null;
  let curMode = opts.mode || null;
  let overallPassed = false;
  const planList = opts.plan && opts.plan.length > 1 ? opts.plan : null;
  let planIdx = 0;
  let planActive = !!planList;

  while (!overallPassed) {
    if (planList && planActive) { curRewardId = planList[planIdx].rewardId; curMode = planList[planIdx].mode; }
    await ensureAgent(H.g);
    const dInfo = await H.g.ev(`(() => { const d = SacredTowerManager.getSacredTowerData(); const rw = dataApi.sacredTowerRewardLevel.findById(d.rewardId); return { rewardId: d.rewardId, level: rw && rw.level, challengeId: d.challengeId, hasCopy: !!d.copyInfo }; })()`);
    if (!planList && curRewardId == null) curRewardId = opts.rewardId || dInfo.rewardId || 3;

    const levelTries = (planList && planActive) ? opts.triesPerLevel : ((opts.firstTries && opts.rewardId && curRewardId === opts.rewardId) ? opts.firstTries : opts.triesPerLevel);
    let attempt = 0;
    while (attempt < levelTries && !overallPassed) {
      attempt++;
      let needFresh = attempt > 1 || !!H.forceFreshNext;
      H.forceFreshNext = false;

      // 当前是否可无缝接管：在主塔枢纽且存活且未弹失败/胜利框
      let st0 = await H.g.ev(SNAPSHOT_EXPR).catch(() => ({ phase: 'err' }));
      const canResume = !!opts.resumeOnly && st0.phase === 'hub' && !st0.dead && !(st0.settle && (st0.settle.fail || st0.settle.win || st0.settle.last)) && (st0.screenIdx === 13 || !(st0.bosses && st0.bosses.length));

      let runInfo = null;
      if (canResume && !needFresh) {
        log(`接管主塔当前副本继续（第 ${attempt} 轮，技能槽=${JSON.stringify(st0.skillIds)}，已完成门=${st0.finishCount}）`);
        runInfo = { ok: true, st: st0 };
      } else {
        runInfo = await startCleanRun(H, curRewardId, curMode);
      }
      if (!runInfo.ok) {
        if (runInfo.noTimes) {
          log(`本周玲珑宝塔免费挑战次数已用完（当前目标 rewardId=${curRewardId}，服务端已通关奖励档=${JSON.stringify(runInfo.completedRewardIds)}${runInfo.alreadyCompleted ? '，本奖励档本周已通关' : ''}）。次数每周刷新，脚本不会自动购买次数或消耗重置货币，本次运行干净结束。`);
          H.g.close();
          return { passed: true, reason: 'no_times', alreadyCompleted: runInfo.alreadyCompleted, completedRewardIds: runInfo.completedRewardIds };
        }
        log('本局开局未能进入主塔，计入一次失败尝试');
        continue;
      }

      await ensureAgent(H.g);
      // 单局内监控变量
      let roomsClearedThisRun = 0;
      const roomsEnteredThisRun = new Set();
      const clearedDoors = new Set();
      const failedDoors = new Set();
      let lastRoomClearCandidateTs = 0, roomFirstSeenTs = Date.now(), lastTpltId = null, roomSawAlive = false, spawnTried = false;
      let roomLastProgressTs = Date.now(), prevAliveForProg = -1, prevTrigForProg = -1;
      let bossStartTs = 0, bossMinHp = Infinity, bossStallCount = 0, bossEngagements = 0, bossNoBossSince = 0, bossFirstEngageTs = 0, shopRoomDone = false, lastNodeShopTs = 0, lastBossHp = 0, lastBossHpDropTs = 0;
      let deadSince = 0, lastDoorName = null, uiSince = 0, phaseNoticeTs = 0, prevRoomFloor = null;
      let lastTpAssistTs = 0, lastBossTeleportTs = 0, inBossFight = false, lastExitEnterTs = 0;
      let runFinished = false, needFreshNext = false;

      while (!runFinished && !overallPassed) {
        await sleep(1300);
        // 保活页内代理
        await H.g.ev(`(window.__LL_BOT__ && window.__LL_BOT__.timer) ? 1 : (${INJECT_AGENT}({}))`).catch(() => {});
        let st = await H.g.ev(SNAPSHOT_EXPR).catch(e => ({ phase: 'err', labels: [String(e)] }));

        // 1. 胜利结算
        if (st.settle && st.settle.win) {
          log(`🎉 通关成功！奖励等级 ${st.rewardLevel}级 (rewardId=${st.rewardId})，挑战模式 ${st.challengeId}，完成门=${st.finishCount}，选技能=${st.botStats && st.botStats.picks} 次`);
          await closeSettleNative(H.g, 'win');
          overallPassed = true;
          return { passed: true, rewardId: st.rewardId, level: st.rewardLevel, challengeId: st.challengeId };
        }
        // 2. 失败结算
        if (st.settle && st.settle.fail) {
          const bTxt = bossMinHp !== Infinity ? `BOSS最低血=${Math.round(bossMinHp)}` : '未接敌塔主';
          log(`失败结算（${st.rewardLevel}级/模式${st.challengeId}）：完成门=${st.finishCount}，本局清房=${roomsClearedThisRun}，选技能=${st.botStats && st.botStats.picks} 次，${bTxt}`);
          await closeSettleNative(H.g, 'fail');
          await sleep(3500);
          await waitLeftCopy(H.g, 18000);
          needFreshNext = true; runFinished = true; break;
        }
        // 3. ret=77 本周已完成提示：交由外层 startCleanRun 清档并全新开局（避免直接进本后沿用上一局的门记录）
        if (st.settle && st.settle.last) {
          await closeSettleNative(H.g, 'last_reset').catch(() => {});
          await sleep(4000);
          needFreshNext = true; runFinished = true;
          break;
        }
        // 3b. ret=99 通关预览面板（node_trailer）：自动点击「确定结算」发送 event_sacred_game_settle，继续轮询直到 node_win
        if (st.settle && st.settle.trailer && !st.settle.win && !st.settle.fail) {
          if (Date.now() - (H._lastTrailerClick || 0) > 6000) {
            H._lastTrailerClick = Date.now();
            log('检测到通关预览面板(ret=99)，自动点击「确定结算」...');
            await H.g.ev(`(() => { const s = cc.director.getRunningScene(); let c0 = null; const w = n => { if (c0) return; for (const c of (n._components || [])) if (c.click_tra_settle) c0 = c; (n.children || []).forEach(w); }; w(s); if (c0 && c0.node.active && c0.node.children.some(x => x.name === 'node_trailer' && x.active)) { c0.click_tra_settle(); return 'clicked'; } return 'no_trailer'; })()`).catch(() => {});
          }
          await sleep(2000);
          continue;
        }

        // 4. 非战斗界面 / 加载界面：只观察，绝不发新导航命令；卡死超 90s 才自愈重登
        if (st.phase !== 'hub' && st.phase !== 'room') {
          if (!uiSince) uiSince = Date.now();
          if (Date.now() - phaseNoticeTs > 15000) {
            phaseNoticeTs = Date.now();
            log(`加载/外部界面等待中（持续 ${Math.round((Date.now() - uiSince) / 1000)}s）：${JSON.stringify((st.labels || []).filter(x => /%|加载|筋骨|战斗|异常|失败/.test(x)).slice(0, 6))}`);
          }
          if (Date.now() - uiSince > 90000) {
            await recoverSession(H, 'UI/loading stuck > 90s');
            needFreshNext = true; runFinished = true; break;
          }
          continue;
        }
        uiSince = 0;

        const isBossArena = st.phase === 'hub' && st.screenIdx === 13;

        // 死亡超时保护
        if (st.dead) {
          if (!deadSince) deadSince = Date.now();
          if (st.phase === 'room' && Date.now() - deadSince > 25000) {
            log(`房间 ${st.tpltId} 死亡超 25s 未复活，退出回主塔并拉黑门 ${lastDoorName}`);
            if (lastDoorName) failedDoors.add(lastDoorName);
            await exitRoomToHub(H.g);
            const wHub = await waitForSnap(H.g, s => s.phase === 'hub', 35000);
            deadSince = 0; lastTpltId = null; roomFirstSeenTs = Date.now();
            if (!wHub.ok) { needFreshNext = true; runFinished = true; }
          }
          continue;
        } else deadSince = 0;
        if (st.expect && st.expect.name && st.phase === 'room') lastDoorName = st.expect.name;

        // 5. 普通战斗房（含 205 特殊宝箱寻宝房分支）
        if (st.phase === 'room') {
          bossStartTs = 0;
          const isSpecialRoom = st.tpltId >= 205000000 && st.tpltId < 206000000;
          if (isSpecialRoom) {
            if (st.tpltId !== lastTpltId) {
              lastTpltId = st.tpltId; roomFirstSeenTs = Date.now(); roomLastProgressTs = Date.now();
              log(`进入特殊宝箱寻宝房 ${st.tpltId}（门=${lastDoorName || '?'}），自动开箱拾取中...`);
            }
            if (st.spDone === st.tpltId || Date.now() - roomFirstSeenTs > 25000) {
              roomsClearedThisRun++;
              if (lastDoorName) clearedDoors.add(lastDoorName);
              log(`特殊宝箱房完成（门=${lastDoorName}，本局第 ${roomsClearedThisRun} 间，开箱=${st.botStats && st.botStats.boxes} 次，技能=${JSON.stringify(st.skillIds)}），返回主塔...`);
              await exitRoomToHub(H.g);
              const wHub = await waitForSnap(H.g, s => s.phase === 'hub' && !s.dead, 35000);
              log(wHub.ok ? `已回到主塔（完成标记门数=${wHub.st.finishCount}，耗时 ${Math.round(wHub.waitedMs / 1000)}s）` : '回主塔等待超时');
              roomFirstSeenTs = Date.now(); lastTpltId = null; roomSawAlive = false;
              await sleep(1200);
            }
            continue;
          }
          // 206000001 物品商店 / 206000002 技能书兑换店（subType 20106 非战斗房）：领免费替身/书 + 花金丹砂买嗜血爪等宝具
          const isShopRoom = st.tpltId === 206000001 || st.tpltId === 206000002;
          if (isShopRoom) {
            if (st.tpltId !== lastTpltId) {
              shopRoomDone = false;
              lastTpltId = st.tpltId; roomFirstSeenTs = Date.now();
              log(`进入特殊商店房 ${st.tpltId}（门=${lastDoorName || '?'}），领免费补给并采购金丹砂宝具...`);
            }
            if (!shopRoomDone && (!lastNodeShopTs || Date.now() - lastNodeShopTs > 1050)) {
              lastNodeShopTs = Date.now();
              const sr = await H.g.ev(`(() => {
                const cc = window.cc, s = cc.director.getRunningScene(); ${FIND_FS_JS}
                if (!fs || !fs.mGameLogic || !fs.mCtrlPlayers[0]) return { done: false, reason: 'no fs' };
                const ml = fs.mGameLogic.mMapLogic, gl = fs.mGameLogic, p = fs.mCtrlPlayers[0], rc = gl.mRuleCls;
                const sid = ml.mStageTplt && ml.mStageTplt.id;
                if (sid !== 206000001 && sid !== 206000002) return { done: true, left: true };
                try { if (window.AppFacade && window.ResourceConfig && ResourceConfig.uiExchangeNode) AppFacade.send(NotificationConst.CMD_CLOSE_MODULE, ResourceConfig.uiExchangeNode); } catch (e) {}
                if (!ml.__shopGiftSent) {
                  ml.__shopGiftSent = Date.now();
                  gameHandler.emit('event_sacred_shop_first_give', p.entityId, sid === 206000001 ? 1 : 2);
                  setTimeout(() => { try { gameHandler.emit('event_game_continue'); } catch (e) {} }, 800);
                  return { done: false, act: 'free_gift' };
                }
                const drops = (gl.mDropItems || []).filter(it => it && !it.isDestroy && !it.dieType);
                if (drops.length) {
                  const d = drops[0];
                  try { p.setPositionForce(d.mX, d.mY + 4); } catch (e) {}
                  try { p.doValCatchRogueLikeItem(d); } catch (e) {}
                  return { done: false, act: 'pick_drop', n: drops.length };
                }
                if (sid === 206000001) {
                  const list = (ml.mShopItemList || []).filter(x => x && x.mItem && x.mItem[2]);
                  if (list.length) {
                    const prio = (x) => {
                      const r = dataApi.rogueItem.findById(x.mItem[0]) || {};
                      if (Array.isArray(r.attribute) && r.attribute.includes('healMp')) return 120; // 回魔晶石优先买
                      if (/嗜血/.test(r.name || '')) return 100;
                      if (Array.isArray(r.attribute) && r.attribute.length === 1 && r.attribute[0] === 'atk') return 110;
                      if (/怒血|天崩/.test(r.name || '')) return 90;
                      if (r.type === 'SpecialProp') return 80;
                      if (r.type === 'attribute') return 70;
                      return 50;
                    };
                    const afford = list.filter(x => p.mBag.getItemCount(x.mItem[2][0]) >= x.mItem[2][1]).sort((a, b) => prio(b) - prio(a));
                    if (afford.length) {
                      const it = afford[0];
                      try { p.setPositionForce(it.mX, it.mY); } catch (e) {}
                      p.inBuyItem = it;
                      let ok = false;
                      try { ok = rc.buyItem(p); } catch (e) {}
                      setTimeout(() => { try { gameHandler.emit('event_game_continue'); } catch (e) {} }, 400);
                      return { done: false, act: 'buy', id: it.mItem[0], ok: !!ok, leftCount: list.length };
                    }
                    return { done: true, reason: 'bought_affordable', leftCount: list.length };
                  }
                }
                if (sid === 206000002) {
                  // 书兑换：用背包闲置低分书换固定池中的 _f 法系书（品质1->1槽破土巨岩、品质2->0槽岩魔弹、品质3->4槽赤凤降世）
                  if (gl.m_bPause) return { done: false, act: 'wait_panel' }; // 留给页内 bot 先点掉 pr 换装面板
                  const mRule = rc && rc.mQualityHaveExchange1;
                  const dbe = (gl.mServerData && gl.mServerData.drops && gl.mServerData.drops.dropBookExchange) || null;
                  if (mRule && dbe) {
                    for (const q of [1, 2, 3]) {
                      if (mRule[q]) continue; // 该品质已换过
                      const row = (dbe[q] && dbe[q][0]) || null;
                      if (!row || !row[0]) continue;
                      const stRow = dataApi.sacredTowerSkill.findById(Number(row[0]));
                      if (!stRow) continue;
                      const pos = stRow.skillPos;
                      const slots = p.mData.skillIds || [];
                      const cur = slots[pos];
                      if (cur && cur.id) {
                        const cc = dataApi.skill.findById(Number(cur.id)) || {};
                        if (!/_w/.test(String(cc.entityAction || ''))) continue; // 当前槽已是 _f 好书，不动它（避免重置等级）
                      }
                      // 挑背包里品质匹配且不装备的低分技能书（优先 _w 垃圾书）
                      const mats = [];
                      for (const it of (p.mBag.mBagList || [])) {
                        if (!it || !it.id) continue;
                        const r = dataApi.rogueItem.findById(Number(it.id));
                        const im = dataApi.item.findById(Number(it.id));
                        if (!r || r.type !== 'skill' || !im || im.quality !== q) continue;
                        const stM = dataApi.sacredTowerSkill.findById(Number(it.id)) || {};
                        if (stM.skillPos === pos) continue; // 不用同槽书当材料，防止换完又退包死循环
                        let isW = false;
                        try { isW = /_w/.test(String((dataApi.skill.findById(Number(stM.skillId)) || {}).entityAction || '')); } catch (e) {}
                        if (isW || q <= 2) mats.push({ id: Number(it.id), isW });
                      }
                      mats.sort((a, b) => (b.isW ? 1 : 0) - (a.isW ? 1 : 0));
                      if (mats.length) {
                        try { rc.dealExchange(p, { items: [[mats[0].id, 1]] }); } catch (e) { return { done: true, reason: 'exch_err_' + e }; }
                        return { done: false, act: 'exch', q, mat: mats[0].id, target: stRow.name };
                      }
                    }
                  }
                }
                if (Date.now() - ml.__shopGiftSent > 5000) return { done: true, reason: 'all_done' };
                return { done: false, act: 'wait' };
              })()`).catch(e => ({ done: false, err: String(e) }));
              if (sr && sr.act === 'buy') log(`商店采购 id=${sr.id} ok=${sr.ok}（剩余货架=${sr.leftCount}）`);
              else if (sr && sr.act === 'exch') log(`书店兑换成功：品质${sr.q} 材料书${sr.mat} -> ${sr.target}`);
              else if (sr && sr.act === 'free_gift') log(`商店已发送免费领取请求 (stage=${st.tpltId})`);
              if (sr && sr.done) shopRoomDone = true;
            }
            if (shopRoomDone || Date.now() - roomFirstSeenTs > 25000) {
              roomsClearedThisRun++;
              if (lastDoorName) clearedDoors.add(lastDoorName);
              log(`商店房补给完成（${st.tpltId}，本局第 ${roomsClearedThisRun} 间，技能=${JSON.stringify(st.skillIds)}），返回主塔...`);
              await H.g.ev(`(() => { try { AppFacade.send(NotificationConst.CMD_CLOSE_MODULE, ResourceConfig.uiExchangeNode); } catch(e){} gameHandler.emit('event_game_continue'); return 1; })()`).catch(() => {});
              await exitRoomToHub(H.g);
              const wHub = await waitForSnap(H.g, s => s.phase === 'hub' && !s.dead, 35000);
              log(wHub.ok ? `已从商店回到主塔（耗时 ${Math.round(wHub.waitedMs / 1000)}s）` : '商店回主塔等待超时');
              roomFirstSeenTs = Date.now(); lastTpltId = null; roomSawAlive = false;
              await sleep(1500);
            }
            continue;
          }
          if (st.tpltId !== lastTpltId || (st.curFloor !== undefined && prevRoomFloor !== st.curFloor)) {
            lastTpltId = st.tpltId; prevRoomFloor = st.curFloor; roomFirstSeenTs = Date.now(); lastRoomClearCandidateTs = 0;
            roomLastProgressTs = Date.now(); prevAliveForProg = -1; prevTrigForProg = -1;
            roomSawAlive = false; spawnTried = false;
            log(`进入战斗房 ${st.tpltId}（curFloor=${st.curFloor}, paramIdx=${st.paramIdx}, 门=${lastDoorName || '?'}）`);
          }
          if (st.alive > 0) roomSawAlive = true;
          if ((prevAliveForProg >= 0 && st.alive < prevAliveForProg) || (prevTrigForProg >= 0 && st.mtrig >= 0 && st.mtrig < prevTrigForProg)) roomLastProgressTs = Date.now();
          prevAliveForProg = st.alive; prevTrigForProg = st.mtrig;

          if (Date.now() - roomFirstSeenTs > 5000 && st.alive === 0 && st.mtrig === 0 && !st.dead && !spawnTried) {
            spawnTried = true;
            const r = await ensureRoomSpawn(H.g, st).catch(e => ({ ok: false, e: String(e) }));
            if (r && r.spawnedMg) log(`补触发原生刷怪 mg=${r.spawnedMg} 点数=${r.pts}（预载配置 ${r.cfgFiles} 个）`);
            else log('ensureRoomSpawn 返回：', JSON.stringify(r));
          } else if (st.alive > 0) spawnTried = true;

          const roomEmptyNow = st.alive === 0 && st.mtrig === 0 && st.pendingTrig === 0 && !st.paused && st.mtrig !== -1;
          const eligibleForClear = roomSawAlive || (spawnTried && Date.now() - roomFirstSeenTs > 12000);
          if (roomEmptyNow && eligibleForClear) {
            if (!lastRoomClearCandidateTs) lastRoomClearCandidateTs = Date.now();
            if (Date.now() - lastRoomClearCandidateTs > 4000) {
              roomsClearedThisRun++;
              if (lastDoorName) clearedDoors.add(lastDoorName);
              log(`战斗房 ${st.tpltId} 清空（门=${lastDoorName}，本局第 ${roomsClearedThisRun} 间，技能=${JSON.stringify(st.skillIds)}），返回主塔...`);
              await exitRoomToHub(H.g);
              const wHub = await waitForSnap(H.g, s => s.phase === 'hub' && !s.dead, 35000);
              log(wHub.ok ? `已回到主塔（完成标记门数=${wHub.st.finishCount}，耗时 ${Math.round(wHub.waitedMs / 1000)}s）` : '回主塔等待超时');
              roomFirstSeenTs = Date.now(); lastTpltId = null; lastRoomClearCandidateTs = 0; roomSawAlive = false;
              await sleep(1500);
            }
          } else {
            lastRoomClearCandidateTs = 0;
            if (Date.now() - roomLastProgressTs > 100000 || Date.now() - roomFirstSeenTs > 600000) {
              if (lastDoorName) failedDoors.add(lastDoorName);
              log(`房间 ${st.tpltId}（${lastDoorName}）100s 无清怪进展（alive=${st.alive}），放弃回主塔并拉黑`);
              await exitRoomToHub(H.g);
              await waitForSnap(H.g, s => s.phase === 'hub', 35000);
              roomFirstSeenTs = Date.now(); lastTpltId = null; lastRoomClearCandidateTs = 0;
              continue;
            }
            // 75s 未清完时辅助把角色送到最近怪附近（防卡地形）
            if (Date.now() - roomFirstSeenTs > 75000 && st.alive > 0 && Date.now() - lastTpAssistTs > 25000) {
              lastTpAssistTs = Date.now();
              await H.g.ev(`(() => { const cc=window.cc,s=cc.director.getRunningScene(); ${FIND_FS_JS} if(!fs)return 0; const p=fs.mCtrlPlayers[0],gl=fs.mGameLogic; let best=null,bd=1e9; for(const m of gl.mMonsterList){if(m.isDead&&m.isDead())continue; const d=Math.hypot(m.mX-p.mX,m.mY-p.mY); if(d<bd){bd=d;best=m;}} if(best && bd>600){ p.setPositionForce ? p.setPositionForce(best.mX-60, best.mY+20) : p.setPosition(best.mX-60,best.mY); } return 1; })()`).catch(() => {});
            }
          }
          if (Date.now() - phaseNoticeTs > 20000) {
            phaseNoticeTs = Date.now();
            log(`[房间中] alive=${st.alive} mtrig=${st.mtrig} hp=${st.hp}/${st.maxHp} skills=${JSON.stringify(st.skillIds)} 选技能=${st.botStats && st.botStats.picks} 安装=${st.botStats && st.botStats.installs} 复活=${st.botStats && st.botStats.revives}`);
          }
          continue;
        }

        // 6. 主塔枢纽
        lastTpltId = 201000000;
        if (st.paused) continue;

        // BOSS 战监控（遁地短暂消失原地等；玩家死后复活重置出场位则重新踩 boss传送 接敌；超时/超次数干净结束本局）
        // 5b. 塔主已击杀且「出口」门已开：立即踩出口触发 event_sacred_finish，绝不重刷塔主
        if (isBossArena && st.exitOpen && !st.bossAlive && !st.paused && !(st.settle && (st.settle.win || st.settle.fail))) {
          if (Date.now() - lastExitEnterTs > 6000) {
            lastExitEnterTs = Date.now();
            log('塔主已死且「出口」门已开，监督自动触发出口门进入通关结算...');
            await H.g.ev(`(() => { const cc = window.cc, s = cc.director.getRunningScene(); ${FIND_FS_JS} if (!fs || !fs.mGameLogic) return 0; const gl = fs.mGameLogic, ml = gl.mMapLogic, p = fs.mCtrlPlayers[0]; const exit = (ml.mOpendGateWays || []).find(g => g && g.name === '出口'); if (exit) { try { p.setPositionForce(exit.x, exit.y); } catch (e) {} if (gl.mRuleCls && gl.mRuleCls.dealCollisionGateWay) gl.mRuleCls.dealCollisionGateWay(exit, p); } return 1; })()`).catch(() => {});
          }
          await sleep(1200);
          continue;
        }

        if (inBossFight || (isBossArena && st.bosses && st.bosses.length)) {
          if (st.bosses && st.bosses.length) {
            inBossFight = true; bossNoBossSince = 0;
            const b = st.bosses[0];
            if (!bossStartTs) {
              bossStartTs = Date.now(); bossMinHp = b.hp; bossEngagements++; lastBossHp = b.hp; lastBossHpDropTs = Date.now();
              if (!bossFirstEngageTs) bossFirstEngageTs = Date.now();
              log(`进入塔主战（第 ${bossEngagements} 次接敌）：${b.name} HP=${b.hp}/${b.maxHp} 玩家HP=${st.hp} 技能=${JSON.stringify(st.skillIds)}`);
            }
            if (b.hp < bossMinHp - b.maxHp * 0.01) bossMinHp = b.hp;
            if (Date.now() - phaseNoticeTs > 15000) {
              phaseNoticeTs = Date.now();
              log(`[BOSS战] ${b.name} HP=${b.hp}/${b.maxHp}（最低 ${Math.round(bossMinHp)}，已掉 ${(100 - b.hp / b.maxHp * 100).toFixed(1)}%） 玩家HP=${st.hp} MP=${st.mp || '?'} 屏=${st.screenIdx} 技能=${JSON.stringify(st.skillIds)}`);
            }
            // 若角色被击退到别的屏，用不改场景的直接位移贴近 BOSS（不重置 BOSS 血量）
            if (!isBossArena && Date.now() - lastTpAssistTs > 3000) {
              lastTpAssistTs = Date.now();
              await H.g.ev(`(() => { const cc=window.cc,s=cc.director.getRunningScene(); ${FIND_FS_JS} if(!fs)return 0; const p=fs.mCtrlPlayers[0],gl=fs.mGameLogic; const m=gl.mMonsterList.find(x=>!(x.isDead&&x.isDead())&&(x.isBoss||(x.mConfig&&/^6200/.test(String(x.mConfig.id))))); if(m){ p.setPositionForce ? p.setPositionForce(m.mX-120, m.mY+10) : p.setPosition(m.mX-120, m.mY); } return 1; })()`).catch(() => {});
            }
            // 只在连续 180s 完全打不掉血（真卡死）时才结束本局；不再用跨接敌累计 15 分钟掐断正在输出的命
            if (b.hp < lastBossHp - 50) { lastBossHp = b.hp; lastBossHpDropTs = Date.now(); }
            else if (!lastBossHpDropTs) { lastBossHp = b.hp; lastBossHpDropTs = Date.now(); }
            if (Date.now() - lastBossHpDropTs > 180000) {
              bossStallCount++;
              log(`BOSS 连续 180s 血量无下降（当前 ${b.hp}，最低 ${Math.round(bossMinHp)}/${b.maxHp}），结束本局重开`);
              needFreshNext = true; runFinished = true;
            }
            continue;
          } else {
            // BOSS 暂时不在列表：先等最多 6s 排除遁地；仍无 BOSS 说明阵亡复活重置了出场位，重新传送接敌
            if (!bossNoBossSince) bossNoBossSince = Date.now();
            if (Date.now() - phaseNoticeTs > 15000) {
              phaseNoticeTs = Date.now();
              log(`塔主屏暂未见 BOSS（已 ${Math.round((Date.now() - bossNoBossSince) / 1000)}s，最低曾打到 ${Math.round(bossMinHp)}，历史接敌 ${bossEngagements} 次），准备重新接敌或结束本局...`);
            }
            // 宽限 60 秒：力之鬼遁地/阶段切换时 BOSS 会暂时移出 mMonsterList 超过 20s，绝不能误补召重置满血 BOSS
            if (st.settle || (st.paused && !st.dead)) continue;
            if (Date.now() - bossNoBossSince > 60000 && Date.now() - lastBossTeleportTs > 65000) {
              if (bossEngagements >= (opts.maxBossEngagements || 4) || (bossFirstEngageTs && Date.now() - bossFirstEngageTs > 2700000)) {
                log(`塔主重接次数已达上限（${bossEngagements} 次），结束本局`);
                needFreshNext = true; runFinished = true;
                continue;
              }
              lastBossTeleportTs = Date.now();
              bossNoBossSince = 0; bossStartTs = 0;
              log('BOSS 持续 60s 未出现，先做非刷怪导航回塔主层（不补召、不重置 BOSS 血量）...');
              await teleportToBoss(H.g, true).catch(() => ({ ok: false }));
              await sleep(10000);
              const stillNoB = await H.g.ev(`(() => { const s=window.cc&&cc.director.getRunningScene(); if(!s)return false; let fs=null; const f=n=>{if(!n||fs)return; if(n.name==='fightScene')for(const c of (n._components||[])) if(c&&c.mKeyDownObjg)fs=c; (n.children||[]).forEach(f);}; f(s); if(!fs||!fs.mGameLogic)return false; return !(fs.mGameLogic.mMonsterList||[]).some(m=>m&&!(m.isDead&&m.isDead())&&(m.isBoss||(m.mConfig&&/^6200/.test(String(m.mConfig.id))))); })()`).catch(() => false);
              if (stillNoB) {
                log('额外观察 10s 仍无 BOSS 实体，才走原生补召兜底...');
                await respawnBossNative(H.g).catch(e => log('原生补召异常：' + String(e).slice(0, 120)));
                await waitForSnap(H.g, s => s.bosses && s.bosses.length > 0, 10000);
              }
            }
            continue;
          }
        }

        // 决定是否前往塔主
        const filledSlots = st.skillIds.filter(x => x > 0).length;
        const reachedFarmTarget = roomsClearedThisRun >= opts.maxRooms;
        if (!opts.bossOnly && !opts.farmOnly && !reachedFarmTarget) {
          const hd = await H.g.ev(HUB_DOORS_EXPR).catch(() => ({ doors: [], keyNum: 0 }));
          const isSpDoor = d => d.stageId >= 205000000 && d.stageId < 206000000;
          const isShopDoor = d => d.stageId === 206000001 || d.stageId === 206000002;
          const isMiniBossDoor = d => d.mg >= 1003000 || (d.stageId >= 204000000 && d.stageId < 205000000);
          const isBigMapTplt = d => d.stageId === 202000015; // 小怪-大图：怪分散多平台远程消耗，极易拖满100s且掉血
          if (hd.keyNum > 0) {
            const lockedDoors = hd.doors.filter(d => d.locked && (d.mg || isSpDoor(d)) && !isShopDoor(d) && !isMiniBossDoor(d) && !isBigMapTplt(d) && !d.isFinish && !failedDoors.has(d.name));
            lockedDoors.sort((a, b) => (isSpDoor(a) ? 0 : 1) - (isSpDoor(b) ? 0 : 1));
            if (lockedDoors.length) {
              const lockedMg = lockedDoors[0];
              log(`用钥匙(${hd.keyNum})解锁门 ${lockedMg.name}`);
              await H.g.ev(`gameHandler.emit('event_sacred_unlock_door', ${lockedMg.entityId});1`).catch(() => {});
              await sleep(2000);
              continue;
            }
          }
          const candidates = hd.doors.filter(d => (d.mg > 0 || isSpDoor(d) || isShopDoor(d)) && !isMiniBossDoor(d) && !isBigMapTplt(d) && !d.locked && !d.isFinish && !clearedDoors.has(d.name) && !failedDoors.has(d.name) && d.floor >= 2 && d.floor <= 12);
          const fresh = candidates.filter(d => !roomsEnteredThisRun.has(d.name));
          if (fresh.length) {
            // 选门性价比：205 宝箱房（秒开捡书捡金丹砂）> 206 商店/书店（免费替身+免费书+买嗜血爪）> 1001 普通房 > 1002 精英房
            // 商店秒领补给优先 -> 普通战斗房刷满 5 槽 _f 与三选一宝具 -> 205 宝箱房靠后（避免宝箱房挤占刷技名额导致 skill4 空槽）
            // 关键：书店(206000002) 要等背包攒到低分技能书当材料才去，排到最后（否则一开局空手进店换不了 0 槽岩魔弹，且该门被标记已清永不返回）
            const doorTier = d => (d.stageId === 206000001 ? 0 : (d.stageId === 206000002 ? 9 : (d.mg >= 1001000 && d.mg < 1002000 ? 1 : (isSpDoor(d) ? 2 : 3))));
            fresh.sort((a, b) => doorTier(a) - doorTier(b) || a.floor - b.floor || a.paramIdx - b.paramIdx);
            const pick = fresh[0];
            roomsEnteredThisRun.add(pick.name);
            lastDoorName = pick.name;
            log(`进战斗房：${pick.name} (floor=${pick.floor}, mg=${pick.mg})；本局已清 ${roomsClearedThisRun}/${opts.maxRooms}，技能槽 ${filledSlots}/5`);
            const r = await enterHubDoor(H.g, pick);
            if (!r.ok) { log('进门指令失败', JSON.stringify(r)); failedDoors.add(pick.name); continue; }
            // 串行等待：必须确认切到了目标战斗房才继续下一轮
            const wRoom = await waitForSnap(H.g, s => s.phase === 'room' && s.tpltId !== 201000000 && !s.dead, 35000);
            if (!wRoom.ok) log(`进 ${pick.name} 后 35s 未确认到战斗房（当前 phase=${wRoom.st && wRoom.st.phase}），交由外层循环观察`);
            continue;
          }
          log(`已无更多新战斗房可刷（候选 ${candidates.length}），提前挑战塔主`);
        } else if (opts.farmOnly && !reachedFarmTarget) {
          const hd = await H.g.ev(HUB_DOORS_EXPR).catch(() => ({ doors: [] }));
          const fresh = hd.doors.filter(d => d.mg > 0 && !d.locked && !d.isFinish && !failedDoors.has(d.name) && !clearedDoors.has(d.name) && !roomsEnteredThisRun.has(d.name) && d.floor >= 2 && d.floor <= 12);
          if (fresh.length) {
            const pick = fresh.sort((a, b) => a.floor - b.floor)[0];
            roomsEnteredThisRun.add(pick.name);
            await enterHubDoor(H.g, pick);
            await waitForSnap(H.g, s => s.phase === 'room' && s.tpltId !== 201000000, 35000);
            continue;
          }
          log(`farm-only 完成，共清 ${roomsClearedThisRun} 间`);
          return { passed: false, farmDone: true, roomsCleared: roomsClearedThisRun };
        }

        // 去第 13 层塔主（串行确认到达）
        if (Date.now() - lastBossTeleportTs > 15000) {
          lastBossTeleportTs = Date.now();
          log(`前往塔主挑战（技能槽 ${filledSlots}/5，本局已清 ${roomsClearedThisRun} 间）...`);
          const tp = await teleportToBoss(H.g).catch(() => ({ ok: false }));
          let wB = await waitForSnap(H.g, s => s.phase === 'hub' && s.screenIdx === 13 && s.bosses && s.bosses.length > 0, 12000);
          if (!wB.ok) {
            await H.g.ev(`gameHandler.emit('event_sacred_quick_to_ground', 13);1`).catch(() => {});
            wB = await waitForSnap(H.g, s => s.phase === 'hub' && s.screenIdx === 13, 15000);
          }
          inBossFight = wB.ok;
          await sleep(1500);
        }
      }

      // 内层循环结束
      H.forceFreshNext = needFreshNext || true;
      log(`本局结束：奖励等级 rewardId=${curRewardId}（第 ${attempt}/${levelTries} 次），本局清房 ${roomsClearedThisRun} 间，bossStall=${bossStallCount}`);
      if (!overallPassed && opts.farmOnly) { H.g.close(); return { passed: false, roomsCleared: roomsClearedThisRun }; }
    }

    // 计划档位模式：依次切换 (rewardId, challengeId) 档位重开；计划耗尽后若开启 downgrade 继续降奖励档
    if (planList && planActive) {
      if (planIdx < planList.length - 1) {
        planIdx++;
        H.forceFreshNext = true;
        log(`当前计划档位未通关，切换下一档位：奖励 rewardId=${planList[planIdx].rewardId}，挑战模式 ${planList[planIdx].mode}，清档重新挑战`);
        continue;
      }
      if (opts.downgrade && curRewardId > 1) {
        planActive = false;
        log('计划档位均已尝试未通关，按授权转入奖励档自动降级重试');
      } else {
        log('所有计划档位均已尝试仍未通关，脚本结束。');
        break;
      }
    }

    // 当前奖励等级尝试次数耗尽，未开启降级则结束，否则降 rewardId
    if (!opts.downgrade) {
      log(`未开启降级，rewardId=${curRewardId} 尝试 ${opts.triesPerLevel} 次未通关，脚本结束。`);
      break;
    }
    if (curRewardId > 1) {
      const nextId = curRewardId - 1;
      curRewardId = nextId;
      H.forceFreshNext = true;
      const rwLv = await H.g.ev(`(() => { const r = dataApi.sacredTowerRewardLevel.findById(${nextId}); return r && r.level; })()`).catch(() => nextId);
      log(`按授权降级奖励等级至 ${rwLv}级 (rewardId=${nextId})，清档重新挑战`);
      await startCleanRun(H, curRewardId, curMode);
      continue;
    } else {
      log(`已降到最低的 80 级奖励等级仍未通关，脚本结束。`);
      break;
    }
  }

  H.g.close();
  return { passed: overallPassed };
}

async function main() {
  if (ARG.includes('--auto')) {
    const lvArg = getArgNum('--level', 0);
    const planStr = ARG.includes('--plan') ? ARG[ARG.indexOf('--plan') + 1] : null;
    const plan = planStr ? planStr.split(',').map(s => { const a = s.split(':').map(Number); return a.length === 2 && a[0] > 0 && a[1] >= 1 && a[1] <= 5 ? { rewardId: a[0], mode: a[1] } : null; }).filter(Boolean) : null;
    await autoRun({
      maxRooms: getArgNum('--max-rooms', 12),
      level: lvArg || undefined,
      rewardId: lvArg ? Math.max(1, Math.round((lvArg - 80) / 10) + 1) : getArgNum('--reward-id', 0) || null,
      mode: getArgNum('--mode', 0) || (plan && plan.length ? plan[0].mode : null),
      plan,
      triesPerLevel: getArgNum('--tries', 2),
      firstTries: getArgNum('--first-tries', 0) || null,
      maxBossEngagements: getArgNum('--boss-tries', 3),
      resumeOnly: ARG.includes('--resume'),
      farmOnly: ARG.includes('--farm-only'),
      bossOnly: ARG.includes('--boss-only'),
      downgrade: !ARG.includes('--no-downgrade'),
      verboseStatus: ARG.includes('--verbose'),
    });
    process.exit(0);
  }
  const g = await GameSession.connect();
  try {
    if (ARG.includes('--status')) {
      await g.ev(`window.SacredTowerManager && !SacredTowerManager.getSacredTowerData() ? new Promise(r => SacredTowerManager.getSacredTowerInfo(() => r(1), () => r(0))) : 1`).catch(() => {});
      console.log(JSON.stringify(await g.ev(SNAPSHOT_EXPR), null, 1));
    } else if (ARG.includes('--reset')) {
      log('重置结果', JSON.stringify(await resetProgress(g)));
    } else if (ARG.includes('--difficulty')) {
      log('奖励等级设置结果', JSON.stringify(await setDifficulty(g, getArgNum('--difficulty', 3))));
    } else if (ARG.includes('--mode')) {
      log('挑战模式设置结果', JSON.stringify(await setChallengeId(g, getArgNum('--mode', 5))));
    } else if (ARG.includes('--start')) {
      log('开局结果', JSON.stringify(await startFromOutside(g)));
    } else {
      log('用法：--status | --auto [--max-rooms N] [--tries N] [--level 100] [--mode 5] [--no-downgrade] [--farm-only] [--boss-only] | --reset | --difficulty N(rewardId) | --mode N | --start');
    }
  } finally { g.close(); }
}

main().catch(e => { console.error('[fatal]', e); process.exit(1); });
