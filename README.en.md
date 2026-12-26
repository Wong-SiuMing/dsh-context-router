![DSH Context Router filters six sample tools down to Quotes for a stock price request, then adds Sheets for an Excel follow-up.](docs/overview-en.png)

[简体中文](README.md) · **[Download the latest release](https://github.com/Wong-SiuMing/dsh-context-router/releases/latest)** · [Install](#install) · [Watch the demo](#three-turn-demo) · [Usage and calibration](docs/usage.md) · [Benchmarks](docs/benchmarks.md) · [MIT](LICENSE)

**DSH Context Router** automatically selects plugin tools, MCP tools and skill summaries available in DeepSeek Harness before each request. Just describe what you want to do.

![Automatic tool selection runs locally, adds tools on follow-ups and calibrates savings estimates. Some plugins require a separate load request. A successful match makes the tool available on the current step.](docs/compare-en.png)

Standard and PTC modes keep DSH permission checks in place. PTC built-ins stay available. Unclear tasks may keep the full catalog. The model can request missing tools with `context_router_expand`.

**v0.15.0** defers redundant companion guides unless requested by name. After switching topics, you can refer to “the results from two turns ago” when that turn is still visible. In supported PTC declarations, multiple tools can share identical parameter and result types while retaining their own names, descriptions and validation.

## Install

Version 0.15.0 supports DSH 0.3.0-rc.4 / 0.3.0-rc.5 / 0.4.0-alpha.1. Use a Node.js version supported by your DSH release.

Download the [release package](https://github.com/Wong-SiuMing/dsh-context-router/releases/download/v0.15.0/dsh-context-router-0.15.0.tgz) and run these commands from its directory to try it in an isolated profile.

```sh
dsh plugin --profile router-demo add ./dsh-context-router-0.15.0.tgz
dsh --profile router-demo web
```

Developers can instead run the following commands from the root of a source checkout.

```sh
npm ci --ignore-scripts
dsh plugin --profile router-demo add ./
dsh --profile router-demo web
```

Open a conversation in that profile, send a message and select **Context router · On demand**. Expand advanced observations to search declarations, see calls and inspect token counts and timing. Avoid enabling another package that registers `context_router_expand` in the same profile.

To uninstall, run `dsh plugin --profile router-demo remove dsh-context-router`.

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

![PTC inspector showing the first request of the stock price test](docs/ptc.png)

*The panel shows the first stock price request from the earlier v0.15.0 candidate test. Input and routing counts come from the isolated run. Provider and model names are placeholders.*

Provider input includes history and cache activity. Estimated savings cover omitted declarations, newly sent skill summaries and optional guidance. Treat this as an estimate of tokens saved, separate from billing. Missing records show a dash.

### PTC input · v0.15.0

![PTC input across 11 cases. The previous release used 35,023 tokens, the first candidate 30,822 and v0.15.0 used 28,644.](docs/benchmark.svg)

**18.2% less PTC input than v0.14.1** in this test. All three builds passed 11 of 11 checks with one real model, 48 simulated operations and 20 skill summaries. The new release made 19 model requests, down from 21. In the quote and export run with equal request counts, the reduction was **2.1%**. Cache reads varied, so the input difference does not predict billing.

**Standard mode** used 6,653 input tokens versus 39,526 with the full catalog in a separate five-task test, a reduction of **83.2%**. The final PTC change left Standard declarations unchanged. The two percentages use different baselines. [Results by task and test limits](docs/benchmarks.md)

## Data and permissions

The router reads visible session context and agent registrations. It temporarily narrows declarations, respects existing permissions and never runs a requested tool on the user's behalf. It sends no telemetry. The local calibration cache holds a hash of the provider, model and mode, timestamps and numeric counters. Samples expire after 30 days. DSH and your provider still handle requests under their own settings. DSH may retain catalogs, declarations and counters with a session. Redact private names and paths before sharing diagnostics.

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
