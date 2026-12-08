import { execFile } from 'node:child_process';
import { profileEnvironment } from './profiles';

// Let Claude perform its own OAuth flow and open the browser. Never log its output.
export function signIn(executable: string, directory: string | null, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = execFile(executable, ['auth', 'login', '--claudeai'], {
      env: profileEnvironment(directory),
      signal, timeout: 300_000, maxBuffer: 1024 * 1024, windowsHide: true
    }, error => {
      if (signal.aborted) { resolve(); }
      else if (error) { reject(new Error('Sign-in did not finish. Select this account from the bottom bar to try signing in through Claude.')); }
      else { resolve(); }
    });
    child.stdin?.end();
  });
}
