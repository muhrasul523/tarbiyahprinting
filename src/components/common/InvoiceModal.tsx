import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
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
  formatRupiah,
  formatWaDisplay,
  getPaymentStatusMeta,
} from '../../utils/formatters';
import { renderInvoiceToDataUrl } from '../../utils/invoiceRenderer';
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

  const statusMeta = getPaymentStatusMeta(current.paymentStatus);
  const effectiveDriveUrl = driveUrlOverride || current.driveFileUrl;
  const pricing = useMemo(
    () => computeOrderPricing(current.items, current.discountType, current.discountValue, current.discount),
    [current]
  );
  const orderDiscountLabel = formatDiscountLabel(pricing.discountType, pricing.discountValue, pricing.discount);

  const buildInvoiceMessage = () => {
    const itemLines = pricing.items
      .map((it, idx) => {
        const itemDisc = formatDiscountLabel(it.discountType, it.discountValue, it.discountAmount);
        return `${idx + 1}. ${it.productName} (${it.sizeSpec || '-'}) — ${formatNumber(it.qty)} ${it.unit} x ${formatRupiah(it.unitPrice)}${itemDisc ? ` [${itemDisc}]` : ''} = ${formatRupiah(it.subtotal)}`;
      })
      .join('\n');

    const bankLines = (settings.bankAccounts || [])
      .map((b) => `• ${b.bankName}: ${b.accountNumber} (a.n. ${b.accountHolder})`)
      .join('\n');

    return [
      `*NOTA TRANSAKSI — ${settings.businessName.toUpperCase()}*`,
      `${settings.tagline}`,
      `No. Nota: *${current.invoiceNumber}* (Versi ${current.version})`,
      `Tanggal: ${settings.city || 'Makassar'}, ${formatDateId(current.issuedAt)}`,
      `Status Pembayaran: *${statusMeta.shortLabel}*`,
      ``,
      `Kepada Yth. Bapak/Ibu *${current.customerName}*`,
      `Rincian Pesanan:`,
      itemLines,
      ``,
      `Total Jumlah: ${formatNumber(current.totalQty)}`,
      pricing.totalSavings > 0 ? `Subtotal: ${formatRupiah(pricing.subtotal)}` : '',
      orderDiscountLabel ? `Diskon / Potongan Total: ${orderDiscountLabel}` : '',
      `Total Tagihan: *${formatRupiah(current.grandTotal)}*`,
      `Sudah Dibayar: ${formatRupiah(current.paidAmount)}`,
      `Sisa Tagihan: *${formatRupiah(current.remainingAmount)}*`,
      bankLines ? `\nRekening Pembayaran:\n${bankLines}` : '',
      effectiveDriveUrl ? `\nTautan Berkas Nota: ${effectiveDriveUrl}` : '',
      `\nTerima kasih telah memesan di ${settings.businessName}.`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleDownloadPng = async () => {
    setDownloadingPng(true);
    setDownloadPercent(30);
    try {
      const dataUrl = await renderInvoiceToDataUrl(current, settings);
      setDownloadPercent(85);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${current.invoiceNumber}_${current.paymentStatus}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setDownloadPercent(100);
      onNotify('Gambar nota berhasil diunduh. Siap dikirim ke WhatsApp pelanggan.');
      void onRunBackground({
        label: `Mencatat status unduh ${current.invoiceNumber}...`,
        doneLabel: `Status nota ${current.invoiceNumber} diperbarui`,
        task: () => api.markInvoiceSent(session, current.id, 'DIUNDUH_MANUAL'),
        onSuccess: () => onRefresh(),
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat gambar nota.', 'error');
    } finally {
      window.setTimeout(() => setDownloadingPng(false), 180);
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
        invoiceId: current.id,
      });
      setDriveUrlOverride(res.fileUrl);
      onNotify(
        isGasConnected()
          ? 'Nota berhasil diarsipkan ke Google Drive.'
          : 'Arsip nota siap (hubungkan GAS + Folder Drive di Pengaturan untuk unggah ke Google Drive).'
      );
      onRefresh();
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
        mediaFilename: `${current.invoiceNumber}_${current.paymentStatus}.png`,
        mediaMimetype: 'image/png',
        invoiceId: current.id,
      });
      if (res.ok) {
        onNotify(
          invoiceDataUrl
            ? 'Gambar nota dan rincian berhasil dikirim langsung ke WhatsApp pelanggan.'
            : 'Nota berhasil dikirim langsung kepada pelanggan.'
        );
        onRefresh();
      } else {
        onNotify(
          res.error || 'Pengiriman otomatis belum aktif. Gunakan tombol Buka WhatsApp di samping.',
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
    void onRunBackground({
      label: `Mencatat pengiriman nota ${current.invoiceNumber}...`,
      doneLabel: `Nota ${current.invoiceNumber} tercatat terkirim`,
      task: () => api.markInvoiceSent(session, current.id, 'TERKIRIM_WA_MANUAL'),
      onSuccess: () => onRefresh(),
    });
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
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 backdrop-blur-xs p-3 sm:p-6"
    >
      <motion.div
        initial={{ opacity: 0, y: 26, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.98 }}
        transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-2"
      >
        {/* Bilah Atas Modal */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 px-4 sm:px-6 py-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              Pratinjau &amp; Kirim Nota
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

        {/* Riwayat Versi Nota (DP -> Lunas) */}
        {sortedVersions.length > 1 && (
          <div className="no-print flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-6 py-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">
              <History className="h-3.5 w-3.5" />
              Riwayat Versi Nota:
            </span>
            {sortedVersions.map((ver) => {
              const active = ver.id === current.id;
              const vMeta = getPaymentStatusMeta(ver.paymentStatus);
              return (
                <button
                  key={ver.id}
                  type="button"
                  onClick={() => {
                    setActiveInvoiceId(ver.id);
                    setDriveUrlOverride('');
                  }}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#1E2D7D] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  V{ver.version} · {vMeta.shortLabel} ({formatDateId(ver.issuedAt)})
                </button>
              );
            })}
          </div>
        )}

        {/* Pilihan Cara Kirim Nota */}
        <div className="no-print space-y-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-4 sm:px-6 py-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                1. Unduh Manual (Kirim ke WhatsApp Pelanggan)
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={downloadingPng}
                  onClick={handleDownloadPng}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#1E2D7D] px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-[#15205B] disabled:opacity-65 transition-colors cursor-pointer"
                >
                  {downloadingPng ? (
                    <>
                      <TypingDots dotClassName="bg-white" />
                      <TextShimmer light>Menyiapkan...</TextShimmer>
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" />
                      <span>Unduh Gambar Nota</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handlePrintPdf}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Cetak / PDF</span>
                </button>
                {isSuperAdmin && (
                  <button
                    type="button"
                    disabled={uploadingDrive}
                    onClick={handleUploadDrive}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-65 transition-colors cursor-pointer"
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
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                2. Kirim Langsung Lewat WhatsApp
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={sendingWa}
                  onClick={handleSendViaApp}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#D91B24] px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-[#B5151D] disabled:opacity-65 transition-colors cursor-pointer"
                >
                  {sendingWa ? (
                    <>
                      <TypingDots dotClassName="bg-white" />
                      <TextShimmer light>Mengirim...</TextShimmer>
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      <span>Kirim Otomatis</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleOpenWaMe}
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Buka WhatsApp</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyText}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Salin Teks</span>
                </button>
              </div>
            </div>
          </div>

          {downloadingPng && (
            <PercentBar percent={downloadPercent} label="Menyiapkan berkas gambar nota beresolusi tinggi..." compact />
          )}
        </div>

        {/* Lembar Visual Nota Tarbiyah Printing */}
        <div className="p-4 sm:p-8 bg-slate-100 dark:bg-slate-950/80 overflow-x-auto">
          <div className="print-only-invoice mx-auto w-full max-w-[780px] rounded-2xl bg-white text-slate-900 border border-slate-200 shadow-sm overflow-hidden">
            <div className="flex h-2.5 w-full">
              <div className="w-[72%] bg-[#1E2D7D]" />
              <div className="w-[28%] bg-[#D91B24]" />
            </div>

            <div className="p-6 sm:p-9 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-5 border-b border-slate-200 pb-6">
                <div className="flex items-start gap-4">
                  <BrandLogo logoDataUrl={settings.logoDataUrl} size="lg" />
                  <div>
                    <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#1E2D7D]">
                      {settings.businessName || 'Tarbiyah Printing'}
                    </h1>
                    <p className="text-xs sm:text-sm font-semibold text-[#D91B24]">
                      {settings.tagline || 'Percetakan & Souvenir Custom'}
                    </p>
                    <p className="mt-1.5 text-xs text-slate-600 max-w-sm leading-relaxed">
                      {settings.address}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                      WA: {formatWaDisplay(settings.whatsappAdmin)}
                      {settings.email ? ` · ${settings.email}` : ''}
                    </p>
                  </div>
                </div>

                <div className="sm:text-right space-y-1.5 shrink-0">
                  <p className="text-xs font-semibold text-slate-600">
                    {settings.city || 'Makassar'}, {formatDateId(current.issuedAt)}
                  </p>
                  <p className="font-mono text-base font-bold text-[#1E2D7D] tabular-nums">
                    {current.invoiceNumber}
                  </p>
                  <div
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-bold text-white"
                    style={{ backgroundColor: statusMeta.stampColor }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      {statusMeta.shortLabel} · V{current.version}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl bg-slate-50 border border-slate-200 p-4">
                <div>
                  <p className="text-[11px] font-bold tracking-wider text-[#D91B24]">KEPADA YTH.</p>
                  <p className="mt-1 text-base font-bold text-slate-900">Bapak / Ibu {current.customerName}</p>
                  <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                    Nomor HP: {formatWaDisplay(current.customerWa)}
                  </p>
                </div>
                <div className="sm:text-right text-xs text-slate-600 space-y-1">
                  <p>
                    Kode Pesanan: <strong className="font-mono text-slate-900">{current.orderCode}</strong>
                  </p>
                  <p>
                    Penerbit: <strong className="text-slate-900">{current.issuedBy || 'Admin'}</strong>
                  </p>
                  <p>
                    Status Kirim: <strong className="text-slate-900">{current.sentStatus.replace(/_/g, ' ')}</strong>
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs sm:text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#1E2D7D] text-white">
                      <th className="py-3 px-3.5 font-semibold">Produk</th>
                      <th className="py-3 px-3.5 font-semibold">Ukuran / Keterangan</th>
                      <th className="py-3 px-3.5 font-semibold text-right">Jumlah</th>
                      <th className="py-3 px-3.5 font-semibold text-right">Harga</th>
                      <th className="py-3 px-3.5 font-semibold text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {pricing.items.map((item, idx) => {
                      const itemDisc = formatDiscountLabel(item.discountType, item.discountValue, item.discountAmount);
                      const gross = item.grossSubtotal ?? item.qty * item.unitPrice;
                      return (
                        <tr key={`${item.productId}-${idx}`} className={idx % 2 === 1 ? 'bg-slate-50/80' : 'bg-white'}>
                          <td className="py-3 px-3.5 font-semibold text-slate-900">
                            <div>{item.productName}</div>
                            {itemDisc && (
                              <div className="text-[11px] font-bold text-[#D91B24] mt-0.5 tabular-nums">{itemDisc}</div>
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-slate-600">{item.sizeSpec || '-'}</td>
                          <td className="py-3 px-3.5 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                            {formatNumber(item.qty)} {item.unit}
                          </td>
                          <td className="py-3 px-3.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {formatRupiah(item.unitPrice)}
                          </td>
                          <td className="py-3 px-3.5 text-right font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                            {item.discountAmount && item.discountAmount > 0 ? (
                              <div className="leading-tight">
                                <div className="text-[11px] font-normal text-slate-400 line-through">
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

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
                <div className="sm:col-span-6 rounded-2xl border border-slate-200 p-4 space-y-2.5">
                  <p className="text-xs font-bold text-[#1E2D7D]">REKENING PEMBAYARAN</p>
                  {settings.bankAccounts && settings.bankAccounts.length > 0 ? (
                    <div className="space-y-2">
                      {settings.bankAccounts.map((bank) => (
                        <div key={bank.id} className="text-xs border-b last:border-b-0 border-slate-100 pb-2 last:pb-0">
                          <p className="font-bold text-slate-900">{bank.bankName}</p>
                          <p className="font-mono text-sm font-semibold text-[#1E2D7D] tabular-nums">
                            {bank.accountNumber}
                          </p>
                          <p className="text-slate-600">a.n. {bank.accountHolder}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">Hubungi admin untuk nomor rekening resmi.</p>
                  )}
                </div>

                <div className="sm:col-span-6 rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs sm:text-sm">
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Total Jumlah</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatNumber(current.totalQty)} buah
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
                        <span className="font-mono font-semibold tabular-nums">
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
                            ? `Diskon Total (${pricing.discountValue}%)`
                            : 'Potongan Harga Total'}
                        </span>
                        <span className="font-mono font-semibold tabular-nums">
                          -{formatRupiah(pricing.discount)}
                        </span>
                      </div>
                    </>
                  )}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                    <span className="font-bold text-[#1E2D7D]">Total Tagihan</span>
                    <span className="font-mono text-base font-extrabold text-[#1E2D7D] tabular-nums">
                      {formatRupiah(current.grandTotal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-emerald-700">
                    <span>Sudah Dibayar</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatRupiah(current.paidAmount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                    <span className="font-bold text-slate-900">Sisa Tagihan</span>
                    <span
                      className={`font-mono text-base font-extrabold tabular-nums ${
                        current.remainingAmount > 0 ? 'text-[#D91B24]' : 'text-emerald-700'
                      }`}
                    >
                      {formatRupiah(current.remainingAmount)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 pt-4 border-t border-slate-200 items-end">
                <div className="sm:col-span-7 space-y-2">
                  {current.notes && (
                    <div>
                      <p className="text-xs font-bold text-[#1E2D7D]">Catatan Nota</p>
                      <p className="text-xs text-slate-600 leading-relaxed">{current.notes}</p>
                    </div>
                  )}
                  <p className="text-[11px] text-slate-500 leading-relaxed">{settings.invoiceFooterNote}</p>
                </div>

                <div className="sm:col-span-5 text-center space-y-2">
                  <p className="text-xs font-semibold text-slate-600">Hormat Kami,</p>
                  <div className="h-24 flex items-center justify-center">
                    {settings.stampDataUrl ? (
                      <img
                        src={settings.stampDataUrl}
                        alt="Stempel / Tanda Tangan Tarbiyah Printing"
                        referrerPolicy="no-referrer"
                        className="max-h-24 max-w-[180px] object-contain"
                      />
                    ) : (
                      <div
                        className="inline-block -rotate-6 rounded-xl border-2 px-4 py-2 text-center"
                        style={{ borderColor: statusMeta.stampColor, color: statusMeta.stampColor }}
                      >
                        <p className="text-sm font-extrabold tracking-wide">{statusMeta.shortLabel}</p>
                        <p className="text-[10px] font-bold tracking-wider">TARBIYAH PRINTING</p>
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {current.issuedBy || 'Admin Tarbiyah Printing'}
                    </p>
                    <p className="text-[11px] text-slate-500">{settings.businessName}</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex h-2 w-full">
              <div className="w-[28%] bg-[#D91B24]" />
              <div className="w-[72%] bg-[#1E2D7D]" />
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
