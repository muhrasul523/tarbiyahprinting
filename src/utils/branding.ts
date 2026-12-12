import type { PreviewAspectRatio } from '../types';

export interface PreviewAspectOption {
  value: PreviewAspectRatio;
  label: string;
  shortLabel: string;
  orientation: 'Landscape' | 'Persegi' | 'Portrait';
  width: number;
  height: number;
  hint: string;
}

export const PREVIEW_ASPECT_OPTIONS: PreviewAspectOption[] = [
  {
    value: '1.91:1',
    label: 'Standar WA (1.91:1)',
    shortLabel: '1.91:1',
    orientation: 'Landscape',
    width: 1200,
    height: 630,
    hint: '1200×630 · Direkomendasikan WhatsApp',
  },
  {
    value: '16:9',
    label: 'Landscape 16:9',
    shortLabel: '16:9',
    orientation: 'Landscape',
    width: 1280,
    height: 720,
    hint: '1280×720 · Lebar Sinematik',
  },
  {
    value: '5:4',
    label: 'Landscape 5:4',
    shortLabel: '5:4',
    orientation: 'Landscape',
    width: 1000,
    height: 800,
    hint: '1000×800 · Ringkas & Proporsional',
  },
  {
    value: '1:1',
    label: 'Persegi 1:1',
    shortLabel: '1:1',
    orientation: 'Persegi',
    width: 1000,
    height: 1000,
    hint: '1000×1000 · Kotak Simetris',
  },
  {
    value: '4:5',
    label: 'Portrait 4:5',
    shortLabel: '4:5',
    orientation: 'Portrait',
    width: 880,
    height: 1100,
    hint: '880×1100 · Tegak Ringkas',
  },
  {
    value: '3:4',
    label: 'Portrait 3:4',
    shortLabel: '3:4',
    orientation: 'Portrait',
    width: 900,
    height: 1200,
    hint: '900×1200 · Tegak Penuh',
  },
];

export function getPreviewDimensions(ratio?: PreviewAspectRatio | string): PreviewAspectOption {
  const found = PREVIEW_ASPECT_OPTIONS.find((opt) => opt.value === ratio);
  return found || PREVIEW_ASPECT_OPTIONS[0];
}

export interface BrandSnapshot {
  businessName: string;
  tagline: string;
  city: string;
  logoDataUrl: string;
  previewTitle?: string;
  previewDescription?: string;
  previewBadgeEnabled?: boolean;
  previewBadgeText?: string;
  previewAspectRatio?: PreviewAspectRatio;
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
  previewDescription:
    'Katalog Patokan Harga · Pesan Mandiri · Cek Status Pesanan · Spanduk, Buku, Brosur, Stiker, Mug & Tumbler Custom',
  previewBadgeEnabled: false,
  previewBadgeText: '',
  previewAspectRatio: '1.91:1',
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
      previewBadgeEnabled: Boolean(parsed.previewBadgeEnabled),
      previewBadgeText: String(parsed.previewBadgeText || ''),
      previewAspectRatio: getPreviewDimensions(parsed.previewAspectRatio).value,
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
    previewBadgeEnabled:
      partial.previewBadgeEnabled !== undefined
        ? Boolean(partial.previewBadgeEnabled)
        : Boolean(prev.previewBadgeEnabled),
    previewBadgeText:
      partial.previewBadgeText !== undefined ? String(partial.previewBadgeText || '').trim() : prev.previewBadgeText || '',
    previewAspectRatio:
      partial.previewAspectRatio !== undefined
        ? getPreviewDimensions(partial.previewAspectRatio).value
        : getPreviewDimensions(prev.previewAspectRatio).value,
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
    const dim = getPreviewDimensions(next.previewAspectRatio);
    document.title = fullTitle;
    setMetaContent('meta[name="description"]', fullDesc);
    setMetaContent('meta[property="og:title"]', fullTitle);
    setMetaContent('meta[property="og:description"]', fullDesc);
    setMetaContent('meta[property="og:site_name"]', next.businessName);
    setMetaContent('meta[property="og:image:width"]', String(dim.width));
    setMetaContent('meta[property="og:image:height"]', String(dim.height));
    setMetaContent('meta[name="twitter:title"]', fullTitle);
    setMetaContent('meta[name="twitter:description"]', fullDesc);
    setMetaContent('meta[name="apple-mobile-web-app-title"]', next.businessName);
    if (next.ogPreviewUrl && /^https?:\/\//i.test(next.ogPreviewUrl)) {
      setMetaContent('meta[property="og:image"]', next.ogPreviewUrl);
      setMetaContent('meta[property="og:image:url"]', next.ogPreviewUrl);
      setMetaContent('meta[property="og:image:secure_url"]', next.ogPreviewUrl);
      setMetaContent('meta[name="twitter:image"]', next.ogPreviewUrl);
    }

    const iconLinks = document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]');
    if (next.logoDataUrl) {
      iconLinks.forEach((el) => el.remove());
      setOrCreateLink('icon', next.logoDataUrl);
      setOrCreateLink('shortcut icon', next.logoDataUrl);
      setOrCreateLink('apple-touch-icon', next.logoDataUrl, undefined, '180x180');
    } else {
      iconLinks.forEach((el) => el.remove());
      setOrCreateLink('icon', './favicon.svg?v=3', 'image/svg+xml');
      setOrCreateLink('icon', './favicon.png?v=3', 'image/png', '64x64');
      setOrCreateLink('apple-touch-icon', './apple-touch-icon.png?v=3', undefined, '180x180');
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

        if (preferTransparent) {
          const pngFull = tryEncode(initialMaxDim, 'image/png');
          if (pngFull && pngFull.length <= maxChars) return resolve(pngFull);

          for (const dim of [initialMaxDim, 280, 220, 180]) {
            for (const q of [0.9, 0.8, 0.7]) {
              const webp = tryEncode(dim, 'image/webp', q);
              if (webp && webp.startsWith('data:image/webp') && webp.length <= maxChars) {
                return resolve(webp);
              }
            }
          }

          for (const dim of [240, 180, 140]) {
            const pngSmall = tryEncode(dim, 'image/png');
            if (pngSmall && pngSmall.length <= maxChars) return resolve(pngSmall);
          }
        }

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

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const paragraphs = text
    .split('\n')
    .map((p) => p.trim())
    .filter(Boolean);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
        if (lines.length >= maxLines) break;
      }
    }
    if (current && lines.length < maxLines) {
      lines.push(current);
    }
    if (lines.length >= maxLines) break;
  }

  return lines.slice(0, maxLines);
}

/**
 * Merender gambar kartu preview WhatsApp (Open Graph) sesuai rasio pilihan
 * (1.91:1, 16:9, 5:4, 1:1, 4:5, 3:4) lengkap dengan logo terbaru, nama usaha,
 * tagline, lencana opsional (show/hide), deskripsi, dan domain situs.
 */
export async function renderWhatsAppPreviewDataUrl(
  brand: BrandSnapshot,
  siteDomain = 'tarbiyahprinting.web.id'
): Promise<string> {
  const dim = getPreviewDimensions(brand.previewAspectRatio);
  const width = dim.width;
  const height = dim.height;
  const isStacked = height >= width; // 1:1, 4:5, 3:4 menggunakan tata letak vertikal terpusat
  const isCompactLandscape = !isStacked && width / height < 1.5; // 5:4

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

  // Garis aksen merah di bagian atas
  ctx.fillStyle = '#D91B24';
  ctx.fillRect(0, 0, width, Math.max(10, Math.round(height * 0.018)));

  // Pola geometris halus
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.beginPath();
  ctx.arc(width * 0.88, height * 0.18, Math.min(width, height) * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(217, 27, 36, 0.14)';
  ctx.beginPath();
  ctx.arc(width * 0.92, height * 0.88, Math.min(width, height) * 0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const businessName = (brand.businessName || 'Tarbiyah Printing').trim();
  const tagline = (brand.tagline || 'Percetakan & Souvenir Custom').trim();
  const badgeText = brand.previewBadgeEnabled ? String(brand.previewBadgeText || '').trim() : '';
  const rawDesc =
    (brand.previewDescription || '').trim() ||
    'Katalog Patokan Harga · Pesan Mandiri · Cek Status Pesanan\nSpanduk, Buku, Brosur, Stiker Kemasan, Mug, Tumbler & Souvenir';

  // Helper menggambar kotak logo
  const drawLogoCard = async (x: number, y: number, size: number) => {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.25)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 12;
    drawRoundedRect(ctx, x, y, size, size, Math.round(size * 0.16));
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();

    if (brand.logoDataUrl) {
      try {
        const logoImg = await loadImageElement(brand.logoDataUrl);
        const pad = Math.round(size * 0.1);
        const maxInner = size - pad * 2;
        const ratio = Math.min(maxInner / logoImg.width, maxInner / logoImg.height);
        const dw = logoImg.width * ratio;
        const dh = logoImg.height * ratio;
        ctx.drawImage(logoImg, x + (size - dw) / 2, y + (size - dh) / 2, dw, dh);
        return;
      } catch {
        // fallback ke logo TP bawaan
      }
    }
    const pad = Math.round(size * 0.09);
    drawFallbackTpMark(ctx, x + pad, y + pad, size - pad * 2);
  };

  if (isStacked) {
    // TATA LETAK VERTIKAL TERPUSAT (1:1, 4:5, 3:4)
    const centerX = width / 2;
    const maxTextW = Math.round(width * 0.82);
    const logoSize = Math.round(Math.min(width, height) * 0.25);

    ctx.font = '500 24px Montserrat, "Noto Sans", sans-serif';
    const descLines = wrapCanvasText(ctx, rawDesc, maxTextW, 3);

    const badgeBlockH = badgeText ? 58 : 0;
    const totalContentH = logoSize + 36 + badgeBlockH + 68 + 44 + 26 + descLines.length * 34 + 36 + 58;
    let curY = Math.max(Math.round(height * 0.08), Math.round((height - totalContentH) / 2));

    await drawLogoCard(Math.round(centerX - logoSize / 2), curY, logoSize);
    curY += logoSize + 36;

    // Lencana opsional (tengah)
    if (badgeText) {
      ctx.font = '700 19px Montserrat, "Noto Sans", sans-serif';
      const badgeW = Math.min(maxTextW, Math.max(150, Math.round(ctx.measureText(badgeText.toUpperCase()).width + 44)));
      drawRoundedRect(ctx, Math.round(centerX - badgeW / 2), curY, badgeW, 42, 12);
      ctx.fillStyle = '#D91B24';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText.toUpperCase(), centerX, curY + 22, badgeW - 24);
      curY += 58;
    }

    // Nama Usaha
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 58px Montserrat, "Noto Sans", sans-serif';
    ctx.fillText(businessName, centerX, curY, maxTextW);
    curY += 72;

    // Tagline
    ctx.fillStyle = '#DCE6FF';
    ctx.font = '600 30px Montserrat, "Noto Sans", sans-serif';
    ctx.fillText(tagline, centerX, curY, maxTextW);
    curY += 50;

    // Garis pemisah
    const divW = Math.round(width * 0.44);
    ctx.fillStyle = 'rgba(255,255,255,0.24)';
    ctx.fillRect(Math.round(centerX - divW / 2), curY, divW, 2);
    curY += 24;

    // Deskripsi
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 24px Montserrat, "Noto Sans", sans-serif';
    for (const line of descLines) {
      ctx.fillText(line, centerX, curY, maxTextW);
      curY += 35;
    }
    curY += 28;

    // Bar domain di bawah
    ctx.font = '700 23px "JetBrains Mono", monospace';
    const domainW = Math.min(maxTextW, Math.max(330, Math.round(ctx.measureText(siteDomain).width + 64)));
    drawRoundedRect(ctx, Math.round(centerX - domainW / 2), curY, domainW, 56, 16);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.textBaseline = 'middle';
    ctx.fillText(siteDomain, centerX, curY + 29, domainW - 32);
    ctx.textAlign = 'left';
  } else {
    // TATA LETAK LANDSCAPE (1.91:1, 16:9, 5:4)
    const padX = Math.round(width * 0.072);
    const logoBoxSize = isCompactLandscape ? Math.round(width * 0.24) : Math.round(Math.min(265, height * 0.41));
    const logoBoxX = padX;
    const logoBoxY = Math.round((height - logoBoxSize) / 2);

    await drawLogoCard(logoBoxX, logoBoxY, logoBoxSize);

    const textX = logoBoxX + logoBoxSize + Math.round(width * 0.05);
    const maxTextW = width - textX - padX;

    ctx.textAlign = 'left';
    ctx.font = `500 ${isCompactLandscape ? 21 : 22}px Montserrat, "Noto Sans", sans-serif`;
    const descLines = wrapCanvasText(ctx, rawDesc, maxTextW, isCompactLandscape ? 3 : 2);

    const titleSize = isCompactLandscape ? 50 : 60;
    const taglineSize = isCompactLandscape ? 26 : 30;
    const badgeBlockH = badgeText ? 58 : 0;
    const totalTextH = badgeBlockH + (titleSize + 18) + (taglineSize + 24) + 26 + descLines.length * 34 + 34 + 54;
    let curY = Math.max(48, Math.round((height - totalTextH) / 2));

    // Lencana opsional (hanya jika diaktifkan & ada teksnya)
    if (badgeText) {
      ctx.font = '700 18px Montserrat, "Noto Sans", sans-serif';
      const badgeLabel = badgeText.toUpperCase();
      const badgeW = Math.min(maxTextW, Math.max(140, Math.round(ctx.measureText(badgeLabel).width + 40)));
      drawRoundedRect(ctx, textX, curY, badgeW, 40, 12);
      ctx.fillStyle = '#D91B24';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeLabel, textX + 20, curY + 21, badgeW - 36);
      curY += 58;
    }

    // Nama Usaha Utama
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${titleSize}px Montserrat, "Noto Sans", sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillText(businessName, textX, curY, maxTextW);
    curY += titleSize + 18;

    // Tagline
    ctx.fillStyle = '#DCE6FF';
    ctx.font = `600 ${taglineSize}px Montserrat, "Noto Sans", sans-serif`;
    ctx.fillText(tagline, textX, curY, maxTextW);
    curY += taglineSize + 24;

    // Garis pemisah
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(textX, curY, Math.min(680, maxTextW), 2);
    curY += 24;

    // Deskripsi
    ctx.fillStyle = '#CBD5E1';
    ctx.font = `500 ${isCompactLandscape ? 21 : 22}px Montserrat, "Noto Sans", sans-serif`;
    for (const line of descLines) {
      ctx.fillText(line, textX, curY, maxTextW);
      curY += 34;
    }
    curY += 26;

    // Bar domain di bawah
    ctx.font = '700 22px "JetBrains Mono", monospace';
    const domainW = Math.min(maxTextW, Math.max(330, Math.round(ctx.measureText(siteDomain).width + 52)));
    drawRoundedRect(ctx, textX, curY, domainW, 54, 16);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.textBaseline = 'middle';
    ctx.fillText(siteDomain, textX + 24, curY + 28, domainW - 44);
  }

  // Pastikan ukuran JPEG selalu di bawah batas ~250KB agar WhatsApp 100% menampilkan pratinjau
  let quality = 0.9;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length > 340000 && quality > 0.65) {
    quality = Number((quality - 0.08).toFixed(2));
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  return dataUrl;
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
