import * as vscode from 'vscode';

export type AutoSwitchMode = 'off' | 'ask' | 'auto';

export function autoSwitchMode(): AutoSwitchMode {
  const value = vscode.workspace.getConfiguration('claudeProfiles').get<string>('autoSwitch', 'ask');
  return value === 'off' || value === 'auto' ? value : 'ask';
}

// Asks before moving to another account. The "switch automatically" option starts ticked;
// keeping it ticked turns on automatic switching for later limits.
export async function confirmSwitch(title: string, from: string, to: string): Promise<boolean> {
  const mode = autoSwitchMode();
  if (mode === 'off') { return false; }
  if (mode === 'auto') { return true; }
  const picker = vscode.window.createQuickPick<vscode.QuickPickItem>();
  const always = { label: 'Switch automatically from now on', description: 'Untick to be asked each time' };
  picker.title = title;
  picker.placeholder = `Press Enter to continue on ${to}. Press Escape to stay on ${from}.`;
  picker.canSelectMany = true;
  picker.ignoreFocusOut = true;
  picker.items = [always];
  picker.selectedItems = [always];
  const answer = await new Promise<{ auto: boolean } | undefined>(resolve => {
    picker.onDidAccept(() => { resolve({ auto: picker.selectedItems.length > 0 }); picker.hide(); });
    picker.onDidHide(() => resolve(undefined));
    picker.show();
  });
  picker.dispose();
  if (!answer) { return false; }
  if (answer.auto) {
    await vscode.workspace.getConfiguration('claudeProfiles').update('autoSwitch', 'auto', vscode.ConfigurationTarget.Global);
  }
  return true;
}
