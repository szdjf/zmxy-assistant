/* 由 build_ext.mjs 自动生成，请勿手改（改规则请改 linglong_v2.mjs 后重新 node build_ext.mjs） */
(function () {
  if (window.__ZM_ENGINE__ && window.__ZM_ENGINE__.version === "0.5.11") return;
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
      try { return Promise.resolve(new Function('return (' + expr + '\n);')()); }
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
  const PROTO_SETTLE_TPL = {"gateWayName":"出口","stageLabel":[4,6,18,19,20],"uidDamages":{"1430334983|4399|10":777565},"recordSerCalcNeedData":{"catchFullRecord":{}},"settleTime":186,"mUidDieCounts":{},"beKill":"boss","settleScreen":3,"frames":[[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[1,["{\"_id\":\"4KN5PRiDXN\",\"type\":53,\"param1\":9,\"param2\":{\"entityId\":\"Gm9eFnWm9\",\"lv\":109,\"exp\":382149,\"nextLvExp\":451000}}","{\"_id\":\"4KN5PRiDXN\",\"type\":53,\"param1\":10,\"param2\":{\"entityId\":\"GNhNdookR\",\"lv\":126,\"exp\":717487,\"nextLvExp\":758000}}"]],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[1,["{\"_id\":\"4KN5PRiDXN\",\"type\":53,\"param1\":9,\"param2\":{\"entityId\":\"Gm9eFnWm9\",\"lv\":109,\"exp\":382538,\"nextLvExp\":451000}}","{\"_id\":\"4KN5PRiDXN\",\"type\":53,\"param1\":10,\"param2\":{\"entityId\":\"GNhNdookR\",\"lv\":126,\"exp\":717876,\"nextLvExp\":758000}}"]],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[1,["{\"_id\":\"4KN5PRiDXN\",\"type\":53,\"param1\":9,\"param2\":{\"entityId\":\"Gm9eFnWm9\",\"lv\":109,\"exp\":382927,\"nextLvExp\":451000}}","{\"_id\":\"4KN5PRiDXN\",\"type\":53,\"param1\":10,\"param2\":{\"entityId\":\"GNhNdookR\",\"lv\":126,\"exp\":718265,\"nextLvExp\":758000}}"]],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[],[]],"finalSeed":451565,"dealFrameCount":5601,"crossScreen":99,"recordSeed":0,"seed":489195,"isCheat":false,"killTime":101,"hpPer":0.9999745161249219,"ppppm":"56148bef8eb0dc5f3cda2554578e4cc9e410b693f651bf4132327e0272edbe82"};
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
    const isDanqi = (id) => /^18[12]d{6}$/.test(String(id));
    const isDanyuan = (id) => /^1701d{5}$/.test(String(id));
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
      extra = await localG.ev(`(() => {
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
      })()`);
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
      ver: "0.5.11",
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

  window.__ZM_ENGINE__ = { version: "0.5.11", start, stop, pause, resume, getStatusSnapshot, modules: MODULE_CATALOG };
  emit('ready', { version: "0.5.11" });
  console.log('[ZM-LL] 副本速通插件引擎已就绪 version=' + "0.5.11");
})();
