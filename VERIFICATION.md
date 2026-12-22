# 0.1.0 验证记录

测试时间为 2026 年 12 月 22 日。环境为 macOS、Node.js 24.22.3 和本机 Chrome。测试使用临时 DSH 配置、示例会话和本机模型响应。路由分类经过 DSH 的 DeepSeek Messages 适配器。真实模型的准确率、延迟、使用费用及外网部署环境未评估。

## 交付文件

```text
54cad8fb5286f051968b63f7058c43c40b00497756a4476b733a581603d21340  dsh-session-router-0.1.0.tgz
```

两个版本都安装了上述同一文件。安装包内的 27 个文件均与源码逐字节比对，包含 `src`、`docs`、清单、插件配置、许可证和说明文档。

## 自动检查

| 命令 | 结果 |
| --- | --- |
| `npm test` | 38 项通过，0 项失败，0 项跳过 |
| `npm run check` | 27 个 JavaScript 模块和 27 个发布包条目通过检查 |
| `npm run test:host -- --browser --release` | DSH 0.2.2-rc.5 通过，退出码 0 |
| `npm run test:host -- --next --browser --release` | DSH 0.3.0-rc.4 通过，退出码 0 |

先将安装包置于项目根目录，再使用 `--release`。测试环境搭建方法见[工程说明](docs/engineering.md)。

## 本机 DSH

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

## 第二个隔离安装的 DSH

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
