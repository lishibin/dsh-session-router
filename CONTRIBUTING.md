# 参与贡献 · Contributing

欢迎用中文或英文提交 [Issue](https://github.com/lishibin/dsh-session-router/issues/new/choose) 和 Pull Request。最有用的路由反馈通常只需要两个虚构项目、几条对话和预期的目标会话。

如果你试用了其他 DSH 版本、浏览器或操作系统，欢迎提交[兼容性报告](https://github.com/lishibin/dsh-session-router/issues/new?template=compatibility.md)。只需列出实际检查过的项目。

## 反馈路由

直接填写[路由反馈](https://github.com/lishibin/dsh-session-router/issues/new?template=routing.yml)，或从插件和演示页打开预览。用虚构的项目和消息描述上次任务、追问和期望目标。涉及敏感信息请走[私下安全报告](SECURITY.md)。

## 报告问题

- 写明插件、DSH、Node.js、浏览器与操作系统版本，以及当时选择的路由方式。复现时如果用了别名、图钉或回复箭头，请一并说明。
- 将项目名、目录、消息和模型回复替换为虚构数据。请勿公开 DSH 登录链接、令牌、密钥、Cookie、配置目录、原始日志或私人对话。
- 涉及越权、审批绕过或跨项目泄露的情况请走[私下安全报告](SECURITY.md)。

## 提交改动

1. Fork 仓库，从 `main` 新建分支。在仓库根目录执行下方检查。
2. 每次尽量解决一个具体问题。路由行为变更请补充能复现问题的用例。界面变更请检查中英文、窄屏以及中文输入法。
3. 在 PR 中说明用户遇到的问题、你的解决方案、实际运行的检查和未覆盖的环境。请勿提交安装包、临时配置或真实工作区的截图。

## Development

Issues and pull requests in Chinese or English are welcome. A useful routing report includes a small fictional example, the intended project and thread, the observed result, the routing mode and the versions involved. Remove private text, credentials, profile data and login URLs. Use [private reporting](SECURITY.md) for security issues.

Trying another DSH version or platform? Share the results you observed in a [compatibility report](https://github.com/lishibin/dsh-session-router/issues/new?template=compatibility.md). The Markdown template is also available to GitHub CLI users.

Fork this repository, create a branch from `main` and use Node.js 24.9 or newer with npm. Run these checks from the repository root.

```bash
npm ci
npm run check
npm test
npm run eval:routing
```

The isolated integration suite needs DSH on your path and a local Chromium browser. It uses temporary workspaces and a local model fixture. See the [engineering notes](docs/engineering.md) for host versions, browser selection and test coverage.

```bash
npm run test:host -- --browser
```

For [routing feedback](https://github.com/lishibin/dsh-session-router/issues/new?template=routing.yml), share a fictional example only. When turning a report into a test, strip identifiers and preserve the intended decision. Add a separate regression test for new cases. Keep the [published evaluation set](docs/routing.md) fixed so comparisons stay meaningful.

Keep changes focused. Add a regression test when changing routing behavior. For UI work, check both languages, narrow screens and composition input. Explain the user-visible change, the checks you ran and any gaps in the pull request. Contributions are distributed under the [MIT license](LICENSE).
