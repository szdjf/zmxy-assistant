// 控制面板逻辑：配置保存、指令下发、实时状态与日志渲染
(() => {
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  if (params.get('big')) document.body.classList.add('big');

  const DEFAULT_CFG = { rewardId: 3, mode: 1, maxRooms: 14, triesPerLevel: 6, maxBossEngagements: 6, planStr: '3:1', downgrade: true, startStage: '', maxStages: 30, stageTimeout: 240, backLimit: 3, fallbackBack: true, afStage: '', afNum: 1, afTickets: 0, sweepStage: '', sweepTimes: 1, sweepTickets: 0, donateTimes: 1, paTimes: 0, paGrade: true, arTimes: 0, arGrade: true, cfStage: '', cfCount: 1, cfTimeout: 120, protoStage: '', rogueStage: '1010', rogueMaxStages: 24, comboIds: ['sign_calendar', 'sign_week', 'active_box', 'indulgence_free', 'god_free', 'mail_claim'] };
  let cfg = { ...DEFAULT_CFG };
  let botStatus = null;
  let botState = { state: 'idle' };

  function toast(msg, kind) {
    const el = $('toast');
    el.textContent = msg || '';
    el.className = 'toast' + (kind ? ' ' + kind : '');
  }

  function routeCmd(action, extra) {
    return chrome.runtime.sendMessage({ type: 'ROUTE_CMD', action, ...(extra || {}) });
  }

  // ---------- 配置读写 ----------
  function readForm() {
    return {
      rewardId: Number($('selReward').value) || 3,
      mode: Number($('selMode').value) || 1,
      maxRooms: Math.max(1, Number($('inpMaxRooms').value) || 14),
      triesPerLevel: Math.max(1, Number($('inpTries').value) || 6),
      maxBossEngagements: Math.max(1, Number($('inpBossTries').value) || 6),
      planStr: ($('inpPlan').value || '').trim(),
      downgrade: $('chkDowngrade').checked,
      startStage: ($('inpStartStage').value || '').trim(),
      maxStages: Math.max(1, Number($('inpMaxStages').value) || 30),
      stageTimeout: Math.max(60, Number($('inpStageTimeout').value) || 240),
      backLimit: Math.max(0, Number($('inpBackLimit').value) || 3),
      fallbackBack: $('chkFallbackBack').checked,
      afStage: ($('inpAfStage').value || '').trim(),
      afNum: Math.max(1, Math.min(20, Number($('inpAfNum').value) || 1)),
      afTickets: Math.max(0, Number($('inpAfTickets').value) || 0),
      sweepStage: ($('inpSweepStage').value || '').trim(),
      sweepTimes: Math.max(1, Math.min(100, Number($('inpSweepTimes').value) || 1)),
      sweepTickets: Math.max(0, Number($('inpSweepTickets').value) || 0),
      donateTimes: Math.max(1, Math.min(5, Number($('inpDonateTimes').value) || 1)),
      paTimes: Math.max(0, Math.min(20, Number($('inpPaTimes').value) || 0)),
      paGrade: $('chkPaGrade').checked,
      arTimes: Math.max(0, Math.min(20, Number($('inpArTimes').value) || 0)),
      arGrade: $('chkArGrade').checked,
      cfStage: ($('inpCfStage').value || '').trim(),
      cfCount: Math.max(1, Math.min(20, Number($('inpCfCount').value) || 1)),
      cfTimeout: Math.max(30, Math.min(600, Number($('inpCfTimeout').value) || 120)),
      protoStage: ($('inpProtoStage').value || '').trim(),
      rogueStage: ($('inpRogueStage').value || '').trim(),
      rogueMaxStages: Math.max(1, Math.min(30, Number($('inpRogueMaxStages').value) || 24)),
      comboIds: Array.from(document.querySelectorAll('.combo-item:checked')).map(x => x.value),
    };
  }
  function applyForm(c) {
    $('selReward').value = String(c.rewardId || 3);
    $('selMode').value = String(c.mode || 1);
    $('inpMaxRooms').value = c.maxRooms || 14;
    $('inpTries').value = c.triesPerLevel || 6;
    $('inpBossTries').value = c.maxBossEngagements || 6;
    $('inpPlan').value = c.planStr != null ? c.planStr : '3:1';
    $('chkDowngrade').checked = c.downgrade !== false;
    $('inpStartStage').value = c.startStage != null ? c.startStage : '';
    $('inpMaxStages').value = c.maxStages || 30;
    $('inpStageTimeout').value = c.stageTimeout || 240;
    $('inpBackLimit').value = c.backLimit != null ? c.backLimit : 3;
    $('chkFallbackBack').checked = c.fallbackBack !== false;
    $('inpAfStage').value = c.afStage != null ? c.afStage : '';
    $('inpAfNum').value = c.afNum || 1;
    $('inpAfTickets').value = c.afTickets != null ? c.afTickets : 0;
    $('inpSweepStage').value = c.sweepStage != null ? c.sweepStage : '';
    $('inpSweepTimes').value = c.sweepTimes || 1;
    $('inpSweepTickets').value = c.sweepTickets != null ? c.sweepTickets : 0;
    $('inpDonateTimes').value = c.donateTimes || 1;
    $('inpPaTimes').value = c.paTimes != null ? c.paTimes : 0;
    $('chkPaGrade').checked = c.paGrade !== false;
    $('inpArTimes').value = c.arTimes != null ? c.arTimes : 0;
    $('chkArGrade').checked = c.arGrade !== false;
    $('inpCfStage').value = c.cfStage != null ? c.cfStage : '';
    $('inpCfCount').value = c.cfCount || 1;
    $('inpCfTimeout').value = c.cfTimeout || 120;
    $('inpProtoStage').value = c.protoStage != null ? c.protoStage : '';
    $('inpRogueStage').value = c.rogueStage != null ? c.rogueStage : '1010';
    $('inpRogueMaxStages').value = c.rogueMaxStages || 24;
    const cids = Array.isArray(c.comboIds) ? c.comboIds : DEFAULT_CFG.comboIds;
    document.querySelectorAll('.combo-item').forEach(x => { x.checked = cids.indexOf(x.value) >= 0; });
    syncModuleCards();
  }
  function currentModule() {
    const r = document.querySelector('input[name="dungeon"]:checked');
    return r ? r.value : 'linglong';
  }
  function syncModuleCards() {
    const m = currentModule();
    $('cardMainline').style.display = (m === 'mainline') ? '' : 'none';
    $('cardAutoFight').style.display = (m === 'auto_fight_fast') ? '' : 'none';
    $('cardSweep').style.display = (m === 'mainline_sweep') ? '' : 'none';
    $('cardDonate').style.display = (m === 'league_donate') ? '' : 'none';
    $('cardPetArena').style.display = (m === 'pet_arena') ? '' : 'none';
    $('cardArena').style.display = (m === 'arena') ? '' : 'none';
    $('cardCopyFight').style.display = (m === 'copy_fight') ? '' : 'none';
    $('cardLinglong').style.display = (m === 'linglong') ? '' : 'none';
    $('cardCombo').style.display = (m === 'daily_combo') ? '' : 'none';
    $('cardProto').style.display = (m === 'proto_clear') ? '' : 'none';
    $('cardRogue').style.display = (m === 'rogue_clear') ? '' : 'none';
  }
  function saveForm() {
    cfg = readForm();
    chrome.storage.local.set({ llConfig: cfg });
  }
  function parsePlan(planStr) {
    return String(planStr || '').split(',').map(s => s.trim()).filter(Boolean).map(s => {
      const a = s.split(':').map(Number);
      if (a.length === 2 && a[0] >= 1 && a[0] <= 5 && a[1] >= 1 && a[1] <= 5) return { rewardId: a[0], mode: a[1] };
      return null;
    }).filter(Boolean);
  }

  // ---------- 渲染状态 ----------
  const PHASE_TEXT = { hub: '主塔枢纽', room: '房间内', loading_or_ui: '主城 / 界面', no_scene: '场景加载中', err: '读取异常' };
  function fmtNum(n) { return n == null ? '—' : Number(n).toLocaleString('en-US'); }

  function renderState() {
    const st = botState.state || 'idle';
    const pill = $('statePill');
    if (st === 'running') { pill.textContent = '运行中'; pill.className = 'pill pill-run'; }
    else if (st === 'paused') { pill.textContent = '已暂停'; pill.className = 'pill pill-pause'; }
    else if (st === 'reloading') { pill.textContent = '重载自愈中'; pill.className = 'pill pill-pause'; }
    else if (st === 'stopping') { pill.textContent = '停止中'; pill.className = 'pill pill-pause'; }
    else { pill.textContent = '未运行'; pill.className = 'pill pill-idle'; }

    const running = st === 'running' || st === 'paused';
    $('btnStart').disabled = running;
    $('btnStop').disabled = !running && st !== 'stopping';
    $('btnPause').disabled = !running;
    $('btnPause').textContent = st === 'paused' ? '▶ 继续' : '⏸ 暂停';
  }

  function renderStatus(s) {
    botStatus = s;
    if (s && s.engineState && (!botState || botState.state !== s.engineState)) {
      botState = { state: s.engineState };
      renderState();
    }
    const conn = $('connPill');
    const snap = s && s.snap;
    const connected = !!(snap && !snap.error && snap.phase && snap.phase !== 'no_scene');
    conn.textContent = connected ? '游戏已连接' : '未连接游戏';
    conn.className = 'pill ' + (connected ? 'pill-ok' : 'pill-off');
    if (!snap) return;

    const ex = s.extra || {};
    $('stFreeLeft').textContent = ex.freeLeft == null ? '—' : `${ex.freeLeft}`;
    const keys = ex.completeLog ? Object.keys(ex.completeLog) : [];
    $('stComplete').textContent = keys.length ? keys.map(k => ({ '1': '80级', '2': '90级', '3': '100级', '4': '110级', '5': '120级' }[k] || ('档' + k))).join('、') : '暂无';
    $('stPhase').textContent = PHASE_TEXT[snap.phase] || snap.phase || '—';
    $('stFloor').textContent = (snap.screenIdx != null ? `第${snap.screenIdx}屏` : '—') + ' / 门 ' + (snap.finishCount != null ? snap.finishCount : '—');

    const hp = snap.hp, maxHp = snap.maxHp;
    $('stHp').textContent = hp != null ? `${fmtNum(hp)} / ${fmtNum(maxHp)}` : '—';
    $('stMp').textContent = snap.mp != null ? fmtNum(snap.mp) : '—';
    $('barHp').style.width = (hp != null && maxHp ? Math.max(0, Math.min(100, hp / maxHp * 100)) : 0) + '%';

    const bosses = snap.bosses || [];
    if (bosses.length) {
      const b = bosses[0];
      const pct = b.maxHp ? Math.max(0, Math.min(100, b.hp / b.maxHp * 100)) : 0;
      $('barBoss').style.width = pct + '%';
      $('stBossName').textContent = `${b.name || '塔主'} · ${fmtNum(b.hp)} / ${fmtNum(b.maxHp)}（${pct.toFixed(1)}%）`;
    } else {
      $('barBoss').style.width = '0%';
      $('stBossName').textContent = snap.exitOpen ? '塔主已击败，「出口」门已开启' : '当前无塔主目标';
    }

    const names = (ex.skillNames && ex.skillNames.length ? ex.skillNames : (snap.skillIds || [])).filter(Boolean);
    $('stSkills').textContent = names.length ? names.join(' / ') : '—';
  }

  function renderLogs(logs) {
    const box = $('logBox');
    const arr = Array.isArray(logs) ? logs : [];
    const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    box.textContent = arr.length ? arr.join('\n') : '暂无日志（点击「开始自动通关」后这里会实时滚动）';
    if (nearBottom) box.scrollTop = box.scrollHeight;
  }

  // ---------- 事件绑定 ----------
  function bind() {
    ['selReward', 'selMode', 'inpMaxRooms', 'inpTries', 'inpBossTries', 'inpPlan', 'chkDowngrade',
     'inpStartStage', 'inpMaxStages', 'inpStageTimeout', 'inpBackLimit', 'chkFallbackBack',
     'inpAfStage', 'inpAfNum', 'inpAfTickets', 'inpSweepStage', 'inpSweepTimes', 'inpSweepTickets', 'inpDonateTimes', 'inpPaTimes', 'chkPaGrade', 'inpArTimes', 'chkArGrade', 'inpCfStage', 'inpCfCount', 'inpCfTimeout', 'inpProtoStage', 'inpRogueStage', 'inpRogueMaxStages'].forEach(id => {
      $(id).addEventListener('change', saveForm);
      if ($(id).tagName === 'INPUT' && $(id).type !== 'checkbox') $(id).addEventListener('input', saveForm);
    });
    document.querySelectorAll('.combo-item').forEach(x => { x.addEventListener('change', saveForm); });

    $('btnStart').addEventListener('click', async () => {
      saveForm();
      const moduleId = currentModule();
      let opts = {};
      let label = '';
      if (moduleId === 'mainline') {
        opts = {
          startStage: ($('inpStartStage').value || '').trim() ? Number($('inpStartStage').value) : null,
          maxStages: cfg.maxStages,
          stageTimeout: cfg.stageTimeout * 1000,
          fallbackBack: cfg.fallbackBack,
        };
        label = '主线自动推关（起始 ' + (($('inpStartStage').value || '').trim() || '当前进度关') + '，连刷 ' + cfg.maxStages + ' 关）';
      } else if (moduleId === 'auto_fight_fast') {
        opts = {
          stageId: cfg.afStage ? Number(cfg.afStage) : null,
          num: cfg.afNum,
          maxTickets: cfg.afTickets,
        };
        label = '自动战斗快速加速（' + (cfg.afStage || '当前进度关') + ' · ' + cfg.afNum + ' 场 · 券上限 ' + cfg.afTickets + '）';
      } else if (moduleId === 'mainline_sweep') {
        opts = { stageId: cfg.sweepStage ? Number(cfg.sweepStage) : null, times: cfg.sweepTimes, maxTickets: cfg.sweepTickets };
        label = '关卡速通（' + (cfg.sweepStage || '当前可扫进度关') + ' · ' + cfg.sweepTimes + ' 次 · 券上限 ' + cfg.sweepTickets + '）';
      } else if (moduleId === 'league_donate') {
        opts = { maxTimes: cfg.donateTimes };
        label = '联盟灵魂捐献（最多 ' + cfg.donateTimes + ' 次，仅灵魂档）';
      } else if (moduleId === 'pet_arena') {
        opts = { times: cfg.paTimes, claimReward: cfg.paGrade };
        label = '斗宠快速推演（' + (cfg.paTimes > 0 ? '最多 ' + cfg.paTimes + ' 场' : '打满剩余奖励次数') + (cfg.paGrade ? ' + 领段位奖励' : '') + '）';
      } else if (moduleId === 'copy_fight') {
        opts = { stageId: cfg.cfStage ? Number(cfg.cfStage) : null, maxCount: cfg.cfCount, stageTimeout: cfg.cfTimeout * 1000 };
        label = '副本自动清关（' + (cfg.cfStage || '当前战斗') + ' · ' + cfg.cfCount + ' 次）';
      } else if (moduleId === 'arena') {
        opts = { times: cfg.arTimes, claimReward: cfg.arGrade };
        label = '仙位竞技快速推演（' + (cfg.arTimes > 0 ? '最多 ' + cfg.arTimes + ' 场' : '打满剩余奖励次数') + (cfg.arGrade ? ' + 领段位奖励' : '') + '）';
      } else if (moduleId === 'mail_claim') {
        opts = {};
        label = '邮件附件一键领取';
      } else if (moduleId === 'sign_calendar') {
        opts = {}; label = '日历签到';
      } else if (moduleId === 'sign_week') {
        opts = {}; label = '周签到';
      } else if (moduleId === 'active_box') {
        opts = {}; label = '活跃度宝箱';
      } else if (moduleId === 'indulgence_free') {
        opts = {}; label = '每日免费礼包';
      } else if (moduleId === 'god_free') {
        opts = {}; label = '诸神平台每日免费礼';
      } else if (moduleId === 'daily_combo') {
        if (!cfg.comboIds.length) { toast('请至少勾选一个日常模块', 'err'); return; }
        opts = { ids: cfg.comboIds.slice() };
        label = '日常组合（' + cfg.comboIds.length + ' 项：' + cfg.comboIds.join(' → ') + '）';
      } else if (moduleId === 'proto_clear') {
        if (!cfg.protoStage) { toast('请填写关卡 ID（如 991201）', 'err'); return; }
        opts = { stageId: Number(cfg.protoStage) };
        label = '协议直通副本 ' + cfg.protoStage;
      } else if (moduleId === 'rogue_clear') {
        opts = { stageId: Number(cfg.rogueStage) || 1010, maxStages: cfg.rogueMaxStages || 24 };
        label = '西行幻境协议通关 ' + opts.stageId + '（逐关拾取丹气/丹元）';
      } else if (moduleId === 'wanted') {
        opts = { maxTimes: 3 };
        label = '悬赏任务协议（最多 3 单，零消耗）';
      } else {
        const plan = parsePlan(cfg.planStr);
        opts = {
          rewardId: cfg.rewardId,
          mode: cfg.mode,
          maxRooms: cfg.maxRooms,
          triesPerLevel: cfg.triesPerLevel,
          maxBossEngagements: cfg.maxBossEngagements,
          plan: plan.length > 1 ? plan : null,
          downgrade: cfg.downgrade,
        };
        label = '玲珑宝塔 ' + (plan.length > 1 ? plan.map(p => `${p.rewardId}:${p.mode}`).join(' → ') : `${cfg.rewardId}:${cfg.mode}` + (cfg.downgrade ? '(自动降档保护)' : ''));
      }
      toast('正在向游戏发送启动指令...');
      const res = await routeCmd('start', { moduleId, opts });
      if (res && res.ok) {
        toast('已启动：' + label, 'ok');
      } else {
        toast('启动失败：' + ((res && res.msg) || '未知原因'), 'err');
      }
    });

    $('btnPause').addEventListener('click', async () => {
      const st = (botState && botState.state) || 'idle';
      const res = await routeCmd(st === 'paused' ? 'resume' : 'pause');
      if (res && !res.ok) toast(res.msg || '操作失败', 'err'); else toast(res && res.msg || '', 'ok');
    });

    $('btnStop').addEventListener('click', async () => {
      const res = await routeCmd('stop');
      toast((res && res.msg) || '已发送停止指令', res && res.ok ? 'ok' : 'err');
    });

    $('btnOpenPanel').addEventListener('click', async () => {
      const res = await routeCmd('openPanel');
      toast((res && (res.msg || (res.ok ? '已请求打开面板' : ''))) || '已发送', res && res.ok ? 'ok' : 'err');
    });

    $('btnBig').addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'OPEN_BIG_PANEL' });
    });

    $('btnClearLog').addEventListener('click', () => {
      chrome.storage.local.set({ botLogs: [] }).then(() => renderLogs([]));
    });

    document.querySelectorAll('input[name="dungeon"]').forEach(r => {
      r.addEventListener('change', () => {
        document.querySelectorAll('.dungeon').forEach(d => d.classList.toggle('active', d.querySelector('input').checked));
        syncModuleCards();
      });
    });
  }

  // ---------- 初始化 ----------
  async function init() {
    bind();
    const store = await chrome.storage.local.get(['llConfig', 'botStatus', 'botLogs', 'botState', 'botAutoResume']);
    if (store.llConfig) { cfg = { ...DEFAULT_CFG, ...store.llConfig }; applyForm(cfg); }
    if (store.botState) botState = store.botState;
    renderState();
    if (store.botStatus) renderStatus(store.botStatus);
    renderLogs(store.botLogs || []);

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.botStatus) renderStatus(changes.botStatus.newValue);
      if (changes.botLogs) renderLogs(changes.botLogs.newValue);
      if (changes.botState) { botState = changes.botState.newValue || { state: 'idle' }; renderState(); }
    });

    // 主动探测一次游戏连接 + 请求一次最新状态
    routeCmd('discover').then(r => {
      if (r && r.ok && r.frames && r.frames.length) {
        $('connPill').textContent = '游戏已连接';
        $('connPill').className = 'pill pill-ok';
        routeCmd('status').then(res => { if (res && res.ts) renderStatus(res); }).catch(() => {});
      }
    }).catch(() => {});

    if (document.body.classList.contains('big')) {
      setInterval(() => { routeCmd('status').then(res => { if (res && res.ts) renderStatus(res); }).catch(() => {}); }, 2000);
    }
  }

  init();
})();
