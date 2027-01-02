![DSH Context Router filters six sample tools down to Quotes for a stock price request, then adds Sheets for an Excel follow-up.](docs/overview-en.png)

[简体中文](README.md) · **[Download the latest release](https://github.com/Wong-SiuMing/dsh-context-router/releases/latest)** · [Install](#install) · [Watch the demo](#three-turn-demo) · [Prompt cache misses and costs](#prompt-cache-misses) · [Usage and calibration](docs/usage.md) · [Benchmarks](docs/benchmarks.md) · [MIT](LICENSE)

**DSH Context Router** automatically selects plugin tools, MCP tools and skill summaries available in DeepSeek Harness before each request. Just describe what you want to do.

![Automatic tool selection runs locally, adds tools on follow-ups and calibrates savings estimates. Some plugins require a separate load request. A successful match makes the tool available on the current step.](docs/compare-en.png)

Standard and PTC modes keep DSH permission checks in place. PTC built-ins stay available. Unclear tasks may keep the full catalog. The model can request missing tools with `context_router_expand`.

**v0.16.9** improves consecutive lookups, spreadsheet exports and result checks in PTC. Compared with v0.16.8, [estimated PTC costs](#prompt-cache-misses) fell **3.68%** on DeepSeek Flash. Strict passes rose from **555/576** to **575/576**. Exports drove the savings. Other turns cost slightly more in aggregate.

The previous GitHub release was v0.16.6. This release includes the tool recovery, cache reuse and usage calibration changes from the v0.16.7 and v0.16.8 builds. [What changed](docs/usage.md#upgrade)

## Install

Source version 0.16.9 supports DSH 0.3.0-rc.4 / 0.3.0-rc.5 / 0.4.0-alpha.1. Use a Node.js version supported by your DSH release.

**Upgrading an existing profile**　Quit the corresponding DSH instance and skip initialization. Download the [versioned archive](https://github.com/Wong-SiuMing/dsh-context-router/releases/download/v0.16.9/dsh-context-router-0.16.9.tgz). Replace the example profile name in `dsh plugin --profile router-demo-fresh add ./dsh-context-router-0.16.9.tgz` with your existing one. Restart that profile and check for `v0.16.9` in the panel. [Verify and upgrade](docs/usage.md#upgrade)

### 1. Initialize a separate Web profile

**Run this step once, for a new profile only.** The command replaces any profile with the same name. Check that `router-demo-fresh` is unused or choose another new name throughout. If you already have a Web profile, skip initialization and use its name when installing.

```sh
dsh --profile router-demo-fresh --from-default-profile web --dump-default-config
```

### 2. Choose one installation method

Download the [latest release package](https://github.com/Wong-SiuMing/dsh-context-router/releases/latest/download/dsh-context-router.tgz) and run this command in the download directory. The release can differ from the main branch.

```sh
dsh plugin --profile router-demo-fresh add ./dsh-context-router.tgz
```

Alternatively, run these commands from the project root to install from source.

```sh
npm ci --ignore-scripts
dsh plugin --profile router-demo-fresh add ./
```

### 3. Start the Web app

```sh
dsh --profile router-demo-fresh
```

Open a conversation in that profile, send a message and select **Context router · On demand**. Expand advanced observations to search declarations, see calls and inspect token counts and timing. Avoid enabling another package that registers `context_router_expand` in the same profile.

To uninstall, run `dsh plugin --profile router-demo-fresh remove dsh-context-router`.

## Three-turn demo

![A quote request selects finance tools. An Excel follow-up adds spreadsheet tools. Switching to Rhino drops both groups. The tool count changes from 6 to 10 and back to 6.](docs/demo-en.gif)

*Replay of v0.15.0 routing decisions in an isolated Standard-mode DSH session with 48 simulated business tools and 24 skill summaries. The three steps show 1, 2 and 1 skill summaries. Counts include the skill and recovery tools. The demo shows selection only. No live quote, file or 3D model was produced.*

## Automatic calibration for the active model

**Enabled by default.** No model mapping, credentials or coefficients are required. The plugin identifies the provider and model from DSH requests and responses. Standard and PTC learn separately. Switching models selects the matching samples automatically. Calibration only adjusts the displayed estimate. It never changes routing or sends extra requests.

“Learning locally, using DSH estimate” means no comparable pair is available. The plugin matches first requests from fresh conversations within an hour in the same running instance. If you never use the full catalog, the panel keeps the DSH estimate.

**Optional quick check.** Keep the same profile, model, mode, working directory and registry. Send each prompt as the first message in a separate empty conversation. Normal provider charges apply.

1. Full catalog — `All tools. Reply only OK.`
2. Filtered — `Translate into English: 春天来了。`

Both requests must finish without tool calls. If omitted tools and skills total at least 128 estimated tokens and the requests are otherwise comparable, the next similar request shows “Auto-calibrated locally” and a sample count. **One match adjusts the estimate at low confidence.** Moderate confidence requires at least two consistent matches. Each mode needs its own samples. See [matching rules, opt-out and reset](docs/usage.md).

### Instructions to give an AI installer

> Install and load the plugin in my selected DSH profile using this README. Preserve the provider, model, mode and tool permissions. Leave automatic calibration enabled. Do not import example coefficients or read or display credentials. Check the model, mode, calibration source and match count on the panel. Only with my approval to send test requests, run the two prompts above in separate new conversations. Report “waiting for samples” if no match is available.

## Reading the panel

![PTC panel with turn input, cache hits, uncached input, output and routing counters](docs/ptc.png)

*The v0.16.3 panel uses illustrative values here. Measured results follow below.*

Provider input includes history and cache activity. Estimated savings cover omitted declarations, newly sent skill summaries and optional guidance. Treat this as an estimate of tokens saved, separate from billing. Missing records show a dash.

## Prompt cache misses

**How can fewer input tokens cost more?** Say you search your inbox, check the weather, then export a spreadsheet. If the tool list appears early in each request, changing that list can break the matching prefix. The provider may then count much of the unchanged conversation as uncached input. Your conversation history stays intact. [How DeepSeek matches cached prefixes](https://api-docs.deepseek.com/guides/kv_cache/)

**Standard** keeps a few lookup declarations available in large catalogs and selects write tools by task. **PTC** updates its internal tool declarations on demand. Both modes recheck permissions at every step. To estimate the cost of switching topics, price cached input, uncached input and output separately.

### v0.16.9 · PTC costs and task quality

We compared two builds of the routing code on DeepSeek Flash, alternating their order across two runs. Each completed all 576 required tasks. Strict checks also considered failed calls, repeats, missing skills and unnecessary steps.

| PTC | v0.16.8 cost (CNY) | v0.16.9 cost (CNY) | Savings | Strict passes, old → new |
|---|---:|---:|---:|---:|
| High reasoning | 0.28600 | 0.27632 | 3.38% | 279 → 288 / 288 |
| Reasoning off | 0.25148 | 0.24137 | 4.02% | 276 → 287 / 288 |
| **Total** | **0.53748** | **0.51769** | **3.68%** | **555 → 575 / 576** |

**Spreadsheet exports accounted for most of the savings.** The 80 export turns cost 19.52% less. The other 496 turns cost 0.71% more in aggregate. The 554 pairs that passed both strict checks saved 0.86%. Total input fell 4.91%, while the cache hit rate fell from 95.10% to 94.92%. In 64 pairs the new build used less input and no more output, yet cost more.

We priced model usage receipts at [DeepSeek’s off-peak rates at test time](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/). Tools and skills were simulated. We did not check account charges. Standard had a fixed replay only, with identical model-visible content to v0.16.8. [Token counts, cache stress test and limitations](docs/benchmarks.md#ptc-0169)

## Earlier releases

### v0.16.7 → v0.16.8 · DeepSeek Flash

A separate test of four conditions with 144 turns each found estimated costs fell 63.38% in Standard and 21.00% in PTC. The test conditions and scoring differ across studies. Do not compound the percentages. [Standard and PTC results](docs/benchmarks.md#comparison-0168)

### v0.16.6 long conversations with DeepSeek Flash

Each group ran four 28-turn conversations with the live model, 48 simulated business tools and 20 simulated skills. Both plugin versions passed all 112 strict checks in each mode.

| Mode | Version | Total input | Cache hit rate | Uncached input | Est. cost (CNY) | vs. off |
|---|---|---:|---:|---:|---:|---:|
| Standard | Off | 1,831,906 | 96.47% | 64,610 | 0.15275 | Baseline |
| Standard | v0.16.5 | 881,946 | 82.58% | 153,626 | 0.20591 | 34.80% more |
| Standard | **v0.16.6** | **904,319** | **92.31%** | **69,503** | **0.11825** | **22.59% less** |
| PTC | Off | 1,710,957 | 96.38% | 61,933 | 0.15173 | Baseline |
| PTC | v0.16.5 | 1,105,098 | 95.45% | 50,250 | 0.11853 | 21.88% less |
| PTC | **v0.16.6** | **1,051,224** | **95.32%** | **49,240** | **0.11074** | **27.02% less** |

Compared with v0.16.5, Standard used 2.54% more total input, but uncached input fell 54.76% and estimated cost fell **42.57%**. PTC cost **6.58%** less, mostly because the model generated fewer output tokens.

To check your own costs, price cached input, uncached input and output separately. We used model usage receipts and [DeepSeek’s off-peak CNY rates](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/) at test time. We did not verify account charges. Short chats, frequent tool changes and different provider caching policies can change the outcome. [Full results and a separate 32-turn stress test](docs/benchmarks.md)

### v0.16.5 long conversations with DeepSeek Flash

Each mode and build ran four 28-turn conversations. Both v0.16.4 and v0.16.5 passed 112/112 strict checks per mode. Input includes history and cache reads.

| Mode | Full input | v0.16.4 | v0.16.5 | Change vs. full | Change vs. v0.16.4 |
|---|---:|---:|---:|---:|---:|
| PTC | 1,719,430 | 1,249,938 | 1,096,146 | −36.25% | −12.30% |
| Standard | 1,871,546 | 894,179 | 925,605 | −50.54% | +3.51% |

Uncached PTC input fell from 57,234 to 50,514. The hit rate moved from 95.42% to 95.39%. Standard requests matched under fixed replies while live input varied. [Method, cache metrics and a separate 32-turn stress test](docs/benchmarks.md)

### Earlier runs with DeepSeek Flash (v0.16.3) and GPT-6.3 Astra (v0.16.2-rc.1)

![112 turns per mode. Standard input fell from 1,882,198 to 893,429 tokens. PTC input fell from 1,780,626 to 1,216,983.](docs/benchmark-en.svg)

![GPT-6.3 Astra, full catalog vs. v0.16.2-rc.1. Standard input fell from 237,175 to 106,603 with 20/20 turns passed in both runs. PTC input fell from 542,889 to 134,489 with 20/20 vs. 15/20 turns passed.](docs/benchmark-astra-en.svg)

**GPT-6.3 Astra** last ran against a full catalog with v0.16.2-rc.1. Standard input fell **55.05%** with 20/20 turns passed in both runs. PTC input fell **75.23%**, but the routed run passed 15/20 turns against 20/20 with the full catalog. Builds, tasks and turn counts differed between charts. Compare reductions within each chart only.

**On DeepSeek Flash**, Standard used 988,769 fewer input tokens (52.53%) and PTC used 563,643 fewer (31.65%). Each mode ran four 28-turn conversations covering corrections, topic changes, recall and spreadsheet exports. The routed build passed 112/112 turns per mode without rereading skills.

Standard cache hit rates ranged from 82.43% to 82.90% across the four conversations. Over 12 recall turns, business tool declarations fell from 32 with RC7 to zero. PTC kept its built-ins and used the same number of model requests as RC7.

The full baseline and RC9 routing logic shipped in v0.16.3 ran in separate batches with DeepSeek Flash, 48 simulated business tools and 20 simulated skills. Input includes history and cache reads. Token reductions do not predict billing savings. [Method, comparisons and limits](docs/benchmarks.md)

## Data and permissions

The router reads visible session context and agent registrations. It temporarily narrows declarations, respects existing permissions and never runs a requested tool on the user's behalf. It sends no telemetry. The local calibration cache holds a hash of the provider, model and mode, timestamps and numeric counters. Samples expire after 30 days. DSH and your provider still handle requests under their own settings. The model can receive eligible skill instructions directly in PTC and in Standard when the stable lookup set is active. DSH may retain those instructions, catalogs, declarations and counters in session history. Redact private names and paths before sharing diagnostics.

If a capability is missing, name it explicitly or ask the model to use `context_router_expand`. See [usage and recovery](docs/usage.md).

## Development

```sh
npm ci --ignore-scripts
npm test
npm run bench
npm pack --dry-run --ignore-scripts
```

[Host tests and contributions](docs/usage.md#development) · [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) · [Credits](docs/benchmarks.md#credits)

An unofficial DeepSeek Harness community plugin maintained by Wong-SiuMing.
