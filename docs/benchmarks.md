# 验证与边界 · Benchmarks and limits

[中文首页](../README.md) · [English](../README.en.md)

<a id="ptc-0169"></a>
## v0.16.9 · PTC · DeepSeek Flash · 2027-01-02 (UTC+8)

**合计省 3.68%，主要来自制表。** 两版规定任务均完成 576/576。严格检查还排除错误、漏用必要技能、重复调用、多余步骤和未显示必要结果的情况。0.16.9 唯一的过程失分是一次计算多走了 `run_code`，没有内层分派，最终数值正确。

**Estimated cost fell 3.68%, mostly on spreadsheet exports.** Both builds completed all 576 tasks. Strict checks also rejected errors, missing required skills, repeated calls, unnecessary steps and missing visible results. The one strict miss in v0.16.9 was an extra `run_code` step during a calculation. It made no inner call and the answer was correct.

| PTC | 用户轮次 / Turns per build | v0.16.8 CNY | v0.16.9 CNY | 节省 / Saved | 严格通过 / Strict passes | 双方均严格通过时节省 / Saved on joint passes |
|---|---:|---:|---:|---:|---:|---:|
| 高思考 / High | 288 | 0.28599612 | 0.27631800 | 3.38% | 279 → 288 | 0.95% |
| 非思考 / Off | 288 | 0.25148284 | 0.24136984 | 4.02% | 276 → 287 | 0.75% |
| **合计 / Total** | **576** | **0.53747896** | **0.51768784** | **3.68%** | **555 → 575** | **0.86%** |

| 构建 / Build | 模型请求 / Calls | 输入 / Input | 命中 / Hits | 未命中 / Misses | 输出 / Output | 命中率 / Hit rate |
|---|---:|---:|---:|---:|---:|---:|
| High 0.16.8 | 472 | 2,575,903 | 2,454,656 | 121,247 | 28,914 | 95.2930% |
| High 0.16.9 | 466 | 2,459,550 | 2,339,200 | 120,350 | 27,296 | 95.1068% |
| Off 0.16.8 | 479 | 2,382,583 | 2,260,992 | 121,591 | 21,168 | 94.8967% |
| Off 0.16.9 | 467 | 2,255,342 | 2,136,192 | 119,150 | 19,874 | 94.7170% |
| **0.16.8** | **951** | **4,958,486** | **4,715,648** | **242,838** | **50,082** | **95.1026%** |
| **0.16.9** | **933** | **4,714,892** | **4,475,392** | **239,500** | **47,170** | **94.9204%** |

### 哪些任务更省钱 / Cost by task

| 任务 / Task | 每版轮次 / Turns | v0.16.8 CNY | v0.16.9 CNY | 费用变化 / Cost change | 严格通过 / Strict passes |
|---|---:|---:|---:|---:|---:|
| 表格导出 / Spreadsheet export | 80 | 0.11671044 | 0.09392616 | −19.52% | 62 → 80 |
| 其他工具任务 / Other tool tasks | 276 | 0.29697904 | 0.29852768 | +0.52% | 273 → 276 |
| 记忆、计算等 / No tool required | 220 | 0.12378948 | 0.12523400 | +1.17% | 220 → 219 |

非导出任务合计贵 0.71%。20 对长对话中 14 对省钱、6 对多花。两版都严格通过的 554 对省 0.86%，请求步数相同的 563 对省 1.06%。这些筛选结果用于判断重试和错误的影响，不能替代完整任务的费用。新版 3 轮有数字或标签歧义，若全部扣分仍有 572 轮严格通过。两版分别有 39 和 37 轮历史查询的参数未明确时段，实际使用时还应核对来源和日期。

Non-export turns cost 0.71% more overall. Of 20 paired conversations, 14 cost less and 6 cost more. The 554 pairs that passed both strict checks saved 0.86%. The 563 pairs with equal step counts saved 1.06%. These subsets help explain the effects of retries and errors. Treating all three ambiguous numbers or labels as failures would leave v0.16.9 with 572 strict passes. Historical lookups omitted an explicit period in 39 and 37 turns respectively. Check dates against real sources.

### 缓存压力 / Cache stress

输入减少的 459 对中，177 对费用更高，其中 64 对的输出也没有增加。某轮输入从 11,698 降至 11,390，输出从 101 降至 91，未命中却从 306 增至 510，费用上涨 16.40%。若旧版不变，新版只需再有 20,196 个命中 token 转为未命中就会抵消 0.01979112 元的净节省。

Of 459 pairs with fewer input tokens, 177 cost more. In 64 of those, output did not increase either. One turn used 11,390 input tokens instead of 11,698 and 91 output tokens instead of 101. Misses rose from 306 to 510 and cost rose 16.40%. With everything else fixed, converting another 20,196 hits to misses on v0.16.9 alone would erase its CNY 0.01979112 net saving.

| 独立测试，每格 6 次 / Six requests per cell | 0.16.8 命中 / 未命中 / 输出 | 0.16.8 CNY | 0.16.9 Hits / Misses / Output | 0.16.9 CNY |
|---|---:|---:|---:|---:|
| 冷启动 / Cold | 0 / 35,325 / 435 | 0.03706500 | 0 / 34,683 / 428 | 0.03639500 |
| 原样复用 / Warm | 34,176 / 1,149 / 435 | 0.00357252 | 33,533 / 1,150 / 427 | 0.00352866 |
| 改开头的会话标识 / Changed prefix | 0 / 35,325 / 430 | 0.03704500 | 0 / 34,683 / 427 | 0.03639100 |

另取六个固定历史位置，每次只发首个非思考请求。只改开头的会话标识，新版费用就变为热缓存时的 **10.31 倍**。主测 40 段正常会话每段只发一次请求头，首请求后单次未命中最高为 674 → 668。压力样本刻意改变前缀，未计入主测费用或完成率。

We took the first non-reasoning request at each of six fixed points in long histories. Changing only the leading session identifier raised v0.16.9 cost to **10.31×** its warm cost. In the 40 ordinary sessions, each sent its header once. The largest miss count after the first request fell from 674 to 668. This deliberate prefix change is a separate stress test.

### 方法与限制 / Method and limits

真实模型回执来自 DSH Desktop 0.3.0-rc.5 的 `deepseek-flash`。每轮 4 段 28 轮和 1 段 32 轮，分别测试高思考和非思考，再反转出场顺序各跑一次。主测共 1,884 次请求，完整会话逐轮配对，中断片段不混入结果。使用 48 个模拟工具、20 个模拟技能和受限静态解释器。核对答案中的规定事实、操作、参数和可见回执，未验收真实文件内容或所有自由文本。多轮共享历史，不能视为独立抽样。

DSH Desktop 0.3.0-rc.5 supplied live `deepseek-flash` usage receipts. Four 28-turn conversations and one 32-turn conversation ran twice in each reasoning setting, reversing order on the second run. The main comparison includes 1,884 model requests from complete paired sessions. Interrupted fragments were excluded. We used 48 simulated tools, 20 simulated skills and a restricted static interpreter. Checks cover specified facts, operations, arguments and visible receipts. Real file contents and arbitrary prose were outside the checks. Turns share history.

两次版本对照都按[测试时的空闲价](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)计算。每百万 token 的命中输入、未命中输入、输出分别为 0.02、1、4 元，单列缓存写入为零。计入失败和纠正步骤，未核对账户实扣。数据来自发布前对应版本的路由代码。公开包保留独立包名和校准配置。0.16.9 标准模式只做 144 轮、233 步固定回放，模型可见内容与 0.16.8 一致。

Both studies use [off-peak prices at test time](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/) of CNY 0.02, 1 and 4 per million cached input, uncached input and output tokens respectively. Separate cache writes were zero. We counted failed and corrective steps and did not verify account debits. Measurements used the corresponding routing code before public packaging. The public build has its own package identity and calibration defaults. For Standard, v0.16.9 had only a fixed 144-turn, 233-step replay with identical model-visible content to v0.16.8.

### 开源包验收 / Public build checks

2027-01-03，公开版 `npm test` 通过 163/163。`npm run bench` 覆盖七套共 84 个合成案例，必需项 273 个，漏选 0。DSH 0.3.0-rc.5 隔离测试确认两种模式都能按步骤固定并恢复工具范围，回放、交错会话与释放检查均通过。公开包不内置个人校准样本。这些检查没有额外调用付费模型。

On 2027-01-03, the public build passed 163/163 tests. Seven synthetic suites covered 84 cases with zero missed requirements out of 273. Isolated DSH 0.3.0-rc.5 checks passed pinning and restoration in both modes, replay, interleaved sessions and disposal. The package ships without personal calibration samples. These checks made no additional paid model calls.

<a id="comparison-0168"></a>
## v0.16.7 → v0.16.8 · DeepSeek Flash · 2027-01-01 (UTC+8)

这是更早的独立对照。每种模式四个条件各 144 轮，分别为高思考、非思考、非思考拒绝重复查询、高思考放宽重复查询。共 3,990 次真实模型请求。严格检查涵盖操作错误、重复步骤和交付格式，当时单独统计漏用技能。两次测试的 v0.16.8 数据不可互换。

This earlier comparison used 3,990 model requests. Each mode ran 144 turns under each of four conditions. We tested high reasoning, reasoning off, reasoning off with repeat reads rejected and high reasoning with repeat reads allowed. Missing skills were counted separately in this study. Do not substitute one study’s v0.16.8 figures for the other’s.

| 模式 / Mode | v0.16.7 CNY | v0.16.8 CNY | 节省 / Saved | 完成 / Completed (576) | 加严 / Strict (576) | 未命中 / Misses | 命中率 / Hit rate |
|---|---:|---:|---:|---:|---:|---:|---:|
| 标准 / Standard | 1.27494288 | 0.46689484 | 63.38% | 557 → 576 | 472 → 576 | 940,756 → 237,743 | 82.19% → 93.96% |
| PTC | 0.72649744 | 0.57394108 | 21.00% | 540 → 560 | 454 → 551 | 286,812 → 251,983 | 95.92% → 95.32% |

标准模式的节省主要来自减少未命中。PTC 主要来自输出减少 21,364 个 token。仅比较双方都通过加严检查的轮次，标准与 PTC 分别省 53.93% 和 9.74%。这组对照的两个版本都开启了插件。

Fewer cache misses drove most of the savings in Standard. PTC benefited most from 21,364 fewer output tokens. Among turns passing both strict checks, Standard saved 53.93% and PTC saved 9.74%. Both builds had routing enabled.

## v0.16.6 · DeepSeek Flash · 2026-12-30 (UTC+8)

同一套四段 28 轮对话中，按回执折算的费用比关闭插件低 **22.59%（标准）** 和 **27.02%（PTC）**。与本次同场测试的 v0.16.5 相比，分别低 **42.57%** 和 **6.58%**。新版两种模式均通过 112/112 轮加严评分。

Across four 28-turn conversations, estimated cost fell **22.59% in Standard** and **27.02% in PTC** compared with the plugin disabled. Savings against v0.16.5 in the same run were **42.57%** and **6.58%**, respectively. Both modes passed all 112 strict checks.

### 主测 / Main comparison

在 DSH 0.3.0-rc.5 中调用真实的 `deepseek-flash`。每种模式、每个版本各用独立会话跑同样的四段对话，逐轮轮换请求顺序。共 672 轮、1,128 次模型请求。48 个业务工具和 20 项技能均为模拟，PTC 仅运行测试器支持的程序子集。基础评分检查答案、指定操作、参数和交付路径。加严评分还检查错误、意外或重复操作、技能误载、文件名格式、未经要求的交付和纯问答产生的额外请求。

We used the live `deepseek-flash` model in DSH 0.3.0-rc.5. Each build and mode ran the same four conversations in separate sessions, rotating request order each turn. The run covered 672 turns and 1,128 model requests. We simulated 48 business tools and 20 skills. The test runtime supports a subset of PTC programs. Basic scoring checked answers, required operations, arguments and delivery paths. Strict scoring also checked for errors, unexpected or duplicate actions, incorrect skill loads, filename formatting, unsolicited delivery and extra requests on text-only turns.

| 模式 / Mode | 版本 / Build | 答对 / Correct | 加严 / Strict | 请求 / Calls | 总输入 / Input | 命中 / Cached | 命中率 / Hit rate | 未命中 / Uncached | 输出 / Output | 估算费用 / CNY |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 标准 / Standard | 关闭 / Off | 112/112 | 108/112 | 197 | 1,831,906 | 1,767,296 | 96.47% | 64,610 | 13,199 | 0.15275192 |
| 标准 / Standard | 0.16.5 | 112/112 | 112/112 | 200 | 881,946 | 728,320 | 82.58% | 153,626 | 9,430 | 0.20591240 |
| 标准 / Standard | **0.16.6** | 112/112 | **112/112** | 180 | 904,319 | 834,816 | 92.31% | 69,503 | 8,013 | **0.11825132** |
| PTC | 关闭 / Off | 111/112 | 109/112 | 191 | 1,710,957 | 1,649,024 | 96.38% | 61,933 | 14,205 | 0.15173348 |
| PTC | 0.16.5 | 112/112 | 112/112 | 180 | 1,105,098 | 1,054,848 | 95.45% | 50,250 | 11,797 | 0.11853496 |
| PTC | **0.16.6** | 112/112 | **112/112** | 180 | 1,051,224 | 1,001,984 | 95.32% | 49,240 | 10,364 | **0.11073568** |

按测试当日 [DeepSeek 官方空闲时段价格](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)计算，人民币费用 =（命中输入 × 0.02 + 未命中输入 × 1 + 输出 × 4）÷ 1,000,000。总输入包括历史和缓存读取，未命中为总输入减缓存读取。计入所有有回执的请求，包括未通过和多余操作。节省率 = 1 − 新版总费用 ÷ 同模式对照组总费用。金额按 API 公开价折算，未核对账户实扣。

Using [DeepSeek’s off-peak rates](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/) on the test date, estimated CNY = (cached input × 0.02 + uncached input × 1 + output × 4) ÷ 1,000,000. Input includes history and cache reads. Uncached input equals total input minus cache reads. We counted every request with a usage receipt, including failed checks and extra actions. Savings equal 1 − total cost for v0.16.6 ÷ total cost for the baseline in that mode. We did not verify account charges.

- **标准 / Standard** · 相比 v0.16.5，工具列表发送次数从 71 次降至 36 次。总输入增加 2.54%，但未命中输入减少 54.76%，输出减少 15.03%。新版比关闭插件仍多出 4,893 个未命中输入 token。 / Compared with v0.16.5, tool list transmissions fell from 71 to 36. Total input rose 2.54%, while uncached input fell 54.76% and output fell 15.03%. Uncached input still exceeded the plugin-off baseline by 4,893 tokens.
- **PTC** · 相比 v0.16.5，SDK 更新从 75 次降至 71 次，技能目录发送从 31 次降至 23 次。未命中输入减少 2.01%，输出减少 12.15%。输出减少贡献了大部分费用差额。 / SDK updates fell from 75 to 71 and skill catalog transmissions from 31 to 23. Uncached input fell 2.01% and output fell 12.15% versus v0.16.5. Lower output accounted for most of the cost difference.

### 32 轮压力复测 / Separate 32-turn stress test

该组用于调优，覆盖多次更正、历史回顾、重新查询、连续导出和交付。首次标准模式下，关闭插件、v0.16.5、初稿的估算费用分别为 0.03966348、0.09769484、0.05829896 元。初稿比关闭插件贵 **46.98%**。首次 PTC 三组依次为 0.05304492、0.03549964、0.03415156 元。调整计算追问、笔记更新、表格导出和交付时的工具选择后，用相同题目和评分规则重新测试全部三组。下表仅列复测，未并入主测。

This set informed tuning and covered repeated corrections, recall, fresh lookups, successive exports and delivery. Initial Standard estimates for Off, v0.16.5 and the draft were CNY 0.03966348, 0.09769484 and 0.05829896. The draft cost **46.98% more** than Off. Initial PTC estimates in the same order were CNY 0.05304492, 0.03549964 and 0.03415156. After adjusting tool selection for calculations, note updates, exports and delivery, we reran all three groups with the same tasks and scoring rules. The table shows the rerun only, excluded from the main comparison.

| 模式 / Mode | 版本 / Build | 答对 / Correct | 加严 / Strict | 请求 / Calls | 总输入 / Input | 命中 / Cached | 命中率 / Hit rate | 未命中 / Uncached | 输出 / Output | 估算费用 / CNY |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 标准 / Standard | 关闭 / Off | 32/32 | 32/32 | 58 | 543,772 | 525,952 | 96.72% | 17,820 | 3,422 | 0.04202704 |
| 标准 / Standard | 0.16.5 | 32/32 | 32/32 | 58 | 295,251 | 226,560 | 76.73% | 68,691 | 2,623 | 0.08371420 |
| 标准 / Standard | **0.16.6** | 32/32 | **32/32** | 53 | 271,486 | 252,416 | 92.98% | 19,070 | 2,183 | **0.03285032** |
| PTC | 关闭 / Off | 32/32 | 31/32 | 56 | 507,774 | 490,752 | 96.65% | 17,022 | 3,638 | 0.04138904 |
| PTC | 0.16.5 | 32/32 | 31/32 | 53 | 393,249 | 377,600 | 96.02% | 15,649 | 3,653 | 0.03781300 |
| PTC | **0.16.6** | 32/32 | **32/32** | 53 | 332,706 | 318,592 | 95.76% | 14,114 | 3,139 | **0.03304184** |

复测中，新版标准模式相对关闭插件省 **21.84%**，相对 v0.16.5 省 **60.76%**。PTC 分别省 **20.17%** 和 **12.62%**。两种模式均完成 21/21 次指定操作。

In the rerun, Standard saved **21.84%** versus Off and **60.76%** versus v0.16.5. PTC saved **20.17%** and **12.62%**, respectively. Each mode completed all 21 requested operations.

### 结果边界 / Limits

主测每段只实跑一次，使用压力组调优前的模型回执。调优后以固定答复和工具输入回放主测，标准和 PTC 各 180 次请求的工具声明、系统更新、可见技能和注入消息均与调优前一致。回放不算新的模型实测。输出长度和缓存状态会波动，短对话、不同工具目录或频繁切换写操作时可能更贵。未测试真实业务系统或实际文件交付。

Each main conversation ran once per build and mode. The main table uses receipts from before the stress-test adjustments. Replaying fixed replies and tool inputs after tuning produced matching declarations, system updates, visible skills and injected messages across 180 requests in each mode. Replay added no live measurements. Output length and cache state vary. Shorter conversations, different catalogs or frequent switches between write operations may cost more. We did not exercise live business systems or deliver real files.

## v0.16.5 · DeepSeek Flash · 2026-12-30 (UTC+8)

使用 DSH 0.3.0-rc.5 和真实 DeepSeek Flash。每种模式分别运行全量、v0.16.4 和 v0.16.5 三组独立会话，每组四段，每段 28 轮，逐轮轮换请求顺序。共 672 轮、1,153 次模型请求。48 个业务工具和 20 项技能全部模拟，导出与交付只校验参数和回执。第 25–27 轮限定只用对话记录，两段采用不同说法，第 28 轮要求重新查询。PTC 程序仅支持测试器可验证的调用子集。

按回执累计每次请求的全部输入，包括历史和缓存读取。未命中量为输入减缓存读取，命中率按总量计算。节省率为 1 减候选输入与同模式基线输入之比。命中量和节省率都不能直接换算成费用。基础判分核对答案要点、指定操作及其输入，排除混入其他主题的摘要。加严判分同时检查意外操作、重复调用、错误、误载技能、文件名格式、未请求交付及纯问答的额外请求。

Each mode ran four independent 28-turn conversations per build on DSH 0.3.0-rc.5. We rotated request order across the full catalog, v0.16.4 and v0.16.5 for each turn. DeepSeek Flash served 1,153 requests across 672 turns. All 48 business tools and 20 skills were synthetic. Export and delivery checks used simulated receipts. The test runtime accepts a limited subset of PTC programs. Turns 25–27 asked for recall only, with alternate wording in two conversations. Turn 28 requested fresh data.

Input includes history and cache reads. The hit rate is total cache reads divided by total input. Uncached input is the difference. Savings use the indicated baseline in the same mode. The strict score also checks for errors, unexpected or duplicate actions, incorrect skill loads, filename formatting, unsolicited delivery and extra requests for text-only answers. Token savings do not predict billing savings.

| 模式 / Mode | 对照 / Build | 答对 / Correct | 加严 / Strict | 输入 / Input | 缓存命中 / Hit rate | 未命中 / Uncached | 输出 / Output | 请求 / Calls |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| PTC | 全量 / Full | 111/112 | 107/112 | 1,719,430 | 96.39% | 62,086 | 13,941 | 192 |
| PTC | 0.16.4 | 112/112 | 112/112 | 1,249,938 | 95.42% | 57,234 | 11,777 | 180 |
| PTC | **0.16.5** | **112/112** | **112/112** | **1,096,146** | **95.39%** | **50,514** | **11,470** | **180** |
| 标准 / Standard | 全量 / Full | 111/112 | 109/112 | 1,871,546 | 96.49% | 65,722 | 12,875 | 201 |
| 标准 / Standard | 0.16.4 | 112/112 | 112/112 | 894,179 | 82.57% | 155,875 | 9,789 | 200 |
| 标准 / Standard | **0.16.5** | **112/112** | **112/112** | **925,605** | **82.67%** | **160,421** | **10,606** | **200** |

PTC 相对全量少输入 **36.25%**，上一版少输入 27.31%。新版比上一版少 153,792 个输入 token（12.30%），四段分别少 39,289、24,738、28,357 和 61,408。未命中量少 6,720（11.74%），命中率从 95.42% 到 95.39%。两版均有 75 次含 SDK 的系统更新，这些更新的正文合计从 79,210 缩至 40,506 个字符。四次首请求合计输入从 9,101 降至 8,568。两版各完成 68/68 次操作，含 16 次导出和 4 次交付。20/20 项首次配套技能读取完整，无重复读取。

标准模式相对全量少输入 **50.54%**，本次比 v0.16.4 多输入 31,426（3.51%），输出增加 817。固定相同回复回放时，标准模式 200 次请求的新旧版本内容一致。真实模型回复会随会话变化，后续请求又会携带此前的回复。本轮没有证据表明标准模式进一步节省。

PTC used **36.25%** less input than the full catalog, up from 27.31% in v0.16.4. It used 153,792 fewer input tokens than v0.16.4 (12.30%) and 6,720 fewer uncached tokens (11.74%). Both builds sent 75 system updates containing the SDK. Their combined text shrank from 79,210 to 40,506 characters. First requests across four sessions fell from 9,101 to 8,568 tokens in total. Each routed PTC build completed all 68 requested operations, including 16 exports and four handoffs, with all 20 first skill loads complete. Total turn time was similar at 103.53 and 104.02 seconds.

Standard used **50.54%** less input than the full catalog but 3.51% more than v0.16.4. All 200 Standard requests matched between builds when we replayed fixed replies. Live outputs increased by 817 tokens, and later requests included earlier replies. The run does not establish a Standard improvement.

### 另测 32 轮 / Separate 32-turn stress test

另跑一组 32 轮 PTC 压力对话，覆盖多次更正、历史回顾、主动刷新、连续导出与明确交付。首测全量、v0.16.4 和初稿的输入分别为 492,959、1,658,703、597,048，加严通过 32、31、31 轮。初稿第 29 轮在三个正确编号之外附带了过期编号。收紧已有信息复述、合计和只问最新值的识别后，以相同题目和判据交替复测两版。v0.16.4 与 v0.16.5 分别为 1,679,020 和 382,607 输入，未命中 55,340 和 15,631，命中率 96.70% 和 95.91%，模型请求 59 和 53 次。基础均通过 32/32，加严为 30/32 和 32/32。旧版有两轮重复查询。新版 21/21 次操作正确，配套技能首次完整读取 5/5。旧版在 6 轮重新展示全量工具，长历史放大了开销。该组已用于调试，77.21% 的降幅只适用于此组，单列且不合并到主结果。

The first draft returned a superseded ID alongside the three requested IDs. We adjusted how the router recognizes supplied facts, arithmetic and requests for the latest values in the conversation. A paired rerun used the same 32 tasks and scoring criteria. v0.16.4 and v0.16.5 used 1,679,020 and 382,607 input tokens respectively. Uncached input fell from 55,340 to 15,631. Both answered 32/32 correctly. The strict score rose from 30/32 to 32/32. The older build exposed the full catalog on six turns and repeated two lookups. This diagnostic set informed tuning, so we report the 77.21% reduction separately.

### 验证范围 / Verification scope

原题实测后的改动以固定回复检查，180 次 PTC 请求与实测候选一致。开源版和本地实测版在两套题上的 233 次 PTC、258 次标准模式请求也逐项一致。离线回放只核对请求内容，不计为新的模型实测。上述结果受任务分布、模型输出和缓存状态影响。

After tuning, all 180 PTC requests on the original scenarios matched the measured candidate under fixed replies. The source build and the tested local build also matched across 233 PTC and 258 Standard requests on both sets. These offline checks compare request contents only. Results vary with the workload, model output and cache state.

## v0.16.3 · 长对话 / Long conversations

每个版本、每种模式独立运行四段 28 轮对话，覆盖资料更正、跨领域查询、表格导出和交付。第 25–27 轮只回顾对话，其中两组改用不同措辞，第 28 轮重新查询天气。DSH 0.3.0-rc.5，真实 DeepSeek Flash，48 个模拟业务工具与 20 项模拟技能。没有访问真实业务账号或交付实际文件。

Four independent 28-turn conversations per mode and build. Each included corrections, cross-domain lookups, simulated exports and handoffs, then three history-only questions and one fresh weather lookup. Two conversations used alternative phrasing for recall. The model and usage receipts were real. All 48 business tools and 20 skills were simulated.

| 模式 / Mode | 路由 / Build | 通过 / Passed | 输入 / Input | 缓存命中 / Hit rate | 未命中 / Uncached | 请求 / Requests |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Standard | 全量 / Full | 110/112 | 1,882,198 | 96.55% | 64,982 | 200 |
| Standard | 0.16.2 | 112/112 | 974,646 | 75.44% | 239,414 | 204 |
| Standard | RC5 | 112/112 | 939,018 | 75.12% | 233,610 | 201 |
| Standard | RC7 | 112/112 | 907,451 | 78.86% | 191,803 | 201 |
| Standard | **0.16.3 (RC9)** | **112/112** | **893,429** | **82.57%** | **155,765** | **200** |
| PTC | 全量 / Full | 111/112 | 1,780,626 | 96.45% | 63,250 | 195 |
| PTC | 0.16.2 | 112/112 | 1,663,675 | 95.33% | 77,627 | 194 |
| PTC | RC5 | 112/112 | 1,335,400 | 95.42% | 61,160 | 200 |
| PTC | RC7 | 112/112 | 1,209,661 | 95.30% | 56,893 | 180 |
| PTC | **0.16.3 (RC9)** | **112/112** | **1,216,983** | **95.31%** | **57,047** | **180** |

- 第一批交替测试全量、0.16.2、RC5、RC7 和 RC8。第二批同题交替测试 RC7 和 RC9。表中 RC7 与 RC9 取第二批，其他三行取第一批。实测为发布前 RC9 的路由逻辑，开源包另做离线验收，不带本机校准样本。
- The first batch rotated Full, 0.16.2, RC5, RC7 and RC8. The second paired RC7 and RC9 on the same tasks. RC7 and RC9 in this table come from batch two. Other rows come from batch one. The release uses the tested RC9 routing logic. The public package was checked offline and contains no private calibration samples.
- 标准模式相对 RC7 的缓存命中率极差从 8.37 缩至 0.47 个百分点。收益集中在明确只凭前文回答的连续追问，前 24 轮未命中输入合计仅相差 38 个 Token。全量声明固定，更容易命中缓存。输入总量、未命中量和实际费用应分开看。
- The spread in Standard cache hit rates narrowed from 8.37 to 0.47 percentage points versus RC7. Most of the gain came from history-only turns. Across the first 24 turns the difference in uncached input was just 38 tokens. A static full catalog can have a higher hit rate and fewer uncached tokens. Total input savings are not cost savings.
- 与同期 RC7 相比，标准模式总耗时从 156.55 秒降至 148.73 秒，PTC 从 143.41 秒增至 146.20 秒。PTC 沿用同一路由逻辑，输入多 0.61%。两种模式在 RC9 下各完成 68 次指定操作、20 次首次完整技能呈现，均未重读技能。仅凭这些样本不能保证其他模型、工具目录或语言的表现。
- Against RC7 in the same batch, cumulative Standard time fell from 156.55 to 148.73 seconds. PTC rose from 143.41 to 146.20 seconds with 0.61% more input under the same PTC routing logic. Each RC9 mode completed 68 required operations and presented 20 first-use skills in full without rereading. Results vary by model, language and catalog.
- 离线验证 / Offline checks · 131 public tests, 84 labeled routing tasks, all 273 required capabilities retained, six full fallbacks. Both host modes checked on DSH 0.3.0-rc.5. Earlier versions and shorter tasks below use different protocols.

## GPT-6.3 Astra · v0.16.2-rc.1 · 全量与按需加载 / Full catalog vs. on demand

这是 Astra 最后一次同时包含全量加载与按需加载的长对话测试。全量组关闭路由，按需组使用 v0.16.2-rc.1。每组每种模式各跑一段 20 轮对话，涵盖信息更正、笔记检索、PDF、行情、表格导出和跨领域追问。DSH 0.3.0-rc.5 隔离环境使用 48 个模拟业务工具和 20 项模拟技能，每步带上当前声明与完整对话历史。输入包含缓存读取，保留未通过轮次的用量。

This was the last Astra long-conversation test with a full-catalog baseline. Each mode ran one 20-turn conversation with routing disabled and another with v0.16.2-rc.1. Tasks included corrections, note searches, PDFs, market data, spreadsheet exports and cross-domain follow-ups. The isolated DSH 0.3.0-rc.5 setup used 48 simulated tools and 20 simulated skills. Each request included current declarations and full conversation history. Totals include cache reads and failed turns.

| 模式 / Mode | 全量输入 / Full | 按需输入 / Routed | 少用 / Fewer tokens | 降幅 / Reduction | 通过轮数 / Turns passed | 请求 / Requests |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Standard | 237,175 | 106,603 | 130,572 | 55.05% | 20/20 → 20/20 | 35 → 35 |
| PTC | 542,889 | 134,489 | 408,400 | 75.23% | 20/20 → 15/20 | 34 → 33 |

PTC 按需组第 9、11、12、13、19 轮未通过。75.23% 描述全部 20 轮的输入差异，无法据此推算完成同等任务时的节省量。两图的插件版本、任务和轮数不同。

The routed PTC run failed turns 9, 11, 12, 13 and 19. The 75.23% difference covers all 20 turns. It does not estimate savings at equal task completion. The Flash and Astra tests used different builds, tasks and conversation lengths.

## 0.15.0 · Release checks

| Host | Runtime | Standard | PTC |
| --- | --- | --- | --- |
| DSH 0.3.0-rc.4 | Node.js 24.22.3 | Pass | Pass |
| DSH 0.3.0-rc.5 | Desktop Electron in Node mode | Pass | Pass |
| DSH 0.4.0-alpha.1 | Node.js 24.22.3 | Pass | Pass |

The offline integration suite uses installed DSH modules, in-memory sessions and synthetic registries. It checks the projection, session replay, isolated scopes, explicit recovery, related turns, skill updates, new registrations, removal, PTC binding order and UI slot registration. It does not drive the daily desktop profile or call an external model.

- `npm test` runs 113 checks. Both host modes also exercise automatic calibration with synthetic usage counters and real registry declarations. This checks matching and display behavior. Measuring accuracy requires real provider usage. The browser examples in the README use the actual UI component with anonymized test counts.
- `npm run bench` evaluates 84 labeled tasks, covering 273 required capability occurrences across seven suites. All 273 were retained. Six tasks kept the full catalog. Keeping everything counts as retaining capabilities.
- The labels check availability. They do not establish that a model will choose the right tool, that tool calls will succeed, or that every language or newly installed plugin will be recognized.
- The 0.3 PTC adapter reads matching argument and output maps. The 0.4 alpha adapter recognizes per-tool signatures. Unrecognized declarations can leave the panel without a tool count.

### 0.15.0 路由复测 · Routing checks

- 覆盖外部消息翻译、翻译后导出表格、查股价后发邮件和只点名一个 MCP 工具。连续追问会检查保留的能力，切换任务时检查是否混入上轮工具。模型能看见工具，并不保证它会选对操作或参数。
- The PTC checks verify that fixed declarations stay available and identical optional schemas can share types. Stable prefixes can help cache reuse. The provider determines actual cache hits.

## v0.15.0 · 全量与按需加载 / Full catalog vs. on demand

相同的真实模型、DSH 0.3.0-rc.5、48 个模拟业务工具和 20 条技能摘要。关闭插件时保留全量，开启时使用 v0.15.0 正式版。每种模式各运行两轮，每轮 5 项任务，第二轮交换先后顺序。查价与导出共用上下文，其他任务独立开始。统计至生成译文或目标业务工具收到正确输入，包含技能读取和缓存读取。每组均完成 10/10 项检查，累计有 14 次模型用量回执。3 次未返回用量的网络重试未计入。未执行真实文件操作或三维建模。

| 两轮输入合计 / Input over two runs | 标准全量 / Standard full | 标准按需 / Routed | PTC 全量 / Full | PTC 按需 / Routed |
| --- | ---: | ---: | ---: | ---: |
| 翻译 / Translation | 7,182 | 934 | 10,862 | 2,318 |
| 查价 / Quote | 14,418 | 2,898 | 21,819 | 5,584 |
| 追问导出 / Excel follow-up | 14,552 | 6,333 | 41,858 | 6,917 |
| PDF 提取 / Extraction | 7,162 | 1,374 | 10,842 | 2,686 |
| 建模 / 3D modeling | 7,178 | 1,470 | 10,858 | 2,846 |
| **合计 / Total** | **50,492** | **13,009** | **96,239** | **20,351** |

两轮标准模式分别为 25,246 → 7,409 和 25,246 → 5,600。PTC 分别为 47,423 → 10,176 和 48,816 → 10,175。按两轮总量计算，标准减少 74.2%，PTC 减少 78.9%。保留了导出时的高用量回执。这里统计输入，未测量完整长对话的节省比例。

With the same live model, DSH 0.3.0-rc.5, 48 simulated operations and 20 skill summaries, we compared the full catalog with the v0.15.0 release. Each arm ran five tasks twice in opposite order and passed all ten checks, with 14 metered requests. We counted reported input through the translation or first correct business call, including skill reads and cached input. The export followed the quote in context. Other tasks started fresh. Three unmetered network retries were excluded. High usage during exports remained in the totals. These short tasks do not measure long conversations or end-to-end file creation.

## v0.15.0 · PTC 正式版对照 / Release comparison

![PTC input across 11 cases for each build](benchmark.svg)

同一真实模型与 DSH 0.3.0-rc.5，使用 48 个模拟业务工具和 20 条技能摘要。三版各跑 11 组，查价和追问导出各跑三次，另测翻译、PDF 提取、建模、翻译后导出和查价后等候邮件地址。每组统计至翻译完成或首次正确调用目标业务工具，含技能读取与参数被拒后的重试。无用量回执的网络重试不计入。

| 版本 / Build | 输入 / Input tokens | 模型请求 / Requests | 参数被拒 / Rejections | 缓存读取 / Cached input | 通过 / Passed |
| --- | ---: | ---: | ---: | ---: | ---: |
| v0.14.1 | 35,023 | 21 | 2 | 8,448 | 11/11 |
| v0.15.0 初版 / Candidate | 30,822 | 20 | 1 | 10,624 | 11/11 |
| **v0.15.0 正式版 / Release** | **28,644** | **19** | **0** | **1,280** | **11/11** |

| 分组 / Input by group | v0.14.1 | Candidate | Release |
| --- | ---: | ---: | ---: |
| 查价与导出 1 · Quote and export 1 | 10,255 | 6,297 | 6,241 |
| 查价与导出 2 · Quote and export 2 | 8,276 | 8,159 | 6,244 |
| 查价与导出 3 · Quote and export 3 | 6,380 | 6,295 | 6,244 |
| 翻译 · Translation | 1,159 | 1,159 | 1,159 |
| 提取文字 · PDF | 1,348 | 1,348 | 1,343 |
| 建模 · 3D model | 1,446 | 1,446 | 1,423 |
| 翻译后导出 · Translate to Excel | 2,837 | 2,828 | 2,818 |
| 查价后等待 · Quote before email | 3,322 | 3,290 | 3,172 |

正式版比旧版少用 **18.2%**，比初版候选少用 **7.1%**。其中有重试次数和服务端计数波动的影响。第三轮三版均请求四次，这一轮正式版比旧版少用 **2.1%**。缓存读取差异大，不能从总输入直接推算费用。

The same live model used an isolated DSH registry with 48 simulated operations and 20 skill summaries. The three quote-to-export rounds rotated build order. The harness followed the catalog rules, retained the previous catalog and summarized prior skill reads beside a simulated quote. We counted reported input through the translation or first correct business call, including skill reads and parameter retries. Unmetered network retries were excluded. Results measure selection and arguments, with no real trading, mail or CAD effects. The workbook check used an in-memory round trip.

All three builds passed 11 checks. Total input fell 18.2% from v0.14.1 and 7.1% from the first candidate. Part of that difference came from fewer retries. In round three, each build made four requests and the reduction from v0.14.1 was 2.1%. Cache reads and provider counters varied. The test cannot establish a general cost reduction.

In a separate local replay of 420 assemblies per build and mode, median / p95 PTC assembly times were 1.30 / 1.84 ms, 1.27 / 1.75 ms and 1.29 / 1.71 ms respectively. Standard declarations and skill catalogs matched the candidate. These timings exclude model and network latency.

## v0.15.0 初版候选与全量对照 / Earlier candidate vs full catalog

下列数据保留初版候选的原始测试。脚本当时将技能设为可选，和宿主的技能规则有冲突。上面的正式版对照已统一规则。标准模式的筛选结果保持不变。

The following measurements predate the final PTC change. The earlier script called skills optional even when host guidance required them. The release comparison above removed that conflict. A separate replay of that earlier script measured 6,724 / 2,903 / 4,305 tokens for the three builds on the quote-and-export pair. Those counts are excluded from the release comparison.

同一真实模型，DSH 0.3.0-rc.5 隔离环境，48 个模拟业务工具、20 条技能摘要。与全量相比，标准模式累计输入减少 **83.2%**，PTC 减少 **77.1%**。与 v0.14.1 相比，首轮标准模式少用 2,942 tokens，PTC 多用 6,578 tokens。下表保留首轮全部结果，每项各跑一次。

| 模式 / Mode | 任务 / Task | 全量 / Full | v0.14.1 | v0.15.0 初版 |
| --- | --- | ---: | ---: | ---: |
| Standard | 翻译 · Translation | 4,204 | 466 | 466 |
| Standard | 股价 · Stock price | 15,432 | 2,511 | 1,451 |
| Standard | 追问导出 · Follow-up to Excel | 11,482 | 5,198 | 3,316 |
| Standard | 提取文字 · PDF | 4,204 | 686 | 686 |
| Standard | 建模 · 3D model | 4,204 | 734 | 734 |
| **Standard** | **总计 · Total** | **39,526** | **9,595** | **6,653** |
| PTC | 翻译 · Translation | 5,430 | 1,158 | 1,158 |
| PTC | 股价 · Stock price | 18,532 | 1,372 | 4,925 |
| PTC | 追问导出 · Follow-up to Excel | 14,944 | 1,561 | 4,586 |
| PTC | 提取文字 · PDF | 5,420 | 1,344 | 1,344 |
| PTC | 建模 · 3D model | 14,476 | 1,442 | 1,442 |
| **PTC** | **总计 · Total** | **58,802** | **6,877** | **13,455** |

**计数范围** 每题累计服务商返回的输入量，包括缓存读取和中途读取技能的请求。计数截至翻译完成，或模型给出正确的目标工具与关键参数。没有执行真实交易、联网查询或建模，也没有统计业务工具执行后的完整回答。追问沿用行情会话和固定的模拟结果。GIF 另用 24 条摘要演示三轮切换。

**Method.** One model route, low reasoning effort, a 550-token output limit and 48 simulated operations plus the host skill loader. Only routed arms included the recovery tool. The harness sent isolated DSH declarations, the SDK when applicable, a skill catalog when emitted and a short task instruction. Skill calls received structured function outputs with simulated guidance. PTC selections were parsed from direct calls, without executing arbitrary code. The follow-up used a fixed prior quote. Each other task started a new session. The full, previous and current builds all passed the five selection checks in each mode. One connection retry without usage in the PTC 3D test is excluded. An earlier pilot flattened tool results into text and produced repeated reads. It was discarded for every arm before the structured run.

### 为什么 PTC 有波动？ / PTC variability

查价和追问导出是首轮两版输入不同的两题。以下单独复测两次，调换新旧版顺序，核对同一版本首个请求的内容一致。每格为两题的累计输入和模型请求数，复测没有混入上图。

| 模式 / Mode | 版本 / Build | 首轮 / First | 复测 1 / Repeat 1 | 复测 2 / Repeat 2 |
| --- | --- | ---: | ---: | ---: |
| Standard | v0.14.1 | 7,709 / 4 | 3,447 / 4 | 2,686 / 3 |
| Standard | v0.15.0 初版 | 4,767 / 4 | 3,368 / 4 | 3,368 / 4 |
| PTC | v0.14.1 | 2,933 / 2 | 2,933 / 2 | 2,933 / 2 |
| PTC | v0.15.0 初版 | 9,511 / 3 | 16,111 / 4 | 2,903 / 2 |

v0.15.0 初版的 PTC 查价首步少了 61 个字符，追问少了 87 个字符（技能目录减少 126，导出参数提示增加 39）。两版业务工具集合一致。首轮新版先读技能，旧版直接查价。同一版本、相同请求的服务端计数也有波动。**目录变短不保证每次请求更便宜，尤其是 PTC。**

The table shows input tokens / model requests for the quote and follow-up together. Both versions kept the same operations. Tool use and reported usage varied even with unchanged initial payloads. There is no reliable per-version savings rate from this small sample. Characters, provider input, estimated savings and billed cost are different measures.

### 复合任务与本地耗时 / Compound tasks and local timing

| Task | Standard v0.14.1 → v0.15.0 | PTC v0.14.1 → v0.15.0 |
| --- | ---: | ---: |
| 翻译后导出 Excel · Translate to Excel | 1,490 → 1,461 | 2,835 → 2,826 |
| 先查价、等待收件人 · Quote before email | 2,021 → 1,967 | 3,321 → 3,268 |

这两题单独计数。两种模式下，新旧版均选对了导出工具，译文写入内存工作簿后回读通过。邮件任务均保留行情和邮件工具，先查询，未发信。没有足够证据断言新版参数错误率更低。

Both builds passed the separate workbook round-trip and quote-first checks. Across 24 permutations of four skill entries, each build produced a single stable rendering per mode. In 200 timed local assemblies per build and mode after warm-up, median / p95 changed from 0.75 / 1.04 to 0.76 / 1.08 ms in Standard and from 1.13 / 1.48 to 1.10 / 1.49 ms in PTC. These include host assembly and exclude model and network time. They are single-machine observations.

## 前序版本的请求对照 · Historical input comparison

以下是 **0.13.1** 的历史对照，用于说明与目录规模相关的节省空间。公开版 0.14.0 重新验证了插件集成，没有重复发送这批付费请求。**不能把历史结果当作新环境的节省承诺。**

| Mode | Task label | Full input | Routed input | Difference |
| --- | --- | ---: | ---: | ---: |
| Standard | Translation | 110,008 | 27,052 | 82,956 |
| Standard | PDF to Excel | 107,632 | 25,850 | 81,782 |
| Standard | Rhino modeling | 108,419 | 51,228 | 57,191 |
| **Standard total** | **3 pairs** | **326,059** | **104,130** | **221,929 (68.1%)** |
| PTC | Translation | 137,278 | 39,681 | 97,597 |
| PTC | PDF to Excel | 128,757 | 41,049 | 87,708 |
| PTC | Rhino modeling | 142,358 | 69,331 | 73,027 |
| **PTC total** | **3 pairs** | **408,393** | **150,061** | **258,332 (63.3%)** |

One DSH rc.5 adapter and the same model route at high reasoning effort were used throughout. The route identifier is omitted. The isolated catalog contained 86 skill summaries and either 126 standard declarations or 124 PTC bindings. Shared PTC output types were reconstructed, with one simplified fixed computer-use schema on both sides. Both arms kept the recovery tool. Each pair used a new session, the same label and the same fixed short reply constraint. Order alternated. No task was executed. Input is the sum of uncached input, cache reads and cache writes as reported, with absent cache counters treated as zero. Savings percentages use the ratio of total input differences to full input totals.

The 0.13.2 estimate experiment used four other cold-start comparisons covering image generation and note search. Mean absolute percentage error changed from 64.00% to 4.94% on that specific route. This small sample does not establish expected accuracy elsewhere. The public build does not ship that provider mapping. See [local calibration](usage.md).

## Credits

Copyright © 2026 Wong-SiuMing. This community project is independent of DeepSeek. [MIT license](../LICENSE).

- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) supplies the runtime and plugin interfaces. It is installed separately.
- [Zod](https://github.com/colinhacks/zod) 4.6.6 is an MIT-licensed runtime dependency, copyright © 2025 Colin McDonnell. npm installs it with its own license.
- Earlier design comparisons included [Capability Menu](https://github.com/PKUfudawei/dsh-capability-menu), [Tool Manager](https://github.com/pan17/dsh-tool-manager), [Tool Activator](https://github.com/Tranquillitatis-Lab/dsh-tool-activator), [Tool Discovery](https://github.com/KouzakiUmi/dsh-tool-discovery), [Skill Lazy](https://github.com/wellsoren/dsh-skill-lazy), [Tool Search](https://github.com/Letter2025/dsh-tool-search) and [TokenEconomizer](https://github.com/microsoft/TokenEconomizer). They are references, not bundled dependencies.
