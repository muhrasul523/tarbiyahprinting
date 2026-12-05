/**
 * ============================================================================
 * TARBIYAH PRINTING — BACKEND GOOGLE APPS SCRIPT (Code.gs)
 * Percetakan & Souvenir Custom | Google Sheets + Google Drive + WA Gateway
 * ============================================================================
 *
 * PANDUAN SINGKAT DEPLOY:
 * 1. Buka Google Spreadsheet baru -> Extensions -> Apps Script.
 * 2. Hapus kode lama, tempel seluruh isi file backend/Code.gs ini, lalu Simpan.
 * 3. (Opsional) Atur Script Properties:
 *    - SUPER_ADMIN_CODE : kode akses Super Admin (default awal: TARBIYAH-SUPER-2026)
 *    - DRIVE_FOLDER_ID  : ID folder Google Drive tujuan penyimpanan logo/stempel/nota
 * 4. Pilih fungsi `setupDatabase` di toolbar -> klik Run -> izinkan akses.
 * 5. Klik Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Salin URL Web App (.../exec) lalu tempel di menu Pengaturan Super Admin
 *    atau di GitHub Secrets (`VITE_GAS_WEBAPP_URL`).
 */

var TP_CONFIG = {
  CACHE_TTL_SECONDS: 300,
  SESSION_TTL_DAYS: 90,
  LOCK_TIMEOUT_MS: 20000,
  DEFAULT_SUPER_ADMIN_CODE: '.',
  SHEETS: {
    ORDERS: 'Orders',
    PRODUCTS: 'Products',
    INVOICES: 'Invoices',
    ADMINS: 'Admins',
    SESSIONS: 'Sessions',
    LEADS: 'Leads',
    BROADCAST_LOGS: 'BroadcastLogs',
    SETTINGS: 'Settings',
    NOTIFICATIONS: 'Notifications'
  }
};

var TP_HEADERS = {
  Orders: [
    'id', 'order_code', 'source', 'customer_name', 'customer_wa',
    'customer_address', 'items_json', 'total_qty', 'subtotal', 'discount',
    'grand_total', 'dp_amount', 'paid_amount', 'remaining_amount',
    'payment_status', 'order_status', 'notes', 'design_url',
    'created_by', 'created_at', 'updated_at'
  ],
  Products: [
    'id', 'code', 'name', 'category', 'unit', 'base_price',
    'variants_json', 'min_order', 'lead_time', 'description',
    'image_key', 'is_active', 'sort_order', 'updated_at'
  ],
  Invoices: [
    'id', 'invoice_number', 'order_id', 'order_code', 'version',
    'payment_status', 'customer_name', 'customer_wa', 'items_json',
    'total_qty', 'grand_total', 'paid_amount', 'remaining_amount',
    'issued_at', 'issued_by', 'drive_file_id', 'drive_file_url',
    'sent_status', 'sent_at', 'notes'
  ],
  Admins: [
    'id', 'name', 'wa_number', 'role', 'is_active', 'created_at', 'last_login'
  ],
  Sessions: [
    'token', 'admin_id', 'name', 'wa_number', 'role',
    'created_at', 'expires_at', 'last_seen'
  ],
  Leads: [
    'id', 'name', 'wa_number', 'category', 'source',
    'notes', 'last_broadcast_at', 'created_at'
  ],
  BroadcastLogs: [
    'id', 'audience', 'target_count', 'success_count', 'failed_count',
    'template_preview', 'sent_by', 'sent_at'
  ],
  Settings: [
    'key', 'value', 'updated_at'
  ],
  Notifications: [
    'id', 'type', 'title', 'message', 'ref_id', 'is_read', 'created_at'
  ]
};

var TEXT_COLUMNS = [
  'customer_wa', 'wa_number', 'order_code', 'invoice_number',
  'code', 'token', 'id', 'order_id', 'admin_id', 'ref_id'
];

/* ========================================================================== *
 * 1. SETUP DATABASE (IDEMPOTENT & AMAN DIJALANKAN BERULANG)
 * ========================================================================== */

function setupDatabase() {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheetNames = Object.keys(TP_HEADERS);
    var created = [];

    for (var i = 0; i < sheetNames.length; i++) {
      var name = sheetNames[i];
      var expectedHeaders = TP_HEADERS[name];
      var sheet = ss.getSheetByName(name);
      if (!sheet) {
        sheet = ss.insertSheet(name);
        created.push(name);
      }

      var lastCol = sheet.getLastColumn();
      var currentHeaders = lastCol > 0
        ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); })
        : [];

      if (currentHeaders.length === 0 || (currentHeaders.length === 1 && !currentHeaders[0])) {
        sheet.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
        currentHeaders = expectedHeaders.slice();
      } else {
        for (var h = 0; h < expectedHeaders.length; h++) {
          if (currentHeaders.indexOf(expectedHeaders[h]) === -1) {
            currentHeaders.push(expectedHeaders[h]);
            sheet.getRange(1, currentHeaders.length).setValue(expectedHeaders[h]);
          }
        }
      }

      // Header styling & freeze row 1
      sheet.setFrozenRows(1);
      var headerRange = sheet.getRange(1, 1, 1, currentHeaders.length);
      headerRange.setFontWeight('bold');
      headerRange.setBackground('#1E2D7D');
      headerRange.setFontColor('#FFFFFF');

      // Format kolom WA/ID sebagai teks '@' agar tidak menjadi notasi ilmiah
      for (var c = 0; c < currentHeaders.length; c++) {
        if (TEXT_COLUMNS.indexOf(currentHeaders[c]) !== -1) {
          sheet.getRange(2, c + 1, Math.max(sheet.getMaxRows() - 1, 100), 1).setNumberFormat('@');
        }
      }
    }

    seedInitialData_(ss);
    ensureDailyTriggers_();
    clearPublicCache_();

    return {
      ok: true,
      message: 'Setup database Tarbiyah Printing selesai.',
      createdSheets: created,
      timestamp: nowIso_()
    };
  });
}

function seedInitialData_(ss) {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SUPER_ADMIN_CODE')) {
    props.setProperty('SUPER_ADMIN_CODE', TP_CONFIG.DEFAULT_SUPER_ADMIN_CODE);
  }

  // Seed default Settings jika masih kosong
  var settingsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS);
  var existingSettings = readSheetAsObjects_(settingsSheet);
  if (existingSettings.length === 0) {
    var defaultSettings = {
      business_name: 'Tarbiyah Printing',
      tagline: 'Percetakan & Souvenir Custom',
      city: 'Makassar',
      address: 'Jl. Perintis Kemerdekaan No. 88, Tamalanrea, Makassar, Sulawesi Selatan',
      whatsapp_admin: '6281234567890',
      email: 'order@tarbiyahprinting.com',
      operational_hours: 'Senin - Sabtu, 08.30 - 17.30 WITA',
      logo_data_url: '',
      stamp_data_url: '',
      drive_folder_id: props.getProperty('DRIVE_FOLDER_ID') || '',
      bank_accounts_json: JSON.stringify([
        { id: 'bank-bsi', bankName: 'BSI (Bank Syariah Indonesia)', accountNumber: '7189234561', accountHolder: 'Tarbiyah Printing' },
        { id: 'bank-bca', bankName: 'Bank BCA', accountNumber: '7890456123', accountHolder: 'Tarbiyah Printing Makassar' }
      ]),
      wa_gateway_provider: 'none',
      wa_gateway_url: '',
      wa_gateway_token: '',
      invoice_footer_note: 'Terima kasih telah mempercayakan kebutuhan cetak & souvenir Anda kepada Tarbiyah Printing. Mohon simpan nota ini sebagai bukti transaksi resmi.'
    };
    var keys = Object.keys(defaultSettings);
    for (var i = 0; i < keys.length; i++) {
      appendRowByHeaderMap_(settingsSheet, {
        key: keys[i],
        value: String(defaultSettings[keys[i]]),
        updated_at: nowIso_()
      });
    }
  }

  // Seed default akun Super Admin, Owner, dan Admin acak jika tabel Admins masih kosong
  var adminsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.ADMINS);
  var existingAdmins = readSheetAsObjects_(adminsSheet);
  if (existingAdmins.length === 0) {
    appendRowByHeaderMap_(adminsSheet, {
      id: 'ADM-001',
      name: 'Super Admin Utama',
      wa_number: '6281234567890',
      role: 'SUPER_ADMIN',
      is_active: 'TRUE',
      created_at: nowIso_(),
      last_login: ''
    });
    appendRowByHeaderMap_(adminsSheet, {
      id: 'ADM-002',
      name: 'Pemilik Tarbiyah Printing',
      wa_number: '6281355442211',
      role: 'OWNER',
      is_active: 'TRUE',
      created_at: nowIso_(),
      last_login: ''
    });
    appendRowByHeaderMap_(adminsSheet, {
      id: 'ADM-003',
      name: 'Admin Pesanan 1',
      wa_number: '6285244118899',
      role: 'ADMIN',
      is_active: 'TRUE',
      created_at: nowIso_(),
      last_login: ''
    });
    appendRowByHeaderMap_(adminsSheet, {
      id: 'ADM-004',
      name: 'Admin Pesanan 2',
      wa_number: '6282199337744',
      role: 'ADMIN',
      is_active: 'TRUE',
      created_at: nowIso_(),
      last_login: ''
    });
  }

  // Seed default Katalog Produk jika kosong
  var productsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.PRODUCTS);
  var existingProducts = readSheetAsObjects_(productsSheet);
  if (existingProducts.length === 0) {
    var defaultProducts = [
      {
        id: 'PRD-001', code: 'SPK-FLX', name: 'Spanduk / Baliho Flexi Outdoor',
        category: 'Spanduk & Banner', unit: 'm²', base_price: 25000,
        variants_json: JSON.stringify([
          { label: 'Flexi China 280gr (Standard)', price: 25000 },
          { label: 'Flexi Korea 340gr (Tebal)', price: 38000 },
          { label: 'Flexi Korcin 440gr (Premium)', price: 52000 }
        ]),
        min_order: 1, lead_time: '1 Hari Kerja',
        description: 'Cetak spanduk outdoor resolusi tinggi, warna tajam, gratis mata ayam & finishing lipat pinggir.',
        image_key: 'spanduk', is_active: 'TRUE', sort_order: 1, updated_at: nowIso_()
      },
      {
        id: 'PRD-002', code: 'BNR-XST', name: 'X-Banner & Roll-Up Banner',
        category: 'Spanduk & Banner', unit: 'set', base_price: 85000,
        variants_json: JSON.stringify([
          { label: 'X-Banner 60x160 cm + Rangka', price: 85000 },
          { label: 'Y-Banner 60x160 cm Kokoh', price: 110000 },
          { label: 'Roll-Up Banner 80x200 cm Albatros', price: 295000 }
        ]),
        min_order: 1, lead_time: '1-2 Hari Kerja',
        description: 'Paket cetak lengkap dengan rangka aluminium/fiber rapi untuk promosi toko, seminar, dan pameran.',
        image_key: 'spanduk', is_active: 'TRUE', sort_order: 2, updated_at: nowIso_()
      },
      {
        id: 'PRD-003', code: 'SVR-MUG', name: 'Mug Keramik Custom Full Print',
        category: 'Souvenir Custom', unit: 'pcs', base_price: 22000,
        variants_json: JSON.stringify([
          { label: 'Mug Putih Standar SNI (Box)', price: 22000 },
          { label: 'Mug Warna Dalam (Navy / Merah)', price: 28000 },
          { label: 'Mug Bunglon / Magic Print', price: 42000 }
        ]),
        min_order: 12, lead_time: '2-3 Hari Kerja',
        description: 'Mug keramik lapisan coating sublimasi premium, awet dicuci, cocok untuk seminar, sekolah, & hadiah.',
        image_key: 'souvenir', is_active: 'TRUE', sort_order: 3, updated_at: nowIso_()
      },
      {
        id: 'PRD-004', code: 'SVR-TMB', name: 'Tumbler Stainless Grafir / UV Print',
        category: 'Souvenir Custom', unit: 'pcs', base_price: 65000,
        variants_json: JSON.stringify([
          { label: 'Tumbler Sakura 500ml Grafir Laser', price: 65000 },
          { label: 'Tumbler LED Suhu 500ml UV Print', price: 78000 },
          { label: 'Tumbler Bowling Premium + Box', price: 95000 }
        ]),
        min_order: 10, lead_time: '3-4 Hari Kerja',
        description: 'Tumbler termos tahan panas/dingin dengan grafir laser permanen atau cetak UV full color.',
        image_key: 'souvenir', is_active: 'TRUE', sort_order: 4, updated_at: nowIso_()
      },
      {
        id: 'PRD-005', code: 'SVR-TOT', name: 'Goodie Bag & Tote Bag Custom',
        category: 'Souvenir Custom', unit: 'pcs', base_price: 18500,
        variants_json: JSON.stringify([
          { label: 'Spunbond Press 30x40 cm', price: 7500 },
          { label: 'Blacu Tebal Sablon 30x40 cm', price: 18500 },
          { label: 'Kanvas Premium DTF 35x40 cm', price: 36000 }
        ]),
        min_order: 25, lead_time: '3-5 Hari Kerja',
        description: 'Tas souvenir seminar, pengajian, lembaga pendidikan, dan acara perusahaan dengan jahitan rapi.',
        image_key: 'souvenir', is_active: 'TRUE', sort_order: 5, updated_at: nowIso_()
      },
      {
        id: 'PRD-006', code: 'CTK-BRS', name: 'Brosur, Flyer & Undangan',
        category: 'Buku & Percetakan', unit: 'lembar', base_price: 650,
        variants_json: JSON.stringify([
          { label: 'Brosur A5 Art Paper 120gr (1 Sisi)', price: 650 },
          { label: 'Brosur A4 Art Paper 150gr (2 Sisi)', price: 1450 },
          { label: 'Undangan Hardcover Foil + Amplop', price: 6500 }
        ]),
        min_order: 100, lead_time: '2-3 Hari Kerja',
        description: 'Cetak offset & digital printing tajam dengan potongan presisi dan opsi lipat 2/3.',
        image_key: 'buku', is_active: 'TRUE', sort_order: 6, updated_at: nowIso_()
      },
      {
        id: 'PRD-007', code: 'CTK-BKU', name: 'Buku Agenda, Modul & Yasin Custom',
        category: 'Buku & Percetakan', unit: 'eks', base_price: 24000,
        variants_json: JSON.stringify([
          { label: 'Blocknote A5 Spiral Isi 50 Lbr', price: 16000 },
          { label: 'Buku Modul / Panduan Softcover', price: 24000 },
          { label: 'Buku Agenda Hardcover Custom Logo', price: 52000 }
        ]),
        min_order: 20, lead_time: '4-6 Hari Kerja',
        description: 'Cetak buku kegiatan, modul pelatihan, buku tabungan sekolah, hingga agenda hardcover instansi.',
        image_key: 'buku', is_active: 'TRUE', sort_order: 7, updated_at: nowIso_()
      },
      {
        id: 'PRD-008', code: 'STK-VNL', name: 'Stiker Label & Kemasan Produk',
        category: 'Stiker & Kemasan', unit: 'lembar A3+', base_price: 12000,
        variants_json: JSON.stringify([
          { label: 'Stiker Chromo A3+ + Kiss Cut', price: 12000 },
          { label: 'Stiker Vinyl Anti Air A3+ + Cut', price: 18500 },
          { label: 'Box Kemasan Ivory 300gr Laminasi', price: 3200 }
        ]),
        min_order: 5, lead_time: '1-2 Hari Kerja',
        description: 'Stiker label makanan, minuman, kosmetik, dan kemasan box custom tahan lama dengan potong pola presisi.',
        image_key: 'stiker', is_active: 'TRUE', sort_order: 8, updated_at: nowIso_()
      }
    ];
    for (var p = 0; p < defaultProducts.length; p++) {
      appendRowByHeaderMap_(productsSheet, defaultProducts[p]);
    }
  }
}

function ensureDailyTriggers_() {
  var triggers = ScriptApp.getProjectTriggers();
  var hasCleanup = false;
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'cleanupExpiredSessions') {
      hasCleanup = true;
      break;
    }
  }
  if (!hasCleanup) {
    ScriptApp.newTrigger('cleanupExpiredSessions')
      .timeBased()
      .everyDays(1)
      .atHour(3)
      .create();
  }
}

function cleanupExpiredSessions() {
  withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.SESSIONS);
    if (!sheet) return;
    var rows = readSheetAsObjects_(sheet);
    var nowMs = new Date().getTime();
    var toDelete = [];
    for (var i = 0; i < rows.length; i++) {
      var expMs = new Date(rows[i].expires_at).getTime();
      if (!expMs || expMs < nowMs) {
        toDelete.push(rows[i].token);
      }
    }
    for (var j = 0; j < toDelete.length; j++) {
      deleteRowByKey_(sheet, 'token', toDelete[j]);
    }
  });
}

/* ========================================================================== *
 * 2. ENTRY POINTS HTTP (doGet & doPost)
 * ========================================================================== */

function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    var action = String(params.action || 'ping');

    if (action === 'ping') {
      return jsonResponse_({
        ok: true,
        service: 'Tarbiyah Printing GAS Backend',
        timestamp: nowIso_()
      });
    }

    if (action === 'getPublicBootstrap') {
      return jsonResponse_(handleGetPublicBootstrap_());
    }

    return jsonResponse_({ ok: false, error: 'Aksi GET tidak dikenal: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);
    var action = String(payload.action || '');
    var token = String(payload.token || '');
    var data = payload.data || {};

    // Endpoint Publik (tanpa login)
    if (action === 'ping') {
      return jsonResponse_({ ok: true, timestamp: nowIso_() });
    }
    if (action === 'getPublicBootstrap') {
      return jsonResponse_(handleGetPublicBootstrap_());
    }
    if (action === 'createPublicOrder') {
      return jsonResponse_(handleCreateOrder_(data, 'WEB', 'Pelanggan Web'));
    }
    if (action === 'lookupPublicOrders') {
      return jsonResponse_(handleLookupPublicOrders_(data));
    }
    if (action === 'login') {
      return jsonResponse_(handleLogin_(data));
    }
    if (action === 'verifySession') {
      return jsonResponse_(handleVerifySession_(token));
    }
    if (action === 'logout') {
      return jsonResponse_(handleLogout_(token));
    }

    // Endpoint Terproteksi (Admin & Super Admin)
    var session = requireAuth_(token, 'ADMIN');

    switch (action) {
      case 'getAdminBootstrap':
        return jsonResponse_(handleGetAdminBootstrap_(session));
      case 'createAdminOrder':
        return jsonResponse_(handleCreateOrder_(data, 'ADMIN', session.name));
      case 'updateOrder':
        return jsonResponse_(handleUpdateOrder_(data, session));
      case 'updateOrderPayment':
        return jsonResponse_(handleUpdateOrderPayment_(data, session));
      case 'deleteOrder':
        return jsonResponse_(handleDeleteOrder_(data, session));
      case 'saveProduct':
        return jsonResponse_(handleSaveProduct_(data));
      case 'deleteProduct':
        return jsonResponse_(handleDeleteProduct_(data));
      case 'createInvoiceVersion':
        return jsonResponse_(handleCreateInvoiceVersion_(data, session));
      case 'markInvoiceSent':
        return jsonResponse_(handleMarkInvoiceSent_(data));
      case 'saveLead':
        return jsonResponse_(handleSaveLead_(data));
      case 'bulkSaveLeads':
        return jsonResponse_(handleBulkSaveLeads_(data));
      case 'deleteLead':
        return jsonResponse_(handleDeleteLead_(data));
      case 'sendWhatsApp':
        return jsonResponse_(handleSendWhatsApp_(data, session));
      case 'sendBroadcastBatch':
        return jsonResponse_(handleSendBroadcastBatch_(data, session));
      case 'markNotificationsRead':
        return jsonResponse_(handleMarkNotificationsRead_(data));

      // Endpoint OWNER & SUPER_ADMIN (Kelola Akun Admin)
      case 'saveAdmin':
        requireAuth_(token, 'OWNER');
        return jsonResponse_(handleSaveAdmin_(data, session));
      case 'deleteAdmin':
        requireAuth_(token, 'OWNER');
        return jsonResponse_(handleDeleteAdmin_(data, session));

      // Endpoint Khusus SUPER_ADMIN
      case 'saveSettings':
        requireAuth_(token, 'SUPER_ADMIN');
        return jsonResponse_(handleSaveSettings_(data));
      case 'uploadDriveAsset':
        requireAuth_(token, 'SUPER_ADMIN');
        return jsonResponse_(handleUploadDriveAsset_(data));
      case 'runSetupDatabase':
        requireAuth_(token, 'SUPER_ADMIN');
        return jsonResponse_(setupDatabase());
      default:
        return jsonResponse_({ ok: false, error: 'Aksi POST tidak dikenal: ' + action });
    }
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

/* ========================================================================== *
 * 3. AUTENTIKASI & SESI PERSISTEN ("CUKUP LOGIN SEKALI SAJA")
 * ========================================================================== */

function handleLogin_(data) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var adminsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.ADMINS);
    var sessionsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.SESSIONS);
    if (!adminsSheet || !sessionsSheet) {
      setupDatabase();
      adminsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.ADMINS);
      sessionsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.SESSIONS);
    }

    var input = String(data.identifier || '').trim();
    if (!input) {
      return { ok: false, error: 'Masukkan Nomor WA terdaftar atau Kode Akses.' };
    }

    var props = PropertiesService.getScriptProperties();
    var superCode = String(props.getProperty('SUPER_ADMIN_CODE') || TP_CONFIG.DEFAULT_SUPER_ADMIN_CODE).trim();

    var matchedAdmin = null;
    var admins = readSheetAsObjects_(adminsSheet);

    // 1. Cek apakah input cocok dengan Kode Akses Super Admin
    if (superCode && input === superCode) {
      for (var i = 0; i < admins.length; i++) {
        if (String(admins[i].role).toUpperCase() === 'SUPER_ADMIN' && isTruthy_(admins[i].is_active)) {
          matchedAdmin = admins[i];
          break;
        }
      }
      if (!matchedAdmin) {
        matchedAdmin = {
          id: 'SUPER-ROOT',
          name: 'Super Admin',
          wa_number: '',
          role: 'SUPER_ADMIN'
        };
      }
    } else {
      // 2. Cek berdasarkan Nomor WA terdaftar & aktif
      var normWa = normalizeWa_(input);
      if (!normWa || normWa.length < 10) {
        return { ok: false, error: 'Nomor WA atau Kode Akses tidak valid.' };
      }
      for (var j = 0; j < admins.length; j++) {
        if (normalizeWa_(admins[j].wa_number) === normWa) {
          if (!isTruthy_(admins[j].is_active)) {
            return { ok: false, error: 'Akun admin ini sedang dinonaktifkan. Hubungi Super Admin.' };
          }
          matchedAdmin = admins[j];
          break;
        }
      }
    }

    if (!matchedAdmin) {
      return { ok: false, error: 'Nomor WA tidak terdaftar atau Kode Akses salah.' };
    }

    var token = 'TP_' + Utilities.getUuid().replace(/-/g, '') + '_' + new Date().getTime();
    var now = new Date();
    var expires = new Date(now.getTime() + TP_CONFIG.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

    var sessionObj = {
      token: token,
      admin_id: String(matchedAdmin.id || 'ADM'),
      name: String(matchedAdmin.name || 'Admin'),
      wa_number: normalizeWa_(matchedAdmin.wa_number || ''),
      role: String(matchedAdmin.role || 'ADMIN').toUpperCase(),
      created_at: now.toISOString(),
      expires_at: expires.toISOString(),
      last_seen: now.toISOString()
    };

    appendRowByHeaderMap_(sessionsSheet, sessionObj);

    if (matchedAdmin.id && matchedAdmin.id !== 'SUPER-ROOT') {
      updateRowByHeaderMap_(adminsSheet, 'id', matchedAdmin.id, { last_login: now.toISOString() });
    }

    return {
      ok: true,
      token: token,
      user: {
        id: sessionObj.admin_id,
        name: sessionObj.name,
        waNumber: sessionObj.wa_number,
        role: sessionObj.role
      },
      expiresAt: sessionObj.expires_at
    };
  });
}

function handleVerifySession_(token) {
  if (!token) return { ok: false, valid: false, error: 'Token sesi kosong.' };
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sessionsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.SESSIONS);
  if (!sessionsSheet) return { ok: false, valid: false, error: 'Database belum diinisialisasi.' };

  var sessions = readSheetAsObjects_(sessionsSheet);
  var found = null;
  for (var i = 0; i < sessions.length; i++) {
    if (String(sessions[i].token) === String(token)) {
      found = sessions[i];
      break;
    }
  }
  if (!found) return { ok: false, valid: false, error: 'Sesi tidak ditemukan.' };

  var expMs = new Date(found.expires_at).getTime();
  if (!expMs || expMs < new Date().getTime()) {
    withLock_(function () {
      deleteRowByKey_(sessionsSheet, 'token', token);
    });
    return { ok: false, valid: false, error: 'Sesi telah kedaluwarsa.' };
  }

  // Pastikan akun masih aktif bila bukan SUPER-ROOT
  if (found.admin_id && found.admin_id !== 'SUPER-ROOT') {
    var adminsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.ADMINS);
    var admins = readSheetAsObjects_(adminsSheet);
    var active = false;
    for (var j = 0; j < admins.length; j++) {
      if (String(admins[j].id) === String(found.admin_id) && isTruthy_(admins[j].is_active)) {
        active = true;
        found.name = admins[j].name;
        found.role = String(admins[j].role).toUpperCase();
        found.wa_number = normalizeWa_(admins[j].wa_number);
        break;
      }
    }
    if (!active) {
      return { ok: false, valid: false, error: 'Akun admin tidak lagi aktif.' };
    }
  }

  // Perpanjang masa aktif sesi otomatis (rolling session 90 hari)
  withLock_(function () {
    var newExp = new Date(new Date().getTime() + TP_CONFIG.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
    updateRowByHeaderMap_(sessionsSheet, 'token', token, {
      last_seen: nowIso_(),
      expires_at: newExp
    });
  });

  return {
    ok: true,
    valid: true,
    user: {
      id: found.admin_id,
      name: found.name,
      waNumber: normalizeWa_(found.wa_number),
      role: String(found.role).toUpperCase()
    }
  };
}

function handleLogout_(token) {
  if (!token) return { ok: true };
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sessionsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.SESSIONS);
    if (sessionsSheet) {
      deleteRowByKey_(sessionsSheet, 'token', token);
    }
    return { ok: true };
  });
}

function requireAuth_(token, requiredRole) {
  var res = handleVerifySession_(token);
  if (!res.ok || !res.valid) {
    throw new Error(res.error || 'Sesi berakhir. Silakan masuk kembali.');
  }
  var role = String(res.user.role || '').toUpperCase();
  if (requiredRole === 'SUPER_ADMIN' && role !== 'SUPER_ADMIN') {
    throw new Error('Akses dibatasi khusus untuk Super Admin.');
  }
  if (requiredRole === 'OWNER' && role !== 'OWNER' && role !== 'SUPER_ADMIN') {
    throw new Error('Akses dibatasi khusus untuk Pemilik atau Super Admin.');
  }
  return res.user;
}

function handleLookupPublicOrders_(data) {
  var rawQuery = String(data.query || '').trim();
  if (!rawQuery || rawQuery.length < 6) {
    return { ok: false, error: 'Masukkan Nomor WhatsApp atau Kode Pesanan yang lengkap.' };
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ordersSheet = ss.getSheetByName(TP_CONFIG.SHEETS.ORDERS);
  var invoicesSheet = ss.getSheetByName(TP_CONFIG.SHEETS.INVOICES);
  if (!ordersSheet) return { ok: true, orders: [] };

  var normWa = normalizeWa_(rawQuery);
  var upperCode = rawQuery.toUpperCase();
  var allOrders = readSheetAsObjects_(ordersSheet);
  var allInvoices = invoicesSheet ? readSheetAsObjects_(invoicesSheet) : [];

  var matched = [];
  for (var i = 0; i < allOrders.length; i++) {
    var o = allOrders[i];
    var orderCodeMatch = String(o.order_code || '').toUpperCase() === upperCode;
    var waMatch = normWa.length >= 10 && normalizeWa_(o.customer_wa || '') === normWa;
    if (orderCodeMatch || waMatch) {
      var formatted = formatOrderOut_(o);
      var relatedInvs = [];
      for (var j = 0; j < allInvoices.length; j++) {
        if (String(allInvoices[j].order_id) === String(o.id)) {
          relatedInvs.push({
            invoiceNumber: String(allInvoices[j].invoice_number || ''),
            version: Number(allInvoices[j].version || 1),
            paymentStatus: String(allInvoices[j].payment_status || 'BELUM_BAYAR'),
            issuedAt: String(allInvoices[j].issued_at || '')
          });
        }
      }
      relatedInvs.sort(function (a, b) { return b.version - a.version; });
      matched.push({
        id: formatted.id,
        orderCode: formatted.orderCode,
        customerName: formatted.customerName,
        items: formatted.items,
        totalQty: formatted.totalQty,
        grandTotal: formatted.grandTotal,
        paidAmount: formatted.paidAmount,
        remainingAmount: formatted.remainingAmount,
        paymentStatus: formatted.paymentStatus,
        orderStatus: formatted.orderStatus,
        createdAt: formatted.createdAt,
        updatedAt: formatted.updatedAt,
        invoices: relatedInvs
      });
    }
  }
  matched.sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
  return { ok: true, orders: matched };
}

/* ========================================================================== *
 * 4. PUBLIC & ADMIN BOOTSTRAP (DENGAN CACHESERVICE)
 * ========================================================================== */

function handleGetPublicBootstrap_() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get('tp_public_bootstrap');
  if (cached) {
    try {
      return JSON.parse(cached);
    } catch (e) {}
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var productsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.PRODUCTS);
  var settingsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS);

  var products = productsSheet ? readSheetAsObjects_(productsSheet) : [];
  var activeProducts = [];
  for (var i = 0; i < products.length; i++) {
    if (isTruthy_(products[i].is_active)) {
      activeProducts.push(formatProductOut_(products[i]));
    }
  }
  activeProducts.sort(function (a, b) { return a.sortOrder - b.sortOrder; });

  var settingsMap = readSettingsMap_(settingsSheet);
  // HANYA data publik yang dikirim ke landing page — tanpa token/gateway/folder internal!
  var publicProfile = {
    businessName: settingsMap.business_name || 'Tarbiyah Printing',
    tagline: settingsMap.tagline || 'Percetakan & Souvenir Custom',
    city: settingsMap.city || 'Makassar',
    address: settingsMap.address || '',
    whatsappAdmin: normalizeWa_(settingsMap.whatsapp_admin || ''),
    email: settingsMap.email || '',
    operationalHours: settingsMap.operational_hours || '',
    logoDataUrl: settingsMap.logo_data_url || ''
  };

  var response = {
    ok: true,
    products: activeProducts,
    profile: publicProfile,
    fetchedAt: nowIso_()
  };

  try {
    var serialized = JSON.stringify(response);
    if (serialized.length < 95000) {
      cache.put('tp_public_bootstrap', serialized, TP_CONFIG.CACHE_TTL_SECONDS);
    }
  } catch (e) {}

  return response;
}

function handleGetAdminBootstrap_(session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var orders = readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.ORDERS)).map(formatOrderOut_);
  var products = readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.PRODUCTS)).map(formatProductOut_);
  var invoices = readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.INVOICES)).map(formatInvoiceOut_);
  var leads = readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.LEADS)).map(formatLeadOut_);
  var broadcastLogs = readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.BROADCAST_LOGS)).map(formatBroadcastLogOut_);
  var notifications = readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.NOTIFICATIONS)).map(formatNotificationOut_);
  var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));

  orders.sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
  invoices.sort(function (a, b) { return String(b.issuedAt).localeCompare(String(a.issuedAt)); });
  notifications.sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
  products.sort(function (a, b) { return a.sortOrder - b.sortOrder; });

  var settingsOut = {
    businessName: settingsMap.business_name || 'Tarbiyah Printing',
    tagline: settingsMap.tagline || 'Percetakan & Souvenir Custom',
    city: settingsMap.city || 'Makassar',
    address: settingsMap.address || '',
    whatsappAdmin: normalizeWa_(settingsMap.whatsapp_admin || ''),
    email: settingsMap.email || '',
    operationalHours: settingsMap.operational_hours || '',
    logoDataUrl: settingsMap.logo_data_url || '',
    stampDataUrl: settingsMap.stamp_data_url || '',
    bankAccounts: safeJsonParse_(settingsMap.bank_accounts_json, []),
    invoiceFooterNote: settingsMap.invoice_footer_note || ''
  };

  var isSuper = session.role === 'SUPER_ADMIN';
  var isOwner = session.role === 'OWNER';
  var admins = [];
  if (isSuper) {
    settingsOut.driveFolderId = settingsMap.drive_folder_id || '';
    settingsOut.waGatewayProvider = settingsMap.wa_gateway_provider || 'none';
    settingsOut.waGatewayUrl = settingsMap.wa_gateway_url || '';
    settingsOut.waGatewayToken = settingsMap.wa_gateway_token || '';
    admins = readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.ADMINS)).map(formatAdminOut_);
  } else if (isOwner) {
    admins = readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.ADMINS))
      .map(formatAdminOut_)
      .filter(function (a) { return a.role !== 'SUPER_ADMIN'; });
  }

  return {
    ok: true,
    user: session,
    orders: orders,
    products: products,
    invoices: invoices,
    leads: leads,
    broadcastLogs: broadcastLogs,
    notifications: notifications.slice(0, 100),
    settings: settingsOut,
    admins: admins,
    fetchedAt: nowIso_()
  };
}

/* ========================================================================== *
 * 5. PESANAN & RIWAYAT NOTA (BELUM BAYAR -> DP -> LUNAS)
 * ========================================================================== */

function handleCreateOrder_(data, source, actorName) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var ordersSheet = ss.getSheetByName(TP_CONFIG.SHEETS.ORDERS);
    var invoicesSheet = ss.getSheetByName(TP_CONFIG.SHEETS.INVOICES);

    var customerName = String(data.customerName || '').trim();
    var customerWa = normalizeWa_(data.customerWa || '');
    var items = Array.isArray(data.items) ? data.items : [];

    if (!customerName) throw new Error('Nama pelanggan wajib diisi.');
    if (!customerWa || customerWa.length < 10) throw new Error('Nomor WhatsApp pelanggan tidak valid.');
    if (items.length === 0) throw new Error('Minimal satu produk harus dipilih.');

    var totalQty = 0;
    var subtotal = 0;
    var normalizedItems = [];
    for (var i = 0; i < items.length; i++) {
      var qty = Math.max(1, Number(items[i].qty || 1));
      var unitPrice = Math.max(0, Number(items[i].unitPrice || 0));
      var lineSub = qty * unitPrice;
      totalQty += qty;
      subtotal += lineSub;
      normalizedItems.push({
        productId: String(items[i].productId || ''),
        productName: String(items[i].productName || 'Produk Custom'),
        sizeSpec: String(items[i].sizeSpec || '-'),
        qty: qty,
        unit: String(items[i].unit || 'pcs'),
        unitPrice: unitPrice,
        subtotal: lineSub
      });
    }

    var discount = Math.max(0, Number(data.discount || 0));
    var grandTotal = Math.max(0, subtotal - discount);
    var paymentStatus = String(data.paymentStatus || 'BELUM_BAYAR').toUpperCase();
    if (source === 'WEB') paymentStatus = 'BELUM_BAYAR';

    var paidAmount = 0;
    if (paymentStatus === 'LUNAS') {
      paidAmount = grandTotal;
    } else if (paymentStatus === 'DP') {
      paidAmount = Math.min(grandTotal, Math.max(0, Number(data.dpAmount || data.paidAmount || 0)));
    }
    var remainingAmount = Math.max(0, grandTotal - paidAmount);

    var now = nowIso_();
    var id = 'ORD-' + Utilities.getUuid().slice(0, 8).toUpperCase();
    var orderCode = generateOrderCode_(ordersSheet);

    var orderRow = {
      id: id,
      order_code: orderCode,
      source: source,
      customer_name: customerName,
      customer_wa: customerWa,
      customer_address: String(data.customerAddress || '').trim(),
      items_json: JSON.stringify(normalizedItems),
      total_qty: totalQty,
      subtotal: subtotal,
      discount: discount,
      grand_total: grandTotal,
      dp_amount: paymentStatus === 'DP' ? paidAmount : 0,
      paid_amount: paidAmount,
      remaining_amount: remainingAmount,
      payment_status: paymentStatus,
      order_status: String(data.orderStatus || 'BARU').toUpperCase(),
      notes: String(data.notes || '').trim(),
      design_url: String(data.designUrl || '').trim(),
      created_by: actorName,
      created_at: now,
      updated_at: now
    };

    appendRowByHeaderMap_(ordersSheet, orderRow);

    // Otomatis terbitkan Nota Versi 1 sesuai status pembayaran awal
    var invoiceRow = createInvoiceRecord_(invoicesSheet, orderRow, 1, actorName, 'Nota awal diterbitkan otomatis.');

    // Catat Notifikasi
    addNotification_(
      ss,
      source === 'WEB' ? 'ORDER_NEW' : 'ORDER_ADMIN',
      source === 'WEB' ? 'Pesanan Mandiri Baru' : 'Pesanan Manual Admin',
      customerName + ' (' + orderCode + ') — Rp ' + formatNumberId_(grandTotal),
      id
    );

    return {
      ok: true,
      order: formatOrderOut_(orderRow),
      invoice: formatInvoiceOut_(invoiceRow)
    };
  });
}

function handleUpdateOrder_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var ordersSheet = ss.getSheetByName(TP_CONFIG.SHEETS.ORDERS);
    var id = String(data.id || '');
    if (!id) throw new Error('ID pesanan wajib diisi.');

    var orders = readSheetAsObjects_(ordersSheet);
    var existing = null;
    for (var i = 0; i < orders.length; i++) {
      if (String(orders[i].id) === id) {
        existing = orders[i];
        break;
      }
    }
    if (!existing) throw new Error('Pesanan tidak ditemukan.');

    var patch = { updated_at: nowIso_() };
    if (data.customerName !== undefined) patch.customer_name = String(data.customerName).trim();
    if (data.customerWa !== undefined) patch.customer_wa = normalizeWa_(data.customerWa);
    if (data.customerAddress !== undefined) patch.customer_address = String(data.customerAddress).trim();
    if (data.orderStatus !== undefined) patch.order_status = String(data.orderStatus).toUpperCase();
    if (data.notes !== undefined) patch.notes = String(data.notes).trim();
    if (data.designUrl !== undefined) patch.design_url = String(data.designUrl).trim();

    if (Array.isArray(data.items) && data.items.length > 0) {
      var totalQty = 0;
      var subtotal = 0;
      var normalizedItems = data.items.map(function (it) {
        var qty = Math.max(1, Number(it.qty || 1));
        var unitPrice = Math.max(0, Number(it.unitPrice || 0));
        var sub = qty * unitPrice;
        totalQty += qty;
        subtotal += sub;
        return {
          productId: String(it.productId || ''),
          productName: String(it.productName || 'Produk Custom'),
          sizeSpec: String(it.sizeSpec || '-'),
          qty: qty,
          unit: String(it.unit || 'pcs'),
          unitPrice: unitPrice,
          subtotal: sub
        };
      });
      var discount = data.discount !== undefined ? Math.max(0, Number(data.discount)) : Number(existing.discount || 0);
      var grandTotal = Math.max(0, subtotal - discount);
      var paid = Number(existing.paid_amount || 0);
      patch.items_json = JSON.stringify(normalizedItems);
      patch.total_qty = totalQty;
      patch.subtotal = subtotal;
      patch.discount = discount;
      patch.grand_total = grandTotal;
      patch.remaining_amount = Math.max(0, grandTotal - paid);
    }

    updateRowByHeaderMap_(ordersSheet, 'id', id, patch);

    var updated = Object.assign({}, existing, patch);
    return { ok: true, order: formatOrderOut_(updated) };
  });
}

function handleUpdateOrderPayment_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var ordersSheet = ss.getSheetByName(TP_CONFIG.SHEETS.ORDERS);
    var invoicesSheet = ss.getSheetByName(TP_CONFIG.SHEETS.INVOICES);

    var orderId = String(data.orderId || '');
    var newStatus = String(data.paymentStatus || '').toUpperCase();
    if (!orderId || ['BELUM_BAYAR', 'DP', 'LUNAS'].indexOf(newStatus) === -1) {
      throw new Error('Data status pembayaran tidak valid.');
    }

    var orders = readSheetAsObjects_(ordersSheet);
    var existing = null;
    for (var i = 0; i < orders.length; i++) {
      if (String(orders[i].id) === orderId) {
        existing = orders[i];
        break;
      }
    }
    if (!existing) throw new Error('Pesanan tidak ditemukan.');

    var grandTotal = Number(existing.grand_total || 0);
    var paidAmount = 0;
    if (newStatus === 'LUNAS') {
      paidAmount = grandTotal;
    } else if (newStatus === 'DP') {
      paidAmount = Math.min(grandTotal, Math.max(0, Number(data.paidAmount || data.dpAmount || 0)));
    }
    var remainingAmount = Math.max(0, grandTotal - paidAmount);

    var patch = {
      payment_status: newStatus,
      dp_amount: newStatus === 'DP' ? paidAmount : Number(existing.dp_amount || 0),
      paid_amount: paidAmount,
      remaining_amount: remainingAmount,
      updated_at: nowIso_()
    };

    updateRowByHeaderMap_(ordersSheet, 'id', orderId, patch);
    var updatedOrder = Object.assign({}, existing, patch);

    // Hitung versi nota berikutnya untuk pesanan yang sama (Alur DP -> Lunas menerbitkan nota baru)
    var allInvoices = readSheetAsObjects_(invoicesSheet);
    var maxVersion = 0;
    for (var k = 0; k < allInvoices.length; k++) {
      if (String(allInvoices[k].order_id) === orderId) {
        maxVersion = Math.max(maxVersion, Number(allInvoices[k].version || 1));
      }
    }
    var nextVersion = maxVersion + 1;
    var noteLabel = newStatus === 'LUNAS'
      ? 'Nota Pelunasan (Lunas) diterbitkan.'
      : (newStatus === 'DP' ? 'Nota Uang Muka (DP) diperbarui.' : 'Nota diperbarui ke Belum Bayar.');

    var newInvoice = createInvoiceRecord_(
      invoicesSheet,
      updatedOrder,
      nextVersion,
      session.name,
      String(data.note || noteLabel)
    );

    addNotification_(
      ss,
      newStatus === 'LUNAS' ? 'PAYMENT_LUNAS' : 'PAYMENT_UPDATE',
      'Status Pembayaran: ' + statusLabel_(newStatus),
      updatedOrder.customer_name + ' (' + updatedOrder.order_code + ') — Nota ' + newInvoice.invoice_number,
      orderId
    );

    return {
      ok: true,
      order: formatOrderOut_(updatedOrder),
      invoice: formatInvoiceOut_(newInvoice)
    };
  });
}

function handleCreateInvoiceVersion_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var ordersSheet = ss.getSheetByName(TP_CONFIG.SHEETS.ORDERS);
    var invoicesSheet = ss.getSheetByName(TP_CONFIG.SHEETS.INVOICES);
    var orderId = String(data.orderId || '');
    var orders = readSheetAsObjects_(ordersSheet);
    var order = null;
    for (var i = 0; i < orders.length; i++) {
      if (String(orders[i].id) === orderId) {
        order = orders[i];
        break;
      }
    }
    if (!order) throw new Error('Pesanan tidak ditemukan.');

    var allInvoices = readSheetAsObjects_(invoicesSheet);
    var maxVersion = 0;
    for (var k = 0; k < allInvoices.length; k++) {
      if (String(allInvoices[k].order_id) === orderId) {
        maxVersion = Math.max(maxVersion, Number(allInvoices[k].version || 1));
      }
    }

    var inv = createInvoiceRecord_(
      invoicesSheet,
      order,
      maxVersion + 1,
      session.name,
      String(data.notes || 'Revisi nota diterbitkan manual oleh admin.')
    );
    return { ok: true, invoice: formatInvoiceOut_(inv) };
  });
}

function handleMarkInvoiceSent_(data) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.INVOICES);
    var invoiceId = String(data.invoiceId || '');
    if (!invoiceId) throw new Error('ID nota wajib diisi.');
    updateRowByHeaderMap_(sheet, 'id', invoiceId, {
      sent_status: String(data.channel || 'TERKIRIM'),
      sent_at: nowIso_()
    });
    return { ok: true };
  });
}

function handleDeleteOrder_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var ordersSheet = ss.getSheetByName(TP_CONFIG.SHEETS.ORDERS);
    var id = String(data.id || '');
    if (!id) throw new Error('ID pesanan wajib diisi.');
    deleteRowByKey_(ordersSheet, 'id', id);
    return { ok: true };
  });
}

function createInvoiceRecord_(invoicesSheet, orderRow, version, actorName, notes) {
  var invId = 'INV-' + Utilities.getUuid().slice(0, 8).toUpperCase();
  var invNumber = String(orderRow.order_code).replace('TP-', 'NOTA-') + '-V' + version;
  var invoiceRow = {
    id: invId,
    invoice_number: invNumber,
    order_id: orderRow.id,
    order_code: orderRow.order_code,
    version: version,
    payment_status: orderRow.payment_status,
    customer_name: orderRow.customer_name,
    customer_wa: normalizeWa_(orderRow.customer_wa),
    items_json: orderRow.items_json,
    total_qty: Number(orderRow.total_qty || 0),
    grand_total: Number(orderRow.grand_total || 0),
    paid_amount: Number(orderRow.paid_amount || 0),
    remaining_amount: Number(orderRow.remaining_amount || 0),
    issued_at: nowIso_(),
    issued_by: actorName,
    drive_file_id: '',
    drive_file_url: '',
    sent_status: 'BELUM_DIKIRIM',
    sent_at: '',
    notes: notes || ''
  };
  appendRowByHeaderMap_(invoicesSheet, invoiceRow);
  return invoiceRow;
}

/* ========================================================================== *
 * 6. MANAJEMEN PRODUK / BARANG JUALAN
 * ========================================================================== */

function handleSaveProduct_(data) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.PRODUCTS);
    var id = String(data.id || '').trim();
    var isNew = !id;
    if (isNew) {
      id = 'PRD-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    }

    var rowObj = {
      id: id,
      code: String(data.code || id).trim().toUpperCase(),
      name: String(data.name || '').trim(),
      category: String(data.category || 'Lainnya').trim(),
      unit: String(data.unit || 'pcs').trim(),
      base_price: Math.max(0, Number(data.basePrice || 0)),
      variants_json: JSON.stringify(Array.isArray(data.variants) ? data.variants : []),
      min_order: Math.max(1, Number(data.minOrder || 1)),
      lead_time: String(data.leadTime || '1-2 Hari Kerja').trim(),
      description: String(data.description || '').trim(),
      image_key: String(data.imageKey || 'souvenir').trim(),
      is_active: data.isActive === false ? 'FALSE' : 'TRUE',
      sort_order: Number(data.sortOrder || 99),
      updated_at: nowIso_()
    };

    if (!rowObj.name) throw new Error('Nama produk wajib diisi.');

    if (isNew) {
      appendRowByHeaderMap_(sheet, rowObj);
    } else {
      var updated = updateRowByHeaderMap_(sheet, 'id', id, rowObj);
      if (!updated) appendRowByHeaderMap_(sheet, rowObj);
    }

    clearPublicCache_();
    return { ok: true, product: formatProductOut_(rowObj) };
  });
}

function handleDeleteProduct_(data) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.PRODUCTS);
    var id = String(data.id || '');
    if (!id) throw new Error('ID produk wajib diisi.');
    deleteRowByKey_(sheet, 'id', id);
    clearPublicCache_();
    return { ok: true };
  });
}

/* ========================================================================== *
 * 7. PROSPEK (CALON CUSTOMER) & BROADCAST WHATSAPP / EMAIL
 * ========================================================================== */

function handleSaveLead_(data) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.LEADS);
    var wa = normalizeWa_(data.waNumber || '');
    if (!wa || wa.length < 10) throw new Error('Nomor WA calon customer tidak valid.');

    var existing = readSheetAsObjects_(sheet);
    for (var i = 0; i < existing.length; i++) {
      if (normalizeWa_(existing[i].wa_number) === wa && String(existing[i].id) !== String(data.id || '')) {
        throw new Error('Nomor WA ' + wa + ' sudah ada di daftar calon customer.');
      }
    }

    var id = String(data.id || '').trim() || ('LD-' + Utilities.getUuid().slice(0, 6).toUpperCase());
    var row = {
      id: id,
      name: String(data.name || 'Calon Pelanggan').trim(),
      wa_number: wa,
      category: String(data.category || 'Umum').trim(),
      source: String(data.source || 'Input Manual').trim(),
      notes: String(data.notes || '').trim(),
      last_broadcast_at: String(data.lastBroadcastAt || ''),
      created_at: String(data.createdAt || nowIso_())
    };

    var updated = updateRowByHeaderMap_(sheet, 'id', id, row);
    if (!updated) appendRowByHeaderMap_(sheet, row);
    return { ok: true, lead: formatLeadOut_(row) };
  });
}

function handleBulkSaveLeads_(data) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.LEADS);
    var items = Array.isArray(data.leads) ? data.leads : [];
    var existing = readSheetAsObjects_(sheet);
    var seen = {};
    for (var i = 0; i < existing.length; i++) {
      seen[normalizeWa_(existing[i].wa_number)] = true;
    }

    var added = [];
    var skipped = 0;
    for (var j = 0; j < items.length; j++) {
      var wa = normalizeWa_(items[j].waNumber || '');
      if (!wa || wa.length < 10 || seen[wa]) {
        skipped++;
        continue;
      }
      seen[wa] = true;
      var row = {
        id: 'LD-' + Utilities.getUuid().slice(0, 6).toUpperCase(),
        name: String(items[j].name || 'Calon Pelanggan').trim(),
        wa_number: wa,
        category: String(items[j].category || data.category || 'Prospek').trim(),
        source: String(items[j].source || 'Import Massal').trim(),
        notes: String(items[j].notes || '').trim(),
        last_broadcast_at: '',
        created_at: nowIso_()
      };
      appendRowByHeaderMap_(sheet, row);
      added.push(formatLeadOut_(row));
    }

    return { ok: true, added: added, skipped: skipped };
  });
}

function handleDeleteLead_(data) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.LEADS);
    deleteRowByKey_(sheet, 'id', String(data.id || ''));
    return { ok: true };
  });
}

function handleSendWhatsApp_(data, session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));
  var target = normalizeWa_(data.targetWa || '');
  var message = String(data.message || '').trim();
  var mediaUrl = String(data.mediaUrl || '').trim();
  var emailTo = String(data.emailTo || '').trim();

  if (!target || !message) {
    throw new Error('Nomor tujuan dan isi pesan wajib diisi.');
  }

  var sendResult = dispatchWhatsAppViaGateway_(settingsMap, target, message, mediaUrl);

  if (emailTo && emailTo.indexOf('@') !== -1) {
    try {
      MailApp.sendEmail({
        to: emailTo,
        subject: String(data.emailSubject || 'Informasi Pesanan — Tarbiyah Printing'),
        body: message + (mediaUrl ? '\n\nLampiran: ' + mediaUrl : '')
      });
    } catch (mailErr) {}
  }

  if (data.invoiceId && sendResult.ok) {
    withLock_(function () {
      updateRowByHeaderMap_(ss.getSheetByName(TP_CONFIG.SHEETS.INVOICES), 'id', String(data.invoiceId), {
        sent_status: 'TERKIRIM_WA_APP',
        sent_at: nowIso_()
      });
    });
  }

  return sendResult;
}

function handleSendBroadcastBatch_(data, session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));
  var recipients = Array.isArray(data.recipients) ? data.recipients : [];
  var audience = String(data.audience || 'CUSTOMER');
  var delayMs = Math.min(10000, Math.max(500, Number(data.delayMs || 1500)));

  if (recipients.length === 0) throw new Error('Daftar penerima broadcast kosong.');

  var successCount = 0;
  var failedCount = 0;
  var details = [];

  for (var i = 0; i < recipients.length; i++) {
    var r = recipients[i];
    var wa = normalizeWa_(r.waNumber || '');
    var msg = String(r.message || '').trim();
    var res = dispatchWhatsAppViaGateway_(settingsMap, wa, msg, String(r.mediaUrl || ''));
    if (res.ok) {
      successCount++;
    } else {
      failedCount++;
    }
    details.push({ waNumber: wa, name: r.name || '', ok: res.ok, info: res.info || res.error || '' });
    if (i < recipients.length - 1) {
      Utilities.sleep(delayMs);
    }
  }

  withLock_(function () {
    var logsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.BROADCAST_LOGS);
    appendRowByHeaderMap_(logsSheet, {
      id: 'BC-' + Utilities.getUuid().slice(0, 6).toUpperCase(),
      audience: audience,
      target_count: recipients.length,
      success_count: successCount,
      failed_count: failedCount,
      template_preview: String(data.templatePreview || '').slice(0, 240),
      sent_by: session.name,
      sent_at: nowIso_()
    });

    addNotification_(
      ss,
      'BROADCAST',
      'Broadcast ' + (audience === 'CUSTOMER' ? 'Customer' : 'Calon Customer') + ' Selesai',
      'Berhasil: ' + successCount + ', Gagal: ' + failedCount + ' dari ' + recipients.length + ' kontak.',
      ''
    );
  });

  return {
    ok: true,
    successCount: successCount,
    failedCount: failedCount,
    details: details
  };
}

function dispatchWhatsAppViaGateway_(settingsMap, targetWa, message, mediaUrl) {
  var provider = String(settingsMap.wa_gateway_provider || 'none').toLowerCase();
  var url = String(settingsMap.wa_gateway_url || '').trim();
  var token = String(settingsMap.wa_gateway_token || '').trim();

  if (provider === 'none' || !url || !token) {
    return {
      ok: false,
      gatewayNotConfigured: true,
      error: 'WA Gateway belum dikonfigurasi di Pengaturan Super Admin. Gunakan tombol kirim manual wa.me.'
    };
  }

  try {
    var options;
    if (provider === 'fonnte') {
      var formPayload = { target: targetWa, message: message };
      if (mediaUrl) formPayload.url = mediaUrl;
      options = {
        method: 'post',
        headers: { Authorization: token },
        payload: formPayload,
        muteHttpExceptions: true
      };
    } else if (provider === 'wablas') {
      options = {
        method: 'post',
        contentType: 'application/json',
        headers: { Authorization: token },
        payload: JSON.stringify({ phone: targetWa, message: message, image: mediaUrl || undefined }),
        muteHttpExceptions: true
      };
    } else {
      options = {
        method: 'post',
        contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + token },
        payload: JSON.stringify({ to: targetWa, target: targetWa, message: message, mediaUrl: mediaUrl || '' }),
        muteHttpExceptions: true
      };
    }

    var resp = UrlFetchApp.fetch(url, options);
    var code = resp.getResponseCode();
    var text = resp.getContentText();
    return {
      ok: code >= 200 && code < 300,
      statusCode: code,
      info: text.slice(0, 300),
      error: code >= 200 && code < 300 ? '' : ('Gateway merespons HTTP ' + code)
    };
  } catch (err) {
    return { ok: false, error: 'Gagal menghubungi WA Gateway: ' + err.message };
  }
}

/* ========================================================================== *
 * 8. PENGATURAN SUPER ADMIN, GOOGLE DRIVE & MANAJEMEN AKUN ADMIN
 * ========================================================================== */

function handleSaveSettings_(data) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS);
    var props = PropertiesService.getScriptProperties();

    var mapping = {
      businessName: 'business_name',
      tagline: 'tagline',
      city: 'city',
      address: 'address',
      whatsappAdmin: 'whatsapp_admin',
      email: 'email',
      operationalHours: 'operational_hours',
      logoDataUrl: 'logo_data_url',
      stampDataUrl: 'stamp_data_url',
      driveFolderId: 'drive_folder_id',
      waGatewayProvider: 'wa_gateway_provider',
      waGatewayUrl: 'wa_gateway_url',
      waGatewayToken: 'wa_gateway_token',
      invoiceFooterNote: 'invoice_footer_note'
    };

    var keys = Object.keys(mapping);
    for (var i = 0; i < keys.length; i++) {
      var camel = keys[i];
      if (data[camel] !== undefined) {
        var val = String(data[camel]);
        if (camel === 'whatsappAdmin') val = normalizeWa_(val);
        if (camel === 'driveFolderId') {
          val = extractDriveFolderId_(val);
          props.setProperty('DRIVE_FOLDER_ID', val);
        }
        upsertSetting_(sheet, mapping[camel], val);
      }
    }

    if (Array.isArray(data.bankAccounts)) {
      upsertSetting_(sheet, 'bank_accounts_json', JSON.stringify(data.bankAccounts));
    }

    if (data.newSuperAdminCode && String(data.newSuperAdminCode).trim().length >= 1) {
      props.setProperty('SUPER_ADMIN_CODE', String(data.newSuperAdminCode).trim());
    }

    clearPublicCache_();
    return { ok: true, message: 'Pengaturan berhasil disimpan.' };
  });
}

function handleUploadDriveAsset_(data) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));
    var folderId = extractDriveFolderId_(data.folderId || settingsMap.drive_folder_id || PropertiesService.getScriptProperties().getProperty('DRIVE_FOLDER_ID') || '');

    var base64Data = String(data.base64 || '');
    var fileName = String(data.fileName || ('tarbiyah_asset_' + new Date().getTime() + '.png'));
    var mimeType = String(data.mimeType || 'image/png');
    if (!base64Data) throw new Error('Data file base64 kosong.');

    var cleaned = base64Data.indexOf(',') !== -1 ? base64Data.split(',')[1] : base64Data;
    var blob = Utilities.newBlob(Utilities.base64Decode(cleaned), mimeType, fileName);

    var folder = folderId ? DriveApp.getFolderById(folderId) : DriveApp.getRootFolder();
    var file = folder.createFile(blob);
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (e) {}

    var fileId = file.getId();
    var fileUrl = 'https://drive.google.com/uc?export=view&id=' + fileId;

    if (data.invoiceId) {
      updateRowByHeaderMap_(ss.getSheetByName(TP_CONFIG.SHEETS.INVOICES), 'id', String(data.invoiceId), {
        drive_file_id: fileId,
        drive_file_url: fileUrl
      });
    }

    return {
      ok: true,
      fileId: fileId,
      fileUrl: fileUrl,
      viewUrl: file.getUrl()
    };
  });
}

function handleSaveAdmin_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.ADMINS);
    var name = String(data.name || '').trim();
    var wa = normalizeWa_(data.waNumber || '');
    var rawRole = String(data.role || 'ADMIN').toUpperCase();
    var role = rawRole === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : (rawRole === 'OWNER' ? 'OWNER' : 'ADMIN');

    var isSuper = session && session.role === 'SUPER_ADMIN';
    if (!isSuper) {
      // Pemilik (OWNER) hanya dapat mengelola akun ADMIN
      if (role !== 'ADMIN') {
        throw new Error('Pemilik hanya dapat menambah atau mengubah akun Admin.');
      }
    }

    if (!name) throw new Error('Nama admin wajib diisi.');
    if (!wa || wa.length < 10) throw new Error('Nomor WhatsApp admin tidak valid.');

    var id = String(data.id || '').trim();
    var existing = readSheetAsObjects_(sheet);
    for (var i = 0; i < existing.length; i++) {
      if (String(existing[i].id) === id && !isSuper && String(existing[i].role).toUpperCase() !== 'ADMIN') {
        throw new Error('Pemilik tidak dapat mengubah akun dengan peran lebih tinggi.');
      }
      if (normalizeWa_(existing[i].wa_number) === wa && String(existing[i].id) !== id) {
        throw new Error('Nomor WhatsApp tersebut sudah terdaftar pada akun lain.');
      }
    }

    var isNew = !id;
    if (isNew) id = 'ADM-' + Utilities.getUuid().slice(0, 6).toUpperCase();

    var row = {
      id: id,
      name: name,
      wa_number: wa,
      role: role,
      is_active: data.isActive === false ? 'FALSE' : 'TRUE',
      created_at: String(data.createdAt || nowIso_()),
      last_login: String(data.lastLogin || '')
    };

    if (isNew) {
      appendRowByHeaderMap_(sheet, row);
    } else {
      var updated = updateRowByHeaderMap_(sheet, 'id', id, row);
      if (!updated) appendRowByHeaderMap_(sheet, row);
    }
    return { ok: true, admin: formatAdminOut_(row) };
  });
}

function handleDeleteAdmin_(data, session) {
  return withLock_(function () {
    var id = String(data.id || '');
    if (!id) throw new Error('ID akun wajib diisi.');
    if (id === session.id) throw new Error('Tidak dapat menghapus akun yang sedang digunakan.');
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.ADMINS);
    if (session.role !== 'SUPER_ADMIN') {
      var rows = readSheetAsObjects_(sheet);
      for (var i = 0; i < rows.length; i++) {
        if (String(rows[i].id) === id && String(rows[i].role).toUpperCase() !== 'ADMIN') {
          throw new Error('Pemilik hanya dapat menghapus akun Admin.');
        }
      }
    }
    deleteRowByKey_(sheet, 'id', id);
    return { ok: true };
  });
}

function handleMarkNotificationsRead_(data) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.NOTIFICATIONS);
    var id = String(data.id || '');
    if (id) {
      updateRowByHeaderMap_(sheet, 'id', id, { is_read: 'TRUE' });
    } else {
      var rows = readSheetAsObjects_(sheet);
      for (var i = 0; i < rows.length; i++) {
        if (!isTruthy_(rows[i].is_read)) {
          updateRowByHeaderMap_(sheet, 'id', rows[i].id, { is_read: 'TRUE' });
        }
      }
    }
    return { ok: true };
  });
}

/* ========================================================================== *
 * 9. HELPER PEMETAAN KOLOM DINAMIS BERDASARKAN HEADER
 * ========================================================================== */

function readSheetAsObjects_(sheet) {
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];

  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0].map(function (h) { return String(h).trim(); });
  var result = [];

  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var hasAny = false;
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      var key = headers[c];
      if (!key) continue;
      var val = row[c];
      if (val !== '' && val !== null && val !== undefined) hasAny = true;
      obj[key] = (val instanceof Date) ? val.toISOString() : val;
    }
    if (hasAny) result.push(obj);
  }
  return result;
}

function appendRowByHeaderMap_(sheet, dataObj) {
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); });
  var rowValues = [];
  for (var c = 0; c < headers.length; c++) {
    var key = headers[c];
    var val = dataObj[key] !== undefined ? dataObj[key] : '';
    if (TEXT_COLUMNS.indexOf(key) !== -1 && val !== '') {
      val = String(val);
    }
    rowValues.push(val);
  }
  var nextRow = sheet.getLastRow() + 1;
  var range = sheet.getRange(nextRow, 1, 1, headers.length);
  for (var colIdx = 0; colIdx < headers.length; colIdx++) {
    if (TEXT_COLUMNS.indexOf(headers[colIdx]) !== -1) {
      sheet.getRange(nextRow, colIdx + 1).setNumberFormat('@');
    }
  }
  range.setValues([rowValues]);
}

function updateRowByHeaderMap_(sheet, keyField, keyValue, patchObj) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return false;

  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0].map(function (h) { return String(h).trim(); });
  var keyIdx = headers.indexOf(keyField);
  if (keyIdx === -1) return false;

  for (var r = 1; r < values.length; r++) {
    if (String(values[r][keyIdx]) === String(keyValue)) {
      var updatedRow = values[r].slice();
      for (var c = 0; c < headers.length; c++) {
        var h = headers[c];
        if (patchObj[h] !== undefined) {
          updatedRow[c] = TEXT_COLUMNS.indexOf(h) !== -1 ? String(patchObj[h]) : patchObj[h];
          if (TEXT_COLUMNS.indexOf(h) !== -1) {
            sheet.getRange(r + 1, c + 1).setNumberFormat('@');
          }
        }
      }
      sheet.getRange(r + 1, 1, 1, headers.length).setValues([updatedRow]);
      return true;
    }
  }
  return false;
}

function deleteRowByKey_(sheet, keyField, keyValue) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return false;

  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0].map(function (h) { return String(h).trim(); });
  var keyIdx = headers.indexOf(keyField);
  if (keyIdx === -1) return false;

  for (var r = values.length - 1; r >= 1; r--) {
    if (String(values[r][keyIdx]) === String(keyValue)) {
      sheet.deleteRow(r + 1);
      return true;
    }
  }
  return false;
}

/* ========================================================================== *
 * 10. UTILITAS UMUM, LOCK, NORMALISASI WA & FORMATTER
 * ========================================================================== */

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(TP_CONFIG.LOCK_TIMEOUT_MS);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function normalizeWa_(raw) {
  var digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.indexOf('0') === 0) {
    digits = '62' + digits.slice(1);
  } else if (digits.indexOf('8') === 0) {
    digits = '62' + digits;
  }
  return digits;
}

function extractDriveFolderId_(input) {
  var str = String(input || '').trim();
  if (!str) return '';
  var match = str.match(/folders\/([a-zA-Z0-9_-]+)/);
  if (match && match[1]) return match[1];
  var idParam = str.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParam && idParam[1]) return idParam[1];
  return str;
}

function readSettingsMap_(sheet) {
  var map = {};
  var rows = readSheetAsObjects_(sheet);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].key) map[String(rows[i].key)] = String(rows[i].value || '');
  }
  return map;
}

function upsertSetting_(sheet, key, value) {
  var updated = updateRowByHeaderMap_(sheet, 'key', key, { value: value, updated_at: nowIso_() });
  if (!updated) {
    appendRowByHeaderMap_(sheet, { key: key, value: value, updated_at: nowIso_() });
  }
}

function addNotification_(ss, type, title, message, refId) {
  var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.NOTIFICATIONS);
  if (!sheet) return;
  appendRowByHeaderMap_(sheet, {
    id: 'NTF-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
    type: type,
    title: title,
    message: message,
    ref_id: refId || '',
    is_read: 'FALSE',
    created_at: nowIso_()
  });
}

function generateOrderCode_(ordersSheet) {
  var now = new Date();
  var y = now.getFullYear();
  var m = ('0' + (now.getMonth() + 1)).slice(-2);
  var d = ('0' + now.getDate()).slice(-2);
  var prefix = 'TP-' + y + m + d + '-';
  var rows = readSheetAsObjects_(ordersSheet);
  var count = 1;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].order_code || '').indexOf(prefix) === 0) count++;
  }
  return prefix + ('000' + count).slice(-3);
}

function clearPublicCache_() {
  try {
    CacheService.getScriptCache().remove('tp_public_bootstrap');
  } catch (e) {}
}

function nowIso_() {
  return new Date().toISOString();
}

function isTruthy_(val) {
  if (val === true) return true;
  var s = String(val || '').trim().toUpperCase();
  return s === 'TRUE' || s === '1' || s === 'YES' || s === 'AKTIF';
}

function safeJsonParse_(str, fallback) {
  try {
    return str ? JSON.parse(str) : fallback;
  } catch (e) {
    return fallback;
  }
}

function statusLabel_(st) {
  if (st === 'LUNAS') return 'Lunas';
  if (st === 'DP') return 'DP';
  return 'Belum Bayar';
}

function formatNumberId_(num) {
  return String(Math.round(Number(num || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function formatProductOut_(r) {
  return {
    id: String(r.id),
    code: String(r.code || ''),
    name: String(r.name || ''),
    category: String(r.category || 'Lainnya'),
    unit: String(r.unit || 'pcs'),
    basePrice: Number(r.base_price || 0),
    variants: safeJsonParse_(r.variants_json, []),
    minOrder: Number(r.min_order || 1),
    leadTime: String(r.lead_time || ''),
    description: String(r.description || ''),
    imageKey: String(r.image_key || 'souvenir'),
    isActive: isTruthy_(r.is_active),
    sortOrder: Number(r.sort_order || 99),
    updatedAt: String(r.updated_at || '')
  };
}

function formatOrderOut_(r) {
  return {
    id: String(r.id),
    orderCode: String(r.order_code || ''),
    source: String(r.source || 'WEB'),
    customerName: String(r.customer_name || ''),
    customerWa: normalizeWa_(r.customer_wa || ''),
    customerAddress: String(r.customer_address || ''),
    items: safeJsonParse_(r.items_json, []),
    totalQty: Number(r.total_qty || 0),
    subtotal: Number(r.subtotal || 0),
    discount: Number(r.discount || 0),
    grandTotal: Number(r.grand_total || 0),
    dpAmount: Number(r.dp_amount || 0),
    paidAmount: Number(r.paid_amount || 0),
    remainingAmount: Number(r.remaining_amount || 0),
    paymentStatus: String(r.payment_status || 'BELUM_BAYAR'),
    orderStatus: String(r.order_status || 'BARU'),
    notes: String(r.notes || ''),
    designUrl: String(r.design_url || ''),
    createdBy: String(r.created_by || ''),
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || '')
  };
}

function formatInvoiceOut_(r) {
  return {
    id: String(r.id),
    invoiceNumber: String(r.invoice_number || ''),
    orderId: String(r.order_id || ''),
    orderCode: String(r.order_code || ''),
    version: Number(r.version || 1),
    paymentStatus: String(r.payment_status || 'BELUM_BAYAR'),
    customerName: String(r.customer_name || ''),
    customerWa: normalizeWa_(r.customer_wa || ''),
    items: safeJsonParse_(r.items_json, []),
    totalQty: Number(r.total_qty || 0),
    grandTotal: Number(r.grand_total || 0),
    paidAmount: Number(r.paid_amount || 0),
    remainingAmount: Number(r.remaining_amount || 0),
    issuedAt: String(r.issued_at || ''),
    issuedBy: String(r.issued_by || ''),
    driveFileId: String(r.drive_file_id || ''),
    driveFileUrl: String(r.drive_file_url || ''),
    sentStatus: String(r.sent_status || 'BELUM_DIKIRIM'),
    sentAt: String(r.sent_at || ''),
    notes: String(r.notes || '')
  };
}

function formatLeadOut_(r) {
  return {
    id: String(r.id),
    name: String(r.name || ''),
    waNumber: normalizeWa_(r.wa_number || ''),
    category: String(r.category || 'Prospek'),
    source: String(r.source || ''),
    notes: String(r.notes || ''),
    lastBroadcastAt: String(r.last_broadcast_at || ''),
    createdAt: String(r.created_at || '')
  };
}

function formatAdminOut_(r) {
  return {
    id: String(r.id),
    name: String(r.name || ''),
    waNumber: normalizeWa_(r.wa_number || ''),
    role: String(r.role || 'ADMIN'),
    isActive: isTruthy_(r.is_active),
    createdAt: String(r.created_at || ''),
    lastLogin: String(r.last_login || '')
  };
}

function formatBroadcastLogOut_(r) {
  return {
    id: String(r.id),
    audience: String(r.audience || 'CUSTOMER'),
    targetCount: Number(r.target_count || 0),
    successCount: Number(r.success_count || 0),
    failedCount: Number(r.failed_count || 0),
    templatePreview: String(r.template_preview || ''),
    sentBy: String(r.sent_by || ''),
    sentAt: String(r.sent_at || '')
  };
}

function formatNotificationOut_(r) {
  return {
    id: String(r.id),
    type: String(r.type || 'INFO'),
    title: String(r.title || ''),
    message: String(r.message || ''),
    refId: String(r.ref_id || ''),
    isRead: isTruthy_(r.is_read),
    createdAt: String(r.created_at || '')
  };
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
