# 小梦宝 · 造梦无双手机控制台 —— 设计规格（给 Kimi 的 brief）

## 1. 这是个什么产品
- 名称：**小梦宝**（副标题：造梦无双 · 手机控制台）。一个 Android 手机 App（Capacitor WebView 壳，里面是单页 HTML）。
- 定位：**遥控器**。电脑上跑着一个常驻执行器（本地 HTTP 服务 8765），负责对游戏《造梦无双》页游做协议自动化（签到、悬赏、幻境通关、万灵塔…共 24 个模块）。
- 用户：一个人，手机上点按钮把日常/副本跑掉，然后看日志确认结果。
- 核心动线：打开 App → 看「账号/主城/剩余次数」→ 选一个模块 → 点运行 → 看实时日志 → 看结果 → 下一个。
- 全部模块**各自独立**（第一版不做「一键组合」「一条龙」）。

## 2. 视觉方向：可爱风（硬要求）
- 用户明确要求「可爱风」。请把它做成有辨识度的可爱：粉彩/马卡龙/奶油色系、圆润大圆角、软糖/贴纸/气泡质感、柔和阴影、圆体字、小动物/云朵/星星/爪印等小元素。可以带一点俏皮的中文文案（例如空状态、加载中、运行中）。
- 硬约束：**不要默认深色工程师 UI，不要蓝紫 AI 渐变默认风，不要像模板**。
- 信息密度高（有 20+ 张卡片 + 长日志），可爱但不能牺牲可读性和可点性：正文对比度要够、点击目标 ≥ 44px、重要状态一眼看清。
- 允许 1 个「签名元素」（比如一只叫小梦宝的团子/云朵吉祥物状态随运行状态变化），但别过度堆砌到卡顿。
- 配色/字体/圆角/阴影请给出 CSS 变量 token 表。

## 3. 技术硬约束
- 交付：**单个 index.html**（内联 CSS + 内联原生 JS），不引入任何外部 CSS/JS 框架、不引图标库、不引 CDN、不联网加载资源（离线可用）。
- 字体只能用系统圆体或 `@font-face` 占位（后续我换成内嵌字体文件），`font-family` 写一个可爱风 fallback 栈即可。
- 目标视口：手机竖屏 390×844 优先（也会在 360~430 宽之间），适配 safe-area（顶部状态栏 + 底部手势条），可滚动。
- 原生 JS 即可；请**内置一份 mock 数据**演示所有状态（Kimi 版先跑 mock，我后续接真实 API）。
- 交互：底部/顶部导航或分段控件分组；卡片内参数表单；一个固定运行条（运行中/暂停/停止）；日志抽屉；设置（执行器地址）；toast。

## 4. 真实数据契约（接 API 时用，设计时按这个建模）
- `GET /api/status` → `{ ok, now, engine:"0.5.11", scene:"login", inCity:true, account:{ name, lv, money, bindMoney, leagueContribute, danqi, danyuan }, sundries:{...50 个次数键}, modules:[{id,name,group,ready,hint}] }`
  - 常用次数（中文标签）：`rogueLikeLimit` 西行幻境、`wanLingTaLimit` 万灵塔、`leagueBossLimit` 联盟BOSS、`rideTransportLimit` 神骑速运、`starHavocLimit` 星宿浩劫、`nightmareLimit` 噩梦、`alchemyLimit` 兜率宫、`arenaLimit` 仙位竞技、`petArenaLimit` 斗宠、`sacredTowerLimit` 玲珑宝塔。0 是灰色，>0 高亮。
  - `account.danqi` 丹气枚数、`account.danyuan` 丹元枚数、`account.leagueContribute` 联盟灵魂。
  - `inCity=false` 时要醒目提示「不在主城」（如游戏掉线/登录页）。
- `GET /api/logs?since=N` → `{ ok, seq, state:"idle|running|paused|stopping", moduleId, startedAt, logs:[{i,t,line}], last:{t,data:{result:{...}, error?, stopped?}}|null, hasEngine, engineVersion }`
  - 前端每 1 秒轮询，只取增量（since=最大 i）；`seq < since` 表示页面/引擎重置，要清空日志重来。
- `POST /api/run` body `{id, opts}` → `{ok, msg}`；`POST /api/stop`、`/api/pause`、`/api/resume` → `{ok, msg}`
- 执行器地址可在设置里改（默认放在 localStorage）；错/连不上时要有「离线」状态和重试提示。

## 5. 模块清单（24 个，按 group 分组；第一版隐藏 daily_combo）
| group | id | 名称 | ready |
|---|---|---|---|
| 主线 / 推图 | copy_fight | 副本自动清关（真打） | ✓ |
| 主线 / 推图 | proto_clear | 协议直通副本（填关卡ID） | ✓ |
| 主线 / 推图 | rogue_clear | 西行幻境协议通关（内丹/丹元） | ✓ |
| 主线 / 推图 | mainline | 主线自动推关 | ✓ |
| 主线 / 推图 | mainline_sweep | 关卡速通（协议扫荡） | ✓ |
| 日常 / 资源 | (daily_combo 隐藏，不显示) | — | — |
| 日常 / 资源 | sign_calendar | 日历签到 | ✓ |
| 日常 / 资源 | sign_week | 周签到 | ✓ |
| 日常 / 资源 | active_box | 活跃度宝箱 | ✓ |
| 日常 / 资源 | indulgence_free | 每日免费礼包 | ✓ |
| 日常 / 资源 | god_free | 诸神平台每日免费礼 | ✓ |
| 日常 / 资源 | league_donate | 联盟灵魂捐献 | ✓ |
| 日常 / 资源 | mail_claim | 邮件附件一键领取 | ✓ |
| 日常 / 资源 | wanted | 悬赏任务（协议领奖） | ✓ |
| 日常 / 资源 | baoku | 宝库（宝箱一键开启） | ✓ |
| 日常 / 资源 | lucky_draw | 幸运抽奖（祈签送福） | ✓ |
| 日常 / 资源 | league_fishing | 帮派钓鱼 | ✗ 待接入 |
| 日常 / 资源 | zld_baoku_merchant | 镇妖塔 / 神秘商人 | ✗ 待接入 |
| 副本通关 | auto_fight_fast | 自动战斗快速加速 | ✓ |
| 副本通关 | linglong | 玲珑宝塔 | ✓ |
| PVP / 竞技 | pet_tower | 万灵塔（养灵塔） | ✓ |
| PVP / 竞技 | pet_arena | 斗宠挑战（快速推演） | ✓ |
| PVP / 竞技 | arena | 仙位竞技（快速推演） | ✓ |
| PVP / 竞技 | world_boss | 世界 BOSS | ✗ 待接入 |

每个模块有 `hint`（一句话说明，接口会给，设计时用占位文字即可）。

## 6. 模块参数（卡片里的表单；没有列出 = 无参数直接运行）
- `mainline`：startStage 起始关卡(数字,可空) / maxStages 连刷关数(默认30) / stageTimeout 单关超时秒(默认240) / fallbackBack 失败自动回退(开关,默认开)
- `auto_fight_fast`：stageId 关卡ID(可空) / num 场次(默认1) / maxTickets 速通券上限(默认0)
- `mainline_sweep`：stageId 关卡ID(可空) / times 次数(默认1) / maxTickets 速通券上限(默认0)
- `league_donate`：maxTimes 最多捐献次数(默认1, 1~5)
- `pet_arena` / `arena`：times 场次(0=打满,默认0) / claimReward 领取段位奖励(开关,默认开)
- `copy_fight`：stageId 关卡ID(可空) / maxCount 次数(默认1) / stageTimeout 单关超时秒(默认120)
- `proto_clear`：stageId 关卡ID（**必填**，空着点运行要阻止/提示）
- `rogue_clear`：stageId 入口关卡(默认1010) / maxStages 最多推进关卡数(默认24, 1~30)
- `wanted`：maxTimes 最多单数(默认3, 1~10)
- `pet_tower`：maxFights 最多挑战次数(默认8, 1~20)
- `linglong`：rewardId 奖励档位(默认3, 1~3) / mode 模式(默认1) / maxRooms 最多房间数(默认14) / triesPerLevel 每关尝试次数(默认6) / maxBossEngagements BOSS尝试次数(默认6) / downgrade 自动降档保护(开关,默认开)
- 其余模块（sign_*、active_box、indulgence_free、god_free、mail_claim、baoku、lucky_draw）= 无参数

## 7. 现有功能点（都要保留，形式可以重新设计）
1. 顶部：App 名 + 引擎版本；连接状态（执行器在线/离线）、引擎就绪、账号（名字+Lv）、主城状态。
2. 次数条：上面 10 个常用次数的徽章（0 灰、>0 亮）+ 丹气/丹元/灵魂。
3. 分组导航：全部 / 主线·推图 / 日常·资源 / 副本通关 / PVP·竞技。
4. 模块卡片：名称、id 小字、状态徽章（就绪/运行中/待接入）、hint、参数表单、运行按钮。运行中卡片高亮、按钮变「停止」；其他卡片运行期间禁用。
5. 运行条（fixed）：运行中/已暂停 + 已运行秒数 + 暂停/继续 + 停止。
6. 日志抽屉：最近 500 行、等宽（或圆体也算）、自动滚底、清屏、收起。运行结束把结果 JSON 追加一行。
7. 结果提示：toast（成功/失败/停止）。
8. 首次打开不弹历史结果；上次日志仍显示（可接受）。
9. 设置：执行器地址输入（留空=当前页面地址）。
10. 空/错/离线状态：执行器连不上时页面顶部提示，并自动重试。

## 8. 交付要求
1. 设计思路（3~5 条：配色 token、字体、布局、签名元素、取舍）。
2. 完整单文件 `index.html`（内联 CSS/JS，内置 mock 数据，能在 390×844 手机视口直接打开看到所有区块和状态；点击卡片「运行」能演示运行条 + 日志滚动）。
3. 若有两个方案，给一个主方案即可（不用双方案）。
4. 代码注释写中文。
