// Run in a separate process so SDK configuration never changes the extension host's environment.
import { listSessions, forkSession } from '@anthropic-ai/claude-agent-sdk';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean = value => typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 200) : '';
const configDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');

async function findTranscript(id) {
  if (!uuid.test(id)) { throw new Error('Invalid conversation ID.'); }
  const root = await fs.realpath(path.join(configDir, 'projects'));
  for (const folder of await fs.readdir(root, { withFileTypes: true })) {
    if (!folder.isDirectory()) { continue; }
    const candidate = path.join(root, folder.name, `${id}.jsonl`);
    try {
      const real = await fs.realpath(candidate);
      if (!real.startsWith(root + path.sep)) { continue; }
      const stat = await fs.stat(real);
      if (stat.isFile()) { return { file: real, stat }; }
    } catch { /* Check the next project. */ }
  }
  throw new Error('This conversation is no longer available on disk.');
}

async function run(input) {
  if (input.action === 'list') {
    const result = await listSessions({ dir: input.cwd, limit: 60, includeWorktrees: false });
    return result.filter(session => uuid.test(session.sessionId)).map(session => ({
      id: session.sessionId, title: clean(session.summary) || 'Untitled conversation',
      cwd: session.cwd || input.cwd, modified: session.lastModified
    }));
  }
  if (!['fork', 'after-limit'].includes(input.action) || !path.isAbsolute(input.targetDirectory || '')) { throw new Error('Invalid session request.'); }
  const source = input.source;
  const located = await findTranscript(source.id);
  if (located.stat.size > 100 * 1024 * 1024) { throw new Error('This conversation is too large to copy automatically.'); }
  const text = await fs.readFile(located.file, 'utf8');
  if (!text.endsWith('\n')) { throw new Error('Claude is still saving this chat. Wait for the current turn to finish and try again.'); }
  let entries;
  try { entries = text.split('\n').filter(Boolean).map(line => JSON.parse(line)); }
  catch { throw new Error('This conversation contains an incomplete saved message. Finish the current turn and try again.'); }
  const messages = entries.filter(entry => !entry.isSidechain && ['user', 'assistant'].includes(entry.type));
  let last = messages.at(-1);
  let prompt;
  if (input.action === 'after-limit') {
    // Copy up to just before the request that hit the limit, and hand that request back.
    const visible = messages.filter(entry => !entry.isMeta);
    const index = visible.findLastIndex(entry => entry.isApiErrorMessage && entry.error === 'rate_limit');
    const failed = visible[index - 1];
    if (index < 1 || failed?.type !== 'user') { throw new Error('Could not find the message that hit the limit.'); }
    const content = failed.message?.content;
    const resumed = Array.isArray(content) && content.some(block => block?.type === 'tool_result');
    prompt = resumed ? 'Continue from where you left off.'
      : typeof content === 'string' ? content
        : Array.isArray(content) ? content.filter(block => block?.type === 'text').map(block => block.text).join('\n') : '';
    last = resumed ? failed : visible[index - 2];
    if (!last) { return { id: null, title: clean(source.title), cwd: source.cwd, prompt }; }
  } else if (!last || last.type !== 'assistant' || !['end_turn', 'stop_sequence'].includes(last.message?.stop_reason)) {
    throw new Error('Wait for Claude to finish its reply before continuing this chat with another account.');
  }
  const after = await fs.stat(located.file);
  if (after.size !== located.stat.size || after.mtimeMs !== located.stat.mtimeMs) {
    throw new Error('This chat changed while it was being read. Wait for the current turn to finish and try again.');
  }
  const targetProject = path.join(input.targetDirectory, 'projects', path.basename(path.dirname(located.file)));
  await fs.mkdir(targetProject, { recursive: true, mode: 0o700 });
  const title = clean(source.title) || 'Continued conversation';
  const result = await forkSession(source.id, {
    dir: source.cwd, title, upToMessageId: last.uuid,
    sessionStore: {
      load: async key => key.sessionId === source.id ? entries : undefined,
      append: async (key, forkedEntries) => {
        if (!uuid.test(key.sessionId) || key.sessionId === source.id) { throw new Error('Could not create an independent conversation.'); }
        const output = path.join(targetProject, `${key.sessionId}.jsonl`);
        // The SDK rewrites the session and message IDs. Publish the complete copy atomically.
        const temp = output + '.pending';
        try {
          await fs.writeFile(temp, forkedEntries.map(entry => JSON.stringify(entry)).join('\n') + '\n', { flag: 'wx', mode: 0o600 });
          await fs.link(temp, output);
        } finally { await fs.unlink(temp).catch(() => {}); }
      }
    }
  });
  return { id: result.sessionId, title, cwd: source.cwd, prompt };
}

let data = '';
for await (const chunk of process.stdin) { data += chunk; if (data.length > 65536) { throw new Error('Session request too large.'); } }
try { process.stdout.write(JSON.stringify({ ok: true, value: await run(JSON.parse(data)) })); }
catch (error) { process.stdout.write(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : 'Could not open the conversation.' })); }
