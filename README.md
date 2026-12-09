# Claude Code Account Switcher

Switch between multiple Claude Code accounts from VS Code's bottom bar. Keep each account's saved login, resume its recent chat, and continue a finished conversation under another account.

**Independent community extension by Aniket Kumar. It is not affiliated with, endorsed by, or sponsored by Anthropic.** It works alongside Anthropic's official Claude Code extension and CLI, which you still need. This is a preview release.

![Account menu in the VS Code status bar showing Personal and Work accounts, their emails, and account actions](https://raw.githubusercontent.com/anisirji/claude-login-profiles/main/assets/screenshots/accounts.png)

*Real VS Code interface with demonstration accounts and example email addresses.*

## Why use it

If you have more than one Claude account, for example a personal one and one from work, switching normally means signing out and back in, or juggling terminals with different settings. This extension keeps each account's login in its own folder and lets you pick the account you want from one menu. You also don't lose your place: it can reopen the account's recent chat, and it can copy a finished conversation so you carry on with it under a different account.

## Features

- **Saved Claude accounts.** Keep work and personal logins ready in one bottom-bar menu.
- **Login health.** See the email Claude reports for each account, and spot logins that are missing or expired.
- **Recent-chat resume.** Switching opens or resumes the account's recent conversation in the open folder.
- **Continue a chat with another account.** Copy a completed conversation into an independent copy under the destination account. The original stays as it was.
- **Reconnect.** Start browser sign-in straight from the account menu.
- **Account management.** Rename, reorder, reconnect, and remove accounts from the list.
- **Previous-account shortcut.** `Cmd+Option+A` on macOS, `Ctrl+Alt+A` on Windows and Linux.
- **Account terminals.** Open an integrated terminal that uses the selected account.
- **Usage shortcut.** Prepares Claude's own `/usage` command so you can press Enter.

![Account management menu with Rename, Reconnect, Move Up, Move Down, and Remove from List](https://raw.githubusercontent.com/anisirji/claude-login-profiles/main/assets/screenshots/manage.png)

## Install

1. Install this extension from the VS Code Marketplace (search for "Claude Code Account Switcher by Aniket").
2. Install the [official Claude Code extension](https://marketplace.visualstudio.com/items?itemName=anthropic.claude-code) and the [Claude Code CLI](https://code.claude.com/docs/en/overview) if you don't have them.
3. Reload VS Code once after installing.

## Quick start

1. Click **Claude: Default** in the bottom status bar.
2. Choose **Add Account...** and give the account a name.
3. Complete Claude's browser sign-in for that account.
4. Open the same menu any time and pick an account to switch.

![Claude account switcher in the VS Code bottom status bar](https://raw.githubusercontent.com/anisirji/claude-login-profiles/main/assets/screenshots/status-bar.png)

Each account needs its first sign-in once. Claude may ask you to reconnect later if a login expires or is revoked. If the status bar item is missing, enable **View > Appearance > Status Bar**, then right-click it and enable **Claude Accounts**.

## Commands

Open the Command Palette and type "Claude Accounts".

| Command | What it does |
| --- | --- |
| Claude Accounts: Switch Panel Profile | Choose the account for newly opened or resumed chats. |
| Claude Accounts: Open Terminal with Profile | Open a terminal that uses the chosen account. |
| Claude Accounts: Add Account | Create a saved account and start browser sign-in. |
| Claude Accounts: Reload Window (Fallback) | Reload the window if a chat could not be opened without it. |
| Claude Accounts: Use Existing Login Folder (Advanced) | Reuse a Claude login folder that already exists on disk. |
| Claude Accounts: Remove Profile from List | Remove an account from the list. Its folder and chats stay on disk. |
| Claude Accounts: Manage Accounts | Rename, reorder, reconnect, or remove accounts. |
| Claude Accounts: Reconnect Account | Sign in again for an expired or missing login. |
| Claude Accounts: Refresh Login Status | Re-check each account's login. |
| Claude Accounts: Switch to Previous Account | Jump back to the account you used before. |
| Claude Accounts: Continue Chat with Another Account | Copy a completed chat and continue it under another account. |
| Claude Accounts: Show Usage | Prepare Claude's `/usage` command for the selected account. |

The setting `claudeProfiles.executablePath` (default `claude`) sets the Claude Code CLI name or path used for account terminals.

## How it works

Each saved account gets its own Claude configuration folder under `~/.claude-profiles/`. The Default account keeps your original Claude setup, including an unset `CLAUDE_CONFIG_DIR`. Claude's own CLI does the sign-in and manages the credentials. The extension reads each account's status through `claude auth status --json`, and uses Anthropic's SDK for local session operations such as finding recent chats and copying one.

The bottom bar shows the account used for newly opened or resumed chats. Chats and terminals that are already open keep the account they started with. Account selection is manual, and no project-to-account rules are created.

### Continue a chat with another account

Choose **Continue Chat with Another Account** from the menu. If the active chat can be identified it is selected for you; otherwise pick a saved conversation, then the destination account. The extension makes an independent copy of the saved history. Copying does not send a model request. The next message you send in the copy goes through the destination account.

Let Claude finish its current reply first. Running tasks, subagents, and older rewind checkpoints stay with the source chat, and workspace files stay where they are. Local transcripts up to 100 MB are supported.

## Auto switch when a limit is hit

When the selected account runs out, the extension offers to move you to the next available account in your list. It skips accounts that are signed out or still waiting for their own reset.

- **Claude:** when Claude reports "You've hit your 5-hour limit" or "weekly limit", the chat is copied to the next account up to just before the message that failed. That message is placed back in the input box, so press Enter to resend it.
- **Codex:** Codex saves how much of each usage window you have used. Once it reaches 95% (`claudeProfiles.codexSwitchAtPercent`), the extension switches the Codex account before the limit stops your work, then asks to reload the window.
- The prompt has **Switch automatically from now on** ticked by default. Keep it ticked to stop being asked, or untick it to be asked each time.
- Choose `off`, `ask` (the default), or `auto` with the `claudeProfiles.autoSwitch` setting.
- An account at its limit shows a clock icon and its reset time in the status bar and in the account list.

## Codex accounts

The same switcher works for OpenAI Codex. A second status bar item, **Codex: <account>**, appears when the Codex extension or CLI is installed.

- Your existing Codex login becomes **Default** automatically. Installing never asks you to sign in again, and the same is true for an existing Claude login.
- **Add Codex Account** creates a separate Codex home under `~/.codex-profiles/<unique-id>/`, copies your `config.toml` and `AGENTS.md` (never credentials), and runs `codex login` in your browser.
- Switching points the Codex panel's `chatgpt.cliExecutable` setting at a small launcher in that account's folder. The launcher sets `CODEX_HOME` and runs the Codex extension's own bundled CLI. Switching back to Default restores your previous setting.
- The Codex panel starts its CLI once per window, so a Codex switch asks to reload the window.
- **Codex Accounts: Open Terminal with Account** runs `codex` with that account in a terminal.
- Each account's Codex chat history stays in its own folder. Continuing a chat across Codex accounts is not supported yet.

## Privacy

There is no developer-run backend, analytics, or telemetry. Names, folder paths, the last email each account reported, and recent-chat details are kept in local VS Code extension state and in `~/.claude-profiles/accounts.json` (`~/.codex-profiles/accounts.json` for Codex), so accounts survive a reinstall. For Codex, it reads only the email claim of the locally stored sign-in to label accounts. It does not read Claude credential files, export tokens, or copy credentials between accounts. Claude's own network activity and privacy policy still apply. Continuing a chat copies that transcript into the destination account's local folder, so choose the destination carefully for private conversations. Read the full [privacy details](https://github.com/anisirji/claude-login-profiles/blob/main/PRIVACY.md).

## Requirements and limits

- Anthropic's official Claude Code extension and CLI must be installed.
- Tested on macOS. It is built to work on Windows and Linux, but those are less tested.
- Meant for claude.ai subscription logins. API keys, third-party providers, token environment variables, and managed settings can override an account's login, and Claude Console keyless sign-ins are stored outside these folders, so this extension does not separate them.
- Switching without a window reload needs Claude Code extension 2.1.286 or later. Older or unknown versions offer a reload instead.
- On SSH, WSL, or container hosts, install the extension and Claude on that host. Accounts belong to the host.
- Virtual workspaces and untrusted workspaces are not supported.

## Is it official?

No. This is an independent community project. It is not affiliated with, endorsed by, or sponsored by Anthropic. Claude and Claude Code are trademarks of Anthropic, PBC.

## Links

- [Full documentation](https://www.theani.me/work/claude-account-switcher/docs)
- [Website](https://theani.me)
- [Report a bug or ask a question](https://github.com/anisirji/claude-login-profiles/issues)
- [Source code](https://github.com/anisirji/claude-login-profiles)
- [Changelog](https://github.com/anisirji/claude-login-profiles/blob/main/CHANGELOG.md)

Released under the MIT license.
