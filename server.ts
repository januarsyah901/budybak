import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { getConfiguredGeminiModel } from './src/server/ai.ts';
import { RoomManager } from './src/server/roomManager.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '64kb' }));

const roomManager = new RoomManager();

function getClientIp(req: http.IncomingMessage): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) {
    return cfIp.split(',')[0].trim();
  }
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function isAllowedOrigin(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Non-browser clients (curl/tests)

  try {
    const parsed = new URL(origin);
    const hostHeader = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
    if (hostHeader && parsed.host === hostHeader) {
      return true;
    }
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return true;
    }
    if (parsed.hostname === 'budybak.hallojanu.me') {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

// Same-origin guard for mutating API routes
app.use('/api', (req, res, next) => {
  if (!isAllowedOrigin(req)) {
    res.status(403).json({ error: 'Origin tidak diizinkan.' });
    return;
  }
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    model: getConfiguredGeminiModel(),
    activeRooms: roomManager.getActiveRoomCount(),
  });
});

// Room REST endpoints
app.post('/api/rooms', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name : '';
  const avatar = typeof req.body?.avatar === 'string' ? req.body.avatar : undefined;
  const result = roomManager.createRoom(name, avatar, getClientIp(req));
  if (result.ok === false) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.status(201).json(result);
});

app.get('/api/rooms/:code', (req, res) => {
  const summary = roomManager.getRoomSummaryForHttp(req.params.code);
  if (!summary) {
    res.status(404).json({ error: 'Room tidak ditemukan atau sudah kedaluwarsa.' });
    return;
  }
  res.json(summary);
});

app.post('/api/rooms/:code/join', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name : '';
  const avatar = typeof req.body?.avatar === 'string' ? req.body.avatar : undefined;
  const result = roomManager.joinRoom(req.params.code, name, avatar, getClientIp(req));
  if (result.ok === false) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json(result);
});

app.get('/api/rooms/:code/image/:token', (req, res) => {
  const asset = roomManager.getImageAsset(req.params.code, req.params.token);
  if (!asset) {
    res.status(404).json({ error: 'Gambar ronde tidak tersedia.' });
    return;
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  if (asset.kind === 'file') {
    if (!fs.existsSync(asset.filePath)) {
      res.status(404).json({ error: 'Berkas gambar tidak ditemukan.' });
      return;
    }
    res.sendFile(asset.filePath);
    return;
  }

  const prefix = 'data:image/svg+xml;charset=utf-8,';
  if (asset.dataUri.startsWith(prefix)) {
    const svg = decodeURIComponent(asset.dataUri.slice(prefix.length));
    res.type('image/svg+xml').send(svg);
    return;
  }

  res.status(404).json({ error: 'Format gambar tidak didukung.' });
});

// Close legacy public AI endpoints to prevent unauthorized quota abuse
app.post(
  ['/api/rounds/plan', '/api/rounds/draw', '/api/guess/evaluate', '/api/round/roast'],
  (_req, res) => {
    res.status(403).json({
      error: 'Endpoint AI publik dinonaktifkan. Gunakan room multiplayer untuk bermain.',
    });
  }
);

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 16 * 1024,
  });

  const aliveMap = new WeakMap<object, boolean>();

  server.on('upgrade', (req, socket, head) => {
    let url: URL;
    try {
      url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    } catch {
      socket.destroy();
      return;
    }

    if (url.pathname !== '/ws') {
      return;
    }

    if (!isAllowedOrigin(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    const roomCode = url.searchParams.get('room') || '';
    const token = url.searchParams.get('token') || '';
    if (!roomCode || !token) {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      aliveMap.set(ws, true);
      ws.on('pong', () => {
        aliveMap.set(ws, true);
      });

      const ok = roomManager.attachSocket(ws, roomCode, token, getClientIp(req));
      if (!ok) return;

      ws.on('message', (data) => {
        const text = typeof data === 'string' ? data : data.toString('utf8');
        void roomManager.handleClientMessage(ws, text);
      });

      ws.on('close', () => {
        roomManager.detachSocket(ws);
      });

      ws.on('error', () => {
        roomManager.detachSocket(ws);
      });
    });
  });

  const heartbeatInterval = setInterval(() => {
    for (const ws of wss.clients) {
      if (aliveMap.get(ws) === false) {
        ws.terminate();
        continue;
      }
      aliveMap.set(ws, false);
      ws.ping();
    }
  }, 25_000);

  const shutdown = () => {
    clearInterval(heartbeatInterval);
    roomManager.dispose();
    wss.close();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`BUDYBAK multiplayer server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
