# 路由回归测试 · Routing regression results

[试试两个项目一起继续](https://lishibin.github.io/dsh-session-router/?lang=zh&demo=continue) · [Try the same example in English](https://lishibin.github.io/dsh-session-router/?lang=en&demo=continue) · [反馈去向 · Report a route](https://github.com/lishibin/dsh-session-router/issues/new?template=routing.yml)

v0.2.0 在固定的 127 个中英文合成案例中通过 127 个，v0.1.0 通过 92 个。这些用例刻意集中在容易出错的输入上，开发过程中也用它们调整了规则。结果只能说明这组回归测试的表现，不能推算真实用户或线上模型的准确率。

These 127 synthetic cases stress known edge conditions. The rules were tuned against this suite. The results measure regression coverage. They provide no estimate of live user accuracy, model quality or cost.

## 单次决策 · Single-request decisions

| 类别 · Category | v0.1.0 | v0.2.0 |
| --- | ---: | ---: |
| 项目与会话定位 · Destination | 20/20 | 20/20 |
| 追问与切换 · Follow-up | 15/28 | 28/28 |
| 否定与歧义 · Ambiguity | 8/28 | 28/28 |
| 固定、禁用与确认 · Controls | 11/12 | 12/12 |
| 只读概览 · Overview | 16/16 | 16/16 |
| 分发预览 · Split | 11/11 | 11/11 |
| 模拟分类器响应 · Model guard | 11/12 | 12/12 |
| 合计 · Total | 92/127 | 127/127 |

其中 42 题应自动选定会话。旧版做出 51 次自动选择，29 次正确，22 次本应先确认，另外 13 次在可以确定时仍要求用户选择。新版自动选择 42 次，均符合题目的预设目标。用例检查的是路由器返回的决策，不会执行任务。

42 cases call for automatic delivery. v0.1.0 chose automatically 51 times, including 29 correct choices and 22 cases requiring review. It also asked 13 unnecessary questions. v0.2.0 chose automatically 42 times, matching the expected project and thread in each case. The runner never submits tasks.

- “再短一点”和 “Make it shorter” 应回到最近明确的会话。没有可靠上文时先询问。
- “行业趋势报告怎么写”开头的“行”不足以表示同意。在仅本地路由模式下应先询问。
- “不要回到上一个项目”应停下。固定会话与切换要求冲突时同样需要确认。
- When nine threads compete for eight model slots, the router requires review even if a simulated classifier returns high confidence.

## 复现 · Reproduce

在有完整 Git 历史的源码仓库使用 Node.js 24.9 或更高版本。Use a full Git clone with Node.js 24.9 or newer.

```bash
npm ci
npm run eval:routing
npm run eval:routing -- --compare
node scripts/evaluate.mjs --compare --json
npm test
```

The [cases](https://github.com/lishibin/dsh-session-router/blob/7e7b526fe7634f393a3f05d626bbce5bdbf9da8d/scripts/routing-cases.mjs) were committed before the routing changes. The [runner](https://github.com/lishibin/dsh-session-router/blob/v0.2.0/scripts/evaluate.mjs) imports the two baseline modules from [v0.1.0](https://github.com/lishibin/dsh-session-router/commit/e0b918814adcf4e99969417724ef85b2c6ef2d41) in a temporary directory. Both versions use identical inputs. No credentials, user conversations or network requests are involved.

Scoring checks the exact destination, including whether to create a new thread. An expected question permits an unsent suggestion. Cases marked with `?` additionally check that suggestion. Splits require ordered destinations and the original text of each trimmed excerpt. Model responses and errors are scripted. A partial catalog must trigger review.

## 多项目续做 · Multi-project continuation

多轮场景单独验证。刚让两个项目分别完成一项任务，输入“继续下一步工作”，应先看到各自的上次任务。选择取消应投递零条，确认后每个原会话只应收到同一句新追问。原任务内容用于核对，不能重发。先后点击确认和重启测试也要避免重复投递。

The [router tests](https://github.com/lishibin/dsh-session-router/blob/v0.2.0/test/router.test.mjs) and [isolated DSH Web checks](engineering.md) cover multiple turns separately. They verify confirmation, cancellation, narrowing to one destination, stale targets, retries and the exact text delivered to each thread. Browser tests use simulated replies in real DSH workspaces. Their results are separate from the 127 cases.

## 反馈 · Feedback

可以在消息下或演示页的“消息去向”中选择“反馈这次路由”。核对预览后自行打开 GitHub 草稿。请只添加虚构示例。涉及权限或敏感信息的问题请[私下报告](https://github.com/lishibin/dsh-session-router/security/advisories/new)。

Choose **Give routing feedback** under a reply or in the demo route inspector. Review the draft before opening GitHub. Add fictional examples only. Please [report security issues privately](https://github.com/lishibin/dsh-session-router/security/advisories/new).
