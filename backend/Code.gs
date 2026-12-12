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
    CUSTOMERS: 'Customers',
    LEADS: 'Leads',
    BROADCAST_LOGS: 'BroadcastLogs',
    BROADCAST_JOBS: 'BroadcastJobs',
    BROADCAST_QUEUE: 'BroadcastQueue',
    EXPENSES: 'Expenses',
    ACTIVITY_HISTORY: 'ActivityHistory',
    WA_INBOX: 'WaInbox',
    WA_CHAT_META: 'WaChatMeta',
    SETTINGS: 'Settings',
    NOTIFICATIONS: 'Notifications'
  }
};

var TP_HEADERS = {
  Orders: [
    'id', 'order_code', 'source', 'customer_name', 'customer_gender', 'customer_wa',
    'customer_address', 'items_json', 'total_qty', 'subtotal', 'discount_type', 'discount_value', 'discount',
    'grand_total', 'dp_amount', 'paid_amount', 'remaining_amount',
    'payment_status', 'order_status', 'status_note', 'status_history_json',
    'notes', 'created_by', 'created_at', 'updated_at'
  ],
  Products: [
    'id', 'code', 'name', 'category', 'unit', 'base_price',
    'variants_json', 'addons_json', 'min_order', 'lead_time', 'description',
    'image_key', 'image_url', 'image_file_id', 'is_active', 'sort_order', 'updated_at'
  ],
  Invoices: [
    'id', 'invoice_number', 'order_id', 'order_code', 'version',
    'payment_status', 'customer_name', 'customer_gender', 'customer_wa', 'items_json',
    'total_qty', 'subtotal', 'discount_type', 'discount_value', 'discount',
    'grand_total', 'paid_amount', 'remaining_amount',
    'issued_at', 'issued_by', 'drive_file_id', 'drive_file_url',
    'sent_status', 'sent_at', 'notes'
  ],
  Admins: [
    'id', 'name', 'wa_number', 'role', 'is_active',
    'password', 'password_hash', 'password_salt', 'created_at', 'last_login'
  ],
  Sessions: [
    'token', 'admin_id', 'name', 'wa_number', 'role',
    'created_at', 'expires_at', 'last_seen'
  ],
  Customers: [
    'id', 'name', 'gender', 'wa_number', 'address',
    'completed_order_count', 'total_order_count', 'total_spent',
    'broadcast_count', 'last_broadcast_at', 'last_order_at',
    'notes', 'created_at', 'updated_at'
  ],
  Leads: [
    'id', 'name', 'gender', 'wa_number', 'category', 'source',
    'notes', 'broadcast_count', 'last_broadcast_at', 'created_at', 'updated_at'
  ],
  BroadcastLogs: [
    'id', 'audience', 'target_count', 'success_count', 'failed_count',
    'template_preview', 'sent_by', 'sent_at'
  ],
  BroadcastJobs: [
    'id', 'title', 'audience', 'status', 'delay_seconds',
    'total_count', 'sent_count', 'success_count', 'failed_count',
    'template_preview', 'media_url', 'media_name', 'media_mimetype',
    'started_at', 'estimated_finish_at', 'next_send_at', 'completed_at',
    'created_by', 'updated_at', 'last_error'
  ],
  BroadcastQueue: [
    'id', 'job_id', 'seq', 'recipient_name', 'wa_number',
    'message', 'status', 'sent_at', 'info'
  ],
  Expenses: [
    'id', 'date', 'category', 'detail', 'qty', 'unit',
    'nominal', 'created_by', 'created_at', 'updated_at'
  ],
  ActivityHistory: [
    'id', 'timestamp', 'actor_name', 'actor_role', 'actor_wa',
    'action', 'entity_type', 'entity_id', 'entity_label',
    'summary', 'changes_detail', 'before_snapshot', 'after_snapshot'
  ],
  WaInbox: [
    'id', 'received_at', 'direction', 'event_type', 'event_id', 'device_id', 'phone',
    'push_name', 'message', 'mimetype', 'media_url', 'media_name', 'sent_by', 'message_id',
    'auto_replied', 'reply_summary'
  ],
  WaChatMeta: [
    'phone', 'contact_name', 'status', 'assigned_to', 'labels_json',
    'internal_notes', 'assignment_history_json', 'unread_count', 'updated_at'
  ],
  Settings: [
    'key', 'value', 'updated_at'
  ],
  Notifications: [
    'id', 'type', 'title', 'message', 'ref_id', 'is_read', 'created_at'
  ]
};

var TEXT_COLUMNS = [
  'customer_wa', 'wa_number', 'actor_wa', 'phone', 'device_id', 'order_code', 'invoice_number',
  'code', 'token', 'id', 'order_id', 'job_id', 'admin_id', 'ref_id', 'entity_id', 'date',
  'password', 'password_hash', 'password_salt'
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
    syncExistingOrdersToCustomers_(ss);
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
      wa_gateway_provider: 'wapisender',
      wa_gateway_url: 'https://wapisender.id/api',
      wa_gateway_token: '',
      wa_device_key: '',
      wa_webhook_auto_reply: 'false',
      live_chat_enabled_for_admin: 'false',
      product_categories_json: JSON.stringify([
        { id: 'cat-spanduk', name: 'Spanduk & Banner', order: 1 },
        { id: 'cat-souvenir', name: 'Souvenir Custom', order: 2 },
        { id: 'cat-buku', name: 'Buku & Percetakan', order: 3 },
        { id: 'cat-stiker', name: 'Stiker & Kemasan', order: 4 }
      ]),
      product_units_json: JSON.stringify([
        { id: 'unit-pcs', name: 'pcs', order: 1 },
        { id: 'unit-m2', name: 'm²', order: 2 },
        { id: 'unit-set', name: 'set', order: 3 },
        { id: 'unit-lembar', name: 'lembar', order: 4 },
        { id: 'unit-a3', name: 'lembar A3+', order: 5 },
        { id: 'unit-eks', name: 'eks', order: 6 },
        { id: 'unit-paket', name: 'paket', order: 7 }
      ]),
      preview_title: 'Tarbiyah Printing — Percetakan & Souvenir Custom',
      preview_description: 'Katalog Patokan Harga · Pesan Mandiri · Cek Status Pesanan · Spanduk, Buku, Brosur, Stiker, Mug & Tumbler Custom',
      preview_badge_enabled: 'false',
      preview_badge_text: '',
      preview_aspect_ratio: '1.91:1',
      invoice_footer_note: 'Terima kasih telah mempercayakan kebutuhan cetak & souvenir Anda kepada Tarbiyah Printing. Simpan nota ini sebagai bukti pembayaran resmi.'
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
        addons_json: JSON.stringify([
          { id: 'ADD-CINCIN', name: 'Cincin / Mata Ayam', unit: 'pcs', price: 1000 },
          { id: 'ADD-SELONGSONG', name: 'Selongsong Bambu', unit: 'sisi', price: 5000 }
        ]),
        min_order: 1, lead_time: '1 Hari Kerja',
        description: 'Cetak spanduk outdoor resolusi tinggi, warna tajam, opsi finishing cincin/mata ayam & selongsong.',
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
        addons_json: JSON.stringify([
          { id: 'ADD-PITA', name: 'Box Kado + Pita', unit: 'pcs', price: 3500 }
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
        addons_json: JSON.stringify([
          { id: 'ADD-LAMINASI', name: 'Laminasi Glossy / Doff', unit: 'lembar A3+', price: 3000 }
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

    // Deteksi Webhook Masuk dari WapiSender (POST JSON dengan event & device_id)
    if (!action && payload && payload.event && (payload.device_id || payload.device_key)) {
      return jsonResponse_(handleWapiSenderWebhook_(payload));
    }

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
    if (action === 'checkLoginAccount') {
      return jsonResponse_(handleCheckLoginAccount_(data));
    }
    if (action === 'setInitialPasswordAndLogin') {
      return jsonResponse_(handleSetInitialPasswordAndLogin_(data));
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

    // Endpoint Terproteksi (Admin, Owner & Super Admin)
    var session = requireAuth_(token, 'ADMIN');

    switch (action) {
      case 'getAdminBootstrap':
        return jsonResponse_(handleGetAdminBootstrap_(session));
      case 'createAdminOrder':
        return jsonResponse_(handleCreateOrder_(data, 'ADMIN', session.name, session));
      case 'completeOrder':
        return jsonResponse_(handleCompleteOrder_(data, session));
      case 'updateOrder':
        return jsonResponse_(handleUpdateOrder_(data, session));
      case 'updateOrderPayment':
        return jsonResponse_(handleUpdateOrderPayment_(data, session));
      case 'deleteOrder':
        return jsonResponse_(handleDeleteOrder_(data, session));
      case 'saveProduct':
        return jsonResponse_(handleSaveProduct_(data, session));
      case 'deleteProduct':
        return jsonResponse_(handleDeleteProduct_(data, session));
      case 'saveCatalogTaxonomy':
        return jsonResponse_(handleSaveCatalogTaxonomy_(data, session));
      case 'uploadDriveAsset':
        return jsonResponse_(handleUploadDriveAsset_(data));
      case 'createInvoiceVersion':
        return jsonResponse_(handleCreateInvoiceVersion_(data, session));
      case 'markInvoiceSent':
        return jsonResponse_(handleMarkInvoiceSent_(data, session));
      case 'saveCustomer':
        return jsonResponse_(handleSaveCustomer_(data, session));
      case 'deleteCustomer':
        return jsonResponse_(handleDeleteCustomer_(data, session));
      case 'saveLead':
        return jsonResponse_(handleSaveLead_(data, session));
      case 'bulkSaveLeads':
        return jsonResponse_(handleBulkSaveLeads_(data, session));
      case 'deleteLead':
        return jsonResponse_(handleDeleteLead_(data, session));
      case 'sendWhatsApp':
        return jsonResponse_(handleSendWhatsApp_(data, session));
      case 'sendBroadcastBatch':
        return jsonResponse_(handleSendBroadcastBatch_(data, session));
      case 'recordManualBroadcast':
        return jsonResponse_(handleRecordManualBroadcast_(data, session));
      case 'createBroadcastJob':
        return jsonResponse_(handleCreateBroadcastJob_(data, session));
      case 'getBroadcastJobs':
        return jsonResponse_(handleGetBroadcastJobs_(data));
      case 'getBroadcastJobDetail':
        return jsonResponse_(handleGetBroadcastJobDetail_(data));
      case 'pauseBroadcastJob':
        return jsonResponse_(handlePauseBroadcastJob_(data, session));
      case 'resumeBroadcastJob':
        return jsonResponse_(handleResumeBroadcastJob_(data, session));
      case 'cancelBroadcastJob':
        return jsonResponse_(handleCancelBroadcastJob_(data, session));
      case 'deleteBroadcastJob':
        return jsonResponse_(handleDeleteBroadcastJob_(data, session));
      case 'saveExpense':
        return jsonResponse_(handleSaveExpense_(data, session));
      case 'deleteExpense':
        return jsonResponse_(handleDeleteExpense_(data, session));
      case 'saveExpenseCategories':
        return jsonResponse_(handleSaveExpenseCategories_(data, session));
      case 'wapiValidateNumbers':
        return jsonResponse_(handleWapiValidateNumbers_(data));
      case 'getLiveChats':
        return jsonResponse_(handleGetLiveChats_(data, session));
      case 'sendLiveChatReply':
        return jsonResponse_(handleSendLiveChatReply_(data, session));
      case 'updateLiveChatMeta':
        return jsonResponse_(handleUpdateLiveChatMeta_(data, session));
      case 'saveSettings':
        return jsonResponse_(handleSaveSettings_(data, session));
      case 'markNotificationsRead':
        return jsonResponse_(handleMarkNotificationsRead_(data));
      case 'wapiDeviceStatus':
        return jsonResponse_(handleWapiDeviceStatus_(data, session));
      case 'wapiConnectQr':
        return jsonResponse_(handleWapiConnectQr_(data, session));
      case 'wapiPairCode':
        return jsonResponse_(handleWapiPairCode_(data, session));

      // Endpoint OWNER & SUPER_ADMIN (Kelola Akun Admin)
      case 'saveAdmin':
        requireAuth_(token, 'OWNER');
        return jsonResponse_(handleSaveAdmin_(data, session));
      case 'deleteAdmin':
        requireAuth_(token, 'OWNER');
        return jsonResponse_(handleDeleteAdmin_(data, session));
      case 'resetAdminPassword':
        requireAuth_(token, 'OWNER');
        return jsonResponse_(handleResetAdminPassword_(data, session));

      // Endpoint Khusus SUPER_ADMIN
      case 'wapiDisconnect':
        requireAuth_(token, 'SUPER_ADMIN');
        return jsonResponse_(handleWapiDisconnect_(data, session));
      case 'wapiSendTest':
        requireAuth_(token, 'SUPER_ADMIN');
        return jsonResponse_(handleWapiSendTest_(data, session));
      case 'runSetupDatabase':
        requireAuth_(token, 'SUPER_ADMIN');
        return jsonResponse_(setupDatabase());
      case 'seedDummyData':
        requireAuth_(token, 'SUPER_ADMIN');
        return jsonResponse_(handleSeedDummyData_(session));
      case 'getBackupStatus':
        requireAuth_(token, 'SUPER_ADMIN');
        return jsonResponse_(handleGetBackupStatus_(data));
      case 'configureBackupTrigger':
        requireAuth_(token, 'SUPER_ADMIN');
        return jsonResponse_(handleConfigureBackupTrigger_(data, session));
      case 'runBackupNow':
        requireAuth_(token, 'SUPER_ADMIN');
        return jsonResponse_(handleRunBackupNow_(data, session));
      default:
        return jsonResponse_({ ok: false, error: 'Aksi POST tidak dikenal: ' + action });
    }
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

/* ========================================================================== *
 * 3. AUTENTIKASI 2-LANGKAH (WA + PASSWORD PER USER) & SESI PERSISTEN
 * ========================================================================== */

function findLoginAccount_(ss, rawIdentifier) {
  var adminsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.ADMINS);
  if (!adminsSheet) {
    setupDatabase();
    adminsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.ADMINS);
  }
  var input = String(rawIdentifier || '').trim();
  if (!input) {
    throw new Error('Masukkan nomor WhatsApp terdaftar.');
  }

  var props = PropertiesService.getScriptProperties();
  var superCode = String(props.getProperty('SUPER_ADMIN_CODE') || TP_CONFIG.DEFAULT_SUPER_ADMIN_CODE).trim();
  var admins = readSheetAsObjects_(adminsSheet);

  // Pengecualian khusus Super Admin: boleh menggunakan "." (atau kode akses super admin)
  if (input === '.' || (superCode && input === superCode)) {
    for (var i = 0; i < admins.length; i++) {
      if (String(admins[i].role).toUpperCase() === 'SUPER_ADMIN' && isTruthy_(admins[i].is_active)) {
        return { account: admins[i], isSuperDot: true, sheet: adminsSheet };
      }
    }
    throw new Error('Akun Super Admin aktif tidak ditemukan.');
  }

  // Selain titik ".", input WA wajib angka saja (tidak boleh huruf atau tanda baca)
  if (!/^\d+$/.test(input)) {
    throw new Error('Isian hanya menerima angka nomor WhatsApp tanpa huruf atau tanda baca.');
  }

  var waCheck = validateIndonesianMobile_(input);
  if (!waCheck.valid) {
    throw new Error(waCheck.error);
  }

  for (var j = 0; j < admins.length; j++) {
    if (normalizeWa_(admins[j].wa_number) === waCheck.normalized) {
      return { account: admins[j], isSuperDot: false, sheet: adminsSheet };
    }
  }
  return { account: null, isSuperDot: false, sheet: adminsSheet };
}

function handleCheckLoginAccount_(data) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var lookup = findLoginAccount_(ss, data.identifier);
  if (!lookup.account) {
    return {
      ok: false,
      exists: false,
      error: 'Nomor WhatsApp belum terdaftar sebagai admin. Hubungi Pemilik atau Super Admin.'
    };
  }
  var acc = lookup.account;
  if (!isTruthy_(acc.is_active)) {
    return {
      ok: false,
      exists: true,
      isActive: false,
      error: 'Akun ini sedang dinonaktifkan. Hubungi Pemilik atau Super Admin.'
    };
  }
  var hasPassword = Boolean(String(acc.password_hash || '').trim() || String(acc.password || '').trim());
  return {
    ok: true,
    exists: true,
    isActive: true,
    hasPassword: hasPassword,
    displayName: String(acc.name || 'Admin'),
    role: String(acc.role || 'ADMIN').toUpperCase(),
    waNumber: normalizeWa_(acc.wa_number || ''),
    isSuperDot: lookup.isSuperDot
  };
}

function getSessionAdminRev_() {
  try {
    return CacheService.getScriptCache().get('tp_admin_rev') || '1';
  } catch (e) {
    return '1';
  }
}

function bumpSessionAdminRev_() {
  try {
    CacheService.getScriptCache().put('tp_admin_rev', String(new Date().getTime()), 21600);
  } catch (e) {}
}

function clearSessionCache_(token) {
  if (!token) return;
  try {
    CacheService.getScriptCache().remove('tp_sess_' + String(token));
  } catch (e) {}
}

function createSessionForAccount_(ss, adminsSheet, acc) {
  var sessionsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.SESSIONS);
  var token = 'TP_' + Utilities.getUuid().replace(/-/g, '') + '_' + new Date().getTime();
  var now = new Date();
  var expires = new Date(now.getTime() + TP_CONFIG.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  var sessionObj = {
    token: token,
    admin_id: String(acc.id || 'ADM'),
    name: String(acc.name || 'Admin'),
    wa_number: normalizeWa_(acc.wa_number || ''),
    role: String(acc.role || 'ADMIN').toUpperCase(),
    created_at: now.toISOString(),
    expires_at: expires.toISOString(),
    last_seen: now.toISOString()
  };

  appendRowByHeaderMap_(sessionsSheet, sessionObj);
  updateRowByHeaderMap_(adminsSheet, 'id', acc.id, { last_login: now.toISOString() });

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
}

function handleSetInitialPasswordAndLogin_(data) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var lookup = findLoginAccount_(ss, data.identifier);
    if (!lookup.account) {
      return { ok: false, error: 'Akun tidak ditemukan.' };
    }
    var acc = lookup.account;
    if (!isTruthy_(acc.is_active)) {
      return { ok: false, error: 'Akun ini sedang dinonaktifkan.' };
    }
    if (String(acc.password_hash || '').trim() || String(acc.password || '').trim()) {
      return { ok: false, error: 'Kata sandi akun ini sudah pernah dibuat. Silakan masuk menggunakan kata sandi Anda.' };
    }

    var password = String(data.password || '');
    var confirmPassword = String(data.confirmPassword || '');
    if (password.length < 6) {
      return { ok: false, error: 'Kata sandi minimal 6 karakter.' };
    }
    if (password !== confirmPassword) {
      return { ok: false, error: 'Konfirmasi kata sandi tidak cocok.' };
    }

    var salt = Utilities.getUuid().replace(/-/g, '');
    var hash = hashPassword_(password, salt);

    ensureSheetWithHeaders_(ss, TP_CONFIG.SHEETS.ADMINS, TP_HEADERS.Admins);
    updateRowByHeaderMap_(lookup.sheet, 'id', acc.id, {
      password: password,
      password_hash: hash,
      password_salt: salt
    });

    var res = createSessionForAccount_(ss, lookup.sheet, acc);
    logActivity_(
      ss,
      res.user,
      'PASSWORD_SET',
      'ADMIN',
      acc.id,
      acc.name,
      'Kata sandi awal dibuat untuk akun ' + acc.name + ' dan berhasil masuk.',
      'Status kata sandi: Belum diatur → Sudah diatur',
      null,
      { id: acc.id, name: acc.name, waNumber: normalizeWa_(acc.wa_number), role: acc.role }
    );
    return res;
  });
}

function handleLogin_(data) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var lookup = findLoginAccount_(ss, data.identifier);
    if (!lookup.account) {
      return { ok: false, error: 'Nomor WhatsApp belum terdaftar.' };
    }
    var acc = lookup.account;
    if (!isTruthy_(acc.is_active)) {
      return { ok: false, error: 'Akun ini sedang dinonaktifkan. Hubungi Pemilik atau Super Admin.' };
    }

    var storedHash = String(acc.password_hash || '').trim();
    var storedSalt = String(acc.password_salt || '').trim();
    var storedPlain = String(acc.password || '');
    if (!storedHash && !storedPlain.trim()) {
      return {
        ok: false,
        needsPasswordSetup: true,
        error: 'Kata sandi belum dibuat untuk akun ini. Silakan buat kata sandi terlebih dahulu.'
      };
    }

    var password = String(data.password || '');
    if (!password) {
      return { ok: false, error: 'Masukkan kata sandi Anda.' };
    }

    ensureSheetWithHeaders_(ss, TP_CONFIG.SHEETS.ADMINS, TP_HEADERS.Admins);

    if (storedHash) {
      var computedHash = hashPassword_(password, storedSalt);
      if (!safeCompare_(computedHash, storedHash)) {
        return { ok: false, error: 'Kata sandi salah. Periksa kembali dan coba lagi.' };
      }
      // Sinkronkan kolom password asli di sheet Admins bila belum terisi
      if (storedPlain !== password) {
        updateRowByHeaderMap_(lookup.sheet, 'id', acc.id, { password: password });
      }
    } else {
      // Fallback bila Super Admin mengisi langsung kolom password di sheet Admins
      if (!safeCompare_(password, storedPlain)) {
        return { ok: false, error: 'Kata sandi salah. Periksa kembali dan coba lagi.' };
      }
      var nextSalt = Utilities.getUuid().replace(/-/g, '');
      var nextHash = hashPassword_(password, nextSalt);
      updateRowByHeaderMap_(lookup.sheet, 'id', acc.id, {
        password: password,
        password_hash: nextHash,
        password_salt: nextSalt
      });
    }

    var res = createSessionForAccount_(ss, lookup.sheet, acc);
    logActivity_(
      ss,
      res.user,
      'LOGIN',
      'ADMIN',
      acc.id,
      acc.name,
      acc.name + ' masuk ke ruang kerja.',
      '',
      null,
      null
    );
    return res;
  });
}

function handleVerifySession_(token) {
  if (!token) return { ok: false, valid: false, error: 'Token sesi kosong.' };
  var nowMs = new Date().getTime();
  var cacheKey = 'tp_sess_' + String(token);
  var currentRev = getSessionAdminRev_();

  try {
    var cachedRaw = CacheService.getScriptCache().get(cacheKey);
    if (cachedRaw) {
      var cached = safeJsonParse_(cachedRaw, null);
      if (cached && cached.user && cached.adminRev === currentRev && Number(cached.expiresAtMs || 0) > nowMs) {
        return { ok: true, valid: true, user: cached.user };
      }
    }
  } catch (e) {}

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
  if (!expMs || expMs < nowMs) {
    withLock_(function () {
      deleteRowByKey_(sessionsSheet, 'token', token);
    });
    clearSessionCache_(token);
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
      clearSessionCache_(token);
      return { ok: false, valid: false, error: 'Akun admin tidak lagi aktif.' };
    }
  }

  // Perpanjang masa aktif sesi hanya jika last_seen sudah lebih dari 6 jam agar tidak membebani lock setiap request
  var lastSeenMs = found.last_seen ? new Date(found.last_seen).getTime() : 0;
  var nextExpMs = expMs;
  if (!lastSeenMs || (nowMs - lastSeenMs) > 6 * 3600 * 1000) {
    nextExpMs = nowMs + TP_CONFIG.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;
    withLock_(function () {
      updateRowByHeaderMap_(sessionsSheet, 'token', token, {
        last_seen: nowIso_(),
        expires_at: new Date(nextExpMs).toISOString()
      });
    });
  }

  var userOut = {
    id: found.admin_id,
    name: found.name,
    waNumber: normalizeWa_(found.wa_number),
    role: String(found.role).toUpperCase()
  };

  try {
    CacheService.getScriptCache().put(
      cacheKey,
      JSON.stringify({ adminRev: currentRev, expiresAtMs: nextExpMs, user: userOut }),
      120
    );
  } catch (e) {}

  return {
    ok: true,
    valid: true,
    user: userOut
  };
}

function handleLogout_(token) {
  if (!token) return { ok: true };
  clearSessionCache_(token);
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
        customerGender: formatted.customerGender,
        items: formatted.items,
        totalQty: formatted.totalQty,
        grandTotal: formatted.grandTotal,
        paidAmount: formatted.paidAmount,
        remainingAmount: formatted.remainingAmount,
        paymentStatus: formatted.paymentStatus,
        orderStatus: formatted.orderStatus,
        statusNote: formatted.statusNote,
        statusHistory: formatted.statusHistory,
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
  var taxonomy = readCatalogTaxonomy_(settingsMap, activeProducts);
  // HANYA data publik yang dikirim ke landing page — tanpa token/gateway/folder internal!
  var publicProfile = {
    businessName: settingsMap.business_name || 'Tarbiyah Printing',
    tagline: settingsMap.tagline || 'Percetakan & Souvenir Custom',
    city: settingsMap.city || 'Makassar',
    address: settingsMap.address || '',
    whatsappAdmin: normalizeWa_(settingsMap.whatsapp_admin || ''),
    email: settingsMap.email || '',
    operationalHours: settingsMap.operational_hours || '',
    logoDataUrl: settingsMap.logo_data_url || '',
    previewTitle: settingsMap.preview_title || '',
    previewDescription: settingsMap.preview_description || '',
    previewBadgeEnabled: isTruthy_(settingsMap.preview_badge_enabled),
    previewBadgeText: settingsMap.preview_badge_text || '',
    previewAspectRatio: settingsMap.preview_aspect_ratio || '1.91:1'
  };

  var response = {
    ok: true,
    products: activeProducts,
    categories: taxonomy.categories,
    units: taxonomy.units,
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
  var isSuper = session.role === 'SUPER_ADMIN';
  var isOwner = session.role === 'OWNER';
  var cacheKey = 'tp_admin_bs_' + session.role + '_' + getAdminBootstrapRev_();
  var cachedPayload = readChunkedCache_(cacheKey);
  if (cachedPayload) {
    cachedPayload.user = session;
    return cachedPayload;
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var orders = readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.ORDERS)).map(formatOrderOut_);
  var products = readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.PRODUCTS)).map(formatProductOut_);
  var invoices = readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.INVOICES)).map(formatInvoiceOut_);
  var customers = readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.CUSTOMERS)).map(formatCustomerOut_);
  var leads = readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.LEADS)).map(formatLeadOut_);
  var broadcastLogs = readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.BROADCAST_LOGS)).map(formatBroadcastLogOut_);
  var broadcastJobsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.BROADCAST_JOBS);
  var broadcastJobs = broadcastJobsSheet
    ? readSheetAsObjects_(broadcastJobsSheet).map(formatBroadcastJobOut_)
    : [];
  var expensesSheet = ss.getSheetByName(TP_CONFIG.SHEETS.EXPENSES);
  var expenses = expensesSheet
    ? readSheetAsObjects_(expensesSheet).map(formatExpenseOut_)
    : [];
  var activityHistory = isSuper
    ? readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.ACTIVITY_HISTORY)).map(formatActivityHistoryOut_)
    : [];
  var notifications = readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.NOTIFICATIONS)).map(formatNotificationOut_);
  var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));

  orders.sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
  invoices.sort(function (a, b) { return String(b.issuedAt).localeCompare(String(a.issuedAt)); });
  customers.sort(function (a, b) { return String(b.lastOrderAt || b.createdAt).localeCompare(String(a.lastOrderAt || a.createdAt)); });
  leads.sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
  broadcastJobs.sort(function (a, b) { return String(b.startedAt || b.updatedAt).localeCompare(String(a.startedAt || a.updatedAt)); });
  expenses.sort(function (a, b) {
    var dCmp = String(b.date || '').localeCompare(String(a.date || ''));
    return dCmp !== 0 ? dCmp : String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
  activityHistory.sort(function (a, b) { return String(b.timestamp).localeCompare(String(a.timestamp)); });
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
    invoiceFooterNote: settingsMap.invoice_footer_note || '',
    previewTitle: settingsMap.preview_title || '',
    previewDescription: settingsMap.preview_description || '',
    previewBadgeEnabled: isTruthy_(settingsMap.preview_badge_enabled),
    previewBadgeText: settingsMap.preview_badge_text || '',
    previewAspectRatio: settingsMap.preview_aspect_ratio || '1.91:1',
    ogPreviewUrl: settingsMap.og_preview_url || '',
    liveChatEnabledForAdmin: isTruthy_(settingsMap.live_chat_enabled_for_admin),
    waGatewayProvider: settingsMap.wa_gateway_provider || 'wapisender',
    waGatewayConfigured: Boolean(
      String(settingsMap.wa_gateway_token || '').trim() &&
      String(settingsMap.wa_device_key || '').trim()
    )
  };

  var admins = [];
  if (isSuper) {
    settingsOut.driveFolderId = settingsMap.drive_folder_id || '';
    settingsOut.waGatewayProvider = settingsMap.wa_gateway_provider || 'wapisender';
    settingsOut.waGatewayUrl = settingsMap.wa_gateway_url || 'https://wapisender.id/api';
    settingsOut.waGatewayToken = settingsMap.wa_gateway_token || '';
    settingsOut.waDeviceKey = settingsMap.wa_device_key || '';
    settingsOut.waWebhookAutoReply = isTruthy_(settingsMap.wa_webhook_auto_reply);
    settingsOut.githubRepo = settingsMap.github_repo || '';
    settingsOut.githubBranch = settingsMap.github_branch || 'main';
    settingsOut.githubToken = settingsMap.github_token || '';
    settingsOut.backupFolderId = settingsMap.backup_folder_id || '';
    settingsOut.backupEnabled = isTruthy_(settingsMap.backup_enabled);
    settingsOut.backupRetentionDays = Math.min(90, Math.max(1, Number(settingsMap.backup_retention_days || 14)));
    settingsOut.backupLastRunAt = settingsMap.backup_last_run_at || '';
    settingsOut.backupLastFileName = settingsMap.backup_last_file_name || '';
    settingsOut.backupLastFileUrl = settingsMap.backup_last_file_url || '';
    admins = readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.ADMINS)).map(formatAdminOut_);
  } else if (isOwner) {
    admins = readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.ADMINS))
      .map(formatAdminOut_)
      .filter(function (a) { return a.role !== 'SUPER_ADMIN'; });
  } else {
    admins = readSheetAsObjects_(ss.getSheetByName(TP_CONFIG.SHEETS.ADMINS))
      .map(formatAdminOut_)
      .filter(function (a) { return a.isActive; })
      .map(function (a) {
        return {
          id: a.id,
          name: a.name,
          waNumber: '',
          role: a.role,
          isActive: a.isActive,
          hasPassword: false,
          createdAt: '',
          lastLogin: ''
        };
      });
  }

  var taxonomyAdmin = readCatalogTaxonomy_(settingsMap, products);
  var expenseCategories = readExpenseCategories_(settingsMap, expenses);
  var response = {
    ok: true,
    user: session,
    orders: orders,
    products: products,
    categories: taxonomyAdmin.categories,
    units: taxonomyAdmin.units,
    invoices: invoices,
    customers: customers,
    leads: leads,
    broadcastLogs: broadcastLogs,
    broadcastJobs: broadcastJobs.slice(0, 100),
    expenses: expenses,
    expenseCategories: expenseCategories,
    activityHistory: isSuper ? activityHistory.slice(0, 400) : [],
    notifications: notifications.slice(0, 80),
    settings: settingsOut,
    admins: admins,
    fetchedAt: nowIso_()
  };
  writeChunkedCache_(cacheKey, response, 90);
  return response;
}

/* ========================================================================== *
 * 5. PESANAN & RIWAYAT NOTA (BELUM BAYAR -> DP -> LUNAS)
 * ========================================================================== */

function handleCreateOrder_(data, source, actorName, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var ordersSheet = ss.getSheetByName(TP_CONFIG.SHEETS.ORDERS);
    var invoicesSheet = ss.getSheetByName(TP_CONFIG.SHEETS.INVOICES);
    var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));

    var customerName = String(data.customerName || '').trim();
    var customerGender = normalizeGender_(data.customerGender || '');
    var waCheck = validateIndonesianMobile_(data.customerWa || '');
    var items = Array.isArray(data.items) ? data.items : [];

    if (!customerName) throw new Error('Nama pelanggan wajib diisi.');
    if (!waCheck.valid) throw new Error(waCheck.error);
    if (items.length === 0) throw new Error('Minimal satu produk harus dipilih.');

    var customerWa = waCheck.normalized;
    var pricing = computeOrderPricing_(items, data.discountType, data.discountValue, data.discount);
    var normalizedItems = pricing.items;
    var totalQty = pricing.totalQty;
    var subtotal = pricing.subtotal;
    var discountType = pricing.discountType;
    var discountValue = pricing.discountValue;
    var discount = pricing.discount;
    var grandTotal = pricing.grandTotal;
    var initStatus = normalizeOrderStatus_(data.orderStatus || 'PROGRES');
    if (source === 'WEB') initStatus = 'PROGRES';

    var isDone = initStatus === 'SELESAI';
    var paymentStatus = isDone ? 'LUNAS' : 'BELUM_BAYAR';
    var paidAmount = isDone ? grandTotal : 0;
    var remainingAmount = isDone ? 0 : grandTotal;

    var now = nowIso_();
    var id = 'ORD-' + Utilities.getUuid().slice(0, 8).toUpperCase();
    var orderCode = generateOrderCode_(ordersSheet);
    var statusNote = String(
      data.statusNote || (source === 'WEB' ? 'Pesanan masuk, sedang dalam progres pengerjaan.' : 'Pesanan dicatat dan masuk progres pengerjaan.')
    ).trim();
    var statusHistory = [{ status: initStatus, note: statusNote, by: actorName, at: now }];

    var orderRow = {
      id: id,
      order_code: orderCode,
      source: source,
      customer_name: customerName,
      customer_gender: customerGender,
      customer_wa: customerWa,
      customer_address: String(data.customerAddress || '').trim(),
      items_json: JSON.stringify(normalizedItems),
      total_qty: totalQty,
      subtotal: subtotal,
      discount_type: discountType,
      discount_value: discountValue,
      discount: discount,
      grand_total: grandTotal,
      dp_amount: 0,
      paid_amount: paidAmount,
      remaining_amount: remainingAmount,
      payment_status: paymentStatus,
      order_status: initStatus,
      status_note: statusNote,
      status_history_json: JSON.stringify(statusHistory),
      notes: String(data.notes || '').trim(),
      created_by: actorName,
      created_at: now,
      updated_at: now
    };

    appendRowByHeaderMap_(ordersSheet, orderRow);

    // Nota resmi diterbitkan saat pesanan SELESAI
    var invoiceOut = null;
    if (isDone) {
      var invoiceRow = createInvoiceRecord_(invoicesSheet, orderRow, 1, actorName, 'Pesanan selesai & nota diterbitkan.');
      invoiceOut = formatInvoiceOut_(invoiceRow);
    }

    // Otomatis simpan/promosikan ke Database Pelanggan (hapus dari Calon Pelanggan jika sebelumnya prospek)
    var actor = session || { name: actorName, role: source === 'WEB' ? 'PUBLIK' : 'ADMIN', waNumber: customerWa };
    upsertCustomerFromOrder_(ss, orderRow, actor);

    // Catat Notifikasi
    addNotification_(
      ss,
      source === 'WEB' ? 'ORDER_NEW' : 'ORDER_ADMIN',
      source === 'WEB' ? 'Pesanan Mandiri Baru' : 'Pesanan Manual Admin',
      customerName + ' (' + orderCode + ') — Estimasi Rp ' + formatNumberId_(grandTotal),
      id
    );

    // Catat Riwayat Aktivitas Global
    logActivity_(
      ss,
      actor,
      'CREATE',
      'ORDER',
      id,
      orderCode + ' · ' + customerName,
      'Pesanan baru ' + orderCode + ' dari ' + customerName + ' (Rp ' + formatNumberId_(grandTotal) + ').',
      'Status: ' + orderStatusLabel_(initStatus),
      null,
      formatOrderOut_(orderRow)
    );

    // Kirim pemberitahuan pesanan masuk via WhatsApp Gateway (ke Pelanggan & Admin)
    var waDispatch = sendNewOrderWhatsAppNotifications_(settingsMap, orderRow, normalizedItems);

    return {
      ok: true,
      order: formatOrderOut_(orderRow),
      invoice: invoiceOut,
      waDispatch: waDispatch
    };
  });
}

function handleCompleteOrder_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var ordersSheet = ss.getSheetByName(TP_CONFIG.SHEETS.ORDERS);
    var invoicesSheet = ss.getSheetByName(TP_CONFIG.SHEETS.INVOICES);
    var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));

    var orderId = String(data.orderId || data.id || '').trim();
    if (!orderId) throw new Error('ID pesanan wajib diisi.');

    var orders = readSheetAsObjects_(ordersSheet);
    var existing = null;
    for (var i = 0; i < orders.length; i++) {
      if (String(orders[i].id) === orderId) {
        existing = orders[i];
        break;
      }
    }
    if (!existing) throw new Error('Pesanan tidak ditemukan.');

    var beforeOut = formatOrderOut_(existing);
    var now = nowIso_();
    var sourceItems = Array.isArray(data.items) && data.items.length > 0
      ? data.items
      : safeJsonParse_(existing.items_json, []);
    var calc = computeOrderPricing_(
      sourceItems,
      data.discountType !== undefined ? data.discountType : existing.discount_type,
      data.discountValue !== undefined ? data.discountValue : existing.discount_value,
      data.discount !== undefined ? data.discount : existing.discount
    );

    var statusNote = String(data.statusNote || 'Pesanan selesai dan nota telah diterbitkan.').trim();
    var hist = safeJsonParse_(existing.status_history_json, []);
    if (!Array.isArray(hist)) hist = [];
    hist.push({
      status: 'SELESAI',
      note: statusNote,
      by: session.name,
      at: now
    });

    var patch = {
      items_json: JSON.stringify(calc.items),
      total_qty: calc.totalQty,
      subtotal: calc.subtotal,
      discount_type: calc.discountType,
      discount_value: calc.discountValue,
      discount: calc.discount,
      grand_total: calc.grandTotal,
      dp_amount: 0,
      paid_amount: calc.grandTotal,
      remaining_amount: 0,
      payment_status: 'LUNAS',
      order_status: 'SELESAI',
      status_note: statusNote,
      status_history_json: JSON.stringify(hist),
      notes: data.notes !== undefined ? String(data.notes).trim() : String(existing.notes || ''),
      updated_at: now
    };

    updateRowByHeaderMap_(ordersSheet, 'id', orderId, patch);
    var updatedOrder = Object.assign({}, existing, patch);
    var afterOut = formatOrderOut_(updatedOrder);

    var allInvoices = readSheetAsObjects_(invoicesSheet);
    var maxVersion = 0;
    for (var k = 0; k < allInvoices.length; k++) {
      if (String(allInvoices[k].order_id) === orderId) {
        maxVersion = Math.max(maxVersion, Number(allInvoices[k].version || 1));
      }
    }
    var nextVersion = maxVersion + 1;
    var invNote = String(data.invoiceNote || 'Pesanan selesai & terhitung sebagai pemasukan resmi.').trim();
    var newInvoice = createInvoiceRecord_(invoicesSheet, updatedOrder, nextVersion, session.name, invNote);
    var invoiceOut = formatInvoiceOut_(newInvoice);

    recalculateCustomerStats_(ss, normalizeWa_(updatedOrder.customer_wa));

    addNotification_(
      ss,
      'PAYMENT_LUNAS',
      'Pesanan Selesai & Nota Terbit',
      afterOut.customerName + ' (' + afterOut.orderCode + ') — Rp ' + formatNumberId_(afterOut.grandTotal),
      orderId
    );

    logActivity_(
      ss,
      session,
      'STATUS_CHANGE',
      'ORDER',
      orderId,
      afterOut.orderCode + ' · ' + afterOut.customerName,
      'Pesanan ' + afterOut.orderCode + ' diselesaikan (' + newInvoice.invoice_number + ') sebesar Rp ' + formatNumberId_(afterOut.grandTotal) + '.',
      'Status: ' + orderStatusLabel_(beforeOut.orderStatus) + ' → Selesai; Total Akhir: Rp ' + formatNumberId_(afterOut.grandTotal),
      beforeOut,
      afterOut
    );

    var waNotified = false;
    if (data.notifyWa) {
      var brand = settingsMap.business_name || 'Tarbiyah Printing';
      var discLine = formatDiscountText_(afterOut.discountType, afterOut.discountValue, afterOut.discount);
      var recipientTitle = formatCustomerSalutation_(afterOut.customerName, afterOut.customerGender);
      var waMsg = [
        "Assalamu'alaikum *" + recipientTitle + '*,',
        'Alhamdulillah, pesanan Anda *' + afterOut.orderCode + '* di *' + brand + '* telah *SELESAI*.',
        discLine ? ('Diskon/Potongan: ' + discLine) : '',
        'Total Pembayaran: *Rp ' + formatNumberId_(afterOut.grandTotal) + '*',
        'No. Nota: *' + invoiceOut.invoiceNumber + '*',
        '',
        'Terima kasih atas kepercayaannya.'
      ].filter(Boolean).join('\n');
      var waRes = dispatchWhatsAppViaGateway_(settingsMap, afterOut.customerWa, waMsg, '');
      waNotified = Boolean(waRes && waRes.ok);
    }

    return {
      ok: true,
      order: afterOut,
      invoice: invoiceOut,
      waNotified: waNotified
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

    var beforeOut = formatOrderOut_(existing);
    var now = nowIso_();
    var patch = { updated_at: now };
    if (data.customerName !== undefined) patch.customer_name = String(data.customerName).trim();
    if (data.customerGender !== undefined) patch.customer_gender = normalizeGender_(data.customerGender);
    if (data.customerWa !== undefined) {
      var waCheck = validateIndonesianMobile_(data.customerWa);
      if (!waCheck.valid) throw new Error(waCheck.error);
      patch.customer_wa = waCheck.normalized;
    }
    if (data.customerAddress !== undefined) patch.customer_address = String(data.customerAddress).trim();
    if (data.notes !== undefined) patch.notes = String(data.notes).trim();

    var statusChanged = false;
    if (data.orderStatus !== undefined) {
      var nextStatus = normalizeOrderStatus_(data.orderStatus);
      var prevStatus = normalizeOrderStatus_(existing.order_status);
      var noteText = data.statusNote !== undefined ? String(data.statusNote || '').trim() : '';
      patch.order_status = nextStatus;
      if (data.statusNote !== undefined) patch.status_note = noteText;
      if (nextStatus !== prevStatus || noteText) {
        statusChanged = nextStatus !== prevStatus;
        var hist = safeJsonParse_(existing.status_history_json, []);
        if (!Array.isArray(hist)) hist = [];
        hist.push({
          status: nextStatus,
          note: noteText || ('Status diperbarui ke ' + orderStatusLabel_(nextStatus)),
          by: session.name,
          at: now
        });
        patch.status_history_json = JSON.stringify(hist);
      }
    }

    var pricingChanged =
      (Array.isArray(data.items) && data.items.length > 0) ||
      data.discountType !== undefined ||
      data.discountValue !== undefined ||
      data.discount !== undefined;

    if (pricingChanged) {
      var sourceItems = Array.isArray(data.items) && data.items.length > 0
        ? data.items
        : safeJsonParse_(existing.items_json, []);
      var nextDiscType = data.discountType !== undefined ? data.discountType : existing.discount_type;
      var nextDiscVal = data.discountValue !== undefined ? data.discountValue : existing.discount_value;
      var nextLegacyDisc = data.discount !== undefined ? data.discount : existing.discount;
      var calc = computeOrderPricing_(sourceItems, nextDiscType, nextDiscVal, nextLegacyDisc);

      var prevPaid = Number(existing.paid_amount || 0);
      var prevPayStatus = String(existing.payment_status || 'BELUM_BAYAR').toUpperCase();
      var nextPaid = prevPaid;
      var nextPayStatus = prevPayStatus;
      if (prevPayStatus === 'LUNAS') {
        nextPaid = calc.grandTotal;
      } else if (nextPaid > calc.grandTotal) {
        nextPaid = calc.grandTotal;
        nextPayStatus = calc.grandTotal > 0 ? 'LUNAS' : 'BELUM_BAYAR';
      } else if (nextPaid > 0 && nextPaid >= calc.grandTotal) {
        nextPayStatus = 'LUNAS';
      }

      patch.items_json = JSON.stringify(calc.items);
      patch.total_qty = calc.totalQty;
      patch.subtotal = calc.subtotal;
      patch.discount_type = calc.discountType;
      patch.discount_value = calc.discountValue;
      patch.discount = calc.discount;
      patch.grand_total = calc.grandTotal;
      patch.paid_amount = nextPaid;
      patch.payment_status = nextPayStatus;
      patch.remaining_amount = Math.max(0, calc.grandTotal - nextPaid);
    }

    updateRowByHeaderMap_(ordersSheet, 'id', id, patch);

    var updated = Object.assign({}, existing, patch);
    var afterOut = formatOrderOut_(updated);
    var createdInvoiceOut = null;

    if (pricingChanged && isTruthy_(data.issueInvoice)) {
      var invoicesSheet = ss.getSheetByName(TP_CONFIG.SHEETS.INVOICES);
      var allInvoices = readSheetAsObjects_(invoicesSheet);
      var maxVer = 0;
      for (var iv = 0; iv < allInvoices.length; iv++) {
        if (String(allInvoices[iv].order_id) === id) {
          maxVer = Math.max(maxVer, Number(allInvoices[iv].version || 1));
        }
      }
      var invNote = String(data.invoiceNote || 'Pembaruan harga/diskon & potongan pesanan.').trim();
      var newInvRow = createInvoiceRecord_(invoicesSheet, updated, maxVer + 1, session.name, invNote);
      createdInvoiceOut = formatInvoiceOut_(newInvRow);
    }

    // Hitung ulang statistik pelanggan (terutama jumlah pesanan SELESAI)
    recalculateCustomerStats_(ss, normalizeWa_(updated.customer_wa));
    if (normalizeWa_(existing.customer_wa) !== normalizeWa_(updated.customer_wa)) {
      recalculateCustomerStats_(ss, normalizeWa_(existing.customer_wa));
    }

    var diffText = buildDiffSummary_(
      {
        customerName: beforeOut.customerName,
        customerWa: beforeOut.customerWa,
        orderStatus: orderStatusLabel_(beforeOut.orderStatus),
        statusNote: beforeOut.statusNote,
        discount: beforeOut.discount,
        grandTotal: beforeOut.grandTotal,
        notes: beforeOut.notes
      },
      {
        customerName: afterOut.customerName,
        customerWa: afterOut.customerWa,
        orderStatus: orderStatusLabel_(afterOut.orderStatus),
        statusNote: afterOut.statusNote,
        discount: afterOut.discount,
        grandTotal: afterOut.grandTotal,
        notes: afterOut.notes
      },
      {
        customerName: 'Nama',
        customerWa: 'Nomor WA',
        orderStatus: 'Status Pesanan',
        statusNote: 'Catatan Progres',
        discount: 'Diskon/Potongan Total',
        grandTotal: 'Total Tagihan',
        notes: 'Catatan'
      }
    );

    logActivity_(
      ss,
      session,
      statusChanged ? 'STATUS_CHANGE' : 'UPDATE',
      'ORDER',
      id,
      afterOut.orderCode + ' · ' + afterOut.customerName,
      statusChanged
        ? 'Status pesanan ' + afterOut.orderCode + ' diubah: ' + orderStatusLabel_(beforeOut.orderStatus) + ' → ' + orderStatusLabel_(afterOut.orderStatus)
        : 'Data pesanan ' + afterOut.orderCode + ' diperbarui.',
      diffText,
      beforeOut,
      afterOut
    );

    if (statusChanged && data.notifyWa) {
      var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));
      var recipientTitleUpd = formatCustomerSalutation_(afterOut.customerName, afterOut.customerGender);
      var waMsg = [
        "Assalamu'alaikum *" + recipientTitleUpd + '*,',
        'Pembaruan pesanan *' + afterOut.orderCode + '* di *' + (settingsMap.business_name || 'Tarbiyah Printing') + '*:',
        'Tahap saat ini: *' + orderStatusLabel_(afterOut.orderStatus) + '*',
        afterOut.statusNote ? ('Catatan: ' + afterOut.statusNote) : '',
        'Terima kasih.'
      ].filter(Boolean).join('\n');
      dispatchWhatsAppViaGateway_(settingsMap, afterOut.customerWa, waMsg, '');
    }

    return { ok: true, order: afterOut, invoice: createdInvoiceOut };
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

    var beforeOut = formatOrderOut_(existing);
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
    var afterOut = formatOrderOut_(updatedOrder);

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

    logActivity_(
      ss,
      session,
      'PAYMENT_UPDATE',
      'ORDER',
      orderId,
      afterOut.orderCode + ' · ' + afterOut.customerName,
      'Pembayaran ' + afterOut.orderCode + ' diubah: ' + statusLabel_(beforeOut.paymentStatus) + ' → ' + statusLabel_(newStatus) + ' (terbit ' + newInvoice.invoice_number + ').',
      'Pembayaran: ' + statusLabel_(beforeOut.paymentStatus) + ' → ' + statusLabel_(newStatus) + '; Dibayar: Rp ' + formatNumberId_(beforeOut.paidAmount) + ' → Rp ' + formatNumberId_(paidAmount),
      beforeOut,
      afterOut
    );

    return {
      ok: true,
      order: afterOut,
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
    logActivity_(
      ss,
      session,
      'CREATE',
      'INVOICE',
      inv.id,
      inv.invoice_number,
      'Revisi nota ' + inv.invoice_number + ' diterbitkan untuk ' + order.customer_name + '.',
      'Versi nota: V' + inv.version,
      null,
      formatInvoiceOut_(inv)
    );
    return { ok: true, invoice: formatInvoiceOut_(inv) };
  });
}

function handleMarkInvoiceSent_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.INVOICES);
    var invoiceId = String(data.invoiceId || '');
    if (!invoiceId) throw new Error('ID nota wajib diisi.');
    var channel = String(data.channel || 'TERKIRIM');
    updateRowByHeaderMap_(sheet, 'id', invoiceId, {
      sent_status: channel,
      sent_at: nowIso_()
    });
    logActivity_(
      ss,
      session,
      'UPDATE',
      'INVOICE',
      invoiceId,
      invoiceId,
      'Status pengiriman nota ditandai: ' + channel,
      'Status kirim: ' + channel,
      null,
      { id: invoiceId, sentStatus: channel }
    );
    return { ok: true };
  });
}

function handleDeleteOrder_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var ordersSheet = ss.getSheetByName(TP_CONFIG.SHEETS.ORDERS);
    var id = String(data.id || '');
    if (!id) throw new Error('ID pesanan wajib diisi.');

    var rows = readSheetAsObjects_(ordersSheet);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].id) === id) {
        target = rows[i];
        break;
      }
    }
    if (!target) throw new Error('Pesanan tidak ditemukan.');

    var beforeOut = formatOrderOut_(target);
    deleteRowByKey_(ordersSheet, 'id', id);
    recalculateCustomerStats_(ss, beforeOut.customerWa);

    logActivity_(
      ss,
      session,
      'DELETE',
      'ORDER',
      id,
      beforeOut.orderCode + ' · ' + beforeOut.customerName,
      'Pesanan ' + beforeOut.orderCode + ' (' + beforeOut.customerName + ', Rp ' + formatNumberId_(beforeOut.grandTotal) + ') dihapus.',
      'Data pesanan dihapus (rekaman lengkap tersimpan di riwayat ini).',
      beforeOut,
      null
    );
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
    customer_gender: normalizeGender_(orderRow.customer_gender || ''),
    customer_wa: normalizeWa_(orderRow.customer_wa),
    items_json: orderRow.items_json,
    total_qty: Number(orderRow.total_qty || 0),
    subtotal: Number(orderRow.subtotal || orderRow.grand_total || 0),
    discount_type: normalizeDiscountType_(orderRow.discount_type || (Number(orderRow.discount || 0) > 0 ? 'AMOUNT' : 'NONE')),
    discount_value: Number(orderRow.discount_value || orderRow.discount || 0),
    discount: Number(orderRow.discount || 0),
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

function readCatalogTaxonomy_(settingsMap, productsList) {
  var defaultCats = [
    { id: 'cat-spanduk', name: 'Spanduk & Banner', order: 1 },
    { id: 'cat-souvenir', name: 'Souvenir Custom', order: 2 },
    { id: 'cat-buku', name: 'Buku & Percetakan', order: 3 },
    { id: 'cat-stiker', name: 'Stiker & Kemasan', order: 4 }
  ];
  var defaultUnits = [
    { id: 'unit-pcs', name: 'pcs', order: 1 },
    { id: 'unit-m2', name: 'm²', order: 2 },
    { id: 'unit-set', name: 'set', order: 3 },
    { id: 'unit-lembar', name: 'lembar', order: 4 },
    { id: 'unit-a3', name: 'lembar A3+', order: 5 },
    { id: 'unit-eks', name: 'eks', order: 6 },
    { id: 'unit-paket', name: 'paket', order: 7 }
  ];

  var parsedCats = safeJsonParse_(settingsMap.product_categories_json, null);
  var parsedUnits = safeJsonParse_(settingsMap.product_units_json, null);
  var cats = Array.isArray(parsedCats) && parsedCats.length > 0 ? parsedCats : defaultCats;
  var units = Array.isArray(parsedUnits) && parsedUnits.length > 0 ? parsedUnits : defaultUnits;

  var normalizeList = function (arr, prefix) {
    var seen = {};
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var nm = String((arr[i] && arr[i].name) || arr[i] || '').trim();
      if (!nm) continue;
      var key = nm.toLowerCase();
      if (seen[key]) continue;
      seen[key] = true;
      out.push({
        id: String((arr[i] && arr[i].id) || (prefix + '-' + (i + 1))),
        name: nm,
        order: Number((arr[i] && arr[i].order) || (i + 1))
      });
    }
    out.sort(function (a, b) { return a.order - b.order; });
    return out;
  };

  var normCats = normalizeList(cats, 'cat');
  var normUnits = normalizeList(units, 'unit');

  if (Array.isArray(productsList)) {
    var catSet = {};
    for (var ci = 0; ci < normCats.length; ci++) catSet[normCats[ci].name.toLowerCase()] = true;
    var unitSet = {};
    for (var ui = 0; ui < normUnits.length; ui++) unitSet[normUnits[ui].name.toLowerCase()] = true;
    for (var pi = 0; pi < productsList.length; pi++) {
      var pCat = String(productsList[pi].category || '').trim();
      if (pCat && !catSet[pCat.toLowerCase()]) {
        catSet[pCat.toLowerCase()] = true;
        normCats.push({ id: 'cat-ext-' + (normCats.length + 1), name: pCat, order: normCats.length + 1 });
      }
      var pUnit = String(productsList[pi].unit || '').trim();
      if (pUnit && !unitSet[pUnit.toLowerCase()]) {
        unitSet[pUnit.toLowerCase()] = true;
        normUnits.push({ id: 'unit-ext-' + (normUnits.length + 1), name: pUnit, order: normUnits.length + 1 });
      }
    }
  }

  return { categories: normCats, units: normUnits };
}

function handleSaveCatalogTaxonomy_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var settingsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS);
    var productsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.PRODUCTS);
    var categoriesRaw = Array.isArray(data.categories) ? data.categories : [];
    var unitsRaw = Array.isArray(data.units) ? data.units : [];

    var categories = categoriesRaw.map(function (c, idx) {
      return {
        id: String((c && c.id) || ('cat-' + (idx + 1))),
        name: String((c && c.name) || '').trim(),
        order: idx + 1
      };
    }).filter(function (c) { return Boolean(c.name); });

    var units = unitsRaw.map(function (u, idx) {
      return {
        id: String((u && u.id) || ('unit-' + (idx + 1))),
        name: String((u && u.name) || '').trim(),
        order: idx + 1
      };
    }).filter(function (u) { return Boolean(u.name); });

    if (categories.length === 0) throw new Error('Minimal satu kategori barang harus tersedia.');
    if (units.length === 0) throw new Error('Minimal satu satuan barang harus tersedia.');

    upsertSetting_(settingsSheet, 'product_categories_json', JSON.stringify(categories));
    upsertSetting_(settingsSheet, 'product_units_json', JSON.stringify(units));

    var renameCatMap = (data.renameCategoryMap && typeof data.renameCategoryMap === 'object') ? data.renameCategoryMap : {};
    var renameUnitMap = (data.renameUnitMap && typeof data.renameUnitMap === 'object') ? data.renameUnitMap : {};
    if (productsSheet && (Object.keys(renameCatMap).length > 0 || Object.keys(renameUnitMap).length > 0)) {
      var prodRows = readSheetAsObjects_(productsSheet);
      for (var i = 0; i < prodRows.length; i++) {
        var patch = {};
        var oldCat = String(prodRows[i].category || '').trim();
        var oldUnit = String(prodRows[i].unit || '').trim();
        if (oldCat && renameCatMap[oldCat]) patch.category = String(renameCatMap[oldCat]).trim();
        if (oldUnit && renameUnitMap[oldUnit]) patch.unit = String(renameUnitMap[oldUnit]).trim();
        if (Object.keys(patch).length > 0) {
          patch.updated_at = nowIso_();
          updateRowByHeaderMap_(productsSheet, 'id', prodRows[i].id, patch);
        }
      }
    }

    logActivity_(
      ss,
      session,
      'SETTINGS',
      'PRODUCT',
      'TAXONOMY',
      'Kategori & Satuan Barang',
      'Memperbarui daftar & urutan kategori (' + categories.length + ') serta satuan (' + units.length + ').',
      'Kategori: ' + categories.map(function (c) { return c.name; }).join(', '),
      null,
      { categories: categories, units: units }
    );

    clearPublicCache_();
    return { ok: true, categories: categories, units: units };
  });
}

function generateNextProductCode_(existingRows) {
  var maxNum = 0;
  for (var i = 0; i < existingRows.length; i++) {
    var code = String(existingRows[i].code || '');
    var m = code.match(/BRG-(\d+)/i);
    if (m && m[1]) {
      maxNum = Math.max(maxNum, Number(m[1]));
    }
  }
  var nextNum = Math.max(maxNum + 1, existingRows.length + 1);
  return 'BRG-' + ('000' + nextNum).slice(-3);
}

function saveProductImageToDrive_(settingsMap, base64Input, fileName) {
  if (!base64Input) return { fileId: '', fileUrl: '' };
  var rawB64 = String(base64Input).trim();
  var cleanB64 = rawB64.indexOf(',') !== -1 ? rawB64.split(',')[1] : rawB64;
  if (!cleanB64) return { fileId: '', fileUrl: '' };

  var mimeType = 'image/jpeg';
  if (rawB64.indexOf('data:') === 0) {
    var mm = rawB64.match(/^data:([^;]+);base64,/);
    if (mm && mm[1]) mimeType = mm[1];
  }
  var safeName = String(fileName || ('produk_' + new Date().getTime() + '.jpg')).replace(/[\\/:*?"<>|]/g, '_');
  var folderId = extractDriveFolderId_(
    settingsMap.drive_folder_id || PropertiesService.getScriptProperties().getProperty('DRIVE_FOLDER_ID') || ''
  );
  var folder = folderId ? DriveApp.getFolderById(folderId) : DriveApp.getRootFolder();
  var blob = Utilities.newBlob(Utilities.base64Decode(cleanB64), mimeType, safeName);
  var file = folder.createFile(blob);
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {}
  var fileId = file.getId();
  return {
    fileId: fileId,
    fileUrl: 'https://lh3.googleusercontent.com/d/' + fileId + '=s800'
  };
}

function handleSaveProduct_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ensureSheetWithHeaders_(ss, TP_CONFIG.SHEETS.PRODUCTS, TP_HEADERS.Products);
    var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));
    var all = readSheetAsObjects_(sheet);
    var id = String(data.id || '').trim();
    var isNew = !id;
    var existingRow = null;
    if (!isNew) {
      for (var i = 0; i < all.length; i++) {
        if (String(all[i].id) === id) {
          existingRow = all[i];
          break;
        }
      }
    } else {
      id = 'PRD-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    }

    var resolvedCode = String(data.code || (existingRow ? existingRow.code : '') || '').trim().toUpperCase();
    if (!resolvedCode) {
      resolvedCode = generateNextProductCode_(all);
    }

    var resolvedImageUrl = existingRow ? String(existingRow.image_url || '') : '';
    var resolvedImageFileId = existingRow ? String(existingRow.image_file_id || '') : '';

    if (data.clearImage === true) {
      resolvedImageUrl = '';
      resolvedImageFileId = '';
    } else if (data.imageDataUrl && String(data.imageDataUrl).indexOf('data:image/') === 0) {
      var uploaded = saveProductImageToDrive_(
        settingsMap,
        data.imageDataUrl,
        'produk_' + resolvedCode.toLowerCase() + '_' + new Date().getTime() + '.jpg'
      );
      if (uploaded.fileUrl) {
        resolvedImageUrl = uploaded.fileUrl;
        resolvedImageFileId = uploaded.fileId;
      }
    } else if (data.imageUrl !== undefined) {
      resolvedImageUrl = String(data.imageUrl || '').trim();
      if (data.imageFileId !== undefined) {
        resolvedImageFileId = String(data.imageFileId || '').trim();
      }
    }

    var rowObj = {
      id: id,
      code: resolvedCode,
      name: String(data.name || '').trim(),
      category: String(data.category || 'Lainnya').trim(),
      unit: String(data.unit || 'pcs').trim(),
      base_price: Math.max(0, Number(data.basePrice || 0)),
      variants_json: JSON.stringify(Array.isArray(data.variants) ? data.variants : []),
      addons_json: JSON.stringify(normalizeProductAddons_(data.addons)),
      min_order: Math.max(1, Number(data.minOrder || 1)),
      lead_time: String(data.leadTime || '1-2 Hari Kerja').trim(),
      description: String(data.description || '').trim(),
      image_key: String(data.imageKey || 'souvenir').trim(),
      image_url: resolvedImageUrl,
      image_file_id: resolvedImageFileId,
      is_active: data.isActive === false ? 'FALSE' : 'TRUE',
      sort_order: Number(data.sortOrder || (existingRow ? existingRow.sort_order : all.length + 1) || 99),
      updated_at: nowIso_()
    };

    if (!rowObj.name) throw new Error('Nama produk wajib diisi.');

    if (isNew) {
      appendRowByHeaderMap_(sheet, rowObj);
    } else {
      var updated = updateRowByHeaderMap_(sheet, 'id', id, rowObj);
      if (!updated) appendRowByHeaderMap_(sheet, rowObj);
    }

    var beforeOut = existingRow ? formatProductOut_(existingRow) : null;
    var afterOut = formatProductOut_(rowObj);
    var diff = beforeOut
      ? buildDiffSummary_(
          { name: beforeOut.name, category: beforeOut.category, basePrice: beforeOut.basePrice, isActive: beforeOut.isActive ? 'Aktif' : 'Nonaktif' },
          { name: afterOut.name, category: afterOut.category, basePrice: afterOut.basePrice, isActive: afterOut.isActive ? 'Aktif' : 'Nonaktif' },
          { name: 'Nama Produk', category: 'Kategori', basePrice: 'Harga Dasar', isActive: 'Status' }
        )
      : 'Produk baru ditambahkan (Rp ' + formatNumberId_(afterOut.basePrice) + '/' + afterOut.unit + ')';

    logActivity_(
      ss,
      session,
      isNew ? 'CREATE' : 'UPDATE',
      'PRODUCT',
      id,
      afterOut.name,
      (isNew ? 'Menambahkan produk ' : 'Memperbarui produk ') + afterOut.name,
      diff,
      beforeOut,
      afterOut
    );

    clearPublicCache_();
    return { ok: true, product: afterOut };
  });
}

function handleDeleteProduct_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.PRODUCTS);
    var id = String(data.id || '');
    if (!id) throw new Error('ID produk wajib diisi.');

    var rows = readSheetAsObjects_(sheet);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].id) === id) {
        target = rows[i];
        break;
      }
    }
    var beforeOut = target ? formatProductOut_(target) : null;
    deleteRowByKey_(sheet, 'id', id);
    clearPublicCache_();

    logActivity_(
      ss,
      session,
      'DELETE',
      'PRODUCT',
      id,
      beforeOut ? beforeOut.name : id,
      'Menghapus produk ' + (beforeOut ? beforeOut.name : id),
      'Data produk dihapus (rekaman lengkap tersimpan di riwayat ini).',
      beforeOut,
      null
    );
    return { ok: true };
  });
}

/* ========================================================================== *
 * 7. DATABASE PELANGGAN (CUSTOMERS) & CALON PELANGGAN (LEADS) TANPA DUPLIKAT
 * ========================================================================== */

function syncExistingOrdersToCustomers_(ss) {
  var ordersSheet = ss.getSheetByName(TP_CONFIG.SHEETS.ORDERS);
  var customersSheet = ss.getSheetByName(TP_CONFIG.SHEETS.CUSTOMERS);
  var leadsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.LEADS);
  if (!ordersSheet || !customersSheet) return;

  var orders = readSheetAsObjects_(ordersSheet);
  var customers = readSheetAsObjects_(customersSheet);
  var leads = leadsSheet ? readSheetAsObjects_(leadsSheet) : [];

  var customerMap = {};
  for (var i = 0; i < customers.length; i++) {
    var cWa = normalizeWa_(customers[i].wa_number);
    if (cWa) customerMap[cWa] = customers[i];
  }
  var leadMap = {};
  for (var j = 0; j < leads.length; j++) {
    var lWa = normalizeWa_(leads[j].wa_number);
    if (lWa) leadMap[lWa] = leads[j];
  }

  var grouped = {};
  for (var k = 0; k < orders.length; k++) {
    var o = orders[k];
    var waCheck = validateIndonesianMobile_(o.customer_wa || '');
    if (!waCheck.valid) continue;
    var wa = waCheck.normalized;
    var st = normalizeOrderStatus_(o.order_status);
    if (!grouped[wa]) {
      grouped[wa] = {
        name: String(o.customer_name || 'Pelanggan').trim(),
        gender: normalizeGender_(o.customer_gender || ''),
        address: String(o.customer_address || '').trim(),
        completedCount: 0,
        totalCount: 0,
        totalSpent: 0,
        lastOrderAt: String(o.created_at || nowIso_())
      };
    }
    if (st !== 'DIBATALKAN') {
      grouped[wa].totalCount += 1;
      grouped[wa].totalSpent += Number(o.grand_total || 0);
    }
    if (st === 'SELESAI') {
      grouped[wa].completedCount += 1;
    }
    if (String(o.created_at || '') > grouped[wa].lastOrderAt) {
      grouped[wa].lastOrderAt = String(o.created_at || '');
      if (o.customer_name) grouped[wa].name = String(o.customer_name).trim();
      if (o.customer_gender) grouped[wa].gender = normalizeGender_(o.customer_gender);
      if (o.customer_address) grouped[wa].address = String(o.customer_address).trim();
    }
  }

  var waKeys = Object.keys(grouped);
  for (var m = 0; m < waKeys.length; m++) {
    var waKey = waKeys[m];
    var g = grouped[waKey];
    var fromLead = leadMap[waKey];
    if (customerMap[waKey]) {
      updateRowByHeaderMap_(customersSheet, 'id', customerMap[waKey].id, {
        completed_order_count: g.completedCount,
        total_order_count: g.totalCount,
        total_spent: g.totalSpent,
        last_order_at: g.lastOrderAt,
        updated_at: nowIso_()
      });
    } else {
      appendRowByHeaderMap_(customersSheet, {
        id: 'CUS-' + Utilities.getUuid().slice(0, 6).toUpperCase(),
        name: g.name,
        gender: g.gender || (fromLead ? normalizeGender_(fromLead.gender) : ''),
        wa_number: waKey,
        address: g.address,
        completed_order_count: g.completedCount,
        total_order_count: g.totalCount,
        total_spent: g.totalSpent,
        broadcast_count: fromLead ? Number(fromLead.broadcast_count || 0) : 0,
        last_broadcast_at: fromLead ? String(fromLead.last_broadcast_at || '') : '',
        last_order_at: g.lastOrderAt,
        notes: fromLead ? String(fromLead.notes || '') : '',
        created_at: nowIso_(),
        updated_at: nowIso_()
      });
    }
    if (fromLead && leadsSheet) {
      deleteRowByKey_(leadsSheet, 'id', fromLead.id);
    }
  }
}

function upsertCustomerFromOrder_(ss, orderRow, actor) {
  var customersSheet = ss.getSheetByName(TP_CONFIG.SHEETS.CUSTOMERS);
  var leadsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.LEADS);
  if (!customersSheet) return;

  var wa = normalizeWa_(orderRow.customer_wa);
  var customers = readSheetAsObjects_(customersSheet);
  var existingCustomer = null;
  for (var i = 0; i < customers.length; i++) {
    if (normalizeWa_(customers[i].wa_number) === wa) {
      existingCustomer = customers[i];
      break;
    }
  }

  // Cek apakah nomor WA ini sebelumnya ada di Calon Pelanggan (Leads) -> promosikan otomatis!
  var promotedLead = null;
  if (leadsSheet) {
    var leads = readSheetAsObjects_(leadsSheet);
    for (var j = 0; j < leads.length; j++) {
      if (normalizeWa_(leads[j].wa_number) === wa) {
        promotedLead = leads[j];
        deleteRowByKey_(leadsSheet, 'id', leads[j].id);
        break;
      }
    }
  }

  var now = nowIso_();
  var nextGender = normalizeGender_(orderRow.customer_gender || '') ||
    (existingCustomer ? normalizeGender_(existingCustomer.gender) : '') ||
    (promotedLead ? normalizeGender_(promotedLead.gender) : '');

  if (existingCustomer) {
    updateRowByHeaderMap_(customersSheet, 'id', existingCustomer.id, {
      name: String(orderRow.customer_name || existingCustomer.name).trim(),
      gender: nextGender,
      address: String(orderRow.customer_address || existingCustomer.address || '').trim(),
      broadcast_count: Number(existingCustomer.broadcast_count || 0) + (promotedLead ? Number(promotedLead.broadcast_count || 0) : 0),
      last_order_at: now,
      updated_at: now
    });
  } else {
    var newCustomerRow = {
      id: 'CUS-' + Utilities.getUuid().slice(0, 6).toUpperCase(),
      name: String(orderRow.customer_name || 'Pelanggan').trim(),
      gender: nextGender,
      wa_number: wa,
      address: String(orderRow.customer_address || '').trim(),
      completed_order_count: 0,
      total_order_count: 0,
      total_spent: 0,
      broadcast_count: promotedLead ? Number(promotedLead.broadcast_count || 0) : 0,
      last_broadcast_at: promotedLead ? String(promotedLead.last_broadcast_at || '') : '',
      last_order_at: now,
      notes: promotedLead ? String(promotedLead.notes || '') : '',
      created_at: now,
      updated_at: now
    };
    appendRowByHeaderMap_(customersSheet, newCustomerRow);
  }

  recalculateCustomerStats_(ss, wa);

  if (promotedLead) {
    logActivity_(
      ss,
      actor,
      'PROMOTE',
      'CUSTOMER',
      wa,
      String(orderRow.customer_name || promotedLead.name),
      'Nomor ' + wa + ' otomatis naik status dari Calon Pelanggan menjadi Pelanggan karena membuat pesanan ' + orderRow.order_code + '.',
      'Status Kontak: Calon Pelanggan → Pelanggan (riwayat pesan massal ' + Number(promotedLead.broadcast_count || 0) + 'x dipertahankan)',
      formatLeadOut_(promotedLead),
      { waNumber: wa, name: orderRow.customer_name, status: 'PELANGGAN' }
    );
  }
}

function recalculateCustomerStats_(ss, rawWa) {
  var wa = normalizeWa_(rawWa);
  if (!wa) return;
  var ordersSheet = ss.getSheetByName(TP_CONFIG.SHEETS.ORDERS);
  var customersSheet = ss.getSheetByName(TP_CONFIG.SHEETS.CUSTOMERS);
  if (!ordersSheet || !customersSheet) return;

  var orders = readSheetAsObjects_(ordersSheet);
  var completedCount = 0;
  var totalCount = 0;
  var totalSpent = 0;
  var lastOrderAt = '';

  for (var i = 0; i < orders.length; i++) {
    if (normalizeWa_(orders[i].customer_wa) !== wa) continue;
    var st = normalizeOrderStatus_(orders[i].order_status);
    if (st !== 'DIBATALKAN') {
      totalCount += 1;
      totalSpent += Number(orders[i].grand_total || 0);
    }
    if (st === 'SELESAI') {
      completedCount += 1;
    }
    if (String(orders[i].created_at || '') > lastOrderAt) {
      lastOrderAt = String(orders[i].created_at || '');
    }
  }

  var customers = readSheetAsObjects_(customersSheet);
  for (var j = 0; j < customers.length; j++) {
    if (normalizeWa_(customers[j].wa_number) === wa) {
      updateRowByHeaderMap_(customersSheet, 'id', customers[j].id, {
        completed_order_count: completedCount,
        total_order_count: totalCount,
        total_spent: totalSpent,
        last_order_at: lastOrderAt || customers[j].last_order_at,
        updated_at: nowIso_()
      });
      break;
    }
  }
}

function handleSaveCustomer_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var customersSheet = ss.getSheetByName(TP_CONFIG.SHEETS.CUSTOMERS);
    var leadsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.LEADS);

    var name = String(data.name || '').trim();
    var gender = normalizeGender_(data.gender || '');
    var waCheck = validateIndonesianMobile_(data.waNumber || '');
    if (!name) throw new Error('Nama pelanggan wajib diisi.');
    if (!waCheck.valid) throw new Error(waCheck.error);
    var wa = waCheck.normalized;

    var id = String(data.id || '').trim();
    var existingCustomers = readSheetAsObjects_(customersSheet);
    var existingRow = null;
    for (var i = 0; i < existingCustomers.length; i++) {
      if (String(existingCustomers[i].id) === id) existingRow = existingCustomers[i];
      if (normalizeWa_(existingCustomers[i].wa_number) === wa && String(existingCustomers[i].id) !== id) {
        throw new Error('Nomor WA ' + wa + ' sudah terdaftar pada data pelanggan lain (tidak boleh duplikat).');
      }
    }

    // Jika nomor WA ada di Calon Pelanggan, hapus dari Leads agar tidak dobel status
    if (leadsSheet) {
      var leads = readSheetAsObjects_(leadsSheet);
      for (var j = 0; j < leads.length; j++) {
        if (normalizeWa_(leads[j].wa_number) === wa) {
          deleteRowByKey_(leadsSheet, 'id', leads[j].id);
        }
      }
    }

    var isNew = !id || !existingRow;
    if (!id) id = 'CUS-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    var now = nowIso_();

    var row = {
      id: id,
      name: name,
      gender: gender,
      wa_number: wa,
      address: String(data.address || (existingRow ? existingRow.address : '') || '').trim(),
      completed_order_count: existingRow ? Number(existingRow.completed_order_count || 0) : 0,
      total_order_count: existingRow ? Number(existingRow.total_order_count || 0) : 0,
      total_spent: existingRow ? Number(existingRow.total_spent || 0) : 0,
      broadcast_count: existingRow ? Number(existingRow.broadcast_count || 0) : 0,
      last_broadcast_at: existingRow ? String(existingRow.last_broadcast_at || '') : '',
      last_order_at: existingRow ? String(existingRow.last_order_at || '') : '',
      notes: String(data.notes || '').trim(),
      created_at: existingRow ? String(existingRow.created_at || now) : now,
      updated_at: now
    };

    if (isNew) {
      appendRowByHeaderMap_(customersSheet, row);
    } else {
      updateRowByHeaderMap_(customersSheet, 'id', id, row);
    }

    var beforeOut = existingRow ? formatCustomerOut_(existingRow) : null;
    var afterOut = formatCustomerOut_(row);
    var diff = beforeOut
      ? buildDiffSummary_(
          { name: beforeOut.name, gender: beforeOut.gender, waNumber: beforeOut.waNumber, address: beforeOut.address, notes: beforeOut.notes },
          { name: afterOut.name, gender: afterOut.gender, waNumber: afterOut.waNumber, address: afterOut.address, notes: afterOut.notes },
          { name: 'Nama', gender: 'Jenis Kelamin', waNumber: 'Nomor WA', address: 'Alamat', notes: 'Catatan' }
        )
      : 'Data pelanggan baru disimpan.';

    logActivity_(
      ss,
      session,
      isNew ? 'CREATE' : 'UPDATE',
      'CUSTOMER',
      id,
      afterOut.name + ' (' + wa + ')',
      (isNew ? 'Menambahkan data pelanggan ' : 'Memperbarui data pelanggan ') + afterOut.name,
      diff,
      beforeOut,
      afterOut
    );

    return { ok: true, customer: afterOut };
  });
}

function handleDeleteCustomer_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.CUSTOMERS);
    var id = String(data.id || '');
    if (!id) throw new Error('ID pelanggan wajib diisi.');
    var rows = readSheetAsObjects_(sheet);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].id) === id) {
        target = rows[i];
        break;
      }
    }
    var beforeOut = target ? formatCustomerOut_(target) : null;
    deleteRowByKey_(sheet, 'id', id);

    logActivity_(
      ss,
      session,
      'DELETE',
      'CUSTOMER',
      id,
      beforeOut ? (beforeOut.name + ' (' + beforeOut.waNumber + ')') : id,
      'Menghapus data pelanggan ' + (beforeOut ? beforeOut.name : id),
      'Data pelanggan dihapus (rekaman lengkap tersimpan di riwayat ini).',
      beforeOut,
      null
    );
    return { ok: true };
  });
}

function handleSaveLead_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.LEADS);
    var customersSheet = ss.getSheetByName(TP_CONFIG.SHEETS.CUSTOMERS);

    var name = String(data.name || '').trim();
    var gender = normalizeGender_(data.gender || '');
    var waCheck = validateIndonesianMobile_(data.waNumber || '');
    if (!name) throw new Error('Nama calon pelanggan wajib diisi.');
    if (!waCheck.valid) throw new Error(waCheck.error);
    var wa = waCheck.normalized;

    // Cek bentrok dengan Database Pelanggan (tidak boleh berstatus ganda!)
    var customers = customersSheet ? readSheetAsObjects_(customersSheet) : [];
    for (var c = 0; c < customers.length; c++) {
      if (normalizeWa_(customers[c].wa_number) === wa) {
        throw new Error('Nomor WA ' + wa + ' sudah terdaftar sebagai Pelanggan (' + customers[c].name + '). Tidak dapat dimasukkan ke Calon Pelanggan.');
      }
    }

    // Cek duplikat di Calon Pelanggan
    var existing = readSheetAsObjects_(sheet);
    var existingRow = null;
    var id = String(data.id || '').trim();
    for (var i = 0; i < existing.length; i++) {
      if (String(existing[i].id) === id) existingRow = existing[i];
      if (normalizeWa_(existing[i].wa_number) === wa && String(existing[i].id) !== id) {
        throw new Error('Nomor WA ' + wa + ' sudah ada di daftar Calon Pelanggan (tidak boleh duplikat).');
      }
    }

    var isNew = !id || !existingRow;
    if (!id) id = 'LD-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    var now = nowIso_();

    var row = {
      id: id,
      name: name,
      gender: gender,
      wa_number: wa,
      category: String(data.category || 'Umum').trim(),
      source: String(data.source || (existingRow ? existingRow.source : 'Input Manual')).trim(),
      notes: String(data.notes || '').trim(),
      broadcast_count: existingRow ? Number(existingRow.broadcast_count || 0) : 0,
      last_broadcast_at: existingRow ? String(existingRow.last_broadcast_at || '') : String(data.lastBroadcastAt || ''),
      created_at: existingRow ? String(existingRow.created_at || now) : now,
      updated_at: now
    };

    if (isNew) {
      appendRowByHeaderMap_(sheet, row);
    } else {
      updateRowByHeaderMap_(sheet, 'id', id, row);
    }

    var beforeOut = existingRow ? formatLeadOut_(existingRow) : null;
    var afterOut = formatLeadOut_(row);
    var diff = beforeOut
      ? buildDiffSummary_(
          { name: beforeOut.name, gender: beforeOut.gender, waNumber: beforeOut.waNumber, category: beforeOut.category, notes: beforeOut.notes },
          { name: afterOut.name, gender: afterOut.gender, waNumber: afterOut.waNumber, category: afterOut.category, notes: afterOut.notes },
          { name: 'Nama', gender: 'Jenis Kelamin', waNumber: 'Nomor WA', category: 'Kelompok', notes: 'Catatan' }
        )
      : 'Calon pelanggan baru ditambahkan (' + wa + ')';

    logActivity_(
      ss,
      session,
      isNew ? 'CREATE' : 'UPDATE',
      'LEAD',
      id,
      afterOut.name + ' (' + wa + ')',
      (isNew ? 'Menambahkan calon pelanggan ' : 'Memperbarui calon pelanggan ') + afterOut.name,
      diff,
      beforeOut,
      afterOut
    );

    return { ok: true, lead: afterOut };
  });
}

function handleBulkSaveLeads_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.LEADS);
    var customersSheet = ss.getSheetByName(TP_CONFIG.SHEETS.CUSTOMERS);
    var items = Array.isArray(data.leads) ? data.leads : [];
    var sourceLabel = String(data.source || 'Import Massal').trim();

    var existingLeads = readSheetAsObjects_(sheet);
    var existingCustomers = customersSheet ? readSheetAsObjects_(customersSheet) : [];
    var leadSeen = {};
    for (var i = 0; i < existingLeads.length; i++) {
      leadSeen[normalizeWa_(existingLeads[i].wa_number)] = true;
    }
    var customerSeen = {};
    for (var c = 0; c < existingCustomers.length; c++) {
      customerSeen[normalizeWa_(existingCustomers[c].wa_number)] = true;
    }

    var added = [];
    var skippedDuplicate = 0;
    var skippedExistingCustomer = 0;
    var skippedInvalid = 0;
    var now = nowIso_();

    for (var j = 0; j < items.length; j++) {
      var waCheck = validateIndonesianMobile_(items[j].waNumber || '');
      if (!waCheck.valid) {
        skippedInvalid++;
        continue;
      }
      var wa = waCheck.normalized;
      if (customerSeen[wa]) {
        skippedExistingCustomer++;
        continue;
      }
      if (leadSeen[wa]) {
        skippedDuplicate++;
        continue;
      }
      leadSeen[wa] = true;
      var row = {
        id: 'LD-' + Utilities.getUuid().slice(0, 6).toUpperCase(),
        name: String(items[j].name || 'Calon Pelanggan').trim(),
        gender: normalizeGender_(items[j].gender || ''),
        wa_number: wa,
        category: String(items[j].category || data.category || 'Calon Pelanggan').trim(),
        source: String(items[j].source || sourceLabel).trim(),
        notes: String(items[j].notes || '').trim(),
        broadcast_count: 0,
        last_broadcast_at: '',
        created_at: now,
        updated_at: now
      };
      appendRowByHeaderMap_(sheet, row);
      added.push(formatLeadOut_(row));
    }

    var totalSkipped = skippedDuplicate + skippedExistingCustomer + skippedInvalid;
    logActivity_(
      ss,
      session,
      'CREATE',
      'LEAD',
      'BULK-' + now,
      'Import ' + added.length + ' Calon Pelanggan',
      'Menambahkan ' + added.length + ' calon pelanggan via ' + sourceLabel + '.',
      'Ditambahkan: ' + added.length + '; Sudah Pelanggan: ' + skippedExistingCustomer + '; Duplikat: ' + skippedDuplicate + '; Nomor tidak valid: ' + skippedInvalid,
      null,
      { addedCount: added.length, skippedExistingCustomer: skippedExistingCustomer, skippedDuplicate: skippedDuplicate, skippedInvalid: skippedInvalid }
    );

    return {
      ok: true,
      added: added,
      skipped: totalSkipped,
      skippedDuplicate: skippedDuplicate,
      skippedExistingCustomer: skippedExistingCustomer,
      skippedInvalid: skippedInvalid
    };
  });
}

function handleDeleteLead_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.LEADS);
    var id = String(data.id || '');
    var rows = readSheetAsObjects_(sheet);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].id) === id) {
        target = rows[i];
        break;
      }
    }
    var beforeOut = target ? formatLeadOut_(target) : null;
    deleteRowByKey_(sheet, 'id', id);

    logActivity_(
      ss,
      session,
      'DELETE',
      'LEAD',
      id,
      beforeOut ? (beforeOut.name + ' (' + beforeOut.waNumber + ')') : id,
      'Menghapus calon pelanggan ' + (beforeOut ? beforeOut.name : id),
      'Data calon pelanggan dihapus (rekaman lengkap tersimpan di riwayat ini).',
      beforeOut,
      null
    );
    return { ok: true };
  });
}

function incrementBroadcastCountForWa_(ss, rawWa, timestampIso) {
  var wa = normalizeWa_(rawWa);
  if (!wa) return;
  var now = timestampIso || nowIso_();

  var customersSheet = ss.getSheetByName(TP_CONFIG.SHEETS.CUSTOMERS);
  if (customersSheet) {
    var customers = readSheetAsObjects_(customersSheet);
    for (var i = 0; i < customers.length; i++) {
      if (normalizeWa_(customers[i].wa_number) === wa) {
        updateRowByHeaderMap_(customersSheet, 'id', customers[i].id, {
          broadcast_count: Number(customers[i].broadcast_count || 0) + 1,
          last_broadcast_at: now,
          updated_at: now
        });
        return;
      }
    }
  }

  var leadsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.LEADS);
  if (leadsSheet) {
    var leads = readSheetAsObjects_(leadsSheet);
    for (var j = 0; j < leads.length; j++) {
      if (normalizeWa_(leads[j].wa_number) === wa) {
        updateRowByHeaderMap_(leadsSheet, 'id', leads[j].id, {
          broadcast_count: Number(leads[j].broadcast_count || 0) + 1,
          last_broadcast_at: now,
          updated_at: now
        });
        return;
      }
    }
  }
}

function handleRecordManualBroadcast_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var waCheck = validateIndonesianMobile_(data.waNumber || '');
    if (!waCheck.valid) throw new Error(waCheck.error);
    var now = nowIso_();
    incrementBroadcastCountForWa_(ss, waCheck.normalized, now);
    logActivity_(
      ss,
      session,
      'BROADCAST',
      'BROADCAST',
      waCheck.normalized,
      String(data.name || waCheck.normalized),
      'Pengiriman pesan manual via WhatsApp ke ' + String(data.name || waCheck.normalized) + ' (' + waCheck.normalized + ').',
      'Hitungan kirim pesan kontak +1',
      null,
      { waNumber: waCheck.normalized, audience: data.audience || '' }
    );
    return { ok: true };
  });
}

function handleSendWhatsApp_(data, session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));
  var waCheck = validateIndonesianMobile_(data.targetWa || '');
  var message = String(data.message || '').trim();
  var mediaUrl = String(data.mediaUrl || '').trim();
  var mediaBase64 = String(data.mediaBase64 || '').trim();
  var mediaFilename = String(data.mediaFilename || '').trim();
  var mediaMimetype = String(data.mediaMimetype || '').trim();
  var emailTo = String(data.emailTo || '').trim();

  if (!waCheck.valid) {
    throw new Error(waCheck.error);
  }
  if (!message && !mediaBase64 && !mediaUrl) {
    throw new Error('Isi pesan atau lampiran file wajib diisi.');
  }
  var target = waCheck.normalized;
  var sendResult = dispatchWhatsAppViaGateway_(settingsMap, target, message, mediaUrl, {
    base64: mediaBase64,
    filename: mediaFilename,
    mimetype: mediaMimetype
  });

  if (emailTo && emailTo.indexOf('@') !== -1) {
    try {
      MailApp.sendEmail({
        to: emailTo,
        subject: String(data.emailSubject || 'Informasi Pesanan — Tarbiyah Printing'),
        body: message + (mediaUrl ? '\n\nLampiran: ' + mediaUrl : '')
      });
    } catch (mailErr) {}
  }

  if (sendResult.ok) {
    withLock_(function () {
      if (data.invoiceId) {
        updateRowByHeaderMap_(ss.getSheetByName(TP_CONFIG.SHEETS.INVOICES), 'id', String(data.invoiceId), {
          sent_status: 'TERKIRIM_WA_APP',
          sent_at: nowIso_()
        });
      }
      if (data.isBroadcast) {
        incrementBroadcastCountForWa_(ss, target, nowIso_());
      }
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

  if (recipients.length === 0) throw new Error('Daftar penerima pesan massal kosong.');

  var successCount = 0;
  var failedCount = 0;
  var details = [];
  var succeededWas = [];

  for (var i = 0; i < recipients.length; i++) {
    var r = recipients[i];
    var wa = normalizeWa_(r.waNumber || '');
    var msg = String(r.message || '').trim();
    var res = dispatchWhatsAppViaGateway_(settingsMap, wa, msg, String(r.mediaUrl || ''));
    if (res.ok) {
      successCount++;
      succeededWas.push(wa);
    } else {
      failedCount++;
    }
    details.push({ waNumber: wa, name: r.name || '', ok: res.ok, info: res.info || res.error || '' });
    if (i < recipients.length - 1) {
      Utilities.sleep(delayMs);
    }
  }

  withLock_(function () {
    var now = nowIso_();
    for (var s = 0; s < succeededWas.length; s++) {
      incrementBroadcastCountForWa_(ss, succeededWas[s], now);
    }

    var logsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.BROADCAST_LOGS);
    appendRowByHeaderMap_(logsSheet, {
      id: 'BC-' + Utilities.getUuid().slice(0, 6).toUpperCase(),
      audience: audience,
      target_count: recipients.length,
      success_count: successCount,
      failed_count: failedCount,
      template_preview: String(data.templatePreview || '').slice(0, 240),
      sent_by: session.name,
      sent_at: now
    });

    addNotification_(
      ss,
      'BROADCAST',
      'Kirim Pesan Massal ' + (audience === 'CUSTOMER' ? 'Pelanggan' : 'Calon Pelanggan') + ' Selesai',
      'Berhasil: ' + successCount + ', Gagal: ' + failedCount + ' dari ' + recipients.length + ' kontak.',
      ''
    );

    logActivity_(
      ss,
      session,
      'BROADCAST',
      'BROADCAST',
      'BC-' + now,
      audience === 'CUSTOMER' ? 'Pesan Massal Pelanggan' : 'Pesan Massal Calon Pelanggan',
      'Mengirim pesan massal ke ' + recipients.length + ' kontak (' + successCount + ' berhasil, ' + failedCount + ' gagal).',
      'Hitungan terkirim diperbarui untuk ' + succeededWas.length + ' nomor WA.',
      null,
      { audience: audience, targetCount: recipients.length, successCount: successCount, failedCount: failedCount }
    );
  });

  return {
    ok: true,
    successCount: successCount,
    failedCount: failedCount,
    details: details
  };
}

function sendNewOrderWhatsAppNotifications_(settingsMap, orderRow, items) {
  var provider = String(settingsMap.wa_gateway_provider || 'none').toLowerCase();
  var url = String(settingsMap.wa_gateway_url || '').trim();
  var token = String(settingsMap.wa_gateway_token || '').trim();
  var deviceKey = String(settingsMap.wa_device_key || '').trim();
  var isWapiReady = provider === 'wapisender' && Boolean(token && deviceKey);
  var isOtherReady = provider !== 'none' && provider !== 'wapisender' && Boolean(url && token);
  if (!isWapiReady && !isOtherReady) {
    return { gatewayConfigured: false, customerSent: false, adminSent: false };
  }

  var brand = settingsMap.business_name || 'Tarbiyah Printing';
  var itemLines = items.map(function (it, idx) {
    var discNote = formatDiscountText_(it.discountType, it.discountValue, it.discountAmount);
    var szText = it.sizeSpec && it.sizeSpec !== '-' ? (' (' + it.sizeSpec + ')') : '';
    var addonText = Array.isArray(it.addons) && it.addons.length > 0
      ? (' [' + it.addons.map(function (a) { return '+ ' + a.name + ' ' + a.qty + ' ' + a.unit + ' = Rp ' + formatNumberId_(a.subtotal); }).join(', ') + ']')
      : '';
    return (idx + 1) + '. ' + it.productName + szText + ' — ' + it.qty + ' ' + it.unit + ' × Rp ' + formatNumberId_(it.unitPrice) + addonText + (discNote ? ' [' + discNote + ']' : '') + ' = Rp ' + formatNumberId_(it.subtotal);
  }).join('\n');
  var orderDiscNote = formatDiscountText_(orderRow.discount_type, orderRow.discount_value, orderRow.discount);
  var custRecipient = formatCustomerSalutation_(orderRow.customer_name, orderRow.customer_gender);

  var customerMsg = [
    "Assalamu'alaikum *" + custRecipient + '*,',
    'Terima kasih, pesanan Anda di *' + brand + '* telah kami terima dan masuk tahap *Progres*.',
    '',
    'Kode Pesanan: *' + orderRow.order_code + '*',
    itemLines,
    orderDiscNote ? ('Diskon/Potongan Total: ' + orderDiscNote) : '',
    'Estimasi Total: *Rp ' + formatNumberId_(orderRow.grand_total) + '*',
    '',
    'Untuk berkas desain, silakan kirim langsung melalui chat WhatsApp ini agar tim kami segera memprosesnya. Terima kasih.'
  ].filter(Boolean).join('\n');

  var adminMsg = [
    '*PESANAN BARU MASUK — ' + brand + '*',
    'Kode: *' + orderRow.order_code + '* (' + (orderRow.source === 'WEB' ? 'Pesan Mandiri' : 'Input Admin') + ')',
    'Pelanggan: ' + orderRow.customer_name + ' (' + orderRow.customer_wa + ')',
    itemLines,
    orderDiscNote ? ('Diskon/Potongan Total: ' + orderDiscNote) : '',
    'Estimasi Total: *Rp ' + formatNumberId_(orderRow.grand_total) + '* (Progres)',
    orderRow.notes ? ('Catatan: ' + orderRow.notes) : ''
  ].filter(Boolean).join('\n');

  var custRes = dispatchWhatsAppViaGateway_(settingsMap, orderRow.customer_wa, customerMsg, '');
  var adminWa = normalizeWa_(settingsMap.whatsapp_admin || '');
  var adminSent = false;
  if (adminWa && adminWa !== orderRow.customer_wa) {
    var admRes = dispatchWhatsAppViaGateway_(settingsMap, adminWa, adminMsg, '');
    adminSent = Boolean(admRes.ok);
  }
  return { gatewayConfigured: true, customerSent: Boolean(custRes.ok), adminSent: adminSent };
}

function validateGatewayBaseUrl_(rawUrl) {
  var cleaned = String(rawUrl || '').trim();
  if (!cleaned) return '';
  if (!/^https:\/\/[a-zA-Z0-9.-]+(:\d+)?(\/[^\s]*)?$/.test(cleaned)) {
    throw new Error('URL Gateway wajib menggunakan protokol HTTPS yang valid.');
  }
  var hostMatch = cleaned.match(/^https:\/\/([^\/:]+)/i);
  var host = hostMatch ? hostMatch[1].toLowerCase() : '';
  if (
    !host ||
    host === 'localhost' ||
    host.indexOf('127.') === 0 ||
    host.indexOf('10.') === 0 ||
    host.indexOf('192.168.') === 0 ||
    host.indexOf('169.254.') === 0 ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host.indexOf('[') === 0
  ) {
    throw new Error('Host URL Gateway tidak diizinkan.');
  }
  return cleaned.replace(/\/+$/, '');
}

function normalizeWapiBaseUrl_(rawUrl) {
  var cleaned = String(rawUrl || '').trim();
  if (!cleaned) return 'https://wapisender.id/api';
  cleaned = validateGatewayBaseUrl_(cleaned);
  cleaned = cleaned.replace(/\/message\/(send|media)$/i, '');
  if (!/\/api$/i.test(cleaned)) {
    cleaned = cleaned + '/api';
  }
  return cleaned;
}

function resolveWapiConfig_(settingsMap, overrides) {
  var ov = overrides || {};
  var baseUrl = normalizeWapiBaseUrl_(ov.waGatewayUrl || settingsMap.wa_gateway_url || 'https://wapisender.id/api');
  var apiKey = String(ov.waGatewayToken !== undefined ? ov.waGatewayToken : (settingsMap.wa_gateway_token || '')).trim();
  var deviceKey = String(ov.waDeviceKey !== undefined ? ov.waDeviceKey : (settingsMap.wa_device_key || '')).trim();
  return { baseUrl: baseUrl, apiKey: apiKey, deviceKey: deviceKey };
}

function callWapiApi_(baseUrl, path, bodyObj) {
  var endpoint = normalizeWapiBaseUrl_(baseUrl) + path;
  var resp = UrlFetchApp.fetch(endpoint, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(bodyObj || {}),
    muteHttpExceptions: true
  });
  var code = resp.getResponseCode();
  var rawText = resp.getContentText() || '{}';
  var parsed = safeJsonParse_(rawText, null);
  var isLogicalOk = code >= 200 && code < 300 && (parsed ? parsed.status !== false : true);
  return {
    ok: isLogicalOk,
    statusCode: code,
    parsed: parsed,
    rawText: rawText.slice(0, 400),
    message: (parsed && parsed.message) ? String(parsed.message) : (isLogicalOk ? 'Berhasil' : ('WapiSender HTTP ' + code))
  };
}

function dispatchWhatsAppViaGateway_(settingsMap, targetWa, message, mediaUrl, mediaOpts) {
  var provider = String(settingsMap.wa_gateway_provider || 'none').toLowerCase();
  var url = String(settingsMap.wa_gateway_url || '').trim();
  var token = String(settingsMap.wa_gateway_token || '').trim();
  var deviceKey = String(settingsMap.wa_device_key || '').trim();
  var mOpts = mediaOpts || {};

  if (provider === 'none') {
    return {
      ok: false,
      gatewayNotConfigured: true,
      error: 'Pengiriman otomatis WhatsApp belum diaktifkan. Aktifkan WapiSender di menu Pengaturan.'
    };
  }

  try {
    if (provider === 'wapisender') {
      if (!token || !deviceKey) {
        return {
          ok: false,
          gatewayNotConfigured: true,
          error: 'API Key atau Device Key WapiSender belum diisi di menu Pengaturan.'
        };
      }
      var baseUrl = normalizeWapiBaseUrl_(url || 'https://wapisender.id/api');
      var hasBase64 = Boolean(mOpts.base64 && String(mOpts.base64).trim());
      var hasMediaUrl = Boolean(mediaUrl && String(mediaUrl).trim());
      var wapiRes;

      if (hasBase64) {
        var rawB64 = String(mOpts.base64).trim();
        var cleanB64 = rawB64.indexOf(',') !== -1 ? rawB64.split(',')[1] : rawB64;
        var detectedMime = String(mOpts.mimetype || '');
        if (!detectedMime && rawB64.indexOf('data:') === 0) {
          var mm = rawB64.match(/^data:([^;]+);base64,/);
          if (mm) detectedMime = mm[1];
        }
        wapiRes = callWapiApi_(baseUrl, '/message/media', {
          api_key: token,
          device_key: deviceKey,
          to: targetWa,
          caption: message,
          filename: String(mOpts.filename || 'nota-tarbiyah-printing.png'),
          mimetype: detectedMime || 'image/png',
          media_data: cleanB64
        });
      } else if (hasMediaUrl) {
        wapiRes = callWapiApi_(baseUrl, '/message/media', {
          api_key: token,
          device_key: deviceKey,
          to: targetWa,
          caption: message,
          file_url: mediaUrl
        });
      } else {
        wapiRes = callWapiApi_(baseUrl, '/message/send', {
          api_key: token,
          device_key: deviceKey,
          to: targetWa,
          message: message,
          is_priority: true
        });
      }

      var wData = (wapiRes.parsed && wapiRes.parsed.data) ? wapiRes.parsed.data : {};
      return {
        ok: wapiRes.ok,
        statusCode: wapiRes.statusCode,
        messageId: wData.message_id || '',
        waStatus: wData.wa_status || '',
        info: wapiRes.message,
        error: wapiRes.ok ? '' : wapiRes.message
      };
    }

    if (!url || !token) {
      return {
        ok: false,
        gatewayNotConfigured: true,
        error: 'URL Gateway atau API Token belum dikonfigurasi. Gunakan tombol WhatsApp manual.'
      };
    }

    var safeUrl = validateGatewayBaseUrl_(url);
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

    var resp = UrlFetchApp.fetch(safeUrl, options);
    var code = resp.getResponseCode();
    var text = resp.getContentText();
    return {
      ok: code >= 200 && code < 300,
      statusCode: code,
      info: text.slice(0, 300),
      error: code >= 200 && code < 300 ? '' : ('Gateway merespons HTTP ' + code)
    };
  } catch (err) {
    return { ok: false, error: 'Gagal menghubungi layanan WA: ' + err.message };
  }
}

/* ========================================================================== *
 * 7B. WAPISENDER DEVICE MANAGEMENT, VALIDATION & WEBHOOK HANDLER
 * ========================================================================== */

function isWapiDeviceConnectedRaw_(dev) {
  if (!dev || typeof dev !== 'object') return false;
  if (
    dev.is_connected === true ||
    dev.connected === true ||
    dev.online === true ||
    dev.authenticated === true ||
    dev.logged_in === true
  ) {
    return true;
  }
  var candidates = [
    dev.status,
    dev.connection_status,
    dev.wa_status,
    dev.whatsapp_status,
    dev.state,
    dev.live_status,
    dev.device_status
  ];
  for (var i = 0; i < candidates.length; i++) {
    var st = String(candidates[i] || '').toLowerCase().trim();
    if (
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
    ) {
      return true;
    }
  }
  return false;
}

function handleWapiDeviceStatus_(data, session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));
  var isSuper = Boolean(session && session.user && session.user.role === 'SUPER_ADMIN');
  var cfg = resolveWapiConfig_(settingsMap, isSuper ? data : null);
  if (!cfg.apiKey) {
    throw new Error(
      isSuper
        ? 'API Key WapiSender wajib diisi terlebih dahulu.'
        : 'Koneksi WhatsApp belum diaktifkan oleh Super Admin.'
    );
  }

  var profileRes = isSuper
    ? callWapiApi_(cfg.baseUrl, '/me', { api_key: cfg.apiKey })
    : { ok: false, message: '', parsed: null };
  var deviceRes = cfg.deviceKey
    ? callWapiApi_(cfg.baseUrl, '/device/info', { api_key: cfg.apiKey, device_key: cfg.deviceKey })
    : {
        ok: false,
        message: isSuper ? 'Device Key belum diisi.' : 'Koneksi WhatsApp belum diaktifkan oleh Super Admin.',
        parsed: null
      };

  var rawDevice = (deviceRes.ok && deviceRes.parsed && deviceRes.parsed.data) ? deviceRes.parsed.data : null;
  var liveConnected = isWapiDeviceConnectedRaw_(rawDevice);

  // Jika /device/info masih menampilkan status 'disconnected' (sering terjadi sesaat setelah Pairing Code),
  // lakukan probe read-only ringan ke /device/groups (tidak mengirim pesan & tidak membuat sesi QR baru)
  if (!liveConnected && cfg.deviceKey) {
    try {
      var groupsProbe = callWapiApi_(cfg.baseUrl, '/device/groups', {
        api_key: cfg.apiKey,
        device_key: cfg.deviceKey
      });
      if (groupsProbe.ok) {
        liveConnected = true;
      } else if (groupsProbe.statusCode === 404) {
        var channelsProbe = callWapiApi_(cfg.baseUrl, '/device/channels', {
          api_key: cfg.apiKey,
          device_key: cfg.deviceKey
        });
        if (channelsProbe.ok) liveConnected = true;
      }
    } catch (probeErr) {
      // Abaikan jika probe gagal, tetap gunakan status dari /device/info
    }
  }

  var safeDevice = null;
  if (rawDevice || liveConnected) {
    var baseDev = rawDevice || { unique_id: cfg.deviceKey, name: 'WhatsApp Bisnis', phone: '', status: 'connected' };
    var normalizedStatus = liveConnected ? 'connected' : String(baseDev.status || 'disconnected');
    if (isSuper) {
      safeDevice = Object.assign({}, baseDev, {
        status: normalizedStatus,
        is_connected: liveConnected
      });
    } else {
      safeDevice = {
        unique_id: baseDev.unique_id || '',
        name: baseDev.name || 'WhatsApp Bisnis',
        phone: baseDev.phone || '',
        status: normalizedStatus,
        is_connected: liveConnected
      };
    }
  }

  return {
    ok: profileRes.ok || deviceRes.ok || liveConnected,
    profile: (isSuper && profileRes.ok && profileRes.parsed && profileRes.parsed.data) ? profileRes.parsed.data : null,
    profileError: isSuper ? (profileRes.ok ? '' : profileRes.message) : '',
    device: safeDevice,
    deviceError: (deviceRes.ok || liveConnected)
      ? ''
      : (isSuper ? deviceRes.message : 'Status koneksi WhatsApp belum tersambung.')
  };
}

function isWaQrTokenString_(s) {
  if (typeof s !== 'string') return false;
  var t = s.trim();
  if (t.length < 20 || t.length > 1500) return false;
  if (/^https?:\/\//i.test(t) || t.indexOf('data:') === 0) return false;
  return (t.indexOf('2@') === 0 || t.indexOf('1@') === 0) && t.split(',').length >= 3;
}

function findRawWaQrToken_(obj, depth) {
  if (!obj || depth > 4) return '';
  if (typeof obj === 'string') {
    var trimmed = obj.trim();
    if (isWaQrTokenString_(trimmed)) return trimmed;
    var embedded = trimmed.match(/([12]@[A-Za-z0-9+\/=_\-]+,[A-Za-z0-9+\/=_\-]+,[A-Za-z0-9+\/=_\-]+(?:,[A-Za-z0-9+\/=_\-]+)*)/);
    if (embedded && embedded[1]) return embedded[1];
    return '';
  }
  if (typeof obj !== 'object') return '';
  if (Array.isArray(obj)) {
    for (var i = 0; i < obj.length; i++) {
      var foundArr = findRawWaQrToken_(obj[i], depth + 1);
      if (foundArr) return foundArr;
    }
    return '';
  }
  var keys = Object.keys(obj);
  for (var k = 0; k < keys.length; k++) {
    var foundObj = findRawWaQrToken_(obj[keys[k]], depth + 1);
    if (foundObj) return foundObj;
  }
  return '';
}

function resolveQrCandidateFromObject_(obj) {
  if (!obj) return { value: '', isRawText: false };
  if (typeof obj === 'string') {
    var trimmed = obj.trim();
    return { value: trimmed, isRawText: isWaQrTokenString_(trimmed) };
  }
  if (typeof obj !== 'object') return { value: '', isRawText: false };

  // Prioritas 0: cari token QR mentah WhatsApp (2@... / 1@...) di seluruh field objek
  var rawWaToken = findRawWaQrToken_(obj, 0);
  if (rawWaToken) {
    return { value: rawWaToken, isRawText: true };
  }

  // Prioritas 1: field teks QR mentah (paling tajam jika dirender langsung di browser)
  var rawTextKeys = ['qr_raw', 'raw_qr', 'qr_string', 'qrString', 'qr_text', 'qrText', 'raw', 'string', 'code', 'qr', 'qr_code', 'qrCode', 'qrcode'];
  for (var i = 0; i < rawTextKeys.length; i++) {
    var v = obj[rawTextKeys[i]];
    if (typeof v === 'string') {
      var s = v.trim();
      if (
        s &&
        s.indexOf('data:') !== 0 &&
        s.indexOf('/') !== 0 &&
        !/^https?:\/\//i.test(s) &&
        s.indexOf('<svg') !== 0 &&
        s.indexOf('iVBORw0KGgo') !== 0 &&
        s.indexOf('/9j/') !== 0 &&
        s.indexOf('PHN2Zy') !== 0 &&
        s.length < 1500
      ) {
        return { value: s, isRawText: true };
      }
    }
  }

  // Prioritas 2: data URI, base64 gambar, SVG, atau URL gambar QR
  var allKeys = [
    'qr_image', 'qrImage', 'qr_code', 'qrCode', 'qrcode', 'qr',
    'qr_url', 'qrUrl', 'qr_link', 'qrLink', 'image', 'image_url', 'imageUrl',
    'base64', 'code', 'url', 'link'
  ];
  for (var j = 0; j < allKeys.length; j++) {
    var val = obj[allKeys[j]];
    if (typeof val === 'string' && val.trim()) {
      return { value: val.trim(), isRawText: false };
    }
    if (val && typeof val === 'object') {
      var nested = resolveQrCandidateFromObject_(val);
      if (nested.value) return nested;
    }
  }
  return { value: '', isRawText: false };
}

function isInternalHost_(host) {
  var h = String(host || '').toLowerCase().trim();
  if (!h) return false;
  return (
    h === 'localhost' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.indexOf('127.') === 0 ||
    h.indexOf('10.') === 0 ||
    h.indexOf('192.168.') === 0 ||
    h.indexOf('169.254.') === 0 ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
  );
}

function tryExtractQrFromHttpResponse_(imgResp, sourceUrl, cfg) {
  var imgCode = imgResp.getResponseCode();
  var blob = imgResp.getBlob();
  var contentType = String(blob.getContentType() || '').toLowerCase();
  var cleanMime = contentType.split(';')[0].trim();

  if (imgCode < 200 || imgCode >= 300) {
    return { ok: false, httpStatus: imgCode, contentType: cleanMime };
  }

  var bytes = blob.getBytes();
  var isPng = bytes.length > 8 && (bytes[0] & 255) === 137 && (bytes[1] & 255) === 80 && (bytes[2] & 255) === 78 && (bytes[3] & 255) === 71;
  var isJpg = bytes.length > 4 && (bytes[0] & 255) === 255 && (bytes[1] & 255) === 216;
  var isGif = bytes.length > 6 && (bytes[0] & 255) === 71 && (bytes[1] & 255) === 73 && (bytes[2] & 255) === 70;
  var isWebp = bytes.length > 12 && (bytes[0] & 255) === 82 && (bytes[1] & 255) === 73 && (bytes[2] & 255) === 70 && (bytes[3] & 255) === 70;

  if (isPng || isJpg || isGif || isWebp || (cleanMime.indexOf('image/') === 0 && cleanMime !== 'image/svg+xml' && bytes.length > 100)) {
    var finalMime = isPng
      ? 'image/png'
      : (isJpg ? 'image/jpeg' : (isGif ? 'image/gif' : (isWebp ? 'image/webp' : (cleanMime || 'image/png'))));
    return {
      ok: true,
      code: 'data:' + finalMime + ';base64,' + Utilities.base64Encode(bytes),
      qrType: 'image'
    };
  }

  var textBody = String(imgResp.getContentText() || '').trim();
  if (textBody.indexOf('<svg') === 0 || textBody.indexOf('<?xml') === 0) {
    return {
      ok: true,
      code: 'data:image/svg+xml;base64,' + Utilities.base64Encode(Utilities.newBlob(textBody, 'image/svg+xml').getBytes()),
      qrType: 'image'
    };
  }

  var inlineDataImg = textBody.match(/data:image\/(?:png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+\/=\r\n]+/i);
  if (inlineDataImg && inlineDataImg[0]) {
    var compactUri = inlineDataImg[0].replace(/\s+/g, '');
    return { ok: true, code: compactUri, qrType: 'image' };
  }

  var embeddedToken = findRawWaQrToken_(textBody, 0);
  if (embeddedToken) {
    return { ok: true, code: embeddedToken, qrType: 'text' };
  }

  var nestedJson = safeJsonParse_(textBody, null);
  if (nestedJson) {
    var innerCand = resolveQrCandidateFromObject_(nestedJson.data || nestedJson);
    if (innerCand.value && innerCand.value !== sourceUrl) {
      var innerNorm = normalizeWapiQrPayload_(innerCand.value, innerCand.isRawText, cfg);
      if (innerNorm.code) {
        return { ok: true, code: innerNorm.code, qrType: innerNorm.qrType };
      }
    }
  }

  return { ok: false, httpStatus: imgCode, contentType: cleanMime || 'unknown' };
}

function normalizeWapiQrPayload_(rawValue, isRawText, cfg) {
  var val = String(rawValue || '').trim().replace(/\\\//g, '/');
  if (!val) return { code: '', qrType: 'text', qrDebug: null };

  if (isRawText) {
    return { code: val, qrType: 'text', qrDebug: null };
  }

  // Raw inline SVG XML
  if (val.indexOf('<svg') === 0 || val.indexOf('<?xml') === 0) {
    var svgB64 = Utilities.base64Encode(Utilities.newBlob(val, 'image/svg+xml').getBytes());
    return { code: 'data:image/svg+xml;base64,' + svgB64, qrType: 'image', qrDebug: null };
  }

  // Raw base64 gambar tanpa prefix data:image/...
  var compactNoSpace = val.replace(/\s+/g, '');
  if (compactNoSpace.indexOf('iVBORw0KGgo') === 0) {
    return { code: 'data:image/png;base64,' + compactNoSpace, qrType: 'image', qrDebug: null };
  }
  if (compactNoSpace.indexOf('/9j/') === 0) {
    return { code: 'data:image/jpeg;base64,' + compactNoSpace, qrType: 'image', qrDebug: null };
  }
  if (compactNoSpace.indexOf('PHN2Zy') === 0 || compactNoSpace.indexOf('PD94bWw') === 0) {
    return { code: 'data:image/svg+xml;base64,' + compactNoSpace, qrType: 'image', qrDebug: null };
  }
  if (compactNoSpace.indexOf('R0lGOD') === 0) {
    return { code: 'data:image/gif;base64,' + compactNoSpace, qrType: 'image', qrDebug: null };
  }
  if (compactNoSpace.indexOf('UklGR') === 0) {
    return { code: 'data:image/webp;base64,' + compactNoSpace, qrType: 'image', qrDebug: null };
  }

  // Data URI gambar
  if (val.indexOf('data:image/') === 0) {
    var commaIdx = val.indexOf(',');
    if (commaIdx !== -1) {
      var header = val.slice(0, commaIdx);
      var body = val.slice(commaIdx + 1).trim();
      // Beberapa gateway secara tidak sengaja menempelkan teks QR mentah setelah prefix base64
      if (body.indexOf('2@') === 0 || body.indexOf('1@') === 0) {
        return { code: body, qrType: 'text', qrDebug: null };
      }
      if (header.toLowerCase().indexOf('svg+xml') !== -1 && header.toLowerCase().indexOf(';base64') === -1) {
        var decodedSvg = body.indexOf('<svg') === 0 ? body : decodeURIComponent(body);
        var encodedSvg = Utilities.base64Encode(Utilities.newBlob(decodedSvg, 'image/svg+xml').getBytes());
        return { code: 'data:image/svg+xml;base64,' + encodedSvg, qrType: 'image', qrDebug: null };
      }
      var cleanBody = body.replace(/\s+/g, '');
      return { code: header + ',' + cleanBody, qrType: 'image', qrDebug: null };
    }
    return { code: val, qrType: 'image', qrDebug: null };
  }

  var baseOriginMatch = cfg && cfg.baseUrl ? String(cfg.baseUrl).match(/^(https?:\/\/[^\/]+)/i) : null;
  var baseOrigin = (baseOriginMatch && baseOriginMatch[1]) ? baseOriginMatch[1] : 'https://wapisender.id';

  // Path relatif dari host WapiSender (misal /storage/qr/xxx.png atau /statics/qrcode/xxx.png)
  if (val.indexOf('/') === 0) {
    val = baseOrigin + val;
  }

  // URL HTTP/HTTPS: ekstrak query ?data=... jika generator QR, atau ambil gambarnya server-side via UrlFetchApp
  if (/^https?:\/\//i.test(val)) {
    var dataParamMatch = val.match(/[?&](?:data|chl|qr|text)=([^&#]+)/i);
    if (dataParamMatch && dataParamMatch[1]) {
      try {
        var extracted = decodeURIComponent(dataParamMatch[1].replace(/\+/g, ' '));
        if (extracted && extracted.length < 1500 && !/^https?:\/\//i.test(extracted)) {
          return { code: extracted, qrType: 'text', qrDebug: null };
        }
      } catch (e) {
        // Lanjut ambil langsung lewat UrlFetchApp
      }
    }

    var urlParts = val.match(/^(https?):\/\/([^\/:?#]+)(?::\d+)?(\/[^?#]*)?/i);
    var urlHost = urlParts ? urlParts[2] : '';
    var urlPath = (urlParts && urlParts[3]) ? urlParts[3] : '/';
    var isInternal = isInternalHost_(urlHost);

    var candidateUrls = [];
    if (isInternal) {
      // Beberapa engine Go-WhatsApp mengembalikan http://localhost:xxxx/statics/qrcode/...
      // Coba akses path yang sama melalui host publik WapiSender
      candidateUrls.push(baseOrigin + urlPath);
      if (urlPath.indexOf('/api/') !== 0) {
        candidateUrls.push(baseOrigin + '/api' + urlPath);
      }
    } else {
      candidateUrls.push(val);
      if (/^http:\/\//i.test(val)) {
        candidateUrls.push(val.replace(/^http:\/\//i, 'https://'));
      }
    }

    var lastStatus = 0;
    var lastMime = '';
    var lastErr = '';

    for (var uIdx = 0; uIdx < candidateUrls.length; uIdx++) {
      var targetUrl = candidateUrls[uIdx];
      var headerVariants = [
        {
          Accept: 'image/png,image/webp,image/svg+xml,image/*;q=0.9,*/*;q=0.8',
          Referer: baseOrigin + '/'
        }
      ];
      if (cfg && cfg.apiKey) {
        headerVariants.push({
          Accept: 'image/png,image/webp,image/svg+xml,image/*;q=0.9,*/*;q=0.8',
          Authorization: 'Bearer ' + cfg.apiKey,
          'X-API-Key': cfg.apiKey
        });
      }

      for (var hIdx = 0; hIdx < headerVariants.length; hIdx++) {
        try {
          var imgResp = UrlFetchApp.fetch(targetUrl, {
            method: 'get',
            headers: headerVariants[hIdx],
            followRedirects: true,
            muteHttpExceptions: true
          });
          var extractedImg = tryExtractQrFromHttpResponse_(imgResp, targetUrl, cfg);
          if (extractedImg.ok) {
            return { code: extractedImg.code, qrType: extractedImg.qrType, qrDebug: null };
          }
          lastStatus = extractedImg.httpStatus || lastStatus;
          lastMime = extractedImg.contentType || lastMime;
        } catch (fetchErr) {
          lastErr = String(fetchErr && fetchErr.message ? fetchErr.message : fetchErr).slice(0, 120);
        }
      }
    }

    return {
      code: isInternal ? '' : val,
      qrType: 'image',
      qrDebug: {
        host: urlHost,
        path: urlPath.slice(0, 80),
        isInternalUrl: isInternal,
        httpStatus: lastStatus,
        contentType: lastMime,
        fetchError: lastErr
      }
    };
  }

  return { code: val, qrType: 'text', qrDebug: null };
}

function handleWapiConnectQr_(data, session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));
  var isSuper = Boolean(session && session.user && session.user.role === 'SUPER_ADMIN');
  var cfg = resolveWapiConfig_(settingsMap, isSuper ? data : null);
  if (!cfg.apiKey || !cfg.deviceKey) {
    throw new Error(
      isSuper
        ? 'Isi API Key dan Device Key WapiSender terlebih dahulu.'
        : 'Koneksi WhatsApp belum diaktifkan oleh Super Admin.'
    );
  }
  var res = callWapiApi_(cfg.baseUrl, '/device/connect', {
    api_key: cfg.apiKey,
    device_key: cfg.deviceKey
  });
  var resMsgLower = String(res.message || '').toLowerCase();
  if (
    resMsgLower.indexOf('already connected') !== -1 ||
    resMsgLower.indexOf('sudah terhubung') !== -1 ||
    resMsgLower.indexOf('already logged in') !== -1 ||
    resMsgLower.indexOf('device is connected') !== -1
  ) {
    return {
      ok: true,
      code: '',
      qrType: 'text',
      alreadyConnected: true,
      duration: 0,
      message: 'Perangkat WhatsApp sudah terhubung dan aktif.'
    };
  }
  if (!res.ok) {
    throw new Error(
      isSuper
        ? (res.message || 'Gagal meminta QR Code WapiSender.')
        : 'QR Code sedang tidak tersedia saat ini. Silakan coba lagi atau gunakan Pairing Code.'
    );
  }
  var parsed = res.parsed || {};
  var rawData = parsed ? parsed.data : null;
  var d = (rawData && typeof rawData === 'object') ? rawData : {};
  var alreadyConnected = isWapiDeviceConnectedRaw_(d) || isWapiDeviceConnectedRaw_(parsed);

  // Prioritaskan pencarian token QR mentah WhatsApp (2@... / 1@...) di seluruh payload
  var rawWaToken = findRawWaQrToken_(parsed, 0);
  var cand = rawWaToken
    ? { value: rawWaToken, isRawText: true }
    : (typeof rawData === 'string' && rawData.trim())
      ? { value: rawData.trim(), isRawText: isWaQrTokenString_(rawData.trim()) }
      : resolveQrCandidateFromObject_(d);
  if (!cand.value) {
    cand = resolveQrCandidateFromObject_(parsed);
  }
  var normalizedQr = normalizeWapiQrPayload_(cand.value, cand.isRawText, cfg);

  var rawDuration = Number(d.duration || d.qr_duration || d.timeout || parsed.duration || 0);
  var durationMs = rawDuration > 0
    ? (rawDuration <= 300 ? rawDuration * 1000 : rawDuration)
    : 30000;

  var safeDebug = null;
  if (isSuper && (normalizedQr.qrDebug || !normalizedQr.code)) {
    safeDebug = Object.assign({}, normalizedQr.qrDebug || {}, {
      dataKeys: Object.keys(d || {}).slice(0, 12)
    });
  }

  return {
    ok: true,
    code: normalizedQr.code,
    qrType: normalizedQr.qrType,
    alreadyConnected: alreadyConnected,
    duration: durationMs,
    qrDebug: safeDebug,
    message: isSuper
      ? (res.message || (alreadyConnected ? 'Perangkat sudah terhubung ke WhatsApp.' : 'QR Code siap dipindai.'))
      : (alreadyConnected ? 'Perangkat sudah terhubung ke WhatsApp.' : 'QR Code siap dipindai.')
  };
}

function handleWapiPairCode_(data, session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));
  var isSuper = Boolean(session && session.user && session.user.role === 'SUPER_ADMIN');
  var cfg = resolveWapiConfig_(settingsMap, isSuper ? data : null);
  if (!cfg.apiKey || !cfg.deviceKey) {
    throw new Error(
      isSuper
        ? 'Isi API Key dan Device Key WapiSender terlebih dahulu.'
        : 'Koneksi WhatsApp belum diaktifkan oleh Super Admin.'
    );
  }
  var phoneCheck = validateIndonesianMobile_(data.phone || '');
  if (!phoneCheck.valid) throw new Error(phoneCheck.error);

  var res = callWapiApi_(cfg.baseUrl, '/device/pair', {
    api_key: cfg.apiKey,
    device_key: cfg.deviceKey,
    phone: phoneCheck.normalized
  });
  if (!res.ok) {
    throw new Error(
      isSuper
        ? (res.message || 'Gagal meminta Pairing Code WapiSender.')
        : 'Gagal membuat Pairing Code WhatsApp. Silakan periksa nomor HP lalu coba lagi.'
    );
  }
  var d = (res.parsed && res.parsed.data) ? res.parsed.data : {};
  return {
    ok: true,
    code: String(d.code || d.pairing_code || d.pairingCode || ''),
    phone: phoneCheck.normalized,
    message: isSuper ? res.message : 'Kode Pairing berhasil dibuat.'
  };
}

function handleWapiDisconnect_(data, session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));
  var cfg = resolveWapiConfig_(settingsMap, data);
  if (!cfg.apiKey || !cfg.deviceKey) {
    throw new Error('Isi API Key dan Device Key WapiSender terlebih dahulu.');
  }
  var res = callWapiApi_(cfg.baseUrl, '/device/disconnect', {
    api_key: cfg.apiKey,
    device_key: cfg.deviceKey
  });
  if (!res.ok) throw new Error(res.message || 'Gagal memutuskan perangkat WapiSender.');
  logActivity_(
    ss,
    session,
    'SETTINGS',
    'SETTINGS',
    cfg.deviceKey,
    'Perangkat WhatsApp WapiSender',
    'Memutuskan koneksi perangkat WhatsApp (' + cfg.deviceKey + ').',
    'Status perangkat diubah menjadi disconnected.',
    null,
    null
  );
  return { ok: true, message: res.message || 'Perangkat berhasil diputuskan.' };
}

function handleWapiValidateNumbers_(data) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));
  var cfg = resolveWapiConfig_(settingsMap, data);
  if (!cfg.apiKey || !cfg.deviceKey) {
    throw new Error('Konfigurasi API Key & Device Key WapiSender belum lengkap.');
  }
  var rawList = Array.isArray(data.phones) ? data.phones : (data.phone ? [data.phone] : []);
  var cleaned = [];
  var seen = {};
  for (var i = 0; i < rawList.length && cleaned.length < 50; i++) {
    var check = validateIndonesianMobile_(rawList[i]);
    if (check.valid && !seen[check.normalized]) {
      seen[check.normalized] = true;
      cleaned.push(check.normalized);
    }
  }
  if (cleaned.length === 0) {
    throw new Error('Masukkan minimal satu nomor WhatsApp Indonesia yang valid (628...).');
  }

  var payload = {
    api_key: cfg.apiKey,
    device_key: cfg.deviceKey
  };
  if (cleaned.length === 1) {
    payload.phone = cleaned[0];
  } else {
    payload.phones = cleaned;
  }

  var res = callWapiApi_(cfg.baseUrl, '/device/validate', payload);
  if (!res.ok) throw new Error(res.message || 'Gagal memvalidasi nomor WhatsApp.');
  var d = (res.parsed && res.parsed.data) ? res.parsed.data : [];
  var list = Array.isArray(d) ? d : [d];
  return {
    ok: true,
    results: list.map(function (item) {
      return {
        phone: normalizeWa_(item.phone || cleaned[0]),
        valid: Boolean(item.valid),
        jid: String(item.jid || '')
      };
    }),
    message: res.message
  };
}

function handleWapiSendTest_(data, session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));
  var phoneCheck = validateIndonesianMobile_(data.targetWa || data.phone || '');
  if (!phoneCheck.valid) throw new Error(phoneCheck.error);
  var msg = String(data.message || '').trim() ||
    ('Halo! Ini adalah pesan uji koneksi WapiSender dari *' + (settingsMap.business_name || 'Tarbiyah Printing') + '*. Koneksi WhatsApp otomatis aktif.');

  var mergedSettings = {};
  var k = Object.keys(settingsMap);
  for (var i = 0; i < k.length; i++) mergedSettings[k[i]] = settingsMap[k[i]];
  mergedSettings.wa_gateway_provider = 'wapisender';
  if (data.waGatewayUrl) mergedSettings.wa_gateway_url = String(data.waGatewayUrl).trim();
  if (data.waGatewayToken) mergedSettings.wa_gateway_token = String(data.waGatewayToken).trim();
  if (data.waDeviceKey) mergedSettings.wa_device_key = String(data.waDeviceKey).trim();

  var res = dispatchWhatsAppViaGateway_(mergedSettings, phoneCheck.normalized, msg, '');
  if (!res.ok) throw new Error(res.error || 'Gagal mengirim pesan uji.');
  logActivity_(
    ss,
    session,
    'SETTINGS',
    'SETTINGS',
    phoneCheck.normalized,
    'Uji Kirim WapiSender',
    'Berhasil mengirim pesan uji WhatsApp ke ' + phoneCheck.normalized,
    'Message ID: ' + (res.messageId || '-'),
    null,
    null
  );
  return res;
}

function saveBase64MediaToDrive_(settingsMap, base64Input, mimeType, fileName) {
  try {
    if (!base64Input) return '';
    var rawB64 = String(base64Input).trim();
    var cleanB64 = rawB64.indexOf(',') !== -1 ? rawB64.split(',')[1] : rawB64;
    if (!cleanB64) return '';
    var safeMime = String(mimeType || 'application/octet-stream');
    var ext = 'bin';
    if (safeMime.indexOf('jpeg') !== -1 || safeMime.indexOf('jpg') !== -1) ext = 'jpg';
    else if (safeMime.indexOf('png') !== -1) ext = 'png';
    else if (safeMime.indexOf('webp') !== -1) ext = 'webp';
    else if (safeMime.indexOf('pdf') !== -1) ext = 'pdf';
    else if (safeMime.indexOf('mp4') !== -1) ext = 'mp4';
    else if (safeMime.indexOf('ogg') !== -1 || safeMime.indexOf('audio') !== -1) ext = 'ogg';
    var safeName = String(fileName || ('wa_media_' + new Date().getTime() + '.' + ext)).replace(/[\\/:*?"<>|]/g, '_');

    var folderId = extractDriveFolderId_(
      settingsMap.drive_folder_id || PropertiesService.getScriptProperties().getProperty('DRIVE_FOLDER_ID') || ''
    );
    var rootFolder = folderId ? DriveApp.getFolderById(folderId) : DriveApp.getRootFolder();
    var blob = Utilities.newBlob(Utilities.base64Decode(cleanB64), safeMime, safeName);
    var saved = rootFolder.createFile(blob);
    try {
      saved.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (e) {}
    if (safeMime.indexOf('image/') === 0) {
      return 'https://lh3.googleusercontent.com/d/' + saved.getId() + '=s1024';
    }
    return 'https://drive.google.com/file/d/' + saved.getId() + '/view';
  } catch (err) {
    return '';
  }
}

function handleWapiSenderWebhook_(payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));
  var configuredDevice = String(settingsMap.wa_device_key || '').trim();
  var incomingDevice = String(payload.device_id || payload.device_key || '').trim();

  // Tolak webhook jika device_key belum dikonfigurasi atau tidak cocok dengan perangkat terdaftar (case-insensitive)
  if (!configuredDevice || !incomingDevice || configuredDevice.toUpperCase() !== incomingDevice.toUpperCase()) {
    return { ok: false, error: 'Device ID webhook tidak cocok atau belum dikonfigurasi.' };
  }

  // Abaikan pesan grup & event keanggotaan grup
  var evType = String(payload.event || 'message').trim().toLowerCase();
  if (
    payload.is_group === true ||
    String(payload.chat_jid || '').indexOf('@g.us') !== -1 ||
    evType === 'group_participant_join' ||
    evType === 'group_participant_leave'
  ) {
    return { ok: true, ignored: true };
  }

  var rawPhone = payload.phone || String(payload.sender_jid || payload.chat_jid || '').split('@')[0];
  var phone = normalizeWa_(rawPhone || '');
  var text = String(payload.message || payload.caption || '').trim();
  var pushName = String(payload.push_name || '').trim();
  var eventId = String(payload.event_id || '').trim();
  var mimetype = String(payload.mimetype || '').trim();
  var mediaName = String(payload.filename || '').trim();
  var mediaUrl = '';

  if (evType === 'location' || evType === 'live_location') {
    var loc = payload.location || {};
    var locLabel = [loc.name || 'Lokasi', loc.address || '', (loc.latitude && loc.longitude) ? ('(' + loc.latitude + ', ' + loc.longitude + ')') : '']
      .filter(Boolean)
      .join(' — ');
    text = text || ('📍 ' + locLabel);
  } else if (evType === 'reaction') {
    text = text || ('Reaksi: ' + String(payload.reaction || payload.emoji || '👍'));
  }

  if (payload.media_data && String(payload.media_data).length > 10) {
    mediaUrl = saveBase64MediaToDrive_(settingsMap, payload.media_data, mimetype, mediaName || (evType + '_' + new Date().getTime()));
    if (!text) {
      text = evType === 'image' ? '[Gambar]' : evType === 'document' ? ('[Dokumen' + (mediaName ? ': ' + mediaName : '') + ']') : ('[' + evType.toUpperCase() + ']');
    }
  }

  var autoReplied = false;
  var replySummary = '';
  var autoReplyText = '';

  // Auto-reply opsional jika pelanggan mengetik "CEK <kode/wa>"
  if (isTruthy_(settingsMap.wa_webhook_auto_reply) && phone && /^cek(\s+|$)/i.test(text)) {
    var queryPart = text.replace(/^cek\s*/i, '').trim() || phone;
    try {
      var found = handleLookupPublicOrders_({ query: queryPart });
      var orders = (found && Array.isArray(found.orders)) ? found.orders : [];
      var brand = settingsMap.business_name || 'Tarbiyah Printing';
      var replyMsg = '';
      if (orders.length > 0) {
        var topOrders = orders.slice(0, 3);
        var lines = topOrders.map(function (o) {
          return '• *' + o.orderCode + '*\n  Status: *' + orderStatusLabel_(o.orderStatus) + '*\n  Total: *Rp ' + formatNumberId_(o.grandTotal) + '*';
        });
        replyMsg = [
          "Assalamu'alaikum *" + (pushName || 'Pelanggan') + '*,',
          'Berikut status pesanan terbaru Anda di *' + brand + '*:',
          '',
          lines.join('\n\n'),
          '',
          'Pantau detail lengkap di: https://tarbiyahprinting.web.id/#cek-pesanan'
        ].join('\n');
        replySummary = 'Auto-balas status ' + topOrders[0].orderCode;
      } else {
        replyMsg = "Assalamu'alaikum, pesanan untuk *" + queryPart + '* belum ditemukan. Pastikan kode pesanan (contoh: TP-...) atau nomor WhatsApp pemesan sudah benar.';
        replySummary = 'Auto-balas: pesanan tidak ditemukan';
      }
      var repRes = dispatchWhatsAppViaGateway_(settingsMap, phone, replyMsg, '');
      autoReplied = Boolean(repRes.ok);
      if (autoReplied) autoReplyText = replyMsg;
    } catch (autoErr) {
      replySummary = 'Gagal auto-balas: ' + autoErr.message;
    }
  }

  withLock_(function () {
    var inboxSheet = ensureSheetWithHeaders_(ss, TP_CONFIG.SHEETS.WA_INBOX, TP_HEADERS.WaInbox);
    var now = nowIso_();
    appendRowByHeaderMap_(inboxSheet, {
      id: 'WIN-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
      received_at: now,
      direction: 'IN',
      event_type: evType,
      event_id: eventId,
      device_id: incomingDevice,
      phone: phone,
      push_name: pushName,
      message: text.slice(0, 2000),
      mimetype: mimetype,
      media_url: mediaUrl,
      media_name: mediaName,
      sent_by: '',
      message_id: String(payload.message_id || ''),
      auto_replied: autoReplied ? 'true' : 'false',
      reply_summary: replySummary
    });

    if (autoReplied && autoReplyText) {
      appendRowByHeaderMap_(inboxSheet, {
        id: 'WOUT-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
        received_at: nowIso_(),
        direction: 'OUT',
        event_type: 'message',
        event_id: '',
        device_id: incomingDevice,
        phone: phone,
        push_name: pushName,
        message: autoReplyText.slice(0, 2000),
        mimetype: '',
        media_url: '',
        media_name: '',
        sent_by: 'Auto-Balas',
        message_id: '',
        auto_replied: 'false',
        reply_summary: replySummary
      });
    }

    if (phone) {
      upsertWaChatMeta_(ss, phone, {
        contactNameIfEmpty: pushName,
        reopenIfResolved: true,
        incrementUnread: 1
      });
    }
  });

  return { ok: true, autoReplied: autoReplied };
}

function ensureSheetWithHeaders_(ss, sheetName, expectedHeaders) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    sheet.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
  } else {
    var lastCol = sheet.getLastColumn();
    var headers = lastCol > 0
      ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); })
      : [];
    for (var i = 0; i < expectedHeaders.length; i++) {
      if (headers.indexOf(expectedHeaders[i]) === -1) {
        headers.push(expectedHeaders[i]);
        sheet.getRange(1, headers.length).setValue(expectedHeaders[i]);
      }
    }
  }
  return sheet;
}

function formatLiveChatRow_(r) {
  var dir = String(r.direction || 'IN').toUpperCase();
  return {
    id: String(r.id || ''),
    receivedAt: String(r.received_at || ''),
    direction: dir === 'OUT' ? 'OUT' : 'IN',
    eventType: String(r.event_type || 'message'),
    phone: normalizeWa_(r.phone || ''),
    pushName: String(r.push_name || ''),
    message: String(r.message || ''),
    mimetype: String(r.mimetype || ''),
    mediaUrl: String(r.media_url || ''),
    mediaName: String(r.media_name || ''),
    sentBy: String(r.sent_by || ''),
    messageId: String(r.message_id || ''),
    autoReplied: isTruthy_(r.auto_replied),
    replySummary: String(r.reply_summary || '')
  };
}

function formatChatMetaRow_(r) {
  var st = String(r.status || 'OPEN').toUpperCase();
  if (st !== 'PENDING' && st !== 'RESOLVED') st = 'OPEN';
  return {
    phone: normalizeWa_(r.phone || ''),
    contactName: String(r.contact_name || ''),
    status: st,
    assignedTo: String(r.assigned_to || ''),
    labels: safeJsonParse_(r.labels_json, []),
    internalNotes: String(r.internal_notes || ''),
    assignmentHistory: safeJsonParse_(r.assignment_history_json, []),
    unreadCount: Math.max(0, Number(r.unread_count || 0)),
    updatedAt: String(r.updated_at || '')
  };
}

function upsertWaChatMeta_(ss, phone, opts) {
  var metaSheet = ensureSheetWithHeaders_(ss, TP_CONFIG.SHEETS.WA_CHAT_META, TP_HEADERS.WaChatMeta);
  var rows = readSheetAsObjects_(metaSheet);
  var existing = null;
  for (var i = 0; i < rows.length; i++) {
    if (normalizeWa_(rows[i].phone) === phone) {
      existing = formatChatMetaRow_(rows[i]);
      break;
    }
  }
  var now = nowIso_();
  var o = opts || {};

  if (!existing) {
    var fresh = {
      phone: phone,
      contact_name: String(o.contactName !== undefined ? o.contactName : (o.contactNameIfEmpty || '')),
      status: String(o.status || 'OPEN').toUpperCase(),
      assigned_to: String(o.assignedTo !== undefined ? o.assignedTo : (o.assignIfEmpty || '')),
      labels_json: JSON.stringify(Array.isArray(o.labels) ? o.labels : []),
      internal_notes: String(o.internalNotes || ''),
      assignment_history_json: JSON.stringify(Array.isArray(o.assignmentHistory) ? o.assignmentHistory : []),
      unread_count: o.clearUnread ? 0 : Math.max(0, Number(o.incrementUnread || 0)),
      updated_at: now
    };
    appendRowByHeaderMap_(metaSheet, fresh);
    return formatChatMetaRow_(fresh);
  }

  var nextStatus = o.status ? String(o.status).toUpperCase() : existing.status;
  if (o.reopenIfResolved && existing.status === 'RESOLVED') {
    nextStatus = 'OPEN';
  }
  var nextAssigned = o.assignedTo !== undefined
    ? String(o.assignedTo)
    : (o.assignIfEmpty && !existing.assignedTo ? String(o.assignIfEmpty) : existing.assignedTo);
  var nextHistory = existing.assignmentHistory.slice();
  if (o.assignedTo !== undefined && nextAssigned !== existing.assignedTo) {
    nextHistory.push({
      from: existing.assignedTo || 'Belum Di-assign',
      to: nextAssigned || 'Belum Di-assign',
      by: String(o.actorName || 'Admin'),
      at: now
    });
    if (nextHistory.length > 30) nextHistory = nextHistory.slice(nextHistory.length - 30);
  }
  var nextUnread = o.clearUnread
    ? 0
    : existing.unreadCount + Math.max(0, Number(o.incrementUnread || 0));

  var updateObj = {
    contact_name: o.contactName !== undefined ? String(o.contactName) : (existing.contactName || String(o.contactNameIfEmpty || '')),
    status: nextStatus,
    assigned_to: nextAssigned,
    labels_json: JSON.stringify(Array.isArray(o.labels) ? o.labels : existing.labels),
    internal_notes: o.internalNotes !== undefined ? String(o.internalNotes) : existing.internalNotes,
    assignment_history_json: JSON.stringify(nextHistory),
    unread_count: nextUnread,
    updated_at: now
  };
  updateRowByHeaderMap_(metaSheet, 'phone', phone, updateObj);
  updateObj.phone = phone;
  return formatChatMetaRow_(updateObj);
}

function requireLiveChatAccess_(ss, session) {
  if (session && String(session.role || '').toUpperCase() === 'SUPER_ADMIN') {
    return;
  }
  var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));
  if (!isTruthy_(settingsMap.live_chat_enabled_for_admin)) {
    throw new Error('Menu Live Chat sedang dinonaktifkan oleh Super Admin.');
  }
}

function handleGetLiveChats_(data, session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  requireLiveChatAccess_(ss, session);
  var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));
  var provider = String(settingsMap.wa_gateway_provider || 'none').toLowerCase();
  var token = String(settingsMap.wa_gateway_token || '').trim();
  var deviceKey = String(settingsMap.wa_device_key || '').trim();
  var waReady = (provider === 'wapisender' && Boolean(token && deviceKey)) ||
    (provider !== 'none' && provider !== 'wapisender' && Boolean(settingsMap.wa_gateway_url && token));

  var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.WA_INBOX);
  var rows = [];
  if (sheet) {
    var limit = Math.min(800, Math.max(50, Number((data && data.limit) || 500)));
    rows = readSheetAsObjects_(sheet).map(formatLiveChatRow_).filter(function (m) {
      return Boolean(m.phone);
    });
    rows.sort(function (a, b) {
      return String(a.receivedAt).localeCompare(String(b.receivedAt));
    });
    if (rows.length > limit) {
      rows = rows.slice(rows.length - limit);
    }
  }

  var metaSheet = ss.getSheetByName(TP_CONFIG.SHEETS.WA_CHAT_META);
  var chatMeta = metaSheet
    ? readSheetAsObjects_(metaSheet).map(formatChatMetaRow_).filter(function (m) { return Boolean(m.phone); })
    : [];

  return {
    ok: true,
    messages: rows,
    chatMeta: chatMeta,
    waReady: waReady,
    fetchedAt: nowIso_()
  };
}

function handleSendLiveChatReply_(data, session) {
  var phoneCheck = validateIndonesianMobile_(data.phone || data.targetWa || '');
  if (!phoneCheck.valid) throw new Error(phoneCheck.error);
  var message = String(data.message || '').trim();
  var mediaBase64 = String(data.mediaBase64 || '').trim();
  var mediaFilename = String(data.mediaFilename || '').trim();
  var mediaMimetype = String(data.mediaMimetype || '').trim();
  if (!message && !mediaBase64) throw new Error('Isi pesan balasan atau lampiran tidak boleh kosong.');
  var pushName = String(data.pushName || '').trim();

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  requireLiveChatAccess_(ss, session);
  var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));
  var sendRes = dispatchWhatsAppViaGateway_(settingsMap, phoneCheck.normalized, message, '', {
    base64: mediaBase64,
    filename: mediaFilename,
    mimetype: mediaMimetype
  });
  if (!sendRes.ok) {
    throw new Error(sendRes.error || 'Gagal mengirim balasan WhatsApp.');
  }

  var archivedMediaUrl = mediaBase64
    ? saveBase64MediaToDrive_(settingsMap, mediaBase64, mediaMimetype, mediaFilename)
    : '';
  var evType = mediaBase64
    ? (mediaMimetype.indexOf('image/') === 0 ? 'image' : 'document')
    : 'message';

  var rowObj = {
    id: 'WOUT-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
    received_at: nowIso_(),
    direction: 'OUT',
    event_type: evType,
    event_id: '',
    device_id: String(settingsMap.wa_device_key || ''),
    phone: phoneCheck.normalized,
    push_name: pushName,
    message: (message || ('[Lampiran: ' + (mediaFilename || 'file') + ']')).slice(0, 2000),
    mimetype: mediaMimetype,
    media_url: archivedMediaUrl,
    media_name: mediaFilename,
    sent_by: session.name || 'Admin',
    message_id: String(sendRes.messageId || ''),
    auto_replied: 'false',
    reply_summary: ''
  };

  var updatedMeta = null;
  withLock_(function () {
    var inboxSheet = ensureSheetWithHeaders_(ss, TP_CONFIG.SHEETS.WA_INBOX, TP_HEADERS.WaInbox);
    appendRowByHeaderMap_(inboxSheet, rowObj);
    updatedMeta = upsertWaChatMeta_(ss, phoneCheck.normalized, {
      contactNameIfEmpty: pushName,
      assignIfEmpty: session.name || 'Admin',
      clearUnread: true,
      actorName: session.name || 'Admin'
    });
  });

  return {
    ok: true,
    chatMessage: formatLiveChatRow_(rowObj),
    chatMeta: updatedMeta,
    messageId: sendRes.messageId || ''
  };
}

function handleUpdateLiveChatMeta_(data, session) {
  var phoneCheck = validateIndonesianMobile_(data.phone || '');
  if (!phoneCheck.valid) throw new Error(phoneCheck.error);
  var phone = phoneCheck.normalized;

  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    requireLiveChatAccess_(ss, session);
    var opts = {
      actorName: session.name || 'Admin',
      clearUnread: Boolean(data.markRead)
    };
    if (data.status !== undefined) opts.status = String(data.status).toUpperCase();
    if (data.assignedTo !== undefined) opts.assignedTo = String(data.assignedTo).trim();
    if (Array.isArray(data.labels)) opts.labels = data.labels.map(function (x) { return String(x).trim(); }).filter(Boolean).slice(0, 12);
    if (data.internalNotes !== undefined) opts.internalNotes = String(data.internalNotes).slice(0, 2000);
    if (data.contactName !== undefined) {
      opts.contactName = String(data.contactName).trim();
      // Sinkronkan perubahan nama kontak ke Customer/Lead bila ada
      if (opts.contactName) {
        var custSheet = ss.getSheetByName(TP_CONFIG.SHEETS.CUSTOMERS);
        var custRows = readSheetAsObjects_(custSheet);
        var updatedCustomer = false;
        for (var ci = 0; ci < custRows.length; ci++) {
          if (normalizeWa_(custRows[ci].wa_number) === phone) {
            updateRowByHeaderMap_(custSheet, 'id', custRows[ci].id, { name: opts.contactName, updated_at: nowIso_() });
            updatedCustomer = true;
            break;
          }
        }
        if (!updatedCustomer) {
          var leadSheet = ss.getSheetByName(TP_CONFIG.SHEETS.LEADS);
          var leadRows = readSheetAsObjects_(leadSheet);
          for (var li = 0; li < leadRows.length; li++) {
            if (normalizeWa_(leadRows[li].wa_number) === phone) {
              updateRowByHeaderMap_(leadSheet, 'id', leadRows[li].id, { name: opts.contactName, updated_at: nowIso_() });
              break;
            }
          }
        }
      }
    }

    var saved = upsertWaChatMeta_(ss, phone, opts);
    return { ok: true, chatMeta: saved };
  });
}

/* ========================================================================== *
 * 8. PENGATURAN BISNIS (ADMIN+) & BACKEND (SUPER ADMIN), GOOGLE DRIVE & TIM ADMIN
 * ========================================================================== */

function syncBrandingToGitHub_(repo, branch, token, payload) {
  var results = [];
  if (!repo || !token || repo.indexOf('/') === -1) return { synced: false, detail: '' };
  var cleanRepo = String(repo).trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
  var cleanBranch = String(branch || 'main').trim() || 'main';
  var headers = {
    Authorization: 'Bearer ' + String(token).trim(),
    Accept: 'application/vnd.github+json',
    'User-Agent': 'TarbiyahPrinting-GAS'
  };

  function putGitHubFile_(filePath, base64Content, commitMsg) {
    var apiUrl = 'https://api.github.com/repos/' + cleanRepo + '/contents/' + filePath;
    var existingSha = '';
    var getResp = UrlFetchApp.fetch(apiUrl + '?ref=' + encodeURIComponent(cleanBranch), {
      method: 'get',
      headers: headers,
      muteHttpExceptions: true
    });
    if (getResp.getResponseCode() === 200) {
      var parsed = safeJsonParse_(getResp.getContentText(), {});
      existingSha = parsed.sha || '';
    }
    var body = {
      message: commitMsg,
      content: base64Content,
      branch: cleanBranch
    };
    if (existingSha) body.sha = existingSha;
    var putResp = UrlFetchApp.fetch(apiUrl, {
      method: 'put',
      contentType: 'application/json',
      headers: headers,
      payload: JSON.stringify(body),
      muteHttpExceptions: true
    });
    var code = putResp.getResponseCode();
    return code >= 200 && code < 300;
  }

  try {
    if (payload.ogPreviewDataUrl && String(payload.ogPreviewDataUrl).indexOf('data:image/') === 0) {
      var ogB64 = String(payload.ogPreviewDataUrl).split(',')[1] || '';
      if (ogB64 && putGitHubFile_('public/og-preview.jpg', ogB64, 'chore: perbarui gambar pratinjau tautan WhatsApp otomatis')) {
        results.push('og-preview.jpg');
      }
    }
    if (payload.faviconDataUrl && String(payload.faviconDataUrl).indexOf('data:image/') === 0) {
      var favB64 = String(payload.faviconDataUrl).split(',')[1] || '';
      if (favB64 && putGitHubFile_('public/favicon.png', favB64, 'chore: perbarui favicon otomatis')) {
        results.push('favicon.png');
      }
    }
    if (payload.previewTitle || payload.previewDescription || payload.ogPreviewDataUrl || payload.ogPreviewWidth) {
      var escAttr = function (s) {
        return String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      };
      var safeTitle = escAttr(payload.previewTitle || 'Tarbiyah Printing — Percetakan & Souvenir Custom');
      var safeDesc = escAttr(payload.previewDescription || 'Percetakan & Souvenir Custom — Katalog Patokan Harga, Pesan Mandiri & Cek Status Pesanan');
      var safeW = String(Number(payload.ogPreviewWidth || 1200) || 1200);
      var safeH = String(Number(payload.ogPreviewHeight || 630) || 630);
      var cacheBust = String(new Date().getTime());
      var htmlTargets = ['index.html', 'public/admin/index.html', 'public/404.html'];
      for (var ht = 0; ht < htmlTargets.length; ht++) {
        var targetFile = htmlTargets[ht];
        var idxUrl = 'https://api.github.com/repos/' + cleanRepo + '/contents/' + targetFile + '?ref=' + encodeURIComponent(cleanBranch);
        var idxResp = UrlFetchApp.fetch(idxUrl, { method: 'get', headers: headers, muteHttpExceptions: true });
        if (idxResp.getResponseCode() === 200) {
          var idxParsed = safeJsonParse_(idxResp.getContentText(), {});
          if (idxParsed.content) {
            var html = Utilities.newBlob(Utilities.base64Decode(String(idxParsed.content).replace(/\s/g, ''))).getDataAsString('UTF-8');
            html = html.replace(/<title>[\s\S]*?<\/title>/i, '<title>' + safeTitle + '</title>');
            html = html.replace(/(<meta\s+name="description"\s+content=")[^"]*(")/i, '$1' + safeDesc + '$2');
            html = html.replace(/(<meta\s+property="og:title"\s+content=")[^"]*(")/i, '$1' + safeTitle + '$2');
            html = html.replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/i, '$1' + safeDesc + '$2');
            html = html.replace(/(<meta\s+property="og:image:width"\s+content=")[^"]*(")/i, '$1' + safeW + '$2');
            html = html.replace(/(<meta\s+property="og:image:height"\s+content=")[^"]*(")/i, '$1' + safeH + '$2');
            html = html.replace(/(<meta\s+name="twitter:title"\s+content=")[^"]*(")/i, '$1' + safeTitle + '$2');
            html = html.replace(/(<meta\s+name="twitter:description"\s+content=")[^"]*(")/i, '$1' + safeDesc + '$2');
            html = html.replace(/(og-preview\.jpg)(?:\?v=[0-9]+)?/gi, '$1?v=' + cacheBust);
            var nextHtmlB64 = Utilities.base64Encode(Utilities.newBlob(html, 'text/html').getBytes());
            if (putGitHubFile_(targetFile, nextHtmlB64, 'chore: perbarui meta pratinjau tautan WhatsApp otomatis (' + targetFile + ')')) {
              results.push(targetFile);
            }
          }
        }
      }
    }
    return { synced: results.length > 0, detail: results.join(', ') };
  } catch (err) {
    return { synced: false, detail: err.message };
  }
}

function handleSaveSettings_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS);
    var props = PropertiesService.getScriptProperties();
    var isSuper = String(session.role || '').toUpperCase() === 'SUPER_ADMIN';

    // Pengaturan identitas bisnis, nota & pratinjau link (diizinkan untuk Admin, Owner, Super Admin)
    var businessMapping = {
      businessName: 'business_name',
      tagline: 'tagline',
      city: 'city',
      address: 'address',
      whatsappAdmin: 'whatsapp_admin',
      email: 'email',
      operationalHours: 'operational_hours',
      logoDataUrl: 'logo_data_url',
      stampDataUrl: 'stamp_data_url',
      invoiceFooterNote: 'invoice_footer_note',
      previewTitle: 'preview_title',
      previewDescription: 'preview_description',
      previewBadgeEnabled: 'preview_badge_enabled',
      previewBadgeText: 'preview_badge_text',
      previewAspectRatio: 'preview_aspect_ratio'
    };

    // Pengaturan backend, Drive, GitHub, Backup & WA Gateway (KHUSUS SUPER_ADMIN)
    var backendMapping = {
      driveFolderId: 'drive_folder_id',
      waGatewayProvider: 'wa_gateway_provider',
      waGatewayUrl: 'wa_gateway_url',
      waGatewayToken: 'wa_gateway_token',
      waDeviceKey: 'wa_device_key',
      waWebhookAutoReply: 'wa_webhook_auto_reply',
      githubRepo: 'github_repo',
      githubBranch: 'github_branch',
      githubToken: 'github_token',
      backupFolderId: 'backup_folder_id',
      backupEnabled: 'backup_enabled',
      backupRetentionDays: 'backup_retention_days',
      liveChatEnabledForAdmin: 'live_chat_enabled_for_admin'
    };

    var mapping = {};
    var bKeys = Object.keys(businessMapping);
    for (var bi = 0; bi < bKeys.length; bi++) {
      mapping[bKeys[bi]] = businessMapping[bKeys[bi]];
    }
    if (isSuper) {
      var sKeys = Object.keys(backendMapping);
      for (var si = 0; si < sKeys.length; si++) {
        mapping[sKeys[si]] = backendMapping[sKeys[si]];
      }
    }

    var changedKeys = [];
    var keys = Object.keys(mapping);
    var activeSettingsMap = readSettingsMap_(sheet);
    var activeDriveFolderId = extractDriveFolderId_(
      (isSuper ? data.driveFolderId : '') || activeSettingsMap.drive_folder_id || props.getProperty('DRIVE_FOLDER_ID') || ''
    );

    for (var i = 0; i < keys.length; i++) {
      var camel = keys[i];
      if (data[camel] !== undefined) {
        var val = String(data[camel]);
        if (camel === 'whatsappAdmin' && val.trim()) {
          var waCheck = validateIndonesianMobile_(val);
          if (!waCheck.valid) throw new Error(waCheck.error);
          val = waCheck.normalized;
        }
        if (camel === 'waGatewayUrl' && val.trim()) {
          val = validateGatewayBaseUrl_(val);
        }
        if (
          camel === 'waWebhookAutoReply' ||
          camel === 'backupEnabled' ||
          camel === 'liveChatEnabledForAdmin' ||
          camel === 'previewBadgeEnabled'
        ) {
          val = isTruthy_(data[camel]) ? 'true' : 'false';
        }
        if (camel === 'backupRetentionDays') {
          val = String(Math.min(90, Math.max(1, Number(data[camel] || 14))));
        }
        if (camel === 'backupFolderId') {
          val = extractDriveFolderId_(val);
          props.setProperty('BACKUP_FOLDER_ID', val);
        }
        if (camel === 'driveFolderId') {
          val = extractDriveFolderId_(val);
          props.setProperty('DRIVE_FOLDER_ID', val);
          activeDriveFolderId = val;
        }
        // Cegah gagal simpan akibat batas 50.000 karakter per sel Google Sheets
        if ((camel === 'logoDataUrl' || camel === 'stampDataUrl') && val.indexOf('data:image/') === 0 && val.length > 45000) {
          var mimeMatch = val.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
          var mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
          var ext = mimeType.indexOf('jpeg') !== -1 ? 'jpg' : mimeType.indexOf('webp') !== -1 ? 'webp' : 'png';
          var rawBase64 = val.split(',')[1] || '';
          var blob = Utilities.newBlob(
            Utilities.base64Decode(rawBase64),
            mimeType,
            'tarbiyah_' + (camel === 'logoDataUrl' ? 'logo' : 'stamp') + '_' + new Date().getTime() + '.' + ext
          );
          var folder = activeDriveFolderId ? DriveApp.getFolderById(activeDriveFolderId) : DriveApp.getRootFolder();
          var savedFile = folder.createFile(blob);
          try {
            savedFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
          } catch (e) {}
          val = 'https://lh3.googleusercontent.com/d/' + savedFile.getId() + '=s512';
        }
        upsertSetting_(sheet, mapping[camel], val);
        changedKeys.push(camel);
      }
    }

    if (Array.isArray(data.bankAccounts)) {
      upsertSetting_(sheet, 'bank_accounts_json', JSON.stringify(data.bankAccounts));
      changedKeys.push('bankAccounts');
    }

    if (isSuper && data.newSuperAdminCode && String(data.newSuperAdminCode).trim().length >= 1) {
      props.setProperty('SUPER_ADMIN_CODE', String(data.newSuperAdminCode).trim());
      changedKeys.push('superAdminCode');
    }

    // Simpan otomatis gambar kartu pratinjau WhatsApp ke Google Drive + Sinkronisasi GitHub Pages bila aktif
    var savedOgUrl = '';
    var githubSyncResult = { synced: false, detail: '' };
    var hasBrandingSync =
      (data.ogPreviewDataUrl && String(data.ogPreviewDataUrl).indexOf('data:image/') === 0) ||
      data.previewTitle !== undefined ||
      data.previewDescription !== undefined ||
      data.previewBadgeEnabled !== undefined ||
      data.previewBadgeText !== undefined ||
      data.previewAspectRatio !== undefined;
    if (data.ogPreviewDataUrl && String(data.ogPreviewDataUrl).indexOf('data:image/') === 0) {
      savedOgUrl = saveBase64MediaToDrive_(
        { drive_folder_id: activeDriveFolderId },
        data.ogPreviewDataUrl,
        'image/jpeg',
        'og-preview.jpg'
      );
      if (savedOgUrl) {
        upsertSetting_(sheet, 'og_preview_url', savedOgUrl);
        changedKeys.push('ogPreviewUrl');
      }
    }
    if (hasBrandingSync) {
      var refreshedMap = readSettingsMap_(sheet);
      if (refreshedMap.github_repo && refreshedMap.github_token) {
        var resolvedTitle = String(data.previewTitle || refreshedMap.preview_title || (refreshedMap.business_name + ' — ' + refreshedMap.tagline));
        var resolvedDesc = String(data.previewDescription || refreshedMap.preview_description || '');
        githubSyncResult = syncBrandingToGitHub_(
          refreshedMap.github_repo,
          refreshedMap.github_branch || 'main',
          refreshedMap.github_token,
          {
            ogPreviewDataUrl: data.ogPreviewDataUrl || '',
            ogPreviewWidth: data.ogPreviewWidth || 1200,
            ogPreviewHeight: data.ogPreviewHeight || 630,
            faviconDataUrl: data.faviconDataUrl || '',
            previewTitle: resolvedTitle,
            previewDescription: resolvedDesc
          }
        );
      }
    }

    logActivity_(
      ss,
      session,
      'SETTINGS',
      'SETTINGS',
      'APP_SETTINGS',
      isSuper ? 'Pengaturan Usaha & Sistem' : 'Pengaturan Profil Bisnis & Nota',
      'Pengaturan aplikasi diperbarui.',
      'Bagian diperbarui: ' + changedKeys.join(', ') + (githubSyncResult.synced ? (' · GitHub tersinkron: ' + githubSyncResult.detail) : ''),
      null,
      null
    );

    clearPublicCache_();
    return {
      ok: true,
      ogPreviewUrl: savedOgUrl,
      githubSynced: githubSyncResult.synced,
      githubSyncDetail: githubSyncResult.detail,
      message: githubSyncResult.synced
        ? 'Pengaturan tersimpan & pratinjau tautan otomatis diperbarui ke GitHub (' + githubSyncResult.detail + ').'
        : 'Pengaturan berhasil disimpan.'
    };
  });
}

function handleSeedDummyData_(session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var now = new Date();
    var isoOffset = function (minsAgo) {
      return new Date(now.getTime() - minsAgo * 60000).toISOString();
    };
    var addedCounts = { customers: 0, leads: 0, orders: 0, invoices: 0, chats: 0, broadcasts: 0 };

    // 1. Dummy Customers
    var custSheet = ss.getSheetByName(TP_CONFIG.SHEETS.CUSTOMERS);
    var existingCusts = readSheetAsObjects_(custSheet);
    var custWaMap = {};
    for (var ci = 0; ci < existingCusts.length; ci++) custWaMap[normalizeWa_(existingCusts[ci].wa_number)] = true;
    var dummyCustomers = [
      { id: 'CUS-DM01', name: 'Ustadz Ahmad Hidayat (SDIT Al-Hidayah)', gender: 'LAKI_LAKI', wa_number: '6281244010001', address: 'Jl. Perintis Kemerdekaan KM 10, Makassar', completed_order_count: 3, total_order_count: 4, total_spent: 2450000, broadcast_count: 2, notes: 'Pelanggan rutin spanduk & buku kegiatan sekolah' },
      { id: 'CUS-DM02', name: 'Ibu Rahmawati (Dapur Kue Berkah)', gender: 'PEREMPUAN', wa_number: '6285244010002', address: 'Jl. Hertasning Baru No. 21, Makassar', completed_order_count: 2, total_order_count: 2, total_spent: 890000, broadcast_count: 1, notes: 'Sering cetak stiker kemasan vinyl & kartu ucapan' },
      { id: 'CUS-DM03', name: 'Panitia Muktamar Pemuda Islam', gender: 'LAKI_LAKI', wa_number: '6282144010003', address: 'Jl. Antang Raya No. 45, Makassar', completed_order_count: 1, total_order_count: 2, total_spent: 3750000, broadcast_count: 1, notes: 'Order partai besar tumbler, totebag & spanduk' },
      { id: 'CUS-DM04', name: 'Ibu Siti Aisyah (Klinik Pratama Sehat)', gender: 'PEREMPUAN', wa_number: '6281344010004', address: 'Jl. Boulevard Panakkukang, Makassar', completed_order_count: 1, total_order_count: 1, total_spent: 1125000, broadcast_count: 0, notes: 'Cetak brosur layanan & mug souvenir pasien' }
    ];
    for (var dci = 0; dci < dummyCustomers.length; dci++) {
      if (!custWaMap[dummyCustomers[dci].wa_number]) {
        var c = dummyCustomers[dci];
        appendRowByHeaderMap_(custSheet, {
          id: c.id, name: c.name, gender: c.gender, wa_number: c.wa_number, address: c.address,
          completed_order_count: c.completed_order_count, total_order_count: c.total_order_count,
          total_spent: c.total_spent, broadcast_count: c.broadcast_count,
          last_broadcast_at: c.broadcast_count > 0 ? isoOffset(1440) : '',
          last_order_at: isoOffset(120 + dci * 360), notes: c.notes,
          created_at: isoOffset(4320), updated_at: isoOffset(120)
        });
        custWaMap[c.wa_number] = true;
        addedCounts.customers++;
      }
    }

    // 2. Dummy Leads (Calon Pelanggan)
    var leadSheet = ss.getSheetByName(TP_CONFIG.SHEETS.LEADS);
    var existingLeads = readSheetAsObjects_(leadSheet);
    var leadWaMap = {};
    for (var li = 0; li < existingLeads.length; li++) leadWaMap[normalizeWa_(existingLeads[li].wa_number)] = true;
    var dummyLeads = [
      { id: 'LED-DM01', name: 'Bapak Syahrul (DKM Masjid Al-Ikhlas)', gender: 'LAKI_LAKI', wa_number: '6285344020001', category: 'Masjid & Yayasan', source: 'Data Contoh', notes: 'Tanya harga spanduk Ramadhan & kalender meja', broadcast_count: 1 },
      { id: 'LED-DM02', name: 'Ibu Nurul Fajri (Butik Hijab Makassar)', gender: 'PEREMPUAN', wa_number: '6285244020002', category: 'UMKM', source: 'Data Contoh', notes: 'Minat hangtag & totebag kanvas sablon logo', broadcast_count: 0 },
      { id: 'LED-DM03', name: 'Humas STIBA Makassar', gender: 'LAKI_LAKI', wa_number: '6281244020003', category: 'Kampus & Sekolah', source: 'Data Contoh', notes: 'Rencana cetak buku panduan wisuda 300 eks', broadcast_count: 2 },
      { id: 'LED-DM04', name: 'Ibu Hj. Kartini (Katering Amanah)', gender: 'PEREMPUAN', wa_number: '6282244020004', category: 'UMKM', source: 'Data Contoh', notes: 'Butuh stiker box nasi & brosur menu', broadcast_count: 0 }
    ];
    for (var dli = 0; dli < dummyLeads.length; dli++) {
      var l = dummyLeads[dli];
      if (!leadWaMap[l.wa_number] && !custWaMap[l.wa_number]) {
        appendRowByHeaderMap_(leadSheet, {
          id: l.id, name: l.name, gender: l.gender, wa_number: l.wa_number,
          category: l.category, source: l.source, notes: l.notes,
          broadcast_count: l.broadcast_count, last_broadcast_at: l.broadcast_count > 0 ? isoOffset(2880) : '',
          created_at: isoOffset(3000), updated_at: isoOffset(200)
        });
        addedCounts.leads++;
      }
    }

    // 3. Dummy Orders & Invoices
    var orderSheet = ss.getSheetByName(TP_CONFIG.SHEETS.ORDERS);
    var invSheet = ss.getSheetByName(TP_CONFIG.SHEETS.INVOICES);
    var existingOrders = readSheetAsObjects_(orderSheet);
    var orderCodeMap = {};
    for (var oi = 0; oi < existingOrders.length; oi++) orderCodeMap[String(existingOrders[oi].order_code)] = true;

    var dummyOrders = [
      {
        id: 'ORD-DM01', order_code: 'TP-2026-DM01', source: 'WEB',
        customer_name: 'Ustadz Ahmad Hidayat (SDIT Al-Hidayah)', customer_gender: 'LAKI_LAKI', customer_wa: '6281244010001',
        customer_address: 'Jl. Perintis Kemerdekaan KM 10, Makassar',
        items: [{ productId: 'PRD-001', productName: 'Spanduk & Baliho Flexi Outdoor', sizeSpec: '4x1.5m (Flexi 340gr)', qty: 6, unit: 'm²', unitPrice: 38000, subtotal: 228000 }, { productId: 'PRD-007', productName: 'Buku Agenda, Modul & Yasin Custom', sizeSpec: 'A5 100 hal + Softcover', qty: 50, unit: 'eks', unitPrice: 24000, subtotal: 1200000 }],
        grand_total: 1428000, paid_amount: 0, payment_status: 'BELUM_BAYAR', order_status: 'PROGRES',
        status_note: 'Spanduk sedang dicetak, modul masuk proses jilid.', notes: 'Mohon finishing mata ayam 6 titik di spanduk.', minsAgo: 90
      },
      {
        id: 'ORD-DM02', order_code: 'TP-2026-DM02', source: 'ADMIN',
        customer_name: 'Ibu Rahmawati (Dapur Kue Berkah)', customer_gender: 'PEREMPUAN', customer_wa: '6285244010002',
        customer_address: 'Jl. Hertasning Baru No. 21, Makassar',
        items: [{ productId: 'PRD-008', productName: 'Stiker Label & Box Kemasan Produk', sizeSpec: 'Vinyl Anti Air A3+ Kiss-Cut', qty: 20, unit: 'lembar A3+', unitPrice: 18500, subtotal: 370000 }],
        grand_total: 350000, paid_amount: 350000, payment_status: 'LUNAS', order_status: 'SELESAI',
        status_note: 'Pesanan selesai & sudah diambil pelanggan.', notes: 'Potong bulat diameter 5cm.', minsAgo: 2880, discount: 20000
      },
      {
        id: 'ORD-DM03', order_code: 'TP-2026-DM03', source: 'WEB',
        customer_name: 'Panitia Muktamar Pemuda Islam', customer_gender: 'LAKI_LAKI', customer_wa: '6282144010003',
        customer_address: 'Jl. Antang Raya No. 45, Makassar',
        items: [{ productId: 'PRD-004', productName: 'Tumbler Stainless Grafir & UV Print', sizeSpec: 'Stainless LED 500ml Hitam', qty: 50, unit: 'pcs', unitPrice: 65000, subtotal: 3250000 }],
        grand_total: 3250000, paid_amount: 0, payment_status: 'BELUM_BAYAR', order_status: 'PROGRES',
        status_note: 'Proses grafir laser 50 tumbler.', notes: 'Dipakai tanggal 20 bulan ini.', minsAgo: 240
      },
      {
        id: 'ORD-DM04', order_code: 'TP-2026-DM04', source: 'ADMIN',
        customer_name: 'Ibu Siti Aisyah (Klinik Pratama Sehat)', customer_gender: 'PEREMPUAN', customer_wa: '6281344010004',
        customer_address: 'Jl. Boulevard Panakkukang, Makassar',
        items: [{ productId: 'PRD-003', productName: 'Mug Keramik Custom Full Print', sizeSpec: 'Mug Coating SNI + Box Putih', qty: 45, unit: 'pcs', unitPrice: 22000, subtotal: 990000 }],
        grand_total: 990000, paid_amount: 990000, payment_status: 'LUNAS', order_status: 'SELESAI',
        status_note: '45 pcs mug selesai & sudah diantar.', notes: 'Dijemput kurir klinik.', minsAgo: 10080
      },
      {
        id: 'ORD-DM05', order_code: 'TP-2026-DM05', source: 'ADMIN',
        customer_name: 'Ustadz Ahmad Hidayat (SDIT Al-Hidayah)', customer_gender: 'LAKI_LAKI', customer_wa: '6281244010001',
        customer_address: 'Jl. Perintis Kemerdekaan KM 10, Makassar',
        items: [{ productId: 'PRD-005', productName: 'Goodie Bag & Tote Bag Custom', sizeSpec: 'Kanvas 35x40 cm', qty: 60, unit: 'pcs', unitPrice: 36000, subtotal: 2160000 }],
        grand_total: 2052000, paid_amount: 2052000, payment_status: 'LUNAS', order_status: 'SELESAI',
        status_note: 'Selesai diserahkan ke pihak sekolah.', notes: 'Diskon 5% pelanggan sekolah.', minsAgo: 46080, discountType: 'PERCENT', discountValue: 5, discount: 108000
      }
    ];

    for (var doi = 0; doi < dummyOrders.length; doi++) {
      var o = dummyOrders[doi];
      if (!orderCodeMap[o.order_code]) {
        var totalQty = 0;
        var itemSub = 0;
        for (var q = 0; q < o.items.length; q++) {
          totalQty += o.items[q].qty;
          itemSub += o.items[q].subtotal;
        }
        var rem = Math.max(0, o.grand_total - o.paid_amount);
        var created = isoOffset(o.minsAgo || (90 + doi * 420));
        appendRowByHeaderMap_(orderSheet, {
          id: o.id, order_code: o.order_code, source: o.source,
          customer_name: o.customer_name, customer_gender: o.customer_gender, customer_wa: o.customer_wa,
          customer_address: o.customer_address, items_json: JSON.stringify(o.items), total_qty: totalQty,
          subtotal: itemSub, discount_type: o.discountType || (o.discount ? 'AMOUNT' : 'NONE'),
          discount_value: o.discountValue || o.discount || 0, discount: o.discount || 0,
          grand_total: o.grand_total,
          dp_amount: 0, paid_amount: o.paid_amount,
          remaining_amount: rem, payment_status: o.payment_status, order_status: o.order_status,
          status_note: o.status_note,
          status_history_json: JSON.stringify([{ status: o.order_status, note: o.status_note, by: session.name, at: created }]),
          notes: o.notes, created_by: session.name, created_at: created, updated_at: created
        });
        if (o.order_status === 'SELESAI') {
          appendRowByHeaderMap_(invSheet, {
            id: 'INV-' + o.id.replace('ORD-', ''),
            invoice_number: 'NOTA-' + o.order_code.replace('TP-', '') + '-V1',
            order_id: o.id, order_code: o.order_code, version: 1,
            payment_status: 'LUNAS', customer_name: o.customer_name, customer_wa: o.customer_wa,
            items_json: JSON.stringify(o.items), total_qty: totalQty,
            subtotal: itemSub, discount_type: o.discountType || (o.discount ? 'AMOUNT' : 'NONE'),
            discount_value: o.discountValue || o.discount || 0, discount: o.discount || 0,
            grand_total: o.grand_total,
            paid_amount: o.grand_total, remaining_amount: 0, issued_at: created, issued_by: session.name,
            drive_file_id: '', drive_file_url: '', sent_status: 'TERKIRIM_WA_APP',
            sent_at: created, notes: o.notes
          });
          addedCounts.invoices++;
        }
        addedCounts.orders++;
      }
    }

    // 4. Dummy Live Chat Threads & Team Inbox Meta
    var inboxSheet = ensureSheetWithHeaders_(ss, TP_CONFIG.SHEETS.WA_INBOX, TP_HEADERS.WaInbox);
    var existingChats = readSheetAsObjects_(inboxSheet);
    var chatIdMap = {};
    for (var chi = 0; chi < existingChats.length; chi++) chatIdMap[String(existingChats[chi].id)] = true;

    var dummyChats = [
      { id: 'DM-CH01', minsAgo: 45, direction: 'IN', phone: '6281244010001', push_name: 'Ustadz Ahmad Hidayat', message: "Assalamu'alaikum admin, untuk pesanan spanduk & buku agenda TP-2026-DM01 apakah besok sore sudah bisa diambil?" },
      { id: 'DM-CH02', minsAgo: 38, direction: 'OUT', phone: '6281244010001', push_name: 'Ustadz Ahmad Hidayat', message: "Wa'alaikumussalam Ustadz Ahmad, Alhamdulillah spanduk sudah selesai dicetak dan buku sedang tahap laminasi cover. InsyaAllah besok pukul 15.00 WITA sudah siap diambil.", sent_by: session.name },
      { id: 'DM-CH03', minsAgo: 12, direction: 'IN', phone: '6281244010001', push_name: 'Ustadz Ahmad Hidayat', message: 'Mantap jazakumullahu khairan, nanti saya lunasi sisanya saat pengambilan ya.' },
      { id: 'DM-CH04', minsAgo: 65, direction: 'IN', phone: '6282144010003', push_name: 'Panitia Muktamar', message: 'Halo kak, kami sudah kirim pesanan 50 pcs tumbler grafir TP-2026-DM03. Boleh minta preview posisi logo sebelum naik produksi?' },
      { id: 'DM-CH05', minsAgo: 150, direction: 'IN', phone: '6285344020001', push_name: 'Bapak Syahrul DKM', message: "Assalamu'alaikum, kalau cetak spanduk 3x1 meter bahan bagus berapa harganya?" },
      { id: 'DM-CH06', minsAgo: 142, direction: 'OUT', phone: '6285344020001', push_name: 'Bapak Syahrul DKM', message: "Wa'alaikumussalam Bapak Syahrul, untuk bahan Flexy Korea 340gr ukuran 3×1 meter (3m²) harganya Rp 105.000 sudah termasuk finishing mata ayam. Apakah desainnya sudah siap Pak?", sent_by: session.name },
      { id: 'DM-CH07', minsAgo: 260, direction: 'IN', phone: '6281344010004', push_name: 'Ibu Siti Aisyah', message: 'Terima kasih banyak kak, mug souvenirnya sudah sampai dan hasilnya tajam banget!' }
    ];
    for (var dmi = 0; dmi < dummyChats.length; dmi++) {
      var cm = dummyChats[dmi];
      if (!chatIdMap[cm.id]) {
        appendRowByHeaderMap_(inboxSheet, {
          id: cm.id, received_at: isoOffset(cm.minsAgo), direction: cm.direction, event_type: 'message',
          event_id: '', device_id: '', phone: cm.phone, push_name: cm.push_name,
          message: cm.message, mimetype: '', media_url: '', media_name: '',
          sent_by: cm.sent_by || '', message_id: '', auto_replied: 'false', reply_summary: ''
        });
        addedCounts.chats++;
      }
    }

    upsertWaChatMeta_(ss, '6281244010001', { contactName: 'Ustadz Ahmad Hidayat (SDIT Al-Hidayah)', status: 'OPEN', assignedTo: session.name, labels: ['Pesanan', 'VIP'], internalNotes: 'Pelanggan rutin sekolah. Sisa pelunasan Rp 660.000 saat ambil.', incrementUnread: 1 });
    upsertWaChatMeta_(ss, '6282144010003', { contactName: 'Panitia Muktamar Pemuda Islam', status: 'PENDING', assignedTo: '', labels: ['Pesanan', 'Pembayaran'], internalNotes: 'Belum kirim mockup grafir & belum DP.', incrementUnread: 1 });
    upsertWaChatMeta_(ss, '6285344020001', { contactName: 'Bapak Syahrul (DKM Masjid Al-Ikhlas)', status: 'OPEN', assignedTo: session.name, labels: ['Pending'], internalNotes: 'Follow-up besok pagi terkait ukuran spanduk Ramadhan.', clearUnread: true });
    upsertWaChatMeta_(ss, '6281344010004', { contactName: 'Ibu Siti Aisyah (Klinik Pratama Sehat)', status: 'RESOLVED', assignedTo: session.name, labels: ['Pesanan'], internalNotes: 'Sudah diterima lengkap & lunas.', clearUnread: true });

    // 5. Dummy Broadcast Logs
    var bcSheet = ss.getSheetByName(TP_CONFIG.SHEETS.BROADCAST_LOGS);
    var existingBc = readSheetAsObjects_(bcSheet);
    if (existingBc.length === 0) {
      appendRowByHeaderMap_(bcSheet, {
        id: 'BC-DM01', audience: 'CUSTOMER', target_count: 4, success_count: 4, failed_count: 0,
        template_preview: 'Promo cetak spanduk, buku agenda & tumbler khusus pelanggan tetap Tarbiyah Printing.',
        sent_by: session.name, sent_at: isoOffset(1440)
      });
      appendRowByHeaderMap_(bcSheet, {
        id: 'BC-DM02', audience: 'PROSPECT', target_count: 3, success_count: 3, failed_count: 0,
        template_preview: 'Perkenalan layanan cetak cepat & souvenir custom Tarbiyah Printing Makassar.',
        sent_by: session.name, sent_at: isoOffset(2880)
      });
      addedCounts.broadcasts = 2;
    }

    logActivity_(
      ss, session, 'CREATE', 'SETTINGS', 'SEED_DUMMY', 'Data Contoh (Dummy)',
      'Memuat data contoh lengkap di semua menu.',
      'Pelanggan +' + addedCounts.customers + ', Calon +' + addedCounts.leads + ', Pesanan +' + addedCounts.orders + ', Chat +' + addedCounts.chats,
      null, addedCounts
    );

    clearPublicCache_();
    return {
      ok: true,
      added: addedCounts,
      message: 'Data contoh berhasil dimuat (Pelanggan +' + addedCounts.customers + ', Calon +' + addedCounts.leads + ', Pesanan +' + addedCounts.orders + ', Live Chat +' + addedCounts.chats + ').'
    };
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
    var waCheck = validateIndonesianMobile_(data.waNumber || '');
    var rawRole = String(data.role || 'ADMIN').toUpperCase();
    var role = rawRole === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : (rawRole === 'OWNER' ? 'OWNER' : 'ADMIN');

    var isSuper = session && session.role === 'SUPER_ADMIN';
    if (!isSuper && role !== 'ADMIN') {
      throw new Error('Pemilik hanya dapat menambah atau mengubah akun Admin.');
    }

    if (!name) throw new Error('Nama admin wajib diisi.');
    if (!waCheck.valid) throw new Error(waCheck.error);
    var wa = waCheck.normalized;

    var id = String(data.id || '').trim();
    var existing = readSheetAsObjects_(sheet);
    var existingRow = null;
    for (var i = 0; i < existing.length; i++) {
      if (String(existing[i].id) === id) {
        existingRow = existing[i];
        if (!isSuper && String(existing[i].role).toUpperCase() !== 'ADMIN') {
          throw new Error('Pemilik tidak dapat mengubah akun dengan peran lebih tinggi.');
        }
      }
      if (normalizeWa_(existing[i].wa_number) === wa && String(existing[i].id) !== id) {
        throw new Error('Nomor WhatsApp tersebut sudah terdaftar pada akun lain.');
      }
    }

    var isNew = !id || !existingRow;
    if (!id) id = 'ADM-' + Utilities.getUuid().slice(0, 6).toUpperCase();

    ensureSheetWithHeaders_(ss, TP_CONFIG.SHEETS.ADMINS, TP_HEADERS.Admins);
    var row = {
      id: id,
      name: name,
      wa_number: wa,
      role: role,
      is_active: data.isActive === false ? 'FALSE' : 'TRUE',
      password: existingRow ? String(existingRow.password || '') : '',
      password_hash: existingRow ? String(existingRow.password_hash || '') : '',
      password_salt: existingRow ? String(existingRow.password_salt || '') : '',
      created_at: existingRow ? String(existingRow.created_at || nowIso_()) : nowIso_(),
      last_login: existingRow ? String(existingRow.last_login || '') : ''
    };

    if (isNew) {
      appendRowByHeaderMap_(sheet, row);
    } else {
      updateRowByHeaderMap_(sheet, 'id', id, row);
    }

    var beforeOut = existingRow ? formatAdminOut_(existingRow) : null;
    var afterOut = formatAdminOut_(row);
    var diff = beforeOut
      ? buildDiffSummary_(
          { name: beforeOut.name, waNumber: beforeOut.waNumber, role: beforeOut.role, isActive: beforeOut.isActive ? 'Aktif' : 'Nonaktif' },
          { name: afterOut.name, waNumber: afterOut.waNumber, role: afterOut.role, isActive: afterOut.isActive ? 'Aktif' : 'Nonaktif' },
          { name: 'Nama', waNumber: 'Nomor WA', role: 'Peran', isActive: 'Status' }
        )
      : 'Akun baru dibuat (' + afterOut.role + ' · ' + wa + ')';

    logActivity_(
      ss,
      session,
      isNew ? 'CREATE' : 'UPDATE',
      'ADMIN',
      id,
      afterOut.name,
      (isNew ? 'Menambahkan akun tim ' : 'Memperbarui akun tim ') + afterOut.name,
      diff,
      beforeOut,
      afterOut
    );

    bumpSessionAdminRev_();
    return { ok: true, admin: afterOut };
  });
}

function handleResetAdminPassword_(data, session) {
  return withLock_(function () {
    var id = String(data.id || '');
    if (!id) throw new Error('ID akun wajib diisi.');
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.ADMINS);
    var rows = readSheetAsObjects_(sheet);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].id) === id) {
        target = rows[i];
        break;
      }
    }
    if (!target) throw new Error('Akun tidak ditemukan.');
    if (session.role !== 'SUPER_ADMIN' && String(target.role).toUpperCase() !== 'ADMIN') {
      throw new Error('Pemilik hanya dapat mengatur ulang kata sandi akun Admin.');
    }

    ensureSheetWithHeaders_(ss, TP_CONFIG.SHEETS.ADMINS, TP_HEADERS.Admins);
    updateRowByHeaderMap_(sheet, 'id', id, {
      password: '',
      password_hash: '',
      password_salt: ''
    });

    logActivity_(
      ss,
      session,
      'PASSWORD_SET',
      'ADMIN',
      id,
      target.name,
      'Kata sandi akun ' + target.name + ' diatur ulang (pengguna diminta membuat kata sandi baru saat masuk berikutnya).',
      'Status kata sandi: Sudah diatur → Dikosongkan untuk buat baru',
      formatAdminOut_(target),
      null
    );
    bumpSessionAdminRev_();
    return { ok: true };
  });
}

function handleDeleteAdmin_(data, session) {
  return withLock_(function () {
    var id = String(data.id || '');
    if (!id) throw new Error('ID akun wajib diisi.');
    if (id === session.id) throw new Error('Tidak dapat menghapus akun yang sedang digunakan.');
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.ADMINS);
    var rows = readSheetAsObjects_(sheet);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].id) === id) {
        target = rows[i];
        break;
      }
    }
    if (!target) throw new Error('Akun tidak ditemukan.');
    if (session.role !== 'SUPER_ADMIN' && String(target.role).toUpperCase() !== 'ADMIN') {
      throw new Error('Pemilik hanya dapat menghapus akun Admin.');
    }
    var beforeOut = formatAdminOut_(target);
    deleteRowByKey_(sheet, 'id', id);

    logActivity_(
      ss,
      session,
      'DELETE',
      'ADMIN',
      id,
      beforeOut.name,
      'Menghapus akun tim ' + beforeOut.name + ' (' + beforeOut.waNumber + ').',
      'Akun dihapus (rekaman tersimpan di riwayat ini).',
      beforeOut,
      null
    );
    bumpSessionAdminRev_();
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
    var result = fn();
    invalidateAdminBootstrapCache_();
    return result;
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

function validateIndonesianMobile_(raw) {
  var trimmed = String(raw || '').trim();
  if (!trimmed) {
    return { valid: false, normalized: '', error: 'Nomor WhatsApp wajib diisi.' };
  }
  var normalized = normalizeWa_(trimmed);
  if (normalized.indexOf('628') !== 0) {
    return { valid: false, normalized: normalized, error: 'Nomor WhatsApp harus menggunakan format ponsel Indonesia (08... atau 628...).' };
  }
  if (!/^628[1-9][0-9]{7,12}$/.test(normalized)) {
    return { valid: false, normalized: normalized, error: 'Format nomor WhatsApp tidak valid (harus 10–14 digit, contoh: 6281234567890).' };
  }
  return { valid: true, normalized: normalized };
}

function normalizeGender_(raw) {
  var s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'l' || s === 'lk' || s === 'laki' || s === 'laki-laki' || s === 'laki laki' || s === 'laki_laki' || s === 'pria' || s === 'bapak' || s === 'ikhwan' || s === 'male' || s === 'm') {
    return 'LAKI_LAKI';
  }
  if (s === 'p' || s === 'pr' || s === 'perempuan' || s === 'wanita' || s === 'ibu' || s === 'akhwat' || s === 'female' || s === 'f') {
    return 'PEREMPUAN';
  }
  return '';
}

function formatCustomerSalutation_(name, gender) {
  var clean = String(name || '').trim();
  if (!clean) return '-';
  var norm = normalizeGender_(gender);
  if (norm === 'LAKI_LAKI') {
    return /^(bapak|pak|ust\.?|ustadz|h\.)\b/i.test(clean) ? clean : ('Bapak ' + clean);
  }
  if (norm === 'PEREMPUAN') {
    return /^(ibu|bu|ustadzah|hj\.)\b/i.test(clean) ? clean : ('Ibu ' + clean);
  }
  return clean;
}

function normalizeOrderStatus_(raw) {
  var s = String(raw || '').trim().toUpperCase();
  if (s === 'SELESAI') return 'SELESAI';
  if (s === 'DIBATALKAN') return 'DIBATALKAN';
  return 'PROGRES';
}

function orderStatusLabel_(st) {
  var norm = normalizeOrderStatus_(st);
  if (norm === 'SELESAI') return 'Selesai';
  if (norm === 'DIBATALKAN') return 'Dibatalkan';
  return 'Dalam Progres';
}

function hashPassword_(password, salt) {
  var payload = String(salt) + ':' + String(password) + ':TARBIYAH_V1';
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, payload, Utilities.Charset.UTF_8);
  // Multi-round key stretching (64 putaran SHA-256)
  for (var r = 0; r < 64; r++) {
    var hex = bytesToHex_(bytes);
    bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, hex + ':' + String(salt), Utilities.Charset.UTF_8);
  }
  return bytesToHex_(bytes);
}

function bytesToHex_(bytes) {
  var out = [];
  for (var i = 0; i < bytes.length; i++) {
    var v = (bytes[i] < 0 ? bytes[i] + 256 : bytes[i]).toString(16);
    out.push(v.length === 1 ? '0' + v : v);
  }
  return out.join('');
}

function safeCompare_(a, b) {
  var sa = String(a || '');
  var sb = String(b || '');
  if (sa.length !== sb.length) return false;
  var diff = 0;
  for (var i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function buildDiffSummary_(beforeObj, afterObj, labels) {
  var parts = [];
  var keys = Object.keys(labels);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var bVal = String(beforeObj[k] !== undefined && beforeObj[k] !== null ? beforeObj[k] : '-');
    var aVal = String(afterObj[k] !== undefined && afterObj[k] !== null ? afterObj[k] : '-');
    if (bVal !== aVal) {
      parts.push(labels[k] + ': ' + (bVal || '-') + ' → ' + (aVal || '-'));
    }
  }
  return parts.join('; ');
}

function logActivity_(ss, actor, action, entityType, entityId, entityLabel, summary, changesDetail, beforeObj, afterObj) {
  try {
    var sheet = ss.getSheetByName(TP_CONFIG.SHEETS.ACTIVITY_HISTORY);
    if (!sheet) return;
    var act = actor || { name: 'Sistem', role: 'SYSTEM', waNumber: '' };
    appendRowByHeaderMap_(sheet, {
      id: 'HIS-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
      timestamp: nowIso_(),
      actor_name: String(act.name || 'Admin'),
      actor_role: String(act.role || 'ADMIN'),
      actor_wa: normalizeWa_(act.waNumber || ''),
      action: String(action || 'UPDATE'),
      entity_type: String(entityType || 'ORDER'),
      entity_id: String(entityId || ''),
      entity_label: String(entityLabel || ''),
      summary: String(summary || ''),
      changes_detail: String(changesDetail || ''),
      before_snapshot: beforeObj ? JSON.stringify(beforeObj).slice(0, 12000) : '',
      after_snapshot: afterObj ? JSON.stringify(afterObj).slice(0, 12000) : ''
    });
  } catch (e) {}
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

function getAdminBootstrapRev_() {
  try {
    var rev = CacheService.getScriptCache().get('tp_admin_bs_rev');
    return rev || '1';
  } catch (e) {
    return '1';
  }
}

function invalidateAdminBootstrapCache_() {
  try {
    var cache = CacheService.getScriptCache();
    cache.put('tp_admin_bs_rev', String(new Date().getTime()), 21600);
  } catch (e) {}
}

function readChunkedCache_(key) {
  try {
    var cache = CacheService.getScriptCache();
    var metaRaw = cache.get(key + '_m');
    if (!metaRaw) return null;
    var count = Number(metaRaw || 0);
    if (!count || count < 1 || count > 20) return null;
    var keys = [];
    for (var i = 0; i < count; i++) keys.push(key + '_' + i);
    var map = cache.getAll(keys);
    var joined = '';
    for (var j = 0; j < count; j++) {
      var part = map[key + '_' + j];
      if (part === undefined || part === null) return null;
      joined += part;
    }
    return JSON.parse(joined);
  } catch (e) {
    return null;
  }
}

function writeChunkedCache_(key, obj, ttlSec) {
  try {
    var str = JSON.stringify(obj);
    if (!str || str.length > 900000) return;
    var chunkSize = 85000;
    var chunks = {};
    var count = Math.ceil(str.length / chunkSize);
    if (count > 12) return;
    for (var i = 0; i < count; i++) {
      chunks[key + '_' + i] = str.slice(i * chunkSize, (i + 1) * chunkSize);
    }
    chunks[key + '_m'] = String(count);
    CacheService.getScriptCache().putAll(chunks, ttlSec || 90);
  } catch (e) {}
}

function clearPublicCache_() {
  try {
    CacheService.getScriptCache().remove('tp_public_bootstrap');
    invalidateAdminBootstrapCache_();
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
  if (st === 'LUNAS') return 'Sudah Dibayar';
  return 'Dalam Progres';
}

function formatNumberId_(num) {
  return String(Math.round(Number(num || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function normalizeProductAddons_(rawAddons) {
  var list = Array.isArray(rawAddons) ? rawAddons : [];
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var a = list[i] || {};
    var name = String(a.name || '').trim();
    if (!name) continue;
    out.push({
      id: String(a.id || ('ADD-' + (i + 1))).trim(),
      name: name,
      unit: String(a.unit || 'pcs').trim() || 'pcs',
      price: Math.max(0, Math.round(Number(a.price || 0)))
    });
  }
  return out;
}

function normalizeOrderItemAddons_(rawAddons) {
  var list = Array.isArray(rawAddons) ? rawAddons : [];
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var a = list[i] || {};
    var name = String(a.name || '').trim();
    if (!name) continue;
    var unit = String(a.unit || 'pcs').trim() || 'pcs';
    var unitPrice = Math.max(0, Math.round(Number(a.unitPrice || 0)));
    var qty = Math.max(1, Math.round(Number(a.qty || 1)));
    out.push({
      id: String(a.id || ('ADD-' + (i + 1))).trim(),
      name: name,
      unit: unit,
      unitPrice: unitPrice,
      qty: qty,
      subtotal: qty * unitPrice
    });
  }
  return out;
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
    addons: normalizeProductAddons_(safeJsonParse_(r.addons_json, [])),
    minOrder: Number(r.min_order || 1),
    leadTime: String(r.lead_time || ''),
    description: String(r.description || ''),
    imageKey: String(r.image_key || 'souvenir'),
    imageUrl: String(r.image_url || ''),
    imageFileId: String(r.image_file_id || ''),
    isActive: isTruthy_(r.is_active),
    sortOrder: Number(r.sort_order || 99),
    updatedAt: String(r.updated_at || '')
  };
}

function formatOrderOut_(r) {
  var rawItems = safeJsonParse_(r.items_json, []);
  var calc = computeOrderPricing_(rawItems, r.discount_type, r.discount_value, r.discount);
  var storedSubtotal = r.subtotal !== undefined && r.subtotal !== '' ? Number(r.subtotal) : calc.subtotal;
  var storedDiscount = r.discount !== undefined && r.discount !== '' ? Number(r.discount) : calc.discount;
  var storedGrandTotal = r.grand_total !== undefined && r.grand_total !== '' ? Number(r.grand_total) : calc.grandTotal;
  return {
    id: String(r.id),
    orderCode: String(r.order_code || ''),
    source: String(r.source || 'WEB'),
    customerName: String(r.customer_name || ''),
    customerGender: normalizeGender_(r.customer_gender || ''),
    customerWa: normalizeWa_(r.customer_wa || ''),
    customerAddress: String(r.customer_address || ''),
    items: calc.items,
    totalQty: Number(r.total_qty || calc.totalQty || 0),
    grossTotal: calc.grossTotal,
    itemDiscountTotal: calc.itemDiscountTotal,
    subtotal: storedSubtotal,
    discountType: calc.discountType,
    discountValue: calc.discountValue,
    discount: storedDiscount,
    grandTotal: storedGrandTotal,
    dpAmount: Number(r.dp_amount || 0),
    paidAmount: Number(r.paid_amount || 0),
    remainingAmount: Number(r.remaining_amount || 0),
    paymentStatus: String(r.payment_status || 'BELUM_BAYAR'),
    orderStatus: normalizeOrderStatus_(r.order_status || 'MENUNGGU_KONFIRMASI'),
    statusNote: String(r.status_note || ''),
    statusHistory: safeJsonParse_(r.status_history_json, []),
    notes: String(r.notes || ''),
    createdBy: String(r.created_by || ''),
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || '')
  };
}

function formatInvoiceOut_(r) {
  var rawItems = safeJsonParse_(r.items_json, []);
  var calc = computeOrderPricing_(rawItems, r.discount_type, r.discount_value, r.discount);
  var storedSubtotal = r.subtotal !== undefined && r.subtotal !== '' ? Number(r.subtotal) : calc.subtotal;
  var storedDiscount = r.discount !== undefined && r.discount !== '' ? Number(r.discount) : calc.discount;
  var storedGrandTotal = r.grand_total !== undefined && r.grand_total !== '' ? Number(r.grand_total) : calc.grandTotal;
  return {
    id: String(r.id),
    invoiceNumber: String(r.invoice_number || ''),
    orderId: String(r.order_id || ''),
    orderCode: String(r.order_code || ''),
    version: Number(r.version || 1),
    paymentStatus: String(r.payment_status || 'BELUM_BAYAR'),
    customerName: String(r.customer_name || ''),
    customerGender: normalizeGender_(r.customer_gender || ''),
    customerWa: normalizeWa_(r.customer_wa || ''),
    items: calc.items,
    totalQty: Number(r.total_qty || calc.totalQty || 0),
    grossTotal: calc.grossTotal,
    itemDiscountTotal: calc.itemDiscountTotal,
    subtotal: storedSubtotal,
    discountType: calc.discountType,
    discountValue: calc.discountValue,
    discount: storedDiscount,
    grandTotal: storedGrandTotal,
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

function formatCustomerOut_(r) {
  return {
    id: String(r.id),
    name: String(r.name || ''),
    gender: normalizeGender_(r.gender || ''),
    waNumber: normalizeWa_(r.wa_number || ''),
    address: String(r.address || ''),
    completedOrderCount: Number(r.completed_order_count || 0),
    totalOrderCount: Number(r.total_order_count || 0),
    totalSpent: Number(r.total_spent || 0),
    broadcastCount: Number(r.broadcast_count || 0),
    lastBroadcastAt: String(r.last_broadcast_at || ''),
    lastOrderAt: String(r.last_order_at || ''),
    notes: String(r.notes || ''),
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || '')
  };
}

function formatLeadOut_(r) {
  return {
    id: String(r.id),
    name: String(r.name || ''),
    gender: normalizeGender_(r.gender || ''),
    waNumber: normalizeWa_(r.wa_number || ''),
    category: String(r.category || 'Calon Pelanggan'),
    source: String(r.source || ''),
    notes: String(r.notes || ''),
    broadcastCount: Number(r.broadcast_count || 0),
    lastBroadcastAt: String(r.last_broadcast_at || ''),
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || '')
  };
}

function formatAdminOut_(r) {
  return {
    id: String(r.id),
    name: String(r.name || ''),
    waNumber: normalizeWa_(r.wa_number || ''),
    role: String(r.role || 'ADMIN'),
    isActive: isTruthy_(r.is_active),
    hasPassword: Boolean(String(r.password_hash || '').trim() || String(r.password || '').trim()),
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

function formatActivityHistoryOut_(r) {
  return {
    id: String(r.id),
    timestamp: String(r.timestamp || ''),
    actorName: String(r.actor_name || ''),
    actorRole: String(r.actor_role || ''),
    actorWa: normalizeWa_(r.actor_wa || ''),
    action: String(r.action || 'UPDATE'),
    entityType: String(r.entity_type || ''),
    entityId: String(r.entity_id || ''),
    entityLabel: String(r.entity_label || ''),
    summary: String(r.summary || ''),
    changesDetail: String(r.changes_detail || ''),
    beforeSnapshot: String(r.before_snapshot || ''),
    afterSnapshot: String(r.after_snapshot || '')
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

/* ========================================================================== *
 * 16. HELPER DISKON (%) & POTONGAN HARGA (RP) — PER ITEM & TOTAL PESANAN
 * ========================================================================== */

function normalizeDiscountType_(raw) {
  var s = String(raw || '').trim().toUpperCase();
  if (s === 'PERCENT' || s === 'PERSEN' || s === '%') return 'PERCENT';
  if (s === 'AMOUNT' || s === 'POTONGAN' || s === 'NOMINAL' || s === 'RP') return 'AMOUNT';
  return 'NONE';
}

function computeOrderItemPricing_(raw) {
  var qty = Math.max(1, Math.round(Number(raw.qty || 1)));
  var unitPrice = Math.max(0, Math.round(Number(raw.unitPrice || 0)));
  var addons = normalizeOrderItemAddons_(raw.addons);
  var addonsTotal = 0;
  for (var ai = 0; ai < addons.length; ai++) {
    addonsTotal += addons[ai].subtotal;
  }
  var grossSubtotal = qty * unitPrice + addonsTotal;

  var discountType = normalizeDiscountType_(raw.discountType);
  var discountValue = Math.max(0, Number(raw.discountValue || 0));
  var discountAmount = 0;

  if (discountType === 'PERCENT') {
    discountValue = Math.min(100, Math.max(0, Math.round(discountValue * 100) / 100));
    discountAmount = Math.min(grossSubtotal, Math.round((grossSubtotal * discountValue) / 100));
    if (discountValue <= 0) {
      discountType = 'NONE';
      discountValue = 0;
      discountAmount = 0;
    }
  } else if (discountType === 'AMOUNT') {
    discountValue = Math.min(grossSubtotal, Math.round(discountValue));
    discountAmount = discountValue;
    if (discountValue <= 0) {
      discountType = 'NONE';
      discountValue = 0;
      discountAmount = 0;
    }
  } else if (Number(raw.discountAmount || 0) > 0) {
    discountType = 'AMOUNT';
    discountValue = Math.min(grossSubtotal, Math.round(Number(raw.discountAmount || 0)));
    discountAmount = discountValue;
  } else {
    discountType = 'NONE';
    discountValue = 0;
    discountAmount = 0;
  }

  var subtotal = Math.max(0, grossSubtotal - discountAmount);

  var out = {
    productId: String(raw.productId || 'custom'),
    productName: String(raw.productName || 'Produk Custom'),
    sizeSpec: String(raw.sizeSpec || '-'),
    qty: qty,
    unit: String(raw.unit || 'pcs'),
    unitPrice: unitPrice,
    grossSubtotal: grossSubtotal,
    discountType: discountType,
    discountValue: discountValue,
    discountAmount: discountAmount,
    subtotal: subtotal
  };
  if (addons.length > 0) {
    out.addons = addons;
  }
  return out;
}

function computeOrderPricing_(rawItems, orderDiscountTypeRaw, orderDiscountValueRaw, legacyDiscountAmount) {
  var list = Array.isArray(rawItems) ? rawItems : [];
  var items = [];
  var totalQty = 0;
  var grossTotal = 0;
  var itemDiscountTotal = 0;
  var subtotal = 0;

  for (var i = 0; i < list.length; i++) {
    var computed = computeOrderItemPricing_(list[i] || {});
    items.push(computed);
    totalQty += computed.qty;
    grossTotal += computed.grossSubtotal;
    itemDiscountTotal += computed.discountAmount;
    subtotal += computed.subtotal;
  }

  var discountType = normalizeDiscountType_(orderDiscountTypeRaw);
  var discountValue = Math.max(0, Number(orderDiscountValueRaw || 0));
  var discount = 0;

  if (discountType === 'NONE' && !orderDiscountTypeRaw && Number(legacyDiscountAmount || 0) > 0) {
    discountType = 'AMOUNT';
    discountValue = Number(legacyDiscountAmount || 0);
  }

  if (discountType === 'PERCENT') {
    discountValue = Math.min(100, Math.max(0, Math.round(discountValue * 100) / 100));
    discount = Math.min(subtotal, Math.round((subtotal * discountValue) / 100));
    if (discountValue <= 0) {
      discountType = 'NONE';
      discountValue = 0;
      discount = 0;
    }
  } else if (discountType === 'AMOUNT') {
    discountValue = Math.min(subtotal, Math.round(discountValue));
    discount = discountValue;
    if (discountValue <= 0) {
      discountType = 'NONE';
      discountValue = 0;
      discount = 0;
    }
  } else {
    discountType = 'NONE';
    discountValue = 0;
    discount = 0;
  }

  var grandTotal = Math.max(0, subtotal - discount);

  return {
    items: items,
    totalQty: totalQty,
    grossTotal: grossTotal,
    itemDiscountTotal: itemDiscountTotal,
    subtotal: subtotal,
    discountType: discountType,
    discountValue: discountValue,
    discount: discount,
    grandTotal: grandTotal
  };
}

function formatDiscountText_(discountType, discountValue, discountAmount) {
  var type = normalizeDiscountType_(discountType);
  var val = Number(discountValue || 0);
  var amt = Math.round(Number(discountAmount || 0));
  if (type === 'PERCENT' && val > 0) {
    return amt > 0 ? ('Diskon ' + val + '% (-Rp ' + formatNumberId_(amt) + ')') : ('Diskon ' + val + '%');
  }
  if ((type === 'AMOUNT' && val > 0) || amt > 0) {
    return 'Potongan -Rp ' + formatNumberId_(amt > 0 ? amt : val);
  }
  return '';
}

/* ========================================================================== *
 * 17. BACKUP OTOMATIS HARIAN SPREADSHEET (00.00 · RETENSI 14 HARI)
 *     Murni menyalin seluruh spreadsheet asli ke folder Drive Backup
 *     dan otomatis memindahkan salinan >14 hari ke Sampah Drive.
 * ========================================================================== */

/**
 * Dipanggil otomatis oleh pemicu harian Google Apps Script pukul 00.00.
 * Fungsi ini murni hanya membuat salinan utuh spreadsheet asli dan membersihkan salinan >14 hari.
 */
function runDailySpreadsheetBackup() {
  return executeSpreadsheetBackup_({ manual: false });
}

function executeSpreadsheetBackup_(options) {
  var opts = options || {};
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var settingsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS);
    var settingsMap = readSettingsMap_(settingsSheet);
    var props = PropertiesService.getScriptProperties();

    var rawFolderInput = opts.backupFolderId || settingsMap.backup_folder_id || props.getProperty('BACKUP_FOLDER_ID') || '';
    var folderId = extractDriveFolderId_(rawFolderInput);
    if (!folderId) {
      throw new Error('Link atau ID Folder Google Drive Backup belum diatur oleh Super Admin.');
    }

    var backupFolder;
    try {
      backupFolder = DriveApp.getFolderById(folderId);
    } catch (err) {
      throw new Error('Folder Google Drive Backup tidak dapat diakses. Pastikan ID/link folder benar dan dimiliki akun Google ini.');
    }

    var retentionDays = Math.min(90, Math.max(1, Number(opts.retentionDays || settingsMap.backup_retention_days || 14)));
    var tz = ss.getSpreadsheetTimeZone() || 'Asia/Makassar';
    var nowDate = new Date();
    var dateStr = Utilities.formatDate(nowDate, tz, 'yyyy-MM-dd');
    var timeStr = Utilities.formatDate(nowDate, tz, 'HHmm');
    var safeBrand = String(settingsMap.business_name || ss.getName() || 'Tarbiyah_Printing')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'Tarbiyah_Printing';

    var baseDailyName = 'BACKUP_' + safeBrand + '_' + dateStr;
    var targetFileName = opts.manual ? (baseDailyName + '_' + timeStr) : baseDailyName;

    // Jika backup terjadwal harian menemukan file backup dengan tanggal persis sama, pindahkan versi sebelumnya ke Sampah agar 1 hari = 1 salinan bersih
    if (!opts.manual) {
      var existingSameDay = backupFolder.getFilesByName(baseDailyName);
      while (existingSameDay.hasNext()) {
        var dupFile = existingSameDay.next();
        if (dupFile.getMimeType() === MimeType.GOOGLE_SHEETS) {
          dupFile.setTrashed(true);
        }
      }
    }

    // Murni menyalin file Spreadsheet asli beserta seluruh sheet, isi, rumus, dan formatnya
    var sourceFile = DriveApp.getFileById(ss.getId());
    var copiedFile = sourceFile.makeCopy(targetFileName, backupFolder);

    // Pembersihan otomatis: hanya kelola file Google Sheets berawalan "BACKUP_" di folder backup ini
    // Simpan maksimal 14 hari terakhir (dan maksimal 14 file terbaru) — sisanya otomatis dipindahkan ke Sampah Drive
    var backupFiles = listBackupFilesInFolder_(backupFolder);
    var cutoffMs = nowDate.getTime() - (retentionDays * 24 * 60 * 60 * 1000);
    var trashedCount = 0;
    var keptFiles = [];

    for (var i = 0; i < backupFiles.length; i++) {
      var item = backupFiles[i];
      var isTooOld = item.createdMs < cutoffMs;
      var exceedsLimit = i >= retentionDays;
      if ((isTooOld || exceedsLimit) && item.id !== copiedFile.getId()) {
        try {
          DriveApp.getFileById(item.id).setTrashed(true);
          trashedCount++;
        } catch (e) {}
      } else {
        keptFiles.push({
          id: item.id,
          name: item.name,
          url: item.url,
          createdAt: item.createdAt,
          sizeBytes: item.sizeBytes
        });
      }
    }

    var nowIso = nowIso_();
    upsertSetting_(settingsSheet, 'backup_folder_id', folderId);
    upsertSetting_(settingsSheet, 'backup_retention_days', String(retentionDays));
    upsertSetting_(settingsSheet, 'backup_last_run_at', nowIso);
    upsertSetting_(settingsSheet, 'backup_last_file_name', copiedFile.getName());
    upsertSetting_(settingsSheet, 'backup_last_file_url', copiedFile.getUrl());
    props.setProperty('BACKUP_FOLDER_ID', folderId);

    var actor = opts.session || { name: 'Sistem Backup Otomatis (00.00)', role: 'SYSTEM', waNumber: '' };
    logActivity_(
      ss,
      actor,
      'BACKUP',
      'BACKUP',
      copiedFile.getId(),
      copiedFile.getName(),
      (opts.manual ? 'Backup manual spreadsheet berhasil dibuat: ' : 'Backup otomatis harian 00.00 berhasil dibuat: ') + copiedFile.getName(),
      'Folder: ' + backupFolder.getName() + ' · Tersimpan: ' + keptFiles.length + '/' + retentionDays + ' file' + (trashedCount > 0 ? (' · Dihapus otomatis (> ' + retentionDays + ' hari): ' + trashedCount + ' file') : ''),
      null,
      null
    );

    return {
      ok: true,
      backupFolderId: folderId,
      backupFolderName: backupFolder.getName(),
      backupFolderUrl: backupFolder.getUrl(),
      backupEnabled: isTruthy_(readSettingsMap_(settingsSheet).backup_enabled),
      triggerActive: hasDailyBackupTrigger_(),
      retentionDays: retentionDays,
      lastRunAt: nowIso,
      lastFileName: copiedFile.getName(),
      lastFileUrl: copiedFile.getUrl(),
      trashedCount: trashedCount,
      files: keptFiles,
      message: 'Salinan spreadsheet "' + copiedFile.getName() + '" berhasil disimpan ke Google Drive.' + (trashedCount > 0 ? (' (' + trashedCount + ' salinan lama >' + retentionDays + ' hari dibersihkan otomatis).') : '')
    };
  });
}

function listBackupFilesInFolder_(folder) {
  var result = [];
  var iter = folder.getFilesByType(MimeType.GOOGLE_SHEETS);
  while (iter.hasNext()) {
    var f = iter.next();
    if (f.isTrashed()) continue;
    var name = String(f.getName() || '');
    if (name.indexOf('BACKUP_') !== 0) continue;
    var created = f.getDateCreated();
    result.push({
      id: f.getId(),
      name: name,
      url: f.getUrl(),
      createdAt: created ? created.toISOString() : '',
      createdMs: created ? created.getTime() : 0,
      sizeBytes: Number(f.getSize() || 0)
    });
  }
  result.sort(function (a, b) {
    return b.createdMs - a.createdMs;
  });
  return result;
}

function hasDailyBackupTrigger_() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'runDailySpreadsheetBackup') {
      return true;
    }
  }
  return false;
}

function handleGetBackupStatus_(data) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));
  var props = PropertiesService.getScriptProperties();
  var folderId = extractDriveFolderId_((data && data.backupFolderId) || settingsMap.backup_folder_id || props.getProperty('BACKUP_FOLDER_ID') || '');
  var retentionDays = Math.min(90, Math.max(1, Number(settingsMap.backup_retention_days || 14)));
  var triggerActive = hasDailyBackupTrigger_();
  var files = [];
  var folderName = '';
  var folderUrl = '';
  var note = '';

  if (folderId) {
    try {
      var folder = DriveApp.getFolderById(folderId);
      folderName = folder.getName();
      folderUrl = folder.getUrl();
      files = listBackupFilesInFolder_(folder).slice(0, 30).map(function (it) {
        return {
          id: it.id,
          name: it.name,
          url: it.url,
          createdAt: it.createdAt,
          sizeBytes: it.sizeBytes
        };
      });
    } catch (err) {
      note = 'Folder Drive Backup tidak dapat diakses. Periksa kembali ID/link folder.';
    }
  }

  return {
    ok: true,
    backupFolderId: folderId,
    backupFolderName: folderName,
    backupFolderUrl: folderUrl,
    backupEnabled: isTruthy_(settingsMap.backup_enabled),
    triggerActive: triggerActive,
    retentionDays: retentionDays,
    lastRunAt: settingsMap.backup_last_run_at || '',
    lastFileName: settingsMap.backup_last_file_name || '',
    lastFileUrl: settingsMap.backup_last_file_url || '',
    files: files,
    message: note
  };
}

function handleConfigureBackupTrigger_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var settingsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS);
    var settingsMap = readSettingsMap_(settingsSheet);
    var props = PropertiesService.getScriptProperties();

    var enabled = isTruthy_(data.enabled);
    var folderId = extractDriveFolderId_(data.backupFolderId || settingsMap.backup_folder_id || props.getProperty('BACKUP_FOLDER_ID') || '');
    var retentionDays = Math.min(90, Math.max(1, Number(data.retentionDays || settingsMap.backup_retention_days || 14)));

    if (enabled) {
      if (!folderId) {
        throw new Error('Masukkan Link atau ID Folder Google Drive Backup terlebih dahulu sebelum mengaktifkan jadwal 00.00.');
      }
      try {
        DriveApp.getFolderById(folderId);
      } catch (err) {
        throw new Error('Folder Google Drive Backup tidak dapat diakses. Pastikan folder ada dan dapat dibuka akun Google Anda.');
      }
    }

    // Hapus pemicu backup lama agar tidak pernah terduplikasi
    var triggers = ScriptApp.getProjectTriggers();
    for (var i = 0; i < triggers.length; i++) {
      if (triggers[i].getHandlerFunction() === 'runDailySpreadsheetBackup') {
        ScriptApp.deleteTrigger(triggers[i]);
      }
    }

    if (enabled) {
      ScriptApp.newTrigger('runDailySpreadsheetBackup')
        .timeBased()
        .everyDays(1)
        .atHour(0)
        .nearMinute(0)
        .create();
    }

    if (folderId) {
      upsertSetting_(settingsSheet, 'backup_folder_id', folderId);
      props.setProperty('BACKUP_FOLDER_ID', folderId);
    }
    upsertSetting_(settingsSheet, 'backup_enabled', enabled ? 'true' : 'false');
    upsertSetting_(settingsSheet, 'backup_retention_days', String(retentionDays));

    logActivity_(
      ss,
      session,
      'SETTINGS',
      'BACKUP',
      'BACKUP_TRIGGER',
      'Jadwal Backup Harian 00.00',
      enabled
        ? ('Jadwal backup harian otomatis pukul 00.00 diaktifkan (retensi ' + retentionDays + ' hari).')
        : 'Jadwal backup harian otomatis dinonaktifkan.',
      'Folder ID: ' + (folderId || '-'),
      null,
      null
    );

    var status = handleGetBackupStatus_({ backupFolderId: folderId });
    status.message = enabled
      ? ('Jadwal backup otomatis setiap hari pukul 00.00 aktif (simpan ' + retentionDays + ' hari terakhir).')
      : 'Jadwal backup otomatis harian dinonaktifkan.';
    return status;
  });
}

function handleRunBackupNow_(data, session) {
  return executeSpreadsheetBackup_({
    manual: true,
    backupFolderId: data && data.backupFolderId ? data.backupFolderId : '',
    retentionDays: data && data.retentionDays ? data.retentionDays : 14,
    session: session
  });
}

/* ========================================================================== *
 * 12. MODUL PENGELUARAN & KATEGORI PENGELUARAN (DINAMIS & TERURUT)
 * ========================================================================== */

var DEFAULT_EXPENSE_CATEGORIES_ = [
  { id: 'expcat-bahan', name: 'Bahan Baku & Kertas', order: 1 },
  { id: 'expcat-tinta', name: 'Tinta & Toner', order: 2 },
  { id: 'expcat-operasional', name: 'Operasional & Listrik', order: 3 },
  { id: 'expcat-gaji', name: 'Gaji & Komisi', order: 4 },
  { id: 'expcat-mesin', name: 'Perawatan Mesin', order: 5 },
  { id: 'expcat-transport', name: 'Transportasi & Ongkir', order: 6 },
  { id: 'expcat-lain', name: 'Lain-lain', order: 7 }
];

function readExpenseCategories_(settingsMap, expenses) {
  var saved = safeJsonParse_(settingsMap.expense_categories_json, null);
  var list = [];
  if (Array.isArray(saved) && saved.length > 0) {
    for (var i = 0; i < saved.length; i++) {
      var item = saved[i] || {};
      var name = String(item.name || '').trim();
      if (!name) continue;
      list.push({
        id: String(item.id || ('expcat-' + (i + 1))),
        name: name,
        order: Number(item.order || (i + 1))
      });
    }
  } else {
    list = DEFAULT_EXPENSE_CATEGORIES_.map(function (c) {
      return { id: c.id, name: c.name, order: c.order };
    });
  }

  // Pastikan kategori yang sudah dipakai pada catatan pengeluaran tetap muncul
  var seen = {};
  for (var j = 0; j < list.length; j++) {
    seen[list[j].name.toLowerCase()] = true;
  }
  if (Array.isArray(expenses)) {
    for (var k = 0; k < expenses.length; k++) {
      var catName = String(expenses[k].category || '').trim();
      if (catName && !seen[catName.toLowerCase()]) {
        seen[catName.toLowerCase()] = true;
        list.push({
          id: 'expcat-' + Utilities.getUuid().slice(0, 6).toLowerCase(),
          name: catName,
          order: list.length + 1
        });
      }
    }
  }

  list.sort(function (a, b) { return a.order - b.order; });
  for (var m = 0; m < list.length; m++) {
    list[m].order = m + 1;
  }
  return list;
}

function formatExpenseOut_(row) {
  return {
    id: String(row.id || ''),
    date: String(row.date || '').slice(0, 10),
    category: String(row.category || 'Lain-lain'),
    detail: String(row.detail || ''),
    qty: Math.max(0, Number(row.qty || 1)),
    unit: String(row.unit || 'pcs'),
    nominal: Math.max(0, Math.round(Number(row.nominal || 0))),
    createdBy: String(row.created_by || 'Admin'),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || '')
  };
}

function handleSaveExpenseCategories_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var settingsSheet = ensureSheetWithHeaders_(ss, TP_CONFIG.SHEETS.SETTINGS, TP_HEADERS.Settings);
    var rawList = Array.isArray(data.categories) ? data.categories : [];
    var cleaned = [];
    var seen = {};

    for (var i = 0; i < rawList.length; i++) {
      var c = rawList[i] || {};
      var name = String(c.name || '').trim();
      if (!name) continue;
      var lower = name.toLowerCase();
      if (seen[lower]) continue;
      seen[lower] = true;
      cleaned.push({
        id: String(c.id || ('expcat-' + Utilities.getUuid().slice(0, 6).toLowerCase())),
        name: name,
        order: cleaned.length + 1
      });
    }

    if (cleaned.length === 0) {
      throw new Error('Minimal harus ada satu kategori pengeluaran.');
    }

    upsertSetting_(settingsSheet, 'expense_categories_json', JSON.stringify(cleaned));
    invalidateAdminBootstrapCache_();

    logActivity_(
      ss,
      session,
      'UPDATE',
      'SETTINGS',
      'EXPENSE_CATEGORIES',
      'Kategori Pengeluaran',
      'Memperbarui daftar & urutan kategori pengeluaran (' + cleaned.length + ' kategori).',
      cleaned.map(function (x) { return x.name; }).join(', '),
      null,
      cleaned
    );

    return {
      ok: true,
      expenseCategories: cleaned
    };
  });
}

function handleSaveExpense_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ensureSheetWithHeaders_(ss, TP_CONFIG.SHEETS.EXPENSES, TP_HEADERS.Expenses);
    var now = nowIso_();

    var dateVal = String(data.date || '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateVal)) {
      dateVal = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Makassar', 'yyyy-MM-dd');
    }
    var category = String(data.category || '').trim();
    if (!category) throw new Error('Kategori pengeluaran wajib dipilih.');

    var detail = String(data.detail || '').trim();
    var qty = Number(data.qty || 1);
    if (!isFinite(qty) || qty <= 0) qty = 1;
    var unit = String(data.unit || 'pcs').trim() || 'pcs';
    var nominal = Math.max(0, Math.round(Number(data.nominal || 0)));
    if (nominal <= 0) throw new Error('Nominal pengeluaran harus lebih dari Rp0.');

    var rows = readSheetAsObjects_(sheet);
    var existing = null;
    var id = String(data.id || '').trim();
    if (id) {
      for (var i = 0; i < rows.length; i++) {
        if (String(rows[i].id) === id) {
          existing = rows[i];
          break;
        }
      }
    }

    var record = {
      id: existing ? String(existing.id) : ('EXP-' + Utilities.getUuid().slice(0, 8).toUpperCase()),
      date: dateVal,
      category: category,
      detail: detail,
      qty: qty,
      unit: unit,
      nominal: nominal,
      created_by: existing ? String(existing.created_by || session.name) : session.name,
      created_at: existing ? String(existing.created_at || now) : now,
      updated_at: now
    };

    if (existing) {
      updateRowByKey_(sheet, 'id', record.id, record);
    } else {
      appendRowByHeaderMap_(sheet, record);
    }
    invalidateAdminBootstrapCache_();

    var out = formatExpenseOut_(record);
    logActivity_(
      ss,
      session,
      existing ? 'UPDATE' : 'CREATE',
      'EXPENSE',
      out.id,
      out.category + ' (' + out.date + ')',
      (existing ? 'Memperbarui' : 'Mencatat') + ' pengeluaran ' + out.category + ' sebesar Rp ' + formatNumberId_(out.nominal) + '.',
      (out.detail ? out.detail + ' · ' : '') + out.qty + ' ' + out.unit,
      existing ? formatExpenseOut_(existing) : null,
      out
    );

    return { ok: true, expense: out };
  });
}

function handleDeleteExpense_(data, session) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ensureSheetWithHeaders_(ss, TP_CONFIG.SHEETS.EXPENSES, TP_HEADERS.Expenses);
    var id = String(data.id || '').trim();
    if (!id) throw new Error('ID pengeluaran tidak ditemukan.');

    var rows = readSheetAsObjects_(sheet);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].id) === id) {
        target = rows[i];
        break;
      }
    }
    if (!target) throw new Error('Data pengeluaran sudah tidak tersedia.');

    deleteRowByKey_(sheet, 'id', id);
    invalidateAdminBootstrapCache_();

    logActivity_(
      ss,
      session,
      'DELETE',
      'EXPENSE',
      id,
      String(target.category || 'Pengeluaran') + ' (' + String(target.date || '') + ')',
      'Menghapus catatan pengeluaran ' + String(target.category || '') + ' Rp ' + formatNumberId_(target.nominal) + '.',
      String(target.detail || '-'),
      formatExpenseOut_(target),
      null
    );

    return { ok: true };
  });
}

/* ========================================================================== *
 * 13. ANTREAN BROADCAST SERVER-SIDE PERSISTEN (TETAP JALAN WALAU TAB DITUTUP)
 * ========================================================================== */

function formatBroadcastJobOut_(row) {
  return {
    id: String(row.id || ''),
    title: String(row.title || 'Broadcast WhatsApp'),
    audience: String(row.audience || 'CUSTOMER') === 'PROSPECT' ? 'PROSPECT' : 'CUSTOMER',
    status: String(row.status || 'COMPLETED').toUpperCase(),
    delaySeconds: Math.max(1, Number(row.delay_seconds || 10)),
    totalCount: Math.max(0, Number(row.total_count || 0)),
    sentCount: Math.max(0, Number(row.sent_count || 0)),
    successCount: Math.max(0, Number(row.success_count || 0)),
    failedCount: Math.max(0, Number(row.failed_count || 0)),
    templatePreview: String(row.template_preview || ''),
    mediaUrl: String(row.media_url || ''),
    mediaName: String(row.media_name || ''),
    mediaMimetype: String(row.media_mimetype || ''),
    startedAt: String(row.started_at || ''),
    estimatedFinishAt: String(row.estimated_finish_at || ''),
    nextSendAt: String(row.next_send_at || ''),
    completedAt: String(row.completed_at || ''),
    createdBy: String(row.created_by || 'Admin'),
    updatedAt: String(row.updated_at || ''),
    lastError: String(row.last_error || '')
  };
}

function formatBroadcastQueueItemOut_(row) {
  return {
    id: String(row.id || ''),
    jobId: String(row.job_id || ''),
    seq: Number(row.seq || 0),
    recipientName: String(row.recipient_name || ''),
    waNumber: normalizeWa_(row.wa_number || ''),
    message: String(row.message || ''),
    status: String(row.status || 'PENDING').toUpperCase(),
    sentAt: String(row.sent_at || ''),
    info: String(row.info || '')
  };
}

function ensureBroadcastTrigger_() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'processBroadcastQueueTrigger') {
      return true;
    }
  }
  ScriptApp.newTrigger('processBroadcastQueueTrigger')
    .timeBased()
    .everyMinutes(1)
    .create();
  return true;
}

function cleanupBroadcastTriggerIfIdle_(ss) {
  var jobsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.BROADCAST_JOBS);
  var hasRunning = false;
  if (jobsSheet) {
    var jobs = readSheetAsObjects_(jobsSheet);
    for (var i = 0; i < jobs.length; i++) {
      if (String(jobs[i].status || '').toUpperCase() === 'RUNNING') {
        hasRunning = true;
        break;
      }
    }
  }
  if (!hasRunning) {
    var triggers = ScriptApp.getProjectTriggers();
    for (var t = 0; t < triggers.length; t++) {
      if (triggers[t].getHandlerFunction() === 'processBroadcastQueueTrigger') {
        try {
          ScriptApp.deleteTrigger(triggers[t]);
        } catch (e) {}
      }
    }
  }
}

function handleCreateBroadcastJob_(data, session) {
  var createdJob = null;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));

  var recipients = Array.isArray(data.recipients) ? data.recipients : [];
  if (recipients.length === 0) {
    throw new Error('Daftar penerima broadcast kosong.');
  }

  var audience = String(data.audience || 'CUSTOMER').toUpperCase() === 'PROSPECT' ? 'PROSPECT' : 'CUSTOMER';
  var delaySeconds = Math.min(3600, Math.max(3, Math.round(Number(data.delaySeconds || 10))));
  var title = String(data.title || '').trim() ||
    ('Broadcast ' + (audience === 'CUSTOMER' ? 'Pelanggan' : 'Calon Pelanggan') + ' (' + recipients.length + ' kontak)');
  var templatePreview = String(data.templatePreview || (recipients[0] && recipients[0].message) || '').slice(0, 320);

  // Jika ada lampiran base64, unggah sekali saja ke Google Drive agar seluruh antrean memakai 1 tautan stabil
  var mediaUrl = String(data.mediaUrl || '').trim();
  var mediaName = String(data.mediaFilename || data.mediaName || '').trim();
  var mediaMimetype = String(data.mediaMimetype || '').trim();
  if (!mediaUrl && data.mediaBase64) {
    mediaUrl = saveBase64MediaToDrive_(settingsMap, data.mediaBase64, mediaMimetype || 'application/octet-stream', mediaName || 'lampiran_broadcast');
  }

  withLock_(function () {
    var jobsSheet = ensureSheetWithHeaders_(ss, TP_CONFIG.SHEETS.BROADCAST_JOBS, TP_HEADERS.BroadcastJobs);
    var queueSheet = ensureSheetWithHeaders_(ss, TP_CONFIG.SHEETS.BROADCAST_QUEUE, TP_HEADERS.BroadcastQueue);

    var nowMs = new Date().getTime();
    var nowIso = new Date(nowMs).toISOString();
    var totalDurationMs = Math.max(0, recipients.length - 1) * delaySeconds * 1000;
    var estFinishIso = new Date(nowMs + totalDurationMs).toISOString();
    var jobId = 'BCJ-' + Utilities.getUuid().slice(0, 8).toUpperCase();

    var jobRow = {
      id: jobId,
      title: title,
      audience: audience,
      status: 'RUNNING',
      delay_seconds: delaySeconds,
      total_count: recipients.length,
      sent_count: 0,
      success_count: 0,
      failed_count: 0,
      template_preview: templatePreview,
      media_url: mediaUrl,
      media_name: mediaName,
      media_mimetype: mediaMimetype,
      started_at: nowIso,
      estimated_finish_at: estFinishIso,
      next_send_at: nowIso,
      completed_at: '',
      created_by: session.name,
      updated_at: nowIso,
      last_error: ''
    };
    appendRowByHeaderMap_(jobsSheet, jobRow);

    // Tulis seluruh penerima ke sheet BroadcastQueue secara batch (jauh lebih cepat daripada per baris)
    var qHeaders = queueSheet.getRange(1, 1, 1, queueSheet.getLastColumn()).getValues()[0].map(function (h) {
      return String(h).trim();
    });
    var rowsToWrite = [];
    for (var i = 0; i < recipients.length; i++) {
      var r = recipients[i] || {};
      var wa = normalizeWa_(r.waNumber || '');
      var itemObj = {
        id: 'BCQ-' + jobId.slice(4) + '-' + ('0000' + (i + 1)).slice(-4),
        job_id: jobId,
        seq: i + 1,
        recipient_name: String(r.name || wa),
        wa_number: wa,
        message: String(r.message || '').trim(),
        status: 'PENDING',
        sent_at: '',
        info: ''
      };
      var rowArr = [];
      for (var c = 0; c < qHeaders.length; c++) {
        var val = itemObj[qHeaders[c]];
        rowArr.push(val === undefined || val === null ? '' : val);
      }
      rowsToWrite.push(rowArr);
    }
    if (rowsToWrite.length > 0) {
      var startRow = queueSheet.getLastRow() + 1;
      queueSheet.getRange(startRow, 1, rowsToWrite.length, qHeaders.length).setValues(rowsToWrite);
    }

    ensureBroadcastTrigger_();
    invalidateAdminBootstrapCache_();
    createdJob = formatBroadcastJobOut_(jobRow);

    logActivity_(
      ss,
      session,
      'BROADCAST',
      'BROADCAST',
      jobId,
      title,
      'Memulai antrean broadcast server-side untuk ' + recipients.length + ' kontak (jeda ' + delaySeconds + ' detik).',
      'Perkiraan selesai: ' + estFinishIso,
      null,
      createdJob
    );
  });

  // Langsung kirim 1 penerima pertama agar pengguna langsung melihat progres bergerak dalam 1-2 detik
  try {
    processBroadcastQueueStep_(1, createdJob ? createdJob.id : '');
    var freshJobsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.BROADCAST_JOBS);
    if (freshJobsSheet && createdJob) {
      var allJobs = readSheetAsObjects_(freshJobsSheet);
      for (var k = 0; k < allJobs.length; k++) {
        if (String(allJobs[k].id) === createdJob.id) {
          createdJob = formatBroadcastJobOut_(allJobs[k]);
          break;
        }
      }
    }
  } catch (e) {}

  return {
    ok: true,
    job: createdJob
  };
}

function handleGetBroadcastJobs_(data) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var jobsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.BROADCAST_JOBS);
  var jobs = jobsSheet ? readSheetAsObjects_(jobsSheet).map(formatBroadcastJobOut_) : [];
  jobs.sort(function (a, b) {
    return String(b.startedAt || b.updatedAt).localeCompare(String(a.startedAt || a.updatedAt));
  });
  return {
    ok: true,
    jobs: jobs.slice(0, Number((data && data.limit) || 100))
  };
}

function handleGetBroadcastJobDetail_(data) {
  var jobId = String((data && data.jobId) || '').trim();
  if (!jobId) throw new Error('ID Broadcast tidak ditemukan.');
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var jobsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.BROADCAST_JOBS);
  var queueSheet = ss.getSheetByName(TP_CONFIG.SHEETS.BROADCAST_QUEUE);
  var job = null;
  if (jobsSheet) {
    var rows = readSheetAsObjects_(jobsSheet);
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].id) === jobId) {
        job = formatBroadcastJobOut_(rows[i]);
        break;
      }
    }
  }
  if (!job) throw new Error('Riwayat broadcast tidak ditemukan.');
  var items = [];
  if (queueSheet) {
    var qRows = readSheetAsObjects_(queueSheet);
    for (var j = 0; j < qRows.length; j++) {
      if (String(qRows[j].job_id) === jobId) {
        items.push(formatBroadcastQueueItemOut_(qRows[j]));
      }
    }
    items.sort(function (a, b) { return a.seq - b.seq; });
  }
  job.items = items;
  return { ok: true, job: job, items: items };
}

function handlePauseBroadcastJob_(data, session) {
  return withLock_(function () {
    var jobId = String(data.jobId || '').trim();
    if (!jobId) throw new Error('ID Broadcast wajib diisi.');
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var jobsSheet = ensureSheetWithHeaders_(ss, TP_CONFIG.SHEETS.BROADCAST_JOBS, TP_HEADERS.BroadcastJobs);
    var rows = readSheetAsObjects_(jobsSheet);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].id) === jobId) {
        target = rows[i];
        break;
      }
    }
    if (!target) throw new Error('Data broadcast tidak ditemukan.');
    if (String(target.status).toUpperCase() !== 'RUNNING') {
      return { ok: true, job: formatBroadcastJobOut_(target) };
    }
    var nowIso = nowIso_();
    updateRowByKey_(jobsSheet, 'id', jobId, {
      status: 'PAUSED',
      updated_at: nowIso
    });
    target.status = 'PAUSED';
    target.updated_at = nowIso;
    cleanupBroadcastTriggerIfIdle_(ss);
    invalidateAdminBootstrapCache_();
    logActivity_(
      ss,
      session,
      'BROADCAST',
      'BROADCAST',
      jobId,
      String(target.title || jobId),
      'Menjeda (Pause) pengiriman broadcast pada ' + target.sent_count + '/' + target.total_count + ' kontak.',
      'Status: RUNNING → PAUSED',
      null,
      null
    );
    return { ok: true, job: formatBroadcastJobOut_(target) };
  });
}

function handleResumeBroadcastJob_(data, session) {
  var updatedJob = null;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  withLock_(function () {
    var jobId = String(data.jobId || '').trim();
    if (!jobId) throw new Error('ID Broadcast wajib diisi.');
    var jobsSheet = ensureSheetWithHeaders_(ss, TP_CONFIG.SHEETS.BROADCAST_JOBS, TP_HEADERS.BroadcastJobs);
    var rows = readSheetAsObjects_(jobsSheet);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].id) === jobId) {
        target = rows[i];
        break;
      }
    }
    if (!target) throw new Error('Data broadcast tidak ditemukan.');
    if (String(target.status).toUpperCase() !== 'PAUSED') {
      updatedJob = formatBroadcastJobOut_(target);
      return;
    }
    var nowMs = new Date().getTime();
    var nowIso = new Date(nowMs).toISOString();
    var remaining = Math.max(0, Number(target.total_count || 0) - Number(target.sent_count || 0));
    var delaySec = Math.max(3, Number(target.delay_seconds || 10));
    var estFinishIso = new Date(nowMs + Math.max(0, remaining - 1) * delaySec * 1000).toISOString();

    updateRowByKey_(jobsSheet, 'id', jobId, {
      status: 'RUNNING',
      next_send_at: nowIso,
      estimated_finish_at: estFinishIso,
      updated_at: nowIso
    });
    target.status = 'RUNNING';
    target.next_send_at = nowIso;
    target.estimated_finish_at = estFinishIso;
    target.updated_at = nowIso;
    ensureBroadcastTrigger_();
    invalidateAdminBootstrapCache_();
    updatedJob = formatBroadcastJobOut_(target);

    logActivity_(
      ss,
      session,
      'BROADCAST',
      'BROADCAST',
      jobId,
      String(target.title || jobId),
      'Melanjutkan (Resume) pengiriman broadcast (' + remaining + ' kontak tersisa).',
      'Status: PAUSED → RUNNING',
      null,
      null
    );
  });

  // Langsung proses 1 pesan agar progres bergerak cepat
  try {
    if (updatedJob && updatedJob.status === 'RUNNING') {
      processBroadcastQueueStep_(1, updatedJob.id);
    }
  } catch (e) {}

  return { ok: true, job: updatedJob };
}

function handleCancelBroadcastJob_(data, session) {
  return withLock_(function () {
    var jobId = String(data.jobId || '').trim();
    if (!jobId) throw new Error('ID Broadcast wajib diisi.');
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var jobsSheet = ensureSheetWithHeaders_(ss, TP_CONFIG.SHEETS.BROADCAST_JOBS, TP_HEADERS.BroadcastJobs);
    var queueSheet = ensureSheetWithHeaders_(ss, TP_CONFIG.SHEETS.BROADCAST_QUEUE, TP_HEADERS.BroadcastQueue);
    var rows = readSheetAsObjects_(jobsSheet);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].id) === jobId) {
        target = rows[i];
        break;
      }
    }
    if (!target) throw new Error('Data broadcast tidak ditemukan.');

    var nowIso = nowIso_();
    updateRowByKey_(jobsSheet, 'id', jobId, {
      status: 'CANCELLED',
      completed_at: nowIso,
      updated_at: nowIso
    });

    // Tandai seluruh sisa item PENDING menjadi CANCELLED
    var qData = queueSheet.getDataRange().getValues();
    if (qData.length > 1) {
      var qHeaders = qData[0].map(function (h) { return String(h).trim(); });
      var jobCol = qHeaders.indexOf('job_id');
      var stCol = qHeaders.indexOf('status');
      var infoCol = qHeaders.indexOf('info');
      var changed = false;
      for (var r = 1; r < qData.length; r++) {
        if (String(qData[r][jobCol]) === jobId && String(qData[r][stCol]).toUpperCase() === 'PENDING') {
          qData[r][stCol] = 'CANCELLED';
          if (infoCol !== -1) qData[r][infoCol] = 'Dibatalkan oleh ' + session.name;
          changed = true;
        }
      }
      if (changed) {
        queueSheet.getRange(1, 1, qData.length, qHeaders.length).setValues(qData);
      }
    }

    target.status = 'CANCELLED';
    target.completed_at = nowIso;
    target.updated_at = nowIso;

    cleanupBroadcastTriggerIfIdle_(ss);
    invalidateAdminBootstrapCache_();

    logActivity_(
      ss,
      session,
      'BROADCAST',
      'BROADCAST',
      jobId,
      String(target.title || jobId),
      'Membatalkan pengiriman broadcast (' + target.sent_count + '/' + target.total_count + ' sudah terkirim).',
      'Status: CANCELLED',
      null,
      null
    );

    return { ok: true, job: formatBroadcastJobOut_(target) };
  });
}

function handleDeleteBroadcastJob_(data, session) {
  return withLock_(function () {
    var jobId = String(data.jobId || '').trim();
    if (!jobId) throw new Error('ID Broadcast wajib diisi.');
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var jobsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.BROADCAST_JOBS);
    var queueSheet = ss.getSheetByName(TP_CONFIG.SHEETS.BROADCAST_QUEUE);
    if (jobsSheet) {
      deleteRowByKey_(jobsSheet, 'id', jobId);
    }
    if (queueSheet) {
      var qData = queueSheet.getDataRange().getValues();
      if (qData.length > 1) {
        var headers = qData[0].map(function (h) { return String(h).trim(); });
        var jobCol = headers.indexOf('job_id');
        for (var r = qData.length - 1; r >= 1; r--) {
          if (String(qData[r][jobCol]) === jobId) {
            queueSheet.deleteRow(r + 1);
          }
        }
      }
    }
    cleanupBroadcastTriggerIfIdle_(ss);
    invalidateAdminBootstrapCache_();
    logActivity_(
      ss,
      session,
      'DELETE',
      'BROADCAST',
      jobId,
      jobId,
      'Menghapus arsip riwayat broadcast ' + jobId + '.',
      '',
      null,
      null
    );
    return { ok: true };
  });
}

/**
 * Fungsi Trigger Berjalan Otomatis Setiap 1 Menit di Server Google Apps Script.
 * Tetap berjalan 100% walaupun tab browser sudah ditutup.
 */
function processBroadcastQueueTrigger() {
  processBroadcastQueueStep_(25, '');
}

function processBroadcastQueueStep_(maxItemsThisRun, onlyJobId) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return;

  try {
    var startExecMs = new Date().getTime();
    var maxExecMs = 42000; // Batas aman per panggilan 1 menit agar tidak tumpang tindih
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var jobsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.BROADCAST_JOBS);
    var queueSheet = ss.getSheetByName(TP_CONFIG.SHEETS.BROADCAST_QUEUE);
    if (!jobsSheet || !queueSheet) {
      cleanupBroadcastTriggerIfIdle_(ss);
      return;
    }

    var settingsMap = readSettingsMap_(ss.getSheetByName(TP_CONFIG.SHEETS.SETTINGS));
    var processedTotal = 0;
    var limit = Math.max(1, Number(maxItemsThisRun || 20));

    while (processedTotal < limit && (new Date().getTime() - startExecMs) < maxExecMs) {
      var jobs = readSheetAsObjects_(jobsSheet);
      var activeJob = null;
      var nowMs = new Date().getTime();

      for (var i = 0; i < jobs.length; i++) {
        var jRow = jobs[i];
        if (onlyJobId && String(jRow.id) !== onlyJobId) continue;
        if (String(jRow.status || '').toUpperCase() !== 'RUNNING') continue;
        var nextMs = jRow.next_send_at ? new Date(jRow.next_send_at).getTime() : 0;
        if (!nextMs || isNaN(nextMs) || nextMs <= nowMs + 1500) {
          activeJob = jRow;
          break;
        }
      }

      if (!activeJob) break;

      var qRows = readSheetAsObjects_(queueSheet);
      var pendingItem = null;
      var remainingAfterThis = 0;
      for (var q = 0; q < qRows.length; q++) {
        if (String(qRows[q].job_id) === String(activeJob.id) && String(qRows[q].status).toUpperCase() === 'PENDING') {
          if (!pendingItem) {
            pendingItem = qRows[q];
          } else {
            remainingAfterThis++;
          }
        }
      }

      if (!pendingItem) {
        // Semua item selesai
        finalizeBroadcastJob_(ss, jobsSheet, activeJob);
        continue;
      }

      // Kirim 1 pesan ke WapiSender / Gateway
      var wa = normalizeWa_(pendingItem.wa_number || '');
      var msg = String(pendingItem.message || '').trim();
      var mediaUrl = String(activeJob.media_url || '').trim();
      var mediaOpts = mediaUrl ? {
        filename: String(activeJob.media_name || ''),
        mimetype: String(activeJob.media_mimetype || '')
      } : {};

      var sendRes = dispatchWhatsAppViaGateway_(settingsMap, wa, msg, mediaUrl, mediaOpts);
      var sentIso = nowIso_();
      var sentMs = new Date().getTime();

      updateRowByKey_(queueSheet, 'id', String(pendingItem.id), {
        status: sendRes.ok ? 'SENT' : 'FAILED',
        sent_at: sentIso,
        info: sendRes.ok ? (sendRes.info || 'Terkirim') : (sendRes.error || 'Gagal kirim')
      });

      if (sendRes.ok && wa) {
        incrementBroadcastCountForWa_(ss, wa, sentIso);
      }

      // Baca ulang status job saat ini untuk menghormati Pause/Cancel yang mungkin ditekan admin saat pengiriman berlangsung
      var freshJobs = readSheetAsObjects_(jobsSheet);
      var freshJob = activeJob;
      for (var f = 0; f < freshJobs.length; f++) {
        if (String(freshJobs[f].id) === String(activeJob.id)) {
          freshJob = freshJobs[f];
          break;
        }
      }

      var newSentCount = Number(freshJob.sent_count || 0) + 1;
      var newSuccessCount = Number(freshJob.success_count || 0) + (sendRes.ok ? 1 : 0);
      var newFailedCount = Number(freshJob.failed_count || 0) + (sendRes.ok ? 0 : 1);
      var delaySec = Math.max(3, Number(freshJob.delay_seconds || 10));
      var currentStatus = String(freshJob.status || 'RUNNING').toUpperCase();

      if (remainingAfterThis <= 0) {
        var donePatch = {
          sent_count: newSentCount,
          success_count: newSuccessCount,
          failed_count: newFailedCount,
          status: currentStatus === 'CANCELLED' ? 'CANCELLED' : 'COMPLETED',
          completed_at: sentIso,
          updated_at: sentIso,
          last_error: sendRes.ok ? String(freshJob.last_error || '') : String(sendRes.error || '')
        };
        updateRowByKey_(jobsSheet, 'id', String(activeJob.id), donePatch);
        if (donePatch.status === 'COMPLETED') {
          recordCompletedJobSummary_(ss, freshJob, newSuccessCount, newFailedCount, sentIso);
        }
      } else {
        var nextSendIso = new Date(sentMs + delaySec * 1000).toISOString();
        var estFinishIso = new Date(sentMs + remainingAfterThis * delaySec * 1000).toISOString();
        updateRowByKey_(jobsSheet, 'id', String(activeJob.id), {
          sent_count: newSentCount,
          success_count: newSuccessCount,
          failed_count: newFailedCount,
          next_send_at: nextSendIso,
          estimated_finish_at: estFinishIso,
          updated_at: sentIso,
          last_error: sendRes.ok ? String(freshJob.last_error || '') : String(sendRes.error || '')
        });
      }

      invalidateAdminBootstrapCache_();
      processedTotal++;

      // Jika jeda singkat (<= 20 detik) dan masih ada sisa item & waktu eksekusi, tunggu sebentar lalu lanjut di siklus yang sama
      if (
        processedTotal < limit &&
        remainingAfterThis > 0 &&
        currentStatus === 'RUNNING' &&
        delaySec <= 20 &&
        (new Date().getTime() - startExecMs) + (delaySec * 1000) < maxExecMs
      ) {
        Utilities.sleep(delaySec * 1000);
      } else if (onlyJobId) {
        break;
      }
    }

    cleanupBroadcastTriggerIfIdle_(ss);
  } finally {
    lock.releaseLock();
  }
}

function finalizeBroadcastJob_(ss, jobsSheet, jobRow) {
  var nowIso = nowIso_();
  updateRowByKey_(jobsSheet, 'id', String(jobRow.id), {
    status: 'COMPLETED',
    completed_at: nowIso,
    updated_at: nowIso
  });
  recordCompletedJobSummary_(ss, jobRow, Number(jobRow.success_count || 0), Number(jobRow.failed_count || 0), nowIso);
  invalidateAdminBootstrapCache_();
}

function recordCompletedJobSummary_(ss, jobRow, successCount, failedCount, nowIso) {
  var logsSheet = ss.getSheetByName(TP_CONFIG.SHEETS.BROADCAST_LOGS);
  if (logsSheet) {
    appendRowByHeaderMap_(logsSheet, {
      id: String(jobRow.id || ('BC-' + Utilities.getUuid().slice(0, 6).toUpperCase())),
      audience: String(jobRow.audience || 'CUSTOMER'),
      target_count: Number(jobRow.total_count || 0),
      success_count: successCount,
      failed_count: failedCount,
      template_preview: String(jobRow.template_preview || '').slice(0, 240),
      sent_by: String(jobRow.created_by || 'Admin'),
      sent_at: nowIso
    });
  }
  addNotification_(
    ss,
    'BROADCAST',
    'Broadcast Selesai: ' + String(jobRow.title || 'Pesan Massal'),
    'Berhasil: ' + successCount + ', Gagal: ' + failedCount + ' dari ' + Number(jobRow.total_count || 0) + ' kontak.',
    String(jobRow.id || '')
  );
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
