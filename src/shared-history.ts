import { promises as fs, constants } from 'node:fs';
import * as path from 'node:path';

// Chats and file checkpoints live in the original ~/.claude, so every account sees the same history.
// Logins, settings and credentials stay per account.
export const SHARED_FOLDERS = ['projects', 'file-history'];

async function merge(from: string, to: string): Promise<void> {
  await fs.mkdir(to, { recursive: true });
  for (const entry of await fs.readdir(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) { await merge(source, target); continue; }
    // Never overwrite a chat that already exists in the shared folder.
    await fs.copyFile(source, target, constants.COPYFILE_EXCL).catch(error => { if (error?.code !== 'EEXIST') { throw error; } });
  }
}

// Idempotent and non-destructive: the account's own folder is renamed to <name>.pre-share, never deleted.
export async function shareHistory(profileDirectory: string, home: string): Promise<void> {
  const shared = path.join(home, '.claude');
  if (path.normalize(profileDirectory) === path.normalize(shared)) { return; }
  for (const name of SHARED_FOLDERS) {
    const own = path.join(profileDirectory, name);
    const common = path.join(shared, name);
    const info = await fs.lstat(own).catch(() => undefined);
    if (info?.isSymbolicLink()) { continue; }
    await fs.mkdir(common, { recursive: true });
    if (info?.isDirectory()) {
      await merge(own, common);
      const backup = await fs.lstat(`${own}.pre-share`).then(() => `${own}.pre-share-${Date.now()}`, () => `${own}.pre-share`);
      await fs.rename(own, backup);
      await fs.symlink(common, own, 'dir');
      await merge(backup, common).catch(() => { }); // catch lines written during the swap
    } else if (!info) {
      await fs.mkdir(profileDirectory, { recursive: true, mode: 0o700 });
      await fs.symlink(common, own, 'dir');
    }
  }
}
