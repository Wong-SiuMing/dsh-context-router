# 0.14.0 · 发布准备

此页提供离线发布材料。以下流程均需维护者主动选择。仓库内的脚本不推送、不发布 npm 包，也不会自动提交社区帖子。

## GitHub Release 草稿

**DSH Context Router v0.14.0 · 按需加载第三方工具、MCP 和技能**

首个公开发行候选版本。支持标准模式和 PTC。插件按任务选择可见能力，跟随相关追问，在缺少能力时提供定向补充。面板分别显示实际输入和预计节省量。默认按实际供应商、模型和模式自动校准，无需额外请求。

- 支持 DSH 0.3.0-rc.4、0.3.0-rc.5 和 0.4.0-alpha.1。
- 安装包为 `dsh-context-router-0.14.0.tgz`，校验文件为 `SHA256SUMS`。
- 运行 `dsh plugin --profile router-demo add ./dsh-context-router-0.14.0.tgz` 安装到独立配置。
- 同一配置下避免安装其他使用 `context_router_expand` 的版本。
- 不确定的任务可能保留全量。面板估算不能用于计算账单。

## 官方社区展示帖草稿

**DSH｜Context Router｜让工具、MCP 和技能随任务按需加载**

> 非官方项目，由社区开发者 Wong-SiuMing 独立开发和维护，与 DeepSeek 官方无隶属关系。

项目地址 [Wong-SiuMing/dsh-context-router](https://github.com/Wong-SiuMing/dsh-context-router) · MIT

装了很多工具和技能之后，翻译一句话也可能带上好几套与翻译无关的工具声明。这个插件从 DSH 当前可用的能力里按任务选择。比如先查行情、再把结果导出成 Excel，路由会保留两个领域的能力。缺少某个工具时，模型可以请求下一步只补这个工具。

插件通过 DSH 的工具注册表、请求组装和会话投影工作。标准模式和 PTC 都能查看当前工具、技能目录、实际输入和预计节省量。筛选在本地完成，不额外请求模型。任务不明确时会保守地保留更多工具。

[安装与用法](https://github.com/Wong-SiuMing/dsh-context-router#readme) · [性能对照与局限](https://github.com/Wong-SiuMing/dsh-context-router/blob/main/docs/benchmarks.md)

![标准模式演示](https://raw.githubusercontent.com/Wong-SiuMing/dsh-context-router/v0.14.0/docs/standard.png)
![PTC 演示](https://raw.githubusercontent.com/Wong-SiuMing/dsh-context-router/v0.14.0/docs/ptc.png)

欢迎提供可复现的漏选案例。请只提供脱敏的任务示例、DSH 版本和预期使用的能力。

## 维护者清单

1. 在干净工作区执行 `npm ci --ignore-scripts`、`npm test`、`npm run bench` 和[宿主检查](usage.md#development)。检查 `npm pack --dry-run --ignore-scripts` 文件清单。
2. 如选择 GitHub，确认项目可见性、MIT 署名、标签和图片地址。仓库 Topics 建议使用 `dsh-plugin`、`deepseek-harness`、`context-routing`、`mcp`、`skills`。发布后再检查匿名访问及从干净配置按提交安装。
3. 在已提交的版本运行 `npm run market:index`，会生成 `release/index.json`，指向当前完整提交 ID。默认时间取提交时间，可用 `npm run market:index -- <Unix秒>` 指定实际发布时间。执行 `npm pack --ignore-scripts --pack-destination release` 并为压缩包与索引生成 SHA-256 校验值。不要把工作区的私有配置作为安装包附件。
4. 如选择 GitHub Releases，创建指向同一提交的 `v0.14.0` 标签，附上安装包和校验文件。公开可读后再到 [Show Your Plugins!](https://github.com/deepseek-ai/deepseek-harness/discussions/categories/show-your-plugins) 按[版规](https://github.com/deepseek-ai/deepseek-harness/discussions/2004)发帖。一个项目发一帖。
5. 如选择[自定义索引](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/plugin-market.md)，先确保索引引用的提交可公开下载。把索引部署到返回 2xx 且不重定向的 HTTPS 地址，在启用实验性索引的独立配置中测试发现和安装。索引已内嵌图标。自建索引不代表获得官方推荐。
6. 如选择 npm，重新核实包名归属及可用性，必要时使用自己的 scope 并同步包名、客户端模块 ID 和补丁。先检查包清单并验证安装，再由维护者决定是否发布。Git 分发无需 npm 发布。
