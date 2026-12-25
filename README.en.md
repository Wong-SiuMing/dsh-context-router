![DSH Context Router selects tools automatically on each turn, carries relevant tools into follow-ups and calibrates savings estimates locally.](docs/hero-en.png)

[简体中文](README.md) · **[Download the latest release](https://github.com/Wong-SiuMing/dsh-context-router/releases/latest)** · [Install](#install) · [Usage and calibration](docs/usage.md) · [Benchmarks](docs/benchmarks.md) · [MIT](LICENSE)

**Once installed, just ask for what you want.** No need to memorize tool names, choose plugins or build a tool group for each task. Before each request, DSH Context Router selects relevant plugin tools, MCP tools and skill summaries from those available in DeepSeek Harness.

Selection runs locally with **no extra model calls**. Standard and PTC modes both work. PTC built-ins and DSH permission checks stay in place.

## What can a follow-up skip?

![After a stock quote, the user asks for an Excel file. For a deferred spreadsheet tool, Tool Discovery requires a load request before use. With a successful match, Context Router exposes both tools on the follow-up itself.](docs/compare-en.png)

In [DSH Tool Discovery’s on-demand flow](https://github.com/KouzakiUmi/dsh-tool-discovery/blob/4e4e3b7748d82be837b8a4891329a3bc4959b5d0/README.md#L27-L31), the model calls `tool_load` and gets the new tool on the next step. **Context Router can add the spreadsheet tool before the model sees the follow-up**, saving a separate loading step when routing matches.

We checked this exchange with simulated tools in both Standard and PTC modes. Both kept the quote tool and added the spreadsheet tool on the follow-up. This checked tool availability only. We did not fetch a quote, create a file or benchmark the two plugins against each other.

<details>
<summary>See which tools are available on each turn</summary>

![The router selects Quotes from six example tools, then keeps Quotes and adds Sheets for the Excel follow-up.](docs/overview-en.png)

Starting an unrelated task triggers a fresh selection. Unclear requests can keep the full catalog. If a tool is missing, the model can request it with `context_router_expand` for the next step.

</details>

## How other approaches compare

| Question | Other approaches | DSH Context Router |
| --- | --- | --- |
| Do I have to organize my tools? | [Capability Menu](https://github.com/PKUfudawei/dsh-capability-menu/blob/46de9edb639fcf64a6d223fa66ba875ff807d289/README.md#L104-L108) offers always-on, on-demand and disabled policies. The model searches for deferred tools and invokes them by ID. | Selects tools for the current request without requiring a policy for each tool. |
| What if I change tasks? | [Tool Search](https://github.com/Letter2025/dsh-tool-search/blob/0062a3156c9c76fefecdabc22cab940a92f26960/README.md#L85-L87) offers semantic preloading on the first turn, then supports search and reuse of warm tools. | Reassesses each turn locally, retaining relevant tools for follow-ups and starting fresh on unrelated tasks. |
| How are savings estimated? | [ToolSlim](https://github.com/z3377097916-web/toolslim/blob/498b6fac137d1a3f076b6239c6d716948e2061aa/README.md#L135-L137) compares the original MCP catalog with the proxy tool definitions. | Estimates changes in tool declarations, skill summaries and plugin instructions. Matching local samples calibrate estimates by provider, model and mode. |

The comparison follows the linked project documentation. The panel labels rough estimates when samples are scarce. [See test conditions and historical results](docs/benchmarks.md).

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
