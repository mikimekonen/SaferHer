const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'currentpassword',
  'newpassword',
  'token',
  'accesstoken',
  'refreshtoken',
  'authorization',
  'cookie',
  'set-cookie',
  'secret',
  'mfasecret',
  'latitude',
  'longitude',
  'lat',
  'lng',
  'coordinates',
  'phone',
  'phonenumber',
  'email',
  'emergencynote',
  'usernote',
]);

export function redactSensitiveObject(input: unknown, depth = 0): unknown {
  if (depth > 6 || input === null || input === undefined) {
    return input;
  }
  if (Array.isArray(input)) {
    return input.map((item) => redactSensitiveObject(item, depth + 1));
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactSensitiveObject(value, depth + 1);
      }
    }
    return out;
  }
  return input;
}

/**
 * Truncates an IP address to a privacy-preserving prefix (/24 for IPv4, /48 for IPv6)
 * for abuse detection and audit logging without storing full raw client IP addresses.
 */
export function anonymizeIpPrefix(rawIp: string | undefined | null): string | null {
  if (!rawIp) {
    return null;
  }
  const clean = rawIp.replace(/^::ffff:/, '').trim();
  if (clean.includes('.')) {
    const octets = clean.split('.');
    if (octets.length === 4) {
      return `${octets[0]}.${octets[1]}.${octets[2]}.0/24`;
    }
  }
  if (clean.includes(':')) {
    const segments = clean.split(':').filter(Boolean);
    return `${segments.slice(0, 3).join(':')}::/48`;
  }
  return null;
}
