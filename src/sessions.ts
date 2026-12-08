import { execFile } from 'node:child_process';
import * as path from 'node:path';
import { profileEnvironment } from './profiles';

export interface SessionInfo { id: string; title: string; cwd: string; modified: number }
export interface ForkResult { id: string; title: string; cwd: string }

function request<T>(override: string | null, input: Record<string, unknown>): Promise<T> {
  return new Promise((resolve, reject) => {
    const child = execFile(process.execPath, [path.join(__dirname, 'session-worker.mjs')], {
      env: { ...profileEnvironment(override), ELECTRON_RUN_AS_NODE: '1' },
      timeout: 30000, maxBuffer: 1024 * 1024, windowsHide: true
    }, (error, stdout) => {
      try {
        const result = JSON.parse(stdout);
        if (result.ok) { resolve(result.value as T); }
        else { reject(new Error(result.error || 'Could not read Claude conversation history.')); }
      } catch {
        reject(new Error(error ? 'Could not load Claude conversation history.' : 'Claude returned an unreadable session report.'));
      }
    });
    child.stdin?.end(JSON.stringify(input));
  });
}

export function listSessions(override: string | null, cwd: string): Promise<SessionInfo[]> {
  return request(override, { action: 'list', cwd });
}

export interface LimitResume { id: string | null; title: string; cwd: string; prompt: string }

// Copies a chat up to the request that hit a usage limit and returns that request to resend.
export function resumeAfterLimit(override: string | null, source: SessionInfo, targetDirectory: string): Promise<LimitResume> {
  return request(override, { action: 'after-limit', source, targetDirectory });
}

export function continueSession(override: string | null, source: SessionInfo, targetDirectory: string): Promise<ForkResult> {
  return request(override, { action: 'fork', source, targetDirectory });
}
