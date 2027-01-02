# 发布流程

## 正式版同步

**v0.16.9 发布范围**　上一公开版为 v0.16.6。本次合并了 v0.16.7 至 v0.16.9 的路由、回执校验、用量计数与面板改动。版本号以 `package.json`、`package-lock.json`、`client.js` 和中英文首页为准。公开包沿用 `dsh-context-router` 和 `dshContextRouter`，只使用本机学习或手动配置的校准数据。公开仓库仅保留[汇总测试结果](benchmarks.md#ptc-0169)与合成用例。

发布前，在独立配置中分别测试从上一公开版升级和全新安装。用解包或安装后的目录设置 `ROUTER_TEST_BUNDLE`，复跑[宿主检查](usage.md#development)。确认版本包、固定名安装包和远端下载的 SHA-256 一致。

- 在 GitHub 创建草稿，标签用 `vX.Y.Z`，与包内版本一致。在项目根目录运行 `npm run release:pack`，将 `release/vX.Y.Z/` 下的版本包、固定名 `dsh-context-router.tgz` 和 `SHA256SUMS` 一起上传，再将草稿发布为最新正式版。对应提交应包含 [发布工作流](../.github/workflows/publish-npm.yml)。
- [社区原帖](https://github.com/deepseek-ai/deepseek-harness/discussions/16583)使用 GitHub 最新正式版链接和 Shields.io 版本徽章，展示图片引用主分支。图片和徽章可能有缓存。历史测试数据保留测量版本。无需授权工作流编辑其他仓库的帖子。
- npm 自动发布已关闭。发布 GitHub 正式版不会触发 npm 工作流。在 [Actions](https://github.com/Wong-SiuMing/dsh-context-router/actions/workflows/publish-npm.yml) 选择 `main` 分支手动运行，默认仅预演。勾选 `publish` 才会尝试发布最新正式版。工作流会先校验安装包的 SHA-256、包名、版本和仓库地址。
- 正式发布前需要维护者完成 npm 账号验证和发布授权。首次发布后，为 `dsh-context-router` 配置 [npm 可信发布](https://docs.npmjs.com/trusted-publishers/)，选择 GitHub Actions，所有者填 `Wong-SiuMing`，仓库填 `dsh-context-router`，文件填 `publish-npm.yml`，环境留空，允许 `npm publish`。完成授权后仍需手动触发。

## DSH Market 同步

[市场条目](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/blob/main/data/plugins/Wong-SiuMing__dsh-context-router.yml)已经使用[固定文件名的最新正式版下载地址](https://github.com/Wong-SiuMing/dsh-context-router/releases/latest/download/dsh-context-router.tgz)，符合[收录说明](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/blob/main/contributing.md)。常规升级无需跨仓库提交。推送 main 或发布预览版不会切换下载目标。已安装的插件仍需[更新对应配置](usage.md#upgrade)。

`npm run release:pack` 只打包一次，自动生成两份字节一致的安装包和校验清单。发布前务必上传全部三件附件。[市场工作流](../.github/workflows/sync-market.yml)在正式发布后检查固定下载与版本包摘要一致，并检查市场条目。若缺少同名文件，向对应 Release 补传同一份包，再手动预演。正常跟踪不需要跨仓库令牌。

如市场条目今后变更，先运行只读预演。保持自动写入关闭。仅在确需迁移并获授权时使用 `python .github/sync_market.py --apply`，通过环境提供具备对应仓库权限的 `DSH_MARKET_TOKEN`。不向日志、版本库或 PR 写入凭据。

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
3. 在已提交的版本运行 `npm run market:index`，会生成 `release/index.json`，指向当前完整提交 ID。默认时间取提交时间，可用 `npm run market:index -- <Unix秒>` 指定实际发布时间。执行 `npm run release:pack` 生成双文件名安装包和校验清单。不要把工作区的私有配置作为安装包附件。
4. 按上方流程发布与安装包同一提交的正式版。发版后检查社区原帖、Actions 结果和匿名安装。
5. 如选择[自定义索引](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/plugin-market.md)，先确保索引引用的提交可公开下载。把索引部署到返回 2xx 且不重定向的 HTTPS 地址，在启用实验性索引的独立配置中测试发现和安装。索引已内嵌图标。自建索引不代表获得官方推荐。
6. 首次发布前核实 npm 包名归属、包清单和隔离安装结果。
