import * as vscode from 'vscode';
import * as path from 'node:path';
import * as os from 'node:os';
import { promises as fs, watch, FSWatcher } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { signIn } from './login';
import { findExecutable } from './executables';
import { activateCodex } from './codex-panel';
import { shareHistory } from './shared-history';
import { accountStatus, AccountStatus, healthLabel } from './accounts';
import { listSessions, continueSession, resumeAfterLimit, SessionInfo } from './sessions';
import { claudeLimit, formatReset, LimitInfo, nextAvailable, readTail } from './limits';
import { confirmSwitch } from './auto-switch';
import { Profile, EnvEntry, validateName, withProfileEnvironment, configuredDirectory,
  configuredOverride, profileOverride, credentialOverrides, supportsLiveRefresh } from './profiles';
import { durableProfiles, discoverFolders, exists, claudeEmail, FoundLogin } from './registry';

const stateKey = 'profiles.v1';
const previousKey = 'previousProfileId.v1';
const limitsKey = 'limits.v1';
type MenuItem = vscode.QuickPickItem & { profile?: Profile; action?: string };

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const home = os.homedir();
  const config = () => vscode.workspace.getConfiguration('claudeCode');
  const environment = () => config().get<EnvEntry[]>('environmentVariables', []);
  const directory = () => configuredDirectory(environment(), process.env.CLAUDE_CONFIG_DIR, home);
  const activeOverride = () => configuredOverride(environment(), process.env.CLAUDE_CONFIG_DIR);
  const list = durableProfiles(context.globalState, stateKey, path.join(home, '.claude-profiles', 'accounts.json'));
  const { read, save } = list;
  const selected = () => read().find(profile => profileOverride(profile, home) === activeOverride());
  const patch = async (id: string, values: Partial<Profile>) => {
    await save(read().map(profile => profile.id === id ? { ...profile, ...values } : profile));
  };
  // The current login stays Default. The original ~/.claude login and every profile folder on
  // disk are listed too, so accounts saved by an earlier install or extension ID come back.
  const original = path.join(home, '.claude');
  const found: FoundLogin[] = [{ id: 'default', name: 'Default', directory: directory(), configDirOverride: activeOverride(),
    email: await claudeEmail(activeOverride() === null ? path.join(home, '.claude.json') : path.join(directory(), '.claude.json')) }];
  if (await exists(original)) {
    found.push({ id: 'default', name: 'Original login', directory: original, configDirOverride: null,
      email: await claudeEmail(path.join(home, '.claude.json')) });
  }
  for (const folder of await discoverFolders(path.join(home, '.claude-profiles'),
    folder => exists(path.join(folder, '.claude.json')))) {
    found.push({ directory: folder, configDirOverride: folder, email: await claudeEmail(path.join(folder, '.claude.json')) });
  }
  await list.restore(found);
  // One person, one history: every account (including hidden or recovered ones) reads and writes the same chats.
  for (const folder of new Set([...read().map(profile => profile.directory), ...found.map(login => login.directory)])) {
    await shareHistory(folder, home).catch(() => { });
  }
  if (read().some(profile => profile.configDirOverride === undefined)) {
    await save(read().map(profile => ({ ...profile, configDirOverride: profileOverride(profile, home) })));
  }

  const limits = () => Object.fromEntries(Object.entries(context.globalState.get<Record<string, LimitInfo>>(limitsKey, {}))
    .filter(([, info]) => info.until > Date.now()));
  const limitNote = (profile?: Profile) => {
    const info = profile && limits()[profile.id];
    return info ? `Hit its ${info.label} · resets ${formatReset(info.until)}` : undefined;
  };
  const accounts = new Map<string, AccountStatus>();
  const probes = new Map<string, Promise<AccountStatus>>();
  const tabOwners = new WeakMap<vscode.Tab, { profileId: string; sessionId?: string }>();
  const status = vscode.window.createStatusBarItem('claudeProfiles.account', vscode.StatusBarAlignment.Right, 99);
  let switching = false;
  let disposed = false;
  status.name = 'Claude Accounts';
  const refresh = () => {
    if (disposed) { return; }
    const profile = selected();
    const report = profile ? accounts.get(profile.id) : undefined;
    const needsLogin = report && ['signed-out', 'expired'].includes(report.health);
    status.command = switching ? undefined : 'claudeProfiles.switch';
    status.text = `${switching ? '$(sync~spin)' : needsLogin ? '$(warning)' : limitNote(profile) ? '$(clock)' : '$(account)'} Claude: ${profile?.name ?? 'Custom'} $(chevron-down)`;
    status.tooltip = [profile?.email ?? 'Account identity has not been checked yet', limitNote(profile) ?? healthLabel(report),
      'Selected account for new or resumed chats. Earlier open chats keep their accounts.',
      'Click to switch, add, or manage accounts.'].join('\n');
    status.accessibilityInformation = { label: `Claude account ${profile?.name ?? 'Custom'}, ${healthLabel(report)}. Switch or manage accounts.` };
    status.show();
  };
  refresh();
  context.subscriptions.push(status, { dispose: () => { disposed = true; } });

  const currentFolder = () => {
    const editor = vscode.window.activeTextEditor;
    return (editor && vscode.workspace.getWorkspaceFolder(editor.document.uri)?.uri.fsPath)
      || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || home;
  };
  const activeTab = () => vscode.window.tabGroups.activeTabGroup.activeTab;
  const isClaudeTab = (tab?: vscode.Tab) => tab?.input instanceof vscode.TabInputWebview
    && tab.input.viewType.toLowerCase().includes('claude');
  const fromArg = (arg: unknown) => typeof arg === 'string' ? read().find(profile => profile.id === arg) : undefined;

  const resolveExecutable = async (): Promise<string> => {
    const executable = vscode.workspace.getConfiguration('claudeProfiles').get<string>('executablePath', 'claude');
    const found = await findExecutable(executable, home);
    if (found) { return found; }
    throw new Error('Claude Code CLI was not found. Install it or set Claude Profiles: Executable Path.');
  };

  const probe = (profile: Profile, force = false): Promise<AccountStatus> => {
    const cached = accounts.get(profile.id);
    if (!force && cached && Date.now() - cached.checkedAt < 60000) { return Promise.resolve(cached); }
    const existing = probes.get(profile.id);
    if (existing) { return existing; }
    const promise = (async () => {
      let report: AccountStatus;
      try { report = await accountStatus(await resolveExecutable(), profileOverride(profile, home)); }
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
  const pickProfile = async (title: string, profiles = read(), placeHolder?: string) => {
    const result = await vscode.window.showQuickPick(profileItems(profiles), { title, placeHolder, matchOnDetail: true });
    return result?.profile;
  };

  const warnOverrides = async () => {
    const overrides = credentialOverrides(environment(), process.env);
    if (overrides.length) {
      void vscode.window.showWarningMessage(`Claude authentication overrides may take priority over this account: ${overrides.join(', ')}.`);
    }
  };
  const reconnect = async (profile: Profile): Promise<boolean> => {
    const executable = await resolveExecutable();
    await warnOverrides();
    const controller = new AbortController();
    const lifetime = { dispose: () => controller.abort() };
    context.subscriptions.push(lifetime);
    try {
      await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification,
        title: `Sign in to ${profile.name} in your browser`, cancellable: true }, async (_progress, token) => {
        const cancel = token.onCancellationRequested(() => controller.abort());
        try {
          if (token.isCancellationRequested) { controller.abort(); return; }
          await signIn(executable, profileOverride(profile, home), controller.signal);
        } finally { cancel.dispose(); }
      });
      if (controller.signal.aborted) { return false; }
      const report = await probe(profile, true);
      if (['signed-out', 'expired'].includes(report.health)) {
        throw new Error('Claude did not save the sign-in. Try Reconnect again to finish signing in.');
      }
      return true;
    } finally {
      const index = context.subscriptions.indexOf(lifetime);
      if (index >= 0) { context.subscriptions.splice(index, 1); }
    }
  };
  const ensureLogin = async (profile: Profile) => {
    const report = await probe(profile);
    return ['signed-out', 'expired'].includes(report.health) ? reconnect(profile) : true;
  };

  const history = async (profile: Profile) => listSessions(profileOverride(profile, home), currentFolder());
  const remember = async (profile: Profile, session: SessionInfo) => {
    await patch(profile.id, { lastSession: { id: session.id, cwd: session.cwd, title: session.title, seenAt: Date.now() } });
  };
  const findCurrentChat = async (): Promise<{ profile: Profile; session: SessionInfo } | undefined> => {
    const tab = activeTab();
    if (!isClaudeTab(tab) || !tab) { return; }
    const owner = tabOwners.get(tab);
    const candidates = owner ? read().filter(profile => profile.id === owner.profileId) : read();
    const matches: { profile: Profile; session: SessionInfo }[] = [];
    for (const profile of candidates) {
      const sessions = await history(profile).catch(() => []);
      for (const session of sessions) {
        if ((owner?.sessionId && session.id === owner.sessionId)
          || (!owner?.sessionId && session.title === tab.label)) { matches.push({ profile, session }); }
      }
    }
    // History is shared, so the same chat is listed under every account: count it once.
    const unique = matches.filter((match, index) => matches.findIndex(other => other.session.id === match.session.id) === index);
    return unique.length === 1 ? unique[0] : undefined;
  };
  const rememberCurrentChat = async () => {
    const current = await findCurrentChat();
    if (current) { await remember(current.profile, current.session); }
  };

  const openClaude = async (profile: Profile, session?: SessionInfo, prompt?: string) => {
    await vscode.commands.executeCommand('claude-vscode.editor.open', session?.id, prompt);
    const tab = activeTab();
    if (isClaudeTab(tab) && tab) { tabOwners.set(tab, { profileId: profile.id, sessionId: session?.id }); }
    if (session) { await remember(profile, session); }
  };
  const usePanel = async (profile: Profile, requestedSession?: SessionInfo, prompt?: string) => {
    if (switching) { return; }
    const official = vscode.extensions.getExtension('anthropic.claude-code');
    if (!official) { throw new Error('Install the official Claude Code extension to switch panel accounts.'); }
    switching = true;
    refresh();
    try {
      const current = await findCurrentChat();
      if (current) { await remember(current.profile, current.session); }
      if (!await ensureLogin(profile)) { return; }
      await official.activate();
      await fs.mkdir(profile.directory, { recursive: true, mode: 0o700 });
      await warnOverrides();
      const previous = selected();
      await config().update('environmentVariables', withProfileEnvironment(environment(), profileOverride(profile, home)), vscode.ConfigurationTarget.Global);
      if (previous && previous.id !== profile.id) { await context.globalState.update(previousKey, previous.id); }
      refresh();
      const fresh = requestedSession !== undefined || prompt !== undefined;
      const sessions = fresh ? [] : await history(profile).catch(() => []);
      const saved = read().find(item => item.id === profile.id)?.lastSession;
      const remembered = sessions.find(session => session.id === saved?.id);
      const latest = sessions[0];
      // Switching accounts continues the chat you are in; every account can read it.
      const session = fresh ? requestedSession : current?.session ?? (remembered && (saved?.seenAt ?? 0) >= (latest?.modified ?? 0) ? remembered : latest);
      if (supportsLiveRefresh(official.packageJSON.version ?? '')) {
        await delay(1250);
        try {
          await openClaude(profile, session, prompt);
          vscode.window.setStatusBarMessage(`${session ? 'Resumed' : 'Opened'} Claude chat: ${profile.name}. Earlier open chats keep their accounts.`, 5000);
          return;
        } catch {
          const choice = await vscode.window.showWarningMessage(`Selected ${profile.name}, but Claude could not open its chat.`, 'Reload Window');
          if (choice) { await vscode.commands.executeCommand('workbench.action.reloadWindow'); }
          return;
        }
      }
      const choice = await vscode.window.showInformationMessage(`Reload to use ${profile.name}. Update Claude Code for switching without a reload.`, 'Reload Window');
      if (choice) { await vscode.commands.executeCommand('workbench.action.reloadWindow'); }
    } finally { switching = false; refresh(); }
  };

  const terminal = async (profile: Profile) => {
    await fs.mkdir(profile.directory, { recursive: true, mode: 0o700 });
    const executable = await resolveExecutable();
    await warnOverrides();
    vscode.window.createTerminal({ name: `Claude · ${profile.name}`, shellPath: executable, shellArgs: [],
      cwd: currentFolder(), env: { CLAUDE_CONFIG_DIR: profileOverride(profile, home) }, strictEnv: false }).show();
  };
  const register = (command: string, action: (arg?: unknown) => Promise<void>) => {
    context.subscriptions.push(vscode.commands.registerCommand(command, async (arg?: unknown) => {
      try { await action(arg); }
      catch (error) { void vscode.window.showErrorMessage(`Claude Accounts: ${error instanceof Error ? error.message : String(error)}`); }
    }));
  };

  const addAccount = async (useExisting = false) => {
    const name = await vscode.window.showInputBox({ title: 'Add Claude account',
      prompt: useExisting ? 'Name this saved account' : 'Name this account, then sign in in your browser',
      placeHolder: 'e.g. Work or Personal', validateInput: value => validateName(value, read()), ignoreFocusOut: true });
    if (!name) { return; }
    if (!useExisting) { await resolveExecutable(); }
    const id = randomUUID();
    let target: string;
    if (useExisting) {
      const folders = await vscode.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true,
        canSelectMany: false, openLabel: 'Use login directory' });
      if (!folders?.[0]) { return; }
      target = await fs.realpath(folders[0].fsPath);
    } else {
      target = path.join(home, '.claude-profiles', id);
      await fs.mkdir(target, { recursive: true, mode: 0o700 });
    }
    for (const existing of read()) {
      const canonical = await fs.realpath(existing.directory).catch(() => existing.directory);
      if (canonical === target) { throw new Error(`This folder is already used by ${existing.name}.`); }
    }
    const invalid = validateName(name, read());
    if (invalid) { throw new Error(invalid); }
    const profile: Profile = { id, name: name.trim(), directory: target, configDirOverride: target };
    await shareHistory(target, home).catch(() => { });
    list.unhide(target);
    await save([...read(), profile]);
    refresh();
    if (useExisting) { await probe(profile, true); return; }
    if (!await reconnect(profile)) { return; }
    if (vscode.extensions.getExtension('anthropic.claude-code')) { await usePanel(read().find(item => item.id === id) ?? profile); }
  };

  const removeProfile = async (profile: Profile) => {
    if (profile.id === 'default') { throw new Error('The original Default account can be renamed, but its entry is kept for recovery.'); }
    if (profile.id === selected()?.id) { throw new Error('Switch to another account before removing this one.'); }
    list.hide(profile.directory);
    await save(read().filter(item => item.id !== profile.id));
    accounts.delete(profile.id);
    refresh();
    vscode.window.setStatusBarMessage(`Removed ${profile.name} from the list. Its login and chats remain on disk.`, 5000);
  };
  const manageAccounts = async () => {
    while (true) {
      const profile = await pickProfile('Manage Claude accounts');
      if (!profile) { return; }
      const action = await vscode.window.showQuickPick([
        { label: 'Rename', action: 'rename' }, { label: 'Reconnect', action: 'reconnect' },
        { label: 'Move Up', action: 'up' }, { label: 'Move Down', action: 'down' },
        ...(profile.id === 'default' ? [] : [{ label: 'Remove from List', action: 'remove', description: 'Keeps login files and chats' }])
      ], { title: profile.name });
      if (!action) { continue; }
      if (action.action === 'rename') {
        const name = await vscode.window.showInputBox({ title: 'Rename account', value: profile.name,
          validateInput: value => validateName(value, read().filter(item => item.id !== profile.id)) });
        if (name) {
          const invalid = validateName(name, read().filter(item => item.id !== profile.id));
          if (invalid) { throw new Error(invalid); }
          await patch(profile.id, { name: name.trim() });
        }
      } else if (action.action === 'reconnect') {
        if (await reconnect(profile) && profile.id === selected()?.id) { await usePanel(profile); }
        return;
      } else if (action.action === 'remove') { await removeProfile(profile); }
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

  register('claudeProfiles.add', () => addAccount());
  register('claudeProfiles.import', () => addAccount(true));
  register('claudeProfiles.manage', manageAccounts);
  register('claudeProfiles.reload', async () => { await vscode.commands.executeCommand('workbench.action.reloadWindow'); });
  register('claudeProfiles.health', async () => { await refreshAccounts(true); });
  register('claudeProfiles.reconnect', async arg => {
    const profile = fromArg(arg) ?? await pickProfile('Reconnect a Claude account');
    if (profile && await reconnect(profile) && profile.id === selected()?.id) { await usePanel(profile); }
  });
  register('claudeProfiles.previous', async () => {
    const previousId = context.globalState.get<string>(previousKey);
    const profile = read().find(item => item.id === previousId && item.id !== selected()?.id)
      ?? read().find(item => item.id !== selected()?.id);
    if (!profile) { void vscode.window.showInformationMessage('Add another Claude account first.'); return; }
    await usePanel(profile);
  });
  register('claudeProfiles.terminal', async arg => {
    const profile = fromArg(arg) ?? await pickProfile('Open a Claude terminal');
    if (profile) { await terminal(profile); }
  });
  register('claudeProfiles.remove', async arg => {
    const profile = fromArg(arg) ?? await pickProfile('Remove account from list', read().filter(item => item.id !== 'default'));
    if (profile) { await removeProfile(profile); }
  });
  register('claudeProfiles.usage', async () => {
    const official = vscode.extensions.getExtension('anthropic.claude-code');
    if (!official) { throw new Error('Install the official Claude Code extension to view account usage.'); }
    await official.activate();
    const profile = selected();
    if (profile) { await openClaude(profile, undefined, '/usage'); }
    vscode.window.setStatusBarMessage('Press Enter in Claude to show Account & usage.', 5000);
  });

  register('claudeProfiles.continue', async arg => {
    const input = arg && typeof arg === 'object' ? arg as Record<string, unknown> : {};
    const all: { profile: Profile; session: SessionInfo }[] = [];
    let source = input.sourceProfileId && input.sessionId ? undefined : await findCurrentChat();
    if (!source) {
      for (const profile of read()) {
        for (const session of await history(profile).catch(() => [])) { all.push({ profile, session }); }
      }
      source = all.find(item => item.profile.id === input.sourceProfileId && item.session.id === input.sessionId);
      if (!source) {
        const choice = await vscode.window.showQuickPick(all.sort((a, b) => b.session.modified - a.session.modified).map(item => ({
          label: item.session.title, description: item.profile.name, detail: item.profile.email, source: item
        })), { title: 'Choose a chat to continue with another account', matchOnDescription: true });
        source = choice?.source;
      }
    }
    if (!source) { void vscode.window.showInformationMessage('No saved chat was selected. Finish a Claude reply first, then try again.'); return; }
    const candidates = read().filter(profile => profile.id !== source!.profile.id);
    if (!candidates.length) { void vscode.window.showInformationMessage('Add another Claude account first.'); return; }
    const target = candidates.find(profile => profile.id === input.targetProfileId)
      ?? await pickProfile(`Continue “${source.session.title}” with which account?`, candidates,
        'Copies the saved conversation to this account. The original stays intact.');
    if (!target || !await ensureLogin(target)) { return; }
    const forked = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification,
      title: `Continuing chat with ${target.name}` }, () => continueSession(profileOverride(source!.profile, home), source!.session, target.directory));
    await usePanel(target, { ...forked, modified: Date.now() });
  });

  register('claudeProfiles.switch', async arg => {
    const direct = fromArg(arg);
    if (direct) { await usePanel(direct); return; }
    await refreshAccounts();
    const current = selected();
    const needsLogin = current && ['signed-out', 'expired', 'expiring'].includes(accounts.get(current.id)?.health ?? '');
    const items: MenuItem[] = [...profileItems(read()),
      { label: '$(add) Add Account…', action: 'claudeProfiles.add' },
      ...(needsLogin ? [{ label: '$(refresh) Reconnect Selected Account', action: 'claudeProfiles.reconnectCurrent' }] : []),
      { label: 'Continue Chat with Another Account…', action: 'claudeProfiles.continue' },
      { label: 'Usage…', description: 'Opens /usage in Claude; press Enter', action: 'claudeProfiles.usage' },
      { label: 'Manage Accounts…', action: 'claudeProfiles.manage' }];
    const choice = await vscode.window.showQuickPick(items, { title: 'Claude accounts', matchOnDetail: true });
    if (choice?.profile) { await usePanel(choice.profile); }
    else if (choice?.action === 'claudeProfiles.reconnectCurrent') {
      if (current && await reconnect(current)) { await usePanel(current); }
    } else if (choice?.action) { await vscode.commands.executeCommand(choice.action); }
  });

  // Auto switch: watch the selected account's saved chats for a usage-limit entry.
  const watchStarted = Date.now();
  const handled = new Set<string>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  let watcher: FSWatcher | undefined;
  const onLimit = async (profile: Profile, sessionId: string, cwd: string | undefined, info: LimitInfo) => {
    await context.globalState.update(limitsKey, { ...limits(), [profile.id]: info });
    refresh();
    if (switching || profile.id !== selected()?.id) { return; }
    const target = nextAvailable(read(), profile.id, item => accounts.get(item.id), limits());
    const title = `${profile.name} hit its ${info.label} (resets ${formatReset(info.until)}).`;
    if (!target) {
      void vscode.window.showWarningMessage(`${title} Every other Claude account is also at its limit or signed out.`);
      return;
    }
    if (!await confirmSwitch(title, profile.name, target.name) || !await ensureLogin(target)) { return; }
    const known = (await history(profile).catch(() => [])).find(session => session.id === sessionId);
    const source: SessionInfo = known ?? { id: sessionId, title: 'Continued conversation', cwd: cwd || currentFolder(), modified: Date.now() };
    const copy = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification,
      title: `Moving this chat to ${target.name}` }, () => resumeAfterLimit(profileOverride(profile, home), source, target.directory));
    await usePanel(target, copy.id ? { id: copy.id, title: copy.title, cwd: copy.cwd, modified: Date.now() } : undefined, copy.prompt);
    vscode.window.setStatusBarMessage(`${profile.name} hit its limit. Continued on ${target.name}: press Enter to resend your message.`, 8000);
  };
  const inspect = async (profile: Profile, file: string) => {
    for (const entry of (await readTail(file).catch(() => [])).slice(-8) as Record<string, any>[]) {
      const info = claudeLimit(entry);
      if (!info || handled.has(info.key)) { continue; }
      handled.add(info.key);
      if (Date.parse(entry.timestamp) >= watchStarted - 5000) {
        await onLimit(profile, path.basename(file, '.jsonl'), typeof entry.cwd === 'string' ? entry.cwd : undefined, info)
          .catch(error => vscode.window.showErrorMessage(`Claude Accounts: ${error instanceof Error ? error.message : String(error)}`));
      }
    }
  };
  const watchLimits = () => {
    watcher?.close();
    watcher = undefined;
    const profile = selected();
    if (!profile) { return; }
    const root = path.join(profile.directory, 'projects');
    try {
      watcher = watch(root, { recursive: true }, (_event, name) => {
        // Main chats only: <project>/<session>.jsonl, not subagent transcripts.
        if (!name || !String(name).endsWith('.jsonl') || String(name).split(/[\\/]/).length !== 2) { return; }
        const file = path.join(root, String(name));
        clearTimeout(timers.get(file));
        timers.set(file, setTimeout(() => { timers.delete(file); void inspect(profile, file); }, 400));
      });
      watcher.on('error', () => { watcher?.close(); watcher = undefined; });
    } catch { /* No chats saved yet for this account. */ }
  };
  watchLimits();
  context.subscriptions.push({ dispose: () => { watcher?.close(); timers.forEach(clearTimeout); } });

  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => {
    if (event.affectsConfiguration('claudeCode.environmentVariables')) {
      watchLimits();
      refresh();
      const profile = selected();
      if (profile) { void probe(profile).catch(() => {}); }
    }
  }));
  let tabTimer: ReturnType<typeof setTimeout> | undefined;
  context.subscriptions.push(vscode.window.tabGroups.onDidChangeTabs(() => {
    if (tabTimer) { clearTimeout(tabTimer); }
    tabTimer = setTimeout(() => { if (!switching) { void rememberCurrentChat().catch(() => {}); } }, 500);
  }), { dispose: () => { if (tabTimer) { clearTimeout(tabTimer); } } });
  const interval = setInterval(() => { const profile = selected(); if (profile) { void probe(profile, true).catch(() => {}); } }, 300000);
  context.subscriptions.push({ dispose: () => clearInterval(interval) });
  const initial = selected();
  if (initial) { void probe(initial).catch(() => {}); }
  await activateCodex(context);
}
