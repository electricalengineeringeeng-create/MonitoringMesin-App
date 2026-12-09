const E2EE_PREFIX = 'E2EE:v1:';
const SALT_STRING = 'voltpulse-cmms-e2ee-salt-2026';
const DEFAULT_PASSPHRASE_KEY = 'vp_e2ee_passphrase';
const DIVISION_PASSPHRASES_KEY = 'vp_e2ee_division_passphrases';

const derivedKeyCache = new Map<string, Promise<CryptoKey>>();

export function getSavedPassphrase(): string {
  return localStorage.getItem(DEFAULT_PASSPHRASE_KEY) || 'VOLTPULSE-PLANT-ALPHA-2026';
}

export function setSavedPassphrase(passphrase: string): void {
  if (passphrase.trim().length >= 8) {
    localStorage.setItem(DEFAULT_PASSPHRASE_KEY, passphrase.trim());
  }
}

export function getAllDivisionPassphrases(): Record<string, string> {
  try {
    const raw = localStorage.getItem(DIVISION_PASSPHRASES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getDivisionPassphrase(division?: string, fallback?: string): string {
  const cleanDiv = division?.trim();
  if (cleanDiv) {
    const map = getAllDivisionPassphrases();
    if (map[cleanDiv] && map[cleanDiv].length >= 8) {
      return map[cleanDiv];
    }
  }
  return fallback || getSavedPassphrase();
}

export function setDivisionPassphrase(division: string, passphrase: string): void {
  const cleanDiv = division.trim();
  const cleanPass = passphrase.trim();
  if (!cleanDiv) return;
  const map = getAllDivisionPassphrases();
  if (cleanPass.length >= 8) {
    map[cleanDiv] = cleanPass;
  } else {
    delete map[cleanDiv];
  }
  localStorage.setItem(DIVISION_PASSPHRASES_KEY, JSON.stringify(map));
}

async function deriveAesKey(passphrase: string): Promise<CryptoKey> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Web Crypto API memerlukan koneksi aman (HTTPS atau localhost).');
  }
  const cached = derivedKeyCache.get(passphrase);
  if (cached) return cached;

  const promise = (async () => {
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(passphrase),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );

    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: enc.encode(SALT_STRING),
        iterations: 100000,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  })();

  derivedKeyCache.set(passphrase, promise);
  return promise;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function encryptPayloadE2EE(
  plaintext: string,
  passphrase: string = getSavedPassphrase()
): Promise<string> {
  const cleanText = plaintext.trim().slice(0, 3000) || '-';
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return cleanText;
  }
  const key = await deriveAesKey(passphrase);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(cleanText);
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded
  );
  const cipherBytes = new Uint8Array(cipherBuffer);
  return `${E2EE_PREFIX}${bytesToBase64(iv)}:${bytesToBase64(cipherBytes)}`.slice(0, 8000);
}

export async function decryptPayloadE2EE(
  payload: string,
  passphrase: string = getSavedPassphrase()
): Promise<{ text: string; decrypted: boolean }> {
  if (!payload.startsWith(E2EE_PREFIX)) {
    return { text: payload, decrypted: false };
  }
  try {
    const body = payload.slice(E2EE_PREFIX.length);
    const [ivB64, cipherB64] = body.split(':');
    if (!ivB64 || !cipherB64) {
      return { text: '[Format terenkripsi tidak valid]', decrypted: false };
    }
    const iv = base64ToBytes(ivB64);
    const cipherBytes = base64ToBytes(cipherB64);
    const key = await deriveAesKey(passphrase);
    const decryptedBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      cipherBytes
    );
    return {
      text: new TextDecoder().decode(decryptedBuffer),
      decrypted: true,
    };
  } catch {
    return {
      text: '[Terkunci E2EE — Kunci dekripsi berbeda]',
      decrypted: false,
    };
  }
}

export async function compressImageToDataUrl(file: File, maxWidth = 720, quality = 0.65): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > 260000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.4);
        }
        resolve(dataUrl.slice(0, 275000));
      };
      img.onerror = () => reject(new Error('Gagal memproses gambar'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
    reader.readAsDataURL(file);
  });
}
