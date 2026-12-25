![DSH Context Router 工具选择全自动。照常提问，每轮本地筛选，追问时按需补充，并用本机对照自动校准节省量。](docs/hero-zh.png)

[English](README.en.md) · **[下载最新正式版](https://github.com/Wong-SiuMing/dsh-context-router/releases/latest)** · [安装](#安装) · [使用与校准](docs/usage.md) · [基准与限制](docs/benchmarks.md) · [MIT](LICENSE)

**装好后，照常说你想做什么。** 不用先想该开哪个插件、记住工具名，或为每个任务手动编组。DSH Context Router 在每次请求发出前，从 DeepSeek Harness 已启用的第三方插件、MCP 工具和技能摘要中自动筛选，减少模型要读的无关说明。

筛选在本地完成，**不额外调用模型**。标准模式和 PTC 都能用，保留 PTC 固定工具与 DSH 原有权限确认。

## 追问一句，能省掉哪一步？

![先查苹果股价，再把结果整理成 Excel。表格工具尚未加载时，Tool Discovery 的模型先请求加载，下一步可用。Context Router 匹配成功时在追问当步就提供行情和表格工具。](docs/compare-zh.png)

[DSH Tool Discovery 的按需流程](https://github.com/KouzakiUmi/dsh-tool-discovery/blob/4e4e3b7748d82be837b8a4891329a3bc4959b5d0/README.md#L27-L31)中，模型调用 `tool_load` 后，下一步才能使用新工具。**Context Router 在模型收到追问前就能补上表格工具**，匹配成功时省去单独请求加载的步骤。

我们用模拟工具在 DSH 的标准和 PTC 模式下验证了这段对话。两种模式都在追问当步保留了行情工具、补上了表格工具。这里只验证工具是否可用，没有实际查价、生成文件或测量两款插件的速度。

<details>
<summary>查看每轮工具选择示意图</summary>

![从六个示例工具中选出行情，追问导出 Excel 时保留行情并补上表格。](docs/overview-zh.png)

换成独立任务时，路由会重新判断。需求不明确时可能保留全量。漏选时，模型可以用 `context_router_expand` 申请补充，下一步生效。

</details>

## 与其他按需加载方案相比

| 你关心的事 | 同类插件的做法 | DSH Context Router |
| --- | --- | --- |
| 要提前设置工具分组吗？ | [Capability Menu](https://github.com/PKUfudawei/dsh-capability-menu/blob/46de9edb639fcf64a6d223fa66ba875ff807d289/README.md#L104-L108) 支持常驻、按需和禁用。按需工具由模型搜索，再按 ID 调用。 | 直接根据当轮任务选出相关工具，不用事先逐项划分。 |
| 聊到一半换任务呢？ | [Tool Search](https://github.com/Letter2025/dsh-tool-search/blob/0062a3156c9c76fefecdabc22cab940a92f26960/README.md#L85-L87) 的可选语义预加载在首轮运行，后续可检索、复用已加载的工具。 | 每轮在本地重新判断。相关追问沿用需要的工具，独立任务重新选。 |
| 节省量怎么算？ | [ToolSlim](https://github.com/z3377097916-web/toolslim/blob/498b6fac137d1a3f076b6239c6d716948e2061aa/README.md#L135-L137) 比较原始 MCP 目录与代理工具的 token 数。 | 估算工具声明、技能摘要和插件说明的变化，有相近样本时按供应商、模型和模式自动校准。 |

对比依据为各项目链接中的公开文档。校准样本不足时，面板会标明粗估。[查看实测条件和历史结果](docs/benchmarks.md)。

## 安装

**版本** 0.14.0 · **适用 DSH** 0.3.0-rc.4 / 0.3.0-rc.5 / 0.4.0-alpha.1

下载[安装包](https://github.com/Wong-SiuMing/dsh-context-router/releases/download/v0.14.0/dsh-context-router-0.14.0.tgz)，在下载目录执行以下命令，使用独立的 `router-demo` 配置试用。

```sh
dsh plugin --profile router-demo add ./dsh-context-router-0.14.0.tgz
dsh --profile router-demo web
```

开发者也可以从源码安装。使用与 DSH 匹配的 Node.js 版本，从项目根目录执行以下命令。

```sh
npm ci --ignore-scripts
dsh plugin --profile router-demo add ./
dsh --profile router-demo web
```

进入同一配置的会话，发送新问题，打开 **上下文路由 · 按需加载**。在高级观测里可以按名称检索实际声明，查看已调用的工具、缓存读写和耗时。不要将其他注册了 `context_router_expand` 的版本同时启用。

移除插件请在对应配置执行 `dsh plugin --profile router-demo remove dsh-context-router`。

## 安装后自动按本机模型校准

**默认开启，无需填写模型名、密钥或校准系数。** 插件从 DSH 的实际请求和响应识别供应商、模型和模式。标准和 PTC 分开校准，切换模型时自动切换样本。校准只修正面板的预计节省量，不改变筛选、模型选择或实际用量，也不会自动发送额外请求。

打开面板查看“本步预计节省”。出现“自动校准中，暂用 DSH 粗估”表示当前还没有相近对照。插件会在同一运行实例中，自动匹配一小时内新会话的全量和筛选请求。日常使用中如果一直没有全量请求，就会继续粗估。

**想尽快验证时**，保持同一配置、模型、模式、工作目录和工具不变，分别在两个空白会话里发送以下第一条消息。这两次请求按你的服务商规则计费。

1. 全量组用 `全量，请只回复 OK。`
2. 筛选组用 `翻译成英文：春天来了。`

两次都应正常结束且不调用工具。若省去的声明和目录合计粗估至少 128 tokens，且其他条件相近，下一次相似请求会显示“本机自动校准”和对照组数。**一组也会校准，但可信度仍为低。** 至少两组相近且稳定的对照才可能显示中等。另一种模式需独立积累样本。详见[匹配条件、关闭与清除](docs/usage.md)。

### 可直接交给 AI 的部署指令

> 在我指定的 DSH 配置中按本 README 安装并加载插件，保留当前供应商、模型、模式和工具权限。保持自动校准开启，不导入示例系数，不读取或输出密钥。核对面板显示的实际模型、模式、校准来源和相近对照组数。仅在我授权发送测试请求后，按上面的两条消息分开新建会话验证。没有匹配样本时报告“等待样本”，不要宣称校准完成。

## 预计节省与实际输入

![上下文路由标准模式面板，使用演示数据](docs/standard.png)

*截图由插件实际面板组件渲染，使用虚构的服务、模型与示例计数。*

当前输入来自 DSH 返回的用量，包含历史消息和缓存读写。预计节省来自工具声明、技能目录和插件说明的变化。它是估算值，不能直接当作账单差额。旧步骤缺少记录会显示 “—”。

![标准模式和 PTC 的历史输入用量对照](docs/benchmark.svg)

上图为前序版本的一组历史测量，每种模式汇总三组同模型请求。不同工具目录、任务和缓存条件会影响结果。详见[方法与原始汇总](docs/benchmarks.md)。

## 权限与数据

- 插件读取当前可见上下文和工具注册信息，临时调整提供给模型的声明。不会替用户执行工具或扩大权限。
- 本插件没有自己的网络客户端，不上传遥测。DSH 和模型服务仍按原有设置处理请求。模型可见的工具仅由宿主最终决定。
- 校准缓存只保留模型与模式组合的哈希、时间和数字统计，不写入对话、工具名、路径或密钥。样本有效期为 30 天。
- DSH 会话可保留目录、声明和路由统计。分享截图或报错前，请遮盖账号、模型别名、工具名和路径。
- 匹配可能漏选。可在下一条消息点名工具，或让模型通过 `context_router_expand` 补充。详见[恢复示例](docs/usage.md)。

## 开发与验证

```sh
npm ci --ignore-scripts
npm test
npm run bench
npm pack --dry-run --ignore-scripts
```

[隔离测试与贡献指南](docs/usage.md#development) · [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) · [许可与来源](docs/benchmarks.md#credits)

DeepSeek Harness 非官方社区插件，由 Wong-SiuMing 独立维护。
