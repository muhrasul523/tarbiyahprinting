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

/**
 * Mengubah payload QR dari WapiSender (teks QR mentah, data URI, base64 tanpa prefix,
 * SVG, maupun URL gambar) menjadi Data URL gambar yang terjamin valid & dapat ditampilkan di <img>.
 */
export async function resolveQrImageDataUrl(
  rawCode: string,
  qrType?: 'text' | 'image'
): Promise<{ dataUrl: string; error?: string }> {
  const cleaned = String(rawCode || '')
    .trim()
    .replace(/\\\//g, '/');

  if (!cleaned) {
    return { dataUrl: '', error: 'Kode QR belum tersedia dari WapiSender.' };
  }

  // 1. Jika backend menandai sebagai teks QR mentah, langsung render lokal via QRCode canvas
  if (qrType === 'text' && !cleaned.startsWith('data:image/') && !/^https?:\/\//i.test(cleaned)) {
    try {
      const dataUrl = await renderQrCanvasDataUrl(cleaned);
      return { dataUrl };
    } catch {
      return { dataUrl: '', error: 'Gagal merender kode QR dari teks WapiSender.' };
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
      error: 'Gambar QR dari WapiSender tidak valid atau kedaluwarsa. Klik Muat Ulang QR atau gunakan Pairing Code.',
    };
  }

  // 4. URL HTTP/HTTPS
  if (/^https?:\/\//i.test(cleaned)) {
    try {
      const parsedUrl = new URL(cleaned);
      const qrDataParam = parsedUrl.searchParams.get('data') || parsedUrl.searchParams.get('chl');
      if (qrDataParam && qrDataParam.length < 1500) {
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
      error:
        'Gambar QR dari URL WapiSender diblokir browser. Pastikan Code.gs terbaru sudah di-deploy (New version), lalu klik Muat Ulang QR atau gunakan tab Pairing Code.',
    };
  }

  // 5. Default: teks QR mentah (2@... / token sesi WhatsApp)
  try {
    const dataUrl = await renderQrCanvasDataUrl(cleaned);
    return { dataUrl };
  } catch {
    return {
      dataUrl: '',
      error: 'Format QR Code dari WapiSender tidak dikenali. Silakan gunakan tab Pairing Code.',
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

