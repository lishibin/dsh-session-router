# One Chat for DeepSeek Harness

**[Try it online](https://lishibin.github.io/dsh-session-router/?lang=en)** · [中文](README.md) · [Download v0.2.0](https://github.com/lishibin/dsh-session-router/releases/tag/v0.2.0) · [Engineering](docs/engineering.md) · [Contribute](https://github.com/lishibin/dsh-session-router/blob/main/CONTRIBUTING.md) · [MIT](LICENSE)

Manage all your DeepSeek Harness projects in one conversation. Ask FrameTwice for a video intro, then ask Locale Pinch to translate a button. Both projects reply. When you say “Continue”, who should get the message?

**[Try three scenarios without installing anything](https://lishibin.github.io/dsh-session-router/?lang=en&demo=trial)**. Choose what you want to happen, then compare it with One Chat’s decisions. Your choices stay on this page. You can preview a feedback draft and decide whether to post it publicly on GitHub.

[Try the two-project preview](https://lishibin.github.io/dsh-session-router/?lang=en&demo=continue) · [Routing tests](docs/routing.md) · [Report a route](https://github.com/lishibin/dsh-session-router/issues/new?template=routing.yml)

The demo runs the plugin’s local routing rules with fictional projects and sample replies. No setup or API key is needed. Your input stays in the page. Open either project to see what it received.

## Quick install

With DSH Web and a model already configured, run this command. To upgrade from v0.1.0, stop DSH Web first, run the same command and restart the service.

```bash
dsh plugin --profile web add github:lishibin/dsh-session-router#v0.2.0
```

Start or restart `dsh web`. Open **One Chat** in the sidebar or under **More**. The command uses pnpm to install the tagged GitHub version. Tested on macOS with Node.js 24.22.3 and DSH 0.2.2-rc.5 and 0.3.0-rc.4.

[![Two projects and a follow-up in DSH Web](docs/one-chat.png)](https://lishibin.github.io/dsh-session-router/?lang=en)

*Unofficial, independently maintained DSH Web plugin. The screenshot shows DSH Web with temporary workspaces and simulated replies.*

### Install from the Plugins page

If your DSH version supports [custom plugin indexes](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/plugin-market.md), you can install from the Web UI.

1. Go to **Plugins → Experimental plugins** and enable **Custom plugin indexes**.
2. Open **Discover → Add index source**, enter the URL below and click **Add**. Close the **Index sources** dialog once the listing appears.
3. Click **Install** beside One Chat. Verify the repository `lishibin/dsh-session-router` and the [v0.2.0 commit](https://github.com/lishibin/dsh-session-router/commits/v0.2.0/) before confirming the installation.
4. Wait for installation to finish and select [Enable now](https://github.com/lishibin/dsh-session-router/blob/main/.github/images/enable.png). Open One Chat in the sidebar or under More.

```text
https://lishibin.github.io/dsh-session-router/index.json
```

This repository maintains a single-plugin index listing One Chat. Try **Ask first** if you want to review every inferred destination.

<details>
<summary>Manual download, SHA-256 verification and source builds</summary>

Save the [plugin archive](https://github.com/lishibin/dsh-session-router/releases/download/v0.2.0/dsh-session-router-0.2.0.tgz) and [checksum file](https://github.com/lishibin/dsh-session-router/releases/download/v0.2.0/SHA256SUMS) in the same directory. You can also download both with GitHub CLI.

```bash
gh release download v0.2.0 --repo lishibin/dsh-session-router \
  --pattern 'dsh-session-router-0.2.0.tgz' --pattern 'SHA256SUMS'
```

Verify and install from that directory on macOS or Linux with `shasum`. On systems with GNU coreutils you can use `sha256sum -c SHA256SUMS` instead. Stop if verification fails.

```bash
shasum -a 256 -c SHA256SUMS && dsh plugin --profile web add "$PWD/dsh-session-router-0.2.0.tgz"
dsh web
```

Restart an existing Web instance after installation. DSH uses pnpm to resolve the runtime dependency. One Chat uses your DSH model configuration.

To work from source, run `npm ci` and `npm pack` in the repository root, then install the locally built `.tgz` with `dsh plugin --profile web add`. The GitHub source archives are for development. See the [release test results](https://github.com/lishibin/dsh-session-router/blob/v0.2.0/VERIFICATION.md).

</details>

One Chat opens on an ordinary visit to the Web home page. Links with a destination preserve that destination. You can change the startup preference in Routing settings and return through the sidebar or More.

## Try it

1. Open **Projects**. Select the workspaces that should receive tasks. Set aliases such as “video editor” or “marketing site”. Use up to twelve aliases of 2–48 characters per project.
2. **Add project** registers an existing directory as a DSH workspace. Enter an absolute path on the host. Only add folders you trust the agent to work in.
3. Send a task. Each response shows the chosen project, thread and reason. Address native permission requests and questions from the same page.
4. Choose **Ask first** for sensitive work, or disable projects that should stay outside routing. **Local rules** avoids additional classification calls.

| Input or control | What happens |
| --- | --- |
| `FrameTwice shorten the intro` | Find the named project, then resolve the right thread |
| `Make it shorter` | Continue the latest unambiguous task |
| `Continue with the next step` | Preview both tasks after working on two projects. Confirm before sending |
| `Return to the previous project` | Resume the most recent distinct project |
| `FrameTwice start a new thread for pricing` | Ask DSH to open a conversation in that workspace |
| `Summarize all projects` or `/status` | Read a local snapshot of running counts and the latest completed text reply from each recent thread |
| Reply arrow | Target the next message only |
| Pin | Use the same thread until unpinned. Explicit conflicts require review |
| Stop | Remove the matching queued item or cancel a verified independent turn |

Enter submits on desktop. Shift + Enter inserts a newline. Touch devices keep Enter for line breaks. IME composition does not submit.

### Several tasks at once

Put the project first on each line, or separate the clauses with semicolons.

```text
FrameTwice adjust subtitle timing
Locale Pinch review Japanese translations
```

Review the proposed excerpts before sending. Up to six distinct projects are supported in one plan. One Chat preserves each excerpt and sends it only to its confirmed destination. Ambiguous combinations remain pending until you choose. You can also send the complete message to one explicitly selected destination.

[Preview a split](docs/split.png) · [Review a native approval](docs/approval.png)

### Continue more than one project

When two consecutive tasks match different projects by name, title or model selection, “Continue” and “Continue with the next step” open a [task preview](docs/continue.png). After a confirmed split the preview uses that group of up to six threads.

- **Confirm and continue all** sends the new follow-up to each original thread. The prior tasks appear only as reminders in the preview.
- **Continue one thread** lets you pick a single destination. **Cancel** discards this pending follow-up.
- Creating, manually selecting or pinning a thread keeps a single focus. Specific edits like “Make it shorter” stay in the last clear thread. After a group you’ll be asked to choose.
- Excluding a project, clearing the source tasks or sending other work to a target via One Chat can invalidate a preview. Once dispatched, each task runs independently. Stopping one task cannot undo work in another project.

### Routing options

- **Auto** uses names, directory names, aliases, thread titles and recent context first. The DSH default model resolves semantic matches. Unavailable models, ambiguous or truncated candidates, confidence below 0.86 and some potentially high-impact model guesses prompt for review.
- **Ask first** previews inferred destinations. Explicit selections and pins are treated as user choices.
- **Local rules** skips model classification. The destination session still uses its configured agent, model and tools.

The score is self-reported. Models can be wrong and keyword checks are incomplete. DSH controls tool permissions. One Chat never grants permission or answers questions automatically.

## Privacy and limits

- Interactive browser owners on the same Web profile share history, settings and pins. The landing preference lives in browser storage for this origin.
- Classification may incur model charges. Input includes up to 2,400 characters of the request, candidate names, selected aliases, thread titles, temporary keys and a recent-thread hint. These strings can contain sensitive data. The classifier does not receive separate directory paths, permanent IDs, other conversation bodies or tool results.
- Each selected session receives the original message or approved excerpt. Its normal policies apply. Excluding a project restricts future routing. It does not stop existing work, remove past records or create a filesystem sandbox.
- Workspaces and independent sessions with valid directories are discovered from DSH. Archived sessions, subagents, sessions with parent markers, missing directories and sessions requiring migration are skipped.
- The Web composer takes text up to 32,000 characters. One Chat retains up to 96,000 characters of visible text per reply. Attachments and full tool logs remain in the native client. Terminal and ACP behavior is unchanged.
- The DSH `session_router` domain retains up to 500 requests including split parts. Clearing finished requests cancels previews that depend on the removed tasks. Original DSH sessions, active work and unrelated choices remain intact. The most recent 2,048 retired request IDs and timestamps prevent duplicate submissions.
- After interruption, One Chat checks the original receipt. If delivery is unclear, choose **Check again** before repeating an operation with side effects. Messages waiting for browser submission can be lost when closing the page.

## Feedback

Choose **Give routing feedback** below a reply or pending choice. Review the draft locally. Opening GitHub shares only the displayed version, demo or plugin, outcome, expectation and an optional preset name. No chat text, project names, thread identifiers or paths are attached. An issue becomes public when you submit it on GitHub. You can also [open the form directly](https://github.com/lishibin/dsh-session-router/issues/new?template=routing.yml).

[Join the DSH community discussion](https://github.com/deepseek-ai/deepseek-harness/discussions/16626). When you say “continue”, which cases should resume a thread immediately, and when should One Chat ask? Please use fictional examples and omit private chats, paths, credentials and login links.

For reproducible problems, [file an issue](https://github.com/lishibin/dsh-session-router/issues/new/choose). See the [installation and demo test results](https://github.com/lishibin/dsh-session-router/blob/main/VERIFICATION.md) for the checks already covered.

## Uninstall

```bash
dsh plugin --profile web remove dsh-session-router
```

Restart DSH Web. Uninstalling removes plugin registration. Original workspaces and sessions stay intact. To remove finished One Chat records, clear them from Routing settings before uninstalling.
