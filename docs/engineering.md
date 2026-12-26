# Engineering notes

## Reproduce the checks

Run in a checkout. The browser tests use a local installation of Chrome by default. Set `DSH_CHROME_PATH` to select another Chromium executable. Set `DSH_BIN` to the path of a DSH executable to test that version.

```bash
npm ci
npm run check
npm test
npm run eval:routing -- --compare
npm run test:host
npm run test:host -- --browser
```

To test the additional host version in a separate development directory, use the following commands.

```bash
npm install --prefix .lab/next --ignore-scripts --no-audit --no-fund @deepseek-ai/dsh@0.3.0-rc.4
npm run test:host -- --next --browser
```

For a release candidate, set `ROUTER_PACKAGE` to the absolute path to the tarball. Without it the test builds a fresh package. The integration runner uses a temporary `DSH_HOME`, a temporary working directory, an explicit environment allowlist, a fake API credential and loopback ports. The dependency manager may download packages during installation. No paid model or pre-existing DSH conversation is needed.

The test model runs on loopback and accepts a single tool-free Messages request for classification. This exercises the installed host adapter, including its request serialization and SSE decoder. Agent text replies are deterministic fixtures. Tool approval and question requests go through the host services and native browser components. The tests measure routing mechanics and interoperability. They do not establish accuracy on live models.

The browser suite covers Chinese and English, automatic landing, keyboard composition, rapid consecutive messages, explicit choice, splitting, native question and approval cards, settings, aliases, pins, summaries and widths from 320 to 1366 pixels. The runner saves screenshots under `.lab/screens` or `.lab/screens-next`. The screenshots in this repo contain test workspaces only.

## Upgrade and rollback

Use a checkout with the original v0.1.0 release tarball in its root. The suite checks its SHA-256 before installing. It starts the old version in a temporary profile, saves preferences, a transcript and a pending split, stops DSH Web, then installs the new package in place. It also reopens that profile with v0.1.0 while a continuation is pending and upgrades again before confirmation. No existing user profile is opened.

```bash
gh release download v0.1.0 --repo lishibin/dsh-session-router --pattern 'dsh-session-router-0.1.0.tgz'
npm run test:host -- --upgrade
npm run test:host -- --next --upgrade
```

Add `--release` to use the current version’s existing local tarball. For a full Git checkout, [routing results and reproduction](routing.md) describe the fixed offline cases and their limitations.

## Public installation tests

The next commands use the published version listed in `site/index.json`. They install a real third-party Git or release package, so check the repository, version and commit before running them. Each run starts in a fresh temporary home. The last three commands require the secondary host installation described above.

```bash
npm run test:host -- --github --browser
npm run test:host -- --published
npm run test:host -- --next --github --browser
npm run test:host -- --next --index --browser
npm run test:host -- --next --index --discover --browser
```

- `--github` exercises the tagged GitHub shorthand used in the quick start.
- `--published` installs the release archive directly from its public GitHub URL.
- `--index` asks DSH’s own index parser, version checker and installer to resolve a specific Git commit. It fails if the resulting spec differs from the expected repository and commit.
- Adding `--discover` exercises the DSH Web plugin manager. It opens the experimental Discover tab, reads the live Pages index and checks the repository and commit in the confirmation dialog before installing. The fixture allows the host to retrieve the index and icon in this mode. No production profile or provider credential is required.

## Browser demo

Run `npm run demo` for a loopback preview. `npm run build:demo` writes the deployable files to `dist/site/`. The [public site](https://lishibin.github.io/dsh-session-router/) is served from the root of the `gh-pages` branch. Its [single-plugin index](https://lishibin.github.io/dsh-session-router/index.json) points to a release commit. It must remain available over HTTPS without a redirect.

```bash
npm run test:demo
npm run test:demo -- --screens
npm run test:demo -- --live
```

The first command checks the local site at 13 viewport and language combinations. The second also saves screenshots under `.lab/demo-screens`. The last runs interactive checks against the public site. Clipboard writes are simulated. The tests fail if user interaction causes a network request, if a project receives an unconfirmed excerpt, or if the page stores chat data in browser storage.

`site/session.js` imports the plugin’s local rules from `src/routing.mjs`. For the static build, `scripts/site.mjs` maps Node imports to `site/platform.js`, which only provides basename lookup for the demo's fictional directories. No server, model, filesystem access, API keys or persistent history is involved. The page retains up to 60 messages of 2,000 characters each in memory. Replies to sample prompts are scripted. Custom input shows the actual routing outcome. The demo excludes real task execution, DSH permission dialogs and model-assisted classification.

When preparing a new release, update `site/index.json` with the exact Git commit, timestamp, version and matching engine range from the release. Update both quick starts and UI command assertions together. Verify the static build and the new index before publishing. The site uses [Lucide](https://lucide.dev/) 0.468.0 icons under the [included licenses](https://lishibin.github.io/dsh-session-router/lucide-license.txt).

The [continuation demo](https://lishibin.github.io/dsh-session-router/?lang=en&demo=continue) opens with an unsent preview. Both the site and the installed panel render `src/web/feedback.js`. It builds a GitHub issue form URL solely from enumerated categories. Browser tests check the link, do not submit an issue, and reject private test markers in the draft. Bump `feedbackVersion` with the package version.

The [three-scenario trial](https://lishibin.github.io/dsh-session-router/?lang=en&demo=trial) creates an independent `Playground` per follow-up. It holds the two tasks constant and varies the follow-up or the way they were sent. `site/trial.js` runs those cases after the visitor chooses, using the same local rules as the main demo. The trial never reads the active conversation. Drafts include the release, a shared scenario version, and fixed descriptions of the results and preferences. Opening the issue link shares those fields with GitHub. The discussion link carries no responses. No responses are collected in the background.

## Runtime

- `src/client.js` registers a DSH sidebar panel, launches the same-origin app and mounts native interactions with a retained session reference. The client never invokes an approval callback on its own.
- `src/web.mjs` exposes allowlisted assets and a JSON endpoint behind DSH WebServer admission. It narrows requests to the interactive browser owner, checks the live binding again and validates request size, media type and origin. A DSH API cookie cannot substitute for the browser owner.
- `src/catalog.mjs` reads workspace membership, directory availability, archival state and session metadata from the host. Executable targets are resolved against a fresh snapshot before submission.
- `src/routing.mjs` handles deterministic matching, bounded model candidates, confidence checks and multi-project previews. `src/classifier.mjs` uses the configured DSH default model, a 12-second deadline and no tools. A classifier can return only a candidate key and confidence. It cannot supply an arbitrary ID, command, path or replacement message.
- `src/router.mjs` serializes admissions in input order. DSH runs the actual tasks, so different projects can run concurrently. The plugin limits unresolved inputs to 24 and routing or executing requests to 12. Snapshots read up to three projects concurrently.
- `src/receipts.mjs` reads native session observations using lazy pages when available. It ignores a fork’s inherited prefix, anchors to a matching user RPC after the pre-send cursor and extracts only the matching turn’s public text. The observation is always released. A shared turn is indicated in the UI and cannot be cancelled as a whole from the panel.
- `src/preview.mjs` holds at most 4,000 characters per observed session. Attempt changes, sequence gaps, unrelated turns, reasoning deltas and tool calls cannot be attached to another request as visible preview text.
- `src/schema.mjs` owns input and storage schemas. Domain records use the DSH storage backend with a per-record layout. The transcript is a local copy. DSH retains the native logs. Treat the profile directory as sensitive.

## Failure behavior

A browser UUID reserves a request before classification. A separate server-generated RPC ID is stored with the target and pre-send cursor before the single native prompt call. Duplicate input IDs reconcile to the same entry. On restart an incomplete classification needs a new choice. A submission with a missing response is checked against the native log and queue. Unknown delivery is never automatically replayed.

A confirmed split has stable child IDs. If registration is interrupted, confirmation can resume without re-registering already admitted children. Running child tasks remain independent. Removal of the summary does not cancel them.

A short, standalone continuation can propose the latest complete group or the last two consecutive tasks addressed by project, title or model selection. A pin, explicit target, new thread or intervening summary changes that context. The ordered source IDs live in a separate `continuations` table in the same storage domain. This keeps old strict turn schemas readable. The server derives the local preview on read and sends only the new request into each original session. The server rechecks source records, target membership and more recent One Chat requests on confirmation. Native changes outside One Chat can still change what a thread contains.

When clearing history, the router also cancels dependent unconfirmed continuation previews and removes orphaned references. Older versions can display pending continuations as ordinary split plans without the task reminders. Resolve important pending items before switching versions.

History is paginated in groups of 40. Clients send record versions and the latest project snapshot version to avoid re-downloading completed messages. A prior unfinished request stays visible outside the latest page and receives its terminal update. A changed profile, directory or project selection is checked again before submitting work.

## Known limits

Tool execution policy, workspace permissions, model configuration and the durability of native conversation logs are owned by DSH. An offline browser cannot answer an interactive request. An agent may combine multiple inbox items in a single turn. A host failure after dispatch can leave uncertain delivery. No client-side plugin can guarantee rollback of actions already executed. Unverified DSH releases may change internal services or the Web UI slot interface.
