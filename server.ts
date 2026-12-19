import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const FIREBASE_PROJECT_ID =
  (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || 'monitoringmesin-kmil').trim();
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const TELEGRAM_CHAT_ID_REGEX = /^(?:-?\d{5,20}|@[a-zA-Z0-9_]{5,32})$/;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_PER_UID = 15;

interface VerifiedAuthUser {
  uid: string;
  email?: string;
}

interface AuthedRequest extends Request {
  authUser?: VerifiedAuthUser;
}

let certCache: { certs: Record<string, string>; expiresAt: number } | null = null;
const rateBuckets = new Map<string, number[]>();

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function parseMaxAgeMs(cacheControl: string | null): number {
  if (!cacheControl) return 3_600_000;
  const match = cacheControl.match(/max-age=(\d+)/i);
  const seconds = match ? Number(match[1]) : 3600;
  if (!Number.isFinite(seconds) || seconds <= 0) return 300_000;
  return Math.min(seconds * 1000, 21_600_000);
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && certCache.expiresAt > now) {
    return certCache.certs;
  }
  const response = await fetch(GOOGLE_CERTS_URL, { method: 'GET' });
  if (!response.ok) {
    throw new Error('Failed to retrieve signing certificates');
  }
  const certs = (await response.json()) as Record<string, string>;
  certCache = {
    certs,
    expiresAt: now + parseMaxAgeMs(response.headers.get('cache-control')),
  };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const raw = Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedAuthUser | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, signatureB64] = parts;

  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
  }>(payloadB64);

  if (!header || !payload || header.alg !== 'RS256' || typeof header.kid !== 'string') {
    return null;
  }

  const certs = await getGooglePublicCerts();
  const cert = certs[header.kid];
  if (!cert) return null;

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const sigPadded = signatureB64.replace(/-/g, '+').replace(/_/g, '/');
  const sigPadLen = (4 - (sigPadded.length % 4)) % 4;
  const signature = Buffer.from(sigPadded + '='.repeat(sigPadLen), 'base64');

  if (!verifier.verify(cert, signature)) {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  if (
    payload.aud !== FIREBASE_PROJECT_ID ||
    payload.iss !== expectedIssuer ||
    typeof payload.sub !== 'string' ||
    payload.sub.length === 0 ||
    payload.sub.length > 128 ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 60
  ) {
    return null;
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
  };
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ ok: false, error: 'Autentikasi diperlukan untuk mengakses layanan Telegram.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ ok: false, error: 'Token sesi tidak valid.' });
    return;
  }
  try {
    const verified = await verifyFirebaseIdToken(token);
    if (!verified) {
      res.status(401).json({ ok: false, error: 'Sesi login tidak valid atau sudah kedaluwarsa.' });
      return;
    }
    req.authUser = verified;
    next();
  } catch {
    res.status(503).json({ ok: false, error: 'Gagal memverifikasi sesi login saat ini.' });
  }
}

function checkRateLimit(uid: string): boolean {
  const now = Date.now();
  const prev = rateBuckets.get(uid) || [];
  const active = prev.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (active.length >= RATE_LIMIT_MAX_PER_UID) {
    rateBuckets.set(uid, active);
    return false;
  }
  active.push(now);
  rateBuckets.set(uid, active);
  return true;
}

function formatTelegramMessage(input: {
  title: string;
  message: string;
  severity: 'warning' | 'emergency' | 'info' | 'test';
  machineName?: string;
  machineCode?: string;
  eventType?: string;
  actorName?: string;
}): string {
  const icon =
    input.severity === 'emergency'
      ? '🚨'
      : input.severity === 'warning'
        ? '⚠️'
        : input.severity === 'test'
          ? '✅'
          : 'ℹ️';

  const lines: string[] = [`${icon} <b>${escapeHtml(input.title)}</b>`];

  if (input.machineName || input.machineCode) {
    const machineLabel = [input.machineCode, input.machineName].filter(Boolean).join(' — ');
    lines.push(`<b>Mesin:</b> ${escapeHtml(machineLabel)}`);
  }
  if (input.eventType) {
    lines.push(`<b>Kategori:</b> ${escapeHtml(input.eventType)}`);
  }
  if (input.actorName) {
    lines.push(`<b>Pelaksana:</b> ${escapeHtml(input.actorName)}`);
  }

  lines.push('');
  lines.push(escapeHtml(input.message));
  lines.push('');
  const timeStr = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });
  lines.push(`<i>MonitoringMesin · ${escapeHtml(timeStr)} WIB</i>`);
  return lines.join('\n');
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/telegram/status', requireAuth, (_req: AuthedRequest, res: Response) => {
    const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const defaultChatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
    res.json({
      configured: botToken.length > 0,
      defaultChatIdConfigured: TELEGRAM_CHAT_ID_REGEX.test(defaultChatId),
    });
  });

  app.post('/api/telegram/send', requireAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.authUser?.uid || 'unknown';
    if (!checkRateLimit(uid)) {
      res.status(429).json({
        ok: false,
        error: 'Terlalu banyak pengiriman notifikasi dalam 1 menit. Tunggu sebentar lalu coba lagi.',
      });
      return;
    }

    const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    if (!botToken) {
      res.status(503).json({
        ok: false,
        error:
          'TELEGRAM_BOT_TOKEN belum dikonfigurasi di environment server. Tambahkan token bot pada Secrets / .env server.',
      });
      return;
    }

    const body = (req.body || {}) as {
      title?: unknown;
      message?: unknown;
      severity?: unknown;
      chatId?: unknown;
      meta?: {
        machineName?: unknown;
        machineCode?: unknown;
        eventType?: unknown;
        actorName?: unknown;
      };
    };

    const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
    if (rawMessage.length === 0 || rawMessage.length > 3500) {
      res.status(400).json({ ok: false, error: 'Pesan notifikasi wajib diisi (1–3500 karakter).' });
      return;
    }

    const severityRaw = typeof body.severity === 'string' ? body.severity : 'info';
    const severity: 'warning' | 'emergency' | 'info' | 'test' =
      severityRaw === 'emergency' ||
      severityRaw === 'warning' ||
      severityRaw === 'test' ||
      severityRaw === 'info'
        ? severityRaw
        : 'info';

    const title =
      typeof body.title === 'string' && body.title.trim().length > 0
        ? body.title.trim().slice(0, 160)
        : severity === 'emergency'
          ? 'DARURAT MonitoringMesin'
          : severity === 'warning'
            ? 'Peringatan MonitoringMesin'
            : severity === 'test'
              ? 'Uji Notifikasi Telegram'
              : 'Info MonitoringMesin';

    const overrideChatId = typeof body.chatId === 'string' ? body.chatId.trim() : '';
    const defaultChatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
    const targetChatId = overrideChatId || defaultChatId;

    if (!targetChatId) {
      res.status(400).json({
        ok: false,
        error:
          'Chat ID Telegram belum ditentukan. Isi Chat ID tujuan di pengaturan Eskalasi atau set TELEGRAM_CHAT_ID di server.',
      });
      return;
    }

    if (!TELEGRAM_CHAT_ID_REGEX.test(targetChatId)) {
      res.status(400).json({
        ok: false,
        error: 'Format Chat ID Telegram tidak valid. Gunakan angka (mis. -1001234567890) atau @username.',
      });
      return;
    }

    const metaObj = body.meta && typeof body.meta === 'object' ? body.meta : undefined;
    const htmlText = formatTelegramMessage({
      title,
      message: rawMessage,
      severity,
      machineName:
        metaObj && typeof metaObj.machineName === 'string'
          ? metaObj.machineName.trim().slice(0, 120)
          : undefined,
      machineCode:
        metaObj && typeof metaObj.machineCode === 'string'
          ? metaObj.machineCode.trim().slice(0, 40)
          : undefined,
      eventType:
        metaObj && typeof metaObj.eventType === 'string'
          ? metaObj.eventType.trim().slice(0, 60)
          : undefined,
      actorName:
        metaObj && typeof metaObj.actorName === 'string'
          ? metaObj.actorName.trim().slice(0, 120)
          : undefined,
    });

    try {
      const tgResponse = await fetch(
        `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: targetChatId,
            text: htmlText,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          }),
        }
      );

      const tgData = (await tgResponse.json().catch(() => null)) as {
        ok?: boolean;
        description?: string;
      } | null;

      if (!tgResponse.ok || !tgData?.ok) {
        const desc = typeof tgData?.description === 'string' ? tgData.description.slice(0, 180) : '';
        res.status(502).json({
          ok: false,
          error: desc
            ? `Telegram menolak pengiriman: ${desc}`
            : 'Gagal mengirim pesan ke Telegram Bot API.',
        });
        return;
      }

      res.json({ ok: true });
    } catch {
      res.status(502).json({
        ok: false,
        error: 'Koneksi server ke API Telegram gagal. Periksa jaringan dan coba kembali.',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ ok: false, error: 'Endpoint tidak ditemukan.' });
        return;
      }
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(500).send('Build output dist/index.html tidak ditemukan.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MonitoringMesin server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MonitoringMesin server:', err);
  process.exit(1);
});
