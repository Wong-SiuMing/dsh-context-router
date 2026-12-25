# 发布流程

## 正式版同步

- 在 GitHub 创建草稿，标签用 `vX.Y.Z`，与包内版本一致。先上传 `dsh-context-router-X.Y.Z.tgz` 和 `SHA256SUMS`，再将草稿发布为最新正式版。对应提交应包含 [发布工作流](../.github/workflows/publish-npm.yml)。
- [社区原帖](https://github.com/deepseek-ai/deepseek-harness/discussions/16583)使用 GitHub 最新正式版链接和 Shields.io 版本徽章，四张图片引用主分支。图片和徽章可能有缓存。历史测试数据保留测量版本。无需授权工作流编辑其他仓库的帖子。
- npm 首次配置需要维护者登录并验证账号。首次发布后，为 `dsh-context-router` 配置 [npm 可信发布](https://docs.npmjs.com/trusted-publishers/)，选择 GitHub Actions，所有者填 `Wong-SiuMing`，仓库填 `dsh-context-router`，文件填 `publish-npm.yml`，环境留空，允许 `npm publish`。在 npm 规定的验证期内完成首次自动发布。
- 工作流使用 GitHub 托管的运行器和 OIDC，校验发布附件的 SHA-256、包名、版本和仓库地址后发布同一份安装包。预发布版不发布到 npm。在 [Actions](https://github.com/Wong-SiuMing/dsh-context-router/actions/workflows/publish-npm.yml) 选择主分支手动运行，默认仅预演。若最新正式版尚未同步到 npm，可勾选 `publish` 补发，已发布的 npm 版本不能覆盖。

## GitHub Release 示例（0.14.0）

**DSH Context Router v0.14.0 · 按需加载第三方工具、MCP 和技能**

首个公开发行候选版本。支持标准模式和 PTC。插件按任务选择可见能力，跟随相关追问，在缺少能力时提供定向补充。面板分别显示实际输入和预计节省量。默认按实际供应商、模型和模式自动校准，无需额外请求。

- 支持 DSH 0.3.0-rc.4、0.3.0-rc.5 和 0.4.0-alpha.1。
- 安装包为 `dsh-context-router-0.14.0.tgz`，校验文件为 `SHA256SUMS`。
- 运行 `dsh plugin --profile router-demo add ./dsh-context-router-0.14.0.tgz` 安装到独立配置。
- 同一配置下避免安装其他使用 `context_router_expand` 的版本。
- 不确定的任务可能保留全量。面板估算不能用于计算账单。

## 社区展示帖示例

**DSH｜Context Router｜让工具、MCP 和技能随任务按需加载**

> 非官方项目，由社区开发者 Wong-SiuMing 独立开发和维护，与 DeepSeek 官方无隶属关系。

项目地址 [Wong-SiuMing/dsh-context-router](https://github.com/Wong-SiuMing/dsh-context-router) · MIT

装了很多工具和技能之后，翻译一句话也可能带上好几套与翻译无关的工具声明。这个插件从 DSH 当前可用的能力里按任务选择。比如先查行情、再把结果导出成 Excel，路由会保留两个领域的能力。缺少某个工具时，模型可以请求下一步只补这个工具。

插件通过 DSH 的工具注册表、请求组装和会话投影工作。标准模式和 PTC 都能查看当前工具、技能目录、实际输入和预计节省量。筛选在本地完成，不额外请求模型。任务不明确时会保守地保留更多工具。

[安装与用法](https://github.com/Wong-SiuMing/dsh-context-router#readme) · [性能对照与局限](https://github.com/Wong-SiuMing/dsh-context-router/blob/main/docs/benchmarks.md)

![标准模式演示](https://raw.githubusercontent.com/Wong-SiuMing/dsh-context-router/main/docs/standard.png)
![PTC 演示](https://raw.githubusercontent.com/Wong-SiuMing/dsh-context-router/main/docs/ptc.png)

欢迎提供可复现的漏选案例。请只提供脱敏的任务示例、DSH 版本和预期使用的能力。

## 维护者清单

1. 在干净工作区执行 `npm ci --ignore-scripts`、`npm test`、`npm run bench` 和[宿主检查](usage.md#development)。检查 `npm pack --dry-run --ignore-scripts` 文件清单。
2. 如选择 GitHub，确认项目可见性、MIT 署名、标签和图片地址。仓库 Topics 建议使用 `dsh-plugin`、`deepseek-harness`、`context-routing`、`mcp`、`skills`。发布后再检查匿名访问及从干净配置按提交安装。
3. 在已提交的版本运行 `npm run market:index`，会生成 `release/index.json`，指向当前完整提交 ID。默认时间取提交时间，可用 `npm run market:index -- <Unix秒>` 指定实际发布时间。执行 `npm pack --ignore-scripts --pack-destination release` 并为压缩包与索引生成 SHA-256 校验值。不要把工作区的私有配置作为安装包附件。
4. 按上方流程发布与安装包同一提交的正式版。发版后检查社区原帖、Actions 结果和匿名安装。
5. 如选择[自定义索引](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/plugin-market.md)，先确保索引引用的提交可公开下载。把索引部署到返回 2xx 且不重定向的 HTTPS 地址，在启用实验性索引的独立配置中测试发现和安装。索引已内嵌图标。自建索引不代表获得官方推荐。
6. 首次发布前核实 npm 包名归属、包清单和隔离安装结果。
