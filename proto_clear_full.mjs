// 协议直通·完整版：node proto_clear_full.mjs <stageId>
// 流程：checkCopyParam → enterSingleCopyNew(取 seed + drops 表) → 遍历 drops 表逐条 catchItem(pickupItem_098571c6)
//       → 套模板改 seed/finalSeed/ppppm → 重算 md5 = hex_md5(encodeURIComponent("q61D6NQhBO6rkWs157xT"+seed+JSON.stringify(params)))
//       → gameSettle(completeSinglePlayerCopy_a8f73231) → gameExit(leaveCopy_b8caa6fa)
// 无 drops 表的副本（如西行幻境 1010）自动跳过拾取阶段。两次调用之间至少间隔 12s，避免 500 请求频繁。
import fs from 'node:fs';
const stageId = Number(process.argv[2]);
if (!stageId) { console.error('usage: node proto_clear_full.mjs <stageId>'); process.exit(1); }
const PORT = Number(process.env.HL_PORT || 9337);
const tplParams = JSON.stringify(JSON.parse(fs.readFileSync(new URL('./proto_settle_tpl.json', import.meta.url), 'utf8')).params);

const expr = `
new Promise(resolve => {
  const out = { stageId: ${stageId} }; let done = false;
  const fin = () => { if (!done) { done = true; resolve(JSON.stringify(out)); } };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  (async () => {
    try {
      const p = { stageId: ${stageId}, params: { quicklyFight: true } };
      MUtil.checkCopyParam(p);
      const tips = [];
      const origTip = socketManager.floatTip;
      socketManager.floatTip = function (m) { tips.push(String(m)); return origTip.call(socketManager, m); };
      const t = await new Promise((res, rej) => copyHandler.enterSingleCopyNew(p, res, rej));
      out.enterCode = t && t.code; out.seed = t && t.seed;
      if (!t || !t.seed) { out.tips = tips; return fin(); }
      // --- 1) 按 enter 响应 drops 表逐条拾取 ---
      const drops = t.drops || {};
      const plan = [];
      for (const dropKey of Object.keys(drops)) {
        const box = drops[dropKey] || {};
        for (const keyId of Object.keys(box)) {
          const groups = box[keyId] || [];
          for (let index = 0; index < groups.length; index++) {
            for (const it of (groups[index] || [])) plan.push({ dropKey, keyId, index, itemId: it[0], num: it[1] });
          }
        }
      }
      out.planN = plan.length;
      const results = { ok: 0, fail: 0, fails: [], items: {} };
      await sleep(400);
      for (const e of plan) {
        const r = await new Promise(res => {
          let settled = false;
          copyHandler.catchItem(e.itemId, e.num, { keyId: e.keyId, index: e.index, dropKey: e.dropKey }, function (ok) {
            if (settled) return; settled = true;
            res({ ok: true, code: ok && ok.code, items: ok && ok.drops && ok.drops.items, err: ok && ok.error });
          }, function (err) { if (settled) return; settled = true; res({ ok: false, err }); });
          setTimeout(() => { if (!settled) { settled = true; res({ timeout: true }); } }, 5000);
        });
        if (r.ok && r.code === 200) {
          results.ok++;
          for (const x of (r.items || [])) { const k = (x.itemType || 'item') + ':' + x.id; results.items[k] = (results.items[k] || 0) + (x.count || 1); }
        } else {
          results.fail++;
          if (results.fails.length < 6) results.fails.push(JSON.stringify({ e, r }).slice(0, 200));
        }
        await sleep(110);
      }
      out.pick = results;
      await sleep(700);
      // --- 2) 结算 ---
      const e = ${tplParams};
      e.seed = t.seed; e.finalSeed = Math.floor(Math.random() * 1e9); e.ppppm = p.params.ppppm;
      if (${stageId} !== 990101) e.stageIdRecoverys = undefined;
      const md5 = hex_md5(encodeURIComponent("q61D6NQhBO6rkWs157xT" + t.seed + JSON.stringify(e)));
      const s = await new Promise(res => {
        copyHandler.gameSettle({ evaluate: 1, md5: md5, params: e }, function (ok) { res({ ok: true, resp: ok }); }, function (err) { res({ ok: false, err }); });
        setTimeout(() => res({ timeout: true }), 8000);
      });
      if (s.ok && s.resp) {
        const r0 = s.resp;
        out.settleCode = r0.code;
        out.allPick = JSON.stringify(r0.allPickItems || {}).slice(0, 500);
        out.dropsItems = JSON.stringify((r0.drops && r0.drops.items) || []).slice(0, 500);
        out.initDrops = JSON.stringify(r0.initDrops || []).slice(0, 400);
        out.otherData = JSON.stringify(r0.otherData || null).slice(0, 300);
        out.hist = r0.copyHistory && r0.copyHistory['${stageId}'] ? r0.copyHistory['${stageId}'].num : null;
        out.lim = r0.sundries ? JSON.stringify(Object.fromEntries(Object.entries(r0.sundries).filter(([k]) => /Limit$/.test(k)))) : null;
      } else { out.settleRaw = JSON.stringify(s).slice(0, 400); }
      await sleep(900);
      // --- 3) 退出副本，清「正在战斗中」状态 ---
      copyHandler.gameExit(function () { out.exit = true; fin(); }, {});
      setTimeout(fin, 3000);
    } catch (err) { out.throw = String(err); fin(); }
  })();
  setTimeout(() => { out.timeout = true; fin(); }, 60000);
})
`;
const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const tgt = list.find(x => x.type === 'iframe' && x.url.includes('client-zmxyol'));
if (!tgt) { console.error('NO_GAME_IFRAME'); process.exit(2); }
const ws = new WebSocket(tgt.webSocketDebuggerUrl);
await new Promise(r => { ws.onopen = r; });
const r = await new Promise(res => {
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id === 1) res(m.result); };
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true, awaitPromise: true } }));
});
ws.close();
console.log(String(r?.result?.value || r?.exceptionDetails?.text || ''));
