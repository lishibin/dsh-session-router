# One Chat for DeepSeek Harness

[中文](README.md) · [Download v0.1.0](https://github.com/lishibin/dsh-session-router/releases/tag/v0.1.0) · [Engineering](docs/engineering.md) · [Contribute](https://github.com/lishibin/dsh-session-router/blob/main/CONTRIBUTING.md) · [MIT](LICENSE)

Use one conversation to work across DSH projects. Ask FrameTwice for an opening line, ask Locale Pinch for a translation, then say “Continue with a shorter version.” The follow-up returns to Locale Pinch. Each project keeps its own native history.

![Two projects and a follow-up in DSH Web](docs/one-chat.png)

*An independent community plugin for DSH Web. Screenshots show the real browser UI with test workspaces and simulated model replies.*

## Install

Use an existing DSH Web setup with a configured model. Tests used Node.js 24.22.3 and DSH 0.2.2-rc.5 and 0.3.0-rc.4. Use a Node version supported by your installed DSH.

Save the [plugin archive](https://github.com/lishibin/dsh-session-router/releases/download/v0.1.0/dsh-session-router-0.1.0.tgz) and [checksum file](https://github.com/lishibin/dsh-session-router/releases/download/v0.1.0/SHA256SUMS) in the same directory. You can also download both with GitHub CLI.

```bash
gh release download v0.1.0 --repo lishibin/dsh-session-router \
  --pattern 'dsh-session-router-0.1.0.tgz' --pattern 'SHA256SUMS'
```

Verify and install from that directory on macOS or Linux with `shasum`. On systems with GNU coreutils you can use `sha256sum -c SHA256SUMS` instead. Stop if verification fails.

```bash
shasum -a 256 -c SHA256SUMS && dsh plugin --profile web add "$PWD/dsh-session-router-0.1.0.tgz"
dsh web
```

Restart an existing Web instance after installation. DSH uses pnpm to resolve the runtime dependency. One Chat uses your DSH model configuration.

To work from source, run `npm ci` and `npm pack` in the repository root, then install the locally built `.tgz` with `dsh plugin --profile web add`. The GitHub source archives are for development. See the [release test results](https://github.com/lishibin/dsh-session-router/blob/v0.1.0/VERIFICATION.md).

One Chat opens on an ordinary visit to the Web home page. Links with a destination preserve that destination. You can change the startup preference in Routing settings and return through the sidebar or More.

## Try it

1. Open **Projects**. Select the workspaces that should receive tasks. Set aliases such as “video editor” or “marketing site”. Use up to twelve aliases of 2–48 characters per project.
2. **Add project** registers an existing directory as a DSH workspace. Enter an absolute path on the host. Only add folders you trust the agent to work in.
3. Send a task. Each response shows the chosen project, thread and reason. Address native permission requests and questions from the same page.
4. Choose **Ask first** for sensitive work, or disable projects that should stay outside routing. **Local rules** avoids additional classification calls.

| Input or control | What happens |
| --- | --- |
| `FrameTwice shorten the intro` | Find the named project, then resolve the right thread |
| `Continue with larger subtitles` | Continue the latest unambiguous task |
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
- The DSH `session_router` domain retains up to 500 requests including split parts. Clearing finished requests leaves original DSH sessions, active work and unresolved choices intact. The most recent 2,048 retired request IDs and timestamps prevent duplicate submissions.
- After interruption, One Chat checks the original receipt. If delivery is unclear, choose **Check again** before repeating an operation with side effects. Messages waiting for browser submission can be lost when closing the page.

## Uninstall

```bash
dsh plugin --profile web remove dsh-session-router
```

Restart DSH Web. Uninstalling removes plugin registration. Original workspaces and sessions stay intact. To remove finished One Chat records, clear them from Routing settings before uninstalling.
