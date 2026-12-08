# Privacy and local storage

Claude Code Account Switcher by Aniket has no developer-operated backend, analytics, or telemetry service. It stores account names, configuration-directory paths, last reported account emails, and recent-chat metadata in local VS Code extension state. This state is not opted into VS Code Settings Sync.

## Authentication

Claude's installed CLI performs browser sign-in and manages credentials and refreshes. The extension checks account identity and expiration through `claude auth status --json`. It consumes public status fields and does not log authentication output, read credential files, export tokens, or copy credentials between profiles.

Each new account gets a configuration directory under `~/.claude-profiles/<unique-id>/`. Default preserves the original configuration environment, including an unset `CLAUDE_CONFIG_DIR`. Claude's own network activity and privacy policies continue to apply when using its CLI and official extension.

## Conversations

Finding and remembering conversations reads local session metadata through Anthropic's SDK. Continuing a chat with another account copies the selected saved transcript into the destination account's local profile using the SDK's fork operation. The action does not send a model request. The next message the user sends in that copy makes its conversation context available to the destination account's Claude process and service.

The destination is chosen explicitly. The source stays on disk. Running tasks, subagents, and earlier rewind checkpoints are not transferred. Removing an account from the list retains its files; users can remove the account's directory separately if they want to delete local data.

## Reports

Support reports are voluntary. Do not include credential files, authentication tokens, private conversation transcripts, or unredacted emails in public issues. Report a security concern privately through GitHub's security-advisory feature when available.
