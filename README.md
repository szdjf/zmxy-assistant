# 造梦无双 · 小梦宝（zmxy-assistant）

《造梦无双》（4399 网页版 Cocos 游戏）的**单机本地自动化控制台**：一个 Android WebView 壳 APP，启动游戏后注入规则引擎，直接调用游戏自身的组件接口与原生协议完成日常副本、领奖与资源收割。**不截图、不 OCR、不模拟点击、不调用任何云端 AI、不上传账号 Cookie 或存档**——所有逻辑都在你自己手机本地执行，脱离电脑独立运行。

## 设计原则

1. **免费边界在代码层锁死**：只消耗游戏自身每日免费次数；免费次数为 0 时干净停止，**绝不**自动花钱买次数（不花点券/元宝/速通券/道具）。
2. **奖励以服务端结算回包为准**：日志中的奖励清单来自 `gameSettle` 结算回包的实际入账条目，不是本地预估值。
3. **协议优先于操作角色**：凡服务端直接认可结算/领奖的协议（进本→拾取→签名结算→退出），全程不进战斗场景，几秒一单。
4. **日志自然语言**：逐单 `第N/M次 「关卡」通关成功，奖励：xxx×2、xxx×1000`，末尾 `状态：成功，奖励：xxx*2，xxx*1`，一行一条，无边框无符号。

## 功能模块

| 模块 | 方式 | 消耗边界 |
| --- | --- | --- |
| 副本协议通关（copy_fight） | 选关卡名称自动映射 ID，协议直通结算 | 正常结算扣次数，次数 0 服务端拒绝即停；不买次数 |
| 协议直通副本（proto_clear） | enterSingleCopyNew → 全量拾取 → md5 签名 gameSettle → gameExit | 走正常副本结算（噩梦/主线/守护昆仑/兜率宫等） |
| 守护昆仑（kunlun_guard） | 15 关每关单独选次数，卡片标注各关掉落羽丝，未解锁置灰 | 只消耗 klTowerLimit（每日 1 次免费），用完即停 |
| 西行幻境（rogue_clear） | 三层主线打穿，只进产丹气（内丹）/丹元的门，其余门跳过 | 每日 3 次免费幻境次数，不足即停 |
| 神骑速运（ride_transport） | 协议速运高档坐骑关 | 不花速通券/元宝 |
| 联盟BOSS（league_boss） | 纯协议讨伐，自动选最高适配档位 | 只消耗每日免费讨伐次数 |
| 悬赏任务（wanted） | 协议直通任务关 + 领奖，默认 4★ 及以上 | 只用每日 3 次免费刷新，绝不用悬赏令/点券 |
| 玲珑宝塔（linglong） | 协议直通进门拿琥珀结算 | 只消耗每周免费次数 |
| 万灵塔（pet_tower） | 快速推演逐关推进 | 零消耗、不进战斗场景 |
| 斗宠 / 仙位竞技（pet_arena / arena） | quickFightAiCopy 内存推演 + 服务端结算 | 不耗活力/速通券，12 秒防刷间隔 |
| 主线推关 / 关卡速通（mainline / mainline_sweep） | 官方协议 | 速通券消耗默认 0，超预算即停 |
| 日常领奖（签到/活跃度/免费礼包/邮件/宝库/任务/幸运抽奖） | 官方领奖协议 | 全部零消耗，已领自动跳过 |
| 联盟灵魂捐献（league_donate） | 官方捐献协议 | 硬编码只捐灵魂档，绝不捐元宝/点券档 |
| 自动战斗加速（auto_fight_fast） | speedUpAutoFight | 优先 VIP 免费加速，速通券默认 0 |

帮派钓鱼 / 世界 BOSS / 镇妖塔·神秘商人为待接入（`ready: false`，不会以不完整逻辑执行）。

## 构建

```bash
node build_ext.mjs          # 生成 zmxy_assistant_ext/inject/bot_bundle.js（引擎打包 + 语法校验）
node design/make_v2_html.mjs # 生成 android/assets/index.html（控制台 UI）
node android/build.mjs       # 打包 android/dist/xiaomengbao-2.0.0.apk（免 Gradle，aapt2+d8+apksigner）
adb install -r android/dist/xiaomengbao-2.0.0.apk
```

环境要求：Node.js ≥ 18、Android SDK build-tools（`aapt2`/`d8`/`apksigner`）。打包使用本地调试签名，正式分发请自行替换 keystore。

## 目录结构

```
build_ext.mjs               # 规则引擎源码（全部模块逻辑，注入游戏页主世界）
design/gemini_v2.html       # 控制台 UI（卡片/日志/进度）
android/                    # Android 壳：MainActivity（WebView + 引擎注入 + 状态桥）
zmxy_assistant_ext/         # 扩展侧引擎打包产物（历史形态，引擎由 build_ext.mjs 重新生成）
reference/                  # 游戏包逆向参考（不入库，见 .gitignore）
```

## 致谢与参考

- 早期浏览器扩展形态的任务清单分类参考了 Gitee 开源项目 [zmws（creating-unparalleled-dreams）](https://gitee.com/aa-2498370517/creating-unparalleled-dreams)（AGPL-3.0，Python + OpenCV 桌面图色方案）。本项目未使用其任何源码，所有实现均为针对网页版原生接口独立编写的 JavaScript。

## 免责声明

- 本项目仅供技术研究与学习交流，与 4399、《造梦无双》官方无任何关联，相关游戏名称与素材版权归原权利人所有。
- 使用第三方辅助工具可能违反游戏用户协议并导致账号处罚（包括但不限于警告、限制登录、封禁）。是否使用、用在哪个账号，由使用者自行判断并承担全部后果。
- 本项目不含也不需要任何账号凭据；登录态完全依赖你自己在 WebView 内的正常登录。
- 游戏协议签名密钥提取自游戏客户端公开分发的 JS 包，仅用于本地协议调用，不涉及任何第三方服务。
- 软件按「现状」提供（MIT License），作者不对道具误消耗、游戏更新导致脚本失效或账号损失负责。修改参数前请先看清楚各模块「消耗边界」。

## License

[MIT](./LICENSE)
