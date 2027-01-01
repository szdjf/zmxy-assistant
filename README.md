# 造梦无双 · 副本速通控制台（zmxy-assistant）

适用于 4399 网页版《造梦无双》的 Chrome / Edge 浏览器扩展（Manifest V3）。

不截图、不 OCR、不模拟鼠标键盘、不调用任何 AI 接口：扩展把规则引擎注入游戏 iframe 主世界，直接调用游戏自身的 Cocos 组件接口、`MUtil` 与 `netHandler` 原生协议完成任务。所有逻辑都在你自己的浏览器本地执行，没有第三方服务器，不上传账号、Cookie 或任何存档数据。

## 功能与资源消耗边界

「省时间」的前提是**不乱花你的券和充值货币**。各模块的真实消耗如下：

| 模块 | 实现方式 | 消耗边界 |
| --- | --- | --- |
| **日常组合·勾选顺序执行**（`daily_combo`） | 按勾选顺序依次调用多个已就绪的协议模块（默认：日历签到 → 周签到 → 活跃度宝箱 → 每日免费礼包 → 诸神免费礼 → 邮件），单项失败不中断，结束时汇总每项结果 | **零消耗**（勾选项各自边界不变；联盟灵魂捐献/悬赏默认不勾选） |
| **悬赏任务·协议领奖**（`wanted`） | 悬赏协议流：`getWantedTask` → `acceptWantedTask` → 用 `proto_clear` 协议直通任务关（type 7 特殊玩法关也放行）→ `completeWantedTask` 领奖 | **零消耗**。实测每单发放大量灵魂/角色经验/宠物经验/坐骑经验/道具（如灵魂 25600~64000）；每单完成后服务端自动刷新新任务，默认最多 3 单 |
| **西行幻境协议通关**（`rogue_clear`） | `enterSingleCopyNew(1010)` 进本 → `enterRogueLikeNext` 逐关推进 → 每关按 `drops` 全量 `catchItem` 拾取（**丹气/丹元直接入丹气袋/丹元袋**，局内行囊道具带不出来无需处理）→ 末关 md5 签名 `gameSettle` → `gameExit` | 走正常幻境次数（`rogueLikeLimit`，每日 3 次）；次数校验在拾取，次数为 0 时服务端报「次数不足」，模块自动跳过、绝不再买次数。实测 2026-12-31：全量拾取后丹气袋新增 Lv9 幸运丹气 / Lv9 闪避丹气（`getTime` 与操作时间吻合） |
| **协议直通副本**（`proto_clear`） | `enterSingleCopyNew` 进本 → 按掉落表逐条 `catchItem` 拾取 → md5 签名 `gameSettle` 结算 → `gameExit` 退出（全程不进战斗场景，服务端只验 md5 + 等级/前置主线） | 走正常副本结算与次数消耗（等价于打了一把，结算时扣对应次数，无次数时服务端拒绝）。实测：噩梦 `991201`、守护昆仑 `999140302`、兜率宫 `999180201` |
| **日历签到**（`sign_calendar`） | 协议 `calendarSignIn`（当月签到活动 id 动态读取） | **零消耗**；当天未签才签当天，已签自动跳过；绝不补签 |
| **周签到**（`sign_week`） | 协议 `getWeekSignReward(1021, 周几)` | **零消耗**；当天未签才领，已签自动跳过 |
| **活跃度宝箱**（`active_box`） | 协议 `getActiveReward(档位)` | **零消耗**；自动把已达标且未领的 800 / 2000 / 4000 档全部领走，未达标自动跳过 |
| **每日免费礼包**（`indulgence_free`） | 协议 `getIndulgenceReward` | **零消耗**；今日已领自动跳过 |
| **诸神平台每日免费礼**（`god_free`） | 协议 `getCallGodFreeReward` | **零消耗**；今日已领或未开启自动跳过 |
| **玲珑宝塔**（`linglong`） | 原生房间导航 + 规则自动战斗 + 三选一技能优先级 + 结算重开；打不动时按奖励等级自动降级 | 只消耗每周免费次数；免费次数为 0 时**直接干净退出**，绝不自动购买次数，也不花重置货币 |
| **副本自动清关·真打**（`copy_fight`） | 进本→自动战斗→踩出口→结算的通用清关器，可指定 stageId 或直接接管当前副本 | 正常消耗副本活力与次数；**不自动花券、不买次数**。遇弹窗与结算面板自动点掉，超时退出 |
| **主线自动推关**（`mainline`） | 真打副本，超时或打不过时走官方 `event_exit_stage` 退关链自动退上一关（支持跨章） | 正常消耗关卡活力；活力关闭时也可打但无掉落，由你自行选择 |
| **关卡速通 / 协议扫荡**（`mainline_sweep`） | 官方 `sweepingCopy` 协议直接结算，不进副本、不等战斗动画 | 需关卡已通关、战力/星级达标且活力开启；优先扣 VIP 免费速通次数，用完后扣限时速通券/速通券（每次 `sweepPowerOpen[1]` 张）+ 关卡活力。「最多允许消耗速通券」**默认 0**，超预算立即停止 |
| **联盟灵魂捐献**（`league_donate`） | 官方 `leagueDonation` 捐献协议 | **代码写死只捐 `id=1` 灵魂档**（1000 灵魂/次，得联盟贡献与经验），次数不超今日剩余次数。绝不触碰 `id=2`（300 元宝）和 `id=3`（500 点券）档。需已加入联盟 |
| **斗宠快速推演**（`pet_arena`） | 官方斗宠「快速战斗」同款路径：`getPetArenaEnemy` 挑最弱对手 + `quickFightAiCopy` 内存推演 + `gameSettle` 服务端 md5 校验结算 | 留在主城后台完成，**不进副本、不弹结算窗、不耗活力、不用速通券**。单场推演不到 1 秒，但服务端对副本进入有约 10~12 秒防刷冷却，模块自动保持 12 秒场间隔 + 限流退避（打满 5 次约 1 分钟，不触发报错飘字）。默认打满剩余奖励次数并自动领取已达成的段位奖励（零消耗）。需出战/防守阵容满 3 只灵宠 |
| **仙位竞技快速推演**（`arena`） | 官方 `quickFightAiCopy` 内存推演 + `gameSettle` 校验（兼容 `copyHistory` 直结）：自动挑最弱对手 | 留在主城后台完成，**不进副本、不弹结算窗、不耗活力、不用速通券**。实测**输赢都发仙币（约 80/场）与大量角色经验**，可完成仙位竞技每日活跃度。默认打满剩余奖励次数（同样带 12 秒防刷间隔），并自动检查领取未领的段位首达奖励（**含免费元宝**，未达标自动停止） |
| **自动战斗快速加速**（`auto_fight_fast`） | 官方 `startAutoFight` 开启场次 + `speedUpAutoFight` 立即结算 + `getAutoFightReward` 一键领奖 | 每次加速消耗 **1 次 VIP 每日免费加速**，免费次数用完后才扣速通券（限时速通券优先）+ 5 活力。面板参数「最多允许消耗速通券」**默认 0**（只用免费次数，不碰券） |
| **邮件附件一键领取**（`mail_claim`） | 官方 `fetchMails`（游戏自带「一键领取」按钮同款接口） | **零消耗**。只领 `hasFetch=false` 邮件的附件并同步本地状态，**绝不删除邮件** |
| **宝库·宝箱一键开启**（`baoku`） | 读 `ModelManager.getSurpriseBoxBag()`，仅对 `openTime` 已到期的宝箱调 `netHandler.openSurpriseBox({isAll:true})` 一键开启 | **零消耗**（只开自己的宝箱）；没有到期宝箱时服务端回报可跳过，模块记录最早可开倒计时后跳过。实测 2027-01-01 开启 5 个宝箱 `ok:true` |
| **万灵塔（养灵塔）**（`pet_tower`） | 官方 `quickFightAiCopy` 内存推演逐关推进（`enter` 带 `towerNum`/`clearId`）：读当前层进度，按顺序挑战未通关卡 | 留在主城后台完成，**零消耗、不进战斗场景**；胜利掉宠物经验/宠物装备，打不过（`ret=0`）自动停止 |

> 日常领奖已拆成逐项独立模块（日历签到 / 周签到 / 活跃度宝箱 / 每日免费礼包 / 诸神平台每日免费礼 / 邮件附件 / 宝库宝箱），各做各的、可单独运行；模块列表里标着「待接入」的条目不会以不完整逻辑执行（`ready: false`）。

### 为什么没有把「所有日常」都做成自动？

探查协议后按三条标准筛选：**服务端有没有直接结算/领奖协议？免费边界能不能在代码层面锁死？** 不满足的不硬做：

- **悬赏任务**：已接入（`wanted`）——普通入口要么真打、要么花悬赏令，但协议直通任务关后 `completeWantedTask` 被服务端认可并照常发奖（实测通过）。
- **幸运抽奖（活动 200025 祈签送福）**：已接入（`lucky_draw`）——只在免费次数 `val>0` 且奖池未抽满时用 `isCost=false` 抽，**一旦响应出现消耗字段立即停止**，绝不花元宝。
- **噩梦、罗汉堂、幻境等横版推图关卡**：不能套斗宠/仙位的 `quickFightAiCopy` 内存推演——该方法源码内是无步数上限的 `while(!mGameSettleRecord) step(0.033)` 死循环，过门地图 AI 不踩传送门会永久卡死主线程。罗汉堂如需协议结算，请走本扩展 `mainline_sweep`（官方 `sweepingCopy` 速通，可选是否允许花速通券）。
- **世界 BOSS、帮派钓鱼、镇妖塔 / 神秘商人**：`ready: false` 待接入（需进本打伤害 / 鱼饵 / 限购消耗），模块列表里标「待接入」，不会以不完整逻辑执行。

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

## 小梦宝 · 手机控制台（APK / PWA）

除了浏览器扩展，本仓库还带一套「手机遥控器」形态：**手机 APP（或浏览器 PWA）当遥控器，协议仍在电脑上跑**。

- `console_server.mjs`：电脑端执行器，本地 HTTP `:8765`，常驻 CDP 连接无头 Chrome 里已注入引擎的游戏页，提供 `/api/ping` `/api/status` `/api/logs` `/api/run` `/api/stop|pause|resume`，静态托管 `console_app/` 前端，并用 UDP 8765 回应局域网发现广播（`ZM_DISCOVER`）。
- `console_app/`：可爱风「小梦宝」前端（单文件 `index.html` + 图标 + 字体 + `manifest.webmanifest` + `sw.js`），模块全部独立（不设日常组合），自动发现电脑端地址。
- `android/`：Android 壳工程（WebView + 启动页 + 局域网自动发现），**不依赖 Gradle**，直接 `node android/build.mjs` 用 build-tools 的 aapt2/javac/d8/zipalign/apksigner 出包，产物 `android/dist/xiaomengbao-1.0.0.apk`。
- `design/`：前端设计规格 `spec.md` 与截图工具 `shot.mjs`。

### 启动方式

1. 电脑端（需 Node.js ≥ 18，且本机 Chrome 已登录游戏、9337 无头实例在跑）：
   ```bash
   node _start9337.mjs --reload-ext   # 静默启动无头 Chrome 并加载本地扩展
   node _bg.mjs _bg_console.log console_server.mjs   # 后台启动执行器（8765）
   ```
2. 手机与电脑连同一个 WiFi，安装 `android/dist/xiaomengbao-1.0.0.apk` 打开即可：启动页会自动找电脑端（上次成功地址 → UDP 广播 → 同网段 TCP 扫描），找到后直接进入控制台；找不到时可手动填 `电脑IP:8765`。
3. 电脑端需放行入站 TCP/UDP 8765（Windows 防火墙）。临时测试可用 USB：`adb reverse tcp:8765 tcp:8765`，APP 的 `127.0.0.1:8765` 会直连电脑端。

### 重新打包 APK

```bash
node make_icons.mjs      # 重新生成 PWA 图标与 android/res/mipmap-* 图标
node android/build.mjs   # 产物 android/dist/xiaomengbao-1.0.0.apk
adb install -r android/dist/xiaomengbao-1.0.0.apk
```

## 使用说明

1. 用 Chrome / Edge 打开 4399《造梦无双》网页版（`https://www.4399.com/flash/210650.htm`），登录并进入主城。
2. 点击浏览器右上角本扩展图标打开控制台（点面板内「大面板」或访问 `popup.html?big=1` 可在大标签页里使用）。
3. 左侧选择模块（玲珑宝塔 / 主线自动推关 / 协议直通副本 / 西行幻境协议通关 / 关卡速通 / 自动战斗快速加速 / 日常组合 / 日历签到 / 周签到 / 活跃度宝箱 / 每日免费礼包 / 诸神平台每日免费礼 / 联盟灵魂捐献 / 悬赏任务 / 邮件附件一键领取 / 斗宠 / 仙位竞技），右侧调整参数后点「▶ 开始自动通关」。日常领奖各项都是独立协议模块，选哪项跑哪项；要一次跑多项就选「日常组合」勾选后顺序执行，结束后在日志里汇总每项成功/失败。
   - **协议直通副本**：填关卡 ID（如 `991201` 噩梦三仙岛、`999140302` 守护昆仑玉珠峰、`999180201` 兜率宫 2 层），2 秒内完成进本→拾取→结算→退出；服务端会校验等级与前置主线，未解锁会失败并提示。
   - **西行幻境协议通关**：默认大关 `1010`（火燎幻境）、最多推进 5 关，自动逐关拾取。奖励是**丹气（内丹）+ 丹元**，直接进丹气袋/丹元袋，不需要也不产出局内行囊道具；当日次数为 0 时会直接跳过并提示。
   - **日常组合**：勾选要执行的模块（默认 6 项零消耗日常，联盟灵魂捐献/悬赏任务按需勾选），按顺序执行并汇总。
   - **关卡速通**：填已通关且战力达标的关卡 ID（如 `10101`），默认速通券上限 `0` 表示只用 VIP 免费次数；想花券请手动把券上限调到正整数。
   - **自动战斗快速加速**：填关卡 ID（如 `120301`）和场次数；速通券上限保持默认 `0` 就只花 VIP 免费次数。
   - **联盟灵魂捐献**：默认本次最多 1 次，每次扣 1000 灵魂（不是元宝），可自行调整上限。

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
proto_settle_tpl.json      结算参数模板（proto_clear 模块的 md5 签名底盘，构建时内联进 bot_bundle.js）
console_server.mjs         手机控制台执行器（HTTP :8765 + UDP 发现，CDP 驱动无头游戏页）
console_app/               「小梦宝」PWA 前端（单文件 index.html + 图标 / 字体 / manifest / sw）
android/                   Android 壳工程与免 Gradle 打包脚本（node android/build.mjs → dist/xiaomengbao-1.0.0.apk）
make_icons.mjs             生成 PWA / Android 图标（粉色团子「小梦宝」）
_start9337.mjs             静默启动 9337 无头 Chrome 并加载本地扩展
_bg.mjs                    完全隐藏地在后台运行脚本（无窗口）
design/                    前端设计规格 spec.md 与截图工具 shot.mjs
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
