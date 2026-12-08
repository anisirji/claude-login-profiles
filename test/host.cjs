// Run with VS Code --extensionTestsPath to verify activation in a real extension host.
const vscode = require('vscode');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

exports.run = async () => {
  const extension = vscode.extensions.getExtension('ani-local.claude-login-profiles');
  assert.ok(extension, 'Development extension is registered');
  // Verify startup activation without invoking any of the extension's commands.
  const deadline = Date.now() + 20000;
  while (!extension.isActive && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(extension.isActive, 'Extension activates automatically after VS Code starts');
  const commands = await vscode.commands.getCommands(true);
  for (const command of ['switch', 'terminal', 'add', 'import', 'remove', 'reload', 'manage', 'reconnect', 'health', 'previous', 'continue', 'usage']) {
    assert.ok(commands.includes(`claudeProfiles.${command}`), `${command} command registered`);
  }
  assert.ok(extension.isActive);
  await fs.writeFile(path.join(__dirname, '../.host-test/result.json'), JSON.stringify({
    passed: true, vscode: vscode.version, version: extension.packageJSON.version,
    startupActivation: true, commands: 12
  }));
};
