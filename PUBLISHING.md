# Publishing this extension

The extension is published on the Marketplace as `anisirji.claude-login-profiles`. The steps below are kept for reference and for publishing new versions. Register a publisher at https://marketplace.visualstudio.com/manage, using a Microsoft account you control.

## First release

1. `publisher` in `package.json` is set to `anisirji`. Make sure this exactly matches the Marketplace publisher ID you register (the earlier `ani-local` identity belonged to the local development installation).
2. Run `npm test` and `npm run package`.
3. Open the Marketplace publisher-management page and upload the newest `claude-login-profiles-<version>.vsix` as a VS Code extension.
4. Check the generated listing's icon, description, screenshots, links, Preview status, and release notes. Keep the independent-project disclosure visible.

The existing extension ID is `<publisher>.claude-login-profiles`. Changing the publisher creates a different extension identity in VS Code, including separate extension state. Existing Claude login directories remain on disk. Since 0.4.1 the account list is also kept in `~/.claude-profiles/accounts.json`, and folders on disk are recovered automatically on startup. Keep the old local installation until the published identity is set up.

## Search metadata

The display name includes the product, purpose, and author: Claude Code Account Switcher by Aniket. The short description names account switching, saved logins, conversation resume, and cross-account continuation. Thirteen relevant tags cover Claude Code, multiple accounts, profiles, login, and session management. There are no claims about rankings, official endorsement, or measured productivity gains. Auto switch is described as switching accounts when a usage limit is reached, never as bypassing limits.

## Future automated publishing

Use Marketplace Trusted Publishing with GitHub Actions and a publisher policy bound to this repository and a release workflow. Microsoft recommends federated identity for publishing; global Azure DevOps PATs were retired on December 1, 2026. The repository's existing CI workflow tests and packages changes and does not publish automatically.

Official guide: https://code.visualstudio.com/api/working-with-extensions/publishing-extension
