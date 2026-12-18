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
    gstRate: 0.05
  };

  const SUPABASE_CONFIG = {
    url: 'https://umvfqspksfdnnlxnfwry.supabase.co',
    publishableKey: 'sb_publishable_1ngxqlejXPvxPQMafg9oUQ_59550exs'
  };

  const STORAGE_KEYS = {
    USER: 'sbl_current_user_v1',
    USER_TOKEN: 'sbl_user_token_v2',
    ADMIN_TOKEN: 'sbl_admin_token_v2'
  };

  const STATUS_ORDER = [
    'BOOKED & READY FOR DISPATCH AT PATNA',
    'Picked Up',
    'In Transit',
    'Out for Delivery',
    'Delivered'
  ];

  const state = {
    currentUser: null,
    userToken: null,
    adminToken: null,
    adminBookings: [],
    customerBookings: [],
    goodsItems: [
      { article: '', qty: 1, unit: 'Boxes', length: '', breadth: '', height: '', unitWeight: '', approxWeight: '' }
    ],
    activeDocBooking: null,
    activeDocMode: 'docket',
    editingDocket: null,
    regChallengeId: '',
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

  function getLocalDateKey(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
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

  function computeVolumetricWeight(items = []) {
    return roundMoney(
      (items || []).reduce((sum, it) => {
        const q = Math.max(0, Number(it.qty || 0));
        const l = Math.max(0, Number(it.length || 0));
        const b = Math.max(0, Number(it.breadth || 0));
        const h = Math.max(0, Number(it.height || 0));
        return sum + roundMoney((q * l * b * h) / 5000);
      }, 0)
    );
  }

  function computePricing({
    approxWeight = 0,
    actualWeight = null,
    volumetricWeight = 0,
    ratePerKg = COMPANY.ratePerKg,
    includeLoading = true,
    includeUnloading = true,
    loadingPersons = null,
    unloadingPersons = null,
    includeOda = false,
    loadingCharge = COMPANY.loadingCharge,
    unloadingCharge = COMPANY.unloadingCharge,
    odaCharge = COMPANY.odaCharge,
    isInterstate = false,
    rcmApplicable = false
  }) {
    const baseWeight =
      actualWeight !== null && actualWeight !== '' && Number(actualWeight) > 0
        ? Number(actualWeight)
        : Number(approxWeight || 0);
    const volWt = roundMoney(Math.max(0, Number(volumetricWeight || 0)));
    const billableWeight = roundMoney(Math.max(baseWeight, volWt));
    const rate = Number(ratePerKg) > 0 ? Number(ratePerKg) : COMPANY.ratePerKg;
    const freight = roundMoney(billableWeight * rate);
    const lp = includeLoading ? Math.max(1, Math.round(Number(loadingPersons ?? 1))) : 0;
    const up = includeUnloading ? Math.max(1, Math.round(Number(unloadingPersons ?? 1))) : 0;
    const loading = roundMoney(lp * loadingCharge);
    const unloading = roundMoney(up * unloadingCharge);
    const oda = includeOda ? roundMoney(odaCharge) : 0;
    const subTotal = roundMoney(freight + loading + unloading + oda);

    // Single-step 5% GST calculation; SGST rounded down to paisa, CGST gets remainder
    const totalGst = roundMoney(subTotal * COMPANY.gstRate);
    let sgst = 0;
    let cgst = 0;
    let igst = 0;
    if (isInterstate) {
      igst = totalGst;
    } else {
      sgst = Math.floor(totalGst * 50) / 100;
      cgst = roundMoney(totalGst - sgst);
    }
    const grandTotal = roundMoney(subTotal + totalGst);

    return {
      billableWeight,
      volumetricWeight: volWt,
      chargeableWeight: billableWeight,
      ratePerKg: rate,
      freight,
      loading,
      unloading,
      loadingPersons: lp,
      unloadingPersons: up,
      oda,
      subTotal,
      sgst,
      cgst,
      igst,
      isInterstate: Boolean(isInterstate),
      rcmApplicable: Boolean(rcmApplicable),
      grandTotal
    };
  }

  function numberToWords(num) {
    const n = Math.floor(Math.abs(Number(num || 0)));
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

  function amountToWordsINR(amount) {
    const fixed = roundMoney(Math.max(0, Number(amount || 0))).toFixed(2);
    const [rupeesStr, paiseStr] = fixed.split('.');
    const rupees = Number(rupeesStr);
    const paise = Number(paiseStr);
    if (paise > 0) {
      return `Rupees ${numberToWords(rupees)} and ${numberToWords(paise)} Paise Only`;
    }
    return `Rupees ${numberToWords(rupees)} Only`;
  }

  function weightToWords(weight) {
    const fixed = roundMoney(Math.max(0, Number(weight || 0))).toFixed(2).replace(/\.?0+$/, '');
    const [wholeStr, decStr] = fixed.split('.');
    const wholeWords = numberToWords(Number(wholeStr || 0));
    if (!decStr) {
      return `${wholeWords} Kilograms Only`;
    }
    const digitWords = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
    const decWords = decStr.split('').map((d) => digitWords[Number(d)]).join(' ');
    return `${wholeWords} Point ${decWords} Kilograms Only`;
  }

  const VALIDATORS = {
    stripTags(v) {
      return String(v ?? '').replace(/<[^>]*>/g, '').trim();
    },
    isValidName(v) {
      const s = this.stripTags(v);
      return s.length >= 2 && s.length <= 60 && /^[A-Za-z][A-Za-z0-9 .,&'()/-]{1,59}$/.test(s) && /[A-Za-z].*[A-Za-z]/.test(s);
    },
    isValidPhone(v) {
      return /^[6-9][0-9]{9}$/.test(String(v ?? '').trim());
    },
    isValidEmail(v) {
      const s = String(v ?? '').trim().toLowerCase();
      const [local] = s.split('@');
      return Boolean(
        local &&
        local.length <= 64 &&
        !s.includes('..') &&
        /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,}$/.test(s)
      );
    },
    isValidGstinFormat(v) {
      const s = String(v ?? '').trim().toUpperCase();
      return s === '' || /^(0[1-9]|[12][0-9]|3[0-8])[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(s);
    },
    isValidGstin(v) {
      const s = String(v ?? '').trim().toUpperCase();
      if (s === '') return true;
      if (!this.isValidGstinFormat(s)) return false;
      const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      let sum = 0;
      for (let i = 0; i < 14; i++) {
        const code = chars.indexOf(s[i]);
        if (code < 0) return false;
        const prod = code * (i % 2 === 0 ? 1 : 2);
        sum += Math.floor(prod / 36) + (prod % 36);
      }
      const expected = chars[(36 - (sum % 36)) % 36];
      return s[14] === expected;
    },
    isValidPincode(v) {
      const s = String(v ?? '').replace(/\s+/g, '').trim();
      return s === '' || /^[0-9]{6}$/.test(s);
    },
    isValidAddress(v) {
      const s = this.stripTags(v);
      return s.length >= 10 && s.length <= 200 && /[A-Za-z]/.test(s);
    },
    isValidVehicle(v) {
      const s = String(v ?? '').trim().toUpperCase();
      return s === '' || /^[A-Z]{2}[0-9]{2}[A-Z]{1,3}[0-9]{4}$/.test(s);
    }
  };

  function getStatusBadgeClass(status) {
    const s = String(status || '').toLowerCase();
    if (s.includes('void')) return 'status-voided';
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

  function generateQrMatrixSvg(text) {
    const str = String(text || 'SBL');
    const size = 21;
    const cells = Array.from({ length: size }, () => Array(size).fill(false));
    const drawFinder = (r0, c0) => {
      for (let r = 0; r < 7; r += 1) {
        for (let c = 0; c < 7; c += 1) {
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          cells[r0 + r][c0 + c] = border || inner;
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);
    let seed = 2166136261;
    for (let i = 0; i < str.length; i += 1) {
      seed ^= str.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        const inTopLeft = r < 8 && c < 8;
        const inTopRight = r < 8 && c >= size - 8;
        const inBottomLeft = r >= size - 8 && c < 8;
        if (inTopLeft || inTopRight || inBottomLeft) continue;
        if (r === 6 || c === 6) {
          cells[r][c] = (r + c) % 2 === 0;
          continue;
        }
        seed ^= (r * 31 + c * 17 + 7);
        seed = Math.imul(seed, 1664525) + 1013904223;
        cells[r][c] = ((seed >>> 24) & 1) === 1;
      }
    }
    const rects = [];
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (cells[r][c]) {
          rects.push(`<rect x="${c + 1}" y="${r + 1}" width="1" height="1" fill="#0f172a"/>`);
        }
      }
    }
    return `<svg viewBox="0 0 ${size + 2} ${size + 2}" width="54" height="54" aria-label="QR Code ${escapeHtml(str)}"><rect width="${size + 2}" height="${size + 2}" fill="#fff"/>${rects.join('')}</svg>`;
  }

  // =========================================================
  // Data Layer (Local API Server + Direct Supabase Fallback)
  // =========================================================
  function cleanSupabaseErrorMessage(message) {
    const raw = String(message || 'Request failed');
    return raw.replace(/^(VALIDATION|CONFLICT|UNAUTHORIZED|NOT_FOUND|RATE_LIMIT):\s*/i, '').trim();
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

  async function fetchHumanChallenge() {
    try {
      return await apiRequest('/api/auth/challenge');
    } catch (err) {
      if (!isServerUnavailable(err)) throw err;
      return await supabaseRpc('sbl_issue_challenge', {});
    }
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
        p_password: String(payload.password || ''),
        p_challenge_id: String(payload.challengeId || '').trim(),
        p_challenge_answer: String(payload.challengeAnswer || '').trim(),
        p_honeypot: String(payload.honeypot || '').trim()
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
    const body = { ...payload, sessionToken: state.userToken };
    try {
      return await apiRequest('/api/bookings', { method: 'POST', body: JSON.stringify(body) });
    } catch (err) {
      if (!isServerUnavailable(err)) throw err;
      return await supabaseRpc('sbl_create_booking', { p_payload: body });
    }
  }

  async function fetchUserBookings(sessionToken) {
    if (!sessionToken) return [];
    try {
      const data = await apiRequest(`/api/bookings?userToken=${encodeURIComponent(sessionToken)}`);
      return data.bookings || [];
    } catch (err) {
      if (!isServerUnavailable(err)) throw err;
      const data = await supabaseRpc('sbl_get_user_bookings', { p_session_token: sessionToken });
      return data.bookings || [];
    }
  }

  async function fetchDocket(docketNo) {
    try {
      const data = await apiRequest(`/api/bookings?docket=${encodeURIComponent(docketNo)}`);
      return data.summary || data.booking;
    } catch (err) {
      if (!isServerUnavailable(err)) throw err;
      const data = await supabaseRpc('sbl_track_docket', { p_docket_no: docketNo.trim().toUpperCase() });
      return data.summary || data.booking;
    }
  }

  async function fetchDocketVerified(docketNo, phoneLast4 = '') {
    const payload = {
      docketNo: docketNo.trim().toUpperCase(),
      phoneLast4: String(phoneLast4 || '').trim(),
      sessionToken: state.userToken || '',
      adminToken: state.adminToken || ''
    };
    try {
      const data = await apiRequest('/api/bookings/track-verified', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      return data.booking;
    } catch (err) {
      if (!isServerUnavailable(err)) throw err;
      const data = await supabaseRpc('sbl_track_docket_verified', {
        p_docket_no: payload.docketNo,
        p_phone_last4: payload.phoneLast4,
        p_session_token: payload.sessionToken,
        p_admin_token: payload.adminToken
      });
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

  async function logoutAdminSession(sessionToken) {
    if (!sessionToken) return;
    try {
      await apiRequest('/api/admin/logout', { method: 'POST', body: JSON.stringify({ sessionToken }) });
    } catch (err) {
      if (isServerUnavailable(err)) {
        await supabaseRpc('sbl_admin_logout', { p_session_token: sessionToken }).catch(() => {});
      }
    }
  }

  async function changeAdminPin(sessionToken, currentPin, newPin) {
    try {
      return await apiRequest('/api/admin/change-pin', {
        method: 'POST',
        body: JSON.stringify({ sessionToken, currentPin, newPin })
      });
    } catch (err) {
      if (!isServerUnavailable(err)) throw err;
      return await supabaseRpc('sbl_admin_change_pin', {
        p_session_token: sessionToken,
        p_current_pin: currentPin,
        p_new_pin: newPin
      });
    }
  }

  async function fetchAdminBookings(sessionToken, month = 'ALL') {
    try {
      const data = await apiRequest(
        `/api/bookings?scope=admin&month=${encodeURIComponent(month)}`,
        { headers: { 'x-admin-token': sessionToken } }
      );
      return data.bookings || [];
    } catch (err) {
      if (!isServerUnavailable(err)) throw err;
      const data = await supabaseRpc('sbl_admin_get_bookings', {
        p_session_token: String(sessionToken || '').trim(),
        p_month: month || 'ALL'
      });
      return data.bookings || [];
    }
  }

  async function updateBookingPickup(docketNo, payload) {
    const body = { ...payload, sessionToken: state.adminToken };
    try {
      return await apiRequest(`/api/bookings/${encodeURIComponent(docketNo)}`, {
        method: 'PATCH',
        body: JSON.stringify(body)
      });
    } catch (err) {
      if (!isServerUnavailable(err)) throw err;
      return await supabaseRpc('sbl_admin_update_booking', {
        p_docket_no: docketNo.trim().toUpperCase(),
        p_payload: body
      });
    }
  }

  async function voidAdminBooking(docketNo, reason) {
    try {
      return await apiRequest('/api/admin/void', {
        method: 'POST',
        body: JSON.stringify({ sessionToken: state.adminToken, docketNo, reason })
      });
    } catch (err) {
      if (!isServerUnavailable(err)) throw err;
      return await supabaseRpc('sbl_admin_void_booking', {
        p_session_token: state.adminToken,
        p_docket_no: docketNo.trim().toUpperCase(),
        p_reason: reason
      });
    }
  }

  async function deleteAdminBooking(docketNo, reason = 'Duplicate entry') {
    try {
      return await apiRequest('/api/admin/delete', {
        method: 'POST',
        body: JSON.stringify({ sessionToken: state.adminToken, docketNo, reason })
      });
    } catch (err) {
      if (!isServerUnavailable(err)) throw err;
      return await supabaseRpc('sbl_admin_delete_booking', {
        p_session_token: state.adminToken,
        p_docket_no: docketNo.trim().toUpperCase(),
        p_reason: reason
      });
    }
  }

  // =========================================================
  // Auth & Profile Rendering
  // =========================================================
  function setCurrentUser(user, sessionToken = null) {
    state.currentUser = user;
    if (user) {
      if (sessionToken) state.userToken = sessionToken;
      localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
      if (state.userToken) localStorage.setItem(STORAGE_KEYS.USER_TOKEN, state.userToken);
    } else {
      state.userToken = null;
      localStorage.removeItem(STORAGE_KEYS.USER);
      localStorage.removeItem(STORAGE_KEYS.USER_TOKEN);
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
    if ($('opt-rcm')) {
      $('opt-rcm').checked = Boolean(state.currentUser.gstNo);
    }
    updateLiveSummary();
  }

  function syncBookingEwayUi() {
    const val = Number($('shipment-value')?.value || 0);
    const ewb = String($('eway-bill-no')?.value || '').trim();
    const box = $('eway-bill-box');
    const pill = $('eway-alert-pill');
    const chk = $('opt-eway-required');
    const overThreshold = val > 50000;
    if (chk) {
      if (overThreshold) {
        chk.checked = true;
        chk.disabled = true;
      } else {
        chk.disabled = false;
        if (ewb.length === 12) chk.checked = true;
      }
    }
    const isReq = overThreshold || Boolean(chk?.checked) || ewb !== '';
    if (box) box.classList.toggle('required', isReq);
    if (pill) {
      if (overThreshold) {
        pill.textContent = 'Mandatory: E-Way Bill Required (> ₹50,000)';
      } else if (isReq) {
        pill.textContent = 'E-Way Bill Selected';
      } else {
        pill.textContent = 'Optional (≤ ₹50,000)';
      }
    }
  }

  function resetBookingForm() {
    const form = $('booking-form');
    if (form) form.reset();
    ['shipper-name', 'shipper-phone', 'shipper-gst', 'shipper-address',
     'consignee-name', 'consignee-phone', 'consignee-gst', 'consignee-address',
     'consignee-pincode', 'shipment-value', 'eway-bill-no'].forEach((id) => {
      if ($(id)) $(id).value = '';
    });
    if ($('booking-pincode-hint')) {
      $('booking-pincode-hint').textContent = '';
      $('booking-pincode-hint').classList.add('hidden');
      $('booking-pincode-hint').classList.remove('oda');
    }
    if ($('opt-eway-required')) {
      $('opt-eway-required').checked = false;
      $('opt-eway-required').disabled = false;
    }
    syncBookingEwayUi();
    state.goodsItems = [
      { article: '', qty: 1, unit: 'Boxes', length: '', breadth: '', height: '', unitWeight: '', approxWeight: '' }
    ];
    if ($('opt-loading-persons')) {
      $('opt-loading-persons').value = '1';
      $('opt-loading-persons').disabled = false;
    }
    if ($('opt-unloading-persons')) {
      $('opt-unloading-persons').value = '1';
      $('opt-unloading-persons').disabled = false;
    }
    renderGoodsItems();
  }

  // =========================================================
  // Goods Items & Live Summary Calculation
  // =========================================================
  function computeItemMetrics(item) {
    const qty = Math.max(0, Math.round(Number(item.qty || 0)));
    const l = Math.max(0, Number(item.length || 0));
    const b = Math.max(0, Number(item.breadth || 0));
    const h = Math.max(0, Number(item.height || 0));
    const unitWeight = Math.max(0, Number(item.unitWeight || 0));
    const perUnitVolWt = roundMoney((l * b * h) / 5000);
    const totalVolWt = roundMoney((qty * l * b * h) / 5000);
    const totalVolCbm = qty > 0 && l > 0 && b > 0 && h > 0 ? (qty * l * b * h) / 1000000 : 0;
    const totalApproxWt = unitWeight > 0
      ? roundMoney(qty * unitWeight)
      : roundMoney(Math.max(0, Number(item.approxWeight || 0)));
    const billableWt = roundMoney(Math.max(totalApproxWt, totalVolWt));
    return { qty, l, b, h, unitWeight, perUnitVolWt, totalVolWt, totalVolCbm, totalApproxWt, billableWt };
  }

  function formatItemCalcHtml(item) {
    const m = computeItemMetrics(item);
    const unitLabel = escapeHtml(item.unit || 'Boxes');
    return `
      <span>Total Units: <strong>${m.qty} ${unitLabel}</strong></span>
      <span>•</span>
      <span>Total Approx Wt (${m.qty} × ${m.unitWeight.toFixed(2)} kg): <strong>${m.totalApproxWt.toFixed(2)} Kg</strong></span>
      <span>•</span>
      <span>Vol. Measurement (${m.qty} × ${m.perUnitVolWt.toFixed(2)} kg): <strong>${m.totalVolWt.toFixed(2)} Kg</strong> (${m.totalVolCbm.toFixed(3)} m³)</span>
      <span>•</span>
      <span>Billable: <strong style="color:var(--navy-800);">${m.billableWt.toFixed(2)} Kg</strong></span>
    `;
  }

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
            <label for="item-${idx}-article">Article / Goods Description *</label>
            <input id="item-${idx}-article" type="text" minlength="2" maxlength="80" class="js-item-field" data-index="${idx}" data-key="article" value="${escapeHtml(item.article)}" placeholder="e.g. Medical Goods, Garments" required />
          </div>
          <div class="field">
            <label for="item-${idx}-qty">Qty *</label>
            <input id="item-${idx}-qty" type="number" min="1" max="10000" step="1" class="js-item-field" data-index="${idx}" data-key="qty" value="${escapeHtml(item.qty)}" required />
          </div>
          <div class="field">
            <label for="item-${idx}-unit">Unit</label>
            <select id="item-${idx}-unit" class="js-item-field" data-index="${idx}" data-key="unit">
              ${['Boxes', 'Cartons', 'Bags', 'Drums', 'Bundles', 'Pallets'].map((u) => `<option value="${u}" ${item.unit === u ? 'selected' : ''}>${u}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="item-${idx}-length">L / Box (cm) *</label>
            <input id="item-${idx}-length" type="number" min="1" max="500" step="0.1" class="js-item-field" data-index="${idx}" data-key="length" value="${escapeHtml(item.length)}" placeholder="1 box L" required />
          </div>
          <div class="field">
            <label for="item-${idx}-breadth">B / Box (cm) *</label>
            <input id="item-${idx}-breadth" type="number" min="1" max="500" step="0.1" class="js-item-field" data-index="${idx}" data-key="breadth" value="${escapeHtml(item.breadth)}" placeholder="1 box B" required />
          </div>
          <div class="field">
            <label for="item-${idx}-height">H / Box (cm) *</label>
            <input id="item-${idx}-height" type="number" min="1" max="500" step="0.1" class="js-item-field" data-index="${idx}" data-key="height" value="${escapeHtml(item.height)}" placeholder="1 box H" required />
          </div>
          <div class="field">
            <label for="item-${idx}-unitWeight">Wt / Box (Kg) *</label>
            <input id="item-${idx}-unitWeight" type="number" min="0.1" max="50000" step="0.1" class="js-item-field" data-index="${idx}" data-key="unitWeight" value="${escapeHtml(item.unitWeight ?? item.approxWeight ?? '')}" placeholder="1 box wt" required />
          </div>
        </div>
        <div id="item-${idx}-calc" class="item-calc-bar">${formatItemCalcHtml(item)}</div>
      </div>
    `
      )
      .join('');

    container.querySelectorAll('.js-item-field').forEach((el) => {
      el.addEventListener('input', (e) => {
        const i = Number(e.target.dataset.index);
        const k = e.target.dataset.key;
        state.goodsItems[i][k] = e.target.value;
        const item = state.goodsItems[i];
        const qty = Math.max(0, Math.round(Number(item.qty || 0)));
        const uw = Number(item.unitWeight || 0);
        item.approxWeight = uw > 0 ? roundMoney(qty * uw) : '';
        const calcEl = $(`item-${i}-calc`);
        if (calcEl) calcEl.innerHTML = formatItemCalcHtml(item);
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
      state.goodsItems.reduce((sum, item) => sum + computeItemMetrics(item).totalApproxWt, 0)
    );
    const volumetricWeight = computeVolumetricWeight(state.goodsItems);
    const includeLoading = $('opt-loading').checked;
    const includeUnloading = $('opt-unloading').checked;
    const loadInput = $('opt-loading-persons');
    const unloadInput = $('opt-unloading-persons');
    if (loadInput) loadInput.disabled = !includeLoading;
    if (unloadInput) unloadInput.disabled = !includeUnloading;
    const loadingPersons = includeLoading ? Math.max(1, Math.min(50, Math.round(Number(loadInput?.value || 1)))) : 0;
    const unloadingPersons = includeUnloading ? Math.max(1, Math.min(50, Math.round(Number(unloadInput?.value || 1)))) : 0;

    const includeOda = $('opt-oda').checked;
    const rcmApplicable = Boolean($('opt-rcm')?.checked);
    const consigneeGst = String($('consignee-gst')?.value || '').trim().toUpperCase();
    const isInterstate = VALIDATORS.isValidGstin(consigneeGst) && consigneeGst !== '' && consigneeGst.slice(0, 2) !== '10';

    const p = computePricing({
      approxWeight: totalWeight,
      volumetricWeight,
      includeLoading,
      includeUnloading,
      loadingPersons,
      unloadingPersons,
      includeOda,
      isInterstate,
      rcmApplicable
    });

    $('sum-weight').textContent = `${totalWeight.toFixed(2)} Kg`;
    if ($('sum-vol-weight')) $('sum-vol-weight').textContent = `${volumetricWeight.toFixed(2)} Kg`;
    if ($('sum-charge-weight')) $('sum-charge-weight').textContent = `${p.chargeableWeight.toFixed(2)} Kg`;
    $('sum-weight-calc').textContent = p.chargeableWeight.toFixed(2);
    $('sum-freight').textContent = formatINR(p.freight);
    if ($('sum-loading-meta')) $('sum-loading-meta').textContent = `(${p.loadingPersons} × ₹500)`;
    if ($('sum-unloading-meta')) $('sum-unloading-meta').textContent = `(${p.unloadingPersons} × ₹500)`;
    $('sum-loading').textContent = formatINR(p.loading);
    $('sum-unloading').textContent = formatINR(p.unloading);
    $('sum-oda').textContent = formatINR(p.oda);
    $('sum-subtotal').textContent = formatINR(p.subTotal);
    const taxBox = $('sum-tax-rows');
    if (taxBox) {
      taxBox.innerHTML = p.isInterstate
        ? `<div class="sum-row muted"><span>IGST (5%)</span><span>${formatINR(p.igst)}</span></div>`
        : `<div class="sum-row muted"><span>SGST (2.5%)</span><span>${formatINR(p.sgst)}</span></div>
           <div class="sum-row muted"><span>CGST (2.5%)</span><span>${formatINR(p.cgst)}</span></div>`;
    }
    $('sum-rcm-note')?.classList.toggle('hidden', !rcmApplicable);
    $('sum-grand').textContent = formatINR(p.grandTotal);
  }

  // =========================================================
  // Printable Docket & Consignment Note Renderer
  // =========================================================
  function renderDocketHtml(b) {
    const volWt = Number(b.volumetricWeight || computeVolumetricWeight(b.items));
    const p = b.pricing || computePricing({ ...b, volumetricWeight: volWt });
    const chargeableWt = Number(p.chargeableWeight || p.billableWeight || b.actualWeight || b.approxWeight);
    const actualOrApproxWt = b.actualWeight
      ? `${Number(b.actualWeight).toFixed(2)}`
      : `${Number(b.approxWeight).toFixed(2)} (Approx)`;
    const totalPkgs = (b.items || []).reduce((sum, it) => sum + Math.max(0, Number(it.qty || 0)), 0) || 1;
    const goodsSummary = (b.items || [])
      .map((it) => `${escapeHtml(it.article)} (${escapeHtml(it.qty)} ${escapeHtml(it.unit || 'Box')}, ${Number(it.length || 0)}×${Number(it.breadth || 0)}×${Number(it.height || 0)} cm)`)
      .join('; ');
    const taxLabel = p.igst > 0 ? 'IGST (5%)' : 'CGST (2.5%) &amp; SGST (2.5%)';
    const taxTotal = p.igst > 0 ? p.igst : roundMoney(p.sgst + p.cgst);
    const ewayLabel = (b.ewayBillRequired || Number(b.declaredValue || 0) > 50000)
      ? `Req (${escapeHtml(b.ewayBillNo || 'Pending')})`
      : escapeHtml(b.ewayBillNo || 'Not Req');

    return `
      <div class="docket-sample-wrap">
        <div class="docket-paper">
          <div class="docket-top-grid">
            <div class="docket-top-cell docket-support-cell">
              You can track Your shipments at <strong>South Bihar Logistics</strong> Portal. You can also reach us at Customer Care <strong>${COMPANY.carePhone}</strong> / <strong>${COMPANY.altPhone}</strong><br/>
              Email: ${COMPANY.email}
            </div>
            <div class="docket-top-cell docket-logo-cell">
              <img src="assets/sbl-logo.jpeg" alt="South Bihar Logistics" />
            </div>
            <div class="docket-top-cell docket-id-cell">
              <div>
                <div class="docket-no-title">Docket No ${escapeHtml(b.docketNo)}</div>
                <div class="docket-nonneg">(NON-NEGOTIABLE DOCKET)</div>
              </div>
              <div class="docket-qr-box">${generateQrMatrixSvg(b.docketNo)}</div>
            </div>
          </div>

          <div class="docket-party-grid">
            <div class="docket-party-col">
              <div class="docket-col-title">
                <span>Shipper Address</span>
                <span>Code ${escapeHtml(b.userId || 'SBL')}</span>
              </div>
              <div class="docket-party-name">${escapeHtml(b.consignor.name)}</div>
              <div class="docket-kv">${escapeHtml(b.consignor.address)}</div>
              <div class="docket-kv">PH NO: ${escapeHtml(b.consignor.phone)}${b.consignor.gstNo ? ` , GST: ${escapeHtml(b.consignor.gstNo)}` : ''}</div>
            </div>

            <div class="docket-party-col">
              <div class="docket-col-title">
                <span>Receiver Address</span>
                <span>Hub ${escapeHtml(b.consignee.destinationHub)}</span>
              </div>
              <div class="docket-party-name">${escapeHtml(b.consignee.name)}</div>
              <div class="docket-kv">${escapeHtml(b.consignee.address)}${b.deliveryPincode ? `, PIN-${escapeHtml(b.deliveryPincode)}` : ''}</div>
              <div class="docket-kv">PH NO: ${escapeHtml(b.consignee.phone)} , GST No: ${escapeHtml(b.consignee.gstNo || 'N/A')}</div>
            </div>

            <div class="docket-party-col docket-dispatch-col">
              <div class="docket-dispatch-row"><span>Origin :</span><strong>${escapeHtml(b.bookingBranch || 'Patna-HQ')}</strong></div>
              <div class="docket-dispatch-row"><span>Destination :</span><strong>${escapeHtml(b.deliveryBranch || b.consignee.destinationHub)}</strong></div>
              <div class="docket-dispatch-row"><span>Vehicle / LR :</span><span>${escapeHtml(b.vehicleNo || 'Pending')} / ${escapeHtml(b.lrNo || 'Pending')}</span></div>
              <div class="docket-dispatch-row"><span>Booking Date :</span><span>${formatDateTime(b.createdAt)}</span></div>
              <div class="docket-dispatch-row"><span>Assured Dly :</span><span>${escapeHtml(b.estDelivery || '1-2 Days')}</span></div>
              <div class="docket-dispatch-row"><span>Risk Coverage :</span><span>${escapeHtml(b.risk || 'Owner Risk')}</span></div>
            </div>
          </div>

          <div class="docket-body-grid">
            <div class="docket-attr-col">
              <table class="docket-attr-table">
                <tbody>
                  <tr><td colspan="2"><strong>Invoice / Pkg Ref :</strong> ${escapeHtml(b.invoiceNo || b.docketNo)}</td></tr>
                  <tr><td colspan="2"><strong>Ref / Driver :</strong> ${escapeHtml(b.lrNo || 'Pending Pickup')}${b.driverName ? ` • ${escapeHtml(b.driverName)}${b.driverPhone ? ` (${escapeHtml(b.driverPhone)})` : ''}` : ''}</td></tr>
                  <tr><td colspan="2"><strong>Goods Description :</strong> ${goodsSummary}</td></tr>
                  <tr><td colspan="2"><strong>Basis :</strong> ${escapeHtml(b.basis || 'To Pay')} (${escapeHtml(getBookingBillingCycle(b))})</td></tr>
                  <tr>
                    <td><strong>Bill Amt:</strong> ${formatINR(p.grandTotal)}</td>
                    <td><strong>No. of Pkgs :</strong> ${totalPkgs}</td>
                  </tr>
                  <tr>
                    <td><strong>SAC / RCM :</strong> 996511 / ${b.rcmApplicable ? 'Yes' : 'No'}</td>
                    <td><strong>E-Way Bill :</strong> ${ewayLabel}</td>
                  </tr>
                  <tr>
                    <td><strong>ACT Wt(Kgs):</strong> ${actualOrApproxWt}</td>
                    <td><strong>CHR Wt(Kgs):</strong> ${chargeableWt.toFixed(2)}${volWt > 0 ? ` (Vol:${volWt.toFixed(1)})` : ''}</td>
                  </tr>
                  <tr>
                    <td><strong>Service :</strong> ${escapeHtml(b.mode || 'Surface Express')}</td>
                    <td><strong>Cargo Value :</strong> ${Number(b.declaredValue || 0) > 0 ? formatINR(b.declaredValue) : '—'}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div class="docket-charges-col">
              <table class="docket-charges-table">
                <thead>
                  <tr><th>Details</th><th style="text-align:right;">Amount</th></tr>
                </thead>
                <tbody>
                  <tr><td>Freight (@₹${p.ratePerKg}/kg)</td><td>${formatINR(p.freight)}</td></tr>
                  <tr><td>Loading (${p.loadingPersons ?? (b.includeLoading !== false ? 1 : 0)} × ₹500)</td><td>${formatINR(p.loading)}</td></tr>
                  <tr><td>Unloading (${p.unloadingPersons ?? (b.includeUnloading !== false ? 1 : 0)} × ₹500)</td><td>${formatINR(p.unloading)}</td></tr>
                  <tr><td>ODA / ODC Charge</td><td>${formatINR(p.oda)}</td></tr>
                  <tr class="docket-subtotal-row"><td>Sub Total</td><td>${formatINR(p.subTotal)}</td></tr>
                  <tr><td>${taxLabel}</td><td>${formatINR(taxTotal)}</td></tr>
                  <tr class="docket-grand-row"><td>Grand Total</td><td>${formatINR(p.grandTotal)}</td></tr>
                </tbody>
              </table>
            </div>

            <div class="docket-sign-col">
              <div class="docket-sign-box">
                <div class="docket-sign-space"></div>
                <div class="docket-sign-label">Shipper's / Receiver's Sign</div>
              </div>
              <div class="docket-company-box">
                <div><strong>${COMPANY.name}</strong></div>
                <div>GST No : ${COMPANY.gstNo}</div>
                <div>PAN NO : ${COMPANY.panNo}</div>
                <div>Status : <strong>${escapeHtml(b.status)}</strong></div>
              </div>
              <div class="docket-copy-banner">CUSTOMER E-COPY</div>
            </div>
          </div>

          <div class="docket-bottom-bar">
            <div class="docket-terms-line">
              <div><strong>Spl.Instruction:</strong> ${escapeHtml(b.pickupNotes || 'Handle with care. Verify packages & seal at delivery.')}</div>
              <div>Your obtaining this docket signifies your consent to the T&amp;C of South Bihar Logistics for carrying the shipment.</div>
            </div>
            <div class="docket-stamp-meta">
              <div>${escapeHtml(b.docketNo)}</div>
              <div>${formatDateTime(b.createdAt)}</div>
            </div>
          </div>
        </div>
        ${!b.actualWeight ? '<div class="docket-footnote">* Actual Weight, LR No. &amp; Vehicle No. to be updated by South Bihar Logistics at pickup.</div>' : ''}
      </div>
    `;
  }

  function renderInvoiceHtml(b) {
    const volWt = Number(b.volumetricWeight || computeVolumetricWeight(b.items));
    const p = b.pricing || computePricing({ ...b, volumetricWeight: volWt });
    const weightVal = Number(p.chargeableWeight || p.billableWeight || (b.actualWeight ? b.actualWeight : b.approxWeight));
    const taxLabel = p.igst > 0 ? 'IGST (5%)' : 'SGST (2.5%) + CGST (2.5%)';
    const taxTotal = p.igst > 0 ? p.igst : roundMoney(p.sgst + p.cgst);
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
          <img src="assets/sbl-logo.jpeg" alt="South Bihar Logistics Watermark" />
        </div>

        <div class="invoice-top">
          <div>
            <img src="assets/sbl-logo.jpeg" alt="SBL" class="invoice-top-logo" />
          </div>
          <div class="invoice-company-meta">
            <div><strong>Phone:</strong> ${COMPANY.altPhone} / ${COMPANY.carePhone}</div>
            <div><strong>Email:</strong> ${COMPANY.email}</div>
            <div><strong>Address:</strong> ${COMPANY.address}</div>
            <div><strong>GST:</strong> ${COMPANY.gstNo}</div>
          </div>
          <div class="invoice-tagline">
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
            <div><strong>Docket No.:</strong> ${escapeHtml(b.docketNo)}</div>
            <div><strong>LR No.:</strong> ${escapeHtml(b.lrNo || 'Pending Pickup')}</div>
            <div><strong>Vehicle No.:</strong> ${escapeHtml(b.vehicleNo || 'Pending Pickup')}</div>
            ${b.driverName ? `<div><strong>Driver:</strong> ${escapeHtml(b.driverName)}${b.driverPhone ? ` (${escapeHtml(b.driverPhone)})` : ''}</div>` : ''}
            <div><strong>From → To:</strong> ${escapeHtml(b.bookingBranch)} → ${escapeHtml(b.deliveryBranch)}</div>
            <div><strong>SAC Code:</strong> 996511 (${escapeHtml(b.mode || 'Surface Express')})</div>
            ${(Number(b.declaredValue || 0) > 0 || b.ewayBillRequired || b.ewayBillNo) ? `<div><strong>E-Way Bill:</strong> ${(b.ewayBillRequired || Number(b.declaredValue || 0) > 50000) ? `Required (${escapeHtml(b.ewayBillNo || 'Pending')})` : 'Optional'}${Number(b.declaredValue || 0) > 0 ? ` • Val: ${formatINR(b.declaredValue)}` : ''}</div>` : ''}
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
          <div class="invoice-notes-col">
            <p><strong>Chargeable Weight (in words):</strong> ${weightToWords(weightVal)} (${weightVal.toFixed(2)} kg${volWt > 0 ? `, Vol: ${volWt.toFixed(2)} kg` : ''})</p>
            <p><strong>Total Amount (in words):</strong> ${amountToWordsINR(p.grandTotal)}</p>
            <p><strong>GST Reverse Charge (RCM):</strong> ${b.rcmApplicable ? 'Yes — Tax payable under Reverse Charge' : 'No (Forward Charge)'}</p>
            <p><strong>Payment Terms:</strong> ${escapeHtml(b.paymentTerms || 'RTGS/NEFT/Cash as per agreement')} (${escapeHtml(b.basis)})</p>
            <div class="invoice-terms">
              <strong>Terms &amp; Conditions:</strong><br/>
              1. Goods are booked at the owner's risk unless insured.<br/>
              2. We are not responsible for loss, damage or delay due to natural calamity or unforeseen circumstances.<br/>
              3. Delivery will be made as per agreed destination and terms.<br/>
              4. In case of any dispute, Hajipur jurisdiction will apply.
            </div>
          </div>
          <table class="invoice-calc-table">
            <tr><td>Freight Charges</td><td style="text-align:right;">${formatINR(p.freight)}</td></tr>
            <tr><td>Loading (${p.loadingPersons ?? (b.includeLoading !== false ? 1 : 0)} × ₹500) &amp; Unloading (${p.unloadingPersons ?? (b.includeUnloading !== false ? 1 : 0)} × ₹500)</td><td style="text-align:right;">${formatINR(p.loading + p.unloading)}</td></tr>
            <tr><td>ODA / ODC Charges</td><td style="text-align:right;">${formatINR(p.oda)}</td></tr>
            <tr><td>${taxLabel}</td><td style="text-align:right;">${formatINR(taxTotal)}</td></tr>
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

  function renderDocketDetailsHtml(b) {
    const volWt = Number(b.volumetricWeight || computeVolumetricWeight(b.items));
    const p = b.pricing || computePricing({ ...b, volumetricWeight: volWt });
    const chargeableWt = Number(p.chargeableWeight || p.billableWeight || b.actualWeight || b.approxWeight);
    const itemsRows = (b.items || [])
      .map((it, idx) => {
        const uw = it.unitWeight ? `${Number(it.unitWeight).toFixed(2)} kg` : '—';
        const rowVol = roundMoney((Number(it.qty || 0) * Number(it.length || 0) * Number(it.breadth || 0) * Number(it.height || 0)) / 5000);
        return `
        <tr>
          <td>${idx + 1}</td>
          <td><strong>${escapeHtml(it.article)}</strong></td>
          <td>${escapeHtml(it.qty)} ${escapeHtml(it.unit || 'Boxes')}</td>
          <td>${Number(it.length || 0)} × ${Number(it.breadth || 0)} × ${Number(it.height || 0)} cm</td>
          <td>${uw}</td>
          <td><strong>${Number(it.approxWeight || 0).toFixed(2)} kg</strong></td>
          <td>${rowVol.toFixed(2)} kg</td>
        </tr>`;
      })
      .join('');

    return `
      <div class="docket-details-sheet">
        <div class="dd-head">
          <div>
            <span class="mini-label">FULL DOCKET OVERVIEW &amp; RECORDS</span>
            <h2>${escapeHtml(b.docketNo)}</h2>
            <div style="font-size:0.8rem;color:#475569;">
              Invoice No: <code>${escapeHtml(b.invoiceNo || '—')}</code> • Booked: <strong>${formatDateTime(b.createdAt)}</strong> • By: <strong>${escapeHtml(b.bookedBy || 'Customer (Self)')}</strong>
            </div>
            <div style="margin-top:6px;">
              <span class="status-pill ${getStatusBadgeClass(b.status)}">${escapeHtml(b.status)}</span>
              <span style="margin-left:8px;font-size:0.78rem;color:#334155;">Payment: <strong>${escapeHtml(b.basis || 'To Pay')}</strong> (${escapeHtml(getBookingBillingCycle(b))})</span>
            </div>
          </div>
          <div class="dd-quick-actions no-print">
            ${state.adminToken && b.status !== 'Voided' ? `<button type="button" class="btn btn-sm btn-accent js-open-edit-from-doc" data-docket="${escapeHtml(b.docketNo)}">Edit Docket / Vehicle &amp; Pickup</button>` : ''}
            ${state.adminToken ? `<button type="button" class="btn btn-sm btn-danger-outline js-delete-from-doc" data-docket="${escapeHtml(b.docketNo)}">Delete Docket</button>` : ''}
            <button type="button" class="btn btn-sm btn-primary js-switch-doc" data-mode="docket">Customer Booking Confirmation</button>
            <button type="button" class="btn btn-sm btn-outline-dark js-switch-doc" data-mode="invoice">Tax Invoice / Bill</button>
          </div>
        </div>

        <div class="dd-grid">
          <div class="dd-card">
            <h4>Shipper (Consignor)</h4>
            <div class="dd-kv"><strong>Name:</strong> ${escapeHtml(b.consignor?.name)}</div>
            <div class="dd-kv"><strong>Mobile:</strong> ${escapeHtml(b.consignor?.phone)}</div>
            <div class="dd-kv"><strong>GSTIN:</strong> ${escapeHtml(b.consignor?.gstNo || 'N/A')}</div>
            <div class="dd-kv"><strong>Pickup Address:</strong> ${escapeHtml(b.consignor?.address)}</div>
          </div>
          <div class="dd-card">
            <h4>Consignee (Receiver)</h4>
            <div class="dd-kv"><strong>Name:</strong> ${escapeHtml(b.consignee?.name)}</div>
            <div class="dd-kv"><strong>Mobile:</strong> ${escapeHtml(b.consignee?.phone)}</div>
            <div class="dd-kv"><strong>Consignee GST:</strong> ${escapeHtml(b.consignee?.gstNo || 'N/A')}</div>
            <div class="dd-kv"><strong>Destination Hub:</strong> ${escapeHtml(b.consignee?.destinationHub)}${b.deliveryPincode ? ` (PIN: <code>${escapeHtml(b.deliveryPincode)}</code>)` : ''}</div>
            <div class="dd-kv"><strong>Delivery Address:</strong> ${escapeHtml(b.consignee?.address)}</div>
          </div>
          <div class="dd-card">
            <h4>Dispatch, Vehicle &amp; Staff Assignment</h4>
            <div class="dd-kv"><strong>Route:</strong> ${escapeHtml(b.bookingBranch || 'Patna-HQ')} → ${escapeHtml(b.deliveryBranch || b.consignee?.destinationHub)}</div>
            <div class="dd-kv"><strong>Pickup Status:</strong> ${b.pickedUpAt ? `Confirmed on ${formatDateTime(b.pickedUpAt)}` : 'Pending Pickup Confirmation'}</div>
            <div class="dd-kv"><strong>Vehicle No.:</strong> ${escapeHtml(b.vehicleNo || 'Not Assigned')}</div>
            <div class="dd-kv"><strong>Driver:</strong> ${escapeHtml(b.driverName || '—')}${b.driverPhone ? ` (${escapeHtml(b.driverPhone)})` : ''}</div>
            <div class="dd-kv"><strong>LR No.:</strong> ${escapeHtml(b.lrNo || 'Pending Pickup')}</div>
            <div class="dd-kv"><strong>Assigned By:</strong> ${escapeHtml(b.assignedBy || '—')}</div>
            <div class="dd-kv"><strong>Est. Delivery:</strong> ${escapeHtml(b.estDelivery || '1-2 Days')} • <strong>Mode:</strong> ${escapeHtml(b.mode || 'Pending')}</div>
            ${b.pickupNotes ? `<div class="dd-kv"><strong>Remarks:</strong> ${escapeHtml(b.pickupNotes)}</div>` : ''}
          </div>
          <div class="dd-card">
            <h4>Weight, E-Way Bill &amp; Billing</h4>
            <div class="dd-kv"><strong>Approx Weight:</strong> ${Number(b.approxWeight || 0).toFixed(2)} kg • <strong>Volumetric Wt:</strong> ${volWt.toFixed(2)} kg</div>
            <div class="dd-kv"><strong>Actual Weight:</strong> ${b.actualWeight ? `${Number(b.actualWeight).toFixed(2)} kg` : 'Pending Pickup'} • <strong>Chargeable:</strong> ${chargeableWt.toFixed(2)} kg</div>
            <div class="dd-kv"><strong>Shipment Value:</strong> ${Number(b.declaredValue || 0) > 0 ? formatINR(b.declaredValue) : 'Not Declared'} • <strong>E-Way Bill:</strong> ${(b.ewayBillRequired || Number(b.declaredValue || 0) > 50000) ? `<strong style="color:#b45309;">Required (${escapeHtml(b.ewayBillNo || 'Pending')})</strong>` : (b.ewayBillNo ? escapeHtml(b.ewayBillNo) : 'Not Required')}</div>
            <div class="dd-kv"><strong>Freight (@₹${p.ratePerKg}/kg):</strong> ${formatINR(p.freight)}</div>
            <div class="dd-kv"><strong>Loading (${p.loadingPersons ?? (b.includeLoading !== false ? 1 : 0)}p) + Unloading (${p.unloadingPersons ?? (b.includeUnloading !== false ? 1 : 0)}p):</strong> ${formatINR((p.loading || 0) + (p.unloading || 0))}${p.oda > 0 ? ` • <strong>ODA:</strong> ${formatINR(p.oda)}` : ''}</div>
            <div class="dd-kv"><strong>Sub Total:</strong> ${formatINR(p.subTotal)} • <strong>GST (5%${b.rcmApplicable ? ' RCM' : ''}):</strong> ${formatINR(roundMoney((p.sgst || 0) + (p.cgst || 0) + (p.igst || 0)))}</div>
            <div class="dd-kv" style="font-size:1rem;color:#0b3d91;margin-top:4px;"><strong>Grand Total: ${formatINR(p.grandTotal)}</strong></div>
          </div>
        </div>

        <table class="dd-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Article Description</th>
              <th>Qty &amp; Unit</th>
              <th>1 Box (L × B × H)</th>
              <th>Wt / Box</th>
              <th>Total Approx Wt</th>
              <th>Total Vol. Wt</th>
            </tr>
          </thead>
          <tbody>
            ${itemsRows}
          </tbody>
        </table>
        ${b.podImage ? `
          <div class="pod-preview-card">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
              <div>
                <strong>Proof of Delivery (POD) Attached</strong>
                <div style="font-size:0.78rem;color:#475569;">Receiver: <strong>${escapeHtml(b.podReceiverName || b.consignee?.name || 'Verified')}</strong>${b.podUploadedAt ? ` • Uploaded: ${formatDateTime(b.podUploadedAt)}` : ''}</div>
              </div>
              <a href="${escapeHtml(b.podImage)}" download="POD-${escapeHtml(String(b.docketNo || 'SBL').replace(/[^A-Za-z0-9_-]/g, '_'))}.jpg" class="btn btn-xs btn-primary no-print">Download POD Slip</a>
            </div>
            <img src="${escapeHtml(b.podImage)}" alt="Proof of Delivery for ${escapeHtml(b.docketNo)}" />
          </div>` : ''}
      </div>
    `;
  }

  function openDocumentModal(booking, mode = 'docket') {
    state.activeDocBooking = booking;
    state.activeDocMode = mode;
    $('tab-docket-all')?.classList.toggle('active', mode === 'all');
    $('tab-docket-details')?.classList.toggle('active', mode === 'details');
    $('tab-docket-copy').classList.toggle('active', mode === 'docket');
    $('tab-invoice-copy').classList.toggle('active', mode === 'invoice');
    const area = $('printable-document-area');
    if (mode === 'all') {
      area.innerHTML = `
        <div class="doc-complete-pack">
          <div>
            <div class="doc-pack-section-banner no-print">1. Complete Customer &amp; Shipment Details</div>
            ${renderDocketDetailsHtml(booking)}
          </div>
          <div class="doc-pack-page-break">
            <div class="doc-pack-section-banner no-print">2. Booking Challan / Customer Copy (Confirmation Docket)</div>
            ${renderDocketHtml(booking)}
          </div>
          <div class="doc-pack-page-break">
            <div class="doc-pack-section-banner no-print">3. Tax Invoice / Consignment Bill</div>
            ${renderInvoiceHtml(booking)}
          </div>
        </div>
      `;
    } else if (mode === 'details') {
      area.innerHTML = renderDocketDetailsHtml(booking);
    } else if (mode === 'invoice') {
      area.innerHTML = renderInvoiceHtml(booking);
    } else {
      area.innerHTML = renderDocketHtml(booking);
    }
    area.querySelectorAll('.js-switch-doc').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.activeDocBooking) openDocumentModal(state.activeDocBooking, btn.dataset.mode);
      });
    });
    area.querySelectorAll('.js-open-edit-from-doc').forEach((btn) => {
      btn.addEventListener('click', () => {
        openPickupEditor(btn.dataset.docket);
      });
    });
    area.querySelectorAll('.js-delete-from-doc').forEach((btn) => {
      btn.addEventListener('click', () => {
        handleAdminDelete(btn.dataset.docket);
      });
    });
    const docEditBtn = $('docket-edit-btn');
    if (docEditBtn) {
      docEditBtn.classList.toggle('hidden', !(state.adminToken && booking.status !== 'Voided'));
    }
    const docDeleteBtn = $('docket-delete-btn');
    if (docDeleteBtn) {
      docDeleteBtn.classList.toggle('hidden', !state.adminToken);
    }
    const waBtn = $('whatsapp-share-btn');
    if (waBtn) {
      const p = booking.pricing || computePricing(booking);
      const msg = [
        `*SOUTH BIHAR LOGISTICS — SHIPMENT UPDATE*`,
        `Docket No: ${booking.docketNo}`,
        `Invoice No: ${booking.invoiceNo || '-'}`,
        `Route: ${booking.bookingBranch || 'Patna-HQ'} -> ${booking.consignee?.destinationHub || booking.deliveryBranch}`,
        `Consignee: ${booking.consignee?.name || '-'}`,
        `Status: ${booking.status}`,
        booking.vehicleNo ? `Vehicle / LR: ${booking.vehicleNo} (${booking.lrNo || 'Pending LR'})` : '',
        `Total Bill: ${formatINR(p.grandTotal)} (${booking.basis || 'To Pay'})`
      ].filter(Boolean).join('\n');
      waBtn.href = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    }
    $('docket-modal').classList.remove('hidden');
  }

  function renderTrackingTimeline(status, createdAt, pickedUpAt, updatedAt) {
    if (String(status) === 'Voided') {
      return '<div class="pin-check-result warn" style="margin:10px 0;">This docket has been <strong>Voided</strong> and cancelled.</div>';
    }
    const curIdx = Math.max(0, STATUS_ORDER.indexOf(status));
    const labels = [
      { title: 'Booked at HQ', time: createdAt ? formatDateTime(createdAt) : 'Confirmed' },
      { title: 'Picked Up', time: pickedUpAt ? formatDateTime(pickedUpAt) : 'Pending' },
      { title: 'In Transit', time: curIdx >= 2 ? 'On Route' : 'Awaiting' },
      { title: 'Out for Delivery', time: curIdx >= 3 ? 'Final Mile' : 'Awaiting' },
      { title: 'Delivered', time: curIdx >= 4 && updatedAt ? formatDateTime(updatedAt) : 'Pending' }
    ];
    return `
      <div class="track-timeline" aria-label="Shipment Tracking Progress">
        ${labels.map((step, i) => {
          const cls = i < curIdx ? 'done' : (i === curIdx ? 'current' : '');
          const icon = i < curIdx ? '✓' : String(i + 1);
          return `
            <div class="tl-step ${cls}">
              <div><span class="tl-dot">${icon}</span><strong>${step.title}</strong></div>
              <div style="margin-top:3px;font-size:0.69rem;">${escapeHtml(step.time)}</div>
            </div>`;
        }).join('')}
      </div>
    `;
  }

  // =========================================================
  // Tracking & Customer History
  // =========================================================
  function renderTrackSummary(summary) {
    const box = $('track-result-box');
    box.classList.remove('hidden');
    box.innerHTML = `
      <div class="track-top">
        <div>
          <span class="mini-label">DOCKET NUMBER</span>
          <h3 style="font-family:'JetBrains Mono',monospace;">${escapeHtml(summary.docketNo)}</h3>
        </div>
        <span class="status-pill ${getStatusBadgeClass(summary.status)}">${escapeHtml(summary.status)}</span>
      </div>
      ${renderTrackingTimeline(summary.status, summary.createdAt, summary.pickedUpAt, summary.updatedAt)}
      <div class="track-meta-grid">
        <div class="meta-tile"><span>Route</span><strong>${escapeHtml(summary.bookingBranch)} → ${escapeHtml(summary.deliveryBranch)}</strong></div>
        <div class="meta-tile"><span>Est. Delivery</span><strong>${escapeHtml(summary.estDelivery || '1-2 Days')}</strong></div>
        <div class="meta-tile"><span>Dispatch Mode</span><strong>${escapeHtml(summary.mode || 'Pending Assignment')}</strong></div>
        <div class="meta-tile"><span>Booked On</span><strong>${formatDateTime(summary.createdAt)}${summary.hasPod ? ' • POD Ready ✓' : ''}</strong></div>
      </div>
      <div class="track-verify-box">
        <div style="font-size:0.84rem;color:#475569;">
          <strong>Need full consignment details or printable Docket / Tax Bill?</strong><br/>
          <span>Verify the last 4 digits of the Shipper or Consignee mobile number.</span>
        </div>
        <form id="track-verify-form" class="track-verify-form">
          <label for="track-phone-last4" class="sr-only">Last 4 digits of mobile</label>
          <input id="track-phone-last4" type="tel" maxlength="4" pattern="[0-9]{4}" inputmode="numeric" placeholder="Last 4 digits" ${(state.userToken || state.adminToken) ? '' : 'required'} />
          <button type="submit" class="btn btn-sm btn-primary">Verify &amp; View Details</button>
        </form>
      </div>
    `;

    $('track-verify-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const last4 = $('track-phone-last4').value.trim();
      if (!state.userToken && !state.adminToken && !/^[0-9]{4}$/.test(last4)) {
        showToast('Enter the 4 digits of the Shipper or Consignee mobile number.', true);
        return;
      }
      try {
        const booking = await fetchDocketVerified(summary.docketNo, last4);
        renderTrackResult(booking);
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  function renderTrackResult(booking) {
    const box = $('track-result-box');
    const p = booking.pricing || computePricing(booking);
    box.classList.remove('hidden');
    box.innerHTML = `
      <div class="track-top">
        <div>
          <span class="mini-label">DOCKET NUMBER (VERIFIED)</span>
          <h3 style="font-family:'JetBrains Mono',monospace;">${escapeHtml(booking.docketNo)}</h3>
        </div>
        <span class="status-pill ${getStatusBadgeClass(booking.status)}">${escapeHtml(booking.status)}</span>
      </div>
      ${renderTrackingTimeline(booking.status, booking.createdAt, booking.pickedUpAt, booking.updatedAt)}
      <div class="track-meta-grid">
        <div class="meta-tile"><span>Consignor → Consignee</span><strong>${escapeHtml(booking.consignor.name)} → ${escapeHtml(booking.consignee.name)}</strong></div>
        <div class="meta-tile"><span>Route</span><strong>${escapeHtml(booking.bookingBranch)} → ${escapeHtml(booking.deliveryBranch)}${booking.deliveryPincode ? ` (${escapeHtml(booking.deliveryPincode)})` : ''}</strong></div>
        <div class="meta-tile"><span>Weight (Approx / Chargeable / Actual)</span><strong>${booking.approxWeight} kg / ${p.chargeableWeight || booking.approxWeight} kg / ${booking.actualWeight ? `${booking.actualWeight} kg` : 'Pending Pickup'}</strong></div>
        <div class="meta-tile"><span>LR No. &amp; Vehicle No.</span><strong>${escapeHtml(booking.lrNo || 'Pending')} • ${escapeHtml(booking.vehicleNo || 'Pending')}</strong></div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
        <div><strong>Total Payable (incl. 5% GST):</strong> ${formatINR(p.grandTotal)} (${escapeHtml(booking.basis)})</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-sm btn-primary js-view-tracked-docket">View Docket Copy</button>
          <button type="button" class="btn btn-sm btn-secondary js-view-tracked-invoice">View Consignment Bill</button>
          <button type="button" class="btn btn-sm btn-outline-dark js-view-tracked-all">Full Details &amp; POD</button>
        </div>
      </div>
      ${booking.podImage ? `
        <div class="pod-preview-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <strong>Signed Proof of Delivery (POD)</strong>
              <div style="font-size:0.78rem;color:#475569;">Received By: <strong>${escapeHtml(booking.podReceiverName || booking.consignee.name)}</strong></div>
            </div>
            <a href="${escapeHtml(booking.podImage)}" download="POD-${escapeHtml(String(booking.docketNo).replace(/[^A-Za-z0-9_-]/g, '_'))}.jpg" class="btn btn-xs btn-primary">Download POD</a>
          </div>
          <img src="${escapeHtml(booking.podImage)}" alt="POD Slip" />
        </div>` : ''}
    `;
    box.querySelector('.js-view-tracked-docket').addEventListener('click', () => openDocumentModal(booking, 'docket'));
    box.querySelector('.js-view-tracked-invoice').addEventListener('click', () => openDocumentModal(booking, 'invoice'));
    box.querySelector('.js-view-tracked-all')?.addEventListener('click', () => openDocumentModal(booking, 'all'));
  }

  async function handleTrackLookup(docketNo) {
    const box = $('track-result-box');
    box.classList.add('hidden');
    box.innerHTML = '';

    const clean = String(docketNo || '').trim().toUpperCase();
    if (!clean) {
      showToast('Please enter a Docket Number to track.', true);
      return;
    }
    try {
      const summary = await fetchDocket(clean);
      renderTrackSummary(summary);
      $('track').scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function refreshCustomerBookings() {
    const wrap = $('customer-history-list');
    const pill = $('history-count-pill');
    if (!state.currentUser || !state.userToken) {
      pill.textContent = 'Sign in to view your bookings';
      wrap.innerHTML = '<p style="color:#64748b;margin:0;font-size:0.9rem;">Register or log in above to view your shipment history and download confirmation dockets.</p>';
      return;
    }

    try {
      const list = await fetchUserBookings(state.userToken);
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
                <td><button type="button" class="docket-link-btn js-open-cust-doc" data-docket="${escapeHtml(b.docketNo)}" data-mode="details" title="View Docket Details, Customer Copy & Tax Invoice"><code>${escapeHtml(b.docketNo)}</code></button></td>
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
  // Full-Page Owner Admin Portal & Analytics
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

  function getBookingBillingCycle(b) {
    if (b.billingCycle === 'Monthly' || b.billingCycle === 'Per-Day / One-Time') return b.billingCycle;
    return b.basis === 'To Be Billed' ? 'Monthly' : 'Per-Day / One-Time';
  }

  function renderAdminDashboard() {
    const month = $('admin-month-select').value || getCurrentMonthKey();
    const dateFilter = $('admin-date-filter')?.value || '';
    const statusFilter = $('admin-status-filter').value;
    const cycleFilter = $('admin-cycle-filter')?.value || 'ALL';
    const query = $('admin-search-input').value.trim().toLowerCase();

    // Global customer booking counts (across all active bookings to identify Repeat vs 1-Time)
    const activeAll = state.adminBookings.filter((b) => String(b.status) !== 'Voided');
    const clientAllCounts = new Map();
    activeAll.forEach((b) => {
      const key = b.userId || b.consignor?.phone || b.consignor?.name || 'unknown';
      clientAllCounts.set(key, (clientAllCounts.get(key) || 0) + 1);
    });

    // Base rows for Month/Status/Cycle/Search (used for Day-by-Day breakdown)
    let periodRows = [...state.adminBookings];
    if (month !== 'ALL') {
      periodRows = periodRows.filter((b) => b.bookingMonth === month);
    }
    if (statusFilter === 'PENDING_PICKUP') {
      periodRows = periodRows.filter((b) => String(b.status).toLowerCase().includes('booked'));
    } else if (statusFilter !== 'ALL') {
      periodRows = periodRows.filter((b) => b.status === statusFilter);
    }
    if (cycleFilter !== 'ALL') {
      periodRows = periodRows.filter((b) => getBookingBillingCycle(b) === cycleFilter);
    }
    if (query) {
      periodRows = periodRows.filter((b) => {
        const hay = `${b.docketNo} ${b.consignor?.name} ${b.consignor?.phone} ${b.consignee?.name} ${b.consignee?.destinationHub} ${b.lrNo} ${b.vehicleNo} ${b.driverName} ${b.assignedBy} ${b.bookedBy}`.toLowerCase();
        return hay.includes(query);
      });
    }

    const rows = dateFilter
      ? periodRows.filter((b) => getLocalDateKey(b.createdAt) === dateFilter)
      : periodRows;

    const activeRows = rows.filter((b) => String(b.status) !== 'Voided');
    const totalRevenue = activeRows.reduce((s, b) => s + Number((b.pricing || computePricing(b)).grandTotal || 0), 0);
    const totalWeight = activeRows.reduce((s, b) => s + Number(b.actualWeight || b.approxWeight || 0), 0);
    const pendingPickups = activeRows.filter((b) => String(b.status).toLowerCase().includes('booked')).length;

    const todayKey = getLocalDateKey(new Date().toISOString());
    const todayRows = activeAll.filter((b) => getLocalDateKey(b.createdAt) === todayKey);
    const todayRevenue = todayRows.reduce((s, b) => s + Number((b.pricing || computePricing(b)).grandTotal || 0), 0);

    const monthlyPayRows = activeRows.filter((b) => getBookingBillingCycle(b) === 'Monthly');
    const perDayPayRows = activeRows.filter((b) => getBookingBillingCycle(b) !== 'Monthly');
    const monthlyPayTotal = monthlyPayRows.reduce((s, b) => s + Number((b.pricing || computePricing(b)).grandTotal || 0), 0);
    const perDayPayTotal = perDayPayRows.reduce((s, b) => s + Number((b.pricing || computePricing(b)).grandTotal || 0), 0);

    let repeatClientCount = 0;
    let oneTimeClientCount = 0;
    clientAllCounts.forEach((cnt) => {
      if (cnt >= 2) repeatClientCount += 1;
      else oneTimeClientCount += 1;
    });

    const badge = $('admin-status-badge');
    if (badge) {
      badge.textContent = `${state.adminBookings.length} Total • ${pendingPickups} Pickup`;
    }

    const totalDocketsCount = state.adminBookings.length;
    const voidedAllCount = totalDocketsCount - activeAll.length;
    const docketsSummaryEl = $('admin-total-dockets-summary');
    if (docketsSummaryEl) {
      docketsSummaryEl.textContent = `Total Dockets: ${totalDocketsCount} (Active: ${activeAll.length}${voidedAllCount > 0 ? ` • Voided: ${voidedAllCount}` : ''}) — Showing ${rows.length} in current view`;
    }
    const delSelect = $('admin-del-docket-select');
    if (delSelect) {
      const prevDel = delSelect.value;
      delSelect.innerHTML = [
        '<option value="">-- Choose a Docket --</option>',
        ...state.adminBookings.map((b) => {
          const grand = formatINR((b.pricing || computePricing(b)).grandTotal);
          return `<option value="${escapeHtml(b.docketNo)}">${escapeHtml(b.docketNo)} — ${escapeHtml(b.consignor?.name || 'Customer')} (${grand} • ${escapeHtml(b.status)})</option>`;
        })
      ].join('');
      if ([...delSelect.options].some((o) => o.value === prevDel)) {
        delSelect.value = prevDel;
      }
    }

    $('admin-kpi-grid').innerHTML = `
      <div class="kpi-card"><span>Today's Bookings (${formatDateOnly(new Date().toISOString())})</span><strong>${todayRows.length}</strong><div style="font-size:0.74rem;color:#64748b;">${formatINR(todayRevenue)}</div></div>
      <div class="kpi-card"><span>Total Dockets (All / Filtered)</span><strong>${totalDocketsCount} <small style="font-size:0.78rem;font-weight:600;color:#475569;">(${rows.length} shown)</small></strong><div style="font-size:0.74rem;color:#b45309;">${pendingPickups} Pending Pickup</div></div>
      <div class="kpi-card"><span>Total Billing (incl. GST)</span><strong>${formatINR(totalRevenue)}</strong><div style="font-size:0.74rem;color:#64748b;">Cargo: ${totalWeight.toLocaleString('en-IN')} Kg</div></div>
      <div class="kpi-card"><span>Monthly vs Per-Day Pay</span><strong>${formatINR(monthlyPayTotal)}</strong><div style="font-size:0.74rem;color:#64748b;">Per-Day/1-Time: ${formatINR(perDayPayTotal)}</div></div>
      <div class="kpi-card"><span>Repeat Customers (2+ Trips)</span><strong style="color:#15803d;">${repeatClientCount}</strong><div style="font-size:0.74rem;color:#64748b;">${Math.round((repeatClientCount / Math.max(1, repeatClientCount + oneTimeClientCount)) * 100)}% of clients</div></div>
      <div class="kpi-card"><span>1-Time Customers</span><strong>${oneTimeClientCount}</strong><div style="font-size:0.74rem;color:#64748b;">Total Clients: ${repeatClientCount + oneTimeClientCount}</div></div>
    `;

    // Render Day-by-Day Bookings Breakdown
    const dailyMap = new Map();
    periodRows.filter((b) => String(b.status) !== 'Voided').forEach((b) => {
      const dk = getLocalDateKey(b.createdAt);
      if (!dk) return;
      const cur = dailyMap.get(dk) || { date: dk, count: 0, weight: 0, total: 0 };
      cur.count += 1;
      cur.weight += Number(b.actualWeight || b.approxWeight || 0);
      cur.total += Number((b.pricing || computePricing(b)).grandTotal || 0);
      dailyMap.set(dk, cur);
    });
    const dailyList = Array.from(dailyMap.values()).sort((a, b) => b.date.localeCompare(a.date));
    const dailyTbody = $('admin-daily-tbody');
    if (dailyTbody) {
      if (dailyList.length === 0) {
        dailyTbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#64748b;padding:12px;">No active bookings in this period.</td></tr>';
      } else {
        dailyTbody.innerHTML = dailyList
          .map((d) => `
          <tr>
            <td><strong>${escapeHtml(d.date)}</strong>${d.date === todayKey ? ' <span class="cust-type-pill cust-repeat">Today</span>' : ''}</td>
            <td><strong>${d.count}</strong></td>
            <td>${d.weight.toLocaleString('en-IN')} kg</td>
            <td><strong>${formatINR(d.total)}</strong></td>
            <td><button type="button" class="btn btn-xs btn-outline-dark js-filter-day" data-date="${escapeHtml(d.date)}">${dateFilter === d.date ? 'Showing' : 'View Day'}</button></td>
          </tr>`)
          .join('');
        dailyTbody.querySelectorAll('.js-filter-day').forEach((btn) => {
          btn.addEventListener('click', () => {
            if ($('admin-date-filter')) $('admin-date-filter').value = btn.dataset.date;
            renderAdminDashboard();
          });
        });
      }
    }

    // Render Client Payment & Repeat vs 1-Time Ledger
    const clientLedger = new Map();
    activeRows.forEach((b) => {
      const key = b.userId || b.consignor?.phone || b.consignor?.name || 'unknown';
      const cur = clientLedger.get(key) || {
        name: b.consignor?.name || 'Unknown',
        phone: b.consignor?.phone || '',
        totalAllTime: clientAllCounts.get(key) || 1,
        periodCount: 0,
        monthlyCount: 0,
        perDayCount: 0,
        totalBilled: 0,
        dockets: []
      };
      cur.periodCount += 1;
      cur.dockets.push(b.docketNo);
      if (getBookingBillingCycle(b) === 'Monthly') cur.monthlyCount += 1;
      else cur.perDayCount += 1;
      cur.totalBilled += Number((b.pricing || computePricing(b)).grandTotal || 0);
      clientLedger.set(key, cur);
    });
    const clientSummaryEl = $('admin-client-summary-pills');
    if (clientSummaryEl) {
      clientSummaryEl.textContent = `Repeat Clients: ${repeatClientCount} • 1-Time Clients: ${oneTimeClientCount} • Monthly Billed: ${formatINR(monthlyPayTotal)} • Per-Day/1-Time: ${formatINR(perDayPayTotal)}`;
    }
    const clientsTbody = $('admin-clients-tbody');
    if (clientsTbody) {
      const clientsArr = Array.from(clientLedger.values()).sort((a, b) => b.totalBilled - a.totalBilled);
      if (clientsArr.length === 0) {
        clientsTbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#64748b;padding:12px;">No client activity in this filter.</td></tr>';
      } else {
        clientsTbody.innerHTML = clientsArr
          .map((c) => {
            const isRepeat = c.totalAllTime >= 2;
            const cycleLabel = c.monthlyCount > 0 && c.perDayCount > 0
              ? 'Mixed (Monthly & Per-Day)'
              : c.monthlyCount > 0 ? 'Monthly Billing' : 'Per-Day / One-Time';
            const docketPills = c.dockets
              .map((dn) => `<button type="button" class="docket-link-btn compact js-client-doc" data-docket="${escapeHtml(dn)}" title="Click to open Customer Details, Booking Challan &amp; Tax Invoice"><code>${escapeHtml(dn)}</code></button>`)
              .join('');
            return `
            <tr>
              <td><strong>${escapeHtml(c.name)}</strong><br/><small>${escapeHtml(c.phone)}</small></td>
              <td><span class="cust-type-pill ${isRepeat ? 'cust-repeat' : 'cust-onetime'}">${isRepeat ? `Repeat (${c.totalAllTime})` : '1-Time'}</span></td>
              <td>${escapeHtml(cycleLabel)}</td>
              <td>
                <strong>${c.periodCount}</strong>
                <div class="client-dockets-wrap">${docketPills}</div>
              </td>
              <td><strong>${formatINR(c.totalBilled)}</strong></td>
            </tr>`;
          })
          .join('');
        clientsTbody.querySelectorAll('.js-client-doc').forEach((btn) => {
          btn.addEventListener('click', () => {
            const found = state.adminBookings.find((x) => x.docketNo === btn.dataset.docket);
            if (found) openDocumentModal(found, 'all');
          });
        });
      }
    }

    const tbody = $('admin-bookings-tbody');
    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:#64748b;padding:22px;">No customer bookings found for this date/month/filter.</td></tr>';
      return;
    }

    tbody.innerHTML = rows
      .map((b) => {
        const p = b.pricing || computePricing(b);
        const dims = (b.items || [])
          .map((it) => `${escapeHtml(it.article)} (${it.qty} ${escapeHtml(it.unit || 'Box')}, ${it.length}×${it.breadth}×${it.height})`)
          .join(', ');
        const custKey = b.userId || b.consignor?.phone || b.consignor?.name || 'unknown';
        const custCount = clientAllCounts.get(custKey) || 1;
        const isRepeat = custCount >= 2;
        const curStatusIdx = Math.max(0, STATUS_ORDER.indexOf(b.status));
        const forwardStatuses = b.status === 'Voided' ? [] : STATUS_ORDER.slice(curStatusIdx);

        return `
        <tr>
          <td>
            <button type="button" class="docket-link-btn js-admin-doc" data-docket="${escapeHtml(b.docketNo)}" data-mode="all" title="Click to view Full Customer Details, Booking Challan / Customer Copy &amp; Tax Invoice"><code>${escapeHtml(b.docketNo)}</code></button><br/>
            <small>${formatDateTime(b.createdAt)}</small><br/>
            <small style="color:#475569;">By: ${escapeHtml(b.bookedBy || 'Customer (Self)')}</small>
          </td>
          <td>
            <strong>${escapeHtml(b.consignor.name)}</strong>
            <span class="cust-type-pill ${isRepeat ? 'cust-repeat' : 'cust-onetime'}">${isRepeat ? `Repeat (${custCount})` : '1-Time'}</span><br/>
            <small>${escapeHtml(b.consignor.phone)}</small>
          </td>
          <td>
            <strong>${escapeHtml(b.consignee.name)}</strong><br/>
            <small>${escapeHtml(b.consignee.destinationHub)}</small>
          </td>
          <td>
            <div>${dims}</div>
            <small>Approx: ${b.approxWeight} kg | Vol: ${Number(b.volumetricWeight || 0)} kg | Actual: ${b.actualWeight ? `<strong>${b.actualWeight} kg</strong>` : '<em>Pending</em>'}</small>
          </td>
          <td>
            <div>Veh: <strong>${escapeHtml(b.vehicleNo || 'Not Assigned')}</strong></div>
            <small>Driver: ${escapeHtml(b.driverName || '—')}${b.driverPhone ? ` (${escapeHtml(b.driverPhone)})` : ''} | LR: ${escapeHtml(b.lrNo || '—')}</small><br/>
            <small style="color:#0b3d91;">Assigned By: <strong>${escapeHtml(b.assignedBy || '—')}</strong></small>
            ${b.status !== 'Voided' ? `<div style="margin-top:5px;"><button type="button" class="btn btn-xs ${b.vehicleNo ? 'btn-outline-dark' : 'btn-accent'} js-admin-pickup" data-docket="${escapeHtml(b.docketNo)}">${b.vehicleNo ? 'Edit Vehicle / Driver' : '+ Feed Vehicle &amp; Pickup'}</button></div>` : ''}
          </td>
          <td>
            <strong>${formatINR(p.grandTotal)}</strong><br/>
            <small>${escapeHtml(b.basis)} • ${escapeHtml(getBookingBillingCycle(b))}</small>
            ${(b.ewayBillRequired || Number(b.declaredValue || 0) > 50000) ? `<br/><small style="color:#b45309;font-weight:700;">E-Way Bill Req (${escapeHtml(b.ewayBillNo || 'Pending')})</small>` : ''}
          </td>
          <td>
            <span class="status-pill ${getStatusBadgeClass(b.status)}">${escapeHtml(b.status)}</span>
            ${b.status !== 'Voided' ? `
              <div>
                <select class="inline-status-select js-inline-status" data-docket="${escapeHtml(b.docketNo)}" aria-label="Change status for ${escapeHtml(b.docketNo)}">
                  ${forwardStatuses.map((st) => `<option value="${st}" ${b.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                </select>
              </div>` : ''}
          </td>
          <td>
            <div class="admin-row-actions">
              <button type="button" class="btn btn-xs btn-accent js-admin-pickup" data-docket="${escapeHtml(b.docketNo)}">Edit Docket / Pickup</button>
              <button type="button" class="btn btn-xs btn-secondary js-admin-doc" data-docket="${escapeHtml(b.docketNo)}" data-mode="docket">Customer Copy</button>
              <button type="button" class="btn btn-xs btn-outline-dark js-admin-doc" data-docket="${escapeHtml(b.docketNo)}" data-mode="invoice">Tax Invoice</button>
              <button type="button" class="btn btn-xs btn-danger-outline js-admin-delete" data-docket="${escapeHtml(b.docketNo)}">Delete Docket</button>
            </div>
          </td>
        </tr>
      `;
      })
      .join('');

    tbody.querySelectorAll('.js-inline-status').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const docketNo = sel.dataset.docket;
        const nextStatus = sel.value;
        try {
          await updateBookingPickup(docketNo, { status: nextStatus });
          showToast(`Status updated to "${nextStatus}" for ${docketNo}`);
          await loadAdminBookings();
          refreshCustomerBookings();
        } catch (err) {
          showToast(err.message, true);
          renderAdminDashboard();
        }
      });
    });

    tbody.querySelectorAll('.js-admin-pickup').forEach((btn) => {
      btn.addEventListener('click', () => openPickupEditor(btn.dataset.docket));
    });
    tbody.querySelectorAll('.js-admin-doc').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = state.adminBookings.find((x) => x.docketNo === btn.dataset.docket);
        if (found) openDocumentModal(found, btn.dataset.mode);
      });
    });
    tbody.querySelectorAll('.js-admin-delete').forEach((btn) => {
      btn.addEventListener('click', () => handleAdminDelete(btn.dataset.docket));
    });
  }

  async function handleAdminDelete(docketNo, reason = 'Admin deleted entry') {
    const cleanDocket = String(docketNo || '').trim().toUpperCase();
    if (!cleanDocket) return false;
    const cleanReason = String(reason || '').trim() || 'Admin deleted entry';
    const existing = state.adminBookings.find((x) => x.docketNo === cleanDocket);
    const extraWarn = existing?.status === 'Delivered' ? '\nWarning: This docket is currently marked Delivered.' : '';
    const confirmed = window.confirm(
      `Permanently delete docket ${cleanDocket}?${extraWarn}\n\nThis removes the booking from the list while preserving an audit record.`
    );
    if (!confirmed) return false;
    try {
      await deleteAdminBooking(cleanDocket, cleanReason);
      if (state.editingDocket === cleanDocket) {
        state.editingDocket = null;
        $('admin-pickup-editor').classList.add('hidden');
        $('admin-pickup-editor').innerHTML = '';
      }
      if (state.activeDocBooking?.docketNo === cleanDocket) {
        state.activeDocBooking = null;
        $('docket-modal')?.classList.add('hidden');
      }
      showToast(`Deleted docket ${cleanDocket}.`);
      await loadAdminBookings();
      refreshCustomerBookings();
      return true;
    } catch (err) {
      showToast(err.message, true);
      return false;
    }
  }

  function openPickupEditor(docketNo) {
    const b = state.adminBookings.find((x) => x.docketNo === docketNo);
    if (!b) return;
    if (b.status === 'Voided') {
      showToast(`Docket ${b.docketNo} is voided and cannot be edited.`, true);
      return;
    }
    state.editingDocket = docketNo;
    const editor = $('admin-pickup-editor');
    const p = b.pricing || computePricing(b);
    const currentIdx = Math.max(0, STATUS_ORDER.indexOf(b.status));
    const allowedStatuses = STATUS_ORDER.slice(currentIdx);
    const ratesLocked = currentIdx >= 4; // Editable after pickup; locked only after Delivered
    const isPendingPickup = currentIdx === 0;
    const districtOptionsHtml = $('consignee-hub') ? $('consignee-hub').innerHTML : `<option value="${escapeHtml(b.consignee.destinationHub)}">${escapeHtml(b.consignee.destinationHub)}</option>`;
    const initVal = Number(b.declaredValue || 0);
    const initEwayReq = Boolean(b.ewayBillRequired) || initVal > 50000 || Boolean(b.ewayBillNo);

    editor.classList.remove('hidden');
    editor.innerHTML = `
      <div class="pickup-editor-sheet">
      <div class="pickup-editor-head">
        <div>
          <strong>Edit Docket, Confirm Pickup &amp; Feed Dispatch Details — <code>${escapeHtml(b.docketNo)}</code></strong>
          <div style="font-size:0.8rem;color:#78350f;">
            Customer: ${escapeHtml(b.consignor.name)} → ${escapeHtml(b.consignee.name)} (${escapeHtml(b.consignee.destinationHub)})
            ${ratesLocked ? ' • <strong>Rates &amp; weight locked after delivery (Vehicle/Driver still editable)</strong>' : ' • <strong>Owner can feed/edit weight, vehicle, driver &amp; E-Way Bill details</strong>'}
          </div>
        </div>
        <button type="button" id="close-pickup-editor" class="btn btn-xs btn-outline-dark">Close</button>
      </div>

      <form id="pickup-update-form" novalidate>
        <div class="pickup-confirm-strip ${isPendingPickup ? 'pending' : ''}">
          <div>
            <strong>${isPendingPickup ? 'Step 1: Confirm Shipment Pickup from Client' : 'Pickup Confirmed'}</strong>
            <div style="font-size:0.78rem;color:#334155;">
              ${isPendingPickup
                ? 'Tick below once goods are picked up from client, then feed Vehicle No., Driver details, Actual Weight, E-Way Bill &amp; other details.'
                : `Picked up ${b.pickedUpAt ? `on ${formatDateTime(b.pickedUpAt)}` : ''} — you can feed or update Vehicle, Driver, Actual Weight &amp; E-Way Bill details below.`}
            </div>
          </div>
          ${isPendingPickup ? `
            <label for="pk-confirm-pickup" style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:0.85rem;color:#92400e;cursor:pointer;">
              <input type="checkbox" id="pk-confirm-pickup" checked />
              Confirm Pickup Done (Mark "Picked Up")
            </label>` : `<span class="status-pill status-picked">Picked Up Confirmed</span>`}
        </div>

        <div class="pickup-section-title">1. Pickup Confirmation, Vehicle &amp; Driver Details</div>
        <div class="pickup-form-grid">
          <div class="field">
            <label for="pk-status">Shipment Status (Forward-Only)</label>
            <select id="pk-status">
              ${allowedStatuses.map((st) => `<option value="${st}" ${b.status === st ? 'selected' : ''}>${st}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="pk-vehicle">Vehicle No.</label>
            <input id="pk-vehicle" type="text" maxlength="18" value="${escapeHtml(b.vehicleNo || '')}" placeholder="e.g. BR01GC4280" />
          </div>
          <div class="field">
            <label for="pk-driver">Driver Name</label>
            <input id="pk-driver" type="text" maxlength="60" value="${escapeHtml(b.driverName || '')}" placeholder="Driver Name" />
          </div>
          <div class="field">
            <label for="pk-driver-phone">Driver Mobile (10 Digits)</label>
            <input id="pk-driver-phone" type="tel" maxlength="10" pattern="[6-9][0-9]{9}" value="${escapeHtml(b.driverPhone || '')}" placeholder="e.g. 9876543210" />
          </div>
          <div class="field">
            <label for="pk-lr">LR No.</label>
            <input id="pk-lr" type="text" maxlength="40" value="${escapeHtml(b.lrNo || '')}" placeholder="e.g. SBL/26-27/075" />
          </div>
          <div class="field">
            <label for="pk-mode">Transport Mode</label>
            <select id="pk-mode">
              ${['Pending Pickup Assignment', 'Surface Express', 'Full Truck Load (FTL)', 'Part Truck Load (PTL)', 'Door-to-Door Parcel'].map((m) => `<option value="${m}" ${b.mode === m ? 'selected' : ''}>${m}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="pk-assigned-by">Assigned By (Owner / Staff)</label>
            <input id="pk-assigned-by" type="text" maxlength="60" value="${escapeHtml(b.assignedBy || '')}" placeholder="Dispatcher / Owner Name" />
          </div>
          <div class="field">
            <label for="pk-notes">Pickup &amp; Dispatch Remarks</label>
            <input id="pk-notes" type="text" maxlength="200" value="${escapeHtml(b.pickupNotes || '')}" placeholder="e.g. Verified at pickup" />
          </div>
        </div>

        <div class="pickup-section-title">2. Post-Pickup Weight, E-Way Bill (&gt; ₹50,000) &amp; Billing</div>
        <div class="pickup-form-grid">
          <div class="field">
            <label for="pk-actual-wt">Actual Weight (Kg)</label>
            <input id="pk-actual-wt" type="number" step="0.1" min="0.1" max="50000" value="${escapeHtml(b.actualWeight ?? b.approxWeight)}" ${ratesLocked ? 'disabled' : 'required'} />
          </div>
          <div class="field">
            <label for="pk-rate">Rate (₹/kg, 3–30)</label>
            <input id="pk-rate" type="number" step="0.5" min="3" max="30" value="${escapeHtml(p.ratePerKg || COMPANY.ratePerKg)}" ${ratesLocked ? 'disabled' : 'required'} />
          </div>
          <div class="field">
            <label for="pk-shipment-val">Declared Shipment Value (₹)</label>
            <input id="pk-shipment-val" type="number" step="0.01" min="0" max="100000000" value="${escapeHtml(initVal > 0 ? initVal : '')}" placeholder="> ₹50,000 requires E-Way Bill" />
          </div>
          <div class="field">
            <label for="pk-eway-no">E-Way Bill No. (12 Digits) <span id="pk-eway-badge" style="color:${initVal > 50000 ? '#b45309' : '#64748b'};font-weight:700;">${initVal > 50000 ? '• REQUIRED (>₹50k)' : ''}</span></label>
            <div style="display:flex;gap:8px;align-items:center;">
              <input id="pk-eway-no" type="text" maxlength="12" pattern="[0-9]{12}" value="${escapeHtml(b.ewayBillNo || '')}" placeholder="12-digit EWB No." style="flex:1;" />
              <label for="pk-eway-req" style="display:flex;align-items:center;gap:4px;font-size:0.78rem;white-space:nowrap;">
                <input type="checkbox" id="pk-eway-req" ${initEwayReq ? 'checked' : ''} ${initVal > 50000 ? 'disabled' : ''} /> EWB Req
              </label>
            </div>
          </div>
          <div class="field">
            <label for="pk-basis">Payment Basis</label>
            <select id="pk-basis">
              ${['To Pay', 'Paid', 'To Be Billed'].map((x) => `<option value="${x}" ${b.basis === x ? 'selected' : ''}>${x}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="pk-cycle">Client Billing Type</label>
            <select id="pk-cycle">
              <option value="Per-Day / One-Time" ${getBookingBillingCycle(b) !== 'Monthly' ? 'selected' : ''}>Per-Day / One-Time</option>
              <option value="Monthly" ${getBookingBillingCycle(b) === 'Monthly' ? 'selected' : ''}>Monthly Billing Client</option>
            </select>
          </div>
          <div class="field" style="grid-column: span 2;">
            <label>Handling, ODA &amp; GST Options (₹500/head)</label>
            <div style="display:flex;gap:10px;padding-top:6px;font-size:0.8rem;flex-wrap:wrap;align-items:center;">
              <label for="pk-load"><input type="checkbox" id="pk-load" ${b.includeLoading !== false ? 'checked' : ''} ${ratesLocked ? 'disabled' : ''}/> Load</label>
              <input id="pk-load-persons" type="number" min="1" max="50" step="1" value="${escapeHtml(b.loadingPersons ?? (b.includeLoading !== false ? 1 : 1))}" style="width:54px;padding:3px 6px;" ${ratesLocked || b.includeLoading === false ? 'disabled' : ''} title="Loading persons" />
              <label for="pk-unload"><input type="checkbox" id="pk-unload" ${b.includeUnloading !== false ? 'checked' : ''} ${ratesLocked ? 'disabled' : ''}/> Unload</label>
              <input id="pk-unload-persons" type="number" min="1" max="50" step="1" value="${escapeHtml(b.unloadingPersons ?? (b.includeUnloading !== false ? 1 : 1))}" style="width:54px;padding:3px 6px;" ${ratesLocked || b.includeUnloading === false ? 'disabled' : ''} title="Unloading persons" />
              <label for="pk-oda"><input type="checkbox" id="pk-oda" ${b.includeOda ? 'checked' : ''} ${ratesLocked ? 'disabled' : ''}/> ODA ₹800</label>
              <label for="pk-rcm"><input type="checkbox" id="pk-rcm" ${b.rcmApplicable ? 'checked' : ''} ${ratesLocked ? 'disabled' : ''}/> RCM</label>
            </div>
          </div>
        </div>

        <div class="pickup-section-title">3. Edit Existing Client / Consignee &amp; Route Details</div>
        <div class="pickup-form-grid">
          <div class="field">
            <label for="pk-consignor-name">Consignor Name *</label>
            <input id="pk-consignor-name" type="text" minlength="2" maxlength="60" value="${escapeHtml(b.consignor.name)}" required />
          </div>
          <div class="field">
            <label for="pk-consignor-phone">Consignor Mobile *</label>
            <input id="pk-consignor-phone" type="tel" minlength="10" maxlength="10" pattern="[6-9][0-9]{9}" value="${escapeHtml(b.consignor.phone)}" required />
          </div>
          <div class="field">
            <label for="pk-consignor-gst">Consignor GSTIN</label>
            <input id="pk-consignor-gst" type="text" maxlength="15" value="${escapeHtml(b.consignor.gstNo || '')}" />
          </div>
          <div class="field">
            <label for="pk-consignor-addr">Pickup Address *</label>
            <input id="pk-consignor-addr" type="text" minlength="10" maxlength="200" value="${escapeHtml(b.consignor.address)}" required />
          </div>
          <div class="field">
            <label for="pk-consignee-name">Consignee Name *</label>
            <input id="pk-consignee-name" type="text" minlength="2" maxlength="60" value="${escapeHtml(b.consignee.name)}" required />
          </div>
          <div class="field">
            <label for="pk-consignee-phone">Consignee Mobile *</label>
            <input id="pk-consignee-phone" type="tel" minlength="10" maxlength="10" pattern="[6-9][0-9]{9}" value="${escapeHtml(b.consignee.phone)}" required />
          </div>
          <div class="field">
            <label for="pk-consignee-gst">Consignee GSTIN</label>
            <input id="pk-consignee-gst" type="text" maxlength="15" value="${escapeHtml(b.consignee.gstNo || '')}" />
          </div>
          <div class="field">
            <label for="pk-dest-hub">Delivery District (Bihar) *</label>
            <select id="pk-dest-hub">${districtOptionsHtml}</select>
          </div>
          <div class="field">
            <label for="pk-dest-pin">Delivery PIN Code</label>
            <input id="pk-dest-pin" type="tel" maxlength="6" inputmode="numeric" value="${escapeHtml(b.deliveryPincode || b.consignee?.pincode || '')}" placeholder="6-digit PIN" />
          </div>
          <div class="field">
            <label for="pk-consignee-addr">Delivery Address *</label>
            <input id="pk-consignee-addr" type="text" minlength="10" maxlength="200" value="${escapeHtml(b.consignee.address)}" required />
          </div>
          <div class="field">
            <label for="pk-del-branch">Delivery Branch</label>
            <input id="pk-del-branch" type="text" maxlength="60" value="${escapeHtml(b.deliveryBranch || b.consignee.destinationHub)}" />
          </div>
          <div class="field">
            <label for="pk-est">Est. Delivery</label>
            <input id="pk-est" type="text" maxlength="30" value="${escapeHtml(b.estDelivery || '1 Day')}" />
          </div>
        </div>

        <div class="pickup-section-title">4. Proof of Delivery (POD) Slip Upload</div>
        <div class="pickup-form-grid">
          <div class="field" style="grid-column: span 2;">
            <label for="pk-pod-file">Upload Signed Challan / POD Photo (Auto-compressed JPEG)</label>
            <input id="pk-pod-file" type="file" accept="image/jpeg,image/png,image/webp" />
          </div>
          <div class="field">
            <label for="pk-pod-receiver">Receiver Name (POD)</label>
            <input id="pk-pod-receiver" type="text" maxlength="60" value="${escapeHtml(b.podReceiverName || '')}" placeholder="Signed by Receiver" />
          </div>
          <div class="field" style="display:flex;align-items:flex-end;">
            <button type="button" id="pk-pod-clear" class="btn btn-xs btn-outline-dark ${b.podImage ? '' : 'hidden'}">Remove POD Slip</button>
          </div>
        </div>
        <div id="pk-pod-preview" style="margin-top:8px;">
          ${b.podImage ? `<img src="${escapeHtml(b.podImage)}" alt="POD Preview" style="max-height:130px;border-radius:8px;border:1px solid #cbd5e1;" />` : '<small style="color:#64748b;">No POD attached yet.</small>'}
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-top:12px;">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            ${b.status !== 'Delivered' ? `
              <label for="pk-void-reason" class="sr-only">Void Reason</label>
              <input id="pk-void-reason" type="text" maxlength="120" placeholder="Void reason (min 5 chars)" style="border:1px solid #fca5a5;border-radius:8px;padding:6px 10px;font-size:0.82rem;" />
              <button type="button" id="pk-void-btn" class="btn btn-xs btn-outline-dark" style="border-color:#dc2626;color:#991b1b;">Void Booking</button>` : ''}
            <button type="button" id="pk-delete-btn" class="btn btn-xs btn-danger-outline">Delete Docket</button>
          </div>
          <button type="submit" class="btn btn-sm btn-primary">${isPendingPickup ? 'Confirm Pickup &amp; Save All Details' : 'Save Updated Details &amp; Recalculate Bill'}</button>
        </div>
      </form>
      </div>
    `;

    const hubSel = $('pk-dest-hub');
    if (hubSel && b.consignee?.destinationHub) {
      if (![...hubSel.options].some((o) => o.value === b.consignee.destinationHub)) {
        const opt = document.createElement('option');
        opt.value = b.consignee.destinationHub;
        opt.textContent = b.consignee.destinationHub;
        hubSel.appendChild(opt);
      }
      hubSel.value = b.consignee.destinationHub;
    }

    $('close-pickup-editor').addEventListener('click', () => {
      editor.classList.add('hidden');
      editor.innerHTML = '';
      state.editingDocket = null;
    });
    editor.onclick = (ev) => {
      if (ev.target === editor) {
        editor.classList.add('hidden');
        editor.innerHTML = '';
        state.editingDocket = null;
      }
    };

    $('pk-confirm-pickup')?.addEventListener('change', () => {
      const st = $('pk-status');
      if (st && $('pk-confirm-pickup').checked && st.selectedIndex === 0 && st.options.length > 1) {
        st.value = 'Picked Up';
      }
    });
    if ($('pk-confirm-pickup')?.checked && $('pk-status') && $('pk-status').value === STATUS_ORDER[0] && STATUS_ORDER.includes('Picked Up')) {
      $('pk-status').value = 'Picked Up';
    }

    const syncPkEway = () => {
      const val = Number($('pk-shipment-val')?.value || 0);
      const reqEl = $('pk-eway-req');
      const badge = $('pk-eway-badge');
      const over = val > 50000;
      if (reqEl) {
        if (over) {
          reqEl.checked = true;
          reqEl.disabled = true;
        } else {
          reqEl.disabled = false;
        }
      }
      if (badge) {
        badge.textContent = over ? '• REQUIRED (>₹50k)' : '';
        badge.style.color = over ? '#b45309' : '#64748b';
      }
    };
    $('pk-shipment-val')?.addEventListener('input', syncPkEway);
    $('pk-eway-no')?.addEventListener('input', () => {
      const clean = $('pk-eway-no').value.trim();
      if (clean.length === 12 && $('pk-eway-req')) $('pk-eway-req').checked = true;
    });

    $('pk-basis')?.addEventListener('change', () => {
      const cycleEl = $('pk-cycle');
      if (cycleEl) {
        cycleEl.value = $('pk-basis').value === 'To Be Billed' ? 'Monthly' : 'Per-Day / One-Time';
      }
    });

    $('pk-void-btn')?.addEventListener('click', async () => {
      const reason = $('pk-void-reason')?.value.trim() || '';
      if (reason.length < 5) {
        showToast('Enter a void reason (at least 5 characters).', true);
        return;
      }
      try {
        const res = await voidAdminBooking(docketNo, reason);
        showToast(`Voided docket ${res.booking.docketNo}`);
        editor.classList.add('hidden');
        editor.innerHTML = '';
        await loadAdminBookings();
        refreshCustomerBookings();
      } catch (err) {
        showToast(err.message, true);
      }
    });

    $('pk-load')?.addEventListener('change', () => {
      if ($('pk-load-persons') && !ratesLocked) $('pk-load-persons').disabled = !$('pk-load').checked;
    });
    $('pk-unload')?.addEventListener('change', () => {
      if ($('pk-unload-persons') && !ratesLocked) $('pk-unload-persons').disabled = !$('pk-unload').checked;
    });

    $('pk-delete-btn')?.addEventListener('click', () => handleAdminDelete(docketNo));

    let pendingPodDataUrl = b.podImage || '';
    const compressPodImageFile = (file) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read POD image file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image format for POD.'));
        img.onload = () => {
          const maxW = 900;
          const scale = img.width > maxW ? (maxW / img.width) : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          let out = canvas.toDataURL('image/jpeg', 0.78);
          if (out.length > 380000) out = canvas.toDataURL('image/jpeg', 0.55);
          if (out.length > 440000) return reject(new Error('POD image still too large after compression.'));
          resolve(out);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });

    $('pk-pod-file')?.addEventListener('change', async (ev) => {
      const file = ev.target.files?.[0];
      if (!file) return;
      try {
        pendingPodDataUrl = await compressPodImageFile(file);
        if ($('pk-pod-preview')) {
          $('pk-pod-preview').innerHTML = `<img src="${escapeHtml(pendingPodDataUrl)}" alt="POD Preview" style="max-height:130px;border-radius:8px;border:1px solid #cbd5e1;" />`;
        }
        $('pk-pod-clear')?.classList.remove('hidden');
        showToast('POD slip attached. Click Save to upload.');
      } catch (err) {
        showToast(err.message, true);
      }
    });

    $('pk-pod-clear')?.addEventListener('click', () => {
      pendingPodDataUrl = '';
      if ($('pk-pod-file')) $('pk-pod-file').value = '';
      if ($('pk-pod-preview')) $('pk-pod-preview').innerHTML = '<small style="color:#64748b;">POD removed. Click Save to confirm.</small>';
      $('pk-pod-clear')?.classList.add('hidden');
    });

    $('pickup-update-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const actualWeight = Number($('pk-actual-wt').value);
      const ratePerKg = Number($('pk-rate').value);
      const vehicleNo = $('pk-vehicle').value.replace(/[\s-]+/g, '').toUpperCase();
      const driverPhone = $('pk-driver-phone').value.replace(/[\s-]+/g, '').trim();
      const declaredValue = Math.max(0, Number($('pk-shipment-val').value || 0));
      const ewayBillNo = $('pk-eway-no').value.replace(/\s+/g, '').trim();
      const ewayBillRequired = declaredValue > 50000 || Boolean($('pk-eway-req')?.checked) || ewayBillNo !== '';
      const includeLoading = $('pk-load').checked;
      const includeUnloading = $('pk-unload').checked;
      const loadingPersons = includeLoading ? Number($('pk-load-persons')?.value || 1) : 0;
      const unloadingPersons = includeUnloading ? Number($('pk-unload-persons')?.value || 1) : 0;

      const consignorName = VALIDATORS.stripTags($('pk-consignor-name').value);
      const consignorPhone = $('pk-consignor-phone').value.replace(/[\s-]+/g, '').trim();
      const consignorGst = $('pk-consignor-gst').value.trim().toUpperCase();
      const consignorAddress = VALIDATORS.stripTags($('pk-consignor-addr').value);
      const consigneeName = VALIDATORS.stripTags($('pk-consignee-name').value);
      const consigneePhone = $('pk-consignee-phone').value.replace(/[\s-]+/g, '').trim();
      const consigneeGst = $('pk-consignee-gst').value.trim().toUpperCase();
      const consigneeAddress = VALIDATORS.stripTags($('pk-consignee-addr').value);

      if (!ratesLocked) {
        if (!Number.isFinite(actualWeight) || actualWeight < 0.1 || actualWeight > 50000) {
          showToast('Actual weight must be between 0.1 and 50,000 kg.', true);
          return;
        }
        if (!Number.isFinite(ratePerKg) || ratePerKg < 3 || ratePerKg > 30) {
          showToast('Rate per kg must be between ₹3 and ₹30.', true);
          return;
        }
        if (includeLoading && (!Number.isInteger(loadingPersons) || loadingPersons < 1 || loadingPersons > 50)) {
          showToast('Loading persons must be between 1 and 50.', true);
          return;
        }
        if (includeUnloading && (!Number.isInteger(unloadingPersons) || unloadingPersons < 1 || unloadingPersons > 50)) {
          showToast('Unloading persons must be between 1 and 50.', true);
          return;
        }
      }
      if (vehicleNo && !VALIDATORS.isValidVehicle(vehicleNo)) {
        showToast('Vehicle No. must match Indian plate format (e.g. BR01GC4280).', true);
        return;
      }
      if (driverPhone && !VALIDATORS.isValidPhone(driverPhone)) {
        showToast('Driver mobile must be a valid 10-digit Indian number.', true);
        return;
      }
      if (ewayBillNo && !/^[0-9]{12}$/.test(ewayBillNo)) {
        showToast('E-Way Bill No. must be a 12-digit number.', true);
        return;
      }
      if (!VALIDATORS.isValidName(consignorName) || !VALIDATORS.isValidName(consigneeName)) {
        showToast('Consignor and Consignee names must be 2–60 valid characters.', true);
        return;
      }
      if (!VALIDATORS.isValidPhone(consignorPhone) || !VALIDATORS.isValidPhone(consigneePhone)) {
        showToast('Consignor and Consignee mobile numbers must be 10-digit Indian numbers.', true);
        return;
      }
      if (!VALIDATORS.isValidPincode($('pk-dest-pin')?.value)) {
        showToast('Delivery PIN code must be a 6-digit number.', true);
        return;
      }
      if (consignorGst !== (b.consignor?.gstNo || '') && !VALIDATORS.isValidGstin(consignorGst)) {
        showToast('Invalid Consignor GSTIN or failed 15th-digit GST checksum.', true);
        return;
      }
      if (consigneeGst !== (b.consignee?.gstNo || '') && !VALIDATORS.isValidGstin(consigneeGst)) {
        showToast('Invalid Consignee GSTIN or failed 15th-digit GST checksum.', true);
        return;
      }
      if (!VALIDATORS.isValidGstinFormat(consignorGst) || !VALIDATORS.isValidGstinFormat(consigneeGst)) {
        showToast('Invalid 15-character GSTIN format.', true);
        return;
      }

      const payload = {
        confirmPickup: Boolean($('pk-confirm-pickup')?.checked),
        declaredValue,
        ewayBillRequired,
        ewayBillNo,
        lrNo: $('pk-lr').value.trim(),
        vehicleNo,
        mode: $('pk-mode').value,
        driverName: $('pk-driver').value.trim(),
        driverPhone,
        assignedBy: $('pk-assigned-by').value.trim(),
        consignorName,
        consignorPhone,
        consignorGst,
        consignorAddress,
        consigneeName,
        consigneePhone,
        consigneeGst,
        destinationHub: $('pk-dest-hub').value,
        deliveryPincode: ($('pk-dest-pin')?.value || '').replace(/\s+/g, '').trim(),
        consigneeAddress,
        deliveryBranch: $('pk-del-branch').value.trim(),
        estDelivery: $('pk-est').value.trim(),
        basis: $('pk-basis').value,
        billingCycle: $('pk-cycle').value,
        status: $('pk-status').value,
        pickupNotes: $('pk-notes').value.trim(),
        podImage: pendingPodDataUrl,
        podReceiverName: VALIDATORS.stripTags($('pk-pod-receiver')?.value || '')
      };
      if (!ratesLocked) {
        payload.actualWeight = actualWeight;
        payload.ratePerKg = ratePerKg;
        payload.includeLoading = includeLoading;
        payload.includeUnloading = includeUnloading;
        payload.loadingPersons = loadingPersons;
        payload.unloadingPersons = unloadingPersons;
        payload.includeOda = $('pk-oda').checked;
        payload.rcmApplicable = Boolean($('pk-rcm')?.checked);
      }

      try {
        const res = await updateBookingPickup(docketNo, payload);
        showToast(`Updated docket ${res.booking.docketNo} (${res.booking.status})`);
        editor.classList.add('hidden');
        editor.innerHTML = '';
        state.editingDocket = null;
        await loadAdminBookings();
        refreshCustomerBookings();
        if (!$('docket-modal')?.classList.contains('hidden') && state.activeDocBooking?.docketNo === res.booking.docketNo) {
          openDocumentModal(res.booking, state.activeDocMode || 'all');
        }
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  async function loadAdminBookings() {
    if (!state.adminToken) return;
    try {
      const all = await fetchAdminBookings(state.adminToken, 'ALL');
      state.adminBookings = all;
      populateAdminMonths(all);
      renderAdminDashboard();
    } catch (err) {
      if (String(err.message).toLowerCase().includes('expired') || String(err.message).toLowerCase().includes('unauthorized')) {
        wipeAdminState();
      }
      showToast(err.message, true);
    }
  }

  function exportMonthlyCsv() {
    const month = $('admin-month-select').value || getCurrentMonthKey();
    const dateFilter = $('admin-date-filter')?.value || '';
    const statusFilter = $('admin-status-filter')?.value || 'ALL';
    const cycleFilter = $('admin-cycle-filter')?.value || 'ALL';
    const query = ($('admin-search-input')?.value || '').trim().toLowerCase();

    let rows = month === 'ALL'
      ? [...state.adminBookings]
      : state.adminBookings.filter((b) => b.bookingMonth === month);
    if (statusFilter === 'PENDING_PICKUP') {
      rows = rows.filter((b) => String(b.status).toLowerCase().includes('booked'));
    } else if (statusFilter !== 'ALL') {
      rows = rows.filter((b) => b.status === statusFilter);
    }
    if (dateFilter) {
      rows = rows.filter((b) => getLocalDateKey(b.createdAt) === dateFilter);
    }
    if (cycleFilter !== 'ALL') {
      rows = rows.filter((b) => getBookingBillingCycle(b) === cycleFilter);
    }
    if (query) {
      rows = rows.filter((b) => {
        const hay = `${b.docketNo} ${b.consignor?.name} ${b.consignor?.phone} ${b.consignee?.name} ${b.consignee?.destinationHub} ${b.lrNo} ${b.vehicleNo} ${b.driverName} ${b.assignedBy} ${b.bookedBy}`.toLowerCase();
        return hay.includes(query);
      });
    }

    if (rows.length === 0) {
      showToast('No bookings match the selected filters to export.', true);
      return;
    }

    const periodLabel = dateFilter
      ? `${dateFilter} (${formatMonthLabel(month)})`
      : formatMonthLabel(month);
    const fileTag = dateFilter || month || 'ALL';

    if (window.SblExcelExport && typeof window.SblExcelExport.buildReportWorkbook === 'function') {
      const bytes = window.SblExcelExport.buildReportWorkbook({
        bookings: rows,
        allBookings: state.adminBookings,
        periodLabel,
        generatedAtText: formatDateTime(new Date().toISOString()),
        formatDateTime,
        formatDateOnly,
        getLocalDateKey,
        getBillingCycle: getBookingBillingCycle,
        computePricing,
        roundMoney
      });
      const blob = new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `SBL-Operations-Report-${fileTag}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Exported crisp 4-sheet Excel (.xlsx) report (${rows.length} bookings).`);
      return;
    }

    const headers = [
      'Docket No', 'Invoice No', 'Booking Date', 'Booked By', 'Customer Name', 'Customer Phone',
      'Consignee Name', 'Destination Hub', 'Goods & Dimensions', 'Approx Wt (kg)',
      'Volumetric Wt (kg)', 'Actual Wt (kg)', 'LR No', 'Vehicle No', 'Driver Name', 'Assigned By',
      'Sub Total (INR)', 'GST 5% (INR)', 'Grand Total (INR)', 'Payment Basis', 'Billing Type', 'RCM', 'Status'
    ];

    const sanitizeCsvCell = (v) => {
      const s = String(v ?? '');
      // Prevent spreadsheet formula injection (=, +, -, @, tab, CR)
      const safe = /^\s*[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const lines = [headers.map(sanitizeCsvCell).join(',')];

    rows.forEach((b) => {
      const p = b.pricing || computePricing(b);
      const dims = (b.items || []).map((i) => `${i.article} (${i.length}x${i.breadth}x${i.height})`).join('; ');
      const gstTotal = roundMoney((p.sgst || 0) + (p.cgst || 0) + (p.igst || 0));
      lines.push(
        [
          b.docketNo,
          b.invoiceNo,
          formatDateTime(b.createdAt),
          b.bookedBy || 'Customer (Self)',
          b.consignor?.name,
          b.consignor?.phone,
          b.consignee?.name,
          b.consignee?.destinationHub,
          dims,
          b.approxWeight,
          b.volumetricWeight || 0,
          b.actualWeight || 'Pending',
          b.lrNo || 'Pending',
          b.vehicleNo || 'Pending',
          b.driverName || 'Pending',
          b.assignedBy || 'Unassigned',
          p.subTotal,
          gstTotal,
          p.grandTotal,
          b.basis,
          getBookingBillingCycle(b),
          b.rcmApplicable ? 'Yes' : 'No',
          b.status
        ]
          .map(sanitizeCsvCell)
          .join(',')
      );
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SBL-Bookings-${fileTag}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${rows.length} bookings for ${periodLabel}.`);
  }

  function wipeAdminState() {
    state.adminToken = null;
    state.adminBookings = [];
    state.editingDocket = null;
    sessionStorage.removeItem(STORAGE_KEYS.ADMIN_TOKEN);
    sessionStorage.removeItem('sbl_admin_pin_v1');
    $('admin-workspace-view')?.classList.add('hidden');
    $('admin-pin-view')?.classList.remove('hidden');
    $('admin-lock-btn')?.classList.add('hidden');
    $('admin-change-pin-form')?.classList.add('hidden');
    $('admin-delete-docket-form')?.classList.add('hidden');
    if ($('admin-del-docket-select')) $('admin-del-docket-select').innerHTML = '<option value="">-- Choose a Docket --</option>';
    if ($('admin-del-reason')) $('admin-del-reason').value = '';
    if ($('admin-pin-input')) $('admin-pin-input').value = '';
    if ($('admin-date-filter')) $('admin-date-filter').value = '';
    if ($('admin-kpi-grid')) $('admin-kpi-grid').innerHTML = '';
    if ($('admin-daily-tbody')) $('admin-daily-tbody').innerHTML = '';
    if ($('admin-clients-tbody')) $('admin-clients-tbody').innerHTML = '';
    if ($('admin-client-summary-pills')) $('admin-client-summary-pills').textContent = 'Repeat vs 1-Time & Monthly vs Per-Day summary';
    if ($('admin-bookings-tbody')) $('admin-bookings-tbody').innerHTML = '';
    if ($('admin-pickup-editor')) {
      $('admin-pickup-editor').innerHTML = '';
      $('admin-pickup-editor').classList.add('hidden');
    }
    if ($('admin-status-badge')) $('admin-status-badge').textContent = 'Owner Portal';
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

    const loadRegistrationChallenge = async () => {
      const qEl = $('reg-challenge-question');
      if (!qEl) return;
      try {
        const res = await fetchHumanChallenge();
        state.regChallengeId = res.challengeId || '';
        qEl.textContent = res.question || 'Human Check: Try refresh';
        if ($('reg-challenge-answer')) $('reg-challenge-answer').value = '';
      } catch {
        qEl.textContent = 'Human Check unavailable (click New Check)';
      }
    };
    $('reg-challenge-refresh')?.addEventListener('click', loadRegistrationChallenge);
    loadRegistrationChallenge();

    // Register Form
    $('register-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = VALIDATORS.stripTags($('reg-name').value);
      const phone = $('reg-phone').value.trim();
      const email = $('reg-email').value.trim().toLowerCase();
      const password = $('reg-password').value;
      const city = VALIDATORS.stripTags($('reg-city').value) || 'Patna';
      const gstNo = $('reg-gst').value.trim().toUpperCase();
      const address = VALIDATORS.stripTags($('reg-address').value);
      const challengeAnswer = ($('reg-challenge-answer')?.value || '').trim();
      const honeypot = ($('reg-honeypot')?.value || '').trim();

      if (honeypot !== '') {
        return showToast('Automated submission blocked.', true);
      }
      if (!VALIDATORS.isValidName(name)) {
        return showToast('Business/Customer Name must be 2–60 valid characters.', true);
      }
      if (!VALIDATORS.isValidPhone(phone)) {
        return showToast('Enter a valid 10-digit Indian mobile number (starting with 6–9).', true);
      }
      if (!VALIDATORS.isValidEmail(email)) {
        return showToast('Enter a valid email address (e.g. name@company.com).', true);
      }
      if (!VALIDATORS.isValidGstin(gstNo)) {
        return showToast('Invalid GSTIN or failed 15th-digit GST checksum verification.', true);
      }
      if (!VALIDATORS.isValidAddress(address)) {
        return showToast('Pickup address must be 10–200 characters and contain valid text.', true);
      }
      if (password.length < 4 || password.length > 100) {
        return showToast('Password must be 4–100 characters.', true);
      }
      if (!state.regChallengeId || !challengeAnswer) {
        return showToast('Please answer the Human Check security question.', true);
      }

      try {
        const res = await registerCustomer({
          name,
          phone,
          email,
          password,
          city,
          gstNo,
          address,
          challengeId: state.regChallengeId,
          challengeAnswer,
          honeypot
        });
        setCurrentUser(res.user, res.sessionToken);
        showToast(`Welcome, ${res.user.name}! Your account is registered.`);
      } catch (err) {
        loadRegistrationChallenge();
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
        setCurrentUser(res.user, res.sessionToken);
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
      if (state.goodsItems.length >= 25) {
        showToast('Maximum 25 articles per docket.', true);
        return;
      }
      state.goodsItems.push({ article: '', qty: 1, unit: 'Boxes', length: '', breadth: '', height: '', unitWeight: '', approxWeight: '' });
      renderGoodsItems();
    });

    ['opt-loading', 'opt-unloading', 'opt-oda', 'opt-rcm', 'consignee-gst'].forEach((id) => {
      $(id)?.addEventListener('change', updateLiveSummary);
    });
    ['opt-loading-persons', 'opt-unloading-persons'].forEach((id) => {
      $(id)?.addEventListener('input', updateLiveSummary);
      $(id)?.addEventListener('change', updateLiveSummary);
    });
    $('shipper-gst')?.addEventListener('input', () => {
      const gst = $('shipper-gst').value.trim().toUpperCase();
      if ($('opt-rcm')) $('opt-rcm').checked = VALIDATORS.isValidGstin(gst) && gst !== '';
    });

    // Submit Booking
    $('booking-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.currentUser || !state.userToken) {
        showToast('Please register or log in first to confirm your booking.', true);
        $('auth-gate-card').scrollIntoView({ behavior: 'smooth' });
        return;
      }

      const consignor = {
        name: VALIDATORS.stripTags($('shipper-name').value),
        phone: $('shipper-phone').value.trim(),
        gstNo: $('shipper-gst').value.trim().toUpperCase(),
        address: VALIDATORS.stripTags($('shipper-address').value)
      };
      const consignee = {
        name: VALIDATORS.stripTags($('consignee-name').value),
        phone: $('consignee-phone').value.trim(),
        destinationHub: $('consignee-hub').value,
        pincode: ($('consignee-pincode')?.value || '').replace(/\s+/g, '').trim(),
        gstNo: $('consignee-gst').value.trim().toUpperCase(),
        address: VALIDATORS.stripTags($('consignee-address').value)
      };

      if (!VALIDATORS.isValidName(consignor.name) || !VALIDATORS.isValidName(consignee.name)) {
        return showToast('Shipper and Consignee names must be 2–60 valid characters.', true);
      }
      if (!VALIDATORS.isValidPhone(consignor.phone) || !VALIDATORS.isValidPhone(consignee.phone)) {
        return showToast('Shipper and Consignee mobile numbers must be valid 10-digit numbers (6–9 start).', true);
      }
      if (!VALIDATORS.isValidPincode(consignee.pincode)) {
        return showToast('Delivery PIN code must be a 6-digit number.', true);
      }
      if (!VALIDATORS.isValidGstin(consignor.gstNo) || !VALIDATORS.isValidGstin(consignee.gstNo)) {
        return showToast('Invalid GSTIN or failed 15th-digit GST checksum verification.', true);
      }
      if (!VALIDATORS.isValidAddress(consignor.address) || !VALIDATORS.isValidAddress(consignee.address)) {
        return showToast('Pickup and delivery addresses must be 10–200 characters.', true);
      }

      const items = state.goodsItems.map((it) => {
        const qty = Number(it.qty || 0);
        const unitWeight = Number(it.unitWeight || 0);
        return {
          article: VALIDATORS.stripTags(it.article),
          qty,
          unit: it.unit,
          length: Number(it.length || 0),
          breadth: Number(it.breadth || 0),
          height: Number(it.height || 0),
          unitWeight,
          approxWeight: roundMoney(qty * unitWeight)
        };
      });

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.article.length < 2 || it.article.length > 80 || !/[A-Za-z]/.test(it.article)) {
          return showToast(`Article #${i + 1}: enter a valid goods description (2–80 chars).`, true);
        }
        if (!Number.isInteger(it.qty) || it.qty < 1 || it.qty > 10000) {
          return showToast(`Article #${i + 1}: quantity must be an integer from 1 to 10,000.`, true);
        }
        if (it.length < 1 || it.length > 500 || it.breadth < 1 || it.breadth > 500 || it.height < 1 || it.height > 500) {
          return showToast(`Article #${i + 1}: L, B, and H must each be between 1 and 500 cm.`, true);
        }
        if (!Number.isFinite(it.unitWeight) || it.unitWeight < 0.1 || it.unitWeight > 50000) {
          return showToast(`Article #${i + 1}: weight per box/unit must be between 0.1 and 50,000 kg.`, true);
        }
        if (!Number.isFinite(it.approxWeight) || it.approxWeight < 0.1 || it.approxWeight > 50000) {
          return showToast(`Article #${i + 1}: total boxes weight (${it.approxWeight} kg) must be between 0.1 and 50,000 kg.`, true);
        }
      }

      const includeLoading = $('opt-loading').checked;
      const includeUnloading = $('opt-unloading').checked;
      const loadingPersons = includeLoading ? Number($('opt-loading-persons')?.value || 0) : 0;
      const unloadingPersons = includeUnloading ? Number($('opt-unloading-persons')?.value || 0) : 0;

      if (includeLoading && (!Number.isInteger(loadingPersons) || loadingPersons < 1 || loadingPersons > 50)) {
        return showToast('Enter a valid number of persons for loading (1–50).', true);
      }
      if (includeUnloading && (!Number.isInteger(unloadingPersons) || unloadingPersons < 1 || unloadingPersons > 50)) {
        return showToast('Enter a valid number of persons for unloading (1–50).', true);
      }

      const declaredValue = Math.max(0, Number($('shipment-value')?.value || 0));
      const ewayBillNo = String($('eway-bill-no')?.value || '').replace(/\s+/g, '').trim();
      if (ewayBillNo && !/^[0-9]{12}$/.test(ewayBillNo)) {
        return showToast('E-Way Bill No. must be a 12-digit number.', true);
      }
      const ewayBillRequired = declaredValue > 50000 || Boolean($('opt-eway-required')?.checked) || ewayBillNo !== '';

      const pinInfo = window.SblPincodeService?.getDistrictEstimate(consignee.destinationHub);
      const pinLookup = consignee.pincode ? window.SblPincodeService?.lookupBiharPincode(consignee.pincode) : null;
      const estDelivery = (pinLookup && pinLookup.serviceable ? pinLookup.estDelivery : pinInfo?.sla) || '';

      try {
        const res = await createBooking({
          consignor,
          consignee,
          deliveryPincode: consignee.pincode,
          estDelivery,
          bookingBranch: $('booking-branch').value,
          basis: $('payment-basis').value,
          paymentTerms: VALIDATORS.stripTags($('payment-terms').value),
          declaredValue,
          ewayBillRequired,
          ewayBillNo,
          includeLoading,
          includeUnloading,
          loadingPersons,
          unloadingPersons,
          includeOda: $('opt-oda').checked,
          rcmApplicable: Boolean($('opt-rcm')?.checked),
          items
        });

        showToast(`Booking confirmed! Docket No: ${res.booking.docketNo}`);
        openDocumentModal(res.booking, 'docket');
        resetBookingForm();
        refreshCustomerBookings();
        if (state.adminToken) loadAdminBookings();
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Tracking
    $('hero-track-form').addEventListener('submit', (e) => {
      e.preventDefault();
      handleTrackLookup($('hero-docket-input').value);
    });

    // Hero Command Widget Tabs (Track / Pincode / Estimate)
    document.querySelectorAll('.hw-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const key = tab.dataset.hwTab;
        document.querySelectorAll('.hw-tab').forEach((t) => t.classList.toggle('active', t === tab));
        ['track', 'pincode', 'quote'].forEach((paneKey) => {
          $(`hw-pane-${paneKey}`)?.classList.toggle('hidden', paneKey !== key);
        });
      });
    });

    $('hero-pin-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const pin = ($('hero-pin-input')?.value || '').replace(/\s+/g, '').trim();
      const out = $('hero-pin-result');
      if (!out || !window.SblPincodeService) return;
      const res = window.SblPincodeService.lookupBiharPincode(pin);
      out.classList.remove('hidden');
      out.classList.toggle('warn', !res.serviceable || Boolean(res.odaSuggested));
      out.textContent = res.message;
      if ($('pin-check-input') && pin.length === 6) {
        $('pin-check-input').value = pin;
      }
    });
    $('track-page-btn').addEventListener('click', () => {
      handleTrackLookup($('track-page-input').value);
    });

    // Printable Modal Controls
    $('tab-docket-all')?.addEventListener('click', () => {
      if (state.activeDocBooking) openDocumentModal(state.activeDocBooking, 'all');
    });
    $('tab-docket-details')?.addEventListener('click', () => {
      if (state.activeDocBooking) openDocumentModal(state.activeDocBooking, 'details');
    });
    $('tab-docket-copy').addEventListener('click', () => {
      if (state.activeDocBooking) openDocumentModal(state.activeDocBooking, 'docket');
    });
    $('tab-invoice-copy').addEventListener('click', () => {
      if (state.activeDocBooking) openDocumentModal(state.activeDocBooking, 'invoice');
    });
    $('docket-edit-btn')?.addEventListener('click', () => {
      if (state.activeDocBooking) openPickupEditor(state.activeDocBooking.docketNo);
    });
    $('docket-delete-btn')?.addEventListener('click', () => {
      if (state.activeDocBooking) handleAdminDelete(state.activeDocBooking.docketNo);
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
        if (state.adminToken) {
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
      if (e.key !== 'Escape') return;
      const pk = $('admin-pickup-editor');
      if (pk && !pk.classList.contains('hidden')) {
        pk.classList.add('hidden');
        pk.innerHTML = '';
        state.editingDocket = null;
        return;
      }
      const dm = $('docket-modal');
      if (dm && !dm.classList.contains('hidden')) {
        dm.classList.add('hidden');
        return;
      }
      if (!$('admin-modal')?.classList.contains('hidden')) {
        setAdminModalOpen(false);
      }
    });

    $('admin-pin-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const pin = $('admin-pin-input').value.trim();
      try {
        const res = await verifyAdminPin(pin);
        state.adminToken = res.sessionToken;
        sessionStorage.setItem(STORAGE_KEYS.ADMIN_TOKEN, res.sessionToken);
        $('admin-pin-input').value = '';
        $('admin-pin-view').classList.add('hidden');
        $('admin-workspace-view').classList.remove('hidden');
        $('admin-lock-btn').classList.remove('hidden');
        await loadAdminBookings();
        showToast('Owner Admin Panel unlocked.');
      } catch (err) {
        showToast(err.message, true);
      }
    });

    $('admin-lock-btn').addEventListener('click', async () => {
      const tok = state.adminToken;
      wipeAdminState();
      await logoutAdminSession(tok);
      showToast('Owner Admin Panel locked.');
    });

    $('admin-change-pin-toggle')?.addEventListener('click', () => {
      $('admin-delete-docket-form')?.classList.add('hidden');
      $('admin-change-pin-form')?.classList.toggle('hidden');
    });

    $('admin-delete-docket-toggle')?.addEventListener('click', () => {
      $('admin-change-pin-form')?.classList.add('hidden');
      $('admin-delete-docket-form')?.classList.toggle('hidden');
    });

    $('admin-delete-docket-cancel')?.addEventListener('click', () => {
      $('admin-delete-docket-form')?.classList.add('hidden');
      if ($('admin-del-docket-select')) $('admin-del-docket-select').value = '';
      if ($('admin-del-reason')) $('admin-del-reason').value = '';
    });

    $('admin-delete-docket-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const docketNo = $('admin-del-docket-select')?.value || '';
      const reason = $('admin-del-reason')?.value.trim() || 'Admin deleted entry';
      if (!docketNo) {
        showToast('Please select a docket to delete.', true);
        return;
      }
      const deleted = await handleAdminDelete(docketNo, reason);
      if (deleted) {
        $('admin-delete-docket-form')?.classList.add('hidden');
        if ($('admin-del-docket-select')) $('admin-del-docket-select').value = '';
        if ($('admin-del-reason')) $('admin-del-reason').value = '';
      }
    });

    $('admin-change-pin-cancel')?.addEventListener('click', () => {
      $('admin-change-pin-form')?.classList.add('hidden');
      if ($('admin-cur-pin')) $('admin-cur-pin').value = '';
      if ($('admin-new-pin')) $('admin-new-pin').value = '';
    });

    $('admin-change-pin-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const currentPin = $('admin-cur-pin').value.trim();
      const newPin = $('admin-new-pin').value.trim();
      if (newPin.length < 6) {
        showToast('New PIN must be at least 6 characters.', true);
        return;
      }
      try {
        await changeAdminPin(state.adminToken, currentPin, newPin);
        $('admin-cur-pin').value = '';
        $('admin-new-pin').value = '';
        $('admin-change-pin-form').classList.add('hidden');
        showToast('Owner Admin PIN updated securely.');
      } catch (err) {
        showToast(err.message, true);
      }
    });

    $('admin-month-select').addEventListener('change', renderAdminDashboard);
    $('admin-date-filter')?.addEventListener('change', renderAdminDashboard);
    $('admin-date-clear')?.addEventListener('click', () => {
      if ($('admin-date-filter')) $('admin-date-filter').value = '';
      renderAdminDashboard();
    });
    $('admin-show-all-dockets')?.addEventListener('click', () => {
      if ($('admin-month-select')) $('admin-month-select').value = 'ALL';
      if ($('admin-date-filter')) $('admin-date-filter').value = '';
      if ($('admin-status-filter')) $('admin-status-filter').value = 'ALL';
      if ($('admin-cycle-filter')) $('admin-cycle-filter').value = 'ALL';
      if ($('admin-search-input')) $('admin-search-input').value = '';
      renderAdminDashboard();
    });
    $('admin-status-filter').addEventListener('change', renderAdminDashboard);
    $('admin-cycle-filter')?.addEventListener('change', renderAdminDashboard);
    $('admin-search-input').addEventListener('input', renderAdminDashboard);
    $('admin-export-csv').addEventListener('click', exportMonthlyCsv);

    $('shipment-value')?.addEventListener('input', syncBookingEwayUi);
    $('eway-bill-no')?.addEventListener('input', syncBookingEwayUi);
    $('opt-eway-required')?.addEventListener('change', syncBookingEwayUi);
    syncBookingEwayUi();

    // Pincode Serviceability & Transit Checker + Booking PIN Auto-Detection
    const applyBookingPincode = () => {
      const pin = ($('consignee-pincode')?.value || '').replace(/\s+/g, '').trim();
      const hint = $('booking-pincode-hint');
      if (!hint || !window.SblPincodeService) return;
      if (pin.length < 6) {
        hint.classList.add('hidden');
        hint.classList.remove('oda');
        return;
      }
      const res = window.SblPincodeService.lookupBiharPincode(pin);
      hint.classList.remove('hidden');
      if (!res.serviceable) {
        hint.classList.add('oda');
        hint.textContent = res.message;
        return;
      }
      if ($('consignee-hub') && [...$('consignee-hub').options].some((o) => o.value === res.district)) {
        $('consignee-hub').value = res.district;
      }
      if ($('opt-oda')) {
        $('opt-oda').checked = Boolean(res.odaSuggested);
        updateLiveSummary();
      }
      hint.classList.toggle('oda', Boolean(res.odaSuggested));
      hint.textContent = res.message;
    };
    $('consignee-pincode')?.addEventListener('input', applyBookingPincode);
    $('consignee-hub')?.addEventListener('change', () => {
      const hub = $('consignee-hub')?.value;
      const hint = $('booking-pincode-hint');
      if (!hint || !window.SblPincodeService || ($('consignee-pincode')?.value || '').length === 6) return;
      const info = window.SblPincodeService.getDistrictEstimate(hub);
      hint.classList.remove('hidden', 'oda');
      hint.textContent = `${hub}: Est. Transit Time ${info.sla} (${info.zone})`;
    });

    $('pincode-checker-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const box = $('pin-check-result');
      if (!box || !window.SblPincodeService) return;
      const pin = $('pin-check-input')?.value || '';
      const res = window.SblPincodeService.lookupBiharPincode(pin);
      box.classList.remove('hidden', 'warn');
      if (!res.valid || !res.serviceable) {
        box.classList.add('warn');
        box.textContent = res.message;
        return;
      }
      if (res.odaSuggested) box.classList.add('warn');
      box.innerHTML = `
        <div>${escapeHtml(res.message)}</div>
        <div style="margin-top:6px;"><button type="button" id="use-checked-pin-btn" class="btn btn-xs btn-primary">Use PIN ${escapeHtml(res.pincode)} in Booking Form →</button></div>
      `;
      $('use-checked-pin-btn')?.addEventListener('click', () => {
        if ($('consignee-pincode')) $('consignee-pincode').value = res.pincode;
        applyBookingPincode();
        $('booking')?.scrollIntoView({ behavior: 'smooth' });
      });
    });

    // Public Quick Rate & GST Calculator (No Login Needed)
    const qDistrict = $('qcalc-district');
    if (qDistrict && $('consignee-hub')) {
      qDistrict.innerHTML = $('consignee-hub').innerHTML;
      qDistrict.value = 'Patna';
    }
    const updateQuickCalc = () => {
      const out = $('qcalc-output');
      if (!out) return;
      const dist = qDistrict?.value || 'Patna';
      const qty = Math.max(1, Math.round(Number($('qcalc-qty')?.value || 1)));
      const uw = Math.max(0.1, Number($('qcalc-wt')?.value || 1));
      const l = Math.max(1, Number($('qcalc-l')?.value || 1));
      const b = Math.max(1, Number($('qcalc-b')?.value || 1));
      const h = Math.max(1, Number($('qcalc-h')?.value || 1));
      const lp = Math.max(0, Math.min(50, Math.round(Number($('qcalc-load')?.value || 0))));
      const up = Math.max(0, Math.min(50, Math.round(Number($('qcalc-unload')?.value || 0))));
      const oda = Boolean($('qcalc-oda')?.checked);
      const approxWt = roundMoney(qty * uw);
      const volWt = roundMoney((qty * l * b * h) / 5000);
      const p = computePricing({
        approxWeight: approxWt,
        volumetricWeight: volWt,
        includeLoading: lp > 0,
        includeUnloading: up > 0,
        loadingPersons: lp || 1,
        unloadingPersons: up || 1,
        includeOda: oda
      });
      const sla = window.SblPincodeService?.getDistrictEstimate(dist)?.sla || '1–2 Days';
      out.innerHTML = `
        <div>
          <strong>Chargeable Wt: ${p.chargeableWeight.toFixed(2)} Kg</strong> (Approx ${approxWt.toFixed(1)} / Vol ${volWt.toFixed(1)}) • Est. Transit: <strong>${escapeHtml(sla)}</strong><br/>
          <span>Freight ${formatINR(p.freight)} + Handling ${formatINR(p.loading + p.unloading)} + GST ${formatINR(p.sgst + p.cgst)} = <strong style="font-size:0.98rem;color:#0b3d91;">${formatINR(p.grandTotal)}</strong></span>
        </div>
        <button type="button" id="qcalc-proceed-btn" class="btn btn-xs btn-accent">Book with These Details →</button>
      `;
      $('qcalc-proceed-btn')?.addEventListener('click', () => {
        if ($('consignee-hub')) $('consignee-hub').value = dist;
        if ($('opt-loading')) $('opt-loading').checked = lp > 0;
        if ($('opt-loading-persons') && lp > 0) $('opt-loading-persons').value = String(lp);
        if ($('opt-unloading')) $('opt-unloading').checked = up > 0;
        if ($('opt-unloading-persons') && up > 0) $('opt-unloading-persons').value = String(up);
        if ($('opt-oda')) $('opt-oda').checked = oda;
        state.goodsItems[0] = {
          ...(state.goodsItems[0] || { article: '', unit: 'Boxes' }),
          qty,
          length: l,
          breadth: b,
          height: h,
          unitWeight: uw,
          approxWeight: approxWt
        };
        renderGoodsItems();
        $('booking')?.scrollIntoView({ behavior: 'smooth' });
      });
    };
    ['qcalc-district', 'qcalc-qty', 'qcalc-wt', 'qcalc-l', 'qcalc-b', 'qcalc-h', 'qcalc-load', 'qcalc-unload', 'qcalc-oda'].forEach((id) => {
      $(id)?.addEventListener('input', updateQuickCalc);
      $(id)?.addEventListener('change', updateQuickCalc);
    });
    updateQuickCalc();
  }

  function boot() {
    $('footer-year').textContent = String(new Date().getFullYear());
    sessionStorage.removeItem('sbl_admin_pin_v1');
    initEvents();
    renderGoodsItems();
    populateAdminMonths();

    // Restore user session
    const savedUser = localStorage.getItem(STORAGE_KEYS.USER);
    const savedUserToken = localStorage.getItem(STORAGE_KEYS.USER_TOKEN);
    if (savedUser && savedUserToken) {
      try {
        setCurrentUser(JSON.parse(savedUser), savedUserToken);
      } catch {
        setCurrentUser(null);
      }
    } else {
      setCurrentUser(null);
    }

    // Restore admin session if valid token exists in this tab
    const savedAdminToken = sessionStorage.getItem(STORAGE_KEYS.ADMIN_TOKEN);
    if (savedAdminToken) {
      state.adminToken = savedAdminToken;
      $('admin-pin-view').classList.add('hidden');
      $('admin-workspace-view').classList.remove('hidden');
      $('admin-lock-btn').classList.remove('hidden');
      loadAdminBookings();
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
