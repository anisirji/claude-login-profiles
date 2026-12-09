import * as vscode from 'vscode';
import * as path from 'node:path';
import * as os from 'node:os';
import { promises as fs, watch, FSWatcher } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { AccountStatus, healthLabel } from './accounts';
import { findExecutable } from './executables';
import { codexLimit, formatReset, LimitInfo, nextAvailable, readTail } from './limits';
import { confirmSwitch } from './auto-switch';
import { Profile, validateName } from './profiles';
import { codexDefaultDirectory, codexOverride, codexSignIn, codexStatus, selectedCodexProfile,
  wrapperName, wrapperScript, emailFromAuth } from './codex';
import { durableProfiles, discoverFolders, exists, FoundLogin } from './registry';

const stateKey = 'codexProfiles.v1';
const originalKey = 'codexOriginalExecutable.v1';
const limitsKey = 'codexLimits.v1';
const codexExtensionId = 'openai.chatgpt';
type MenuItem = vscode.QuickPickItem & { profile?: Profile; action?: string };

export async function activateCodex(context: vscode.ExtensionContext): Promise<void> {
  const home = os.homedir();
  const inherited = process.env.CODEX_HOME;
  const panelSetting = () => vscode.workspace.getConfiguration('chatgpt');
  const executableSetting = () => {
    const value: unknown = panelSetting().get('cliExecutable');
    return typeof value === 'string' && value.trim() ? value : undefined;
  };
  const list = durableProfiles(context.globalState, stateKey, path.join(home, '.codex-profiles', 'accounts.json'));
  const { read, save } = list;
  const selected = () => selectedCodexProfile(executableSetting(), read());
  const patch = async (id: string, values: Partial<Profile>) => {
    await save(read().map(profile => profile.id === id ? { ...profile, ...values } : profile));
  };
  const bundled = async (): Promise<string | undefined> => {
    const extension = vscode.extensions.getExtension(codexExtensionId);
    if (!extension) { return undefined; }
    const name = process.platform === 'win32' ? 'codex.exe' : 'codex';
    const folders = await fs.readdir(path.join(extension.extensionPath, 'bin'), { withFileTypes: true }).catch(() => []);
    for (const folder of folders.filter(entry => entry.isDirectory())) {
      const candidate = path.join(extension.extensionPath, 'bin', folder.name, name);
      if (await fs.stat(candidate).then(stat => stat.isFile(), () => false)) { return candidate; }
    }
    return undefined;
  };
  const resolveExecutable = async (): Promise<string> => {
    const configured = vscode.workspace.getConfiguration('claudeProfiles').get<string>('codexExecutablePath', '');
    const found = (configured && await findExecutable(configured, home)) || await bundled() || await findExecutable('codex', home);
    if (found) { return found; }
    throw new Error('Codex was not found. Install the Codex extension or CLI, or set Claude Profiles: Codex Executable Path.');
  };
  if (!vscode.extensions.getExtension(codexExtensionId) && !await findExecutable('codex', home)) { return; }

  // The existing Codex login becomes Default as-is, so installing never forces a new sign-in.
  // Account folders on disk are listed too, so a reinstall never loses an account.
  const authEmail = async (folder: string) => emailFromAuth(await fs.readFile(path.join(folder, 'auth.json'), 'utf8').catch(() => ''));
  const found: FoundLogin[] = [{ id: 'default', name: 'Default', directory: codexDefaultDirectory(inherited, home),
    configDirOverride: inherited && path.isAbsolute(inherited) ? inherited : null,
    email: await authEmail(codexDefaultDirectory(inherited, home)) }];
  for (const folder of await discoverFolders(path.join(home, '.codex-profiles'), folder => exists(path.join(folder, 'auth.json')))) {
    found.push({ directory: folder, configDirOverride: folder, email: await authEmail(folder) });
  }
  await list.restore(found);

  const limits = () => Object.fromEntries(Object.entries(context.globalState.get<Record<string, LimitInfo>>(limitsKey, {}))
    .filter(([, info]) => info.until > Date.now()));
  const limitNote = (profile?: Profile) => {
    const info = profile && limits()[profile.id];
    return info ? `Used ${info.label} · resets ${formatReset(info.until)}` : undefined;
  };
  const accounts = new Map<string, AccountStatus>();
  const probes = new Map<string, Promise<AccountStatus>>();
  const status = vscode.window.createStatusBarItem('claudeProfiles.codexAccount', vscode.StatusBarAlignment.Right, 98);
  let switching = false;
  let disposed = false;
  status.name = 'Codex Accounts';
  const refresh = () => {
    if (disposed) { return; }
    const profile = selected();
    const report = profile ? accounts.get(profile.id) : undefined;
    const needsLogin = report && ['signed-out', 'expired'].includes(report.health);
    status.command = switching ? undefined : 'codexProfiles.switch';
    status.text = `${switching ? '$(sync~spin)' : needsLogin ? '$(warning)' : limitNote(profile) ? '$(clock)' : '$(account)'} Codex: ${profile?.name ?? 'Custom'} $(chevron-down)`;
    status.tooltip = [profile?.email ?? 'Account identity has not been checked yet', limitNote(profile) ?? healthLabel(report),
      'Selected account for the Codex panel. Switching reloads the window.',
      'Click to switch, add, or manage Codex accounts.'].join('\n');
    status.accessibilityInformation = { label: `Codex account ${profile?.name ?? 'Custom'}, ${healthLabel(report)}. Switch or manage accounts.` };
    status.show();
  };
  refresh();
  context.subscriptions.push(status, { dispose: () => { disposed = true; } });

  const probe = (profile: Profile, force = false): Promise<AccountStatus> => {
    const cached = accounts.get(profile.id);
    if (!force && cached && Date.now() - cached.checkedAt < 60000) { return Promise.resolve(cached); }
    const existing = probes.get(profile.id);
    if (existing) { return existing; }
    const promise = (async () => {
      let report: AccountStatus;
      try { report = await codexStatus(await resolveExecutable(), codexOverride(profile), profile.directory); }
      catch { report = { health: 'unknown', checkedAt: Date.now() }; }
      if (!disposed && read().some(item => item.id === profile.id)) {
        accounts.set(profile.id, report);
        if (report.email && report.email !== read().find(item => item.id === profile.id)?.email) {
          await patch(profile.id, { email: report.email });
        }
        refresh();
      }
      return report;
    })();
    probes.set(profile.id, promise);
    void promise.finally(() => probes.delete(profile.id)).catch(() => {});
    return promise;
  };
  const refreshAccounts = async (force = false) => {
    const profiles = read();
    for (let start = 0; start < profiles.length; start += 3) {
      await Promise.all(profiles.slice(start, start + 3).map(profile => probe(profile, force)));
    }
  };
  const profileItems = (profiles: Profile[]): MenuItem[] => profiles.map(profile => ({
    label: profile.name, profile,
    description: `${profile.id === selected()?.id ? 'Selected · ' : ''}${limitNote(profile) ?? healthLabel(accounts.get(profile.id))}`,
    detail: profile.email ?? 'Account email unavailable'
  }));
  const pickProfile = async (title: string, profiles = read()) =>
    (await vscode.window.showQuickPick(profileItems(profiles), { title, matchOnDetail: true }))?.profile;

  const reconnect = async (profile: Profile): Promise<boolean> => {
    const executable = await resolveExecutable();
    const controller = new AbortController();
    const lifetime = { dispose: () => controller.abort() };
    context.subscriptions.push(lifetime);
    try {
      await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification,
        title: `Sign in to Codex account ${profile.name} in your browser`, cancellable: true }, async (_progress, token) => {
        const cancel = token.onCancellationRequested(() => controller.abort());
        try {
          if (token.isCancellationRequested) { controller.abort(); return; }
          await codexSignIn(executable, codexOverride(profile), controller.signal);
        } finally { cancel.dispose(); }
      });
      if (controller.signal.aborted) { return false; }
      if ((await probe(profile, true)).health === 'signed-out') {
        throw new Error('Codex did not save the sign-in. Try Reconnect again to finish signing in.');
      }
      return true;
    } finally {
      const index = context.subscriptions.indexOf(lifetime);
      if (index >= 0) { context.subscriptions.splice(index, 1); }
    }
  };

  // Points the Codex panel at a launcher that sets this account's CODEX_HOME.
  const writeLauncher = async (profile: Profile): Promise<string> => {
    const launcher = path.join(profile.directory, wrapperName());
    const target = await bundled() ?? await resolveExecutable();
    const script = wrapperScript(profile.directory, target);
    if (await fs.readFile(launcher, 'utf8').catch(() => '') !== script) {
      await fs.writeFile(launcher, script, { mode: 0o700 });
      await fs.chmod(launcher, 0o700);
    }
    return launcher;
  };
  const usePanel = async (profile: Profile) => {
    if (switching) { return; }
    if (profile.id === selected()?.id) {
      vscode.window.setStatusBarMessage(`Codex is already using ${profile.name}.`, 4000);
      return;
    }
    switching = true;
    refresh();
    try {
      const report = await probe(profile);
      if (report.health === 'signed-out' && !await reconnect(profile)) { return; }
      const current = executableSetting();
      if (current && !selectedCodexProfile(current, read())) { await context.globalState.update(originalKey, current); }
      const value = profile.id === 'default'
        ? context.globalState.get<string>(originalKey) : await writeLauncher(profile);
      await panelSetting().update('cliExecutable', value, vscode.ConfigurationTarget.Global);
      refresh();
      if (!vscode.extensions.getExtension(codexExtensionId)) { return; }
      const choice = await vscode.window.showInformationMessage(
        `Selected Codex account ${profile.name}. Reload the window so the Codex panel uses it.`, 'Reload Window');
      if (choice) { await vscode.commands.executeCommand('workbench.action.reloadWindow'); }
    } finally { switching = false; refresh(); }
  };

  const terminal = async (profile: Profile) => {
    await fs.mkdir(profile.directory, { recursive: true, mode: 0o700 });
    const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? home;
    vscode.window.createTerminal({ name: `Codex · ${profile.name}`, shellPath: await resolveExecutable(), shellArgs: [],
      cwd: folder, env: { CODEX_HOME: codexOverride(profile) }, strictEnv: false }).show();
  };

  const addAccount = async (useExisting = false) => {
    const name = await vscode.window.showInputBox({ title: 'Add Codex account',
      prompt: useExisting ? 'Name this saved Codex account' : 'Name this account, then sign in in your browser',
      placeHolder: 'e.g. Work or Personal', validateInput: value => validateName(value, read()), ignoreFocusOut: true });
    if (!name) { return; }
    const id = randomUUID();
    let target: string;
    if (useExisting) {
      const folders = await vscode.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true,
        canSelectMany: false, openLabel: 'Use Codex home folder' });
      if (!folders?.[0]) { return; }
      target = await fs.realpath(folders[0].fsPath);
    } else {
      await resolveExecutable();
      target = path.join(home, '.codex-profiles', id);
      await fs.mkdir(target, { recursive: true, mode: 0o700 });
      // Carry over settings and instructions, never credentials.
      const source = read().find(item => item.id === 'default')?.directory;
      for (const file of source ? ['config.toml', 'AGENTS.md'] : []) {
        await fs.copyFile(path.join(source!, file), path.join(target, file)).catch(() => {});
      }
    }
    for (const existing of read()) {
      const canonical = await fs.realpath(existing.directory).catch(() => existing.directory);
      if (canonical === target) { throw new Error(`This folder is already used by ${existing.name}.`); }
    }
    const invalid = validateName(name, read());
    if (invalid) { throw new Error(invalid); }
    const profile: Profile = { id, name: name.trim(), directory: target, configDirOverride: target };
    list.unhide(target);
    await save([...read(), profile]);
    refresh();
    if (useExisting) { await probe(profile, true); return; }
    if (await reconnect(profile)) { await usePanel(profile); }
  };

  const removeProfile = async (profile: Profile) => {
    if (profile.id === 'default') { throw new Error('The original Default account can be renamed, but its entry is kept for recovery.'); }
    if (profile.id === selected()?.id) { throw new Error('Switch to another Codex account before removing this one.'); }
    list.hide(profile.directory);
    await save(read().filter(item => item.id !== profile.id));
    accounts.delete(profile.id);
    refresh();
    vscode.window.setStatusBarMessage(`Removed ${profile.name} from the list. Its login and chats remain on disk.`, 5000);
  };
  const manageAccounts = async () => {
    while (true) {
      const profile = await pickProfile('Manage Codex accounts');
      if (!profile) { return; }
      const action = await vscode.window.showQuickPick([
        { label: 'Rename', action: 'rename' }, { label: 'Reconnect', action: 'reconnect' },
        { label: 'Open Terminal', action: 'terminal' },
        { label: 'Move Up', action: 'up' }, { label: 'Move Down', action: 'down' },
        ...(profile.id === 'default' ? [] : [{ label: 'Remove from List', action: 'remove', description: 'Keeps login files and chats' }])
      ], { title: profile.name });
      if (!action) { continue; }
      if (action.action === 'rename') {
        const name = await vscode.window.showInputBox({ title: 'Rename Codex account', value: profile.name,
          validateInput: value => validateName(value, read().filter(item => item.id !== profile.id)) });
        if (name) {
          const invalid = validateName(name, read().filter(item => item.id !== profile.id));
          if (invalid) { throw new Error(invalid); }
          await patch(profile.id, { name: name.trim() });
        }
      } else if (action.action === 'reconnect') { await reconnect(profile); return; }
      else if (action.action === 'terminal') { await terminal(profile); return; }
      else if (action.action === 'remove') { await removeProfile(profile); }
      else {
        const profiles = [...read()];
        const index = profiles.findIndex(item => item.id === profile.id);
        const target = index + (action.action === 'up' ? -1 : 1);
        if (index >= 0 && target >= 0 && target < profiles.length) {
          [profiles[index], profiles[target]] = [profiles[target], profiles[index]];
          await save(profiles);
        }
      }
      refresh();
    }
  };

  const register = (command: string, action: (arg?: unknown) => Promise<void>) => {
    context.subscriptions.push(vscode.commands.registerCommand(command, async (arg?: unknown) => {
      try { await action(arg); }
      catch (error) { void vscode.window.showErrorMessage(`Codex Accounts: ${error instanceof Error ? error.message : String(error)}`); }
    }));
  };
  const fromArg = (arg: unknown) => typeof arg === 'string' ? read().find(profile => profile.id === arg) : undefined;
  register('codexProfiles.add', () => addAccount());
  register('codexProfiles.import', () => addAccount(true));
  register('codexProfiles.manage', manageAccounts);
  register('codexProfiles.health', async () => { await refreshAccounts(true); });
  register('codexProfiles.reconnect', async arg => {
    const profile = fromArg(arg) ?? await pickProfile('Reconnect a Codex account');
    if (profile) { await reconnect(profile); }
  });
  register('codexProfiles.terminal', async arg => {
    const profile = fromArg(arg) ?? await pickProfile('Open a Codex terminal');
    if (profile) { await terminal(profile); }
  });
  register('codexProfiles.switch', async arg => {
    const direct = fromArg(arg);
    if (direct) { await usePanel(direct); return; }
    await refreshAccounts();
    const current = selected();
    const needsLogin = current && accounts.get(current.id)?.health === 'signed-out';
    const items: MenuItem[] = [...profileItems(read()),
      { label: '$(add) Add Codex Account…', action: 'codexProfiles.add' },
      ...(needsLogin ? [{ label: '$(refresh) Reconnect Selected Account', action: 'codexProfiles.reconnectCurrent' }] : []),
      { label: '$(terminal) Open Codex Terminal…', action: 'codexProfiles.terminal' },
      { label: 'Manage Codex Accounts…', action: 'codexProfiles.manage' }];
    const choice = await vscode.window.showQuickPick(items, { title: 'Codex accounts', matchOnDetail: true });
    if (choice?.profile) { await usePanel(choice.profile); }
    else if (choice?.action === 'codexProfiles.reconnectCurrent') { if (current) { await reconnect(current); } }
    else if (choice?.action) { await vscode.commands.executeCommand(choice.action); }
  });

  // Auto switch: Codex saves rate-limit usage with each reply, so switch before the limit stops work.
  const handled = new Set<string>(Object.values(limits()).map(info => info.key));
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  let watcher: FSWatcher | undefined;
  const onLimit = async (profile: Profile, info: LimitInfo) => {
    await context.globalState.update(limitsKey, { ...limits(), [profile.id]: info });
    refresh();
    if (switching || profile.id !== selected()?.id) { return; }
    const target = nextAvailable(read(), profile.id, item => accounts.get(item.id), limits());
    const title = `Codex account ${profile.name} has used ${info.label} (resets ${formatReset(info.until)}).`;
    if (!target) {
      void vscode.window.showWarningMessage(`${title} Every other Codex account is also near its limit or signed out.`);
      return;
    }
    if (await confirmSwitch(title, profile.name, target.name)) { await usePanel(target); }
  };
  const inspect = async (profile: Profile, file: string) => {
    const threshold = vscode.workspace.getConfiguration('claudeProfiles').get<number>('codexSwitchAtPercent', 95);
    const latest = (await readTail(file).catch(() => [])).reverse().find(entry => codexLimit(entry, 0));
    const info = codexLimit(latest, threshold);
    if (!info || info.until <= Date.now() || handled.has(info.key)) { return; }
    handled.add(info.key);
    await onLimit(profile, info).catch(error => vscode.window.showErrorMessage(`Codex Accounts: ${error instanceof Error ? error.message : String(error)}`));
  };
  const watchLimits = () => {
    watcher?.close();
    watcher = undefined;
    const profile = selected();
    if (!profile) { return; }
    const root = path.join(profile.directory, 'sessions');
    try {
      watcher = watch(root, { recursive: true }, (_event, name) => {
        if (!name || !String(name).endsWith('.jsonl')) { return; }
        const file = path.join(root, String(name));
        clearTimeout(timers.get(file));
        timers.set(file, setTimeout(() => { timers.delete(file); void inspect(profile, file); }, 1000));
      });
      watcher.on('error', () => { watcher?.close(); watcher = undefined; });
    } catch { /* No sessions saved yet for this account. */ }
  };
  watchLimits();
  context.subscriptions.push({ dispose: () => { watcher?.close(); timers.forEach(clearTimeout); } });

  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => {
    if (event.affectsConfiguration('chatgpt.cliExecutable')) { watchLimits(); refresh(); }
  }));
  const initial = selected();
  if (initial && initial.id !== 'default') {
    // Keep the launcher pointing at the current bundled CLI after Codex updates, and let the
    // Codex extension's own file reads in this host use the same account folder.
    await writeLauncher(initial).catch(() => {});
    process.env.CODEX_HOME = initial.directory;
  }
  if (initial) { void probe(initial).catch(() => {}); }
}
