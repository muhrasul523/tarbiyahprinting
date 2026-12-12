import QRCode from 'qrcode';

function testImageLoadable(src: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || typeof Image === 'undefined') {
      resolve(true);
      return;
    }
    const img = new Image();
    const timer = window.setTimeout(() => {
      resolve(false);
    }, 6500);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img.naturalWidth > 0 && img.naturalHeight > 0);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(false);
    };
    img.src = src;
  });
}

async function renderQrCanvasDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, {
    width: 280,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });
}

function encodeSvgToDataUrl(svgText: string): string {
  const bytes = new TextEncoder().encode(svgText);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}

export interface WapiQrDebugInfo {
  host?: string;
  path?: string;
  isInternalUrl?: boolean;
  httpStatus?: number;
  contentType?: string;
  fetchError?: string;
  dataKeys?: string[];
}

function formatQrFailureMessage(
  reason: 'empty' | 'render' | 'invalid_img' | 'blocked_url' | 'unknown',
  isSuperAdmin: boolean,
  qrDebug?: WapiQrDebugInfo | null
): string {
  if (!isSuperAdmin) {
    if (reason === 'empty') {
      return 'QR Code belum tersedia saat ini. Silakan klik Muat Ulang QR atau gunakan tab Pairing Code.';
    }
    return 'QR Code sedang tidak dapat dimuat saat ini. Silakan klik Muat Ulang QR atau gunakan tab Pairing Code untuk menautkan WhatsApp.';
  }

  // Pesan diagnostik faktual khusus Super Admin
  if (qrDebug?.isInternalUrl) {
    return `Server WapiSender mengirim URL QR lokal internal (${qrDebug.host || 'localhost'}) yang tidak dapat diakses publik. Gunakan tab Pairing Code (terbukti langsung terhubung) atau scan langsung dari dashboard WapiSender.`;
  }
  if (qrDebug && (qrDebug.httpStatus || qrDebug.fetchError)) {
    const detail = qrDebug.httpStatus
      ? `HTTP ${qrDebug.httpStatus}${qrDebug.contentType ? ` · ${qrDebug.contentType}` : ''}`
      : qrDebug.fetchError;
    return `Gambar QR dari ${qrDebug.host || 'WapiSender'} gagal diambil (${detail}). Gunakan tab Pairing Code atau klik Muat Ulang QR.`;
  }
  if (reason === 'empty') {
    const keysHint =
      qrDebug?.dataKeys && qrDebug.dataKeys.length > 0 ? ` (field: ${qrDebug.dataKeys.join(', ')})` : '';
    return `Kode QR belum tersedia dari WapiSender${keysHint}. Silakan klik Muat Ulang QR atau gunakan tab Pairing Code.`;
  }
  if (reason === 'blocked_url') {
    return 'URL gambar QR dari WapiSender tidak dapat dimuat langsung (diblokir CORS/Hotlink atau sudah kedaluwarsa). Silakan gunakan tab Pairing Code atau scan dari dashboard WapiSender.';
  }
  if (reason === 'invalid_img') {
    return 'Gambar QR dari WapiSender tidak valid atau kedaluwarsa. Klik Muat Ulang QR atau gunakan tab Pairing Code.';
  }
  if (reason === 'render') {
    return 'Gagal merender kode QR. Silakan klik Muat Ulang QR atau gunakan tab Pairing Code.';
  }
  return 'Format QR Code dari WapiSender tidak dikenali. Silakan gunakan tab Pairing Code.';
}

/**
 * Mengubah payload QR WhatsApp (teks QR mentah, data URI, base64 tanpa prefix,
 * SVG, maupun URL gambar) menjadi Data URL gambar yang terjamin valid & dapat ditampilkan di <img>.
 */
export async function resolveQrImageDataUrl(
  rawCode: string,
  qrType?: 'text' | 'image',
  options?: { isSuperAdmin?: boolean; qrDebug?: WapiQrDebugInfo | null }
): Promise<{ dataUrl: string; error?: string }> {
  const isSuperAdmin = Boolean(options?.isSuperAdmin);
  const qrDebug = options?.qrDebug || null;
  const cleaned = String(rawCode || '')
    .trim()
    .replace(/\\\//g, '/');

  if (!cleaned) {
    return {
      dataUrl: '',
      error: formatQrFailureMessage('empty', isSuperAdmin, qrDebug),
    };
  }

  // 1. Jika backend menandai sebagai teks QR mentah, langsung render lokal via QRCode canvas
  if (qrType === 'text' && !cleaned.startsWith('data:image/') && !/^https?:\/\//i.test(cleaned)) {
    try {
      const dataUrl = await renderQrCanvasDataUrl(cleaned);
      return { dataUrl };
    } catch {
      return {
        dataUrl: '',
        error: formatQrFailureMessage('render', isSuperAdmin, qrDebug),
      };
    }
  }

  // 2. Inline SVG mentah
  if (cleaned.startsWith('<svg') || cleaned.startsWith('<?xml')) {
    const svgUrl = encodeSvgToDataUrl(cleaned);
    if (await testImageLoadable(svgUrl)) {
      return { dataUrl: svgUrl };
    }
  }

  // 3. Base64 gambar tanpa prefix data:image/...
  const compact = cleaned.replace(/\s+/g, '');
  let candidateImg = '';
  if (compact.startsWith('iVBORw0KGgo')) {
    candidateImg = `data:image/png;base64,${compact}`;
  } else if (compact.startsWith('/9j/')) {
    candidateImg = `data:image/jpeg;base64,${compact}`;
  } else if (compact.startsWith('PHN2Zy') || compact.startsWith('PD94bWw')) {
    candidateImg = `data:image/svg+xml;base64,${compact}`;
  } else if (compact.startsWith('R0lGOD')) {
    candidateImg = `data:image/gif;base64,${compact}`;
  } else if (compact.startsWith('UklGR')) {
    candidateImg = `data:image/webp;base64,${compact}`;
  } else if (cleaned.startsWith('data:image/')) {
    const commaIdx = cleaned.indexOf(',');
    if (commaIdx !== -1) {
      const header = cleaned.slice(0, commaIdx);
      const body = cleaned.slice(commaIdx + 1).trim();
      // Beberapa gateway keliru menambahkan prefix base64 ke teks QR WhatsApp (2@... / 1@...)
      if (body.startsWith('2@') || body.startsWith('1@')) {
        const dataUrl = await renderQrCanvasDataUrl(body);
        return { dataUrl };
      }
      if (header.toLowerCase().includes('svg+xml') && !header.toLowerCase().includes(';base64')) {
        const svgStr = body.startsWith('<svg') ? body : decodeURIComponent(body);
        candidateImg = encodeSvgToDataUrl(svgStr);
      } else {
        candidateImg = `${header},${body.replace(/\s+/g, '')}`;
      }
    } else {
      candidateImg = cleaned;
    }
  }

  if (candidateImg) {
    const ok = await testImageLoadable(candidateImg);
    if (ok) return { dataUrl: candidateImg };
    return {
      dataUrl: '',
      error: formatQrFailureMessage('invalid_img', isSuperAdmin, qrDebug),
    };
  }

  // 4. URL HTTP/HTTPS
  if (/^https?:\/\//i.test(cleaned)) {
    try {
      const parsedUrl = new URL(cleaned);
      const qrDataParam =
        parsedUrl.searchParams.get('data') ||
        parsedUrl.searchParams.get('chl') ||
        parsedUrl.searchParams.get('qr') ||
        parsedUrl.searchParams.get('text');
      if (qrDataParam && qrDataParam.length < 1500 && !/^https?:\/\//i.test(qrDataParam)) {
        const dataUrl = await renderQrCanvasDataUrl(qrDataParam);
        return { dataUrl };
      }
    } catch {
      // Lanjut uji muat gambar langsung
    }

    const ok = await testImageLoadable(cleaned);
    if (ok) return { dataUrl: cleaned };
    return {
      dataUrl: '',
      error: formatQrFailureMessage('blocked_url', isSuperAdmin, qrDebug),
    };
  }

  // 5. Default: teks QR mentah (2@... / token sesi WhatsApp)
  try {
    const dataUrl = await renderQrCanvasDataUrl(cleaned);
    return { dataUrl };
  } catch {
    return {
      dataUrl: '',
      error: formatQrFailureMessage('unknown', isSuperAdmin, qrDebug),
    };
  }
}

export function normalizeQrDurationMs(rawDuration?: number): number {
  const n = Number(rawDuration || 0);
  if (!Number.isFinite(n) || n <= 0) return 30000;
  if (n <= 300) return n * 1000;
  return n;
}

export function isWapiDeviceConnected(device?: Record<string, unknown> | null): boolean {
  if (!device || typeof device !== 'object') return false;
  if (
    device.is_connected === true ||
    device.connected === true ||
    device.online === true ||
    device.authenticated === true ||
    device.logged_in === true
  ) {
    return true;
  }
  const fields = [
    device.status,
    device.connection_status,
    device.wa_status,
    device.whatsapp_status,
    device.state,
    device.live_status,
    device.device_status,
  ];
  return fields.some((v) => {
    const st = String(v || '').toLowerCase().trim();
    return (
      st === 'connected' ||
      st === 'open' ||
      st === 'ready' ||
      st === 'online' ||
      st === 'authenticated' ||
      st === 'active' ||
      st === 'paired' ||
      st === 'working' ||
      st === 'logged_in' ||
      st === 'scan_success'
    );
  });
}

export function isAlreadyConnectedMessage(msg?: string): boolean {
  const s = String(msg || '').toLowerCase();
  return (
    s.includes('already connected') ||
    s.includes('sudah terhubung') ||
    s.includes('already logged in') ||
    s.includes('device is connected')
  );
}

