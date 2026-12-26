# 验证与边界 · Benchmarks and limits

[中文首页](../README.md) · [English](../README.en.md)

## 0.14.1 · Release checks

| Host | Runtime | Standard | PTC |
| --- | --- | --- | --- |
| DSH 0.3.0-rc.4 | Node.js 24.22.3 | Pass | Pass |
| DSH 0.3.0-rc.5 | Desktop Electron in Node mode | Pass | Pass |
| DSH 0.4.0-alpha.1 | Node.js 24.22.3 | Pass | Pass |

The offline integration suite uses installed DSH modules, in-memory sessions and synthetic registries. It checks the projection, session replay, isolated scopes, explicit recovery, related turns, skill updates, new registrations, removal, PTC binding order and UI slot registration. It does not drive the daily desktop profile or call an external model.

- `npm test` runs 109 checks. Both host modes also exercise automatic calibration with synthetic usage counters and real registry declarations. This checks matching and display behavior. Measuring accuracy requires real provider usage. The browser examples in the README use the actual UI component with demonstration data.
- `npm run bench` evaluates 84 labeled tasks, covering 273 required capability occurrences across seven suites. All 273 were retained. Six tasks kept the full catalog. Keeping everything counts as retaining capabilities.
- The labels check availability. They do not establish that a model will choose the right tool, that tool calls will succeed, or that every language or newly installed plugin will be recognized.
- The 0.3 PTC adapter reads matching argument and output maps. The 0.4 alpha adapter recognizes per-tool signatures. Unrecognized declarations can leave the panel without a tool count.

### 0.14.1 路由复测 · Routing checks

- 覆盖外部消息翻译、翻译后导出表格、查股价后发邮件和只点名一个 MCP 工具。连续追问会检查保留的能力，切换任务时检查是否混入上轮工具。模型能看见工具，并不保证它会选对操作或参数。
- The PTC checks verify that fixed declarations stay available and identical optional schemas can share types. Stable prefixes can help cache reuse. The provider determines actual cache hits.

## 前序版本的请求对照 · Historical input comparison

![Full and routed token totals](benchmark.svg)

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
