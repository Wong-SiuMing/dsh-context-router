# 验证与边界 · Benchmarks and limits

[中文首页](../README.md) · [English](../README.en.md)

## 0.15.0 · Release checks

| Host | Runtime | Standard | PTC |
| --- | --- | --- | --- |
| DSH 0.3.0-rc.4 | Node.js 24.22.3 | Pass | Pass |
| DSH 0.3.0-rc.5 | Desktop Electron in Node mode | Pass | Pass |
| DSH 0.4.0-alpha.1 | Node.js 24.22.3 | Pass | Pass |

The offline integration suite uses installed DSH modules, in-memory sessions and synthetic registries. It checks the projection, session replay, isolated scopes, explicit recovery, related turns, skill updates, new registrations, removal, PTC binding order and UI slot registration. It does not drive the daily desktop profile or call an external model.

- `npm test` runs 112 checks. Both host modes also exercise automatic calibration with synthetic usage counters and real registry declarations. This checks matching and display behavior. Measuring accuracy requires real provider usage. The browser examples in the README use the actual UI component with anonymized test counts.
- `npm run bench` evaluates 84 labeled tasks, covering 273 required capability occurrences across seven suites. All 273 were retained. Six tasks kept the full catalog. Keeping everything counts as retaining capabilities.
- The labels check availability. They do not establish that a model will choose the right tool, that tool calls will succeed, or that every language or newly installed plugin will be recognized.
- The 0.3 PTC adapter reads matching argument and output maps. The 0.4 alpha adapter recognizes per-tool signatures. Unrecognized declarations can leave the panel without a tool count.

### 0.15.0 路由复测 · Routing checks

- 覆盖外部消息翻译、翻译后导出表格、查股价后发邮件和只点名一个 MCP 工具。连续追问会检查保留的能力，切换任务时检查是否混入上轮工具。模型能看见工具，并不保证它会选对操作或参数。
- The PTC checks verify that fixed declarations stay available and identical optional schemas can share types. Stable prefixes can help cache reuse. The provider determines actual cache hits.

## v0.15.0 · 实测输入 / Measured input

![Full and routed token totals for five tasks per mode](benchmark.svg)

同一真实模型，DSH 0.3.0-rc.5 隔离环境，48 个模拟业务工具、20 条技能摘要。与全量相比，标准模式累计输入减少 **83.2%**，PTC 减少 **77.1%**。与 v0.14.1 相比，首轮标准模式少用 2,942 tokens，PTC 多用 6,578 tokens。下表保留首轮全部结果，每项各跑一次。

| 模式 / Mode | 任务 / Task | 全量 / Full | v0.14.1 | v0.15.0 |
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
| Standard | v0.15.0 | 4,767 / 4 | 3,368 / 4 | 3,368 / 4 |
| PTC | v0.14.1 | 2,933 / 2 | 2,933 / 2 | 2,933 / 2 |
| PTC | v0.15.0 | 9,511 / 3 | 16,111 / 4 | 2,903 / 2 |

v0.15.0 的 PTC 查价首步少了 61 个字符，追问少了 87 个字符（技能目录减少 126，导出参数提示增加 39）。两版业务工具集合一致。首轮新版先读技能，旧版直接查价。同一版本、相同请求的服务端计数也有波动。**目录变短不保证每次请求更便宜，尤其是 PTC。**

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
