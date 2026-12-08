# Verification record

Validated on macOS on 2026-12-04 using VS Code 1.148.0 and official Claude Code extension 2.1.286.

- Eleven automated tests cover account reports, expiry, Default's unset environment, management, previous-account switching, recent-chat restore, browser-login cancellation, fallback recovery, and SDK conversation copying.
- An isolated VS Code host displayed CLI-reported demo identities, copied a synthetic conversation to another profile, toggled accounts, and retained the source transcript without a window reload.
- The installed native Claude 2.1.286 binary resumed the copied transcript and sent its earlier user and assistant messages to a local fixture server. The server received one model-shaped request and returned a synthetic reply. There were no paid or remote model requests.
- Browser OAuth and real subscription responses are handled by the user's Claude clients. These checks do not claim end-to-end verification on Windows, WSL, SSH, or container hosts.

CI runs core tests and packaging on Linux and macOS. CI status is available in GitHub Actions after the repository is pushed.
