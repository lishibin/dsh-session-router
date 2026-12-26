# Changelog

## 0.2.0 · 2026-12-26

[Try the continuation preview](https://lishibin.github.io/dsh-session-router/?lang=en&demo=continue) · [中文演示](https://lishibin.github.io/dsh-session-router/?lang=zh&demo=continue)

- Preview the last two separately addressed tasks or the last confirmed group. Continue all original threads, choose one, or cancel. A confirmed continuation sends only the new follow-up.
- Recognize short edits like “再短一点” and “Make it shorter”. Ask before acting on ambiguous switches, negated destinations, unknown addresses and model guesses with omitted threads.
- Review an optional routing feedback draft in the plugin or demo. Only predefined categories reach GitHub when you open the link.
- Preserve the v0.1 turn format. Store only source IDs in a separate table for continuation previews. Clear dependent previews when a source task is removed.
- Add [127 synthetic routing cases](docs/routing.md), real browser checks and an isolated upgrade, downgrade and re-upgrade test.

## 0.1.0 · 2026-12-22

First public release of One Chat for DeepSeek Harness Web.

- One transcript, optional browser landing page, project discovery, aliases, pins and one-message destinations.
- Local and model-assisted routing, confirmation, cold session resumption and new conversations.
- Separate project requests with verbatim preview and explicit consent.
- Live progress, native approval and question cards, targeted cancellation and read-only project snapshots.
- Persistent request receipts, crash reconciliation, bounded history and incremental refresh.
- Chinese and English UI. Tested with DSH 0.2.2-rc.5 and 0.3.0-rc.4 using a local model fixture.
