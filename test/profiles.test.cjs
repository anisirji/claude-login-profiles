const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { validateName, withProfileEnvironment, configuredDirectory, credentialOverrides, configuredOverride, profileOverride, supportsLiveRefresh } = require('../out/profiles');

test('automatic panel switching is limited to versions with inspected live refresh support', () => {
  for (const version of ['2.1.286', '2.1.336', '2.2.0', '3.0.0']) { assert.equal(supportsLiveRefresh(version), true); }
  for (const version of ['', 'unknown', '2.1.285', '2.0.999', '1.99.999']) { assert.equal(supportsLiveRefresh(version), false); }
});

test('Default removes the override instead of selecting a different credential namespace', () => {
  const home = path.resolve('/home/user');
  const legacyDefault = { id: 'default', name: 'Default', directory: path.join(home, '.claude') };
  assert.equal(profileOverride(legacyDefault, home), null);
  const entries = [{ name: 'KEEP', value: 'unchanged' }, { name: 'CLAUDE_CONFIG_DIR', value: legacyDefault.directory }];
  assert.deepEqual(withProfileEnvironment(entries, profileOverride(legacyDefault, home)), [entries[0]]);
  assert.equal(configuredOverride([], undefined), null);
  assert.equal(configuredOverride(entries, undefined), legacyDefault.directory);
  assert.equal(profileOverride({ ...legacyDefault, configDirOverride: legacyDefault.directory }, home), legacyDefault.directory,
    'an intentionally explicit Default from a new installation keeps its original namespace');
});

test('profile switches preserve other environment settings and replace all stale directory entries', () => {
  const input = [{ name: 'CUSTOM_SETTING', value: 'keep' },
    { name: 'CLAUDE_CONFIG_DIR', value: '/old' }, { name: 'CLAUDE_CONFIG_DIR', value: '/older' }];
  assert.deepEqual(withProfileEnvironment(input, '/new path'), [input[0], { name: 'CLAUDE_CONFIG_DIR', value: '/new path' }]);
  assert.equal(input.length, 3);
});

test('directory resolution matches absolute panel settings with environment fallback', () => {
  const home = path.resolve('/home/user');
  const account = path.join(home, 'account');
  assert.equal(configuredDirectory([{ name: 'CLAUDE_CONFIG_DIR', value: account }], '/other', home), account);
  assert.equal(configuredDirectory([{ name: 'CLAUDE_CONFIG_DIR', value: '~/invalid' }], account, home), account);
  assert.equal(configuredDirectory([], undefined, home), path.join(home, '.claude'));
});

test('names reject duplicates and invisible or oversized labels', () => {
  const profiles = [{ id: '1', name: 'Work', directory: '/work' }];
  for (const name of ['', '  ', ' work ', 'a\nb', 'x'.repeat(61)]) {
    assert.ok(validateName(name, profiles));
  }
  assert.equal(validateName('Personal', profiles), undefined);
});

test('credential override warning returns names without credential values', () => {
  assert.deepEqual(credentialOverrides([{ name: 'ANTHROPIC_API_KEY', value: 'secret' }],
    { CLAUDE_CODE_USE_BEDROCK: '0', CLAUDE_CODE_OAUTH_TOKEN: 'secret2' }),
    ['ANTHROPIC_API_KEY', 'CLAUDE_CODE_OAUTH_TOKEN']);
});
