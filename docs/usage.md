# 使用与校准 · Usage and calibration

[中文首页](../README.md) · [English](../README.en.md)

## 看懂一次请求

1. 先在当前 DSH 配置中启用所需的工具、MCP 服务或技能。插件读取 DSH 当前注册的可见能力，不会扫描磁盘或安装其他插件。
2. 在新对话里先问一句翻译，再要求用指定服务查资料。打开上下文路由面板，比较两步的已声明工具和技能目录。标准模式显示原生声明，PTC 显示内部 SDK 绑定。外层仍使用 `run_code`。
3. 展开高级观测，按名称、分组或调用状态查询。已声明表示可见，已调用表示收到了对应的调用事件，不能据此判断操作是否成功。
4. 工具、技能名称或摘要改变后，会在 DSH 下次发布相关注册表或目录时重新匹配。短追问可沿用上一轮任务。可见历史发生压缩时，无法可靠恢复的任务会保留更多能力。

## 补充能力 · Recovery

If a tool is missing, ask for it by its registered name. The model can call `context_router_expand` with one of these argument objects. The next step receives the selected capability if the host allows it. The call itself does not execute the target.

模型可按精确名称或任务描述补充能力。下面是传给 `context_router_expand` 的参数示例，示例名称需替换成实际注册名。

```json
{"query":"mcp__notes__search"}
```

```json
{"query":"xlsx"}
```

If a search failed, `{"full":true}` restores the normally available set for the following step of the current turn. A blank query does not disable filters. DSH permissions and approvals still apply. There is no retry or automatic execution of a missing tool.

查找失败后才可申请全量。空查询不会放开工具。若插件本身异常，在插件页停用本插件并重载对应配置。不要同时启用多个改写同一目录的插件做对照。

## 读数 · Measurements

| 字段 / Field | 口径 / Meaning |
| --- | --- |
| 当前请求输入 / Request input | DSH usage counters for uncached input, cache reads and cache writes. Includes retained history. |
| 预计节省 / Estimated savings | Changes to tool declarations, newly emitted skill catalog text and optional instruction text. Does not include cache hits, dynamic context, prior messages or response output. |
| MCP | Subset of omitted tools. Never add this count twice. |
| 0 | No reduction in the measured components. |
| — | Missing record, unavailable meter or conflicting request identity. |
| 可信度 / Confidence | Heuristic based on the number and spread of comparable observations. No guarantee of billing or accuracy. |

## 可选本地校准 · Optional local calibration

默认不携带任何个人模型映射。未配置或无法匹配时使用 DSH 粗估，可信度低。要测量一组对照，先在隔离配置中固定同一模型、系统提示、输入、历史和目录。全量组与筛选组均保留补充工具。使用不触发实际工具操作的短回复任务。分别记录两组实际输入总计，再取差值。插件不会自行向服务商发送对照请求。

The example below is the **value of this plugin's config** in your own DSH configuration. Its numbers are fictional. Replace both identifiers and every sample with your own measurements. Keep one object per exact provider/model pair. Do not publish credentials, host paths or private config files.

```yaml
calibration:
  - provider: example-route
    model: example-model
    native:
      - [8, 4, 1000, 200, 1500]
      - [8, 4, 1020, 200, 1515]
    ptc:
      - [8, 4, 1300, 200, 1800]
```

每行五个非负整数依次是省去工具数、其中的 MCP 数、工具粗估、技能目录粗估、全量输入减去筛选后输入。后面三项单位为 tokens。粗估量在高级观测的步骤指标里。若本步未发新目录，第四项填 0。出现负差时应重新检查对照条件，不要只挑高节省样本。配置无效时整组退回 DSH 粗估。

Each row contains omitted tools, omitted MCP entries, raw tool estimate, raw skill estimate and measured input reduction. The smaller of each of the first four values must be at least 70% of the larger for a sample to match. A zero matches only zero. The median measured-to-estimated ratio scales tool and skill estimates. Optional instruction text keeps its original estimate. A spread over 20% shows the range of observed ratios. Moderate confidence requires at least two matches, low spread and uncalibrated instruction text no larger than 10% of the tool and skill estimate. Otherwise confidence is low.

## Development

Use Node 24.22.3 or another version supported by the target host. Run `npm ci --ignore-scripts`, `npm test` and `npm run bench`. The latter exercises seven labeled task sets and fails for missing required labels. All matcher tests are offline.

For the host integration suite, set `DSH_INSTALL_DIR` to the installed `@deepseek-ai/dsh` package directory. Use `npm run test:host` for a Node installation. From a Windows desktop DSH terminal with both DSH environment variables available, run `pwsh -NoProfile -File test/desktop.ps1`. These checks create in-memory sessions, native and PTC registries and an offline adapter. The tests do not open a desktop window or call a paid model.

Production registration lives in `index.js`. The active request hooks are in `live.js` (`mountRouting`), with intent and catalog matching in `catalog-filter.js`. `projection.js` supplies `reduceRuntime` and `runtimeView`. Offline selection experiments in the test suite do not control the live panel.

Contributions should include a minimal synthetic reproduction, a test that preserves required capabilities and the tested host version. Exclude real session exports, prompt text, secrets, personal paths and unredacted screenshots.
