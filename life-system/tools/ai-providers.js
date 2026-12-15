/* ai-providers.js — 评语生成的模型适配层（可插拔，不绑定具体模型）
 *
 * 三个 provider：
 *   dry-run  不发任何网络请求，返回占位文本（验证闭环通路用，默认）
 *   ollama   本地 Ollama（POST {baseUrl}/api/chat）
 *   openai   OpenAI 兼容接口（POST {baseUrl}/chat/completions，DeepSeek / 通义 / vLLM 通用）
 *
 * 配置来源（后者覆盖前者）：tools/ai.config.json → 环境变量 → 命令行参数。
 * 真实配置含 apiKey，不入库；仓库只放 ai.config.example.json。
 *
 * 依赖：node 22 内置 fetch，无第三方包。
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const CONFIG_FILE = path.join(__dirname, "ai.config.json");
const EXAMPLE_FILE = path.join(__dirname, "ai.config.example.json");
const PROVIDERS = ["dry-run", "ollama", "openai"];

class ProviderError extends Error {
  constructor(message) { super(message); this.name = "ProviderError"; }
}

/* 读配置文件：不存在返回 {}（不是错误，dry-run 不需要配置）；存在但不是合法 JSON 则报错 */
function loadConfig(configPath) {
  const file = configPath || CONFIG_FILE;
  if (!fs.existsSync(file)) return {};
  let text;
  try { text = fs.readFileSync(file, "utf8"); }
  catch (e) { throw new ProviderError("读不到配置文件：" + file + "（" + e.message + "）"); }
  try { return JSON.parse(text); }
  catch (e) { throw new ProviderError("配置文件不是合法 JSON：" + file + "（" + e.message + "）"); }
}

/* provider 优先级：命令行 > 环境变量 > 配置文件 > dry-run */
function resolveProviderName(cliName, config, env) {
  const name = (cliName || (env && env.AI_PROVIDER) || (config && config.provider) || "dry-run").trim();
  if (!PROVIDERS.includes(name)) {
    throw new ProviderError("未知 provider：" + name + "（可选：" + PROVIDERS.join(" / ") + "）");
  }
  return name;
}

function pickModel(cliModel, section, env, envKey) {
  return (cliModel || (env && env[envKey]) || (section && section.model) || "").trim();
}

async function postJson(url, body, headers, timeoutMs) {
  if (typeof fetch !== "function") throw new ProviderError("当前 Node 没有内置 fetch，需要 Node 18+");
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json" }, headers || {}),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (e) {
    throw new ProviderError("请求 " + url + " 失败：" + e.message + "（模型服务没起？地址写错？）");
  }
  const text = await res.text();
  if (!res.ok) throw new ProviderError("模型返回 HTTP " + res.status + "：" + text.slice(0, 400));
  try { return JSON.parse(text); }
  catch (e) { throw new ProviderError("模型返回的不是 JSON：" + text.slice(0, 400)); }
}

/* 返回 { name, model, generate(prompt) → { text } }；配置不全当场抛 ProviderError */
function createProvider(cliName, options = {}) {
  const env = options.env || process.env;
  const config = options.config || loadConfig(options.configPath);
  const name = resolveProviderName(cliName, config, env);
  const cliModel = options.model;

  if (name === "dry-run") {
    return {
      name, model: "dry-run",
      async generate(prompt) {
        return {
          text: "【dry-run】本次没有调用任何模型，以下是占位评语，只用来验证「出包 → 套模板 → 回写」这条通路。\n" +
            "- 提示词长度：" + prompt.length + " 字符\n" +
            "- 换成真实评语：在 tools/ai.config.json 里把 provider 改成 ollama 或 openai，或加 --provider ollama --model <模型名>"
        };
      }
    };
  }

  if (name === "ollama") {
    const section = config.ollama || {};
    const baseUrl = ((env.OLLAMA_BASE_URL || section.baseUrl || "http://127.0.0.1:11434")).replace(/\/+$/, "");
    const model = pickModel(cliModel, section, env, "OLLAMA_MODEL");
    if (!model) throw new ProviderError("ollama 没指定模型：加 --model，或在 ai.config.json 的 ollama.model 里填（先 `ollama list` 看有哪些）");
    const timeoutMs = Number(section.timeoutMs) || 180000;
    return {
      name, model,
      async generate(prompt) {
        const data = await postJson(baseUrl + "/api/chat", {
          model, stream: false,
          messages: [{ role: "user", content: prompt }]
        }, null, timeoutMs);
        const text = data && data.message && data.message.content;
        if (!text) throw new ProviderError("ollama 没返回 message.content：" + JSON.stringify(data).slice(0, 400));
        return { text };
      }
    };
  }

  /* openai 兼容 */
  const section = config.openai || {};
  const baseUrl = ((env.OPENAI_BASE_URL || section.baseUrl || "")).replace(/\/+$/, "");
  const model = pickModel(cliModel, section, env, "OPENAI_MODEL");
  const apiKey = (env.OPENAI_API_KEY || section.apiKey || "").trim();
  if (!baseUrl) throw new ProviderError("openai 没配置 baseUrl：在 ai.config.json 的 openai.baseUrl 里填，例如 https://api.deepseek.com/v1");
  if (!model) throw new ProviderError("openai 没指定模型：加 --model，或在 ai.config.json 的 openai.model 里填");
  if (!apiKey) throw new ProviderError("openai 没配置 apiKey：在 ai.config.json 的 openai.apiKey 里填，或设环境变量 OPENAI_API_KEY");
  const timeoutMs = Number(section.timeoutMs) || 180000;
  return {
    name, model,
    async generate(prompt) {
      const data = await postJson(baseUrl + "/chat/completions", {
        model, stream: false,
        messages: [{ role: "user", content: prompt }]
      }, { Authorization: "Bearer " + apiKey }, timeoutMs);
      const text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (!text) throw new ProviderError("接口没返回 choices[0].message.content：" + JSON.stringify(data).slice(0, 400));
      return { text };
    }
  };
}

module.exports = { PROVIDERS, ProviderError, CONFIG_FILE, EXAMPLE_FILE, loadConfig, resolveProviderName, createProvider };
