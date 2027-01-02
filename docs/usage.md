# 使用与校准 · Usage and calibration

[中文首页](../README.md) · [English](../README.en.md)

<a id="upgrade"></a>
## 升级与校验 · Verify and upgrade

已有同名插件时，先退出要更新的 DSH 实例，保留原配置和校准文件。不要再次执行 `--dump-default-config`。在[正式版附件](https://github.com/Wong-SiuMing/dsh-context-router/releases/tag/v0.16.9)下载 `dsh-context-router-0.16.9.tgz` 和 `SHA256SUMS`，在下载目录核对同名行。固定文件名 `dsh-context-router.tgz` 与版本包的内容相同。

Quit the target DSH instance. Keep its profile and calibration data. Skip `--dump-default-config` on existing profiles. Download `dsh-context-router-0.16.9.tgz` and `SHA256SUMS` from the [same release](https://github.com/Wong-SiuMing/dsh-context-router/releases/tag/v0.16.9). Compare the hash with the matching filename. The fixed and versioned filenames contain the same package.

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath ./dsh-context-router-0.16.9.tgz
Select-String -LiteralPath ./SHA256SUMS -SimpleMatch 'dsh-context-router-0.16.9.tgz'
```

```sh
shasum -a 256 ./dsh-context-router-0.16.9.tgz
grep 'dsh-context-router-0.16.9.tgz' SHA256SUMS
```

哈希一致后，把示例配置名替换成原配置名。若下载了固定文件名，命令中的文件名也需对应更改。重启同一配置，确认路由面板显示 `v0.16.9`。不要并行启用注册了相同补充工具的其他版本。

If the hashes match, replace the example profile name with your existing one and use the archive name you downloaded. Restart that profile and check for `v0.16.9` in the router panel. Only enable one package that registers `context_router_expand`.

```sh
dsh plugin --profile router-demo-fresh add ./dsh-context-router-0.16.9.tgz
```

## 这次升级改了什么 · Changes since v0.16.6

- **查询和制表**　在 PTC 中，连续查询可以复用当前分支仍可见、权限和说明未变的短技能目录。查到数据后要求“只回复文件名”，插件会按当前声明提示明确的必填文本字段。若用户已提供完整表格，可直接使用给定数据。声明含糊、用户禁止写入或前一步数据待核实时，不建议直接导出。
- **结果核验**　插件检查当前分支里的调用、内层分派和模型可见的结果。只看到技能说明、沙箱提示或部分值时，不能确认整次操作。若单项读取程序在任何分派前就解析失败，插件至多在已有后续步骤提示一次，不会自行重试。明确指定某个 MCP 工具时，其他服务器的同名能力不会因此自动启用。
- **用量与面板**　总用量与分项冲突的记录不参与自动校准。相同供应商、模型和模式下，可合并多条满足规模条件的手动样本。无匹配时使用近期自动样本，仍不匹配时显示粗估。折叠高级观测会暂停构建隐藏的明细行。

PTC can reuse short skill lists after verified reads when the branch, permissions and descriptions still allow it. Spreadsheet exports can use supplied rows and hints for an unambiguous required text field. If the request forbids writing or the evidence is incomplete, the router avoids directing an export.

The router checks visible results against the call and inner PTC dispatch. A skill load, sandbox notice or partial output cannot establish a complete receipt. A confirmed parse failure before dispatch can produce one hint on an already scheduled step. The router never retries the operation itself. Naming a specific MCP tool does not opt into similarly named tools on other servers.

Inconsistent usage totals are excluded from calibration. All matching manual samples take precedence, followed by recent local observations and finally a rough estimate. Collapsed inspection panels skip building hidden rows.

## 看懂一次请求

1. 先在当前 DSH 配置中启用所需的工具、MCP 服务或技能。插件读取 DSH 当前注册的可见能力，不会扫描磁盘或安装其他插件。
2. 在新对话里先问一句翻译，再要求用指定服务查资料。打开上下文路由面板，比较两步的已声明工具和技能目录。标准模式显示原生声明，PTC 显示内部 SDK 绑定。外层仍使用 `run_code`。
3. 展开高级观测，按名称、分组或调用状态查询。已声明表示可见，已调用表示收到了对应的调用事件，不能据此判断操作是否成功。
4. 工具、技能名称或摘要改变后，会在 DSH 下次发布相关注册表或目录时重新匹配。短追问可沿用上一轮任务。可见历史发生压缩时，无法可靠恢复的任务会保留更多能力。
5. 单独点名一个已注册的 MCP 工具，例如 `使用 mcp__notes__search`，会保留该工具及可识别的连接、初始化和关闭工具。只描述任务或指定整个服务时，仍按服务组匹配。工具是否可执行由 DSH 和服务本身决定。

Naming a single registered MCP binding keeps that binding and recognized lifecycle helpers. A task description or service name can still select a whole group. Host permissions continue to apply.

## 跨轮任务与技能目录 · Linked tasks and skills

- 比如先查股价，再建模，接着说“把上上轮的结果整理成 Excel”。插件会从仍可见的用户消息中查找对应任务，加载行情和表格能力。它不会恢复已卸载的工具、重放调用或扩大权限。
- 业务工具匹配后，如果配套指南和主技能的任务说明相同，目录会优先显示主技能。描述有差异、用户点名或通过补充工具请求的指南会保留。摘要相同不保证正文相同，需要时可用完整技能名补充。
- 对可识别的 PTC 导出声明，某些可选格式参数只允许 JSON 或文本。插件会在当前声明中提醒模型遵守可选值，原始参数校验保持不变。

The router uses visible user turns to resolve references such as “two turns ago”. It can defer a companion guide with the same task summary as its primary skill. Identical summaries can hide different instructions, so explicitly naming the guide restores it. PTC hints for supported optional format fields leave validation unchanged.

## 排查缓存击穿 · Diagnosing prompt cache misses

标准模式下，如果上一轮与当前轮的历史基本相同，但未命中输入突然增加，可以先看高级观测里的声明列表。确认工具名称、参数、顺序或权限是否变化，再看系统提示和历史是否发生了更新或压缩。某一轮未命中增加本身不能证明是哪项变化造成的。

从 v0.16.6 起，标准模式在可选工具至少 24 个时，按名称、说明和参数大小选出少量短查询声明。最多 10 个，且不超过可选工具的三分之一，单项上限 600 个字符，合计不超过 3,600 个字符。插件每步从当前可用工具重新计算，不缓存工具返回值。明确点名 MCP 绑定时仍按原规则选择。PTC 按需更新内部 SDK，不使用这组常驻查询声明。

If uncached input jumps between turns with similar histories, compare the declarations in the advanced view. Check for changes in tool names, parameters, order or permissions. Also check for system prompt updates or history compaction. A spike alone cannot identify the cause.

Starting with v0.16.6, Standard can keep a few short lookup declarations visible when at least 24 optional tools are available. The router selects up to 10 or one third of the optional tools, whichever is smaller. Names, descriptions and parameters count toward a 600-character limit per tool and a 3,600-character total. The router recomputes the set at each step and does not cache business results. Naming a specific MCP binding retains the existing narrow selection. PTC updates the internal SDK on demand without this persistent lookup set.

[费用对照](../README.md#缓存击穿) · [Cost comparison](../README.en.md#prompt-cache-misses) · [完整实测 / Detailed results](benchmarks.md)

## PTC 声明复用 · PTC declaration reuse

v0.16.9 进一步缩短当前可用工具名列表，仍能读出旧会话中的声明。目录复用不会恢复旧权限或缓存业务结果。当前步骤的声明仍由 DSH 按实际工具注册表生成。

v0.16.9 shortens the active binding list and still reads declarations from earlier sessions. Reusing a catalog neither restores old permissions nor caches business results. DSH builds each step from the current tool registry.

v0.16.5 在能识别的 DSH 0.3 双表格式下，按内容合并相同的类型，固定说明和可选工具签名分别交给宿主管理。每一步都从当前注册表重新计算可用名称。上下文压缩后由宿主重建当前声明。权限变更和工具签名更新仍然生效。0.4.0-alpha.1 的逐项签名沿用原处理方式。切换版本后，旧校准样本仍可影响面板估算。实际输入与缓存量直接取自回执。

For recognized DSH 0.3 input and output maps, v0.16.5 shares identical types and lets the host track instructions and optional signatures separately. It recomputes active names at each step and rebuilds current sections after compaction. Permission and signature changes still apply. The 0.4.0-alpha.1 signature format retains its existing handling. Older calibration samples can affect estimates after an upgrade. Actual input and cache counts come from usage receipts.

## 回顾和按需加载 · Recall and skill loading

0.16.4 在提示沿用一次查询的结果前，核对同一可见分支上的用户消息、调用和成功回执。PTC 还要核对内层分派及其所属的外层调用。回执只能证明调用状态。工作目录准备与技能预读取共享 350 毫秒的等待上限，超时后由宿主正常加载。

Before suggesting reuse, 0.16.4 checks the user message, call and successful result on the visible branch. PTC also requires an inner dispatch tied to its outer call. A success receipt establishes call status only. Working directory setup and the optional skill read share a 350 ms deadline. On timeout the usual host loading path remains available.

- 标准和 PTC 模式均可识别“只凭聊天记录，邮件里提到的报名人数是多少？”等回顾问题。明确只需复述已给定信息时，不为这一步额外扩展工具。下一轮若要核实新信息，请直接说明要查的来源。
- PTC 和启用稳定查询声明的标准模式在目标明确的单项读取或只需回复文件名的导出中，可经 DSH 当前可见的本地技能目录加载唯一匹配的新增技能。模型可调用与用户可调用标志均需开启。内容不完整、描述变化、远程来源、超过 6,000 个字符或读取失败时保留常规技能调用。技能正文会进入模型上下文，启用前应核实来源。
- 面板的本轮输入为已有用量回执的各步之和。缓存命中率按读缓存量除以输入总量计算，未命中含缓存写入。缺少缓存明细时不推断命中率。

Both modes recognize explicit history-only questions. A request to restate supplied details blocks unnecessary expansion for that turn. A fresh request is evaluated again. Some recall patterns currently cover Chinese phrasing only.

In PTC and in Standard with stable lookups, a clear single read or a filename-only export can load one newly matched local skill from the current DSH catalog. Both invocation flags must allow it. An incomplete catalog, a description mismatch, a remote source, content over 6,000 characters or a failed read leaves normal skill loading available. Only enable trusted skills. Their instructions can enter model context and session history.

The panel totals completed steps with usage receipts. Cache hits are cache reads divided by total input. Misses include cache writes. Missing cache details are not inferred.

## 补充能力 · Recovery

If a tool is missing, ask for it by its registered name. The model can call `context_router_expand` with one of these argument objects. The next step receives the selected capability if the host allows it. The call itself does not execute the target.

Use one line of up to 160 characters per query. An exact MCP request includes recognized connection helpers from the same visible server. A blank, multiline or oversized query cannot unlock full recovery.

模型可按精确名称或任务描述补充能力。查询限单行，最多 160 个字符。点名 MCP 工具时会保留同一服务中可见的连接辅助工具。下面是传给 `context_router_expand` 的参数示例，示例名称需替换成实际注册名。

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
| 预计增加 / Estimated overhead | Extra instruction and declaration costs when they exceed the estimated reduction. |
| 0 | No net change in the measured components. |
| — | Missing record, unavailable meter or conflicting request identity. |
| 可信度 / Confidence | Heuristic based on the number and spread of comparable observations. No guarantee of billing or accuracy. |

## 自动校准 · Automatic calibration

默认开启。首次安装和换模型后可照[中文 README](../README.md) 或 [English README](../README.en.md) 验证。无需改写插件配置。全量组仍需启用本插件，确保两组都包含补充工具。

- 同一 DSH 实例在一小时内配对两个新会话的首轮首步。每条请求只用一次。要求相同供应商、模型、模式、上下文窗口、原工具和技能名称集合，目录粗估接近，其他输入量也相近。单条纯文本限 256 个字符，排除继承历史、重试、中断、工具调用和用量冲突。筛选组至少省去 128 个粗估工具和技能 tokens。
- 多个对照都符合条件时，分别用工具、技能和其余输入的差异除以各自容差。取三者最大值最小的一组，最大值须不超过 1。平手取最新一组，选定后才计算节省量。窗口未知时跳过。
- 用量取未缓存输入加缓存读写。全量减筛选，再扣除可选说明的粗估变化。差值为负或大于声明粗估的六倍时不采用。两次输入可能不同，自动配对只能近似校准。实际输入和路由决策保持原样。
- 面板按省去的工具数、MCP 数、工具粗估、技能粗估逐项匹配，每项较小值须达到较大值的 70%，零只匹配零。采用实测与粗估比值的中位数。有两组以上，最大比值不超过最小的 1.2 倍，且插件说明粗估不超过工具和技能的 10%，可信度才为中等。波动大时显示范围。
- 未配对记录只在内存暂存，最多 64 条。完成配对后，当前配置目录下的 `data/dsh-context-router/calibration-v1.json` 仅保存供应商、模型和模式的组合哈希、时间戳和五个数字。最多 128 组，按模型和模式取最近 24 组，超过 30 天不再使用，下次写入时清理。无法写入时仅本次运行有效。
- 如需关闭，在插件的 `config` 下设置 `autoCalibration: false` 并重新加载。关闭不会删除已有文件。如需重置，停止对应 DSH 实例后仅删除上面的缓存文件。更换同名模型的后端时也可这样重置。

Automatic matching uses fresh, single-text first steps (up to 256 characters) within one hour in one process. Keep the router enabled for both requests. The provider, model, mode, context window and original tool and skill names must match. Catalog costs and remaining input must be similar. Retries, inherited history, interruptions, tool calls and inconsistent usage are excluded. Each pair is used once. Input includes uncached tokens and cache reads and writes. After subtracting optional guidance savings, negative deltas or deltas above six times the omitted tool and skill estimate are discarded. This observational comparison can still include prompt differences.

A known window is required. The router divides each difference in tool cost, skill cost and other input by its tolerance, then minimizes the largest normalized difference ([Chebyshev distance](https://docs.scipy.org/doc/scipy/reference/generated/scipy.spatial.distance.chebyshev.html)). All three must be at most 1. Ties favor the latest match. Selection happens before comparing measured savings.

Up to 64 pending observations stay in memory. The profile file `data/dsh-context-router/calibration-v1.json` stores up to 128 completed pairs as hashed route keys, timestamps and numeric rows. Only the latest 24 per route and mode within 30 days are used. Expired rows are dropped on the next write. A read-only profile uses memory. To opt out, set `autoCalibration: false` in the plugin config and reload. To reset, stop that instance and remove only the cache file. Reset if you change the backend behind an unchanged model alias.

## 手动校准（可选） · Optional manual calibration

匹配的手动样本优先，其次使用自动样本，均不匹配时显示 DSH 粗估。手工做严格对照时，先在隔离配置中固定同一模型、系统提示、输入、历史和目录。全量组与筛选组均保留补充工具。使用不触发实际工具操作的短回复任务。分别记录两组实际输入总计，再取差值。插件不会自行向服务商发送对照请求。

Matching manual samples take priority over automatic matches. With neither, the panel uses the DSH estimate. The example below is the **value of this plugin's config** in your own DSH configuration. Its numbers are fictional. Replace both identifiers and every sample with your own measurements. Keep one object per exact provider/model pair. Do not publish credentials, host paths or private config files.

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

每行五个非负整数依次是省去工具数、其中的 MCP 数、工具粗估、技能目录粗估、全量输入减去筛选后输入。后面三项单位为 tokens。粗估量在高级观测的步骤指标里。若本步未发新目录，第四项填 0。出现负差时应重新检查对照条件，不要只挑高节省样本。手动配置无效时忽略整组手动样本。

Each row contains omitted tools, omitted MCP entries, raw tool estimate, raw skill estimate and measured input reduction. The smaller of each of the first four values must be at least 70% of the larger for a sample to match. A zero matches only zero. The median measured-to-estimated ratio scales tool and skill estimates. Optional instruction text keeps its original estimate. A spread over 20% shows the range of observed ratios. Moderate confidence requires at least two matches, low spread and uncalibrated instruction text no larger than 10% of the tool and skill estimate. Otherwise confidence is low.

## Development

Use Node 24.22.3 or another version supported by the target host. Run `npm ci --ignore-scripts`, `npm test` and `npm run bench`. The latter exercises seven labeled task sets and fails for missing required labels. All matcher tests are offline.

For the host integration suite, set `DSH_INSTALL_DIR` to the installed `@deepseek-ai/dsh` package directory. Use `npm run test:host` for a Node installation. From a Windows desktop DSH terminal with both DSH environment variables available, run `pwsh -NoProfile -File test/desktop.ps1`. These checks create in-memory sessions, native and PTC registries and an offline adapter. The tests do not open a desktop window or call a paid model.

Production registration lives in `index.js`. The active request hooks are in `live.js` (`mountRouting`), with intent and catalog matching in `catalog-filter.js`. `projection.js` supplies `reduceRuntime` and `runtimeView`. Offline selection experiments in the test suite do not control the live panel.

Contributions should include a minimal synthetic reproduction, a test that preserves required capabilities and the tested host version. Exclude real session exports, prompt text, secrets, personal paths and unredacted screenshots.
