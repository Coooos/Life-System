import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { stableToolNames } from './tool-contract.js';
import { Engine } from '../src/domain.js';

const require = createRequire(import.meta.url);
const { LifeDb } = require('../../db/index.js');
const { ALL_KEYS } = require('../../db/schema.js');
const { createServer } = require('../../server.js');

test('real SDK stdio: tool list, read, write through the local HTTP API, and error results', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'life-system-mcp-'));
  const db = new LifeDb(join(dir, 'fixture.db')).open();
  const server = createServer({ root: dir, db, dbKeys: ALL_KEYS });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  const client = new Client({ name: 'life-system-test', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../src/index.js', import.meta.url))],
    env: { ...process.env, LIFE_SYSTEM_BASE_URL: `http://127.0.0.1:${port}`, LIFE_SYSTEM_MCP_TIMEOUT_MS: '5000' },
    stderr: 'pipe'
  });

  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), stableToolNames);
    for (const tool of tools) assert.equal(tool.inputSchema.type, 'object', tool.name);

    const query = tools.find((t) => t.name === 'life_query');
    assert.equal(query.annotations.readOnlyHint, true);
    for (const type of ['overview', 'tasks', 'transactions', 'points']) {
      assert.ok(query.inputSchema.properties.type.enum.includes(type), type);
    }

    const overview = await client.callTool({ name: 'life_query', arguments: { type: 'overview' } });
    assert.equal(overview.isError, undefined, JSON.stringify(overview));
    assert.equal(overview.structuredContent.data.today, Engine.today());

    const created = await client.callTool({ name: 'life_create_task', arguments: { title: 'MCP 端到端任务', priority: 'high' } });
    assert.equal(created.isError, undefined, JSON.stringify(created));
    assert.equal(created.structuredContent.data.title, 'MCP 端到端任务');
    assert.equal(db.all().tasks.length, 1);
    assert.equal(db.all().tasks[0].source, 'mcp');

    const list = await client.callTool({ name: 'life_query', arguments: { type: 'tasks' } });
    assert.ok(list.structuredContent.data.items.some((t) => t.title === 'MCP 端到端任务'));

    const invalid = await client.callTool({ name: 'life_query', arguments: { type: 'overview', limit: 3 } });
    assert.equal(invalid.isError, true);
    assert.equal(JSON.parse(invalid.content[0].text).error.code, 'validation_error');

    const missing = await client.callTool({ name: 'life_checkin_habit', arguments: { habit_id: 'nope' } });
    assert.equal(missing.isError, true);
    assert.equal(JSON.parse(missing.content[0].text).error.code, 'not_found');
  } finally {
    await client.close();
    await new Promise((resolve) => server.close(resolve));
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});