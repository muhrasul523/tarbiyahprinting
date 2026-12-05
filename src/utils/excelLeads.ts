import type { Gender } from '../types';
import { normalizeGender, validateIndonesianMobile } from './formatters';

export interface ParsedLeadRow {
  rowNumber: number;
  name: string;
  gender: Gender;
  rawWa: string;
  normalizedWa: string;
  category: string;
  notes: string;
  status: 'VALID' | 'DUPLICATE_IN_FILE' | 'ALREADY_LEAD' | 'ALREADY_CUSTOMER' | 'INVALID_WA';
  reason?: string;
}

/**
 * Parses pasted text lines into candidate Calon Pelanggan rows.
 * Supports:
 * - "Nama, L/P, 0812..., Kategori, Catatan"
 * - "Nama, 0812..."
 * - "Nama | L | 0812..."
 * - "Nama<TAB>P<TAB>0812..."
 */
export function parsePastedLeadsText(
  rawText: string,
  defaultCategory: string,
  existingLeadWaSet: Set<string>,
  existingCustomerWaSet: Set<string>
): ParsedLeadRow[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const seenInBatch = new Set<string>();
  const results: ParsedLeadRow[] = [];

  lines.forEach((line, idx) => {
    const parts = line
      .split(/[,;\t|]/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    if (parts.length === 0) return;

    // Cari bagian yang paling menyerupai nomor HP
    let waIdx = parts.findIndex((p) => {
      const digits = p.replace(/[^\d]/g, '');
      return digits.length >= 9 && (digits.startsWith('08') || digits.startsWith('628') || digits.startsWith('8'));
    });
    if (waIdx === -1 && parts.length >= 2) {
      waIdx = parts.length === 2 ? 1 : 2;
    }
    if (waIdx === -1) waIdx = 0;

    const rawWa = parts[waIdx] || '';
    let name = '';
    let gender: Gender = '';
    let category = defaultCategory || 'Calon Pelanggan';
    let notes = '';

    const remaining = parts.filter((_, i) => i !== waIdx);
    for (const token of remaining) {
      const maybeGender = normalizeGender(token);
      if (!gender && maybeGender) {
        gender = maybeGender;
      } else if (!name) {
        name = token;
      } else if (category === (defaultCategory || 'Calon Pelanggan') && token.length <= 36) {
        category = token;
      } else {
        notes = notes ? `${notes}, ${token}` : token;
      }
    }

    if (!name) name = 'Calon Pelanggan';

    results.push(
      classifyLeadRow(
        idx + 1,
        name,
        gender,
        rawWa,
        category,
        notes,
        seenInBatch,
        existingLeadWaSet,
        existingCustomerWaSet
      )
    );
  });

  return results;
}

/**
 * Parses an uploaded Excel (.xlsx, .xls) or CSV file using SheetJS.
 */
export async function parseExcelLeadsFile(
  file: File,
  defaultCategory: string,
  existingLeadWaSet: Set<string>,
  existingCustomerWaSet: Set<string>
): Promise<ParsedLeadRow[]> {
  const XLSX = await import('xlsx');
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', raw: false });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];
  const worksheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });

  const seenInBatch = new Set<string>();
  const results: ParsedLeadRow[] = [];

  rows.forEach((rowObj, idx) => {
    const normalizedMap: Record<string, string> = {};
    Object.keys(rowObj).forEach((k) => {
      const cleanKey = k.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      normalizedMap[cleanKey] = String(rowObj[k] ?? '').trim();
    });

    const name =
      normalizedMap.nama ||
      normalizedMap.namalengkap ||
      normalizedMap.name ||
      normalizedMap.kontak ||
      normalizedMap.pelanggan ||
      '';
    const rawGender =
      normalizedMap.jeniskelamin ||
      normalizedMap.kelamin ||
      normalizedMap.jk ||
      normalizedMap.gender ||
      normalizedMap.lp ||
      '';
    const rawWa =
      normalizedMap.nomorwa ||
      normalizedMap.nowa ||
      normalizedMap.whatsapp ||
      normalizedMap.wa ||
      normalizedMap.nohp ||
      normalizedMap.hp ||
      normalizedMap.telepon ||
      normalizedMap.wanumber ||
      '';
    const category =
      normalizedMap.kategori ||
      normalizedMap.kelompok ||
      normalizedMap.segmen ||
      normalizedMap.category ||
      defaultCategory ||
      'Calon Pelanggan';
    const notes = normalizedMap.catatan || normalizedMap.keterangan || normalizedMap.notes || '';

    // Lewati baris kosong total
    if (!name && !rawWa) return;

    results.push(
      classifyLeadRow(
        idx + 2,
        name || 'Calon Pelanggan',
        normalizeGender(rawGender),
        rawWa,
        category,
        notes,
        seenInBatch,
        existingLeadWaSet,
        existingCustomerWaSet
      )
    );
  });

  return results;
}

function classifyLeadRow(
  rowNumber: number,
  name: string,
  gender: Gender,
  rawWa: string,
  category: string,
  notes: string,
  seenInBatch: Set<string>,
  existingLeadWaSet: Set<string>,
  existingCustomerWaSet: Set<string>
): ParsedLeadRow {
  const check = validateIndonesianMobile(rawWa);
  if (!check.valid) {
    return {
      rowNumber,
      name,
      gender,
      rawWa,
      normalizedWa: check.normalized,
      category,
      notes,
      status: 'INVALID_WA',
      reason: check.error || 'Format nomor WA tidak valid',
    };
  }
  const wa = check.normalized;
  if (existingCustomerWaSet.has(wa)) {
    return {
      rowNumber,
      name,
      gender,
      rawWa,
      normalizedWa: wa,
      category,
      notes,
      status: 'ALREADY_CUSTOMER',
      reason: 'Sudah terdaftar sebagai Pelanggan (tidak boleh ganda)',
    };
  }
  if (existingLeadWaSet.has(wa)) {
    return {
      rowNumber,
      name,
      gender,
      rawWa,
      normalizedWa: wa,
      category,
      notes,
      status: 'ALREADY_LEAD',
      reason: 'Sudah ada di daftar Calon Pelanggan',
    };
  }
  if (seenInBatch.has(wa)) {
    return {
      rowNumber,
      name,
      gender,
      rawWa,
      normalizedWa: wa,
      category,
      notes,
      status: 'DUPLICATE_IN_FILE',
      reason: 'Nomor ganda di dalam berkas/daftar yang sama',
    };
  }
  seenInBatch.add(wa);
  return {
    rowNumber,
    name,
    gender,
    rawWa,
    normalizedWa: wa,
    category,
    notes,
    status: 'VALID',
  };
}

/**
 * Generates and downloads a clean Excel (.xlsx) template for importing Calon Pelanggan.
 */
export async function downloadLeadsExcelTemplate(): Promise<void> {
  const XLSX = await import('xlsx');
  const sampleRows = [
    {
      Nama: 'Bapak Ahmad Fauzi (Panitia Sekolah)',
      'Jenis Kelamin': 'Laki-laki',
      'Nomor WA': '6281234567891',
      Kelompok: 'Sekolah & Yayasan',
      Catatan: 'Minat spanduk & brosur PPDB',
    },
    {
      Nama: 'Ibu Rahmawati (UMKM Kue)',
      'Jenis Kelamin': 'Perempuan',
      'Nomor WA': '085298765432',
      Kelompok: 'UMKM',
      Catatan: 'Tertarik cetak stiker label & box kemasan',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  ws['!cols'] = [{ wch: 34 }, { wch: 16 }, { wch: 18 }, { wch: 20 }, { wch: 36 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Calon Pelanggan');
  XLSX.writeFile(wb, 'Template_Calon_Pelanggan_Tarbiyah_Printing.xlsx');
}
