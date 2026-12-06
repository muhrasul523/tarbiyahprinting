import type { AppSettings, Invoice } from '../types';
import {
  computeOrderPricing,
  formatDateId,
  formatDiscountLabel,
  formatNumber,
  formatRupiah,
  formatWaDisplay,
  getPaymentStatusMeta,
} from './formatters';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = String(text || '').split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

/**
 * Renders a crisp high-resolution PNG of the Tarbiyah Printing Invoice (Nota)
 * directly on an HTML5 Canvas so it downloads cleanly on mobile & desktop for WhatsApp sharing.
 */
export async function renderInvoiceToDataUrl(invoice: Invoice, settings: AppSettings): Promise<string> {
  const pricing = computeOrderPricing(invoice.items, invoice.discountType, invoice.discountValue, invoice.discount);
  const width = 1200;
  const itemHeights = pricing.items.map((it) => (it.discountAmount && it.discountAmount > 0 ? 74 : 58));
  const totalItemsHeight = itemHeights.reduce((s, h) => s + h, 0);
  const extraSummaryRows = (pricing.itemDiscountTotal > 0 ? 2 : 0) + (pricing.discount > 0 ? 2 : 0);
  const summaryBoxHeight = 178 + extraSummaryRows * 34;
  const bankRows = Math.max(1, settings.bankAccounts?.length || 0);
  const baseHeight = 960 + totalItemsHeight + extraSummaryRows * 34 + bankRows * 38;
  const height = Math.max(1380, baseHeight);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak tersedia di browser ini.');

  const navy = '#1E2D7D';
  const red = '#D91B24';
  const slate900 = '#0F172A';
  const slate600 = '#475569';
  const slate200 = '#E2E8F0';
  const slate50 = '#F8FAFC';

  // Background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Top brand accent bar (Navy + Red split)
  ctx.fillStyle = navy;
  ctx.fillRect(0, 0, width * 0.72, 16);
  ctx.fillStyle = red;
  ctx.fillRect(width * 0.72, 0, width * 0.28, 16);

  const padX = 72;
  let y = 64;

  // Load optional custom Logo & Stamp
  const [logoImg, stampImg] = await Promise.all([
    loadImage(settings.logoDataUrl || ''),
    loadImage(settings.stampDataUrl || ''),
  ]);

  // Header Left: Logo + Brand Name
  if (logoImg) {
    const ratio = Math.min(92 / logoImg.width, 92 / logoImg.height);
    const drawW = logoImg.width * ratio;
    const drawH = logoImg.height * ratio;
    ctx.drawImage(logoImg, padX, y, drawW, drawH);
  } else {
    // Crisp built-in TP monogram
    ctx.fillStyle = navy;
    ctx.beginPath();
    ctx.roundRect(padX, y, 86, 86, 18);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 42px Montserrat, sans-serif';
    ctx.fillText('T', padX + 16, y + 60);
    ctx.fillStyle = red;
    ctx.fillText('P', padX + 44, y + 60);
  }

  const brandTextX = padX + 108;
  ctx.fillStyle = navy;
  ctx.font = '800 34px Montserrat, sans-serif';
  ctx.fillText(settings.businessName || 'Tarbiyah Printing', brandTextX, y + 34);

  ctx.fillStyle = red;
  ctx.font = '600 17px Montserrat, sans-serif';
  ctx.fillText(settings.tagline || 'Percetakan & Souvenir Custom', brandTextX, y + 60);

  ctx.fillStyle = slate600;
  ctx.font = '500 14px Montserrat, sans-serif';
  const addrLines = wrapText(ctx, settings.address || 'Makassar, Sulawesi Selatan', 520);
  ctx.fillText(addrLines[0] || '', brandTextX, y + 84);
  if (addrLines[1]) ctx.fillText(addrLines[1], brandTextX, y + 104);
  ctx.fillText(`WA: ${formatWaDisplay(settings.whatsappAdmin)}  •  ${settings.email || ''}`, brandTextX, y + (addrLines[1] ? 124 : 104));

  // Header Right: City, Date, Invoice Number & Payment Status Stamp
  ctx.textAlign = 'right';
  ctx.fillStyle = slate600;
  ctx.font = '600 16px Montserrat, sans-serif';
  ctx.fillText(`${settings.city || 'Makassar'}, ${formatDateId(invoice.issuedAt)}`, width - padX, y + 24);

  ctx.fillStyle = navy;
  ctx.font = '800 22px "JetBrains Mono", monospace';
  ctx.fillText(invoice.invoiceNumber, width - padX, y + 58);

  const statusMeta = getPaymentStatusMeta(invoice.paymentStatus);
  const stampText = `${statusMeta.shortLabel}  •  V${invoice.version}`;
  ctx.font = '700 16px Montserrat, sans-serif';
  const badgeW = ctx.measureText(stampText).width + 34;
  ctx.fillStyle = statusMeta.stampColor;
  ctx.beginPath();
  ctx.roundRect(width - padX - badgeW, y + 74, badgeW, 38, 10);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(stampText, width - padX - 17, y + 99);
  ctx.textAlign = 'left';

  y += 156;
  ctx.strokeStyle = slate200;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();

  // Recipient Box (KEPADA YTH)
  y += 28;
  ctx.fillStyle = slate50;
  ctx.beginPath();
  ctx.roundRect(padX, y, width - padX * 2, 118, 16);
  ctx.fill();
  ctx.strokeStyle = slate200;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = red;
  ctx.font = '700 14px Montserrat, sans-serif';
  ctx.fillText('KEPADA YTH.', padX + 26, y + 34);

  ctx.fillStyle = slate900;
  ctx.font = '700 22px Montserrat, sans-serif';
  ctx.fillText(`Bapak / Ibu ${invoice.customerName}`, padX + 26, y + 66);

  ctx.fillStyle = slate600;
  ctx.font = '500 16px Montserrat, sans-serif';
  ctx.fillText(`Nomor HP / WA: ${formatWaDisplay(invoice.customerWa)}`, padX + 26, y + 96);

  ctx.textAlign = 'right';
  ctx.fillStyle = slate600;
  ctx.font = '500 14px Montserrat, sans-serif';
  ctx.fillText(`Kode Pesanan: ${invoice.orderCode}`, width - padX - 26, y + 40);
  ctx.fillText(`Diterbitkan oleh: ${invoice.issuedBy || 'Admin'}`, width - padX - 26, y + 68);
  ctx.fillText(`Versi Nota: #${invoice.version}`, width - padX - 26, y + 96);
  ctx.textAlign = 'left';

  // Items Table
  y += 148;
  const tableW = width - padX * 2;
  const colX = {
    produk: padX + 18,
    ukuran: padX + 380,
    qty: padX + 660,
    harga: padX + 830,
    subtotal: width - padX - 18,
  };

  // Table Header
  ctx.fillStyle = navy;
  ctx.beginPath();
  ctx.roundRect(padX, y, tableW, 50, [12, 12, 0, 0]);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 15px Montserrat, sans-serif';
  ctx.fillText('PRODUK', colX.produk, y + 31);
  ctx.fillText('UKURAN / SPESIFIKASI', colX.ukuran, y + 31);
  ctx.textAlign = 'right';
  ctx.fillText('QTY', colX.qty, y + 31);
  ctx.fillText('HARGA', colX.harga, y + 31);
  ctx.fillText('SUBTOTAL', colX.subtotal, y + 31);
  ctx.textAlign = 'left';

  y += 50;

  pricing.items.forEach((item, idx) => {
    const rh = itemHeights[idx] || 58;
    const itemDisc = formatDiscountLabel(item.discountType, item.discountValue, item.discountAmount);
    const gross = item.grossSubtotal ?? item.qty * item.unitPrice;
    if (idx % 2 === 1) {
      ctx.fillStyle = slate50;
      ctx.fillRect(padX, y, tableW, rh);
    }
    ctx.strokeStyle = slate200;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, y + rh);
    ctx.lineTo(width - padX, y + rh);
    ctx.stroke();

    ctx.fillStyle = slate900;
    ctx.font = '600 16px Montserrat, sans-serif';
    const prodText = item.productName.length > 34 ? `${item.productName.slice(0, 32)}…` : item.productName;
    ctx.fillText(prodText, colX.produk, y + (itemDisc ? 30 : 35));
    if (itemDisc) {
      ctx.fillStyle = red;
      ctx.font = '700 13px Montserrat, sans-serif';
      ctx.fillText(itemDisc, colX.produk, y + 54);
    }

    ctx.fillStyle = slate600;
    ctx.font = '500 14px Montserrat, sans-serif';
    const specText = (item.sizeSpec || '-').length > 28 ? `${item.sizeSpec.slice(0, 26)}…` : item.sizeSpec || '-';
    ctx.fillText(specText, colX.ukuran, y + (itemDisc ? 36 : 35));

    ctx.textAlign = 'right';
    ctx.fillStyle = slate900;
    ctx.font = '600 16px "JetBrains Mono", monospace';
    ctx.fillText(`${formatNumber(item.qty)} ${item.unit || ''}`.trim(), colX.qty, y + (itemDisc ? 36 : 35));
    ctx.fillText(formatRupiah(item.unitPrice), colX.harga, y + (itemDisc ? 36 : 35));
    if (itemDisc) {
      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 13px "JetBrains Mono", monospace';
      const grossText = formatRupiah(gross);
      ctx.fillText(grossText, colX.subtotal, y + 28);
      const gw = ctx.measureText(grossText).width;
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(colX.subtotal - gw, y + 23);
      ctx.lineTo(colX.subtotal, y + 23);
      ctx.stroke();

      ctx.fillStyle = slate900;
      ctx.font = '700 16px "JetBrains Mono", monospace';
      ctx.fillText(formatRupiah(item.subtotal), colX.subtotal, y + 53);
    } else {
      ctx.font = '700 16px "JetBrains Mono", monospace';
      ctx.fillText(formatRupiah(item.subtotal), colX.subtotal, y + 35);
    }
    ctx.textAlign = 'left';

    y += rh;
  });

  // Summary Block
  y += 24;
  const summaryLeftX = width - padX - 440;
  ctx.fillStyle = slate50;
  ctx.beginPath();
  ctx.roundRect(summaryLeftX, y, 440, summaryBoxHeight, 16);
  ctx.fill();
  ctx.strokeStyle = slate200;
  ctx.stroke();

  const drawSummaryRow = (label: string, val: string, rowY: number, highlight = false, color = slate900) => {
    ctx.fillStyle = highlight ? navy : slate600;
    ctx.font = highlight ? '700 16px Montserrat, sans-serif' : '500 15px Montserrat, sans-serif';
    ctx.fillText(label, summaryLeftX + 22, rowY);
    ctx.textAlign = 'right';
    ctx.fillStyle = color;
    ctx.font = highlight ? '800 20px "JetBrains Mono", monospace' : '600 16px "JetBrains Mono", monospace';
    ctx.fillText(val, width - padX - 22, rowY);
    ctx.textAlign = 'left';
  };

  let sRowY = y + 36;
  drawSummaryRow('Total Jumlah / Qty', `${formatNumber(invoice.totalQty)} item`, sRowY);
  sRowY += 34;
  if (pricing.itemDiscountTotal > 0) {
    drawSummaryRow('Harga Awal', formatRupiah(pricing.grossTotal), sRowY, false, slate600);
    sRowY += 34;
    drawSummaryRow('Diskon / Potongan Item', `-${formatRupiah(pricing.itemDiscountTotal)}`, sRowY, false, red);
    sRowY += 34;
  }
  if (pricing.discount > 0) {
    drawSummaryRow('Subtotal', formatRupiah(pricing.subtotal), sRowY, false, slate900);
    sRowY += 34;
    const totalDiscTitle =
      pricing.discountType === 'PERCENT' ? `Diskon Total (${pricing.discountValue}%)` : 'Potongan Harga Total';
    drawSummaryRow(totalDiscTitle, `-${formatRupiah(pricing.discount)}`, sRowY, false, red);
    sRowY += 34;
  }
  drawSummaryRow('Total Tagihan', formatRupiah(invoice.grandTotal), sRowY + 4, true, navy);
  sRowY += 40;
  drawSummaryRow('Sudah Dibayar', formatRupiah(invoice.paidAmount), sRowY, false, '#059669');
  sRowY += 38;
  drawSummaryRow(
    'Sisa Tagihan',
    formatRupiah(invoice.remainingAmount),
    sRowY,
    true,
    invoice.remainingAmount > 0 ? red : '#059669'
  );

  // Left side next to summary: Rekening Pembayaran
  const bankBoxW = tableW - 470;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(padX, y, bankBoxW, summaryBoxHeight, 16);
  ctx.fill();
  ctx.strokeStyle = slate200;
  ctx.stroke();

  ctx.fillStyle = navy;
  ctx.font = '700 15px Montserrat, sans-serif';
  ctx.fillText('REKENING PEMBAYARAN', padX + 22, y + 34);

  let bankY = y + 66;
  const banks = settings.bankAccounts?.length ? settings.bankAccounts : [];
  if (banks.length === 0) {
    ctx.fillStyle = slate600;
    ctx.font = '500 14px Montserrat, sans-serif';
    ctx.fillText('Hubungi admin untuk informasi rekening.', padX + 22, bankY);
  } else {
    banks.slice(0, 3).forEach((b) => {
      ctx.fillStyle = slate900;
      ctx.font = '700 15px Montserrat, sans-serif';
      ctx.fillText(`${b.bankName}  —  ${b.accountNumber}`, padX + 22, bankY);
      ctx.fillStyle = slate600;
      ctx.font = '500 13px Montserrat, sans-serif';
      ctx.fillText(`a.n. ${b.accountHolder}`, padX + 22, bankY + 19);
      bankY += 44;
    });
  }

  // Notes & Authorization Stamp Area
  y += summaryBoxHeight + 38;
  ctx.fillStyle = slate600;
  ctx.font = '500 14px Montserrat, sans-serif';
  if (invoice.notes) {
    ctx.fillStyle = navy;
    ctx.font = '700 14px Montserrat, sans-serif';
    ctx.fillText('Catatan Nota:', padX, y);
    ctx.fillStyle = slate600;
    ctx.font = '500 14px Montserrat, sans-serif';
    const noteLines = wrapText(ctx, invoice.notes, 560);
    noteLines.slice(0, 3).forEach((line, i) => ctx.fillText(line, padX, y + 24 + i * 20));
  }

  // Footer note
  const footLines = wrapText(ctx, settings.invoiceFooterNote || '', 560);
  ctx.fillStyle = slate600;
  ctx.font = '500 13px Montserrat, sans-serif';
  footLines.slice(0, 3).forEach((line, i) => ctx.fillText(line, padX, y + 108 + i * 19));

  // Right Side: Hormat Kami + Stempel / Tanda Tangan
  const sigCenterX = width - padX - 150;
  ctx.textAlign = 'center';
  ctx.fillStyle = slate600;
  ctx.font = '600 15px Montserrat, sans-serif';
  ctx.fillText('Hormat Kami,', sigCenterX, y);

  if (stampImg) {
    const ratio = Math.min(180 / stampImg.width, 100 / stampImg.height);
    const sw = stampImg.width * ratio;
    const sh = stampImg.height * ratio;
    ctx.drawImage(stampImg, sigCenterX - sw / 2, y + 16, sw, sh);
  } else {
    // Subtle official stamp seal vector
    ctx.save();
    ctx.translate(sigCenterX, y + 68);
    ctx.rotate(-0.12);
    ctx.strokeStyle = statusMeta.stampColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-84, -26, 168, 52, 8);
    ctx.stroke();
    ctx.fillStyle = statusMeta.stampColor;
    ctx.font = '800 17px Montserrat, sans-serif';
    ctx.fillText(statusMeta.shortLabel, 0, -2);
    ctx.font = '600 11px Montserrat, sans-serif';
    ctx.fillText('TARBIYAH PRINTING', 0, 16);
    ctx.restore();
  }

  ctx.fillStyle = slate900;
  ctx.font = '700 16px Montserrat, sans-serif';
  ctx.fillText(invoice.issuedBy || settings.businessName || 'Admin Tarbiyah Printing', sigCenterX, y + 140);
  ctx.fillStyle = slate600;
  ctx.font = '500 13px Montserrat, sans-serif';
  ctx.fillText(settings.businessName || 'Tarbiyah Printing', sigCenterX, y + 162);
  ctx.textAlign = 'left';

  // Bottom color accent line
  ctx.fillStyle = red;
  ctx.fillRect(0, height - 10, width * 0.28, 10);
  ctx.fillStyle = navy;
  ctx.fillRect(width * 0.28, height - 10, width * 0.72, 10);

  return canvas.toDataURL('image/png');
}
