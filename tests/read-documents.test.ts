import { mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { ReadDocumentsTool } from '../src/tools/read-documents.js';
import { ToolRegistry } from '../src/tools/tool-registry.js';

describe('read_documents', () => {
  async function createFixture() {
    const directory = await mkdtemp(join(tmpdir(), 'knowledge-agent-'));
    const root = join(directory, 'knowledge');
    await mkdir(root);
    await writeFile(join(root, 'guide.md'), 'safe document', 'utf8');
    await writeFile(join(directory, 'secret.txt'), 'outside document', 'utf8');
    return { directory, root, tool: new ReadDocumentsTool(root) };
  }

  it('reads an allowed document and never exposes an absolute source', async () => {
    const fixture = await createFixture();
    const result = await fixture.tool.execute({
      name: 'read_documents',
      arguments: { path: 'guide.md' },
    });

    expect(result).toEqual({
      success: true,
      output: { documents: [{ path: 'guide.md', content: 'safe document' }] },
    });
    expect(JSON.stringify(result)).not.toContain(resolve(fixture.root));
  });

  it.each([
    ['../secret.txt', 'traversal'],
    [resolve('outside.txt'), 'absolute path'],
    ['guide.js', 'extension'],
  ])('rejects %s (%s)', async (path) => {
    const fixture = await createFixture();
    const result = await fixture.tool.execute({
      name: 'read_documents',
      arguments: { path },
    });
    expect(result.success).toBe(false);
  });

  it('rejects a symlink that points outside knowledge', async () => {
    const fixture = await createFixture();
    try {
      await symlink(
        join(fixture.directory, 'secret.txt'),
        join(fixture.root, 'link.txt'),
      );
    } catch {
      return;
    }

    const result = await fixture.tool.execute({
      name: 'read_documents',
      arguments: { path: 'link.txt' },
    });
    expect(result.success).toBe(false);
  });

  it('keeps the registry closed to unknown tools', async () => {
    const fixture = await createFixture();
    const registry = new ToolRegistry(fixture.tool);
    const result = await registry.execute({
      name: 'run_command',
      arguments: { command: 'touch forbidden' },
    });
    expect(result).toEqual({ success: false, error: 'tool not allowed' });
  });
});
