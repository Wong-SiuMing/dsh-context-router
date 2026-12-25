<p align="center"><img src="./icon.svg" width="68" alt=""></p>

# DSH Context Router · 上下文路由

[English](README.en.md) · [使用与校准](docs/usage.md) · [基准与限制](docs/benchmarks.md) · [MIT](LICENSE)

**DeepSeek Harness 非官方社区插件，由 Wong-SiuMing 独立维护。**

让 DSH 在每一步只声明当前任务可能用到的第三方工具、MCP 服务和技能摘要。支持标准模式和 PTC。规则在本地运行，不为筛选额外请求模型。

![上下文路由标准模式面板，使用演示数据](docs/standard.png)

*截图由插件实际面板组件渲染，使用虚构的服务、模型与示例计数。*

## 从查资料到做表格

| 你说 | 路由如何响应 |
| --- | --- |
| 翻译成英文：春天来了。 | 精简无关的第三方工具和技能目录。 |
| 查一下这只股票的行情 | 重新判断任务，查找已注册的金融工具和技能。 |
| 把上面的结果整理成 Excel | 保留金融能力，同时匹配表格相关工具。 |
| 换个话题，帮我生成一张图片 | 重新选择图片能力，停止沿用上个任务的选择。 |

具体结果取决于 DSH 当前暴露的能力、名称和描述。插件按 MCP 服务分组选择，恢复时可以只补一个绑定。遇到不明确的任务或不完整的目录时，会保守地保留更多能力。

## 安装

**版本** 0.14.0 · **适用 DSH** 0.3.0-rc.4 / 0.3.0-rc.5 / 0.4.0-alpha.1

从项目目录运行下面的命令，在独立的 `router-demo` 配置中试用。使用与 DSH 匹配的 Node.js 版本。

```sh
npm ci --ignore-scripts
dsh plugin --profile router-demo add ./
dsh --profile router-demo web
```

已有构建好的安装包时，可在安装包所在目录直接运行以下命令，无需构建或授权安装脚本。

```sh
dsh plugin --profile router-demo add ./dsh-context-router-0.14.0.tgz
```

进入同一配置的会话，发送新问题，打开 **上下文路由 · 按需加载**。在高级观测里可以按名称检索实际声明，查看已调用的工具、缓存读写和耗时。不要将其他注册了 `context_router_expand` 的版本同时启用。

移除插件请在对应配置执行 `dsh plugin --profile router-demo remove dsh-context-router`。

## 预计节省与实际输入

当前输入来自 DSH 返回的用量，包含历史消息和缓存读写。预计节省来自工具声明、技能目录和插件说明的变化。两者口径不同。默认显示 DSH 粗估，有本地同模型对照时可启用校准。旧步骤缺少记录会显示 “—”。

![标准模式和 PTC 的历史输入用量对照](docs/benchmark.svg)

上图为前序版本的一组历史测量，每种模式汇总三组同模型请求。不同工具目录、任务和缓存条件会影响结果。详见[方法与原始汇总](docs/benchmarks.md)。

## 权限与数据

- 插件读取当前可见上下文和工具注册信息，临时调整提供给模型的声明。不会替用户执行工具或扩大权限。
- 本插件没有自己的网络客户端，不上传遥测。DSH 和模型服务仍按原有设置处理请求。模型可见的工具仅由宿主最终决定。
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
