import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const execFileAsync = promisify(execFile);
const indexPath = fileURLToPath(new URL('../src/index.js', import.meta.url));
const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

test('--version / -v print package version and exit 0 without env vars', async () => {
  for (const flag of ['--version', '-v']) {
    const { stdout, stderr } = await execFileAsync(process.execPath, [indexPath, flag], { env: {} });
    assert.equal(stdout.trim(), packageJson.version);
    assert.equal(stderr, '');
  }
});

test('--help / -h print usage with env names and exit 0 without env vars', async () => {
  for (const flag of ['--help', '-h']) {
    const { stdout, stderr } = await execFileAsync(process.execPath, [indexPath, flag], { env: {} });
    assert.match(stdout, /Usage:/);
    assert.match(stdout, /--version/);
    assert.match(stdout, /--help/);
    assert.match(stdout, /LIFE_SYSTEM_BASE_URL/);
    assert.match(stdout, /LIFE_SYSTEM_MCP_TIMEOUT_MS/);
    assert.equal(stderr, '');
  }
});

test('bad LIFE_SYSTEM_BASE_URL fails fast with a readable message on stderr', async () => {
  const result = await execFileAsync(process.execPath, [indexPath], {
    env: { LIFE_SYSTEM_BASE_URL: 'http://example.com:8848' }
  }).then(() => null, (error) => error);
  assert.ok(result, 'process should exit non-zero');
  assert.equal(result.code, 1);
  assert.match(result.stderr, /LIFE_SYSTEM_BASE_URL/);
  assert.equal(result.stdout, '');
});