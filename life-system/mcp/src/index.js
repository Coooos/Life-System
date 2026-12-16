#!/usr/bin/env node
/* index.js — life-system MCP Server 入口（stdio）。
 * 启动：在 mcp/ 里 npm start（等价于 node --env-file-if-exists=.env src/index.js）。
 * 前置：先在 life-system 目录启动生活系统服务（node server.js，或双击 启动生活系统.bat）。 */
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { createClient } from './client.js';
import { toolDefinitions, executeTool } from './tools.js';

const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const version = packageJson.version || '0.0.0';

const USAGE = `Life System MCP Server ${version}

Usage:
  node src/index.js            启动 stdio MCP server（由 MCP 客户端拉起）
  node src/index.js --version  输出版本号
  node src/index.js --help     输出本说明

Environment:
  LIFE_SYSTEM_BASE_URL       生活系统服务地址，默认 http://127.0.0.1:8848（只接受本机回环地址）
  LIFE_SYSTEM_MCP_TIMEOUT_MS 请求超时毫秒数，100–120000，默认 10000

前置：先在 life-system 目录启动生活系统服务（node server.js，或双击 启动生活系统.bat）。
`;

const argv = process.argv.slice(2);
if (argv.includes('--version') || argv.includes('-v')) {
  process.stdout.write(`${version}\n`);
  process.exit(0);
}
if (argv.includes('--help') || argv.includes('-h')) {
  process.stdout.write(USAGE);
  process.exit(0);
}

try {
  const client = createClient();
  const server = new McpServer({ name: 'life-system', version });
  for (const definition of toolDefinitions(client)) {
    const inputSchema = definition.schema instanceof z.ZodEffects ? definition.schema.innerType() : definition.schema;
    server.registerTool(definition.name, {
      description: definition.description,
      inputSchema,
      outputSchema: z.object({ data: z.unknown() }),
      annotations: definition.annotations
    }, (toolArgs) => executeTool(definition, toolArgs));
  }
  await server.connect(new StdioServerTransport());
} catch (error) {
  const message = error && error.message ? error.message : '未知错误';
  process.stderr.write(`Life System MCP 启动失败：${message}\n`);
  process.exitCode = 1;
}