# Engineering notes

## Reproduce the checks

Run in a checkout. The browser tests use a local installation of Chrome by default. Set `DSH_CHROME_PATH` to select another Chromium executable. Set `DSH_BIN` to the path of a DSH executable to test that version.

```bash
npm ci
npm run check
npm test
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

History is paginated in groups of 40. Clients send record versions and the latest project snapshot version to avoid re-downloading completed messages. A prior unfinished request stays visible outside the latest page and receives its terminal update. A changed profile, directory or project selection is checked again before submitting work.

## Known limits

Tool execution policy, workspace permissions, model configuration and the durability of native conversation logs are owned by DSH. An offline browser cannot answer an interactive request. An agent may combine multiple inbox items in a single turn. A host failure after dispatch can leave uncertain delivery. No client-side plugin can guarantee rollback of actions already executed. Unverified DSH releases may change internal services or the Web UI slot interface.
