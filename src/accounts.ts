import { execFile } from 'node:child_process';
import { profileEnvironment } from './profiles';

export interface AccountStatus {
  health: 'ready' | 'signed-out' | 'expired' | 'expiring' | 'unknown' | 'other-auth';
  email?: string; expiresAt?: number; method?: string; checkedAt: number;
}

export function parseAccountStatus(report: unknown, now = Date.now()): AccountStatus {
  if (!report || typeof report !== 'object') { return { health: 'unknown', checkedAt: now }; }
  const data = report as Record<string, unknown>;
  const method = typeof data.authMethod === 'string' ? data.authMethod : undefined;
  const email = typeof data.email === 'string' && /^[^\s@]+@[^\s@]+$/.test(data.email) ? data.email : undefined;
  if (data.loggedIn === false) { return { health: 'signed-out', checkedAt: now, method }; }
  if (data.loggedIn !== true) { return { health: 'unknown', checkedAt: now }; }
  if (method !== 'claude.ai') { return { health: 'other-auth', checkedAt: now, email, method }; }
  const parsed = typeof data.loginExpiresAt === 'string' ? Date.parse(data.loginExpiresAt) : NaN;
  const expiresAt = Number.isFinite(parsed) ? parsed : undefined;
  const health = expiresAt !== undefined && expiresAt <= now ? 'expired'
    : expiresAt !== undefined && expiresAt - now < 3 * 86400000 ? 'expiring' : 'ready';
  return { health, email, method, expiresAt, checkedAt: now };
}

export function accountStatus(executable: string, override: string | null): Promise<AccountStatus> {
  return new Promise(resolve => {
    execFile(executable, ['auth', 'status', '--json'], {
      env: profileEnvironment(override), timeout: 10000, maxBuffer: 128 * 1024, windowsHide: true
    }, (_error, stdout) => {
      // Exit code 1 is expected when not signed in. Only consume the public report.
      try { resolve(parseAccountStatus(JSON.parse(stdout))); }
      catch { resolve({ health: 'unknown', checkedAt: Date.now() }); }
    });
  });
}

export function healthLabel(status?: AccountStatus): string {
  return status ? ({ ready: 'Signed in', 'signed-out': 'Sign in needed', expired: 'Login expired',
    expiring: 'Sign in soon', unknown: 'Could not check login', 'other-auth': `Using ${status.method ?? 'another credential'}` })[status.health]
    : 'Checking login…';
}
