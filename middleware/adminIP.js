const normalizeIP = (ip) => {
  if (!ip) return '';
  let v = String(ip).trim();
  if (v.startsWith('::ffff:')) v = v.slice(7);
  return v;
};

const ipToInt = (ip) => {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const b = parseInt(p, 10);
    if (b < 0 || b > 255) return null;
    n = (n << 8) + b;
  }
  return n >>> 0;
};

const inCIDR = (ip, cidr) => {
  const [base, bitsRaw] = cidr.split('/');
  const bits = parseInt(bitsRaw, 10);
  if (!base || Number.isNaN(bits) || bits < 8 || bits > 32) return false;
  const a = ipToInt(ip);
  const b = ipToInt(base);
  if (a === null || b === null) return false;
  const mask = bits === 32 ? 0xffffffff : (~((1 << (32 - bits)) - 1) >>> 0);
  return ((a & mask) >>> 0) === ((b & mask) >>> 0);
};

const matchesEntry = (ip, entry) => {
  if (ip === entry) return true;
  // Loopback equivalence
  if ((ip === '127.0.0.1' || ip === '::1') && (entry === '127.0.0.1' || entry === '::1')) return true;
  if (entry.includes('/')) return inCIDR(ip, entry);
  return false;
};

// Defense-in-depth behind nginx allow/deny. Requires BEHIND_PROXY=true
// behind nginx so req.ip is the real client IP, not 127.0.0.1.
const adminIP = (req, res, next) => {
  const raw = process.env.ADMIN_IP_WHITELIST || '';
  const list = raw.split(',').map((s) => s.trim()).filter(Boolean);
  if (!list.length) return next(); // no list configured -> nginx is sole gate
  const ip = normalizeIP(req.ip);
  if (list.some((entry) => matchesEntry(ip, entry))) return next();
  console.warn(`ADMIN IP DENY: ${ip} -> ${req.originalUrl}`);
  return res.status(403).json({ error: 'Forbidden: IP not authorized.' });
};

module.exports = adminIP;
module.exports._test = { normalizeIP, ipToInt, inCIDR, matchesEntry };
