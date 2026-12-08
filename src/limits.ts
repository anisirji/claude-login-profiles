import { promises as fs } from 'node:fs';
import { Profile } from './profiles';
import { AccountStatus } from './accounts';

export interface LimitInfo { until: number; label: string; key: string }
const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// Reads "resets 8:20pm" or "resets Dec 7 at 3:30am" as local time.
export function parseResetTime(text: string, now = Date.now()): number | undefined {
  const match = /resets\s+(?:([a-z]{3})[a-z]*\s+(\d{1,2})(?:,?\s*\d{4})?\s+at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i.exec(text);
  if (!match) { return undefined; }
  const [, month, day, hour, minute, half] = match;
  const at = new Date(now);
  at.setHours((Number(hour) % 12) + (half.toLowerCase() === 'pm' ? 12 : 0), Number(minute ?? 0), 0, 0);
  if (month) {
    const index = months.indexOf(month.toLowerCase());
    if (index < 0) { return undefined; }
    at.setMonth(index, Number(day));
    if (at.getTime() < now - 86400000) { at.setFullYear(at.getFullYear() + 1); }
  } else if (at.getTime() <= now) { at.setDate(at.getDate() + 1); }
  return at.getTime();
}

// Claude records a synthetic assistant entry such as
// "You've hit your weekly limit · resets Dec 7 at 3:30am (Asia/Calcutta)".
export function claudeLimit(entry: unknown, now = Date.now()): LimitInfo | undefined {
  const data = entry as Record<string, any> | null;
  if (!data || data.type !== 'assistant' || data.isApiErrorMessage !== true || data.error !== 'rate_limit') { return undefined; }
  const content = data.message?.content;
  const text = typeof content === 'string' ? content
    : Array.isArray(content) ? content.map((block: any) => typeof block?.text === 'string' ? block.text : '').join(' ') : '';
  const kind = /your ([\w-]+(?: [\w-]+)?) limit/i.exec(text)?.[1] ?? 'usage';
  const fallback = now + (/week/i.test(kind) ? 7 * 86400000 : 5 * 3600000);
  const until = parseResetTime(text, now) ?? fallback;
  return { until, label: `${kind} limit`, key: String(data.uuid ?? data.timestamp ?? until) };
}

// Codex records rate_limits on token_count events; the busiest window decides.
export function codexLimit(entry: unknown, threshold: number): LimitInfo | undefined {
  const limits = (entry as Record<string, any> | null)?.payload?.rate_limits;
  if (!limits || typeof limits !== 'object') { return undefined; }
  const windows = [limits.primary, limits.secondary].filter(item => item && typeof item.used_percent === 'number');
  const worst = windows.sort((a, b) => b.used_percent - a.used_percent)[0];
  if (!worst || worst.used_percent < threshold || typeof worst.resets_at !== 'number') { return undefined; }
  const minutes = Number(worst.window_minutes);
  const label = minutes >= 10080 ? 'weekly limit' : minutes ? `${Math.round(minutes / 60)}-hour limit` : 'usage limit';
  return { until: worst.resets_at * 1000, label: `${Math.round(worst.used_percent)}% of its ${label}`, key: `codex:${worst.resets_at}` };
}

export function nextAvailable(profiles: Profile[], currentId: string, health: (profile: Profile) => AccountStatus | undefined,
  limits: Record<string, LimitInfo>, now = Date.now()): Profile | undefined {
  const start = profiles.findIndex(profile => profile.id === currentId);
  const ordered = [...profiles.slice(start + 1), ...profiles.slice(0, Math.max(start, 0))];
  return ordered.find(profile => profile.id !== currentId && (limits[profile.id]?.until ?? 0) <= now
    && !['signed-out', 'expired'].includes(health(profile)?.health ?? ''));
}

export function formatReset(until: number, now = Date.now()): string {
  const date = new Date(until);
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return new Date(now).toDateString() === date.toDateString() ? time
    : `${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${time}`;
}

// Parses the complete lines at the end of a growing JSONL file.
export async function readTail(file: string, bytes = 65536): Promise<unknown[]> {
  const handle = await fs.open(file, 'r');
  try {
    const { size } = await handle.stat();
    const start = Math.max(0, size - bytes);
    const buffer = Buffer.alloc(size - start);
    await handle.read(buffer, 0, buffer.length, start);
    const lines = buffer.toString('utf8').split('\n');
    if (start > 0) { lines.shift(); }
    return lines.flatMap(line => { try { return line.trim() ? [JSON.parse(line)] : []; } catch { return []; } });
  } finally { await handle.close(); }
}
