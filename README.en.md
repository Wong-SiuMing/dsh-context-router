<p align="center"><img src="./icon.svg" width="68" alt=""></p>

# DSH Context Router

[简体中文](README.md) · [Usage and calibration](docs/usage.md) · [Benchmarks](docs/benchmarks.md) · [MIT](LICENSE)

**An unofficial community plugin for DeepSeek Harness, maintained by Wong-SiuMing.**

Route third-party tools, MCP servers and skill summaries to each request in Standard and PTC modes. The router runs locally without an extra model call.

![PTC inspector rendered with example data](docs/ptc.png)

*This is the plugin's React view with a fictional provider, model and sample counts.*

## What happens during a conversation?

1. Ask for a translation. DSH can leave unrelated add-ons out of the request.
2. Ask for a stock quote. The router checks registered financial tools and skills.
3. Ask to turn those results into an Excel workbook. The router keeps the relevant financial capabilities and looks for spreadsheet tools.
4. Switch to an independent task. The old task selection expires.

Matching depends on the names and descriptions visible to the current agent. The router groups related MCP operations by server. It can add one missing binding on the next step. Uncertain requests can keep the full set.

## Install

Version 0.14.0 supports DSH 0.3.0-rc.4 / 0.3.0-rc.5 / 0.4.0-alpha.1. Use a Node.js version supported by your DSH release.

From a checkout, try an isolated profile first.

```sh
npm ci --ignore-scripts
dsh plugin --profile router-demo add ./
dsh --profile router-demo web
```

If you have the prebuilt package, run this from its directory instead of linking a checkout.

```sh
dsh plugin --profile router-demo add ./dsh-context-router-0.14.0.tgz
```

Open a conversation in that profile, send a message and select **Context router · On demand**. Expand advanced observations to search declarations, see calls and inspect token counts and timing. Avoid enabling another package that registers `context_router_expand` in the same profile.

To uninstall, run `dsh plugin --profile router-demo remove dsh-context-router`.

## Reading the panel

Provider input includes history and cache activity. Estimated savings cover omitted declarations, newly sent skill summaries and optional guidance. The default estimate uses DSH's meter. A local profile may supply matched pairs for calibration. Missing records show a dash.

![Historical paired input token totals in both modes](docs/benchmark.svg)

The chart summarizes three cold-start comparisons per mode from an earlier build. Results vary across tasks, providers and registries. See the [measurements and limits](docs/benchmarks.md).

## Data and permissions

The router reads visible session context and agent registrations. It temporarily narrows declarations, respects existing permissions and never runs a requested tool on the user's behalf. It sends no telemetry. DSH and your provider still handle requests under their own settings. DSH may retain catalogs, declarations and counters with a session. Redact private names and paths before sharing diagnostics.

If a capability is missing, name it explicitly or ask the model to use `context_router_expand`. See [usage and recovery](docs/usage.md).

## Development

```sh
npm ci --ignore-scripts
npm test
npm run bench
npm pack --dry-run --ignore-scripts
```

[Host tests and contributions](docs/usage.md#development) · [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) · [Credits](docs/benchmarks.md#credits)
