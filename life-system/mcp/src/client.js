/* client.js — 生活系统本机 HTTP API 客户端。
 * 只做三件事：校验配置（只允许本机回环地址）、发请求（超时 + 只认 JSON + 不跟随重定向）、
 * 把 /api/health 与 /api/db/* 包成 getCollection / saveCollection / getAll。 */

export class LifeSystemError extends Error {
  constructor(code, message, status = 0) {
    super(message);
    this.name = 'LifeSystemError';
    this.code = code;
    this.status = status;
  }
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const PATH_WHITELIST = /^\/api\/(?:health|db\/(?:all|[A-Za-z]+))$/;
const KEY_PATTERN = /^[A-Za-z]+$/;

function configError(message) {
  return new LifeSystemError('configuration_error', message);
}

export function createClient({
  baseUrl = process.env.LIFE_SYSTEM_BASE_URL || 'http://127.0.0.1:8848',
  timeoutMs = Number(process.env.LIFE_SYSTEM_MCP_TIMEOUT_MS || 10000),
  fetchImpl = fetch
} = {}) {
  let base;
  try {
    base = new URL(baseUrl);
  } catch {
    throw configError('LIFE_SYSTEM_BASE_URL 不是合法地址，应形如 http://127.0.0.1:8848。');
  }
  if (base.protocol !== 'http:' || !LOOPBACK_HOSTS.has(base.hostname) || base.username || base.password
      || base.search || base.hash || (base.pathname !== '/' && base.pathname !== '')) {
    throw configError('LIFE_SYSTEM_BASE_URL 只接受本机 http 地址（http://127.0.0.1:8848 或 http://localhost:8848）。生活系统服务没有鉴权且只绑本机，不要把地址指向别的机器。');
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 120000) {
    throw configError('LIFE_SYSTEM_MCP_TIMEOUT_MS 必须是 100–120000 之间的整数（毫秒）。');
  }

  const origin = base.origin;
  /* 最近一次 GET 读到的集合版本号：写回时自动作为 baseRev 带上，和前端同享 409 并发保护。
   * 没 GET 过（或刚写完已被清掉）就不带 baseRev——服务端保持兼容，允许不带版本号的写入。 */
  const revisions = new Map();

  async function request(method, path, { body, query } = {}) {
    if (typeof path !== 'string' || !PATH_WHITELIST.test(path)) {
      throw new LifeSystemError('invalid_path', '不支持的接口路径（只允许 /api/health 与 /api/db/*）。');
    }
    const url = new URL(path, origin + '/');
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
      }
    }
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    const controller = new AbortController();
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new LifeSystemError('timeout', `生活系统请求超时（${timeoutMs}ms）。`));
      }, timeoutMs);
    });

    const perform = async () => {
      const response = await fetchImpl(url, {
        method,
        headers,
        redirect: 'error',
        signal: controller.signal,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {})
      });
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new LifeSystemError('malformed_response', `生活系统返回了非 JSON 响应（HTTP ${response.status}）。`, response.status);
      }
      let payload;
      try {
        payload = await response.json();
      } catch {
        throw new LifeSystemError('malformed_response', '生活系统返回了无法解析的 JSON。', response.status);
      }
      if (!response.ok || !payload || payload.ok !== true) {
        const message = payload && typeof payload.msg === 'string' && payload.msg
          ? payload.msg
          : `生活系统请求失败（HTTP ${response.status}）。`;
        if (!response.ok) {
          if (response.status === 409) {
            throw new LifeSystemError('conflict', `${message} 本次写入未落库：请重新查询最新数据后再重试。`, 409);
          }
          throw new LifeSystemError('http_error', message, response.status);
        }
        throw new LifeSystemError('malformed_response', '生活系统返回的结构不符合预期（缺少 ok:true）。', response.status);
      }
      return payload;
    };

    try {
      return await Promise.race([perform(), timeout]);
    } catch (error) {
      if (error instanceof LifeSystemError) throw error;
      throw new LifeSystemError('connection_error', `无法连接生活系统服务（${origin}）。请先在 life-system 目录运行 node server.js（或双击 启动生活系统.bat），并确认端口一致。`);
    } finally {
      clearTimeout(timer);
    }
  }

  function assertKey(key) {
    if (typeof key !== 'string' || !KEY_PATTERN.test(key)) {
      throw new LifeSystemError('invalid_key', '集合名不合法。');
    }
  }

  return {
    baseUrl: origin,
    request,
    async health() {
      return request('GET', '/api/health');
    },
    async getAll() {
      const result = await request('GET', '/api/db/all');
      if (!result.data || typeof result.data !== 'object' || Array.isArray(result.data)) {
        throw new LifeSystemError('malformed_response', '生活系统没有返回数据集合。');
      }
      return result.data;
    },
    async getCollection(key) {
      assertKey(key);
      const result = await request('GET', `/api/db/${key}`);
      if (typeof result.rev === 'number' && Number.isFinite(result.rev)) revisions.set(key, result.rev);
      else revisions.delete(key);
      return result.value;
    },
    async saveCollection(key, value, { reason = 'mcp', baseRev } = {}) {
      assertKey(key);
      const base = baseRev !== undefined ? baseRev : revisions.get(key);
      const body = { value, source: 'mcp', reason };
      if (typeof base === 'number' && Number.isFinite(base)) body.baseRev = base;
      let result;
      try {
        result = await request('POST', `/api/db/${key}`, { body });
      } catch (error) {
        if (error instanceof LifeSystemError && error.code === 'conflict') revisions.delete(key);
        throw error;
      }
      if (typeof result.rev === 'number' && Number.isFinite(result.rev)) revisions.set(key, result.rev);
      else revisions.delete(key);
      return result;
    },
    /* 测试 / 诊断用：当前缓存的版本号（只读快照） */
    cachedRevision(key) {
      return revisions.has(key) ? revisions.get(key) : null;
    }
  };
}