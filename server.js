const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3456;
const ROOT_DIR = __dirname;

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://umvfqspksfdnnlxnfwry.supabase.co';
const SUPABASE_KEY =
  process.env.SUPABASE_KEY ||
  'sb_publishable_1ngxqlejXPvxPQMafg9oUQ_59550exs';

const COMPANY = {
  name: 'South Bihar Logistics',
  tagline: 'Connecting Bihar, Delivering India',
  customerCare: '9155014226',
  altPhone: '+91 8709167077',
  email: 'Babatransport017@gmail.com',
  address: 'Near Axis Bank, Daulatpur, Devariya, Hajipur, Vaishali, Bihar - 844101',
  gstNo: '10GUXPK9546L1ZQ',
  panNo: 'GUXPK9546L',
  state: 'Bihar',
  proprietor: 'Ravi Kumar',
  ratePerKg: 7,
  odaCharge: 800,
  loadingCharge: 500,
  unloadingCharge: 500,
  gstRate: 0.05
};

const SECURITY_HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://umvfqspksfdnnlxnfwry.supabase.co; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function mapSupabaseError(message) {
  const raw = String(message || 'Database error');
  const rules = [
    ['VALIDATION:', 400],
    ['CONFLICT:', 409],
    ['UNAUTHORIZED:', 401],
    ['NOT_FOUND:', 404],
    ['RATE_LIMIT:', 429]
  ];
  for (const [prefix, status] of rules) {
    if (raw.startsWith(prefix)) {
      return { status, message: raw.slice(prefix.length).trim() };
    }
  }
  return { status: 400, message: raw };
}

async function callSupabaseRpc(fnName, params = {}) {
  const resp = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_KEY
    },
    body: JSON.stringify(params)
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const mapped = mapSupabaseError(data.message || data.error || `Supabase error (${resp.status})`);
    const err = new Error(mapped.message);
    err.statusCode = mapped.status;
    throw err;
  }
  return data;
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 2 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch (err) {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host}`);
  const pathname = urlObj.pathname;

  try {
    // API Routes (backed by Supabase)
    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        service: 'South Bihar Logistics',
        storage: 'supabase',
        supabaseUrl: SUPABASE_URL,
        time: new Date().toISOString()
      });
    }

    if (pathname === '/api/auth/register' && req.method === 'POST') {
      const body = await readBody(req);
      const data = await callSupabaseRpc('sbl_register', {
        p_name: String(body.name || '').trim(),
        p_email: String(body.email || '').trim().toLowerCase(),
        p_phone: String(body.phone || ''),
        p_address: String(body.address || '').trim(),
        p_gst_no: String(body.gstNo || '').trim().toUpperCase(),
        p_city: String(body.city || 'Patna').trim(),
        p_password: String(body.password || '')
      });
      return sendJson(res, 201, data);
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await readBody(req);
      const data = await callSupabaseRpc('sbl_login', {
        p_identifier: String(body.identifier || '').trim(),
        p_password: String(body.password || '')
      });
      return sendJson(res, 200, data);
    }

    if (pathname === '/api/admin/verify' && req.method === 'POST') {
      const body = await readBody(req);
      const data = await callSupabaseRpc('sbl_admin_verify', {
        p_pin: String(body.pin || '').trim()
      });
      return sendJson(res, 200, data);
    }

    if (pathname === '/api/admin/logout' && req.method === 'POST') {
      const body = await readBody(req);
      const token = String(req.headers['x-admin-token'] || body.sessionToken || '').trim();
      const data = await callSupabaseRpc('sbl_admin_logout', {
        p_session_token: token
      });
      return sendJson(res, 200, data);
    }

    if (pathname === '/api/admin/change-pin' && req.method === 'POST') {
      const body = await readBody(req);
      const token = String(req.headers['x-admin-token'] || body.sessionToken || '').trim();
      const data = await callSupabaseRpc('sbl_admin_change_pin', {
        p_session_token: token,
        p_current_pin: String(body.currentPin || '').trim(),
        p_new_pin: String(body.newPin || '').trim()
      });
      return sendJson(res, 200, data);
    }

    if (pathname === '/api/admin/void' && req.method === 'POST') {
      const body = await readBody(req);
      const token = String(req.headers['x-admin-token'] || body.sessionToken || '').trim();
      const data = await callSupabaseRpc('sbl_admin_void_booking', {
        p_session_token: token,
        p_docket_no: String(body.docketNo || '').trim().toUpperCase(),
        p_reason: String(body.reason || '').trim()
      });
      return sendJson(res, 200, data);
    }

    if (pathname === '/api/admin/delete' && req.method === 'POST') {
      const body = await readBody(req);
      const token = String(req.headers['x-admin-token'] || body.sessionToken || '').trim();
      const data = await callSupabaseRpc('sbl_admin_delete_booking', {
        p_session_token: token,
        p_docket_no: String(body.docketNo || '').trim().toUpperCase(),
        p_reason: String(body.reason || 'Duplicate entry').trim()
      });
      return sendJson(res, 200, data);
    }

    if (pathname === '/api/admin/clients' && req.method === 'GET') {
      const token = String(req.headers['x-admin-token'] || urlObj.searchParams.get('sessionToken') || '').trim();
      const data = await callSupabaseRpc('sbl_admin_get_clients', {
        p_session_token: token
      });
      return sendJson(res, 200, data);
    }

    if (pathname === '/api/admin/book-on-behalf' && req.method === 'POST') {
      const body = await readBody(req);
      const token = String(req.headers['x-admin-token'] || body.sessionToken || '').trim();
      const data = await callSupabaseRpc('sbl_admin_create_booking_on_behalf', {
        p_session_token: token,
        p_payload: body
      });
      return sendJson(res, 201, data);
    }

    if (pathname === '/api/bookings/track-verified' && req.method === 'POST') {
      const body = await readBody(req);
      const data = await callSupabaseRpc('sbl_track_docket_verified', {
        p_docket_no: String(body.docketNo || '').trim().toUpperCase(),
        p_phone_last4: String(body.phoneLast4 || '').trim(),
        p_session_token: String(req.headers['x-user-token'] || body.sessionToken || '').trim(),
        p_admin_token: String(req.headers['x-admin-token'] || body.adminToken || '').trim()
      });
      return sendJson(res, 200, data);
    }

    if (pathname === '/api/bookings' && req.method === 'GET') {
      const scope = urlObj.searchParams.get('scope');
      const month = urlObj.searchParams.get('month');
      const docket = urlObj.searchParams.get('docket');
      const adminToken = String(req.headers['x-admin-token'] || urlObj.searchParams.get('sessionToken') || '').trim();
      const userToken = String(req.headers['x-user-token'] || urlObj.searchParams.get('userToken') || '').trim();

      if (docket) {
        const data = await callSupabaseRpc('sbl_track_docket', {
          p_docket_no: docket.trim().toUpperCase()
        });
        return sendJson(res, 200, data);
      }

      if (scope === 'admin') {
        const data = await callSupabaseRpc('sbl_admin_get_bookings', {
          p_session_token: adminToken,
          p_month: month || 'ALL'
        });
        return sendJson(res, 200, data);
      }

      if (userToken) {
        const data = await callSupabaseRpc('sbl_get_user_bookings', {
          p_session_token: userToken
        });
        return sendJson(res, 200, data);
      }

      return sendJson(res, 400, { error: 'Specify docket, user session token, or admin scope.' });
    }

    if (pathname === '/api/bookings' && req.method === 'POST') {
      const body = await readBody(req);
      const sessionToken = String(req.headers['x-user-token'] || body.sessionToken || '').trim();
      const data = await callSupabaseRpc('sbl_create_booking', {
        p_payload: { ...body, sessionToken }
      });
      return sendJson(res, 201, data);
    }

    if (pathname.startsWith('/api/bookings/') && req.method === 'PATCH') {
      const docketParam = decodeURIComponent(pathname.replace('/api/bookings/', '')).trim().toUpperCase();
      const body = await readBody(req);
      const sessionToken = String(req.headers['x-admin-token'] || body.sessionToken || '').trim();
      const data = await callSupabaseRpc('sbl_admin_update_booking', {
        p_docket_no: docketParam,
        p_payload: { ...body, sessionToken }
      });
      return sendJson(res, 200, data);
    }

    // Static file serving
    let filePath = pathname === '/' ? '/index.html' : pathname;
    filePath = path.normalize(filePath).replace(/^(\.\.[/\\])+/, '');
    const blockedStatic = ['/server.js', '/vercel.json', '/.gitignore', '/data'];
    if (blockedStatic.some((p) => filePath.replace(/\\/g, '/').toLowerCase().startsWith(p))) {
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }
    const fullPath = path.join(ROOT_DIR, filePath);

    if (!fullPath.startsWith(ROOT_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }

    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': contentType });
    fs.createReadStream(fullPath).pipe(res);
  } catch (err) {
    console.error('Server error:', err);
    sendJson(res, err.statusCode || 500, { error: err.message || 'Internal server error' });
  }
});

server.listen(PORT, () => {
  console.log(`South Bihar Logistics server running at http://localhost:${PORT} (Supabase connected)`);
});
