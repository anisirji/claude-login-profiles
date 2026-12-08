const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { signIn } = require('../out/login');

test('browser login isolates account credentials and does not expose CLI output', async () => {
  const parent = path.resolve('.host-test');
  await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'login-'));
  const executable = path.join(root, "fake claude '$ executable");
  const report = path.join(root, 'report.json');
  const directory = path.join(root, "account ' $ directory");
  const original = process.env.CLAUDE_CONFIG_DIR;
  const writeExecutable = script => fs.writeFile(executable, '#!/usr/bin/env node\n' + script, { mode: 0o700 });
  try {
    process.env.CLAUDE_CONFIG_DIR = 'previous-profile';
    await writeExecutable(`require('node:fs').writeFileSync(${JSON.stringify(report)}, JSON.stringify({args:process.argv.slice(2),directory:process.env.CLAUDE_CONFIG_DIR}));`);
    await signIn(executable, directory, new AbortController().signal);
    assert.deepEqual(JSON.parse(await fs.readFile(report, 'utf8')), {
      args: ['auth', 'login', '--claudeai'], directory
    });
    assert.equal(process.env.CLAUDE_CONFIG_DIR, 'previous-profile');
    await writeExecutable("console.error('sensitive test output'); process.exit(1);");
    await assert.rejects(signIn(executable, directory, new AbortController().signal), error => {
      assert.ok(!error.message.includes('sensitive test output'));
      return true;
    });
    await writeExecutable('setTimeout(() => {}, 60000);');
    const controller = new AbortController();
    const pending = signIn(executable, directory, controller.signal);
    controller.abort();
    await pending;
    assert.equal(controller.signal.aborted, true);
  } finally {
    if (original === undefined) { delete process.env.CLAUDE_CONFIG_DIR; }
    else { process.env.CLAUDE_CONFIG_DIR = original; }
    await fs.rm(root, { recursive: true, force: true });
  }
});
