# One Chat 验证记录

## 2026 年 12 月 26 日 · v0.2.0 发布包

环境为 macOS、Node.js 24.22.3、npm 11.19.1 和 Chrome。DSH 测试使用独立临时配置、示例项目和回环模拟服务。没有读取真实用户会话或调用在线模型。

```text
8e4a60bcc85a0325911a96b780c4ae1e309114b7533ef0436c220cc20fbc77e3  dsh-session-router-0.2.0.tgz
```

| 检查 | 结果 |
| --- | --- |
| `npm test` | 58 项通过，无跳过 |
| `npm run check` | 41 个 JavaScript 模块及 30 个安装包条目通过 |
| `npm run eval:routing -- --compare` | [固定的 127 个合成案例](docs/routing.md)从 92 个通过提升至 127 个通过。调试使用了这些用例，真实请求准确率仍未知 |
| `npm run test:demo -- --screens` | 13 组视口和语言检查，中英文交互通过，预览反馈草稿不会发出网络请求 |
| `npm run test:host -- --release --browser` | DSH 0.2.2-rc.5，中英文界面和服务端检查通过 |
| `npm run test:host -- --next --release --browser` | DSH 0.3.0-rc.4，同一压缩包通过 |
| `npm run test:host -- --release --upgrade` | DSH 0.2.2-rc.5，从 v0.1.0 升级、换回旧版、再次升级通过 |
| `npm run test:host -- --next --release --upgrade` | DSH 0.3.0-rc.4，相同往返测试通过 |

确认两个独立任务的续做预览后，原会话分别收到一次原文。取消另一条预览时收到零条。旧版可以重新读取含待确认记录的配置。新版再次打开时保留历史、别名和预览，重复确认未造成额外投递。旧版界面只显示普通分发卡片。跨版本切换前建议先处理重要的待确认任务。

压缩包中的 30 个文件逐一与源文件比对。使用干净的 Git 源码、`npm ci --offline --ignore-scripts` 和 `npm pack --ignore-scripts` 重建，两个安装包逐字节一致。详见[工程说明](docs/engineering.md)。GitHub 反馈测试止于核对链接和本地预览，没有代用户提交 Issue。

### v0.2.0 公开安装与演示

[GitHub Release](https://github.com/lishibin/dsh-session-router/releases/tag/v0.2.0) · [插件提交](https://github.com/lishibin/dsh-session-router/commit/097d94b230755c49ce751c4286be163cb60e226e) · [演示页部署](https://github.com/lishibin/dsh-session-router/commit/52553d78efbf2ca34a5d135bc7700e25c566ca0f) · [双项目预览](https://lishibin.github.io/dsh-session-router/?lang=zh&demo=continue)

使用发布后更新过 `site/index.json` 的 [6431217](https://github.com/lishibin/dsh-session-router/commit/643121720378c3e7ae2fd104cd5383e76f74ffa2) 复测公开安装。标签内保留的是打标签时的上一个索引。使用 `main` 分支复现当前公开安装路径。

| 入口 | 检查结果 |
| --- | --- |
| 公开下载 | 匿名下载的 `.tgz` 和 `SHA256SUMS` 都与本地逐字节一致。校验通过 |
| `npm run test:demo -- --live` | 公开站点中文桌面和英文手机交互通过，含继续多个项目、只选一项、取消、复制安装命令、反馈预览和隐私检查 |
| `npm run test:host -- --github --browser` | 0.2.2-rc.5 通过标签安装、浏览器交互、重启和卸载测试 |
| `npm run test:host -- --published` | 0.2.2-rc.5 直接从公开压缩包地址安装，服务端集成测试通过 |
| `--github --upgrade` 和 `--next --github --upgrade` | 两个宿主分别用公开 v0.2.0 GitHub 标签完成升级、回退和再升级，历史、别名、去重与待确认任务通过检查 |
| `npm run test:host -- --next --index --discover --browser` | 0.3.0-rc.4 从 DSH 图形界面添加索引，核对[安装确认框](.github/images/install-v020.png)，安装后[立即启用](.github/images/enable.png)，中英文交互、重启及卸载测试通过 |

[公开索引](https://lishibin.github.io/dsh-session-router/index.json) 直接返回 HTTP 200 和 `application/json`。DSH 的解析器生成两个固定的 Git 安装地址，分别对应 v0.2.0 和 v0.1.0。演示页 15 个对外文件与静态构建一致。公开的[反馈表单源文件](.github/ISSUE_TEMPLATE/routing.yml)与本地一致。测试没有在 GitHub 上发送反馈。

## 2026 年 12 月 26 日 · v0.1.0 公开安装和交互演示

以下检查覆盖新增的[交互演示](https://lishibin.github.io/dsh-session-router/?lang=zh)、[单插件索引](https://lishibin.github.io/dsh-session-router/index.json)和安装说明。环境为 macOS、Node.js 24.22.3、pnpm 10.28.0 和 Chrome。所用插件仍为 [v0.1.0](https://github.com/lishibin/dsh-session-router/releases/tag/v0.1.0)。`src/` 与该标签对应的 [e0b9188](https://github.com/lishibin/dsh-session-router/commit/e0b918814adcf4e99969417724ef85b2c6ef2d41) 一致。

| 检查 | 实测结果 |
| --- | --- |
| `npm test` | 43 项通过，0 项跳过，含 5 项演示与发布检查 |
| `npm run check` | 检查 35 个 JavaScript 模块和 27 个安装包条目 |
| `npm run test:demo` | 13 组语言、尺寸和触摸配置通过，宽度 320–1440 像素 |
| `npm run test:demo -- --live` | 公开站点的中文桌面和英文手机场景均通过 |
| `--github --browser` | 在 0.2.2-rc.5、0.3.0-rc.4 的临时配置中从 GitHub 标签安装，运行中英文交互、冷启动、恢复及卸载检查 |
| `--published` | 在 0.2.2-rc.5 中直接从公开 Release 压缩包地址安装，服务端集成检查通过 |
| `--next --index --browser` | 0.3.0-rc.4 自带的索引解析器生成固定提交的安装参数，版本检查、安装及浏览器测试通过 |
| `--next --index --discover --browser` | 从“发现”页读取公开索引，核对确认框中的仓库和提交，安装并选择[立即启用](https://github.com/lishibin/dsh-session-router/blob/6b8dfa59f52f9a1af394c1e56182a2b0ff136f11/.github/images/enable.png)，重启及卸载检查通过 |

复现方法见[工程说明](docs/engineering.md)。线上演示使用本地路由逻辑和预设回复。浏览器检查了跨项目切换、连续追问、分发预览、手动确认、取消、输入法、切换语言、复制内容和重置。首次加载后测试中的输入与路由没有产生新网络请求。复制测试使用独立的虚拟剪贴板。

图形安装使用真实 DSH Web 访问 GitHub Pages。索引由本仓库提供，用户需要自行添加。消息路由和回复测试使用临时工作区与本机模型模拟服务，未评估真实模型的准确率和成本。

## 2026 年 12 月 22 日 · v0.1.0 发布包

测试时间为 2026 年 12 月 22 日。环境为 macOS、Node.js 24.22.3 和本机 Chrome。测试使用临时 DSH 配置、示例会话和本机模型响应。路由分类经过 DSH 的 DeepSeek Messages 适配器。真实模型的准确率、延迟、使用费用及外网部署环境未评估。

### 交付文件

```text
54cad8fb5286f051968b63f7058c43c40b00497756a4476b733a581603d21340  dsh-session-router-0.1.0.tgz
```

两个版本都安装了上述同一文件。安装包内的 27 个文件均与源码逐字节比对，包含 `src`、`docs`、清单、插件配置、许可证和说明文档。

### 自动检查

| 命令 | 结果 |
| --- | --- |
| `npm test` | 38 项通过，0 项失败，0 项跳过 |
| `npm run check` | 27 个 JavaScript 模块和 27 个发布包条目通过检查 |
| `npm run test:host -- --browser --release` | DSH 0.2.2-rc.5 通过，退出码 0 |
| `npm run test:host -- --next --browser --release` | DSH 0.3.0-rc.4 通过，退出码 0 |

先将安装包置于项目根目录，再使用 `--release`。测试环境搭建方法见[工程说明](docs/engineering.md)。

### 本机 DSH

```text
Testing DSH 0.2.2-rc.5
Using the release tarball dsh-session-router@0.1.0
Installed the npm archive in an isolated Web profile
Browser UI passed · zh-CN
Direct route, exact receipt, and idempotency passed
Host LLM classification passed
Multi-turn routing, project switching, explicit threads, clarification and new threads passed
Aliases, pin conflicts, confirmation and exclusions passed
Live preview, concurrent project, targeted dequeue and cancellation passed
Read-only status and dispatch isolation passed
Browser UI passed · en-US
Persistent transcript, preferences and cold session resume passed
New workspace, first message, and independent transcript removal passed
Removed the plugin from the test profile
```

### 第二个隔离安装的 DSH

```text
Testing DSH 0.3.0-rc.4
Using the release tarball dsh-session-router@0.1.0
Installed the npm archive in an isolated Web profile
Browser UI passed · zh-CN
Direct route, exact receipt, and idempotency passed
Host LLM classification passed
Multi-turn routing, project switching, explicit threads, clarification and new threads passed
Aliases, pin conflicts, confirmation and exclusions passed
Live preview, concurrent project, targeted dequeue and cancellation passed
Read-only status and dispatch isolation passed
Browser UI passed · en-US
Persistent transcript, preferences and cold session resume passed
New workspace, first message, and independent transcript removal passed
Removed the plugin from the test profile
```
