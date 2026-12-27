# 造梦无双 · 副本速通控制台（zmxy-assistant）

适用于 4399 网页版《造梦无双》的 Chrome / Edge 浏览器扩展（Manifest V3）。

不截图、不 OCR、不模拟鼠标键盘、不调用任何 AI 接口：扩展把规则引擎注入游戏 iframe 主世界，直接调用游戏自身的 Cocos 组件接口、`MUtil` 与 `netHandler` 原生协议完成任务。所有逻辑都在你自己的浏览器本地执行，没有第三方服务器，不上传账号、Cookie 或任何存档数据。

## 功能与资源消耗边界

「省时间」的前提是**不乱花你的券和充值货币**。各模块的真实消耗如下：

| 模块 | 实现方式 | 消耗边界 |
| --- | --- | --- |
| **玲珑宝塔**（`linglong`） | 原生房间导航 + 规则自动战斗 + 三选一技能优先级 + 结算重开；打不动时按奖励等级自动降级 | 只消耗每周免费次数；免费次数为 0 时**直接干净退出**，绝不自动购买次数，也不花重置货币 |
| **主线自动推关**（`mainline`） | 真打副本，超时或打不过时走官方 `event_exit_stage` 退关链自动退上一关（支持跨章） | 正常消耗关卡活力；活力关闭时也可打但无掉落，由你自行选择 |
| **自动战斗快速加速**（`auto_fight_fast`） | 官方 `startAutoFight` 开启场次 + `speedUpAutoFight` 立即结算 + `getAutoFightReward` 一键领奖 | 每次加速消耗 **1 次 VIP 每日免费加速**，免费次数用完后才扣速通券（限时速通券优先）+ 5 活力。面板参数「最多允许消耗速通券」**默认 0**（只用免费次数，不碰券） |
| **一键完成日常**（控制台按钮） | 官方签到 / 活跃度宝箱 / 每日免费礼包领取协议 | **严格零消耗**（代码中没有任何扣道具分支）。只领免费奖励，并在日志输出今日清单和悬赏令 / 速通券实时库存；不做悬赏快完、不自动进副本 |

> 模块列表里标着「待接入」的条目只是预留目录（`ready: false`），点击不会执行。

### 为什么「自动战斗 10 分钟」不能免券直接跳过？

游戏把自动战斗进度记在服务端（`onceDropTime` / `lastDropTime` / `dropNum`），每次查询都以服务器返回的已结算场次为准，改本地倒计时无效。服务器认可的快进只有 `speedUpAutoFight`：一次调用瞬间结算一整场（替代 10～20 分钟等待），代价是 1 次 VIP 免费加速或 1 张速通券 + 5 活力。本扩展做的是**把这个协议串成一键完成**，而不是伪造不存在的免费午餐。

## 安装方法

### 方式一：直接加载（开箱即用，推荐）

仓库已经提交了打包好的 `zmxy_assistant_ext/inject/bot_bundle.js`，**不需要先构建**：

1. 下载本仓库 ZIP（Code → Download ZIP）并解压。
2. 打开 Chrome / Edge，地址栏输入 `chrome://extensions` 回车。
3. 打开右上角「开发者模式」。
4. 点击「加载已解压的扩展程序」，选中解压目录里的 **`zmxy_assistant_ext`** 文件夹（里面要有 `manifest.json`）。

### 方式二：修改源码后自行打包

需要 Node.js ≥ 18（只用内置模块，无第三方 npm 依赖）：

```bash
node build_ext.mjs
# 或
npm run build
```

打包脚本会从 `linglong_v2.mjs` 抽取玲珑宝塔引擎，再合并主线、自动战斗、日常等模块生成 `zmxy_assistant_ext/inject/bot_bundle.js`。打包后在 `chrome://extensions` 点击本扩展的「刷新」按钮重载即可。

## 使用说明

1. 用 Chrome / Edge 打开 4399《造梦无双》网页版（`https://www.4399.com/flash/210650.htm`），登录并进入主城。
2. 点击浏览器右上角本扩展图标打开控制台（点面板内「大面板」或访问 `popup.html?big=1` 可在大标签页里使用）。
3. 左侧选择模块（玲珑宝塔 / 主线自动推关 / 自动战斗快速加速），右侧调整参数后点「▶ 开始自动通关」。
   - **一键完成日常**：不用选模块，直接点控制卡片里的「✓ 一键完成日常（零消耗领奖 + 今日清单）」。
   - **自动战斗快速加速**：填关卡 ID（如 `120301`）和场次数；速通券上限保持默认 `0` 就只花 VIP 免费次数。

### 后台运行不被 Chrome 冻结的小提示

扩展本身不模拟键鼠，切到别的窗口也能跑。但 Chrome 默认会对隐藏窗口的 `setTimeout` / `setInterval` 做节流（最长可能延迟几十秒才触发一次）。如果你要把游戏窗口最小化或盖在其他窗口下面长时间挂着，可以给 Chrome 加上这几个启动参数（加到快捷方式「目标」末尾即可）：

```
--disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-renderer-backgrounding
```

## 工作原理（目录结构）

```text
zmxy_assistant_ext/
  manifest.json            MV3 清单（仅申请 storage / tabs / scripting，host 仅限 4399 域）
  background.js            Service Worker：定位游戏 iframe、转发控制面板指令
  bridge.js                内容脚本（隔离世界）：把 bot_bundle.js 注入页内主世界，桥接日志与消息
  popup.html / .css / .js  控制台界面（配置持久化、实时日志、状态轮询）
  inject/bot_bundle.js     由 build_ext.mjs 生成的主世界规则引擎（勿手改）
linglong_v2.mjs            玲珑宝塔原版独立脚本（也是引擎抽取源，支持 node 命令行直接跑）
build_ext.mjs              打包脚本：抽取 + 合并模块，生成 bot_bundle.js
```

引擎在页内暴露 `window.__ZM_ENGINE__`（`start` / `stop` / `pause` / `resume` / `status` / `modules`），你在浏览器 DevTools 的 Console 里也能手动调它做调试。

## 致谢与参考

- 日常模块的任务清单分类参考了 Gitee 开源项目 [zmws（creating-unparalleled-dreams）](https://gitee.com/aa-2498370517/creating-unparalleled-dreams)（AGPL-3.0，Python + OpenCV 桌面图色方案）。本项目未使用其任何源码，所有实现均为针对网页版原生接口独立编写的 JavaScript。

## 免责声明

- 本项目仅供前端技术研究与学习交流，与 4399、《造梦无双》官方无任何关联，相关游戏名称与素材版权归原权利人所有。
- 使用第三方辅助工具可能违反游戏用户协议并导致账号处罚（包括但不限于警告、限制登录、封禁）。是否使用、用在哪个账号，由使用者自行判断并承担全部后果。
- 软件按「现状」提供（MIT License），作者不对道具误消耗、游戏更新导致脚本失效或账号损失负责。修改参数前请先看清楚「消耗边界」。

## License

[MIT](./LICENSE)
