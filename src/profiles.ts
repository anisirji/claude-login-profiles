import * as path from 'node:path';

export interface RememberedSession { id: string; cwd: string; title: string; seenAt?: number }
export interface Profile {
  id: string; name: string; directory: string; configDirOverride?: string | null;
  email?: string; lastSession?: RememberedSession;
}
export interface EnvEntry { name: string; value: string }

export function profileEnvironment(override: string | null): NodeJS.ProcessEnv {
  const env = { ...process.env };
  if (override === null) { delete env.CLAUDE_CONFIG_DIR; }
  else { env.CLAUDE_CONFIG_DIR = override; }
  return env;
}

// Live directory refresh was inspected and exercised against this version.
export function supportsLiveRefresh(version: string): boolean {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:$|[-+])/.exec(version);
  if (!match) { return false; }
  const [major, minor, patch] = match.slice(1).map(Number);
  return major > 2 || (major === 2 && (minor > 1 || (minor === 1 && patch >= 286)));
}

export function validateName(name: string, profiles: Profile[]): string | undefined {
  if (!name.trim()) { return 'Enter a profile name.'; }
  if (name.trim().length > 60 || /[\x00-\x1f\x7f]/.test(name)) {
    return 'Use up to 60 characters without control characters.';
  }
  if (profiles.some(p => p.name.toLowerCase() === name.trim().toLowerCase())) {
    return 'A profile with this name already exists.';
  }
  return undefined;
}

export function withProfileEnvironment(entries: EnvEntry[], directory: string | null): EnvEntry[] {
  const preserved = entries.filter(entry => entry.name !== 'CLAUDE_CONFIG_DIR');
  return directory === null ? preserved : [...preserved, { name: 'CLAUDE_CONFIG_DIR', value: directory }];
}

export function configuredOverride(entries: EnvEntry[], inherited: string | undefined): string | null {
  const configured = entries.find(e => e.name === 'CLAUDE_CONFIG_DIR')?.value;
  // The panel ignores non-absolute setting values. Match its documented behavior.
  if (configured && path.isAbsolute(configured)) { return configured; }
  if (inherited && path.isAbsolute(inherited)) { return inherited; }
  return null;
}

export function configuredDirectory(entries: EnvEntry[], inherited: string | undefined, home: string): string {
  return path.normalize(configuredOverride(entries, inherited) ?? path.join(home, '.claude'));
}

export function profileOverride(profile: Profile, home: string): string | null {
  if (profile.configDirOverride !== undefined) { return profile.configDirOverride; }
  // Migrate early versions, which mistakenly set an explicit override for Default.
  // Claude's macOS credential lookup distinguishes unset from explicit ~/.claude.
  if (profile.id === 'default' && path.normalize(profile.directory) === path.join(home, '.claude')) { return null; }
  return profile.directory;
}

export function credentialOverrides(entries: EnvEntry[], env: NodeJS.ProcessEnv): string[] {
  const names = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN',
    'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY'];
  return names.filter(name => {
    const value = entries.find(e => e.name === name)?.value ?? env[name];
    return value && value !== '0' && value !== 'false';
  });
}
