import fs from "node:fs";

const PORT = Number(process.env.HL_PORT || 9336);
const exprFile = process.argv[2];
const expr = exprFile ? fs.readFileSync(exprFile, "utf8") : fs.readFileSync(0, "utf8");

const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const g = list.find(x => x.type === "iframe" && (x.url || "").includes("client-zmxyol"));
if (!g) { console.error("NO_GAME_IFRAME"); process.exit(2); }
const ws = new WebSocket(g.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0; const p = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && p.has(m.id)) { p.get(m.id)(m); p.delete(m.id); } };
const send = (method, params = {}) => new Promise((res, rej) => {
  const i = ++id;
  const timer = setTimeout(() => { if (p.has(i)) { p.delete(i); rej(new Error("timeout")); } }, 45000);
  p.set(i, m => { clearTimeout(timer); res(m); });
  ws.send(JSON.stringify({ id: i, method, params }));
});
const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
if (r.result?.exceptionDetails) {
  console.log("EVAL_ERR:", r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
} else {
  console.log(JSON.stringify(r.result?.result?.value, null, 1));
}
ws.close();
process.exit(0);
