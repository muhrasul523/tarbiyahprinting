import type { AppSettings, Invoice } from '../types';
import {
  computeOrderPricing,
  formatDateId,
  formatDiscountLabel,
  formatNumber,
  formatRupiah,
  formatWaDisplay,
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
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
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
  return lines;
}

/**
 * Merender PNG Nota ringkas, proporsional, dan berhuruf besar agar nyaman dibaca
 * langsung di pratinjau WhatsApp ponsel tanpa ruang kosong berlebih.
 */
export async function renderInvoiceToDataUrl(invoice: Invoice, settings: AppSettings): Promise<string> {
  const pricing = computeOrderPricing(invoice.items, invoice.discountType, invoice.discountValue, invoice.discount);
  const width = 1000;
  const padX = 48;
  const innerW = width - padX * 2;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) throw new Error('Canvas tidak tersedia di browser ini.');

  const navy = '#1E2D7D';
  const red = '#D91B24';
  const emerald = '#059669';
  const slate900 = '#0F172A';
  const slate600 = '#475569';
  const slate200 = '#E2E8F0';
  const slate50 = '#F8FAFC';

  // Hitung tinggi teks alamat, catatan, & footer secara dinamis
  mCtx.font = '500 14px Montserrat, sans-serif';
  const addrLines = wrapText(mCtx, settings.address || settings.city || 'Makassar', 450).slice(0, 2);

  mCtx.font = '500 14px Montserrat, sans-serif';
  const invoiceNoteLines = invoice.notes ? wrapText(mCtx, invoice.notes, 540).slice(0, 2) : [];
  mCtx.font = '500 13px Montserrat, sans-serif';
  const footerNoteLines = wrapText(mCtx, settings.invoiceFooterNote || '', 540).slice(0, 2);

  const itemHeights = pricing.items.map((it) => (it.discountAmount && it.discountAmount > 0 ? 74 : 56));
  const totalItemsHeight = itemHeights.reduce((s, h) => s + h, 0);

  const extraDiscountRows = (pricing.itemDiscountTotal > 0 ? 2 : 0) + (pricing.discount > 0 ? 2 : 0);
  const totalRowBoxH = 114 + extraDiscountRows * 32;
  const banks = (settings.bankAccounts || []).slice(0, 2);
  const bankBoxH = Math.max(totalRowBoxH, 68 + Math.max(1, banks.length) * 40);
  const middleBoxH = Math.max(totalRowBoxH, bankBoxH);

  const footerTextH =
    (invoiceNoteLines.length > 0 ? 24 + invoiceNoteLines.length * 20 + 10 : 0) +
    (footerNoteLines.length > 0 ? footerNoteLines.length * 19 : 0);
  const sigBoxH = 128;
  const bottomAreaH = Math.max(footerTextH, sigBoxH);

  const headerSectionH = 122 + (addrLines.length > 1 ? 16 : 0);
  const recipientH = 92;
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
  addrLines.forEach((line) => {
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

  const badgeText = 'SELESAI · LUNAS';
  ctx.font = '800 15px Montserrat, sans-serif';
  const badgeW = ctx.measureText(badgeText).width + 30;
  ctx.fillStyle = emerald;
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
  ctx.font = '700 21px Montserrat, sans-serif';
  ctx.fillText(`Bapak / Ibu ${invoice.customerName}`, padX + 20, y + 54);

  ctx.fillStyle = slate600;
  ctx.font = '500 15px Montserrat, sans-serif';
  ctx.fillText(`WhatsApp: ${formatWaDisplay(invoice.customerWa)}`, padX + 20, y + 78);

  ctx.textAlign = 'right';
  ctx.fillStyle = slate600;
  ctx.font = '600 14px Montserrat, sans-serif';
  ctx.fillText(`Kode Pesanan: ${invoice.orderCode}`, width - padX - 20, y + 34);
  ctx.fillText(`Admin: ${invoice.issuedBy || 'Admin'}`, width - padX - 20, y + 60);
  ctx.textAlign = 'left';

  y += recipientH + 22;

  // Tabel Rincian Barang
  const colX = {
    produk: padX + 16,
    ukuran: padX + 350,
    qty: padX + 590,
    harga: padX + 740,
    subtotal: width - padX - 16,
  };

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
    const rh = itemHeights[idx] || 56;
    const itemDisc = formatDiscountLabel(item.discountType, item.discountValue, item.discountAmount);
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

    ctx.fillStyle = slate900;
    ctx.font = '700 16px Montserrat, sans-serif';
    const prodText = item.productName.length > 30 ? `${item.productName.slice(0, 28)}…` : item.productName;
    ctx.fillText(prodText, colX.produk, y + (itemDisc ? 28 : 34));
    if (itemDisc) {
      ctx.fillStyle = red;
      ctx.font = '700 13px Montserrat, sans-serif';
      ctx.fillText(itemDisc, colX.produk, y + 52);
    }

    ctx.fillStyle = slate600;
    ctx.font = '500 15px Montserrat, sans-serif';
    const specText = (item.sizeSpec || '-').length > 22 ? `${item.sizeSpec.slice(0, 20)}…` : item.sizeSpec || '-';
    ctx.fillText(specText, colX.ukuran, y + (itemDisc ? 36 : 34));

    ctx.textAlign = 'right';
    ctx.fillStyle = slate900;
    ctx.font = '600 16px "JetBrains Mono", monospace';
    ctx.fillText(`${formatNumber(item.qty)} ${item.unit || ''}`.trim(), colX.qty, y + (itemDisc ? 36 : 34));
    ctx.fillText(formatRupiah(item.unitPrice), colX.harga, y + (itemDisc ? 36 : 34));
    if (itemDisc) {
      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 13px "JetBrains Mono", monospace';
      const grossText = formatRupiah(gross);
      ctx.fillText(grossText, colX.subtotal, y + 26);
      const gw = ctx.measureText(grossText).width;
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(colX.subtotal - gw, y + 21);
      ctx.lineTo(colX.subtotal, y + 21);
      ctx.stroke();

      ctx.fillStyle = slate900;
      ctx.font = '700 16px "JetBrains Mono", monospace';
      ctx.fillText(formatRupiah(item.subtotal), colX.subtotal, y + 52);
    } else {
      ctx.font = '700 16px "JetBrains Mono", monospace';
      ctx.fillText(formatRupiah(item.subtotal), colX.subtotal, y + 34);
    }
    ctx.textAlign = 'left';

    y += rh;
  });

  y += 20;

  // Kotak Rekening (Kiri) + Ringkasan Total Pembayaran (Kanan)
  const rightBoxW = 420;
  const leftBoxW = innerW - rightBoxW - 20;

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(padX, y, leftBoxW, middleBoxH, 14);
  ctx.fill();
  ctx.strokeStyle = slate200;
  ctx.stroke();

  ctx.fillStyle = navy;
  ctx.font = '700 14px Montserrat, sans-serif';
  ctx.fillText('REKENING PEMBAYARAN', padX + 18, y + 28);

  let bankY = y + 56;
  if (banks.length === 0) {
    ctx.fillStyle = slate600;
    ctx.font = '500 14px Montserrat, sans-serif';
    ctx.fillText('Pembayaran langsung / transfer ke rekening toko.', padX + 18, bankY);
  } else {
    banks.forEach((b) => {
      ctx.fillStyle = slate900;
      ctx.font = '700 15px Montserrat, sans-serif';
      ctx.fillText(`${b.bankName} — ${b.accountNumber}`, padX + 18, bankY);
      ctx.fillStyle = slate600;
      ctx.font = '500 13px Montserrat, sans-serif';
      ctx.fillText(`a.n. ${b.accountHolder}`, padX + 18, bankY + 18);
      bankY += 42;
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

  drawSummaryRow('Total Pembayaran', formatRupiah(invoice.grandTotal), sRowY + 14, true, emerald);

  y += middleBoxH + 24;

  // Catatan & Stempel Hormat Kami (Kompak)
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
    ctx.strokeStyle = emerald;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-72, -20, 144, 40, 8);
    ctx.stroke();
    ctx.fillStyle = emerald;
    ctx.font = '800 15px Montserrat, sans-serif';
    ctx.fillText('LUNAS', 0, -1);
    ctx.font = '700 10px Montserrat, sans-serif';
    ctx.fillText((settings.businessName || 'TARBIYAH PRINTING').toUpperCase().slice(0, 20), 0, 13);
    ctx.restore();
  }

  ctx.fillStyle = slate900;
  ctx.font = '700 15px Montserrat, sans-serif';
  ctx.fillText(invoice.issuedBy || settings.businessName || 'Admin', sigCenterX, y + 108);
  ctx.textAlign = 'left';

  // Garis aksen bawah
  ctx.fillStyle = red;
  ctx.fillRect(0, height - 10, width * 0.28, 10);
  ctx.fillStyle = navy;
  ctx.fillRect(width * 0.28, height - 10, width * 0.72, 10);

  return canvas.toDataURL('image/png');
}
