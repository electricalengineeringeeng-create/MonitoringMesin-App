import { auth } from '../firebase';
import type { EscalationSettings } from '../types/cmms';

const ESCALATION_STORAGE_KEY = 'mm_escalation_settings';
export const TELEGRAM_CHAT_ID_REGEX = /^(?:-?\d{5,20}|@[a-zA-Z0-9_]{5,32})$/;

const DEFAULT_ESCALATION_SETTINGS: EscalationSettings = {
  whatsappNumber: '',
  escalationEmail: '',
  autoNotifyCritical: true,
  telegramChatId: '',
  autoNotifyTelegram: true,
};

export function getEscalationSettings(): EscalationSettings {
  if (typeof window === 'undefined') return DEFAULT_ESCALATION_SETTINGS;
  try {
    const raw = window.localStorage.getItem(ESCALATION_STORAGE_KEY);
    if (!raw) return DEFAULT_ESCALATION_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<EscalationSettings>;
    return {
      whatsappNumber: typeof parsed.whatsappNumber === 'string' ? parsed.whatsappNumber : '',
      escalationEmail: typeof parsed.escalationEmail === 'string' ? parsed.escalationEmail : '',
      autoNotifyCritical:
        typeof parsed.autoNotifyCritical === 'boolean' ? parsed.autoNotifyCritical : true,
      telegramChatId: typeof parsed.telegramChatId === 'string' ? parsed.telegramChatId : '',
      autoNotifyTelegram:
        typeof parsed.autoNotifyTelegram === 'boolean' ? parsed.autoNotifyTelegram : true,
    };
  } catch {
    return DEFAULT_ESCALATION_SETTINGS;
  }
}

export function saveEscalationSettings(settings: EscalationSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ESCALATION_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function sanitizeWhatsAppNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('08')) return `62${digits.slice(1)}`;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppAlertHref(phone: string, message: string): string {
  const digits = sanitizeWhatsAppNumber(phone);
  const encoded = encodeURIComponent(message);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildEmailAlertHref(email: string, subject: string, body: string): string {
  const to = encodeURIComponent(email.trim());
  const params = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return `mailto:${to}?${params}`;
}

export async function requestPushPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    if (Notification.permission === 'granted') {
      return 'granted';
    }
    if (Notification.permission === 'denied') {
      return 'denied';
    }
    return await Notification.requestPermission();
  } catch {
    return 'unsupported';
  }
}

export function triggerEmergencyPush(title: string, body: string): void {
  const tag = `monitoringmesin-alert-${Date.now()}`;
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    const fallbackNotice = () => {
      try {
        new Notification(title, {
          body,
          icon: '/pwa-192x192.png',
          tag,
          requireInteraction: true,
        });
      } catch {
        // Ignore Notification constructor errors in restricted iframe environments
      }
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => {
          const swOptions = {
            body,
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            tag,
            requireInteraction: true,
            vibrate: [200, 100, 200],
          } as NotificationOptions;
          return reg.showNotification(title, swOptions);
        })
        .catch(() => {
          fallbackNotice();
        });
    } else {
      fallbackNotice();
    }
  }
  playAlertTone();
}

export function isValidTelegramChatId(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  return TELEGRAM_CHAT_ID_REGEX.test(trimmed);
}

export interface TelegramStatusResponse {
  configured: boolean;
  defaultChatIdConfigured: boolean;
  error?: string;
}

export interface TelegramNotificationPayload {
  title?: string;
  message: string;
  severity?: 'warning' | 'emergency' | 'info' | 'test';
  chatId?: string;
  meta?: {
    machineName?: string;
    machineCode?: string;
    eventType?: string;
    actorName?: string;
  };
}

export async function getTelegramStatus(): Promise<TelegramStatusResponse> {
  try {
    const user = auth.currentUser;
    if (!user) {
      return { configured: false, defaultChatIdConfigured: false, error: 'Belum login.' };
    }
    const token = await user.getIdToken();
    const res = await fetch('/api/telegram/status', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      return {
        configured: false,
        defaultChatIdConfigured: false,
        error: 'Layanan server Telegram tidak merespons.',
      };
    }
    const data = (await res.json()) as { configured?: boolean; defaultChatIdConfigured?: boolean };
    return {
      configured: Boolean(data.configured),
      defaultChatIdConfigured: Boolean(data.defaultChatIdConfigured),
    };
  } catch {
    return {
      configured: false,
      defaultChatIdConfigured: false,
      error: 'Tidak dapat terhubung ke server Telegram.',
    };
  }
}

export async function sendTelegramNotification(
  payload: TelegramNotificationPayload
): Promise<{ ok: boolean; error?: string }> {
  try {
    const user = auth.currentUser;
    if (!user) {
      return { ok: false, error: 'Silakan login terlebih dahulu untuk mengirim notifikasi Telegram.' };
    }
    const token = await user.getIdToken();
    const saved = getEscalationSettings();
    const resolvedChatId = (payload.chatId ?? saved.telegramChatId ?? '').trim();

    if (resolvedChatId && !TELEGRAM_CHAT_ID_REGEX.test(resolvedChatId)) {
      return {
        ok: false,
        error: 'Format Chat ID Telegram tidak valid. Gunakan angka (mis. -1001234567890) atau @username.',
      };
    }

    const res = await fetch('/api/telegram/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        title: payload.title,
        message: payload.message,
        severity: payload.severity || 'info',
        chatId: resolvedChatId || undefined,
        meta: payload.meta,
      }),
    });

    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.error || 'Gagal mengirim pesan ke Telegram.',
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Koneksi ke server Telegram gagal. Periksa jaringan Anda.',
    };
  }
}

export function triggerTelegramAutoAlert(payload: TelegramNotificationPayload): void {
  const settings = getEscalationSettings();
  if (settings.autoNotifyTelegram === false) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  void sendTelegramNotification(payload).then((result) => {
    if (!result.ok && result.error) {
      console.warn('Telegram auto-notification skipped:', result.error);
    }
  });
}

function playAlertTone(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(780, ctx.currentTime);
    osc.frequency.setValueAtTime(580, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.32);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.34);
  } catch {
    // Audio playback may be blocked prior to user gesture
  }
}
