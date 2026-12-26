# One Chat 验证记录

## 2026 年 12 月 26 日 · 公开安装和交互演示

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
| `--next --index --discover --browser` | 从“发现”页读取公开索引，核对确认框中的仓库和提交，安装并选择[立即启用](.github/images/enable.png)，重启及卸载检查通过 |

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
