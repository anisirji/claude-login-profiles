import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { Profile } from './profiles';
import { AccountStatus } from './accounts';

// Codex keeps its login, config, and sessions in CODEX_HOME (default ~/.codex).
export function codexEnvironment(override: string | null): NodeJS.ProcessEnv {
  const env = { ...process.env };
  if (override === null) { delete env.CODEX_HOME; }
  else { env.CODEX_HOME = override; }
  return env;
}

export function codexDefaultDirectory(inherited: string | undefined, home: string): string {
  return path.normalize(inherited && path.isAbsolute(inherited) ? inherited : path.join(home, '.codex'));
}

export function codexOverride(profile: Profile): string | null {
  return profile.configDirOverride === undefined ? profile.directory : profile.configDirOverride;
}

export function wrapperName(platform = process.platform): string {
  return platform === 'win32' ? 'codex-launch.cmd' : 'codex-launch';
}

// The Codex panel has no environment setting, so each account gets a launcher that sets
// CODEX_HOME and runs the panel's own bundled CLI, falling back to `codex` on PATH.
export function wrapperScript(codexHome: string, target: string, platform = process.platform): string {
  if (platform === 'win32') {
    return ['@echo off', `set "CODEX_HOME=${codexHome}"`,
      `if exist "${target}" ("${target}" %*) else (codex %*)`, 'exit /b %ERRORLEVEL%', ''].join('\r\n');
  }
  const quote = (value: string) => `'${value.replace(/'/g, `'\\''`)}'`;
  return ['#!/bin/sh', `export CODEX_HOME=${quote(codexHome)}`,
    `if [ -x ${quote(target)} ]; then exec ${quote(target)} "$@"; fi`, 'exec codex "$@"', ''].join('\n');
}

export function selectedCodexProfile(executable: string | null | undefined, profiles: Profile[]): Profile | undefined {
  // With no launcher the panel uses its inherited CODEX_HOME, which is what Default records.
  if (!executable?.trim()) { return profiles.find(profile => profile.id === 'default'); }
  const folder = path.dirname(path.normalize(executable));
  return path.basename(executable) === wrapperName()
    ? profiles.find(profile => path.normalize(profile.directory) === folder) : undefined;
}

// Only the email claim of the locally stored ID token is read, to label accounts.
export function emailFromAuth(text: string): string | undefined {
  try {
    const token = JSON.parse(text)?.tokens?.id_token;
    if (typeof token !== 'string') { return undefined; }
    const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'));
    return typeof payload.email === 'string' && /^[^\s@]+@[^\s@]+$/.test(payload.email) ? payload.email : undefined;
  } catch { return undefined; }
}

export function parseCodexStatus(output: string, now = Date.now()): AccountStatus {
  if (/not logged in/i.test(output)) { return { health: 'signed-out', checkedAt: now }; }
  if (/logged in using chatgpt/i.test(output)) { return { health: 'ready', method: 'ChatGPT', checkedAt: now }; }
  if (/logged in using (an )?api key/i.test(output)) { return { health: 'other-auth', method: 'an API key', checkedAt: now }; }
  return { health: 'unknown', checkedAt: now };
}

export function codexStatus(executable: string, override: string | null, directory: string): Promise<AccountStatus> {
  return new Promise(resolve => {
    execFile(executable, ['login', 'status'], {
      env: codexEnvironment(override), timeout: 10000, maxBuffer: 128 * 1024, windowsHide: true
    }, async (_error, stdout, stderr) => {
      const report = parseCodexStatus(`${stdout}\n${stderr}`);
      if (report.health === 'ready') {
        report.email = emailFromAuth(await fs.readFile(path.join(directory, 'auth.json'), 'utf8').catch(() => ''));
      }
      resolve(report);
    });
  });
}

// Let Codex perform its own browser sign-in. Never log its output.
export function codexSignIn(executable: string, override: string | null, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = execFile(executable, ['login'], {
      env: codexEnvironment(override), signal, timeout: 300_000, maxBuffer: 1024 * 1024, windowsHide: true
    }, error => {
      if (signal.aborted) { resolve(); }
      else if (error) { reject(new Error('Codex sign-in did not finish. Try Reconnect to sign in again.')); }
      else { resolve(); }
    });
    child.stdin?.end();
  });
}
