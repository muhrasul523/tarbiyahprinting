import type { AppSettings, Invoice } from '../types';
import {
  computeOrderPricing,
  formatDateId,
  formatDiscountLabel,
  formatNumber,
  formatRecipientDisplay,
  formatRupiah,
  formatWaDisplay,
} from './formatters';

const imageCache = new Map<string, HTMLImageElement | null>();

function loadImage(src: string): Promise<HTMLImageElement | null> {
  const key = String(src || '').trim();
  if (!key) return Promise.resolve(null);
  if (imageCache.has(key)) {
    return Promise.resolve(imageCache.get(key) ?? null);
  }
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (val: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      imageCache.set(key, val);
      resolve(val);
    };
    const timer = window.setTimeout(() => finish(null), 1500);
    if (!key.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = key;
  });
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const rawParagraphs = String(text || '')
    .replace(/\r/g, '')
    .split('\n');
  const lines: string[] = [];

  for (const para of rawParagraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = '';

    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
        continue;
      }

      if (current) {
        lines.push(current);
        current = '';
      }

      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        let chunk = '';
        for (const ch of word) {
          const nextChunk = chunk + ch;
          if (ctx.measureText(nextChunk).width > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk = nextChunk;
          }
        }
        current = chunk;
      }
    }
    if (current) lines.push(current);
  }

  return lines;
}

/**
 * Merender PNG Nota ringkas, proporsional, berhuruf besar, serta bebas pemotongan teks
 * (seluruh nama barang, add-on, ukuran/keterangan, alamat, rekening, dan catatan dibungkus penuh).
 */
async function renderInvoiceCanvas(invoice: Invoice, settings: AppSettings): Promise<HTMLCanvasElement> {
  const pricing = computeOrderPricing(invoice.items, invoice.discountType, invoice.discountValue, invoice.discount);
  const width = 1000;
  const padX = 48;
  const innerW = width - padX * 2;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) throw new Error('Canvas tidak tersedia di browser ini.');

  const isPaid = invoice.paymentStatus === 'LUNAS';
  const navy = '#1E2D7D';
  const red = '#D91B24';
  const emerald = '#059669';
  const statusColor = isPaid ? emerald : red;
  const slate900 = '#0F172A';
  const slate600 = '#475569';
  const slate200 = '#E2E8F0';
  const slate50 = '#F8FAFC';

  const colX = {
    produk: padX + 16,
    ukuran: padX + 344,
    qty: padX + 640,
    harga: padX + 768,
    subtotal: width - padX - 16,
  };
  const colProdW = 312;
  const colSpecW = 216;

  // Hitung tinggi teks alamat, penerima, catatan, & footer tanpa pemotongan slice(0, 2)
  mCtx.font = '500 14px Montserrat, sans-serif';
  const addrLines = wrapText(mCtx, settings.address || settings.city || 'Makassar', 430);
  const effectiveAddrLines = addrLines.length > 0 ? addrLines : [settings.city || 'Makassar'];

  mCtx.font = '700 20px Montserrat, sans-serif';
  const recipientDisplay = formatRecipientDisplay(invoice.customerName, invoice.customerGender);
  const recipientLines = wrapText(mCtx, recipientDisplay, innerW - 310);
  const effectiveRecipientLines = recipientLines.length > 0 ? recipientLines : ['-'];

  mCtx.font = '500 14px Montserrat, sans-serif';
  const invoiceNoteLines = invoice.notes ? wrapText(mCtx, invoice.notes, 540) : [];
  mCtx.font = '500 13px Montserrat, sans-serif';
  const footerNoteLines = settings.invoiceFooterNote ? wrapText(mCtx, settings.invoiceFooterNote, 540) : [];

  interface PreparedItemLayout {
    nameLines: string[];
    addonLines: string[];
    discLine: string;
    specLines: string[];
    rowHeight: number;
  }

  const preparedItems: PreparedItemLayout[] = pricing.items.map((item) => {
    mCtx.font = '700 16px Montserrat, sans-serif';
    const nameLines = wrapText(mCtx, item.productName || 'Produk Cetak', colProdW);
    const safeNameLines = nameLines.length > 0 ? nameLines : ['Produk Cetak'];

    mCtx.font = '500 13px Montserrat, sans-serif';
    const addonLines: string[] = [];
    (item.addons || []).forEach((addon) => {
      const addonText = `+ ${addon.name} (${formatNumber(addon.qty)} ${addon.unit} × ${formatRupiah(addon.unitPrice)} = ${formatRupiah(addon.subtotal)})`;
      addonLines.push(...wrapText(mCtx, addonText, colProdW));
    });

    const discLine = formatDiscountLabel(item.discountType, item.discountValue, item.discountAmount);

    mCtx.font = '500 15px Montserrat, sans-serif';
    const specLines = wrapText(mCtx, item.sizeSpec || '-', colSpecW);
    const safeSpecLines = specLines.length > 0 ? specLines : ['-'];

    const leftH =
      safeNameLines.length * 21 +
      (addonLines.length > 0 ? 4 + addonLines.length * 18 : 0) +
      (discLine ? 4 + 18 : 0);
    const rightSpecH = safeSpecLines.length * 20;
    const priceRightH = discLine ? 48 : 24;
    const contentH = Math.max(leftH, rightSpecH, priceRightH);
    const rowHeight = Math.max(58, 16 + contentH + 16);

    return {
      nameLines: safeNameLines,
      addonLines,
      discLine,
      specLines: safeSpecLines,
      rowHeight,
    };
  });

  const totalItemsHeight = preparedItems.reduce((s, it) => s + it.rowHeight, 0);

  const extraDiscountRows = (pricing.itemDiscountTotal > 0 ? 2 : 0) + (pricing.discount > 0 ? 2 : 0);
  const totalRowBoxH = 114 + extraDiscountRows * 32;

  const banks = settings.bankAccounts || [];
  const rightBoxW = 420;
  const leftBoxW = innerW - rightBoxW - 20;
  const bankLayouts = banks.map((b) => {
    mCtx.font = '700 15px Montserrat, sans-serif';
    const line1 = wrapText(mCtx, `${b.bankName} — ${b.accountNumber}`, leftBoxW - 36);
    mCtx.font = '500 13px Montserrat, sans-serif';
    const line2 = wrapText(mCtx, `a.n. ${b.accountHolder}`, leftBoxW - 36);
    const heightNeeded = line1.length * 19 + line2.length * 17 + 10;
    return { line1, line2, heightNeeded };
  });
  const banksContentH =
    bankLayouts.length === 0 ? 32 : bankLayouts.reduce((sum, b) => sum + b.heightNeeded, 0);
  const bankBoxH = Math.max(totalRowBoxH, 56 + banksContentH + 14);
  const middleBoxH = Math.max(totalRowBoxH, bankBoxH);

  const footerTextH =
    (invoiceNoteLines.length > 0 ? 22 + invoiceNoteLines.length * 20 + 10 : 0) +
    (footerNoteLines.length > 0 ? footerNoteLines.length * 19 + 8 : 0);
  const sigBoxH = 128;
  const bottomAreaH = Math.max(footerTextH, sigBoxH);

  const headerSectionH = Math.max(122, 82 + effectiveAddrLines.length * 18 + 28);
  const recipientH = 66 + effectiveRecipientLines.length * 26;
  const tableHeaderH = 48;

  const height =
    14 + // top bar
    32 + // top padding
    headerSectionH +
    20 + // divider gap
    recipientH +
    22 + // gap to table
    tableHeaderH +
    totalItemsHeight +
    20 + // gap to summary
    middleBoxH +
    24 + // gap to footer
    bottomAreaH +
    28 + // bottom padding
    10; // bottom accent bar

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak tersedia di browser ini.');

  const [logoImg, stampImg] = await Promise.all([
    loadImage(settings.logoDataUrl || ''),
    loadImage(settings.stampDataUrl || ''),
  ]);

  // Latar belakang putih bersih
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Garis aksen atas
  ctx.fillStyle = navy;
  ctx.fillRect(0, 0, width * 0.72, 14);
  ctx.fillStyle = red;
  ctx.fillRect(width * 0.72, 0, width * 0.28, 14);

  let y = 46;

  // Header Kiri: Logo + Nama Usaha
  if (logoImg) {
    const ratio = Math.min(82 / logoImg.width, 82 / logoImg.height);
    ctx.drawImage(logoImg, padX, y, logoImg.width * ratio, logoImg.height * ratio);
  } else {
    ctx.fillStyle = navy;
    ctx.beginPath();
    ctx.roundRect(padX, y, 78, 78, 16);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 38px Montserrat, sans-serif';
    ctx.fillText('T', padX + 14, y + 54);
    ctx.fillStyle = red;
    ctx.fillText('P', padX + 40, y + 54);
  }

  const brandX = padX + 96;
  ctx.fillStyle = navy;
  ctx.font = '800 30px Montserrat, sans-serif';
  ctx.fillText(settings.businessName || 'Tarbiyah Printing', brandX, y + 28);

  ctx.fillStyle = red;
  ctx.font = '700 16px Montserrat, sans-serif';
  ctx.fillText(settings.tagline || 'Percetakan & Souvenir Custom', brandX, y + 52);

  ctx.fillStyle = slate600;
  ctx.font = '500 14px Montserrat, sans-serif';
  let addrY = y + 74;
  effectiveAddrLines.forEach((line) => {
    ctx.fillText(line, brandX, addrY);
    addrY += 18;
  });
  ctx.fillText(`WA: ${formatWaDisplay(settings.whatsappAdmin)}`, brandX, addrY + 2);

  // Header Kanan: Tanggal, Nomor Nota, Lencana LUNAS
  ctx.textAlign = 'right';
  ctx.fillStyle = slate600;
  ctx.font = '600 15px Montserrat, sans-serif';
  ctx.fillText(`${settings.city || 'Makassar'}, ${formatDateId(invoice.issuedAt)}`, width - padX, y + 20);

  ctx.fillStyle = navy;
  ctx.font = '800 20px "JetBrains Mono", monospace';
  ctx.fillText(invoice.invoiceNumber, width - padX, y + 50);

  const badgeText = isPaid ? 'SELESAI · LUNAS' : 'BELUM LUNAS';
  ctx.font = '800 15px Montserrat, sans-serif';
  const badgeW = ctx.measureText(badgeText).width + 30;
  ctx.fillStyle = statusColor;
  ctx.beginPath();
  ctx.roundRect(width - padX - badgeW, y + 66, badgeW, 34, 9);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(badgeText, width - padX - 15, y + 88);
  ctx.textAlign = 'left';

  y += headerSectionH;

  // Pembatas halus
  ctx.strokeStyle = slate200;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();

  y += 20;

  // Kotak Penerima
  ctx.fillStyle = slate50;
  ctx.beginPath();
  ctx.roundRect(padX, y, innerW, recipientH, 14);
  ctx.fill();
  ctx.strokeStyle = slate200;
  ctx.stroke();

  ctx.fillStyle = red;
  ctx.font = '700 13px Montserrat, sans-serif';
  ctx.fillText('KEPADA YTH.', padX + 20, y + 26);

  ctx.fillStyle = slate900;
  ctx.font = '700 20px Montserrat, sans-serif';
  let recY = y + 53;
  effectiveRecipientLines.forEach((line) => {
    ctx.fillText(line, padX + 20, recY);
    recY += 26;
  });

  ctx.fillStyle = slate600;
  ctx.font = '500 15px Montserrat, sans-serif';
  ctx.fillText(`WhatsApp: ${formatWaDisplay(invoice.customerWa)}`, padX + 20, recY - 2);

  ctx.textAlign = 'right';
  ctx.fillStyle = slate600;
  ctx.font = '600 14px Montserrat, sans-serif';
  ctx.fillText(`Kode Pesanan: ${invoice.orderCode}`, width - padX - 20, y + 34);
  ctx.fillStyle = slate900;
  ctx.font = '700 14px Montserrat, sans-serif';
  ctx.fillText('Admin', width - padX - 20, y + 60);
  ctx.textAlign = 'left';

  y += recipientH + 22;

  // Tabel Rincian Barang
  ctx.fillStyle = navy;
  ctx.beginPath();
  ctx.roundRect(padX, y, innerW, tableHeaderH, [10, 10, 0, 0]);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 14px Montserrat, sans-serif';
  ctx.fillText('BARANG / PRODUK', colX.produk, y + 30);
  ctx.fillText('UKURAN / KETERANGAN', colX.ukuran, y + 30);
  ctx.textAlign = 'right';
  ctx.fillText('QTY', colX.qty, y + 30);
  ctx.fillText('HARGA', colX.harga, y + 30);
  ctx.fillText('SUBTOTAL', colX.subtotal, y + 30);
  ctx.textAlign = 'left';

  y += tableHeaderH;

  pricing.items.forEach((item, idx) => {
    const layout = preparedItems[idx];
    const rh = layout.rowHeight;
    const gross = item.grossSubtotal ?? item.qty * item.unitPrice;
    if (idx % 2 === 1) {
      ctx.fillStyle = slate50;
      ctx.fillRect(padX, y, innerW, rh);
    }
    ctx.strokeStyle = slate200;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, y + rh);
    ctx.lineTo(width - padX, y + rh);
    ctx.stroke();

    // Kolom 1: Produk, Add-ons, & Diskon Item (tanpa pemotongan)
    let leftY = y + 28;
    ctx.fillStyle = slate900;
    ctx.font = '700 16px Montserrat, sans-serif';
    layout.nameLines.forEach((line) => {
      ctx.fillText(line, colX.produk, leftY);
      leftY += 21;
    });

    if (layout.addonLines.length > 0) {
      leftY += 2;
      ctx.fillStyle = navy;
      ctx.font = '600 13px Montserrat, sans-serif';
      layout.addonLines.forEach((line) => {
        ctx.fillText(line, colX.produk, leftY);
        leftY += 18;
      });
    }

    if (layout.discLine) {
      leftY += 2;
      ctx.fillStyle = red;
      ctx.font = '700 13px Montserrat, sans-serif';
      ctx.fillText(layout.discLine, colX.produk, leftY);
    }

    // Kolom 2: Ukuran / Keterangan (tanpa pemotongan)
    let specY = y + 28;
    ctx.fillStyle = slate600;
    ctx.font = '500 15px Montserrat, sans-serif';
    layout.specLines.forEach((line) => {
      ctx.fillText(line, colX.ukuran, specY);
      specY += 20;
    });

    // Kolom 3, 4, 5: Qty, Harga, Subtotal
    ctx.textAlign = 'right';
    ctx.fillStyle = slate900;
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.fillText(`${formatNumber(item.qty)} ${item.unit || ''}`.trim(), colX.qty, y + 30);
    ctx.fillText(formatRupiah(item.unitPrice), colX.harga, y + 30);
    if (layout.discLine) {
      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 13px "JetBrains Mono", monospace';
      const grossText = formatRupiah(gross);
      ctx.fillText(grossText, colX.subtotal, y + 24);
      const gw = ctx.measureText(grossText).width;
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(colX.subtotal - gw, y + 19);
      ctx.lineTo(colX.subtotal, y + 19);
      ctx.stroke();

      ctx.fillStyle = slate900;
      ctx.font = '700 16px "JetBrains Mono", monospace';
      ctx.fillText(formatRupiah(item.subtotal), colX.subtotal, y + 48);
    } else {
      ctx.font = '700 16px "JetBrains Mono", monospace';
      ctx.fillText(formatRupiah(item.subtotal), colX.subtotal, y + 30);
    }
    ctx.textAlign = 'left';

    y += rh;
  });

  y += 20;

  // Kotak Rekening (Kiri) + Ringkasan Total Pembayaran (Kanan)
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(padX, y, leftBoxW, middleBoxH, 14);
  ctx.fill();
  ctx.strokeStyle = slate200;
  ctx.stroke();

  ctx.fillStyle = navy;
  ctx.font = '700 14px Montserrat, sans-serif';
  ctx.fillText('REKENING PEMBAYARAN', padX + 18, y + 28);

  let bankY = y + 54;
  if (bankLayouts.length === 0) {
    ctx.fillStyle = slate600;
    ctx.font = '500 14px Montserrat, sans-serif';
    ctx.fillText('Pembayaran langsung / transfer ke rekening toko.', padX + 18, bankY);
  } else {
    bankLayouts.forEach((bl) => {
      ctx.fillStyle = slate900;
      ctx.font = '700 15px Montserrat, sans-serif';
      bl.line1.forEach((l) => {
        ctx.fillText(l, padX + 18, bankY);
        bankY += 19;
      });
      ctx.fillStyle = slate600;
      ctx.font = '500 13px Montserrat, sans-serif';
      bl.line2.forEach((l) => {
        ctx.fillText(l, padX + 18, bankY);
        bankY += 17;
      });
      bankY += 10;
    });
  }

  const summaryX = width - padX - rightBoxW;
  ctx.fillStyle = slate50;
  ctx.beginPath();
  ctx.roundRect(summaryX, y, rightBoxW, middleBoxH, 14);
  ctx.fill();
  ctx.strokeStyle = slate200;
  ctx.stroke();

  const drawSummaryRow = (label: string, val: string, rowY: number, isGrand = false, color = slate900) => {
    ctx.fillStyle = isGrand ? navy : slate600;
    ctx.font = isGrand ? '800 18px Montserrat, sans-serif' : '600 15px Montserrat, sans-serif';
    ctx.fillText(label, summaryX + 20, rowY);
    ctx.textAlign = 'right';
    ctx.fillStyle = color;
    ctx.font = isGrand ? '800 24px "JetBrains Mono", monospace' : '700 16px "JetBrains Mono", monospace';
    ctx.fillText(val, width - padX - 20, rowY);
    ctx.textAlign = 'left';
  };

  let sRowY = y + 34;
  drawSummaryRow('Total Jumlah', `${formatNumber(invoice.totalQty)} item`, sRowY);
  sRowY += 32;

  if (pricing.itemDiscountTotal > 0) {
    drawSummaryRow('Harga Awal', formatRupiah(pricing.grossTotal), sRowY, false, slate600);
    sRowY += 32;
    drawSummaryRow('Diskon Item', `-${formatRupiah(pricing.itemDiscountTotal)}`, sRowY, false, red);
    sRowY += 32;
  }

  if (pricing.discount > 0) {
    drawSummaryRow('Subtotal', formatRupiah(pricing.subtotal), sRowY, false, slate900);
    sRowY += 32;
    const discLabel =
      pricing.discountType === 'PERCENT' ? `Diskon (${pricing.discountValue}%)` : 'Potongan Harga';
    drawSummaryRow(discLabel, `-${formatRupiah(pricing.discount)}`, sRowY, false, red);
    sRowY += 32;
  }

  ctx.strokeStyle = slate200;
  ctx.beginPath();
  ctx.moveTo(summaryX + 20, sRowY - 14);
  ctx.lineTo(width - padX - 20, sRowY - 14);
  ctx.stroke();

  drawSummaryRow(
    isPaid ? 'Total Pembayaran' : 'Total Tagihan',
    formatRupiah(invoice.grandTotal),
    sRowY + 14,
    true,
    statusColor
  );

  y += middleBoxH + 24;

  // Catatan & Stempel Hormat Kami (Kompak, tanpa pemotongan)
  let leftFootY = y + 4;
  if (invoiceNoteLines.length > 0) {
    ctx.fillStyle = navy;
    ctx.font = '700 14px Montserrat, sans-serif';
    ctx.fillText('Catatan:', padX, leftFootY);
    leftFootY += 20;
    ctx.fillStyle = slate600;
    ctx.font = '500 14px Montserrat, sans-serif';
    invoiceNoteLines.forEach((line) => {
      ctx.fillText(line, padX, leftFootY);
      leftFootY += 20;
    });
    leftFootY += 8;
  }

  if (footerNoteLines.length > 0) {
    ctx.fillStyle = slate600;
    ctx.font = '500 13px Montserrat, sans-serif';
    footerNoteLines.forEach((line) => {
      ctx.fillText(line, padX, leftFootY);
      leftFootY += 19;
    });
  }

  const sigCenterX = width - padX - 130;
  ctx.textAlign = 'center';
  ctx.fillStyle = slate600;
  ctx.font = '600 14px Montserrat, sans-serif';
  ctx.fillText('Hormat Kami,', sigCenterX, y + 6);

  if (stampImg) {
    const ratio = Math.min(150 / stampImg.width, 72 / stampImg.height);
    const sw = stampImg.width * ratio;
    const sh = stampImg.height * ratio;
    ctx.drawImage(stampImg, sigCenterX - sw / 2, y + 14, sw, sh);
  } else {
    ctx.save();
    ctx.translate(sigCenterX, y + 52);
    ctx.rotate(-0.08);
    ctx.strokeStyle = statusColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-78, -20, 156, 40, 8);
    ctx.stroke();
    ctx.fillStyle = statusColor;
    ctx.font = '800 15px Montserrat, sans-serif';
    ctx.fillText(isPaid ? 'LUNAS' : 'BELUM LUNAS', 0, -1);
    ctx.font = '700 10px Montserrat, sans-serif';
    ctx.fillText((settings.businessName || 'TARBIYAH PRINTING').toUpperCase().slice(0, 20), 0, 13);
    ctx.restore();
  }

  ctx.fillStyle = slate900;
  ctx.font = '700 15px Montserrat, sans-serif';
  ctx.fillText(settings.businessName || 'Admin', sigCenterX, y + 108);
  ctx.textAlign = 'left';

  // Garis aksen bawah
  ctx.fillStyle = red;
  ctx.fillRect(0, height - 10, width * 0.28, 10);
  ctx.fillStyle = navy;
  ctx.fillRect(width * 0.28, height - 10, width * 0.72, 10);

  return canvas;
}

export async function renderInvoiceToBlob(invoice: Invoice, settings: AppSettings): Promise<Blob> {
  const canvas = await renderInvoiceCanvas(invoice, settings);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Gagal membuat berkas gambar nota.'));
        }
      },
      'image/png',
      1
    );
  });
}

export async function renderInvoiceToDataUrl(invoice: Invoice, settings: AppSettings): Promise<string> {
  const canvas = await renderInvoiceCanvas(invoice, settings);
  return canvas.toDataURL('image/png');
}
