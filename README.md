# One Chat · DSH 总会话

**[在线试用](https://lishibin.github.io/dsh-session-router/?lang=zh)** · [English](README.en.md) · [下载 v0.2.0](https://github.com/lishibin/dsh-session-router/releases/tag/v0.2.0) · [工程说明](docs/engineering.md) · [参与贡献](https://github.com/lishibin/dsh-session-router/blob/main/CONTRIBUTING.md) · [MIT](LICENSE)

在一个对话框里管理所有 DeepSeek Harness 项目。让 FrameTwice 写视频开场白，再让 Locale Pinch 翻译一个按钮。两个项目都回复了。现在你只说一句“继续”，希望谁接手？

**[试 3 个免安装场景](https://lishibin.github.io/dsh-session-router/?lang=zh&demo=trial)**，先选你希望的去向，再看 One Chat 如何处理。选择保留在本页。你可以预览反馈草稿，自行决定是否在 GitHub 上公开提交。

[直接试用双项目续做](https://lishibin.github.io/dsh-session-router/?lang=zh&demo=continue) · [查看路由测试](docs/routing.md) · [反馈一次路由](https://github.com/lishibin/dsh-session-router/issues/new?template=routing.yml)

演示页直接运行插件的本地路由规则，使用虚构项目和示例回复。无需安装或提供密钥。输入只留在页面中，可以打开每个项目查看它收到的原文。

## 快速安装

已有 DSH Web 和模型配置时，在终端运行下方命令。升级 v0.1.0 时，先停止 DSH Web，用同一条命令安装新版，再启动服务。

```bash
dsh plugin --profile web add github:lishibin/dsh-session-router#v0.2.0
```

启动或重启 `dsh web`，从侧栏或“更多”打开“总会话”。这条命令使用 pnpm 安装指定 GitHub 版本。已在 macOS、Node.js 24.22.3 和 DSH 0.2.2-rc.5、0.3.0-rc.4 上验证。

[![两个项目与一次追问都在总会话中完成](docs/one-chat.png)](https://lishibin.github.io/dsh-session-router/?lang=zh)

*独立开发的非官方 DSH Web 插件。截图来自真实浏览器，使用临时工作区及模拟模型回复。*

### 从 DSH 插件页安装

如果当前版本支持[自定义插件索引](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/plugin-market.zh.md)，可以直接使用图形界面安装。

1. 在“插件”里找到“实验性插件”，启用“自定义插件索引”。
2. 打开“发现” → “添加索引源”，粘贴下方地址并添加。看到 One Chat 出现在列表后，关闭“索引源”窗口。
3. 点击 One Chat 旁的“安装”，核对仓库 `lishibin/dsh-session-router` 和 [v0.2.0 对应的提交](https://github.com/lishibin/dsh-session-router/commits/v0.2.0/)，再确认安装。
4. 等待安装完成，点击[立即启用](https://github.com/lishibin/dsh-session-router/blob/main/.github/images/enable.png)。侧栏或“更多”里会出现“总会话”。

```text
https://lishibin.github.io/dsh-session-router/index.json
```

这是由本仓库维护的单插件索引，仅列出 One Chat。首次使用时建议开启“发送前确认”。

<details>
<summary>手动下载、SHA-256 校验和源码构建</summary>

从 GitHub 下载[插件安装包](https://github.com/lishibin/dsh-session-router/releases/download/v0.2.0/dsh-session-router-0.2.0.tgz)和[校验文件](https://github.com/lishibin/dsh-session-router/releases/download/v0.2.0/SHA256SUMS)，将两个文件放在同一目录。也可以用 GitHub CLI 下载这两个文件。

```bash
gh release download v0.2.0 --repo lishibin/dsh-session-router \
  --pattern 'dsh-session-router-0.2.0.tgz' --pattern 'SHA256SUMS'
```

在下载目录执行校验和安装。以下命令适用于 macOS 和装有 `shasum` 的 Linux。也可用 `sha256sum -c SHA256SUMS` 校验。校验失败请停止安装。

```bash
shasum -a 256 -c SHA256SUMS && dsh plugin --profile web add "$PWD/dsh-session-router-0.2.0.tgz"
dsh web
```

如果 DSH Web 已经在运行，安装后重启该实例。安装时 DSH 使用 pnpm 解析运行依赖。插件复用 DSH 的模型配置。

从源码构建时，在仓库根目录执行 `npm ci` 和 `npm pack`，然后用 `dsh plugin --profile web add` 安装本地构建的 `.tgz`。GitHub 提供的 Source code 压缩包用于开发。[查看本版本测试记录](https://github.com/lishibin/dsh-session-router/blob/v0.2.0/VERIFICATION.md)。

</details>

普通首页默认进入“总会话”。带有目标的链接仍打开原目标。右上角可以调整首页偏好、项目范围和路由方式。DSH 原生入口仍然可用。

## 第一次使用

1. 点击右上角“项目”，确认可以接收消息的工作区。给 FrameTwice 增加“录屏、宣传片”之类的别名。每个别名为 2 到 48 个字符，每个项目最多 12 个。
2. 如果没有项目，可以在“添加项目”填入 DSH 宿主机已有目录的绝对路径。这会在 DSH 注册工作区。添加前请确认该目录适合交给代理访问。
3. 输入一条任务。消息下方会显示目标项目、会话标题和选择依据。需要你做决定时，候选项或原生审批卡片会出现在同一个页面。
4. 对敏感工作区，建议先选“发送前确认”，或在项目列表取消勾选。开启“仅本地路由”可以关掉额外的分类模型调用。

| 输入或操作 | 行为 |
| --- | --- |
| `宣传片 把开头缩短两秒` | 用项目别名定位工作区。有多个主题时进一步判断会话 |
| `再短一点` | 在上下文清晰时延续最近的任务 |
| `继续下一步工作` | 刚处理两个不同项目时先预览两项任务，确认后各自继续 |
| `回到上一个项目` | 找到上一次使用的另一个项目会话 |
| `FrameTwice 新开一个会话讨论定价` | 让 DSH 在指定工作区创建会话 |
| `汇总所有项目进展` 或 `/status` | 本地读取可用项目的运行数量和近期会话里最近完成的文字回复 |
| 点击回复下的回箭头 | 只把下一条消息送到这段会话 |
| 点击图钉 | 持续使用该会话，直到取消固定。明确冲突会要求核对 |
| 点击“停止” | 移除这一条排队消息，或尝试取消精确匹配的独立轮次 |

在桌面端按 Enter 发送，Shift + Enter 换行。触屏设备默认按回车换行，点箭头发送。支持中文输入法组合输入。

### 一次处理多个项目

按行写清项目名和任务，也可以用中文或英文分号分隔。

```text
FrameTwice：调整字幕
Locale Pinch：校对日语
```

插件最多为六个不同项目生成分发预览。每一段都需要能单独定位，否则整条消息停在候选选择。你确认后，各项目只收到对应的原文片段。选择“把完整消息发给一个项目”会将原文送往你明确选定的会话。没有后台广播。

[查看分发预览](docs/split.png) · [查看原生审批](docs/approval.png)

### 两个项目一起继续

连续两条任务分别通过项目名、会话标题或模型选中不同项目后，单独说“继续”或“继续下一步工作”，会先出现[任务预览](docs/continue.png)。刚确认过一组分发时，会预览原来那组会话，最多六个。

- **确认一起继续**会将本次追问分别发往原会话。上次的任务只在预览里摘录，不会再次发出。
- **只继续一个会话**可以改选一个目标。**取消**会放弃这次待确认的请求。
- 如果刚刚新建、手动选定或固定了会话，追问会优先沿用该会话。具体修改如“再短一点”只针对最近的明确目标。上文是一组任务时会让你选择。
- 项目被禁用、任务被清除，或目标会话又收到了新的总会话任务时，旧预览可能失效。分发后各任务独立运行，停止其中一条不会撤回其他项目已做的操作。

### 三种路由方式

- **自动选择**优先使用项目名、目录名、别名、会话标题和追问关系。需要语义判断时使用 DSH 默认模型。置信度低于 0.86、候选不完整、模型不可用、检测到多项目冲突或部分高影响意图时，会要求确认。
- **发送前确认**展示自动推断出的目标，确认后才投递。手动指定和已固定的目标按你的明确选择执行。
- **仅本地路由**不用模型分类。没有确定目标时展示候选。目标会话执行任务时仍按 DSH 原有配置使用模型和工具。

模型可能选错，分数来自模型自身，关键词识别也无法覆盖所有风险。权限由 DSH 和目标会话自己的策略决定。插件不会代答工具审批或用户问题，也不会把一个项目的完整历史自动复制给另一个项目。

## 隐私与边界

- 适用范围为 DSH Web 的已登录交互式所有者。总会话记录、固定目标和路由设置由同一 DSH 配置下的所有者浏览器共享。是否默认打开总会话由当前站点的浏览器存储决定。
- 启用模型分类时，默认模型服务会收到当前消息的前 2400 个字符、候选项目名称、部分别名和会话标题、临时标识及最近使用提示。元数据和消息本身可能含敏感信息。额外调用可能产生模型费用。工作区绝对路径、永久会话编号、其他会话正文和工具输出不会作为独立字段送入分类器。
- 目标会话会收到你输入的原文或你确认的片段。工具和网络访问遵循该会话配置。项目范围控制**路由候选**，不能替代文件系统沙箱。取消勾选不会停止原有任务或删除旧记录。
- 自动发现工作区，也可使用拥有可验证目录的独立会话。跳过已归档、子代理、带父会话标记、目录失效或需要迁移的记录。新建目录、迁移和归档仍由 DSH 管理。
- 当前输入支持文本，每条最多 32,000 个字符。回复仅展示公开文字和进度，保留前 96,000 个字符。附件、原始工具日志和其他原生视图仍在 DSH。这个插件不改变终端、ACP 或其他独立客户端。
- 总会话由 DSH 的 `session_router` 存储域保存，最多保留最近 500 条请求。多项目任务会分别计数。清空会移除总会话中已结束的记录。依赖已清除任务的续做预览会取消。DSH 原始会话、进行中的工作和其他待处理请求会保留。为了避免重复提交，会保留最近 2048 个已移除请求的随机编号和时间。
- 断线恢复会核对原始请求回执。出现“回执待核对”时，先点“重新核对”。明确执行结果前请避免手工重发有副作用的任务。尚未到达服务器的输入仅保存在当前页面，关闭页面可能丢失。

## 反馈和讨论

点击回复或待确认消息下方的“反馈这次路由”。选择期望行为后，可以先看草稿。只有打开 GitHub 时才会带上预览中的版本、使用入口、结果类别、期望行为以及可选的演示场景编号。不会附带聊天内容、项目名、会话编号或路径。你在 GitHub 上提交后，Issue 才会公开。也可以[直接填写表单](https://github.com/lishibin/dsh-session-router/issues/new?template=routing.yml)。

[在 DSH 社区讨论 One Chat](https://github.com/deepseek-ai/deepseek-harness/discussions/16626) 时，欢迎用两三个虚构项目举例。比如说完“继续”之后，你希望它直接接着上个任务，还是先让你选一次？请勿贴出真实会话、目录、凭据或登录链接。

遇到可复现的问题请提交 [Issue](https://github.com/lishibin/dsh-session-router/issues/new/choose)。也可查看[安装与演示测试记录](https://github.com/lishibin/dsh-session-router/blob/main/VERIFICATION.md)。

## 卸载

```bash
dsh plugin --profile web remove dsh-session-router
```

重启 DSH Web。卸载会移除插件注册。它不会删除工作区或原始会话。如需移除总会话记录，可以在卸载前用“路由设置”中的清空操作。
