#!/usr/bin/env node
// Vest Pro Toolkit Local MCP Server (Zero external runtime dependencies; Node 20+ built-ins only).
// - Implements MCP JSON-RPC 2.0 over stdio (initialize, notifications/initialized, ping, tools/list, tools/call).
// - Hosts a lightweight RFC 6455 WebSocket server bound STRICTLY to 127.0.0.1 (NEVER 0.0.0.0).
// - Browser authentication uses the WebSocket handshake. Also accepts legacy query and native headers.
// - Routes the 7 Vest Pro Toolkit tools to the connected Vest browser tab (tokens stay strictly in browser RAM).
import http from 'node:http';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';

export const MCP_PROTOCOL_VERSION = '2024-11-05';
export const MCP_SERVER_NAME = 'vest-pro-toolkit-mcp';
export const MCP_SERVER_VERSION = '1.3.4';
export const LOCAL_BIND_HOST = '127.0.0.1';
export const DEFAULT_MCP_PORT = 39123;
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const TOOL_CALL_TIMEOUT_MS = 20_000;

export const MCP_TOOLS = Object.freeze([
  {
    name: 'vest_list_accounts',
    description: 'Read-only: list active Vest accounts with balances, equity, and realized/unrealized PnL.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'vest_get_positions',
    description: 'Read-only: get all accounts open positions and live unrealized PnL.',
    inputSchema: {
      type: 'object',
      properties: {
        accountId: { type: 'string', description: 'Optional account ID filter.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'vest_get_copier_config',
    description: 'Read-only: get the current Trade Copier Master & Followers configuration and MCP trade gate state.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'vest_set_copier_followers',
    description: 'Requires Live mode and MCP trade permission. Configure followers, change Master, or engage the Kill-Switch. Clear it manually in the toolkit.',
    inputSchema: {
      type: 'object',
      properties: {
        masterAccountId: { type: 'string', description: 'Optional new Master account ID.' },
        killSwitch: { type: 'boolean', description: 'Optional copier emergency Kill-Switch flag.' },
        replace: { type: 'boolean', description: 'If true, replace followers list instead of patching by accountId.' },
        followers: {
          type: 'array',
          description: 'Follower entries or partial patches matched by accountId.',
          items: {
            type: 'object',
            properties: {
              accountId: { type: 'string' },
              label: { type: 'string' },
              enabled: { type: 'boolean' },
              paused: { type: 'boolean' },
              sizingMode: { type: 'string', enum: ['fixed', 'multiplier', 'equity_ratio'] },
              fixedQty: { type: 'number' },
              multiplier: { type: 'number' },
              equity: { type: 'number' },
              maxDailyLossUsd: { type: 'number' },
              dailyProfitLockUsd: { type: 'number' },
            },
            required: ['accountId'],
            additionalProperties: false,
          },
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'vest_open_order',
    description:
      'Trade (requires Live mode and mcp.allowTrade === true): open a Vest order. Enforces notionalUsd <= mcp.maxOrderNotionalUsd, Account Lock, and Kill-Switch.',
    inputSchema: {
      type: 'object',
      properties: {
        accountId: { type: 'string', description: 'Optional target Vest account ID.' },
        symbol: { type: 'string', description: 'Canonical Vest symbol (e.g. BTC-PERP, NDX-USD-PERP, GC-PERP).' },
        side: { type: 'string', enum: ['long', 'short', 'buy', 'sell'], description: 'Order side.' },
        qty: { type: 'number', description: 'Positive order quantity.' },
        orderType: { type: 'string', enum: ['market', 'limit'], description: 'Order type (default market).' },
        price: { type: 'number', description: 'Required for limit orders. Market order checks use the Vest ticker.' },
        notionalUsd: { type: 'number', description: 'Optional explicit order notional USD (validated against maxOrderNotionalUsd).' },
        leverage: { type: 'number', description: 'Optional leverage override.' },
        timeInForce: { type: 'string', description: 'Optional timeInForce.' },
      },
      required: ['symbol', 'side', 'qty'],
      additionalProperties: false,
    },
  },
  {
    name: 'vest_close_position',
    description: 'Trade (requires Live mode and mcp.allowTrade === true): close a specific open Vest position.',
    inputSchema: {
      type: 'object',
      properties: {
        accountId: { type: 'string', description: 'Optional Vest account ID.' },
        symbol: { type: 'string', description: 'Symbol of position to close (e.g. BTC-PERP).' },
        positionId: { type: 'string', description: 'Optional exact Vest position ID.' },
        orderType: { type: 'string', enum: ['market', 'limit'], description: 'Close order type (default market).' },
        price: { type: 'number', description: 'Limit price when orderType is limit.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'vest_flatten_all',
    description: 'Trade (requires Live mode and mcp.allowTrade === true): market-close all open Vest positions (optionally filtered by accountId or symbol).',
    inputSchema: {
      type: 'object',
      properties: {
        accountId: { type: 'string', description: 'Optional account ID filter.' },
        symbol: { type: 'string', description: 'Optional symbol filter.' },
      },
      additionalProperties: false,
    },
  },
]);

// Enforce the advertised schemas before forwarding. A misspelled filter must
// never turn a scoped request into an unfiltered flatten.
function matchesSchema(value, schema) {
  if (schema.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    if (schema.required?.some((key) => !Object.hasOwn(value, key))) return false;
    return Object.entries(value).every(([key, item]) =>
      Object.hasOwn(schema.properties, key) && matchesSchema(item, schema.properties[key]));
  }
  if (schema.type === 'array') return Array.isArray(value) && value.every((item) => matchesSchema(item, schema.items));
  if (typeof value !== schema.type) return false;
  if (schema.type === 'string' && !value.trim()) return false;
  if (schema.type === 'number' && !Number.isFinite(value)) return false;
  return !schema.enum || schema.enum.includes(value);
}

export function parsePort(raw) {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1024 || n > 65535) return DEFAULT_MCP_PORT;
  return n;
}

/** Constant-time token comparison using crypto.timingSafeEqual. */
export function validateTokenConstantTime(provided, expected) {
  if (typeof expected !== 'string' || expected.length < 8) return false;
  if (typeof provided !== 'string' || provided.length !== expected.length) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Allow WebSocket upgrades only when Origin is absent/empty (CLI/native clients)
 * or the toolkit content script's exact HTTPS origin or a localhost origin (http/https on localhost, 127.0.0.1, or [::1]).
 * Prevents cross-site localhost WebSocket hijacking from arbitrary web pages.
 */
export function isAllowedWsOrigin(origin) {
  if (origin === undefined || origin === null) return true;
  const raw = String(origin).trim();
  if (!raw || raw === 'https://next.vestmarkets.com') return true;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    if (u.origin !== raw) return false;
    const host = u.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
  } catch {
    return false;
  }
}

/** Read the browser subprotocol token or a legacy client query/header token. */
export function extractRequestToken(req) {
  try {
    const u = new URL(req.url || '/', `http://${LOCAL_BIND_HOST}`);
    const q = u.searchParams.get('token');
    if (q) return q.trim();
  } catch {
    /* ignore malformed URL */
  }
  const protocols = req.headers?.['sec-websocket-protocol']?.split(',').map((p) => p.trim());
  const authProtocol = protocols?.find((p) => p.startsWith('vpt-token.'));
  if (authProtocol && protocols.includes('vpt')) return authProtocol.slice('vpt-token.'.length);
  const hdr = req.headers?.['x-vpt-mcp-token'];
  if (typeof hdr === 'string' && hdr.trim()) return hdr.trim();
  const auth = req.headers?.authorization;
  if (typeof auth === 'string') {
    const m = auth.match(/^\s*Bearer\s+(\S+)\s*$/i);
    if (m) return m[1];
  }
  return '';
}

/** Encode an unmasked RFC 6455 server->client WebSocket frame. */
export function encodeWsFrame(payloadBuf, opcode = 0x1) {
  const data = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(String(payloadBuf), 'utf8');
  const len = data.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len <= 0xffff) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, data]);
}

/**
 * Create a minimal RFC 6455 WebSocket server bound strictly to 127.0.0.1.
 */
export function createLocalWsBridgeServer({ port = DEFAULT_MCP_PORT, token = '', logger = () => {} } = {}) {
  const boundPort = parsePort(port);
  let activeSocket = null;
  let seq = 0;
  const pendingCalls = new Map();

  function rejectAllPending(reason) {
    for (const [id, entry] of pendingCalls.entries()) {
      clearTimeout(entry.timer);
      pendingCalls.delete(id);
      entry.resolve({ ok: false, error: reason });
    }
  }

  function handleExtensionJson(rawText) {
    let msg;
    try {
      msg = JSON.parse(rawText);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'tool_result' && msg.id && pendingCalls.has(msg.id)) {
      const entry = pendingCalls.get(msg.id);
      clearTimeout(entry.timer);
      pendingCalls.delete(msg.id);
      entry.resolve({
        ok: msg.ok === true,
        data: msg.data ?? null,
        error: msg.error ?? null,
      });
    }
  }

  function attachWsSocket(socket, head) {
    // Settings are shared across tabs. Keep in-flight calls on the first
    // connection instead of having tabs continuously replace each other.
    if (activeSocket && !activeSocket.destroyed) {
      const busy = Buffer.alloc(2);
      busy.writeUInt16BE(1013); // Try Again Later
      socket.end(encodeWsFrame(busy, 0x8), () => socket.destroy());
      return;
    }
    if (activeSocket) rejectAllPending('extension_disconnected');
    activeSocket = socket;
    logger('Vest extension connected to local MCP bridge.');
    let recvBuf = Buffer.alloc(0);
    let fragChunks = [];
    let messageBytes = 0;

    socket.on('data', (chunk) => {
      if (socket !== activeSocket) return;
      recvBuf = Buffer.concat([recvBuf, chunk]);
      while (recvBuf.length >= 2) {
        const b0 = recvBuf[0];
        const b1 = recvBuf[1];
        const fin = (b0 & 0x80) !== 0;
        const opcode = b0 & 0x0f;
        const masked = (b1 & 0x80) !== 0;
        let payloadLen = b1 & 0x7f;
        let offset = 2;
        if (!masked || (b0 & 0x70) || ![0, 1, 8, 9, 10].includes(opcode) ||
            (opcode >= 8 && (!fin || payloadLen > 125)) ||
            (opcode === 0 && !fragChunks.length) || (opcode === 1 && fragChunks.length)) {
          socket.destroy();
          return;
        }

        if (payloadLen === 126) {
          if (recvBuf.length < 4) return;
          payloadLen = recvBuf.readUInt16BE(2);
          offset = 4;
        } else if (payloadLen === 127) {
          if (recvBuf.length < 10) return;
          const bigLen = recvBuf.readBigUInt64BE(2);
          if (bigLen > 16n * 1024n * 1024n) {
            socket.destroy();
            return;
          }
          payloadLen = Number(bigLen);
          offset = 10;
        }

        const maskLen = masked ? 4 : 0;
        const totalLen = offset + maskLen + payloadLen;
        if (recvBuf.length < totalLen) return;

        let payload = recvBuf.subarray(offset + maskLen, totalLen);
        if (masked) {
          const maskKey = recvBuf.subarray(offset, offset + 4);
          const unmasked = Buffer.allocUnsafe(payloadLen);
          for (let i = 0; i < payloadLen; i += 1) {
            unmasked[i] = payload[i] ^ maskKey[i & 3];
          }
          payload = unmasked;
        }
        recvBuf = recvBuf.subarray(totalLen);

        if (opcode === 0x8) {
          // Close
          try {
            socket.write(encodeWsFrame(Buffer.alloc(0), 0x8));
            socket.end();
          } catch {
            /* ignore */
          }
          return;
        }
        if (opcode === 0x9) {
          // Ping -> Pong
          try {
            socket.write(encodeWsFrame(payload, 0xA));
          } catch {
            /* ignore */
          }
          continue;
        }
        if (opcode === 0xA) {
          continue; // Pong
        }
        if (opcode === 0x1 || opcode === 0x0) {
          messageBytes += payload.length;
          if (messageBytes > 16 * 1024 * 1024 || fragChunks.length >= 4096) {
            socket.destroy();
            return;
          }
          fragChunks.push(payload);
          if (fin) {
            const fullText = Buffer.concat(fragChunks).toString('utf8');
            fragChunks = [];
            messageBytes = 0;
            handleExtensionJson(fullText);
          }
        }
      }
    });

    const onDisconnect = () => {
      if (activeSocket === socket) {
        activeSocket = null;
        rejectAllPending('extension_disconnected');
        logger('Vest extension disconnected from local MCP bridge.');
      }
    };
    socket.on('close', onDisconnect);
    socket.on('error', onDisconnect);
    socket.on('end', () => socket.destroy());
    if (head?.length) socket.emit('data', head);
  }

  const server = http.createServer((_req, res) => {
    res.writeHead(426, { 'Content-Type': 'text/plain' });
    res.end('Upgrade Required: Vest Pro Toolkit Local MCP WebSocket Bridge (127.0.0.1 only)');
  });

  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    if (!isAllowedWsOrigin(req.headers?.origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    const providedToken = extractRequestToken(req);
    if (!validateTokenConstantTime(providedToken, token)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    const wsKey = req.headers['sec-websocket-key'];
    if (req.method !== 'GET' || req.headers.upgrade?.toLowerCase() !== 'websocket' ||
        req.headers['sec-websocket-version'] !== '13' || !/^[a-zA-Z0-9+/]{22}==$/.test(wsKey || '')) {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    const acceptKey = crypto.createHash('sha1').update(`${wsKey.trim()}${WS_GUID}`).digest('base64');
    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        ...(req.headers['sec-websocket-protocol']?.split(',').some((p) => p.trim() === 'vpt')
          ? ['Sec-WebSocket-Protocol: vpt'] : []),
        `Sec-WebSocket-Accept: ${acceptKey}`,
        '\r\n',
      ].join('\r\n'),
    );
    attachWsSocket(socket, head);
  });

  return {
    getBindHost() {
      return LOCAL_BIND_HOST;
    },
    isConnected() {
      return Boolean(activeSocket && !activeSocket.destroyed);
    },
    async start() {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(boundPort, LOCAL_BIND_HOST, () => {
          server.removeListener('error', reject);
          const addr = server.address();
          resolve({ host: LOCAL_BIND_HOST, port: typeof addr === 'object' && addr ? addr.port : boundPort });
        });
      });
    },
    async callExtensionTool(name, args = {}, timeoutMs = TOOL_CALL_TIMEOUT_MS) {
      if (!activeSocket || activeSocket.destroyed) {
        return {
          ok: false,
          error:
            'No Vest Pro Toolkit browser tab connected. Open next.vestmarkets.com, go to Settings -> Support -> AI / MCP Local Bridge, enable the bridge, and ensure VPT_MCP_TOKEN matches.',
        };
      }
      const id = `mcp-${Date.now()}-${++seq}`;
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          pendingCalls.delete(id);
          resolve({ ok: false, error: 'extension_tool_timeout' });
        }, timeoutMs);
        pendingCalls.set(id, { resolve, timer });
        const payload = JSON.stringify({ type: 'tool_call', id, name, arguments: args || {} });
        try {
          activeSocket.write(encodeWsFrame(payload, 0x1));
        } catch (err) {
          clearTimeout(timer);
          pendingCalls.delete(id);
          resolve({ ok: false, error: String(err?.message || err) });
        }
      });
    },
    async close() {
      rejectAllPending('server_closing');
      if (activeSocket) {
        try {
          activeSocket.destroy();
        } catch {
          /* ignore */
        }
        activeSocket = null;
      }
      return new Promise((resolve) => {
        server.close(() => resolve());
      });
    },
  };
}

/**
 * Pure MCP JSON-RPC 2.0 request handler (unit-testable in Node).
 */
export function createMcpStdioHandler({ callExtensionTool }) {
  return async function handleJsonRpc(msg) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') {
      return {
        jsonrpc: '2.0',
        id: msg?.id ?? null,
        error: { code: -32600, message: 'Invalid Request' },
      };
    }

    const { id, method, params } = msg;
    if (typeof method !== 'string' || (id !== undefined && typeof id !== 'string' && !Number.isSafeInteger(id))) {
      return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
    }
    // Notifications never produce output or invoke trading tools.
    if (id === undefined) return null;
    if (params !== undefined && (!params || typeof params !== 'object' || Array.isArray(params))) {
      return { jsonrpc: '2.0', id, error: { code: -32602, message: 'Invalid params' } };
    }

    if (method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: {
            tools: {},
          },
          serverInfo: {
            name: MCP_SERVER_NAME,
            version: MCP_SERVER_VERSION,
          },
        },
      };
    }

    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          tools: MCP_TOOLS,
        },
      };
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const toolArgs = params?.arguments === undefined ? {} : params.arguments;
      const tool = MCP_TOOLS.find((candidate) => candidate.name === toolName);
      if (!tool || !matchesSchema(toolArgs, tool.inputSchema)) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: tool ? 'Invalid tool arguments' : 'Unknown tool' },
        };
      }
      let res;
      try {
        res = await callExtensionTool(toolName, toolArgs);
      } catch {
        return { jsonrpc: '2.0', id, error: { code: -32603, message: 'Tool dispatch failed' } };
      }
      const body = res?.ok
        ? { ok: true, data: res.data ?? null }
        : { ok: false, error: res?.error || 'tool_call_failed', ...(res?.data ? { data: res.data } : {}) };
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(body, null, 2) }],
          isError: res?.ok !== true,
        },
      };
    }

    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${String(method)}` },
    };
  };
}

async function runCli() {
  const port = parsePort(process.env.VPT_MCP_PORT || DEFAULT_MCP_PORT);
  const token = typeof process.env.VPT_MCP_TOKEN === 'string' ? process.env.VPT_MCP_TOKEN.trim() : '';
  const logErr = (line) => process.stderr.write(`[vest-mcp-server] ${line}\n`);

  if (!token || token.length < 8) {
    logErr('WARNING: VPT_MCP_TOKEN is not set (or <8 chars). Incoming WebSocket connections will be rejected (401). Copy the MCP config JSON from Vest Pro Toolkit Settings -> Support.');
  }

  const wsBridge = createLocalWsBridgeServer({ port, token, logger: logErr });
  try {
    const info = await wsBridge.start();
    logErr(`Listening strictly on ws://${info.host}:${info.port} (local loopback only). Waiting for MCP stdio & Vest extension...`);
  } catch (err) {
    logErr(`Failed to bind ${LOCAL_BIND_HOST}:${port}: ${err?.message || err}`);
    process.exit(1);
  }

  const handleRpc = createMcpStdioHandler({
    callExtensionTool: (name, args) => wsBridge.callExtensionTool(name, args),
  });

  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  const writeOut = (obj) => {
    if (!obj) return;
    process.stdout.write(`${JSON.stringify(obj)}\n`);
  };

  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      writeOut({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      });
      return;
    }
    try {
      const response = await handleRpc(parsed);
      writeOut(response);
    } catch (err) {
      if (parsed?.id !== undefined) {
        writeOut({
          jsonrpc: '2.0',
          id: parsed.id,
          error: { code: -32603, message: String(err?.message || err) },
        });
      }
    }
  });

  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    rl.close();
    await wsBridge.close();
    process.exitCode = 0;
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  rl.on('close', shutdown);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  void runCli();
}
