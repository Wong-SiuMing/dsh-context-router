![DSH Context Router filters six sample tools down to Quotes for a stock price request, then adds Sheets for an Excel follow-up.](docs/overview-en.png)

[简体中文](README.md) · [Download v0.14.0](https://github.com/Wong-SiuMing/dsh-context-router/releases/tag/v0.14.0) · [Install](#install) · [Usage and calibration](docs/usage.md) · [Benchmarks](docs/benchmarks.md) · [MIT](LICENSE)

**DSH Context Router** filters plugins, MCP tools and skills by task so DeepSeek Harness sends fewer irrelevant descriptions to the model. It runs locally in Standard and PTC modes, keeps PTC built-ins and makes no extra model calls.

## What happens during a conversation?

1. Ask for a translation. DSH can leave unrelated add-ons out of the request.
2. Ask for a stock quote. The router checks registered financial tools and skills.
3. Ask to turn those results into an Excel workbook. The router keeps the relevant financial capabilities and looks for spreadsheet tools.
4. Switch to an independent task. The old task selection expires.

Matching depends on the names and descriptions visible to the current agent. The router groups related MCP operations by server. It can add one missing binding on the next step. Uncertain requests can keep the full set.

## Install

Version 0.14.0 supports DSH 0.3.0-rc.4 / 0.3.0-rc.5 / 0.4.0-alpha.1. Use a Node.js version supported by your DSH release.

Download the [release package](https://github.com/Wong-SiuMing/dsh-context-router/releases/download/v0.14.0/dsh-context-router-0.14.0.tgz) and run these commands from its directory to try it in an isolated profile.

```sh
dsh plugin --profile router-demo add ./dsh-context-router-0.14.0.tgz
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

![PTC inspector rendered with example data](docs/ptc.png)

*This is the plugin's React view with a fictional provider, model and sample counts.*

Provider input includes history and cache activity. Estimated savings cover omitted declarations, newly sent skill summaries and optional guidance. Treat this as an estimate of tokens saved, separate from billing. Missing records show a dash.

![Historical paired input token totals in both modes](docs/benchmark.svg)

The chart summarizes three cold-start comparisons per mode from an earlier build. Results vary across tasks, providers and registries. See the [measurements and limits](docs/benchmarks.md).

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
