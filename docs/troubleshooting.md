# Troubleshooting

## The bottom-bar menu is missing

Reload VS Code after installation. Enable View → Appearance → Status Bar, then right-click the bar and enable Claude Accounts. Open a trusted local or remote workspace; virtual and untrusted workspaces are unsupported.

## Default appears signed out

Choose Default and let the extension restore its original configuration environment. An unset `CLAUDE_CONFIG_DIR` can use a different macOS credential namespace from an explicit `~/.claude` value. Use Reconnect if Claude reports an expired or missing login. Do not copy credential files to repair this distinction.

## The wrong account appears in an existing chat

The bottom bar selects the account for newly opened or resumed conversations. Earlier open chats and terminals retain their original accounts. Use Claude's own `/usage` or `/status` to check a specific chat. Environment API keys, token overrides, managed policies, and third-party providers can take priority over a profile login.

## Adding or reconnecting an account fails

Install the standalone Claude Code CLI. If it cannot be found, set Claude Profiles: Executable Path to its absolute path. Finish sign-in in the browser with the intended account. On SSH or container hosts where browser sign-in cannot finish, open a terminal for that account and sign in interactively.

## Continue Chat asks me to wait

Finish the current Claude reply first. The copy operation requires a complete saved assistant turn and rejects a transcript that changes while being read. It copies saved conversation context, while running tasks and older rewind checkpoints remain with the source.

## Switching cannot open a chat

Update the official Claude Code extension. Versions before the inspected native-refresh support use a reload prompt. Claude Accounts: Reload Window (Fallback) is available if chat opening fails.

## Why does Usage need Enter?

The shortcut prepares Claude's native `/usage` command. The official extension does not expose a public account-usage opener that this extension can call directly.
