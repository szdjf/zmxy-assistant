import fs from 'node:fs';
let html = fs.readFileSync('design/gemini_v2.html', 'utf8');
const stages = JSON.parse(fs.readFileSync('console_app/stages.json', 'utf8'));

function mustReplace(src, from, to, label) {
  if (!src.includes(from)) throw new Error('补丁目标未找到: ' + (label || from.slice(0, 60)));
  return src.replace(from, to);
}

// 只保留有清晰名称、适合协议通关的类型，并按中文分组
const KEEP = { '6': '噩梦', '1': '主线 · 普通', '2': '西行幻境', '4': '罗汉堂', '5': '宠物森林', '7': '悬赏 / 活动', '9': '兜率宫', '201': '玲珑宝塔' };
const catalog = {};
for (const [t, label] of Object.entries(KEEP)) {
  const items = (stages[t] || []).filter(x => x.name && !/测试|预留|未知地/.test(x.name) && /^\d+$/.test(String(x.id)) && (t !== '1' || (x.chapter && String(x.chapter).length > 0)));
  const seen = new Set();
  const uniq = items.filter(x => { if (seen.has(x.name)) return false; seen.add(x.name); return true; });
  if (uniq.length) catalog[label] = uniq.map(x => ({ id: x.id, name: x.name }));
}
const ordered = { '噩梦': catalog['噩梦'] || [] };
for (const k of Object.keys(catalog)) if (k !== '噩梦') ordered[k] = catalog[k];

// 1. 内联关卡表 + 下拉框样式 + 禁 MIUI 字体缩放
html = mustReplace(html, '<style>', `<style>
    html { -webkit-text-size-adjust: 100% !important; text-size-adjust: 100% !important; }
    .form-group, .params-body { width: 100% !important; box-sizing: border-box; }
    .form-group .form-label { flex-shrink: 0 !important; white-space: nowrap; }
    .form-group .form-label span { white-space: normal; }
    .form-control.select-stage { flex: 1 1 auto !important; width: auto !important; min-width: 120px; display: block !important; box-sizing: border-box; font-family: inherit; font-size: 14px; -webkit-appearance: none !important; appearance: none !important; background-color: #fff !important; color: #4A3A45 !important; background-image: linear-gradient(45deg, transparent 50%, #ff8fb1 50%), linear-gradient(135deg, #ff8fb1 50%, transparent 50%) !important; background-position: calc(100% - 18px) 50%, calc(100% - 13px) 50% !important; background-size: 5px 5px, 5px 5px !important; background-repeat: no-repeat !important; padding-right: 34px !important; }
`, 'style tag');

// 2. 注入关卡目录 + 单机原生桥（必须在演示模式判断之前定义）
html = mustReplace(html, '<script>', `<script>
    window.__ZM_STAGES__ = ${JSON.stringify(ordered)};
    window.__ZM_STAGE_LABELS__ = ${JSON.stringify(Object.keys(ordered))};
    if (window.ZMHost) {
      function zmCall(cmd, args) {
        try { return JSON.parse(window.ZMHost.call(cmd, JSON.stringify(args || {}))); }
        catch (e) { return { ok: false, error: String(e) }; }
      }
      window.__ZM_APP__ = {
        status: function(){ return Promise.resolve(zmCall('status')); },
        run: function(id, opts){ return Promise.resolve(zmCall('run', {id:id, opts:opts})); },
        stop: function(){ return Promise.resolve(zmCall('stop')); },
        pause: function(){ return Promise.resolve(zmCall('pause')); },
        resume: function(){ return Promise.resolve(zmCall('resume')); },
        logs: function(since){ return Promise.resolve(zmCall('logs', {since:since || 0})); },
        rawLogs: function(since){ return Promise.resolve(zmCall('rawlogs', {since:since || 0})); },
        clearLogs: function(){ return Promise.resolve(zmCall('clearlogs')); }
      };
    }
`, 'script tag');

html = html.replace('>执行器在线<', '>本机就绪<');

// 自检：不允许残留 stageId 的 text/number 输入定义（幻境等均已改为 stage 下拉）
const leftover = html.match(/\{\s*key:\s*'stageId'[^\n]*type:\s*'(text|number)'/g);
if (leftover) throw new Error('仍有填ID参数未改成下拉: ' + leftover.join(' | '));
for (const must of ['clearAllLogs', 'applyStageUnlocks', 'renderProgressUI', 'dismissRunResult', 'select-stage']) {
  if (!html.includes(must)) throw new Error('新功能缺失: ' + must);
}

fs.mkdirSync('android/assets', { recursive: true });
html = html.replaceAll('fonts/ZCOOLKuaiLe-Regular.ttf', 'zcool.ttf');
fs.writeFileSync('android/assets/index.html', html);
console.log('WROTE android/assets/index.html', html.length, 'chars; stages:', Object.entries(ordered).map(([k, v]) => k + ':' + v.length).join(', '));
