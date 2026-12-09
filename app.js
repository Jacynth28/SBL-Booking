(() => {
  'use strict';

  const COMPANY = {
    name: 'South Bihar Logistics',
    tagline: 'Connecting Bihar, Delivering India',
    carePhone: '9155014226',
    altPhone: '+91 8709167077',
    email: 'Babatransport017@gmail.com',
    address: 'Near Axis Bank, Daulatpur, Devariya, Hajipur, Vaishali, Bihar - 844101',
    gstNo: '10GUXPK9546L1ZQ',
    panNo: 'GUXPK9546L',
    state: 'Bihar',
    proprietor: 'Ravi Kumar',
    ratePerKg: 7,
    loadingCharge: 500,
    unloadingCharge: 500,
    odaCharge: 800,
    gstRate: 0.05,
    adminPin: 'SBL2026'
  };

  const SUPABASE_CONFIG = {
    url: 'https://umvfqspksfdnnlxnfwry.supabase.co',
    publishableKey: 'sb_publishable_1ngxqlejXPvxPQMafg9oUQ_59550exs'
  };

  const STORAGE_KEYS = {
    USER: 'sbl_current_user_v1',
    ADMIN_PIN: 'sbl_admin_pin_v1'
  };

  const state = {
    currentUser: null,
    adminPin: null,
    adminBookings: [],
    customerBookings: [],
    goodsItems: [
      { article: '', qty: 1, unit: 'Boxes', length: '', breadth: '', height: '', approxWeight: '' }
    ],
    activeDocBooking: null,
    activeDocMode: 'docket',
    editingDocket: null,
    useServer: ['localhost', '127.0.0.1'].includes(window.location.hostname)
  };

  // =========================================================
  // Utilities & Formatters
  // =========================================================
  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function roundMoney(num) {
    return Math.round((Number(num) + Number.EPSILON) * 100) / 100;
  }

  function formatINR(num) {
    const val = Number(num || 0);
    return `₹${val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const dd = String(d.getDate()).padStart(2, '0');
    const mmm = months[d.getMonth()];
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${dd}-${mmm}-${yyyy} ${hh}:${min}`;
  }

  function formatDateOnly(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  }

  function getCurrentMonthKey() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }

  function formatMonthLabel(monthKey) {
    if (monthKey === 'ALL') return 'All Months';
    const [y, m] = monthKey.split('-');
    const d = new Date(Number(y), Number(m) - 1, 1);
    return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  }

  function showToast(message, isError = false) {
    const container = $('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast${isError ? ' error' : ''}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 4200);
  }

  function computePricing({
    approxWeight = 0,
    actualWeight = null,
    ratePerKg = COMPANY.ratePerKg,
    includeLoading = true,
    includeUnloading = true,
    includeOda = false,
    loadingCharge = COMPANY.loadingCharge,
    unloadingCharge = COMPANY.unloadingCharge,
    odaCharge = COMPANY.odaCharge
  }) {
    const billableWeight =
      actualWeight !== null && actualWeight !== '' && Number(actualWeight) > 0
        ? Number(actualWeight)
        : Number(approxWeight || 0);
    const rate = Number(ratePerKg) > 0 ? Number(ratePerKg) : COMPANY.ratePerKg;
    const freight = roundMoney(billableWeight * rate);
    const loading = includeLoading ? roundMoney(loadingCharge) : 0;
    const unloading = includeUnloading ? roundMoney(unloadingCharge) : 0;
    const oda = includeOda ? roundMoney(odaCharge) : 0;
    const subTotal = roundMoney(freight + loading + unloading + oda);
    const sgst = roundMoney(subTotal * (COMPANY.gstRate / 2));
    const cgst = roundMoney(subTotal * (COMPANY.gstRate / 2));
    const grandTotal = roundMoney(subTotal + sgst + cgst);
    return { billableWeight, ratePerKg: rate, freight, loading, unloading, oda, subTotal, sgst, cgst, grandTotal };
  }

  function numberToWords(num) {
    const n = Math.round(Number(num || 0));
    if (n === 0) return 'Zero';
    const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
      'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

    function twoDigits(val) {
      if (val < 20) return ones[val];
      return `${tens[Math.floor(val / 10)]}${val % 10 ? ' ' + ones[val % 10] : ''}`;
    }

    function threeDigits(val) {
      if (val < 100) return twoDigits(val);
      return `${ones[Math.floor(val / 100)]} Hundred${val % 100 ? ' ' + twoDigits(val % 100) : ''}`;
    }

    const parts = [];
    const crore = Math.floor(n / 10000000);
    const lakh = Math.floor((n % 10000000) / 100000);
    const thousand = Math.floor((n % 100000) / 1000);
    const rest = n % 1000;

    if (crore) parts.push(`${twoDigits(crore)} Crore`);
    if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
    if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
    if (rest) parts.push(threeDigits(rest));
    return parts.join(' ').trim();
  }

  function getStatusBadgeClass(status) {
    const s = String(status || '').toLowerCase();
    if (s.includes('delivered')) return 'status-delivered';
    if (s.includes('transit') || s.includes('out for delivery')) return 'status-transit';
    if (s.includes('picked')) return 'status-picked';
    return 'status-booked';
  }

  // Deterministic SVG Barcode Generator (Code-39 style pattern)
  function generateBarcodeSvg(text) {
    const code39 = {
      '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn',
      '4': 'nnnwwnnnw', '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw',
      '8': 'wnnwnnwnn', '9': 'nnwwnnwnn', 'A': 'wnnnnwnnw', 'B': 'nnwnnwnnw',
      'C': 'wnwnnwnnn', 'D': 'nnnnwwnnw', 'E': 'wnnnwwnnn', 'F': 'nnwnwwnnn',
      'G': 'nnnnnwwnw', 'H': 'wnnnnwwnn', 'I': 'nnwnnwwnn', 'J': 'nnnnwwwnn',
      'K': 'wnnnnnnww', 'L': 'nnwnnnnww', 'M': 'wnwnnnnwn', 'N': 'nnnnwnnww',
      'O': 'wnnnwnnwn', 'P': 'nnwnwnnwn', 'Q': 'nnnnnnwww', 'R': 'wnnnnnwwn',
      'S': 'nnwnnnwwn', 'T': 'nnnnwnwwn', 'U': 'wwnnnnnnw', 'V': 'nwwnnnnnw',
      'W': 'wwwnnnnnn', 'X': 'nwnnwnnnw', 'Y': 'wwnnwnnnn', 'Z': 'nwwnwnnnn',
      '-': 'nwnnnnwnw', ' ': 'nwwnnnwnn', '*': 'nwnnwnwnn'
    };
    const encoded = `*${String(text || 'SBL').toUpperCase().replace(/[^0-9A-Z\- ]/g, '')}*`;
    let x = 2;
    const bars = [];
    for (const ch of encoded) {
      const pattern = code39[ch] || code39['-'];
      for (let i = 0; i < pattern.length; i++) {
        const w = pattern[i] === 'w' ? 3.2 : 1.25;
        if (i % 2 === 0) {
          bars.push(`<rect x="${x.toFixed(2)}" y="0" width="${w}" height="46" fill="#0f172a"/>`);
        }
        x += w;
      }
      x += 1.4;
    }
    return `<svg viewBox="0 0 ${Math.ceil(x + 2)} 48" preserveAspectRatio="none" aria-label="Barcode ${escapeHtml(text)}">${bars.join('')}</svg>`;
  }

  // =========================================================
  // Data Layer (Local API Server + Direct Supabase Fallback)
  // =========================================================
  function cleanSupabaseErrorMessage(message) {
    const raw = String(message || 'Request failed');
    return raw.replace(/^(VALIDATION|CONFLICT|UNAUTHORIZED|NOT_FOUND):\s*/i, '').trim();
  }

  async function supabaseRpc(fnName, params = {}) {
    const resp = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_CONFIG.publishableKey
      },
      body: JSON.stringify(params)
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(cleanSupabaseErrorMessage(data.message || data.error || `Supabase error (${resp.status})`));
    }
    return data;
  }

  async function apiRequest(path, options = {}) {
    if (!state.useServer) {
      throw new Error('NO_SERVER');
    }
    const resp = await fetch(path, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options
    });
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('application/json') && (resp.status === 404 || resp.status === 405)) {
      state.useServer = false;
      throw new Error('NO_SERVER');
    }
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || `Request failed (${resp.status})`);
    }
    return data;
  }

  function isServerUnavailable(err) {
    const msg = String(err?.message || '');
    return msg === 'NO_SERVER' || msg.includes('Failed to fetch') || msg.includes('NetworkError');
  }

  async function registerCustomer(payload) {
    try {
      return await apiRequest('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) });
    } catch (err) {
      if (!isServerUnavailable(err)) throw err;
      return await supabaseRpc('sbl_register', {
        p_name: String(payload.name || '').trim(),
        p_email: String(payload.email || '').trim().toLowerCase(),
        p_phone: String(payload.phone || ''),
        p_address: String(payload.address || '').trim(),
        p_gst_no: String(payload.gstNo || '').trim().toUpperCase(),
        p_city: String(payload.city || 'Patna').trim(),
        p_password: String(payload.password || '')
      });
    }
  }

  async function loginCustomer(payload) {
    try {
      return await apiRequest('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) });
    } catch (err) {
      if (!isServerUnavailable(err)) throw err;
      return await supabaseRpc('sbl_login', {
        p_identifier: String(payload.identifier || '').trim(),
        p_password: String(payload.password || '')
      });
    }
  }

  async function createBooking(payload) {
    try {
      return await apiRequest('/api/bookings', { method: 'POST', body: JSON.stringify(payload) });
    } catch (err) {
      if (!isServerUnavailable(err)) throw err;
      return await supabaseRpc('sbl_create_booking', { p_payload: payload });
    }
  }

  async function fetchUserBookings(userId) {
    try {
      const data = await apiRequest(`/api/bookings?userId=${encodeURIComponent(userId)}`);
      return data.bookings || [];
    } catch (err) {
      if (!isServerUnavailable(err)) throw err;
      const data = await supabaseRpc('sbl_get_user_bookings', { p_user_id: userId });
      return data.bookings || [];
    }
  }

  async function fetchDocket(docketNo) {
    try {
      const data = await apiRequest(`/api/bookings?docket=${encodeURIComponent(docketNo)}`);
      return data.booking;
    } catch (err) {
      if (!isServerUnavailable(err)) throw err;
      const data = await supabaseRpc('sbl_track_docket', { p_docket_no: docketNo.trim().toUpperCase() });
      return data.booking;
    }
  }

  async function verifyAdminPin(pin) {
    try {
      return await apiRequest('/api/admin/verify', { method: 'POST', body: JSON.stringify({ pin }) });
    } catch (err) {
      if (!isServerUnavailable(err)) throw err;
      return await supabaseRpc('sbl_admin_verify', { p_pin: String(pin || '').trim() });
    }
  }

  async function fetchAdminBookings(pin, month = 'ALL') {
    try {
      const data = await apiRequest(`/api/bookings?scope=admin&pin=${encodeURIComponent(pin)}&month=${encodeURIComponent(month)}`);
      return data.bookings || [];
    } catch (err) {
      if (!isServerUnavailable(err)) throw err;
      const data = await supabaseRpc('sbl_admin_get_bookings', {
        p_pin: String(pin || '').trim(),
        p_month: month || 'ALL'
      });
      return data.bookings || [];
    }
  }

  async function updateBookingPickup(docketNo, payload) {
    try {
      return await apiRequest(`/api/bookings/${encodeURIComponent(docketNo)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      });
    } catch (err) {
      if (!isServerUnavailable(err)) throw err;
      return await supabaseRpc('sbl_admin_update_booking', {
        p_docket_no: docketNo.trim().toUpperCase(),
        p_payload: payload
      });
    }
  }

  // =========================================================
  // Auth & Profile Rendering
  // =========================================================
  function setCurrentUser(user) {
    state.currentUser = user;
    if (user) {
      localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
    } else {
      localStorage.removeItem(STORAGE_KEYS.USER);
    }
    renderAuthUI();
    prefillShipperFromUser();
    refreshCustomerBookings();
  }

  function renderAuthUI() {
    const navSlot = $('nav-auth-slot');
    const authGate = $('auth-gate-card');
    const loggedBanner = $('logged-in-banner');

    if (state.currentUser) {
      const u = state.currentUser;
      const initials = u.name
        .replace(/^M\/s\.?\s*/i, '')
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0] || '')
        .join('')
        .toUpperCase() || 'SB';

      navSlot.innerHTML = `
        <div style="display:flex;align-items:center;gap:8px;">
          <a href="#booking" class="btn btn-sm btn-secondary">${escapeHtml(u.name)}</a>
          <button type="button" id="nav-logout-btn" class="btn btn-xs btn-outline-dark">Logout</button>
        </div>
      `;
      $('nav-logout-btn').addEventListener('click', () => setCurrentUser(null));

      authGate.classList.add('hidden');
      loggedBanner.classList.remove('hidden');
      $('user-avatar-initials').textContent = initials;
      $('logged-user-name').textContent = u.name;
      $('logged-user-meta').textContent = `${u.phone} • ${u.email}${u.gstNo ? ` • GST: ${u.gstNo}` : ''}`;
    } else {
      navSlot.innerHTML = `<a href="#booking" class="btn btn-sm btn-primary">Register / Login</a>`;
      authGate.classList.remove('hidden');
      loggedBanner.classList.add('hidden');
    }
  }

  function prefillShipperFromUser() {
    if (!state.currentUser) return;
    $('shipper-name').value = state.currentUser.name || '';
    $('shipper-phone').value = state.currentUser.phone || '';
    $('shipper-gst').value = state.currentUser.gstNo || '';
    $('shipper-address').value = state.currentUser.address || '';
  }

  // =========================================================
  // Goods Items & Live Summary Calculation
  // =========================================================
  function renderGoodsItems() {
    const container = $('goods-items-container');
    container.innerHTML = state.goodsItems
      .map(
        (item, idx) => `
      <div class="goods-item-card" data-index="${idx}">
        <div class="goods-item-top">
          <span class="goods-sr-badge">Article #${idx + 1}</span>
          ${state.goodsItems.length > 1 ? `<button type="button" class="remove-item-btn js-remove-item" data-index="${idx}">Remove</button>` : ''}
        </div>
        <div class="goods-fields-grid">
          <div class="field">
            <label>Article / Goods Description *</label>
            <input type="text" class="js-item-field" data-index="${idx}" data-key="article" value="${escapeHtml(item.article)}" placeholder="e.g. Medical Goods, Garments" required />
          </div>
          <div class="field">
            <label>Qty *</label>
            <input type="number" min="1" step="1" class="js-item-field" data-index="${idx}" data-key="qty" value="${escapeHtml(item.qty)}" required />
          </div>
          <div class="field">
            <label>Unit</label>
            <select class="js-item-field" data-index="${idx}" data-key="unit">
              ${['Boxes', 'Cartons', 'Bags', 'Drums', 'Bundles', 'Pallets'].map((u) => `<option value="${u}" ${item.unit === u ? 'selected' : ''}>${u}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>L (cm) *</label>
            <input type="number" min="0" step="0.01" class="js-item-field" data-index="${idx}" data-key="length" value="${escapeHtml(item.length)}" placeholder="0.00" required />
          </div>
          <div class="field">
            <label>B (cm) *</label>
            <input type="number" min="0" step="0.01" class="js-item-field" data-index="${idx}" data-key="breadth" value="${escapeHtml(item.breadth)}" placeholder="0.00" required />
          </div>
          <div class="field">
            <label>H (cm) *</label>
            <input type="number" min="0" step="0.01" class="js-item-field" data-index="${idx}" data-key="height" value="${escapeHtml(item.height)}" placeholder="0.00" required />
          </div>
          <div class="field">
            <label>Approx Wt (Kg) *</label>
            <input type="number" min="0.1" step="0.1" class="js-item-field" data-index="${idx}" data-key="approxWeight" value="${escapeHtml(item.approxWeight)}" placeholder="e.g. 50" required />
          </div>
        </div>
      </div>
    `
      )
      .join('');

    container.querySelectorAll('.js-item-field').forEach((el) => {
      el.addEventListener('input', (e) => {
        const i = Number(e.target.dataset.index);
        const k = e.target.dataset.key;
        state.goodsItems[i][k] = e.target.value;
        updateLiveSummary();
      });
    });

    container.querySelectorAll('.js-remove-item').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const i = Number(e.target.dataset.index);
        state.goodsItems.splice(i, 1);
        renderGoodsItems();
        updateLiveSummary();
      });
    });

    updateLiveSummary();
  }

  function updateLiveSummary() {
    const totalWeight = roundMoney(
      state.goodsItems.reduce((sum, item) => sum + Math.max(0, Number(item.approxWeight || 0)), 0)
    );
    const includeLoading = $('opt-loading').checked;
    const includeUnloading = $('opt-unloading').checked;
    const includeOda = $('opt-oda').checked;

    const p = computePricing({
      approxWeight: totalWeight,
      includeLoading,
      includeUnloading,
      includeOda
    });

    $('sum-weight').textContent = `${totalWeight.toFixed(2)} Kg`;
    $('sum-weight-calc').textContent = totalWeight.toFixed(2);
    $('sum-freight').textContent = formatINR(p.freight);
    $('sum-loading').textContent = formatINR(p.loading);
    $('sum-unloading').textContent = formatINR(p.unloading);
    $('sum-oda').textContent = formatINR(p.oda);
    $('sum-subtotal').textContent = formatINR(p.subTotal);
    $('sum-sgst').textContent = formatINR(p.sgst);
    $('sum-cgst').textContent = formatINR(p.cgst);
    $('sum-grand').textContent = formatINR(p.grandTotal);
  }

  // =========================================================
  // Printable Docket & Consignment Note Renderer
  // =========================================================
  function renderDocketHtml(b) {
    const p = b.pricing || computePricing(b);
    const displayWeight = b.actualWeight ? `${Number(b.actualWeight).toFixed(2)} Kg` : `${Number(b.approxWeight).toFixed(2)} Kg (Approx)`;
    const itemRows = (b.items || [])
      .map(
        (it, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${Number(it.length || 0).toFixed(2)}</td>
        <td>${Number(it.breadth || 0).toFixed(2)}</td>
        <td>${Number(it.height || 0).toFixed(2)}</td>
        <td>${escapeHtml(it.article)} (${escapeHtml(it.qty)} ${escapeHtml(it.unit || 'Box')})</td>
      </tr>
    `
      )
      .join('');

    const paddedRows = (b.items || []).length < 2
      ? '<tr><td>2</td><td>-</td><td>-</td><td>-</td><td>-</td></tr>'
      : '';

    return `
      <div class="docket-paper">
        <div class="docket-header">
          <div class="docket-logo-wrap">
            <img src="assets/sbl-logo.jpeg" alt="South Bihar Logistics" />
          </div>
          <div class="docket-title-center">
            <h2>DOCKET - NON NEGOTIABLE</h2>
            <p>Track shipment at South Bihar Logistics Portal</p>
            <p><strong>Customer Care No: ${COMPANY.carePhone}</strong></p>
          </div>
          <div class="docket-tax-right">
            <div><strong>GST NO:</strong> ${COMPANY.gstNo}</div>
            <div><strong>PAN NO:</strong> ${COMPANY.panNo}</div>
            <div><strong>State:</strong> ${COMPANY.state}</div>
          </div>
        </div>

        <div class="docket-party-grid">
          <div class="docket-party-col">
            <div class="docket-col-title"><span>SHIPPER (CONSIGNOR) DETAILS</span></div>
            <div class="docket-kv"><strong>Name:</strong> ${escapeHtml(b.consignor.name)}</div>
            <div class="docket-kv"><strong>Address:</strong> ${escapeHtml(b.consignor.address)}</div>
            <div class="docket-kv"><strong>Phone:</strong> ${escapeHtml(b.consignor.phone)}</div>
            <div class="docket-kv"><strong>GST No:</strong> ${escapeHtml(b.consignor.gstNo || 'N/A')}</div>
          </div>

          <div class="docket-party-col">
            <div class="docket-col-title"><span>CONSIGNEE (RECEIVER) DETAILS</span></div>
            <div class="docket-kv"><strong>Name:</strong> ${escapeHtml(b.consignee.name)}</div>
            <div class="docket-kv"><strong>Address:</strong> ${escapeHtml(b.consignee.address)}</div>
            <div class="docket-kv"><strong>Phone:</strong> ${escapeHtml(b.consignee.phone)}</div>
            <div class="docket-kv"><strong>Destination Hub:</strong> ${escapeHtml(b.consignee.destinationHub)}</div>
          </div>

          <div class="docket-party-col">
            <div class="docket-col-title"><span>POD COPY</span><span>SBL XPRS</span></div>
            <div class="docket-kv"><strong>Booking Branch:</strong> ${escapeHtml(b.bookingBranch || 'Patna-HQ')}</div>
            <div class="docket-kv"><strong>Delivery Branch:</strong> ${escapeHtml(b.deliveryBranch || b.consignee.destinationHub)}</div>
            <div class="docket-kv"><strong>Booking Date:</strong> ${formatDateTime(b.createdAt)}</div>
            <div class="docket-kv"><strong>Est. Delivery:</strong> ${escapeHtml(b.estDelivery || '1-2 Days')}</div>
            ${b.lrNo ? `<div class="docket-kv"><strong>LR / Vehicle:</strong> ${escapeHtml(b.lrNo)} / ${escapeHtml(b.vehicleNo || '—')}</div>` : ''}
          </div>
        </div>

        <div class="docket-middle-grid">
          <div class="barcode-cost-box">
            <div>
              <div class="barcode-wrap">${generateBarcodeSvg(b.docketNo)}</div>
              <div class="docket-num-display">Docket: ${escapeHtml(b.docketNo)}</div>
              <div style="font-size:11px;color:#475569;margin-top:2px;">
                Basis: ${escapeHtml(b.basis || 'To Pay')} | Risk: ${escapeHtml(b.risk || 'Owner Risk')}
              </div>
            </div>
            <table class="cost-mini-table">
              <tr><td>Wt:</td><td>${displayWeight}</td></tr>
              <tr><td>Freight (@₹${p.ratePerKg}/kg):</td><td>${formatINR(p.freight)}</td></tr>
              <tr><td>Load/Unload:</td><td>${formatINR(p.loading + p.unloading)}</td></tr>
              ${p.oda > 0 ? `<tr><td>ODA Charge:</td><td>${formatINR(p.oda)}</td></tr>` : ''}
              <tr><td>Sub Total:</td><td>${formatINR(p.subTotal)}</td></tr>
              <tr><td>SGST (2.5%):</td><td>${formatINR(p.sgst)}</td></tr>
              <tr><td>CGST (2.5%):</td><td>${formatINR(p.cgst)}</td></tr>
              <tr class="cost-grand-row"><td>Grand Total:</td><td>${formatINR(p.grandTotal)}</td></tr>
            </table>
          </div>

          <div>
            <table class="docket-items-table">
              <thead>
                <tr><th>Sr</th><th>L</th><th>B</th><th>H</th><th>Article</th></tr>
              </thead>
              <tbody>
                ${itemRows}
                ${paddedRows}
              </tbody>
            </table>
          </div>
        </div>

        <div class="docket-footer-grid">
          <div>
            <div><strong>Declaration:</strong> I/We have carefully checked &amp; verified the content filled in this docket and agree to terms &amp; conditions printed overleaf.</div>
            <div class="docket-status-line">Status: ${escapeHtml(b.status)}</div>
            ${!b.actualWeight ? '<div style="margin-top:4px;color:#b45309;">* Actual Weight, LR No. &amp; Vehicle No. to be entered by South Bihar Logistics at pickup.</div>' : ''}
          </div>
          <div class="ack-box">
            <div><strong>Receiver Acknowledgment (Sign &amp; Seal):</strong></div>
            <div style="display:flex;justify-content:space-between;">
              <span>Date: ............</span>
              <span><strong>Consignee Sign</strong></span>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderInvoiceHtml(b) {
    const p = b.pricing || computePricing(b);
    const weightVal = b.actualWeight ? Number(b.actualWeight) : Number(b.approxWeight);
    const itemsHtml = (b.items || [])
      .map(
        (it, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(it.article)} <small>(${Number(it.length || 0)}×${Number(it.breadth || 0)}×${Number(it.height || 0)} cm)</small></td>
        <td>${escapeHtml(it.qty)}</td>
        <td>${escapeHtml(it.unit || 'Boxes')}</td>
        <td>${idx === 0 ? weightVal.toLocaleString('en-IN') : it.approxWeight}</td>
        <td>${idx === 0 ? p.ratePerKg.toFixed(2) : '—'}</td>
        <td style="text-align:right;">${idx === 0 ? formatINR(p.freight) : 'Included'}</td>
      </tr>
    `
      )
      .join('');

    return `
      <div class="invoice-paper">
        <div class="invoice-watermark">
          <img src="assets/sbl-logo.jpeg" alt="" />
        </div>

        <div class="invoice-top">
          <div>
            <img src="assets/sbl-logo.jpeg" alt="SBL" style="height:66px;object-fit:contain;" />
          </div>
          <div style="font-size:11px;line-height:1.5;">
            <div><strong>Phone:</strong> ${COMPANY.altPhone} / ${COMPANY.carePhone}</div>
            <div><strong>Email:</strong> ${COMPANY.email}</div>
            <div><strong>Address:</strong> ${COMPANY.address}</div>
            <div><strong>GST:</strong> ${COMPANY.gstNo}</div>
          </div>
          <div style="text-align:right;font-style:italic;color:#0b3d91;font-weight:700;">
            <div>Your Cargo</div>
            <div>Our Responsibility</div>
          </div>
        </div>

        <div class="invoice-banner">
          <span>TRANSPORT / CONSIGNMENT NOTE / BILL</span>
          <span class="invoice-no-badge">No. ${escapeHtml(b.invoiceNo || b.docketNo)}</span>
        </div>

        <div class="invoice-meta-grid">
          <div class="invoice-box">
            <h5>Consignor Details</h5>
            <div><strong>Name:</strong> ${escapeHtml(b.consignor.name)}</div>
            <div><strong>Address:</strong> ${escapeHtml(b.consignor.address)}</div>
            <div><strong>GST No.:</strong> ${escapeHtml(b.consignor.gstNo || 'N/A')}</div>
            <div><strong>Mobile:</strong> ${escapeHtml(b.consignor.phone)}</div>
          </div>
          <div class="invoice-box">
            <h5>Consignee Details</h5>
            <div><strong>Name:</strong> ${escapeHtml(b.consignee.name)}</div>
            <div><strong>Address:</strong> ${escapeHtml(b.consignee.address)}</div>
            <div><strong>GST No.:</strong> ${escapeHtml(b.consignee.gstNo || 'N/A')}</div>
            <div><strong>Mobile:</strong> ${escapeHtml(b.consignee.phone)}</div>
          </div>
          <div class="invoice-box">
            <h5>Dispatch Details</h5>
            <div><strong>Date:</strong> ${formatDateOnly(b.createdAt)}</div>
            <div><strong>Docket / LR No.:</strong> ${escapeHtml(b.lrNo || b.docketNo)}</div>
            <div><strong>Vehicle No.:</strong> ${escapeHtml(b.vehicleNo || 'Pending Pickup')}</div>
            <div><strong>From → To:</strong> ${escapeHtml(b.bookingBranch)} → ${escapeHtml(b.deliveryBranch)}</div>
            <div><strong>Mode:</strong> ${escapeHtml(b.mode || 'Surface Express')}</div>
          </div>
        </div>

        <table class="invoice-table">
          <thead>
            <tr>
              <th>Sr. No.</th>
              <th>Description of Goods</th>
              <th>Qty</th>
              <th>Unit</th>
              <th>${b.actualWeight ? 'Actual Weight (kg)' : 'Approx Weight (kg)'}</th>
              <th>Rate (₹/kg)</th>
              <th style="text-align:right;">Freight Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>

        <div class="invoice-totals-row">
          <div style="font-size:11.5px;">
            <p style="margin:0 0 8px;"><strong>Total Weight (in words):</strong> ${numberToWords(weightVal)} Kilograms Only</p>
            <p style="margin:0 0 8px;"><strong>Payment Terms:</strong> ${escapeHtml(b.paymentTerms || 'RTGS/NEFT/Cash as per agreement')} (${escapeHtml(b.basis)})</p>
            <div style="font-size:10.5px;color:#475569;line-height:1.45;">
              <strong>Terms &amp; Conditions:</strong><br/>
              1. Goods are booked at the owner's risk unless insured.<br/>
              2. We are not responsible for loss, damage or delay due to natural calamity or unforeseen circumstances.<br/>
              3. Delivery will be made as per agreed destination and terms.<br/>
              4. In case of any dispute, Hajipur jurisdiction will apply.
            </div>
          </div>
          <table class="invoice-calc-table">
            <tr><td>Freight Charges</td><td style="text-align:right;">${formatINR(p.freight)}</td></tr>
            <tr><td>Loading &amp; Unloading Charges</td><td style="text-align:right;">${formatINR(p.loading + p.unloading)}</td></tr>
            <tr><td>ODA / ODC Charges</td><td style="text-align:right;">${formatINR(p.oda)}</td></tr>
            <tr><td>SGST (2.5%) + CGST (2.5%)</td><td style="text-align:right;">${formatINR(p.sgst + p.cgst)}</td></tr>
            <tr class="total-row"><td>Total Amount (₹)</td><td style="text-align:right;">${formatINR(p.grandTotal)}</td></tr>
          </table>
        </div>

        <div class="invoice-sign-row">
          <div>
            <strong>For South Bihar Logistics</strong>
            <div class="sbl-stamp">SOUTH BIHAR LOGISTICS<br/>★ SBL ★<br/>HAJIPUR</div>
          </div>
          <div style="text-align:center;">
            <div style="border-top:1px solid #64748b;padding-top:4px;">Receiver's Signature (with Name &amp; Date)</div>
          </div>
          <div style="text-align:center;">
            <div style="border-top:1px solid #64748b;padding-top:4px;">Authorised Signatory (For South Bihar Logistics)</div>
          </div>
        </div>
      </div>
    `;
  }

  function openDocumentModal(booking, mode = 'docket') {
    state.activeDocBooking = booking;
    state.activeDocMode = mode;
    $('tab-docket-copy').classList.toggle('active', mode === 'docket');
    $('tab-invoice-copy').classList.toggle('active', mode === 'invoice');
    $('printable-document-area').innerHTML =
      mode === 'invoice' ? renderInvoiceHtml(booking) : renderDocketHtml(booking);
    $('docket-modal').classList.remove('hidden');
  }

  // =========================================================
  // Tracking & Customer History
  // =========================================================
  function renderTrackResult(booking) {
    const box = $('track-result-box');
    const p = booking.pricing || computePricing(booking);
    box.classList.remove('hidden');
    box.innerHTML = `
      <div class="track-top">
        <div>
          <span class="mini-label">DOCKET NUMBER</span>
          <h3 style="font-family:'JetBrains Mono',monospace;">${escapeHtml(booking.docketNo)}</h3>
        </div>
        <span class="status-pill ${getStatusBadgeClass(booking.status)}">${escapeHtml(booking.status)}</span>
      </div>
      <div class="track-meta-grid">
        <div class="meta-tile"><span>Consignor → Consignee</span><strong>${escapeHtml(booking.consignor.name)} → ${escapeHtml(booking.consignee.name)}</strong></div>
        <div class="meta-tile"><span>Route</span><strong>${escapeHtml(booking.bookingBranch)} → ${escapeHtml(booking.deliveryBranch)}</strong></div>
        <div class="meta-tile"><span>Weight (Approx / Actual)</span><strong>${booking.approxWeight} kg / ${booking.actualWeight ? `${booking.actualWeight} kg` : 'Pending Pickup'}</strong></div>
        <div class="meta-tile"><span>LR No. &amp; Vehicle No.</span><strong>${escapeHtml(booking.lrNo || 'Pending')} • ${escapeHtml(booking.vehicleNo || 'Pending')}</strong></div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
        <div><strong>Total Payable (incl. 5% GST):</strong> ${formatINR(p.grandTotal)} (${escapeHtml(booking.basis)})</div>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn btn-sm btn-primary js-view-tracked-docket">View Docket Copy</button>
          <button type="button" class="btn btn-sm btn-secondary js-view-tracked-invoice">View Consignment Bill</button>
        </div>
      </div>
    `;
    box.querySelector('.js-view-tracked-docket').addEventListener('click', () => openDocumentModal(booking, 'docket'));
    box.querySelector('.js-view-tracked-invoice').addEventListener('click', () => openDocumentModal(booking, 'invoice'));
  }

  async function handleTrackLookup(docketNo) {
    const clean = String(docketNo || '').trim().toUpperCase();
    if (!clean) return;
    try {
      const booking = await fetchDocket(clean);
      renderTrackResult(booking);
      $('track').scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function refreshCustomerBookings() {
    const wrap = $('customer-history-list');
    const pill = $('history-count-pill');
    if (!state.currentUser) {
      pill.textContent = 'Sign in to view your bookings';
      wrap.innerHTML = '<p style="color:#64748b;margin:0;font-size:0.9rem;">Register or log in above to view your shipment history and download confirmation dockets.</p>';
      return;
    }

    try {
      const list = await fetchUserBookings(state.currentUser.id);
      state.customerBookings = list;
      pill.textContent = `${list.length} Shipment${list.length === 1 ? '' : 's'}`;

      if (list.length === 0) {
        wrap.innerHTML = '<p style="color:#64748b;margin:0;">No shipments booked yet under this account. Use the booking form above to generate your first docket.</p>';
        return;
      }

      wrap.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Docket No.</th>
              <th>Date</th>
              <th>Consignee &amp; Hub</th>
              <th>Goods (L×B×H)</th>
              <th>Weight</th>
              <th>Total (₹)</th>
              <th>Status</th>
              <th>Documents</th>
            </tr>
          </thead>
          <tbody>
            ${list
              .map((b) => {
                const first = b.items?.[0] || {};
                const p = b.pricing || computePricing(b);
                return `
              <tr>
                <td><strong><code>${escapeHtml(b.docketNo)}</code></strong></td>
                <td>${formatDateTime(b.createdAt)}</td>
                <td><strong>${escapeHtml(b.consignee.name)}</strong><br/><small>${escapeHtml(b.consignee.destinationHub)}</small></td>
                <td>${escapeHtml(first.article || 'Cargo')}<br/><small>${first.length || 0}×${first.breadth || 0}×${first.height || 0} cm</small></td>
                <td>${b.approxWeight} kg${b.actualWeight ? `<br/><small>Actual: ${b.actualWeight} kg</small>` : ''}</td>
                <td><strong>${formatINR(p.grandTotal)}</strong></td>
                <td><span class="status-pill ${getStatusBadgeClass(b.status)}">${escapeHtml(b.status)}</span></td>
                <td>
                  <button type="button" class="btn btn-xs btn-primary js-open-cust-doc" data-docket="${escapeHtml(b.docketNo)}" data-mode="docket">Docket</button>
                  <button type="button" class="btn btn-xs btn-outline-dark js-open-cust-doc" data-docket="${escapeHtml(b.docketNo)}" data-mode="invoice">Bill</button>
                </td>
              </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      `;

      wrap.querySelectorAll('.js-open-cust-doc').forEach((btn) => {
        btn.addEventListener('click', () => {
          const found = state.customerBookings.find((x) => x.docketNo === btn.dataset.docket);
          if (found) openDocumentModal(found, btn.dataset.mode);
        });
      });
    } catch (err) {
      showToast(err.message, true);
    }
  }

  // =========================================================
  // Bottom-Right Owner Admin Panel
  // =========================================================
  function populateAdminMonths(bookings = []) {
    const select = $('admin-month-select');
    const prev = select.value || getCurrentMonthKey();
    const keys = new Set([getCurrentMonthKey()]);
    const now = new Date();
    for (let i = 0; i < 6; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      keys.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    bookings.forEach((b) => {
      if (b.bookingMonth) keys.add(b.bookingMonth);
    });
    const sorted = Array.from(keys).sort().reverse();
    select.innerHTML = [
      ...sorted.map((k) => `<option value="${k}">${formatMonthLabel(k)}</option>`),
      '<option value="ALL">All Months</option>'
    ].join('');
    if ([...select.options].some((o) => o.value === prev)) {
      select.value = prev;
    }
  }

  function renderAdminDashboard() {
    const month = $('admin-month-select').value || getCurrentMonthKey();
    const statusFilter = $('admin-status-filter').value;
    const query = $('admin-search-input').value.trim().toLowerCase();

    let rows = [...state.adminBookings];
    if (month !== 'ALL') {
      rows = rows.filter((b) => b.bookingMonth === month);
    }
    if (statusFilter === 'PENDING_PICKUP') {
      rows = rows.filter((b) => String(b.status).toLowerCase().includes('booked'));
    } else if (statusFilter !== 'ALL') {
      rows = rows.filter((b) => b.status === statusFilter);
    }
    if (query) {
      rows = rows.filter((b) => {
        const hay = `${b.docketNo} ${b.consignor?.name} ${b.consignor?.phone} ${b.consignee?.name} ${b.consignee?.destinationHub} ${b.lrNo} ${b.vehicleNo}`.toLowerCase();
        return hay.includes(query);
      });
    }

    const totalRevenue = rows.reduce((s, b) => s + Number((b.pricing || computePricing(b)).grandTotal || 0), 0);
    const totalWeight = rows.reduce((s, b) => s + Number(b.actualWeight || b.approxWeight || 0), 0);
    const pendingPickups = rows.filter((b) => String(b.status).toLowerCase().includes('booked')).length;

    const badge = $('admin-status-badge');
    if (badge) {
      badge.textContent = `${rows.length} in ${month === 'ALL' ? 'All' : month} • ${pendingPickups} Pickup`;
    }

    $('admin-kpi-grid').innerHTML = `
      <div class="kpi-card"><span>Bookings (${formatMonthLabel(month)})</span><strong>${rows.length}</strong></div>
      <div class="kpi-card"><span>Monthly Billing (incl. GST)</span><strong>${formatINR(totalRevenue)}</strong></div>
      <div class="kpi-card"><span>Total Cargo Weight</span><strong>${totalWeight.toLocaleString('en-IN')} Kg</strong></div>
      <div class="kpi-card"><span>Pending Pickup Verification</span><strong>${pendingPickups}</strong></div>
    `;

    const tbody = $('admin-bookings-tbody');
    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:#64748b;padding:22px;">No customer bookings found for this month/filter.</td></tr>';
      return;
    }

    tbody.innerHTML = rows
      .map((b) => {
        const p = b.pricing || computePricing(b);
        const dims = (b.items || [])
          .map((it) => `${escapeHtml(it.article)} (${it.length}×${it.breadth}×${it.height})`)
          .join(', ');
        return `
        <tr>
          <td>
            <strong><code>${escapeHtml(b.docketNo)}</code></strong><br/>
            <small>${formatDateTime(b.createdAt)}</small>
          </td>
          <td>
            <strong>${escapeHtml(b.consignor.name)}</strong><br/>
            <small>${escapeHtml(b.consignor.phone)}</small>
          </td>
          <td>
            <strong>${escapeHtml(b.consignee.name)}</strong><br/>
            <small>${escapeHtml(b.consignee.destinationHub)}</small>
          </td>
          <td>
            <div>${dims}</div>
            <small>Approx: ${b.approxWeight} kg | Actual: ${b.actualWeight ? `<strong>${b.actualWeight} kg</strong>` : '<em>Pending</em>'}</small>
          </td>
          <td>
            <div>LR: <strong>${escapeHtml(b.lrNo || '—')}</strong></div>
            <small>Veh: ${escapeHtml(b.vehicleNo || '—')} (${escapeHtml(b.mode || 'Pending')})</small>
          </td>
          <td>
            <strong>${formatINR(p.grandTotal)}</strong><br/>
            <small>${escapeHtml(b.basis)}</small>
          </td>
          <td><span class="status-pill ${getStatusBadgeClass(b.status)}">${escapeHtml(b.status)}</span></td>
          <td>
            <div class="admin-row-actions">
              <button type="button" class="btn btn-xs btn-accent js-admin-pickup" data-docket="${escapeHtml(b.docketNo)}">Pickup / Edit</button>
              <button type="button" class="btn btn-xs btn-secondary js-admin-doc" data-docket="${escapeHtml(b.docketNo)}" data-mode="docket">Docket</button>
              <button type="button" class="btn btn-xs btn-outline-dark js-admin-doc" data-docket="${escapeHtml(b.docketNo)}" data-mode="invoice">Tax Bill</button>
            </div>
          </td>
        </tr>
      `;
      })
      .join('');

    tbody.querySelectorAll('.js-admin-pickup').forEach((btn) => {
      btn.addEventListener('click', () => openPickupEditor(btn.dataset.docket));
    });
    tbody.querySelectorAll('.js-admin-doc').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = state.adminBookings.find((x) => x.docketNo === btn.dataset.docket);
        if (found) openDocumentModal(found, btn.dataset.mode);
      });
    });
  }

  function openPickupEditor(docketNo) {
    const b = state.adminBookings.find((x) => x.docketNo === docketNo);
    if (!b) return;
    state.editingDocket = docketNo;
    const editor = $('admin-pickup-editor');
    const p = b.pricing || computePricing(b);
    editor.classList.remove('hidden');
    editor.innerHTML = `
      <div class="pickup-editor-head">
        <div>
          <strong>Enter Pickup &amp; Dispatch Details — <code>${escapeHtml(b.docketNo)}</code></strong>
          <div style="font-size:0.8rem;color:#78350f;">Customer: ${escapeHtml(b.consignor.name)} → ${escapeHtml(b.consignee.name)} (${escapeHtml(b.consignee.destinationHub)})</div>
        </div>
        <button type="button" id="close-pickup-editor" class="btn btn-xs btn-outline-dark">Cancel</button>
      </div>

      <form id="pickup-update-form">
        <div class="pickup-form-grid">
          <div class="field">
            <label>Actual Weight (Kg)</label>
            <input id="pk-actual-wt" type="number" step="0.1" min="0" value="${escapeHtml(b.actualWeight ?? b.approxWeight)}" required />
          </div>
          <div class="field">
            <label>Rate (₹/kg)</label>
            <input id="pk-rate" type="number" step="0.5" min="1" value="${escapeHtml(p.ratePerKg || COMPANY.ratePerKg)}" required />
          </div>
          <div class="field">
            <label>LR No.</label>
            <input id="pk-lr" type="text" value="${escapeHtml(b.lrNo || '')}" placeholder="e.g. SBL/2026/075" />
          </div>
          <div class="field">
            <label>Vehicle No.</label>
            <input id="pk-vehicle" type="text" value="${escapeHtml(b.vehicleNo || '')}" placeholder="e.g. BR01GC4280" />
          </div>
          <div class="field">
            <label>Transport Mode</label>
            <select id="pk-mode">
              ${['Surface Express', 'Full Truck Load (FTL)', 'Part Truck Load (PTL)', 'Door-to-Door Parcel'].map((m) => `<option value="${m}" ${b.mode === m ? 'selected' : ''}>${m}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Driver Name</label>
            <input id="pk-driver" type="text" value="${escapeHtml(b.driverName || '')}" placeholder="Driver Name" />
          </div>
          <div class="field">
            <label>Delivery Branch</label>
            <input id="pk-del-branch" type="text" value="${escapeHtml(b.deliveryBranch || b.consignee.destinationHub)}" />
          </div>
          <div class="field">
            <label>Est. Delivery</label>
            <input id="pk-est" type="text" value="${escapeHtml(b.estDelivery || '1 Day')}" />
          </div>
          <div class="field">
            <label>Payment Basis</label>
            <select id="pk-basis">
              ${['To Pay', 'Paid', 'To Be Billed'].map((x) => `<option value="${x}" ${b.basis === x ? 'selected' : ''}>${x}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Shipment Status</label>
            <select id="pk-status">
              ${['BOOKED & READY FOR DISPATCH AT PATNA', 'Picked Up', 'In Transit', 'Out for Delivery', 'Delivered'].map((st) => `<option value="${st}" ${b.status === st ? 'selected' : ''}>${st}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Additional Charges</label>
            <div style="display:flex;gap:10px;padding-top:6px;font-size:0.8rem;">
              <label><input type="checkbox" id="pk-load" ${b.includeLoading !== false ? 'checked' : ''}/> Load ₹500</label>
              <label><input type="checkbox" id="pk-unload" ${b.includeUnloading !== false ? 'checked' : ''}/> Unload ₹500</label>
              <label><input type="checkbox" id="pk-oda" ${b.includeOda ? 'checked' : ''}/> ODA ₹800</label>
            </div>
          </div>
          <div class="field">
            <label>Pickup Remarks</label>
            <input id="pk-notes" type="text" value="${escapeHtml(b.pickupNotes || '')}" placeholder="e.g. Verified at pickup" />
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:8px;">
          <button type="submit" class="btn btn-sm btn-primary">Save Pickup Details &amp; Recalculate Bill</button>
        </div>
      </form>
    `;

    $('close-pickup-editor').addEventListener('click', () => {
      editor.classList.add('hidden');
      state.editingDocket = null;
    });

    $('pickup-update-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await updateBookingPickup(docketNo, {
          pin: state.adminPin,
          actualWeight: Number($('pk-actual-wt').value),
          ratePerKg: Number($('pk-rate').value),
          lrNo: $('pk-lr').value.trim(),
          vehicleNo: $('pk-vehicle').value.trim().toUpperCase(),
          mode: $('pk-mode').value,
          driverName: $('pk-driver').value.trim(),
          deliveryBranch: $('pk-del-branch').value.trim(),
          estDelivery: $('pk-est').value.trim(),
          basis: $('pk-basis').value,
          status: $('pk-status').value,
          includeLoading: $('pk-load').checked,
          includeUnloading: $('pk-unload').checked,
          includeOda: $('pk-oda').checked,
          pickupNotes: $('pk-notes').value.trim()
        });
        showToast(`Updated pickup details for ${res.booking.docketNo}`);
        editor.classList.add('hidden');
        await loadAdminBookings();
        refreshCustomerBookings();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  async function loadAdminBookings() {
    if (!state.adminPin) return;
    try {
      const all = await fetchAdminBookings(state.adminPin, 'ALL');
      state.adminBookings = all;
      populateAdminMonths(all);
      renderAdminDashboard();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function exportMonthlyCsv() {
    const month = $('admin-month-select').value || getCurrentMonthKey();
    const rows = month === 'ALL'
      ? state.adminBookings
      : state.adminBookings.filter((b) => b.bookingMonth === month);

    if (rows.length === 0) {
      showToast('No bookings in the selected month to export.', true);
      return;
    }

    const headers = [
      'Docket No', 'Invoice No', 'Booking Date', 'Customer Name', 'Customer Phone',
      'Consignee Name', 'Destination Hub', 'Goods & Dimensions', 'Approx Wt (kg)',
      'Actual Wt (kg)', 'LR No', 'Vehicle No', 'Sub Total (INR)', 'GST 5% (INR)',
      'Grand Total (INR)', 'Payment Basis', 'Status'
    ];

    const csvEscape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [headers.map(csvEscape).join(',')];

    rows.forEach((b) => {
      const p = b.pricing || computePricing(b);
      const dims = (b.items || []).map((i) => `${i.article} (${i.length}x${i.breadth}x${i.height})`).join('; ');
      lines.push(
        [
          b.docketNo,
          b.invoiceNo,
          formatDateTime(b.createdAt),
          b.consignor?.name,
          b.consignor?.phone,
          b.consignee?.name,
          b.consignee?.destinationHub,
          dims,
          b.approxWeight,
          b.actualWeight || 'Pending',
          b.lrNo || 'Pending',
          b.vehicleNo || 'Pending',
          p.subTotal,
          roundMoney(p.sgst + p.cgst),
          p.grandTotal,
          b.basis,
          b.status
        ]
          .map(csvEscape)
          .join(',')
      );
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SBL-Bookings-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${rows.length} bookings for ${formatMonthLabel(month)}.`);
  }

  // =========================================================
  // Event Wiring & Init
  // =========================================================
  function initEvents() {
    // Auth Tabs
    document.querySelectorAll('.auth-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const mode = tab.dataset.authTab;
        document.querySelectorAll('.auth-tab').forEach((t) => t.classList.toggle('active', t === tab));
        $('register-form').classList.toggle('hidden', mode !== 'register');
        $('login-form').classList.toggle('hidden', mode !== 'login');
      });
    });

    // Demo login fill
    $('fill-demo-login-btn').addEventListener('click', async () => {
      try {
        const res = await loginCustomer({ identifier: 'abc.traders@example.com', password: 'demo1234' });
        setCurrentUser(res.user);
        showToast(`Signed in as ${res.user.name}`);
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Register Form
    $('register-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await registerCustomer({
          name: $('reg-name').value.trim(),
          phone: $('reg-phone').value.trim(),
          email: $('reg-email').value.trim(),
          password: $('reg-password').value,
          city: $('reg-city').value.trim(),
          gstNo: $('reg-gst').value.trim(),
          address: $('reg-address').value.trim()
        });
        setCurrentUser(res.user);
        showToast(`Welcome, ${res.user.name}! Your account is registered.`);
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Login Form
    $('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await loginCustomer({
          identifier: $('login-identifier').value.trim(),
          password: $('login-password').value
        });
        setCurrentUser(res.user);
        showToast(`Signed in as ${res.user.name}`);
      } catch (err) {
        showToast(err.message, true);
      }
    });

    $('logout-btn').addEventListener('click', () => {
      setCurrentUser(null);
      showToast('Signed out.');
    });

    // Goods Items & Live Options
    $('add-item-btn').addEventListener('click', () => {
      state.goodsItems.push({ article: '', qty: 1, unit: 'Boxes', length: '', breadth: '', height: '', approxWeight: '' });
      renderGoodsItems();
    });

    ['opt-loading', 'opt-unloading', 'opt-oda'].forEach((id) => {
      $(id).addEventListener('change', updateLiveSummary);
    });

    // Submit Booking
    $('booking-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.currentUser) {
        showToast('Please register or log in first to confirm your booking.', true);
        $('auth-gate-card').scrollIntoView({ behavior: 'smooth' });
        return;
      }

      try {
        const res = await createBooking({
          userId: state.currentUser.id,
          consignor: {
            name: $('shipper-name').value.trim(),
            phone: $('shipper-phone').value.trim(),
            gstNo: $('shipper-gst').value.trim(),
            address: $('shipper-address').value.trim()
          },
          consignee: {
            name: $('consignee-name').value.trim(),
            phone: $('consignee-phone').value.trim(),
            destinationHub: $('consignee-hub').value,
            gstNo: $('consignee-gst').value.trim(),
            address: $('consignee-address').value.trim()
          },
          bookingBranch: $('booking-branch').value,
          basis: $('payment-basis').value,
          paymentTerms: $('payment-terms').value.trim(),
          includeLoading: $('opt-loading').checked,
          includeUnloading: $('opt-unloading').checked,
          includeOda: $('opt-oda').checked,
          items: state.goodsItems.map((it) => ({
            article: it.article.trim(),
            qty: Number(it.qty || 1),
            unit: it.unit,
            length: Number(it.length || 0),
            breadth: Number(it.breadth || 0),
            height: Number(it.height || 0),
            approxWeight: Number(it.approxWeight || 0)
          }))
        });

        showToast(`Booking confirmed! Docket No: ${res.booking.docketNo}`);
        openDocumentModal(res.booking, 'docket');
        refreshCustomerBookings();
        if (state.adminPin) loadAdminBookings();
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Tracking
    $('hero-track-form').addEventListener('submit', (e) => {
      e.preventDefault();
      handleTrackLookup($('hero-docket-input').value);
    });
    $('track-page-btn').addEventListener('click', () => {
      handleTrackLookup($('track-page-input').value);
    });
    document.querySelectorAll('.js-quick-track').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('hero-docket-input').value = btn.dataset.docket;
        handleTrackLookup(btn.dataset.docket);
      });
    });

    // Printable Modal Controls
    $('tab-docket-copy').addEventListener('click', () => {
      if (state.activeDocBooking) openDocumentModal(state.activeDocBooking, 'docket');
    });
    $('tab-invoice-copy').addEventListener('click', () => {
      if (state.activeDocBooking) openDocumentModal(state.activeDocBooking, 'invoice');
    });
    $('print-doc-btn').addEventListener('click', () => window.print());
    $('close-docket-modal').addEventListener('click', () => $('docket-modal').classList.add('hidden'));
    $('docket-modal').addEventListener('click', (e) => {
      if (e.target === $('docket-modal')) $('docket-modal').classList.add('hidden');
    });

    // Footer Owner Admin Modal
    function setAdminModalOpen(open) {
      const modal = $('admin-modal');
      const trigger = $('admin-login-trigger');
      if (!modal) return;
      modal.classList.toggle('hidden', !open);
      if (trigger) trigger.setAttribute('aria-expanded', String(open));
      if (open) {
        if (state.adminPin) {
          loadAdminBookings();
        } else {
          setTimeout(() => $('admin-pin-input')?.focus(), 40);
        }
      }
    }

    $('admin-login-trigger')?.addEventListener('click', () => {
      const isHidden = $('admin-modal')?.classList.contains('hidden');
      setAdminModalOpen(Boolean(isHidden));
    });

    $('admin-close-btn').addEventListener('click', () => {
      setAdminModalOpen(false);
    });

    $('admin-modal')?.addEventListener('click', (e) => {
      if (e.target === $('admin-modal')) setAdminModalOpen(false);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('admin-modal')?.classList.contains('hidden')) {
        setAdminModalOpen(false);
      }
    });

    $('admin-demo-unlock').addEventListener('click', () => {
      $('admin-pin-input').value = COMPANY.adminPin;
    });

    $('admin-pin-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const pin = $('admin-pin-input').value.trim();
      try {
        await verifyAdminPin(pin);
        state.adminPin = pin;
        sessionStorage.setItem(STORAGE_KEYS.ADMIN_PIN, pin);
        $('admin-pin-view').classList.add('hidden');
        $('admin-workspace-view').classList.remove('hidden');
        $('admin-lock-btn').classList.remove('hidden');
        await loadAdminBookings();
        showToast('Owner Admin Panel unlocked.');
      } catch (err) {
        showToast(err.message, true);
      }
    });

    $('admin-lock-btn').addEventListener('click', () => {
      state.adminPin = null;
      sessionStorage.removeItem(STORAGE_KEYS.ADMIN_PIN);
      $('admin-workspace-view').classList.add('hidden');
      $('admin-pin-view').classList.remove('hidden');
      $('admin-lock-btn').classList.add('hidden');
      $('admin-pin-input').value = '';
      showToast('Owner Admin Panel locked.');
    });

    $('admin-month-select').addEventListener('change', renderAdminDashboard);
    $('admin-status-filter').addEventListener('change', renderAdminDashboard);
    $('admin-search-input').addEventListener('input', renderAdminDashboard);
    $('admin-export-csv').addEventListener('click', exportMonthlyCsv);
  }

  function boot() {
    $('footer-year').textContent = String(new Date().getFullYear());
    initEvents();
    renderGoodsItems();
    populateAdminMonths();

    // Restore user session
    const savedUser = localStorage.getItem(STORAGE_KEYS.USER);
    if (savedUser) {
      try {
        setCurrentUser(JSON.parse(savedUser));
      } catch {
        setCurrentUser(null);
      }
    } else {
      renderAuthUI();
      refreshCustomerBookings();
    }

    // Restore admin session if unlocked in this tab
    const savedPin = sessionStorage.getItem(STORAGE_KEYS.ADMIN_PIN);
    if (savedPin) {
      state.adminPin = savedPin;
      $('admin-pin-view').classList.add('hidden');
      $('admin-workspace-view').classList.remove('hidden');
      $('admin-lock-btn').classList.remove('hidden');
      loadAdminBookings();
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
