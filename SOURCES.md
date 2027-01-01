# 来源与许可索引

本文件用于记录 `genshin` 子仓各子模块的来源入口与许可文件。历史采用点仅代表对应范围的基线，不代表已同步上游全部后续提交。

## 子模块来源与许可

- **面板与伤害计算**：见 [panel/README.md](panel/README.md)，各引擎与数据许可分别位于 [panel/miao/LICENSE](panel/miao/LICENSE)、[panel/original/LICENSE](panel/original/LICENSE)、[panel/stygian-rank-assets/LICENSE](panel/stygian-rank-assets/LICENSE)、[panel/lolomi/SOURCES](panel/lolomi/SOURCES)、[panel/lolomi/LICENSE](panel/lolomi/LICENSE)、[panel/lolomi/data/LICENSE](panel/lolomi/data/LICENSE) 与 [panel/lolomi/engine/LICENSE](panel/lolomi/engine/LICENSE)。
- **抽卡模拟**：见 [wish-sim/README.md](wish-sim/README.md)，Flower 抽卡来源与许可见 [wish-sim/flower/SOURCES.md](wish-sim/flower/SOURCES.md) 与 [wish-sim/flower/LICENSE](wish-sim/flower/LICENSE)。
- **练度与排行**：见 [grow/README.md](grow/README.md)、[rank-statistics/README.md](rank-statistics/README.md) 与 [rank-statistics/LICENSE](rank-statistics/LICENSE)。
- **委托与模板**：许可文件见 [commissions/thisee-xhh/LICENSE](commissions/thisee-xhh/LICENSE)。
- **内置素材**：主仓托管的内置资源见 [主仓内置资源清单](https://github.com/MOPELotus/Lotus-Yunzai/tree/main/resources/builtin)。

模块总览见 [README.md](README.md)。

### 原神便笺素材来源

- 布局模板 `daily-note-gs.html` / `daily-note-gs.css` 来自 [MOPELotus/Lotus-ReFactor](https://github.com/MOPELotus/Lotus-ReFactor/tree/e28c6df5fd6212ce5943b4a9f7fba6e2bca32653) 的 `resources/source-templates/genshin/html/player` 目录。
- 图标沿用宿主已登记的「原神」素材，不重复搬运。
- 原始 genshin 项目：[kissnavel/genshin](https://github.com/kissnavel/genshin)。
- 游戏图像版权归原权利方所有，本仓库不宣称额外素材许可。

### 原生成就协议解析

原生成就协议解析模块（`achievement-session-codec.ts` 及相关测试）依据本地静态分析 `CNRELWin7.2.0` 客户端确认的字段结构自行编写，当前仅实现全量（命令 `4164`）与增量（命令 `4301`）消息 payload 的解码，并保留未知状态、未知字段及字段存在性；身份认证、完整网络帧、登录及自动读取尚未接通。本次解析实现未拷贝第三方实现，亦未包含客户端二进制、密钥、账号凭据或游戏素材。相关游戏协议与资源权利归原权利方所有，本说明不宣称任何客户端素材许可。

原生快照与存档扩展由本仓自行实现：新增 achievement-native-snapshot.ts 负责从已解密完整帧收集全量/增量成就并校验帧长度、条目 ID 与角色身份，配合内存不透明快照句柄防止文件 JSON 冒充；成就存档新增独立 native 字段，支持同文件原子保存状态、原始进度、目标、时间与未知字段，仅将状态 2/3 追加至完成集合并兼容 version 1 旧导入。当前仅提供基础能力，尚未接通原生自动读取、服务器认证/解密与新用户命令，亦未进行成就实测或生产部署。

## 既有规则增量

Lolomi 固定采用点推进至 [`b4a4080105484295c455fbe70356082d3108ca9d`](https://github.com/luleill/lolomi-calc/commit/b4a4080105484295c455fbe70356082d3108ca9d)：适配法尔伽逐帧轮转、迪奥娜规则与数据、评分及五类预设；三份祭礼弓预设的突破阶段按本引擎等级约束规范化，原许可继续保留。Miao [`af93a8fe6d1aa1c1b74efa7ee94c6832068d8178`](https://github.com/yoimiya-kokomi/miao-plugin/commit/af93a8fe6d1aa1c1b74efa7ee94c6832068d8178) 的可莉六命展示门控、妮露默认伤害与属性选择已适配至实际消费的 TypeScript 规则；素材与其他数据的逐文件采用点见主仓内置资源来源索引，未覆盖历史 fork 的专有差异。

### Lolomi 队伍档位与输出计算

沿用既有许可与来源说明，从 [luleill/lolomi-calc](https://github.com/luleill/lolomi-calc/commit/50eb9363684c8c22e391da23c6aaf4480a9d495a) 的 `b4a40801` 基线同步至 `50eb9363684c8c22e391da23c6aaf4480a9d495a`。适配胡桃、玛薇卡两套队伍的站场输出计算。开启标配队伍展示后，按角色当前命座补齐其余两档，避免重复显示同一档位。

同步自 luleill/lolomi-calc 提交 [9c7f937](https://github.com/luleill/lolomi-calc/commit/9c7f937fe0fd7f8f6a14b1959ddcff2c94ebee59) 的安娜丝塔夏队伍伤害、出招顺序与荣勋均分及肇史之遗四件套按元素区别暴击率实现，并保留既有许可。

本原神子仓变更范围仅限首次安装卡池日历的备用下载源配置，将其固定至原上游 yoimiya-kokomi/miao-plugin（遵循 AGPL-3.0 协议，游戏素材权属保留）的固定 SHA d0048a0ac0459fc2739279fb020cd977f3afbdbe，同时保留文件大小与 SHA256 校验机制；实际卡池配置与素材文件均维护在 Lotus-Yunzai 宿主内置资源中，并继续保留旧 fork 已吸收差异与历史来源。


本轮已验证适配的上游来源及许可记录如下：1）yoimiya-kokomi/miao-plugin，固定 SHA 为 1b4ec2a9a18ebcbfd0a5ad6438fc0ebcb88ecf3c，保留 MIT 许可，同步内容包括新增安娜丝塔夏计算、调整桑多涅/米提亚/薇斯纳星烁伤害分类、stellar 技能独立暴击与武器银昼/秘星典谕加成、肇史之遗评分，主仓同步内置对应数据并更新资源 manifest；2）luleill/lolomi-calc，固定 SHA 为 5e9c5e97d7e6a67a999b995f8d588391cd90f75a，保留 Mulan/MIT 许可，同步内容包括新增萍末/青枰规则、共用队伍函数、数值资料以及仅保留角色装备字段的五份公开虚拟预设，并在 Bun/TS 适配中保持已有成对倍率兼容。


本次提交仅基于仓库现有内容完成原神模块计算核心归并（calculation/damage-core.ts、calculation/attribute-value.ts、attributes.ts）及掠食者词条恢复（保留银昼新效果）。现有 Miao（MIT）与 Lolomi（Mulan/MIT）来源及许可均原样保留，未新增上游 SHA。


本步仅在既有代码基础上完成接口统一与内部重构，不新增上游来源及上游 SHA，继续保留原 Miao（MIT）与 Lolomi（Mulan/MIT）来源，不涉及生产环境变更。


# 伤害计算数据来源与归并说明

本目录源码归属原神模块。既有数据、公式输入及各来源的历史许可文件均原样保留，未将两份原始数值资料合并删减为单一数据表，旧调用方式与显式来源配置仍保持兼容。

## 原始来源

- **Miao**：https://github.com/yoimiya-kokomi/miao-plugin/tree/1b4ec2a9a18ebcbfd0a5ad6438fc0ebcb88ecf3c （MIT）
- **Lolomi**：https://github.com/luleill/lolomi-calc/tree/5e9c5e97d7e6a67a999b995f8d588391cd90f75a （Mulan/MIT 历史许可按现有文件保留）

## 归并原则与冲突口径

- **场景并集与严格去重**：默认 `auto` 统一遍历各来源的独有技能、组合与轮转并取并集（常规输出 `engine=unified`）。仅对无闭包依赖且计算表达式、实际参数、绑定位置、门控/命座条件以及天赋/增益环境完全一致的条目去重；近似标题、同名但条件不同或无法证明等价的条目均予保留，不将同名直接视为冲突。
- **独立增益环境**：每个场景保留自身的天赋数值投影与 buff 环境，由同一运行时独立执行，不将两份来源的 buff 相加。
- **同条目冲突处理**：同一条目存在定义分歧时，保留已验证的现有默认定义，不按来源时间替换（例如秘星典谕仍按当前内置说明仅加星超导暴伤，不因另一来源较晚改为通用星烁而扩大；掠食者、弓藏、真语秘匣、烈阳之嗣、银昼、肇史之遗等按已核本地修正执行）。
- **装备统一解析**：武器与圣遗物按物品/套装档位统一解析并补齐缺项，不随角色输入来源切换，也不将两个来源的效果叠加。


本模块的角色筛选功能改编自 MIT 许可的 yoimiya-kokomi/miao-plugin（固定提交 63d1b29097bf85f66523aa73bb261d7c9d29319e）中的 CharacterFilter.js，并参考原上游提交 94218d06c78b4e42d15ee67182d32349386b2845。筛选仅基于角色现有缓存与内置数据（内置天赋/被动、wifeCfg 及原上游少数新角色性别回退），不涉及联网获取他人隐私。


原 #角色 名片卡片基于当前模块既有的 Miao 许可来源实现。此次改动为 Lotus-Yunzai 本地的渲染尺寸保护，无新上游 SHA。


原神与崩坏：星穹铁道的标准导出默认标记为 UIGF v4.2，保留旧版读取、UIGF v2.3 及 SRGF 兼容逻辑。版本标记调整仅参考 [kissnavel/genshin 的 95b279a](https://github.com/kissnavel/genshin/commit/95b279a97c55a5c7b5ef3121707d08e4fc9df05e) 和 [f6b0ae5](https://github.com/kissnavel/genshin/commit/f6b0ae5f74d9c9ba63e2ae541a4c42e546795545)，许可沿用原模块声明。


已采用 [yoimiya-kokomi/Miao-Yunzai 的探索更新](https://github.com/yoimiya-kokomi/Miao-Yunzai/commit/171cf1be6ef4f3900b4e2be452f3015974296cc6)，许可沿用原模块声明。7.3 版探索默认上限为成就 1923、角色 127、传送点 883、秘境 76，显式指定的兼容资料仍可覆盖默认值。沿用现有探索模板和声望展示，按官方返回的名称列出区域内所有具名供奉，须弥可同时显示梦之树与甘露池。


## 2026-12-20

本轮原神改动已采用 [yoimiya-kokomi/miao-plugin `e7fa3fef6d102775e63d7824dfdaf0fef70ebe91`](https://github.com/yoimiya-kokomi/miao-plugin/tree/e7fa3fef6d102775e63d7824dfdaf0fef70ebe91) 中对应原神角色评分、天赋计算与条件筛选扩展范围的增量，未采用全部上游改动。


## 队伍伤害响应兼容（2026-12-20）

原神「#队伍伤害」调用提瓦特小助手在线服务 https://api.lelaer.com/ys/getTeamResult.php 。2026-12-20 使用合成面板、未携带账号凭据实测，服务对雷国、菈乌玛／奈芙尔／爱诺／纳西妲及含米提亚的阵容均返回了计算结果。本次仅适配 chart_data 中 ename 为空且名称为「绽放反应伤害」的独立伤害项，保留原值并单列，不分摊给角色。其他角色和阵容的支持情况以服务端为准。


采用 [yoimiya-kokomi/miao-plugin@9bbf2428bcafddf243183a3017a5cae08ecbc4cc](https://github.com/yoimiya-kokomi/miao-plugin/commit/9bbf2428bcafddf243183a3017a5cae08ecbc4cc) 的达妮卡伤害规则与一命攻击力加成上限修正，将战斗评分中的攻击力和元素精通权重均设为 75。统一计算引擎保留 Lolomi 现有条目，并合入秘星典谕的冰、雷元素触发条件及春潮、炎烈狮牙的武器效果。


本次变更同步自 [Lolomi 固定提交](https://github.com/luleill/lolomi-calc/commit/656093ee71ba3f45030a580858caa0c74dc5a606) ，包含新增班尼特计算规则与倍率表以及更新菲林斯计算。接入时保留 Miao 既有条目并由统一引擎统一处理，未引入其网站投票系统，亦不声称经过真实账号验证或已完成部署。


本次变更同步自 [Lolomi 固定提交](https://github.com/luleill/lolomi-calc/commit/42be584db289a847bac88b00e62333656a0e00a5) 中的妮露与流浪者计算规则及倍率表，并与原有Miao旧条目统一合并保留。由于上游无共同祖先，已逐文件树对比确认原班尼特与菲林斯内容未变且未删除已采用内容。


### 七圣战绩

BTMuli/TeyvatGuide（[https://github.com/BTMuli/TeyvatGuide/tree/f23d8c4b87965edb03e057e97bcd8b74e25b6ef8](https://github.com/BTMuli/TeyvatGuide/tree/f23d8c4b87965edb03e057e97bcd8b74e25b6ef8)，MIT）：仅参考其官方接口路径与公开响应字段；原生业务逻辑与 Skia 卡片由本项目独立实现，尚未进行真实账号联调。


### MIMO

本功能协议参考自 MIT 协议开源项目 seriaati/genshin.py，固定提交为 3ea001fa140216c873b4b426e965705e78b62c6d（实际功能提交 cb88c3450e9f3ffb770b26c623ed11f29ce540e2），涉及文件包括 hoyolab.py、routes.py、models/hoyolab/mimo.py 与 record.py，沿用宿主已保留的 [genshin.py 许可](../../packages/hoyo-client/LICENSE-genshin-py)。实际仅采用原神国际服 HoYoLAB Traveling Mimo / Hilichurl's Workshop 服务器列表读取、本人角色查询及显式账号绑定协议，复用已有已验证本人国际服活动 LToken Cookie，通过正常 HTTPS 通信且不实现新签名。未采用任务领奖、商店兑换或购买相关协议，也不修改普通原神已选角色。验证方面，公共服务器列表 GET 接口已实测返回 200（retcode 0）且四个服务器获取成功；账号状态与选服逻辑已通过 fixture 验证，本轮未执行真实账号绑定写入。


### Hutao Desktop OAuth

协议实现参考 MIT 许可的 [BTMuli/TeyvatGuide](https://github.com/BTMuli/TeyvatGuide/tree/ffaad5f11f3bb2c648e605952544f0d8e29a71f5)（固定提交 `ffaad5f11f3bb2c648e605952544f0d8e29a71f5`）中的 `src-tauri/src/hutao/mod.rs`、`src-tauri/src/hutao/login.rs` 和 `src/plugins/Hutao/request/desktopGachaReq.ts`。Lotus-Yunzai 独立实现授权和同步，未复制桌面端前端代码，也不复用该项目专属的客户端编号和回调地址。

2026-12-26 11:37 UTC 检查时，[胡桃云首页](https://homa.snapgenshin.cn/)可访问，文档入口和前端资源返回 HTTP 403。当天再次匿名访问时，首页、[文档入口](https://homa.snapgenshin.cn/doc/index.html)、文档脚本及其引用的两份 Swagger 文档均返回 HTTP 200。[第三方桌面授权文档](https://homa.snapgenshin.cn/swagger/DesktopAuthorization/swagger.json)（本次响应 SHA-256 为 `782b6ca8d9b999a801b40014d93ae42467a0ec678ee4a151b96cfea42b282c95`）要求使用已登记的客户端 UUID，并支持已登记的自定义协议回调或 HTTP 环回 IP 回调，后者可附加当次端口。API 请求使用 HTTPS。

首页提及开发者许可，另一份 OAuth 文档介绍 GitHub 账号登录与绑定。两份文档均未说明第三方客户端申请、批准与回调登记流程。Lotus-Yunzai 尚未配置自有已登记客户端，默认关闭同步。

授权范围限于 `identity`、`profile`、`gacha.read` 和 `gacha.upload`，不申请删除权限。仅合并角色、武器、集录和常驻四池，初行者记录保留在云端。当前仅完成模拟授权与同步测试，尚未进行真实账号授权或上传。

### 装备快照

功能行为参考 yoimiya-kokomi/miao-plugin@058e70f16ee6396193916ad1ac0ec3ef11cd0815（MIT），基于原生 TypeScript 独立实现，采用自动保存历史与私有 owner 隔离设计，不照搬旧 UID 共享目录。


### gcsim

本集成调用独立且未修改的官方 gcsim CLI v2.52.1，源码固定于 [https://github.com/genshinsim/gcsim/tree/f562f01bdb2e4caadcf0ce70faf0a0a03aa79a3b](https://github.com/genshinsim/gcsim/tree/f562f01bdb2e4caadcf0ce70faf0a0a03aa79a3b)（linux_amd64 下载校验 SHA256：`4791935c078e2db61735dac835305438af15258a82465a23b115faa073cd6025`）。gcsim 采用 AGPL-3.0-or-later 许可并保留旧版 MIT notice，安装流程会一并保留 `LICENSE` 与 `LICENSE-MIT`。固定雷国轴复用同 SHA 下 `scripts/wasmbench/configs/raiden_national.txt` 的动作与目标配置，不包含其示例配装；名称与属性映射表来自同 SHA 下 `ui/packages/ui/src/data` 与 localization `names.dm.json`。圣遗物主词条沿用当前 Miao `artifactStatRecord` 公式投影重建，存在公式与显示舍入差异，结果仅供参考，不代表游戏实战表现。


### 原神充值记录

本扩展使用官方客服（csc）授权查询本人绑定的原神国服/国际服流水，更新操作仅在私聊进行，支持通过已有登录状态自动获取授权或由用户手动提供官方查询链接；本地不保存授权票据，存档仅保留日期、类别、商品说明与数量，原始逐条记录按需合并去重，战令通过单独接口获取且不从原石奖励反推。金额为基于地区参考价的估算值，非实际扣款或终身消费，未识别记录仅保留计数不计入金额，旧档案保持只读兼容。国际服支持选择 USD/JPY 等币种并展示本币参考价，可通过 Frankfurter 参考汇率估算人民币，汇率获取失败时回退显示原币。国际服参考价数据参考自 kissnavel/genshin 固定提交 1a9d02a188c51fa9f1a5d29c6d2da32c78894c3f，相关接口路径另参考提交 0bfd3a06fac6b4673ed6b0131b91f612041cfeca 与 1399b8cb7f524f8c47da286e126ed123a0cb0b40；实现为独立编写，仅参考协议端点与商品事实数据，未复制来源代码。当前版本尚未经过真实账号探测验证。使用说明见 [https://www.lotusshared.cn/yunzai/](https://www.lotusshared.cn/yunzai/)。

经核查 kissnavel/genshin 固定提交（[1a9d02a](https://github.com/kissnavel/genshin/tree/1a9d02a188c51fa9f1a5d29c6d2da32c78894c3f)）的完整 Git 树，其中未见 LICENSE 文件且 package.json 未包含 license 字段，因此该参考来源的许可状态未予明确。本次 Lotus-Yunzai 原神充值代码均为独立编写，仅参考该来源记录的官方端点、公开响应字段及地区商品参考价事实而未复制其源代码、前端或素材（亦不声称已获额外授权），该事实性参考与本仓库现有许可声明的保留相互区分。

### Enka 旅行者增强被动字段

旅行者的 `enhancedProudSkillList` 字段定义参考 [Enka API 文档](https://github.com/EnkaNetwork/API-docs/blob/6e70e46574421b5eca54318e2c20949b0fb260fb/docs/gi/api.md#avatarinfolist)（固定提交 `6e70e46574421b5eca54318e2c20949b0fb260fb`）。从 7.3 起，该列表记录旅行者当前元素已解锁的增强被动 ID。仅采用字段含义，未核实该文档的明确许可。面板将列表归一化后，在私有档案、公开 UID 档案、装备快照和面板文件导入导出中保留未知 ID，并区分字段缺失和显式空列表。

旅行者强化重击的技能数据参考 [Dimbreath/animegamedata2](https://gitlab.com/Dimbreath/animegamedata2) 与 [DimbreathBot/AnimeGameData 镜像](https://github.com/DimbreathBot/AnimeGameData/tree/660786898272e87b5c80560aa4b1e0f6b7cd908c) 的同一提交 `660786898272e87b5c80560aa4b1e0f6b7cd908c`（`CNRELWin7.3.0`）。`ExcelBinOutput/ProudSkillExcelConfigData.json` 的 SHA-256 为 `5521f21eac9c5660596a7422503a4dcc4bae7e1361bf01505475aaade911f593`。

将风、岩、雷、草、水、火、冰对应的增强被动 ID（依次为 `75101`、`95101`、`105101`、`115101`、`65101`、`55101`、`85101`）与空、荧的 14 条技能组记录及任务 `603101`、`603201` 的条件交叉核对，并核对了 7 个技能的 `openConfig`、倍率与冷却时间。两段重击的基础倍率根据 12 组、每组 15 级的共 180 条普通攻击记录分别计算。

上述游戏数据仓库的明确许可尚未核实。这里只采用技能对应关系和数值等事实，独立编写计算规则，未复制客户端配置代码。游戏素材版权归 HoYoverse 所有。已有 Miao 与 Lolomi 来源部分分别沿用 MIT 和 MulanPSL 许可。

上述固定版本的风元素技能配置表明，火、水、雷、冰剑风每色各一次，均按50%攻击力造成重击伤害，冷却15秒。装备属性和触发条件沿用本仓的 Miao、Lolomi 规则。独立实现保留风旅行者身份，按命中元素选取空之杯和套装的静态属性及动态增伤、暴击率和减抗。四色分列不合计，颜色不表示实时附着。未复制客户端配置，保留原 MIT 和 MulanPSL 许可声明。


来源说明：采用 yoimiya-kokomi/miao-plugin（MIT）基线 058e70f16ee6396193916ad1ac0ec3ef11cd0815，本轮核对至 ae6c013030e1505799f3196d574b993ccd3f3291（含更新快照开关、UID锁、历史幽灵圣遗物清理）。Lotus-Yunzai TypeScript 独立适配：同 UID 锁内更新、保留私有 owner 隔离、50 手动/5 自动限额、既有群/会话功能开关管快照、新增自动保存开关、清理旧幽灵圣遗物，不复制旧 UID 共享目录。

本次增量适配自 [https://github.com/yoimiya-kokomi/miao-plugin](https://github.com/yoimiya-kokomi/miao-plugin) master 分支，固定范围 ae6c013030e1505799f3196d574b993ccd3f3291 至 c968dd77514eb8dfcfb50835cda3fdceba22c934（共 3 提交 4 文件，无截断），保留 MIT 许可、历史 fork 专有差异及 Lolomi 既有规则并集，仅按范围适配并与旧来源并存，不整仓覆盖。


基于 [yoimiya-kokomi/miao-plugin](https://github.com/yoimiya-kokomi/miao-plugin/commit/8ba68eb2623e24d6fd782611be32211ecc6ce623)（SHA `8ba68eb2623e24d6fd782611be32211ecc6ce623`，MIT 许可，已由 GitHub license API 及本地 `plugins/genshin/panel/miao/LICENSE` 核实）的公开展柜机制，扩展原神与星铁自定义展柜 URL、显示名称及多格式兼容；既有数据源保持不变，配置由主人鉴权保存，请求仅发送公开 UID 且不附带账号凭据；仅限当前适用范围，未全量移植旧插件。


来源说明：参考 [NotIvny/ark-plugin](https://github.com/NotIvny/ark-plugin/commit/03a2bf80206cbd30eec87b34be0cfb7c3f6ac3a2)（`6648f33af7f99a6ac9d217429bdc1c4a45700756` → `03a2bf80206cbd30eec87b34be0cfb7c3f6ac3a2`，MIT 许可，已由 GitHub license API 及本地 `plugins/genshin/rank-statistics/LICENSE` 核实）。此处仅补全既有装备快照的比较结果，以独立 Bun/TS 实现属性、评分、同口径伤害差额、历史卡附表及完整对比文字。两边均按当前规则重算，并非历史实战记录；整份比较要求同角色/元素，仅伤害条目额外要求同敌人、engine 与伤害语义键，不匹配或缺失项不计为 0。未移植 backup rank wrapper 与旧 JS 层，也不代表采用整库。 装备快照文字比较按页完整读取，每页最多120数据行以遵守消息节点预算；图片超出inline预算时沿用GPU高低分辨率机制，预算仍不足则转为文字提示，不使用软件渲染。

原维护源 https://github.com/luleill/lolomi-calc（镜像 https://gitee.com/land-route_lu/lolomi-calc），固定提交 af5f560edb543de37668693728ebf09a1fd6ed35。本次基于既有 Bun/TS 计算架构局部适配萍末/青枰V3、队伍增益、炎烈狮牙/吹葭/金滕之镗及五预设，保留 Miao 并集、历史专有实现与原 Mulan/MIT 软件许可，并独立修复共享武器同效果仅取最高值、金滕璃月加成资格及萍末二命队伍门控。资源方面仅按实际消费者局部采用：炎烈狮牙原有图片与上游一致予以保留；吹葭 icon 复用既有萍末专武同 blob 图片按新标准路径补齐，金滕之镗 icon 按固定来源补充；两把武器同步补充展示 data、武器索引与 alias 以接通完整面板与武器名单，同时保留旧目录及其他 Miao 条目。当前仅 icon 存在实际图片消费，不引入无人消费的 awaken/gacha，未消费的 desc 与宿主 patch 亦不采用（非上游全量采用）。原游戏文案及图像版权归原权利方所有，不由软件许可证推定。

参考 [https://github.com/TimeRainStarSky/Yunzai-genshin/blob/da517f891d38e4b7e2294139a81fe6f8031cf5e9/model/roleIndex.js](https://github.com/TimeRainStarSky/Yunzai-genshin/blob/da517f891d38e4b7e2294139a81fe6f8031cf5e9/model/roleIndex.js) 中 exLine 20（GPL-3.0 沿用既有许可），限定采用范围：仅将 id 20 加入既有供奉展示白名单，保留服务端返回的具名且 0..100 整数等级的供奉与官方分组聚合关系，缺名称不伪造。本项目为独立 Bun/TS 适配，未复制源码、不整仓覆盖，亦非全量同步。

原神数据源备用回退记录：参考 Lolomi（https://github.com/luleill/lolomi-calc/commit/2ce0b09b2f0df7fc95dd5958e2e13beb51aaa72d，Mulan/MIT 协议）中的部分回退逻辑，仅在缺失 talentData 时回退至既有 Miao 元数据，并保留角色身份校验机制。本记录非本轮唯一来源（本轮另有 Miao 卡池备用源更新见下一段记录），且仅作局部回退参考，未整库采用，亦未接通真实队友数据。

原神首装卡池日历的备用匿名下载源已从 d0048a0ac0459fc2739279fb020cd977f3afbdbe 更新至 [https://github.com/yoimiya-kokomi/miao-plugin/commit/3c448ed204efb76657a8cfcca6ca9d133e12a269](https://github.com/yoimiya-kokomi/miao-plugin/commit/3c448ed204efb76657a8cfcca6ca9d133e12a269) 。当前已核实其许可为 MIT（历史文档曾误称为 AGPL，此次新增记录明确当前许可为 MIT，不修改历史记录），卡池数据包含 7.3 下半。本次仅同步既有备用下载消费者，非整库采用；固定文件字节数与 SHA256 已一并核对更新，拒绝重定向、超长及无效回包的校验机制保持不变，宿主仍优先消费内置 pool 以避免覆盖历史 fork 卡池。

基于固定版本 Lolomi（https://github.com/luleill/lolomi-calc/commit/2ce0b09b2f0df7fc95dd5958e2e13beb51aaa72d），保留原 Mulan/MIT 来源许可，用于适配既有单角色面板队伍条目的 RealTeam 真实队友参数。
