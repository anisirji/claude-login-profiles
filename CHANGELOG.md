# Changelog

## 0.4.2 — 2026-12-11

- All accounts now share one chat history. Chats and file checkpoints (`projects`, `file-history`) live in the original `~/.claude` and every account folder links to them, so switching accounts, adding an account, or reinstalling never hides a chat. Logins and settings stay separate per account.
- Existing accounts are merged automatically on startup. Each account's old folder is kept as `projects.pre-share`; nothing is deleted or overwritten.

## 0.4.1 — 2026-12-09

- Accounts now survive reinstalling or updating the extension. The account list is also saved in `~/.claude-profiles/accounts.json` (and `~/.codex-profiles/accounts.json`), because VS Code erases an extension's own storage on uninstall.
- On startup, accounts that a previous install forgot are recovered: the original `~/.claude` login and every login folder in `~/.claude-profiles` or `~/.codex-profiles` are listed again, with no new sign-in.
- Login folders and chats were never deleted, and still never are. Remove from List only hides an account, and it stays hidden after a reinstall.

## 0.4.0 — 2026-12-08

- Auto switch: when a Claude account hits its 5-hour or weekly limit, continue the chat on the next available account with the failed message ready to resend.
- Codex accounts switch early, once 95% of a usage window is used (configurable).
- The limit prompt offers "Switch automatically from now on", ticked by default; the `claudeProfiles.autoSwitch` setting chooses off, ask, or auto.
- Limited accounts show their reset time in the status bar and account list.

## 0.3.0 — 2026-12-08

- Add Codex account switching: a Codex status bar item, add, reconnect, rename, reorder, remove, and per-account Codex terminals.
- Existing Claude and Codex logins become the Default account automatically, with no new sign-in.
- New Codex accounts copy `config.toml` and `AGENTS.md`, but never credentials.

## 0.2.2 — 2026-12-08

- New icon showing two accounts with a switch arrow.
- Rewritten Marketplace description and listing page.
- Add a full documentation site: https://www.theani.me/work/claude-account-switcher/docs

## 0.2.1 — 2026-12-04

- Add an original icon and a Marketplace listing with screenshots, quick-start instructions, and searchable account-switching terminology.
- Add public support, privacy, and contribution documentation.
- Mark the first Marketplace release as Preview.

## 0.2.0 — 2026-12-04

- Show Claude-reported account emails and local login health.
- Reconnect missing or expired logins through browser sign-in.
- Resume the account's recent conversation in the open folder.
- Continue a completed chat with another account using an independent copy of its saved history.
- Rename, reorder, reconnect, and remove accounts from the bottom-bar menu.
- Switch to the previous account with Cmd+Option+A or Ctrl+Alt+A.
- Add a shortcut that prepares Claude's native `/usage` command.

## 0.1.5 — 2026-12-04

- Open account-specific Claude chats without reloading supported VS Code windows.
- Keep reload recovery for older Claude extensions or failed chat opens.

## 0.1.0–0.1.4 — 2026-12-04

- Add named account profiles, isolated CLI terminals, and a persistent status-bar picker.
- Preserve Default's original unset configuration directory on macOS.
- Add accounts from the bottom bar and open browser sign-in automatically.
