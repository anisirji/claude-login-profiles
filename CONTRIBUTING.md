# Contributing

Use Node.js 22 and install dependencies with `npm ci --omit=optional`.

```sh
npm test
npm run package
```

The tests use synthetic accounts and conversations. Never commit real tokens, credential files, personal account metadata, or transcripts. Keep generated test assets under `.host-test/`, which is excluded from Git and the VSIX.

Changes to authentication or session copying must preserve Default's unset environment, leave source transcripts and destination credentials intact, and handle cancelled sign-in without switching accounts. Document which OS and Claude versions you tested.

The extension should keep account choice manual. Project-based account preferences are outside its current scope.
