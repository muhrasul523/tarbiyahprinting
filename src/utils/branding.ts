export interface BrandSnapshot {
  businessName: string;
  tagline: string;
  city: string;
  logoDataUrl: string;
  previewTitle?: string;
  previewDescription?: string;
  ogPreviewUrl?: string;
  updatedAt?: string;
}

const BRAND_CACHE_KEY = 'tp_brand_cache_v1';
export const BRAND_UPDATED_EVENT = 'tp:brand-updated';

export const DEFAULT_BRAND: BrandSnapshot = {
  businessName: 'Tarbiyah Printing',
  tagline: 'Percetakan & Souvenir Custom',
  city: 'Makassar',
  logoDataUrl: '',
  previewTitle: 'Tarbiyah Printing — Percetakan & Souvenir Custom',
  previewDescription: 'Katalog Patokan Harga · Pesan Mandiri · Cek Status Pesanan · Spanduk, Buku, Brosur, Stiker, Mug & Tumbler Custom',
};

export function getCachedBrand(): BrandSnapshot {
  try {
    const raw = localStorage.getItem(BRAND_CACHE_KEY);
    if (!raw) return DEFAULT_BRAND;
    const parsed = JSON.parse(raw) as Partial<BrandSnapshot>;
    return {
      businessName: String(parsed.businessName || DEFAULT_BRAND.businessName),
      tagline: String(parsed.tagline || DEFAULT_BRAND.tagline),
      city: String(parsed.city || DEFAULT_BRAND.city),
      logoDataUrl: String(parsed.logoDataUrl || ''),
      previewTitle: String(parsed.previewTitle || ''),
      previewDescription: String(parsed.previewDescription || ''),
      ogPreviewUrl: String(parsed.ogPreviewUrl || ''),
      updatedAt: parsed.updatedAt,
    };
  } catch {
    return DEFAULT_BRAND;
  }
}

function setOrCreateLink(rel: string, href: string, type?: string, sizes?: string): void {
  if (typeof document === 'undefined') return;
  const selector = sizes ? `link[rel="${rel}"][sizes="${sizes}"]` : `link[rel="${rel}"]`;
  const existing = document.querySelectorAll<HTMLLinkElement>(selector);
  if (existing.length > 0) {
    existing.forEach((el) => {
      el.href = href;
      if (type) el.type = type;
    });
    return;
  }
  const link = document.createElement('link');
  link.rel = rel;
  if (type) link.type = type;
  if (sizes) link.setAttribute('sizes', sizes);
  link.href = href;
  document.head.appendChild(link);
}

function setMetaContent(selector: string, content: string): void {
  if (typeof document === 'undefined') return;
  const el = document.querySelector<HTMLMetaElement>(selector);
  if (el && content) {
    el.setAttribute('content', content);
  }
}

/**
 * Menerapkan logo, nama usaha, dan tagline terbaru ke:
 * - localStorage (agar tampil seketika saat halaman dibuka ulang)
 * - Favicon browser tab & Apple Touch Icon
 * - Judul tab & tag meta Open Graph
 * - Event global untuk seluruh komponen React
 */
export function applyBrandToDocument(partial: Partial<BrandSnapshot>): BrandSnapshot {
  const prev = getCachedBrand();
  const next: BrandSnapshot = {
    businessName: (partial.businessName ?? prev.businessName).trim() || DEFAULT_BRAND.businessName,
    tagline: (partial.tagline ?? prev.tagline).trim() || DEFAULT_BRAND.tagline,
    city: (partial.city ?? prev.city).trim() || DEFAULT_BRAND.city,
    logoDataUrl: partial.logoDataUrl !== undefined ? String(partial.logoDataUrl || '') : prev.logoDataUrl,
    previewTitle: partial.previewTitle !== undefined ? String(partial.previewTitle || '').trim() : prev.previewTitle,
    previewDescription:
      partial.previewDescription !== undefined
        ? String(partial.previewDescription || '').trim()
        : prev.previewDescription,
    ogPreviewUrl:
      partial.ogPreviewUrl !== undefined ? String(partial.ogPreviewUrl || '').trim() : prev.ogPreviewUrl || '',
    updatedAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(BRAND_CACHE_KEY, JSON.stringify(next));
  } catch {
    // Abaikan jika penyimpanan lokal penuh
  }

  if (typeof document !== 'undefined') {
    const fullTitle = next.previewTitle || `${next.businessName} — ${next.tagline}`;
    const fullDesc =
      next.previewDescription ||
      'Katalog Patokan Harga · Pesan Mandiri · Cek Status Pesanan · Spanduk, Buku, Brosur, Stiker, Mug & Tumbler Custom';
    document.title = fullTitle;
    setMetaContent('meta[name="description"]', fullDesc);
    setMetaContent('meta[property="og:title"]', fullTitle);
    setMetaContent('meta[property="og:description"]', fullDesc);
    setMetaContent('meta[property="og:site_name"]', next.businessName);
    setMetaContent('meta[name="twitter:title"]', fullTitle);
    setMetaContent('meta[name="twitter:description"]', fullDesc);
    setMetaContent('meta[name="apple-mobile-web-app-title"]', next.businessName);
    if (next.ogPreviewUrl && /^https?:\/\//i.test(next.ogPreviewUrl)) {
      setMetaContent('meta[property="og:image"]', next.ogPreviewUrl);
      setMetaContent('meta[name="twitter:image"]', next.ogPreviewUrl);
    }

    const iconLinks = document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]');
    if (next.logoDataUrl) {
      // Gunakan logo yang diunggah sebagai favicon aktif di seluruh tab peramban
      iconLinks.forEach((el) => el.remove());
      setOrCreateLink('icon', next.logoDataUrl);
      setOrCreateLink('shortcut icon', next.logoDataUrl);
      setOrCreateLink('apple-touch-icon', next.logoDataUrl, undefined, '180x180');
    } else {
      iconLinks.forEach((el) => el.remove());
      setOrCreateLink('icon', './favicon.svg?v=2', 'image/svg+xml');
      setOrCreateLink('icon', './favicon.png?v=2', 'image/png', '64x64');
      setOrCreateLink('apple-touch-icon', './apple-touch-icon.png?v=2', undefined, '180x180');
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<BrandSnapshot>(BRAND_UPDATED_EVENT, { detail: next }));
  }

  return next;
}

/**
 * Mengompresi gambar logo/stempel secara adaptif agar tetap tajam
 * namun selalu aman di bawah batas 50.000 karakter per sel Google Sheets.
 */
export function compressBrandImageForSheet(
  file: File,
  options?: { maxDim?: number; maxChars?: number; preferTransparent?: boolean }
): Promise<string> {
  const initialMaxDim = options?.maxDim ?? 360;
  const maxChars = options?.maxChars ?? 42000;
  const preferTransparent = options?.preferTransparent ?? true;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung. Gunakan PNG, JPG, atau WebP.'));
      img.onload = () => {
        const tryEncode = (dim: number, mime: string, quality?: number): string => {
          const scale = Math.min(1, dim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return '';
          if (mime === 'image/jpeg') {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, w, h);
          }
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, w, h);
          return quality !== undefined ? canvas.toDataURL(mime, quality) : canvas.toDataURL(mime);
        };

        // 1. Coba PNG transparan untuk ketajaman logo terbaik
        if (preferTransparent) {
          const pngFull = tryEncode(initialMaxDim, 'image/png');
          if (pngFull && pngFull.length <= maxChars) return resolve(pngFull);

          // 2. Coba WebP transparan (jauh lebih ringkas dengan transparansi tetap terjaga)
          for (const dim of [initialMaxDim, 280, 220, 180]) {
            for (const q of [0.9, 0.8, 0.7]) {
              const webp = tryEncode(dim, 'image/webp', q);
              if (webp && webp.startsWith('data:image/webp') && webp.length <= maxChars) {
                return resolve(webp);
              }
            }
          }

          // 3. Coba PNG dimensi lebih kecil
          for (const dim of [240, 180, 140]) {
            const pngSmall = tryEncode(dim, 'image/png');
            if (pngSmall && pngSmall.length <= maxChars) return resolve(pngSmall);
          }
        }

        // 4. Fallback JPEG kualitas tinggi berlatar putih
        for (const dim of [initialMaxDim, 280, 220, 180]) {
          for (const q of [0.88, 0.78, 0.68, 0.58]) {
            const jpg = tryEncode(dim, 'image/jpeg', q);
            if (jpg && jpg.length <= maxChars) return resolve(jpg);
          }
        }

        const lastResort = tryEncode(140, 'image/jpeg', 0.6);
        if (!lastResort) return reject(new Error('Gagal memproses gambar.'));
        resolve(lastResort);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar logo.'));
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawFallbackTpMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, size * 0.22);
  ctx.fillStyle = '#1E2D7D';
  ctx.fill();

  const s = size / 64;
  ctx.fillStyle = '#FFFFFF';
  // Huruf T
  ctx.fillRect(x + 12 * s, y + 16 * s, 40 * s, 9 * s);
  ctx.fillRect(x + 27.5 * s, y + 25 * s, 9 * s, 24 * s);

  // Aksen Merah kiri bawah
  ctx.fillStyle = '#D91B24';
  drawRoundedRect(ctx, x + 12 * s, y + 43 * s, 12 * s, 6 * s, 1.5 * s);
  ctx.fill();

  // Huruf P
  ctx.fillRect(x + 39 * s, y + 28 * s, 5 * s, 21 * s);
  ctx.beginPath();
  ctx.arc(x + 49.5 * s, y + 34.3 * s, 6.3 * s, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(x + 44 * s, y + 40.6 * s);
  ctx.lineTo(x + 44 * s, y + 28 * s);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#1E2D7D';
  ctx.beginPath();
  ctx.arc(x + 48.8 * s, y + 34.3 * s, 2.2 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Merender gambar kartu preview WhatsApp 1200x630 (Open Graph) lengkap dengan
 * logo terbaru yang diunggah, nama usaha, tagline, kota, dan alamat situs.
 */
export async function renderWhatsAppPreviewDataUrl(brand: BrandSnapshot, siteDomain = 'tarbiyahprinting.web.id'): Promise<string> {
  const width = 1200;
  const height = 630;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak didukung pada peramban ini.');

  // Latar belakang biru tua gradasi khas Tarbiyah Printing
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, '#162163');
  bgGrad.addColorStop(0.6, '#1E2D7D');
  bgGrad.addColorStop(1, '#101847');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Garis aksen merah di bagian atas & bawah
  ctx.fillStyle = '#D91B24';
  ctx.fillRect(0, 0, width, 12);

  // Pola geometris halus di sisi kanan
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.beginPath();
  ctx.arc(1060, 120, 260, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(217, 27, 36, 0.14)';
  ctx.beginPath();
  ctx.arc(1110, 560, 220, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Kartu putih di sisi kiri untuk logo agar kontras & jelas di WhatsApp
  const logoBoxX = 88;
  const logoBoxY = 160;
  const logoBoxSize = 260;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.25)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 12;
  drawRoundedRect(ctx, logoBoxX, logoBoxY, logoBoxSize, logoBoxSize, 42);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  if (brand.logoDataUrl) {
    try {
      const logoImg = await loadImageElement(brand.logoDataUrl);
      const pad = 26;
      const maxInner = logoBoxSize - pad * 2;
      const ratio = Math.min(maxInner / logoImg.width, maxInner / logoImg.height);
      const dw = logoImg.width * ratio;
      const dh = logoImg.height * ratio;
      const dx = logoBoxX + (logoBoxSize - dw) / 2;
      const dy = logoBoxY + (logoBoxSize - dh) / 2;
      ctx.drawImage(logoImg, dx, dy, dw, dh);
    } catch {
      drawFallbackTpMark(ctx, logoBoxX + 24, logoBoxY + 24, logoBoxSize - 48);
    }
  } else {
    drawFallbackTpMark(ctx, logoBoxX + 24, logoBoxY + 24, logoBoxSize - 48);
  }

  // Sisi Kanan: Identitas Usaha & Layanan
  const textX = 408;

  // Lencana merah kecil
  drawRoundedRect(ctx, textX, 148, 286, 42, 12);
  ctx.fillStyle = '#D91B24';
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 18px Montserrat, "Noto Sans", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(`RESMI · ${(brand.city || 'MAKASSAR').toUpperCase()}`, textX + 20, 170);

  // Nama Usaha Utama
  const businessName = (brand.businessName || 'Tarbiyah Printing').trim();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 62px Montserrat, "Noto Sans", sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(businessName, textX, 214, 710);

  // Tagline
  const tagline = (brand.tagline || 'Percetakan & Souvenir Custom').trim();
  ctx.fillStyle = '#DCE6FF';
  ctx.font = '600 30px Montserrat, "Noto Sans", sans-serif';
  ctx.fillText(tagline, textX, 296, 710);

  // Garis pemisah
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(textX, 356, 680, 2);

  // Deskripsi layanan (mengikuti teks preview link kustom bila diatur)
  const rawDesc =
    (brand.previewDescription || '').trim() ||
    'Katalog Patokan Harga · Pesan Mandiri · Cek Status Pesanan\nSpanduk, Buku, Brosur, Stiker Kemasan, Mug, Tumbler & Souvenir';
  const descLines = rawDesc.includes('\n')
    ? rawDesc.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 2)
    : rawDesc.length > 58
      ? [rawDesc.slice(0, rawDesc.lastIndexOf(' ', 58) > 20 ? rawDesc.lastIndexOf(' ', 58) : 58).trim(), rawDesc.slice(rawDesc.lastIndexOf(' ', 58) > 20 ? rawDesc.lastIndexOf(' ', 58) : 58).trim()]
      : [rawDesc];
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 22px Montserrat, "Noto Sans", sans-serif';
  if (descLines[0]) ctx.fillText(descLines[0], textX, 382, 710);
  if (descLines[1]) ctx.fillText(descLines[1], textX, 418, 710);

  // Bar bawah domain & status siap melayani
  drawRoundedRect(ctx, textX, 476, 370, 56, 16);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(siteDomain, textX + 24, 505);

  return canvas.toDataURL('image/jpeg', 0.92);
}

/**
 * Merender ikon persegi (favicon / ikon PWA) dari logo terbaru.
 */
export async function renderSquareBrandIconDataUrl(logoDataUrl: string, size = 512): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak didukung.');

  drawRoundedRect(ctx, 0, 0, size, size, Math.round(size * 0.2));
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  if (logoDataUrl) {
    try {
      const img = await loadImageElement(logoDataUrl);
      const pad = Math.round(size * 0.12);
      const maxInner = size - pad * 2;
      const ratio = Math.min(maxInner / img.width, maxInner / img.height);
      const dw = img.width * ratio;
      const dh = img.height * ratio;
      ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
      return canvas.toDataURL('image/png');
    } catch {
      // fallback di bawah
    }
  }

  drawFallbackTpMark(ctx, 0, 0, size);
  return canvas.toDataURL('image/png');
}

export function triggerDownloadDataUrl(dataUrl: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
