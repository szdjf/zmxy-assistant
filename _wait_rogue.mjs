// 等待西行幻境次数刷新（rogueLikeLimit>=3）后在 9337 无头实例里跑一次 rogue_clear，并把全过程写入 _rogue_run_result.json
import fs from "node:fs";

const PORT = 9337;
const OUT = "_rogue_run_result.json";
const logLines = [];
const log = (...a) => {
  const line = new Date().toLocaleString("zh-CN", { hour12: false }) + " " + a.join(" ");
  logLines.push(line);
  try { fs.writeFileSync(OUT, JSON.stringify({ state: "running", lines: logLines }, null, 1)); } catch (e) {}
};

async function evalInGame(expr, timeoutMs = 60000) {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const g = list.find(x => x.type === "iframe" && (x.url || "").includes("client-zmxyol"));
  if (!g) throw new Error("NO_GAME_IFRAME");
  const ws = new WebSocket(g.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const p = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && p.has(m.id)) { p.get(m.id)(m); p.delete(m.id); } };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const i = ++id;
    const timer = setTimeout(() => { if (p.has(i)) { p.delete(i); rej(new Error("timeout")); } }, timeoutMs);
    p.set(i, m => { clearTimeout(timer); res(m); });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  try {
    const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text || "EVAL_ERR");
    return r.result?.result?.value;
  } finally {
    try { ws.close(); } catch (e) {}
  }
}

// 先向服务端拉一次 sundries（剩余次数）再读本地丹气袋/丹元袋
const SNAP_EXPR = `new Promise(function(resolve){
  var done=false;
  var fin=function(){ if(done)return; done=true;
    try{
      var rec=dataMgr.curRecord;
      var dq=rec.danqiBag.items||[], dy=rec.danyuanBag.items||[];
      resolve(JSON.stringify({lim:rec.sundries.rogueLikeLimit, dqN:dq.length, dyN:dy.length,
        dq:dq.map(function(x){return {id:x.id,t:x.getTime};}),
        dy:dy.map(function(x){return {id:x.id,t:x.getTime};})}));
    }catch(e){ resolve(JSON.stringify({err:String(e)})); }
  };
  try{
    netHandler.getRecordInfo({key:'sundries', okCb:function(){ fin(); }, failCb:function(){ fin(); }});
  }catch(e){ fin(); }
  setTimeout(fin, 3000);
})`;

const RUN_EXPR = `new Promise(function(resolve){
  var logs=[];
  var done=false;
  var fin=function(o){ if(done)return; done=true; try{window.removeEventListener('message',h)}catch(e){}; resolve(JSON.stringify(o)); };
  var h=function(e){ if(e.data&&e.data.__zmExtEvt){ logs.push(e.data); if(e.data.__zmExtEvt==='ended'){ fin({version:window.__ZM_ENGINE__&&window.__ZM_ENGINE__.version, logs:logs, ended:e.data.data}); } } };
  window.addEventListener('message',h);
  var r=window.__ZM_ENGINE__.start('rogue_clear',{stageId:1010,maxStages:24});
  if(!r||!r.ok){ return fin({version:window.__ZM_ENGINE__&&window.__ZM_ENGINE__.version, startFailed:r, logs:logs}); }
  setTimeout(function(){ fin({timeout:true, logs:logs}); }, 300000);
})`;

const giveUpAt = new Date();
giveUpAt.setHours(0, 50, 0, 0); // 次日 00:50 仍未刷新则放弃
if (giveUpAt.getTime() < Date.now()) giveUpAt.setDate(giveUpAt.getDate() + 1);

log("watcher started, giveUpAt=" + giveUpAt.toLocaleString("zh-CN", { hour12: false }));
let snapBefore = null;
for (;;) {
  if (Date.now() > giveUpAt.getTime()) { log("give up: 等待超时仍未刷新"); break; }
  let snap = null;
  try { snap = JSON.parse(await evalInGame(SNAP_EXPR, 15000)); } catch (e) { log("poll err: " + (e && e.message)); }
  if (snap && !snap.err && Number(snap.lim) >= 3) {
    snapBefore = snap;
    log("limit refreshed: lim=" + snap.lim + " dqN=" + snap.dqN + " dyN=" + snap.dyN);
    break;
  }
  await new Promise(r => setTimeout(r, 15000));
}

if (snapBefore) {
  try {
    const raw = await evalInGame(RUN_EXPR, 320000);
    const run = JSON.parse(raw);
    log("module run finished: version=" + run.version + " ended=" + JSON.stringify(run.ended));
    if (run.logs) for (const ev of run.logs) { if (ev.__zmExtEvt === "log" && ev.data && ev.data.line) log("  " + ev.data.line); }
    await new Promise(r => setTimeout(r, 2500));
    const snapAfter = JSON.parse(await evalInGame(SNAP_EXPR, 15000));
    log("after: lim=" + snapAfter.lim + " dqN=" + snapAfter.dqN + " dyN=" + snapAfter.dyN);
    const key = x => String(x.t) + "|" + String(x.id);
    const beforeSet = new Set((snapBefore.dq || []).map(key));
    const beforeSet2 = new Set((snapBefore.dy || []).map(key));
    const dqNew = (snapAfter.dq || []).filter(x => !beforeSet.has(key(x)));
    const dyNew = (snapAfter.dy || []).filter(x => !beforeSet2.has(key(x)));
    log("NEW danqi: " + JSON.stringify(dqNew));
    log("NEW danyuan: " + JSON.stringify(dyNew));
    fs.writeFileSync(OUT, JSON.stringify({ state: "done", lines: logLines, before: snapBefore, after: snapAfter, danqiNew: dqNew, danyuanNew: dyNew, ended: run.ended }, null, 1));
  } catch (e) {
    log("run err: " + (e && e.message));
    fs.writeFileSync(OUT, JSON.stringify({ state: "error", lines: logLines, error: String((e && e.message) || e) }, null, 1));
  }
} else {
  fs.writeFileSync(OUT, JSON.stringify({ state: "timeout", lines: logLines }, null, 1));
}
