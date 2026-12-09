# Privacy and local storage

Claude Code Account Switcher by Aniket has no developer-operated backend, analytics, or telemetry service. It stores account names, configuration-directory paths, last reported account emails, and recent-chat metadata in local VS Code extension state, with a copy of the account list in `~/.claude-profiles/accounts.json` and `~/.codex-profiles/accounts.json` (readable only by your user) so accounts survive a reinstall. This state is not opted into VS Code Settings Sync.

## Authentication

Claude's installed CLI performs browser sign-in and manages credentials and refreshes. The extension checks account identity and expiration through `claude auth status --json`. It consumes public status fields and does not log authentication output, read credential files, export tokens, or copy credentials between profiles.

Each new account gets a configuration directory under `~/.claude-profiles/<unique-id>/`. Default preserves the original configuration environment, including an unset `CLAUDE_CONFIG_DIR`. Claude's own network activity and privacy policies continue to apply when using its CLI and official extension.

## Codex accounts

The Codex CLI performs browser sign-in through `codex login` and manages its own credentials. The extension checks status with `codex login status`. To show which email an account uses, it decodes only the `email` claim from the ID token in that account's local `auth.json`. The email stays in local extension state. Tokens are never logged, exported, or copied between accounts. New Codex accounts live under `~/.codex-profiles/<unique-id>/`. They receive copies of `config.toml` and `AGENTS.md` from Default, but no credentials. Default keeps your existing Codex home, so an existing login keeps working without signing in again.

## Conversations

Finding and remembering conversations reads local session metadata through Anthropic's SDK. Continuing a chat with another account copies the selected saved transcript into the destination account's local profile using the SDK's fork operation. The action does not send a model request. The next message the user sends in that copy makes its conversation context available to the destination account's Claude process and service.

The destination is chosen explicitly. The source stays on disk. Running tasks, subagents, and earlier rewind checkpoints are not transferred. Removing an account from the list retains its files; users can remove the account's directory separately if they want to delete local data.

## Auto switch

To notice usage limits, the extension watches the selected account's local chat files and reads only the newest lines for Claude's limit message or Codex's usage percentages. Nothing is sent anywhere. Moving a limited Claude chat to another account uses the same local copy as Continue Chat.

## Reports

Support reports are voluntary. Do not include credential files, authentication tokens, private conversation transcripts, or unredacted emails in public issues. Report a security concern privately through GitHub's security-advisory feature when available.
