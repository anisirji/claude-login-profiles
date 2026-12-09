import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Profile } from './profiles';

// VS Code erases an extension's globalState on uninstall, and a new publisher ID starts with
// empty state. The account list is therefore also kept beside the login folders, so it
// survives reinstalls. This module only lists accounts; it never deletes login data or chats.
export interface Registry { version: 1; profiles: Profile[]; removed: string[] }
export interface FoundLogin { directory: string; configDirOverride: string | null; email?: string; id?: string; name?: string }

const folderKey = (directory: string) => path.normalize(directory);

export async function readRegistry(file: string): Promise<Registry> {
  try {
    const data = JSON.parse(await fs.readFile(file, 'utf8'));
    const profiles = Array.isArray(data?.profiles) ? data.profiles.filter((p: Profile) =>
      typeof p?.id === 'string' && typeof p?.name === 'string' && typeof p?.directory === 'string') : [];
    const removed = Array.isArray(data?.removed) ? data.removed.filter((d: unknown) => typeof d === 'string') : [];
    return { version: 1, profiles, removed };
  } catch { return { version: 1, profiles: [], removed: [] }; }
}

export async function writeRegistry(file: string, registry: Registry): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temp, `${JSON.stringify(registry, null, 2)}\n`, { mode: 0o600 });
    await fs.rename(temp, file);
  } finally { await fs.rm(temp, { force: true }).catch(() => {}); }
}

export async function exists(file: string): Promise<boolean> {
  return fs.stat(file).then(() => true, () => false);
}

// Folders under root that hold a login, found on disk even if no saved list remembers them.
export async function discoverFolders(root: string, isLogin: (folder: string) => Promise<boolean>): Promise<string[]> {
  const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
  const found: string[] = [];
  for (const entry of entries.filter(item => item.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const folder = path.join(root, entry.name);
    if (await isLogin(folder)) { found.push(folder); }
  }
  return found;
}

// Merge every known source without dropping an account. Earlier sources win when two
// entries point at the same folder; clashing IDs and names are made unique.
export function mergeProfiles(sources: Profile[][], found: FoundLogin[], removed: string[]): Profile[] {
  const result: Profile[] = [];
  const ids = new Set<string>();
  const names = new Set<string>();
  const folders = new Set<string>();
  const add = (profile: Profile) => {
    const id = ids.has(profile.id) ? randomUUID() : profile.id;
    let name = profile.name.trim() || 'Recovered account';
    for (let n = 2; names.has(name.toLowerCase()); n++) { name = `${profile.name.trim() || 'Recovered account'} (${n})`; }
    result.push({ ...profile, id, name });
    ids.add(id); names.add(name.toLowerCase()); folders.add(folderKey(profile.directory));
  };
  for (const profile of sources.flat()) {
    if (!folders.has(folderKey(profile.directory))) { add(profile); }
  }
  const hidden = new Set(removed.map(folderKey));
  for (const login of found) {
    if (folders.has(folderKey(login.directory)) || hidden.has(folderKey(login.directory))) { continue; }
    add({ id: login.id ?? path.basename(login.directory), name: login.name ?? login.email ?? 'Recovered account',
      directory: login.directory, configDirOverride: login.configDirOverride, email: login.email });
  }
  return result;
}

interface Memento { get<T>(key: string, fallback: T): T; update(key: string, value: unknown): Thenable<void> }

// The profile list in globalState, mirrored to a file on every save.
export function durableProfiles(state: Memento, stateKey: string, file: string) {
  let removed: string[] = [];
  const read = () => state.get<Profile[]>(stateKey, []);
  const persist = () => writeRegistry(file, { version: 1, profiles: read(), removed })
    .catch(error => console.warn(`Could not save the account list to ${file}:`, error));
  return {
    read,
    save: async (profiles: Profile[]) => { await state.update(stateKey, profiles); await persist(); },
    // Combine the file, globalState and logins found on disk, so a reinstall never loses an account.
    restore: async (found: FoundLogin[]) => {
      const stored = await readRegistry(file);
      removed = stored.removed;
      await state.update(stateKey, mergeProfiles([stored.profiles, read()], found, removed));
      await persist();
    },
    // Remember a folder the user removed from the list, so recovery does not bring it back.
    hide: (directory: string) => { removed = [...new Set([...removed, folderKey(directory)])]; },
    unhide: (directory: string) => { removed = removed.filter(item => item !== folderKey(directory)); }
  };
}

// The email Claude Code recorded for a login, read only to label recovered accounts.
export async function claudeEmail(configFile: string): Promise<string | undefined> {
  try {
    const email = JSON.parse(await fs.readFile(configFile, 'utf8'))?.oauthAccount?.emailAddress;
    return typeof email === 'string' && /^[^\s@]+@[^\s@]+$/.test(email) ? email : undefined;
  } catch { return undefined; }
}
