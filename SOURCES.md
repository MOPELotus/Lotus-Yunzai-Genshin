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
