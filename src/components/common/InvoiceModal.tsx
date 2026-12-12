import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  Clock,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  History,
  Printer,
  Send,
  X,
} from 'lucide-react';
import type { AppSettings, AuthSession, Invoice } from '../../types';
import {
  buildWaMeUrl,
  computeOrderPricing,
  formatDateId,
  formatDiscountLabel,
  formatNumber,
  formatRecipientDisplay,
  formatRupiah,
  formatWaDisplay,
} from '../../utils/formatters';
import { renderInvoiceToBlob, renderInvoiceToDataUrl } from '../../utils/invoiceRenderer';
import { api, isGasConnected } from '../../services/api';
import type { RunInBackgroundFn } from '../../hooks/useBackgroundTasks';
import { BrandLogo } from './BrandLogo';
import { PercentBar, TextShimmer, TypingDots } from './LoadingEffects';

interface InvoiceModalProps {
  invoice: Invoice;
  allOrderInvoices: Invoice[];
  settings: AppSettings;
  session: AuthSession;
  onClose: () => void;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRunBackground: RunInBackgroundFn;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({
  invoice,
  allOrderInvoices,
  settings,
  session,
  onClose,
  onRefresh,
  onNotify,
  onRunBackground,
}) => {
  const [activeInvoiceId, setActiveInvoiceId] = useState(invoice.id);
  const [downloadingPng, setDownloadingPng] = useState(false);
  const [downloadPercent, setDownloadPercent] = useState(0);
  const [sendingWa, setSendingWa] = useState(false);
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [driveUrlOverride, setDriveUrlOverride] = useState<string>('');

  const isSuperAdmin = session.user.role === 'SUPER_ADMIN';

  const sortedVersions = useMemo(
    () => [...allOrderInvoices].sort((a, b) => b.version - a.version),
    [allOrderInvoices]
  );

  const current = useMemo(
    () => sortedVersions.find((i) => i.id === activeInvoiceId) || invoice,
    [sortedVersions, activeInvoiceId, invoice]
  );

  const isPaid = current.paymentStatus === 'LUNAS';
  const isDraft = current.id.startsWith('DRAFT-');
  const effectiveDriveUrl = driveUrlOverride || current.driveFileUrl;
  const pricing = useMemo(
    () => computeOrderPricing(current.items, current.discountType, current.discountValue, current.discount),
    [current]
  );
  const orderDiscountLabel = formatDiscountLabel(pricing.discountType, pricing.discountValue, pricing.discount);
  const recipientDisplay = formatRecipientDisplay(current.customerName, current.customerGender);

  const preRenderedRef = useRef<{ key: string; blob: Blob } | null>(null);
  const renderKey = `${current.id}:${current.version}:${current.paymentStatus}:${current.issuedAt}:${settings.businessName || ''}:${settings.address || ''}:${settings.invoiceFooterNote || ''}:${settings.logoDataUrl || ''}:${settings.stampDataUrl || ''}:${JSON.stringify(settings.bankAccounts || [])}`;

  useEffect(() => {
    let active = true;
    preRenderedRef.current = null;
    void renderInvoiceToBlob(current, settings)
      .then((blob) => {
        if (active) {
          preRenderedRef.current = { key: renderKey, blob };
        }
      })
      .catch(() => {
        // Tetap siap fallback render langsung saat tombol diklik
      });
    return () => {
      active = false;
    };
  }, [renderKey, current, settings]);

  const buildInvoiceMessage = () => {
    const itemLines = pricing.items
      .map((it, idx) => {
        const itemDisc = formatDiscountLabel(it.discountType, it.discountValue, it.discountAmount);
        const addonText =
          it.addons && it.addons.length > 0
            ? ` [${it.addons.map((a) => `+ ${a.name} ${formatNumber(a.qty)} ${a.unit} = ${formatRupiah(a.subtotal)}`).join(', ')}]`
            : '';
        return `${idx + 1}. ${it.productName} (${it.sizeSpec || '-'}) — ${formatNumber(it.qty)} ${it.unit} x ${formatRupiah(it.unitPrice)}${addonText}${itemDisc ? ` [${itemDisc}]` : ''} = ${formatRupiah(it.subtotal)}`;
      })
      .join('\n');

    const bankLines = (settings.bankAccounts || [])
      .map((b) => `• ${b.bankName}: ${b.accountNumber} (a.n. ${b.accountHolder})`)
      .join('\n');

    return [
      `*NOTA TRANSAKSI — ${settings.businessName.toUpperCase()}*`,
      `${settings.tagline}`,
      `No. Nota: *${current.invoiceNumber}*`,
      `Tanggal: ${settings.city || 'Makassar'}, ${formatDateId(current.issuedAt)}`,
      `Status: ${isPaid ? '*SELESAI · SUDAH DIBAYAR*' : '*BELUM LUNAS (DALAM PROGRES)*'}`,
      ``,
      `Kepada Yth. *${recipientDisplay}*`,
      `Rincian Pesanan:`,
      itemLines,
      ``,
      `Total Jumlah: ${formatNumber(current.totalQty)}`,
      pricing.totalSavings > 0 ? `Subtotal: ${formatRupiah(pricing.subtotal)}` : '',
      orderDiscountLabel ? `Diskon / Potongan Total: ${orderDiscountLabel}` : '',
      `${isPaid ? 'Total Pembayaran' : 'Total Tagihan (Belum Lunas)'}: *${formatRupiah(current.grandTotal)}*`,
      bankLines ? `\nRekening Pembayaran:\n${bankLines}` : '',
      effectiveDriveUrl ? `\nTautan Berkas Nota: ${effectiveDriveUrl}` : '',
      `\nTerima kasih telah mempercayakan pesanan Anda kepada ${settings.businessName}.`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleDownloadPng = async () => {
    setDownloadingPng(true);
    setDownloadPercent(45);
    try {
      const blob =
        preRenderedRef.current?.key === renderKey
          ? preRenderedRef.current.blob
          : await renderInvoiceToBlob(current, settings);
      preRenderedRef.current = { key: renderKey, blob };
      setDownloadPercent(95);
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = `${current.invoiceNumber}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setDownloadPercent(100);
      onNotify('Gambar nota berhasil diunduh. Siap dikirim ke WhatsApp pelanggan.');
      if (!isDraft) {
        void api.markInvoiceSent(session, current.id, 'DIUNDUH_MANUAL').catch(() => {});
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat gambar nota.', 'error');
    } finally {
      setDownloadingPng(false);
    }
  };

  const handlePrintPdf = () => {
    window.print();
  };

  const handleUploadDrive = async () => {
    setUploadingDrive(true);
    try {
      const dataUrl = await renderInvoiceToDataUrl(current, settings);
      const res = await api.uploadDriveAsset(session, {
        base64: dataUrl,
        fileName: `${current.invoiceNumber}.png`,
        mimeType: 'image/png',
        folderId: settings.driveFolderId,
        invoiceId: isDraft ? undefined : current.id,
      });
      setDriveUrlOverride(res.fileUrl);
      onNotify(
        isGasConnected()
          ? 'Nota berhasil diarsipkan ke Google Drive.'
          : 'Arsip nota siap (hubungkan GAS + Folder Drive di Pengaturan untuk unggah ke Google Drive).'
      );
      if (!isDraft) onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunggah nota ke Drive.', 'error');
    } finally {
      setUploadingDrive(false);
    }
  };

  const handleSendViaApp = async () => {
    setSendingWa(true);
    try {
      const message = buildInvoiceMessage();
      let invoiceDataUrl: string | undefined;
      try {
        invoiceDataUrl = await renderInvoiceToDataUrl(current, settings);
      } catch {
        invoiceDataUrl = undefined;
      }

      const res = await api.sendWhatsApp(session, {
        targetWa: current.customerWa,
        message,
        mediaUrl: effectiveDriveUrl || undefined,
        mediaBase64: invoiceDataUrl,
        mediaFilename: `${current.invoiceNumber}.png`,
        mediaMimetype: 'image/png',
        invoiceId: isDraft ? undefined : current.id,
      });
      if (res.ok) {
        onNotify('Gambar nota dan rincian berhasil dikirim langsung ke WhatsApp pelanggan.');
        if (!isDraft) onRefresh();
      } else {
        onNotify(
          res.error || 'Pengiriman otomatis belum aktif. Gunakan tombol Buka WhatsApp atau Unduh Nota.',
          'error'
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengirim nota.', 'error');
    } finally {
      setSendingWa(false);
    }
  };

  const handleOpenWaMe = () => {
    const url = buildWaMeUrl(current.customerWa, buildInvoiceMessage());
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
    if (!isDraft) {
      void onRunBackground({
        label: `Mencatat pengiriman nota ${current.invoiceNumber}...`,
        doneLabel: `Nota ${current.invoiceNumber} tercatat terkirim`,
        task: () => api.markInvoiceSent(session, current.id, 'TERKIRIM_WA_MANUAL'),
        onSuccess: () => onRefresh(),
      });
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(buildInvoiceMessage());
      onNotify('Teks ringkasan nota berhasil disalin.');
    } catch {
      onNotify('Gagal menyalin teks nota.', 'error');
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 backdrop-blur-xs p-3 sm:p-5"
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 18, scale: 0.98 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-2"
      >
        {/* Bilah Atas Modal */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 px-4 sm:px-6 py-3.5">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              Nota Resmi &amp; Unduh Gambar
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {current.invoiceNumber} · {current.customerName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau nota"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Pilihan Versi Nota jika lebih dari 1 */}
        {sortedVersions.length > 1 && (
          <div className="no-print flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-6 py-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">
              <History className="h-3.5 w-3.5" />
              Versi Nota:
            </span>
            {sortedVersions.map((ver) => {
              const active = ver.id === current.id;
              return (
                <button
                  key={ver.id}
                  type="button"
                  onClick={() => {
                    setActiveInvoiceId(ver.id);
                    setDriveUrlOverride('');
                  }}
                  className={`rounded-xl px-3 py-1 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#1E2D7D] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  V{ver.version} ({formatDateId(ver.issuedAt)})
                </button>
              );
            })}
          </div>
        )}

        {/* Tombol Aksi Unduh & Kirim */}
        <div className="no-print space-y-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-4 sm:px-6 py-3.5">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
            <button
              type="button"
              disabled={downloadingPng}
              onClick={handleDownloadPng}
              className="col-span-2 sm:col-span-1 inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] px-4 text-xs font-bold text-white hover:bg-[#15205B] disabled:opacity-65 transition-colors cursor-pointer"
            >
              {downloadingPng ? (
                <>
                  <TypingDots dotClassName="bg-white" />
                  <TextShimmer light>Menyiapkan...</TextShimmer>
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  <span>Unduh Gambar Nota</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Cetak / PDF</span>
            </button>

            <button
              type="button"
              disabled={sendingWa}
              onClick={handleSendViaApp}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#D91B24] px-3.5 text-xs font-bold text-white hover:bg-[#B5151D] disabled:opacity-65 transition-colors cursor-pointer"
            >
              {sendingWa ? (
                <>
                  <TypingDots dotClassName="bg-white" />
                  <TextShimmer light>Mengirim...</TextShimmer>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>Kirim WA Otomatis</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleOpenWaMe}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Buka WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={handleCopyText}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Salin Teks</span>
            </button>

            {isSuperAdmin && (
              <button
                type="button"
                disabled={uploadingDrive}
                onClick={handleUploadDrive}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-65 transition-colors cursor-pointer"
              >
                {uploadingDrive ? (
                  <>
                    <TypingDots className="text-[#1E2D7D]" />
                    <TextShimmer>Mengunggah...</TextShimmer>
                  </>
                ) : (
                  <>
                    <CloudUpload className="h-3.5 w-3.5" />
                    <span>Arsip Drive</span>
                  </>
                )}
              </button>
            )}
          </div>

          {downloadingPng && (
            <PercentBar percent={downloadPercent} label="Menyiapkan berkas gambar nota..." compact />
          )}
        </div>

        {/* Lembar Visual Nota Ringkas & Besar */}
        <div className="p-3 sm:p-5 bg-slate-100 dark:bg-slate-950/80 overflow-x-auto">
          <div className="print-only-invoice mx-auto w-full max-w-[700px] rounded-2xl bg-white text-slate-900 border border-slate-200 shadow-sm overflow-hidden">
            <div className="flex h-2 w-full">
              <div className="w-[72%] bg-[#1E2D7D]" />
              <div className="w-[28%] bg-[#D91B24]" />
            </div>

            <div className="p-4 sm:p-6 space-y-4">
              {/* Kepala Nota */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div className="flex items-start gap-3.5">
                  <BrandLogo logoDataUrl={settings.logoDataUrl} size="md" />
                  <div>
                    <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#1E2D7D]">
                      {settings.businessName || 'Tarbiyah Printing'}
                    </h1>
                    <p className="text-xs sm:text-sm font-bold text-[#D91B24]">
                      {settings.tagline || 'Percetakan & Souvenir Custom'}
                    </p>
                    {settings.address && (
                      <p className="mt-1 text-xs sm:text-sm text-slate-600 max-w-sm leading-snug">
                        {settings.address}
                      </p>
                    )}
                    <p className="mt-0.5 text-xs sm:text-sm text-slate-600 tabular-nums">
                      WA: {formatWaDisplay(settings.whatsappAdmin)}
                    </p>
                  </div>
                </div>

                <div className="sm:text-right space-y-1 shrink-0">
                  <p className="text-xs sm:text-sm font-semibold text-slate-600">
                    {settings.city || 'Makassar'}, {formatDateId(current.issuedAt)}
                  </p>
                  <p className="font-mono text-base sm:text-lg font-extrabold text-[#1E2D7D] tabular-nums">
                    {current.invoiceNumber}
                  </p>
                  {isPaid ? (
                    <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-extrabold text-white">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>SELESAI · LUNAS</span>
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#D91B24] px-3 py-1 text-xs font-extrabold text-white">
                      <Clock className="h-3.5 w-3.5" />
                      <span>BELUM LUNAS</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Informasi Penerima */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
                <div>
                  <p className="text-[11px] font-bold tracking-wider text-[#D91B24]">KEPADA YTH.</p>
                  <p className="mt-0.5 text-base sm:text-lg font-bold text-slate-900 break-words leading-snug">
                    {recipientDisplay}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-600 tabular-nums">
                    WA: {formatWaDisplay(current.customerWa)}
                  </p>
                </div>
                <div className="sm:text-right text-xs sm:text-sm text-slate-600 space-y-0.5 self-center">
                  <p>
                    Kode Pesanan: <strong className="font-mono text-slate-900">{current.orderCode}</strong>
                  </p>
                  <p className="font-bold text-slate-900">Admin</p>
                </div>
              </div>

              {/* Tabel Rincian Barang */}
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#1E2D7D] text-white text-xs sm:text-sm">
                      <th className="py-2.5 px-3 font-bold">Barang / Produk</th>
                      <th className="py-2.5 px-3 font-bold">Ukuran / Ket.</th>
                      <th className="py-2.5 px-3 font-bold text-right">Qty</th>
                      <th className="py-2.5 px-3 font-bold text-right">Harga</th>
                      <th className="py-2.5 px-3 font-bold text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {pricing.items.map((item, idx) => {
                      const itemDisc = formatDiscountLabel(item.discountType, item.discountValue, item.discountAmount);
                      const gross = item.grossSubtotal ?? item.qty * item.unitPrice;
                      return (
                        <tr key={`${item.productId}-${idx}`} className={idx % 2 === 1 ? 'bg-slate-50/80' : 'bg-white'}>
                          <td className="py-2.5 px-3 font-bold text-slate-900 align-top whitespace-normal break-words">
                            <div className="leading-snug">{item.productName}</div>
                            {item.addons && item.addons.length > 0 && (
                              <div className="mt-1 space-y-0.5 text-[11px] font-semibold text-[#1E2D7D] tabular-nums">
                                {item.addons.map((addon) => (
                                  <div key={addon.id} className="leading-snug">
                                    + {addon.name} ({formatNumber(addon.qty)} {addon.unit} × {formatRupiah(addon.unitPrice)} = {formatRupiah(addon.subtotal)})
                                  </div>
                                ))}
                              </div>
                            )}
                            {itemDisc && (
                              <div className="text-xs font-bold text-[#D91B24] mt-0.5 tabular-nums">{itemDisc}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 align-top whitespace-normal break-words leading-snug">
                            {item.sizeSpec || '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap align-top">
                            {formatNumber(item.qty)} {item.unit}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap align-top">
                            {formatRupiah(item.unitPrice)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap align-top">
                            {item.discountAmount && item.discountAmount > 0 ? (
                              <div className="leading-tight">
                                <div className="text-xs font-normal text-slate-400 line-through">
                                  {formatRupiah(gross)}
                                </div>
                                <div>{formatRupiah(item.subtotal)}</div>
                              </div>
                            ) : (
                              formatRupiah(item.subtotal)
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Rekening + Ringkasan Total Pembayaran */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-stretch">
                <div className="sm:col-span-6 rounded-xl border border-slate-200 p-3.5 space-y-2">
                  <p className="text-xs font-bold text-[#1E2D7D]">REKENING PEMBAYARAN</p>
                  {settings.bankAccounts && settings.bankAccounts.length > 0 ? (
                    <div className="space-y-1.5">
                      {settings.bankAccounts.map((bank) => (
                        <div key={bank.id} className="text-xs sm:text-sm border-b last:border-b-0 border-slate-100 pb-1.5 last:pb-0">
                          <p className="font-bold text-slate-900 break-words">{bank.bankName}</p>
                          <p className="font-mono font-bold text-[#1E2D7D] tabular-nums">{bank.accountNumber}</p>
                          <p className="text-xs text-slate-600 break-words">a.n. {bank.accountHolder}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">Pembayaran langsung / transfer rekening resmi toko.</p>
                  )}
                </div>

                <div className="sm:col-span-6 rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5 text-sm flex flex-col justify-center">
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Total Jumlah</span>
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      {formatNumber(current.totalQty)} item
                    </span>
                  </div>
                  {pricing.itemDiscountTotal > 0 && (
                    <>
                      <div className="flex items-center justify-between text-slate-600">
                        <span>Harga Awal</span>
                        <span className="font-mono font-semibold text-slate-700 tabular-nums">
                          {formatRupiah(pricing.grossTotal)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[#D91B24]">
                        <span>Diskon / Potongan Item</span>
                        <span className="font-mono font-bold tabular-nums">
                          -{formatRupiah(pricing.itemDiscountTotal)}
                        </span>
                      </div>
                    </>
                  )}
                  {pricing.discount > 0 && (
                    <>
                      <div className="flex items-center justify-between text-slate-600">
                        <span>Subtotal</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatRupiah(pricing.subtotal)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[#D91B24]">
                        <span>
                          {pricing.discountType === 'PERCENT'
                            ? `Diskon (${pricing.discountValue}%)`
                            : 'Potongan Harga'}
                        </span>
                        <span className="font-mono font-bold tabular-nums">-{formatRupiah(pricing.discount)}</span>
                      </div>
                    </>
                  )}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                    <div>
                      <span className="font-extrabold text-[#1E2D7D] text-base">
                        {isPaid ? 'Total Pembayaran' : 'Total Tagihan'}
                      </span>
                      {!isPaid && (
                        <p className="text-[11px] font-bold text-[#D91B24]">Status: Belum Lunas</p>
                      )}
                    </div>
                    <span
                      className={`font-mono text-lg sm:text-xl font-extrabold tabular-nums ${
                        isPaid ? 'text-emerald-700' : 'text-[#D91B24]'
                      }`}
                    >
                      {formatRupiah(current.grandTotal)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Catatan & Hormat Kami Kompak */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 pt-3 border-t border-slate-200 items-center">
                <div className="sm:col-span-7 space-y-1.5">
                  {current.notes && (
                    <div>
                      <p className="text-xs font-bold text-[#1E2D7D]">Catatan:</p>
                      <p className="text-xs sm:text-sm text-slate-600 leading-snug whitespace-pre-line break-words">
                        {current.notes}
                      </p>
                    </div>
                  )}
                  <p className="text-xs text-slate-500 leading-snug whitespace-pre-line break-words">
                    {settings.invoiceFooterNote}
                  </p>
                </div>

                <div className="sm:col-span-5 text-center space-y-1">
                  <p className="text-xs font-semibold text-slate-600">Hormat Kami,</p>
                  <div className="h-16 flex items-center justify-center">
                    {settings.stampDataUrl ? (
                      <img
                        src={settings.stampDataUrl}
                        alt="Stempel Resmi"
                        referrerPolicy="no-referrer"
                        className="max-h-16 max-w-[140px] object-contain"
                      />
                    ) : (
                      <div
                        className={`inline-block -rotate-3 rounded-lg border-2 px-3.5 py-1 text-center ${
                          isPaid
                            ? 'border-emerald-600 text-emerald-700'
                            : 'border-[#D91B24] text-[#D91B24]'
                        }`}
                      >
                        <p className="text-xs font-extrabold tracking-wide">
                          {isPaid ? 'LUNAS' : 'BELUM LUNAS'}
                        </p>
                        <p className="text-[10px] font-bold tracking-wider">
                          {(settings.businessName || 'TARBIYAH PRINTING').toUpperCase()}
                        </p>
                      </div>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm font-bold text-slate-900">
                    {settings.businessName || 'Admin'}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex h-1.5 w-full">
              <div className="w-[28%] bg-[#D91B24]" />
              <div className="w-[72%] bg-[#1E2D7D]" />
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
