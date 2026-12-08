# Claude Code Account Switcher

Switch between multiple Claude Code accounts from VS Code's bottom bar. Keep saved logins, resume your recent chat, and continue a completed conversation with another account.

**Independent community extension by Aniket Kumar.** Requires Anthropic's official Claude Code extension and CLI. Preview release; validated on macOS, with automated tests for the core account and conversation workflows.

![Claude Code account switcher showing Personal and Work accounts, saved login identities, and account actions](assets/screenshots/accounts.png)

*Real VS Code interface with demonstration accounts and example email addresses.*

## Get started in three steps

1. Install this extension, the [official Claude Code extension](https://marketplace.visualstudio.com/items?itemName=anthropic.claude-code), and the [Claude Code CLI](https://code.claude.com/docs/en/overview).
2. Click **Claude: Default ⌄** in the bottom status bar, choose **Add Account…**, and give the account a name.
3. Complete Claude's browser sign-in. Choose any saved account from the bottom bar to switch.

![Claude account switcher in the VS Code bottom status bar](assets/screenshots/status-bar.png)

Each account needs its first sign-in. Claude can ask you to reconnect later when a login expires or is revoked. On supported Claude extension versions, switching opens or resumes a chat without reloading the VS Code window.

## What you can do

| Feature | How it helps |
| --- | --- |
| Saved Claude accounts | Keep separate work and personal logins ready in one menu. |
| Account identity and login health | See Claude-reported email addresses and spot missing or expired logins. |
| Recent-chat resume | Return to the account's recent saved conversation in the open folder. |
| Continue a chat with another account | Copy a completed conversation's saved context and open it under the destination account. |
| Reconnect | Start browser sign-in directly from the account menu. |
| Account management | Rename, reorder, reconnect, and remove entries from the bottom bar. |
| Previous-account shortcut | Press **⌘ Option A** on macOS or **Ctrl Alt A** on Windows/Linux. |
| Claude terminals | Launch an integrated terminal with the selected account's configuration. |
| Usage shortcut | Prepare Claude's native `/usage` command; press Enter to display Account & usage. |

![Claude account management menu with Rename, Reconnect, Move Up, Move Down, and Remove from List](assets/screenshots/manage.png)

## Continue the conversation with another account

Choose **Continue Chat with Another Account…** from the bottom-bar menu. If the active chat can be identified, it is selected automatically. Otherwise, choose a saved conversation and then its destination account.

The extension uses Anthropic's SDK to create an independent copy with the saved conversation history. The original stays intact. The next message you send in the copy uses the destination account's Claude process.

Finish Claude's current reply before continuing it with another account. Running tasks, subagents, and older rewind checkpoints stay with the source. Workspace files stay where they are. Copying a conversation does not make a model request automatically.

## Clear account control

The bottom bar identifies the account selected for newly opened or resumed chats. Earlier open conversations and terminals keep their original accounts. Use Claude's own `/usage` or `/status` to check a specific running conversation.

Account selection is manual. No project-to-account preferences are created. Recent-chat lookup uses the open folder so resuming a conversation does not silently change your working directory.

## Local profiles and privacy

Claude performs sign-in and manages its credentials. This extension uses separate configuration directories, public CLI login reports, and local session operations. It does not export tokens or copy credential files between profiles.

Names, directory paths, last reported emails, and recent-chat metadata are stored in local VS Code extension state. The extension has no developer-operated backend or analytics service. Claude's own network activity and privacy policies still apply.

The continuation action copies the chosen transcript into the destination profile. Choose the intended account before continuing a private conversation. Removing an account entry retains its login directory and saved chats.

[Read the privacy details](PRIVACY.md).

## Frequently asked questions

### Is this an official Anthropic extension?

This is an independent community project. It is not affiliated with, endorsed by, or sponsored by Anthropic. Claude and Claude Code are trademarks of Anthropic, PBC.

### Will I need to sign in every time I switch?

Each account has an initial browser sign-in. Saved logins are reused until Claude requires authentication again. Use **Reconnect** for an expired or missing login.

### Does switching require a VS Code reload?

The inspected native account-directory refresh is available in Claude Code extension 2.1.286 and later. Supported versions open or resume chats without a window reload. Older or unknown versions offer a reload, and a fallback command remains available when a chat cannot open.

### Can I keep the same chat history with another account?

Use **Continue Chat with Another Account…**. It carries saved conversation context into an independent copy. It requires a completed assistant reply and supports local JSONL transcripts up to 100 MB.

### Does it support API-key accounts?

The saved-account flow is intended for claude.ai subscription logins. API keys, third-party providers, token environment variables, and managed settings can take precedence over a profile login. Claude Console keyless sign-ins are stored outside these directories and are not isolated by this extension.

### How do I restore an existing login folder?

Run **Claude Accounts: Use Existing Login Folder (Advanced)**. Default also preserves whether your original `CLAUDE_CONFIG_DIR` was unset, which matters for macOS credential lookup.

### What is supported on remote hosts?

Install the extension and Claude on the SSH, WSL, or container host. Profiles belong to that host. If browser sign-in cannot finish remotely, sign in interactively through a profile terminal. Virtual and untrusted workspaces are unsupported.

## Help and feedback

[Report a bug](https://github.com/anisirji/claude-login-profiles/issues/new/choose) · [Troubleshooting](docs/troubleshooting.md) · [Changelog](CHANGELOG.md) · [Source code](https://github.com/anisirji/claude-login-profiles)

For a missing bottom-bar item, enable **View → Appearance → Status Bar**, then right-click it and enable **Claude Accounts**. Reload once after installing or updating this extension.

## Build from source

Use Node.js 22:

```sh
npm ci --omit=optional
npm test
npm run package
```

Install the resulting `.vsix` through **Extensions: Install from VSIX…**. The bundled SDK is used for local session operations. Authentication and model requests are handled by the installed Claude clients.

[Contribution guide](CONTRIBUTING.md) · [Support](SUPPORT.md)
