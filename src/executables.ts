import * as path from 'node:path';
import { promises as fs, constants } from 'node:fs';

export async function findExecutable(executable: string, home: string): Promise<string | undefined> {
  const folders = [...(process.env.PATH ?? '').split(path.delimiter), path.join(home, '.local', 'bin'), '/usr/local/bin', '/opt/homebrew/bin'];
  const suffixes = process.platform === 'win32' && !path.extname(executable)
    ? ['', ...(process.env.PATHEXT ?? '.EXE;.CMD;.BAT').split(';')] : [''];
  const bases = path.isAbsolute(executable) ? [executable] : folders.filter(Boolean).map(folder => path.join(folder, executable));
  for (const base of bases) {
    for (const suffix of suffixes) {
      try {
        const candidate = base + suffix;
        if (!(await fs.stat(candidate)).isFile()) { continue; }
        await fs.access(candidate, constants.X_OK);
        return candidate;
      } catch { /* Check the next installation location. */ }
    }
  }
  return undefined;
}
