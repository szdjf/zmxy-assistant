// 完全隐藏地在后台运行一个 node 脚本（不产生任何控制台/终端窗口）。
// 用法: node _bg.mjs <logfile> <script.mjs> [args...]
// 说明: windowsHide:true 让子进程不分配控制台窗口，detached 让父进程立刻退出，输出重定向到 logfile。
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const [logfile, script, ...rest] = process.argv.slice(2);
if (!logfile || !script) { console.error('usage: node _bg.mjs <logfile> <script.mjs> [args...]'); process.exit(1); }
const out = fs.openSync(logfile, 'w');
const child = spawn(process.execPath, [script, ...rest], {
  detached: true,
  stdio: ['ignore', out, out],
  windowsHide: true,
  env: process.env,
  cwd: process.cwd(),
});
child.unref();
fs.writeFileSync(logfile + '.pid', String(child.pid));
console.log('BG_STARTED', child.pid, script, '->', logfile);
