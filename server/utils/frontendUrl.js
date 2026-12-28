const PRODUCTION_FRONTEND_URL = 'https://aepgs.vercel.app';
const DEV_FRONTEND_URL = 'http://localhost:5173';

const isLocalhostUrl = (url = '') => {
  try {
    const parsed = new URL(url);
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '0.0.0.0';
  } catch {
    return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(String(url || '').trim());
  }
};

const normalizeBaseUrl = (raw = '') => {
  const first = String(raw || '')
    .split(',')[0]
    .trim()
    .replace(/\/+$/, '');
  return first;
};

/**
 * Resolves the frontend base URL used in email links.
 * Priority: FRONTEND_URL -> APP_BASE_URL -> CLIENT_URL -> environment default.
 * Never returns a localhost URL when NODE_ENV === 'production'.
 */
const getFrontendUrl = () => {
  const isProd = process.env.NODE_ENV === 'production';
  const candidates = [
    process.env.FRONTEND_URL,
    process.env.APP_BASE_URL,
    process.env.CLIENT_URL,
  ]
    .map(normalizeBaseUrl)
    .filter(Boolean);

  for (const candidate of candidates) {
    if (isProd && isLocalhostUrl(candidate)) {
      continue;
    }
    return candidate;
  }

  return isProd ? PRODUCTION_FRONTEND_URL : DEV_FRONTEND_URL;
};

/**
 * Builds an absolute frontend URL for a relative route (e.g. '/login') or absolute URL.
 * In production, any localhost origin is rewritten to the resolved production frontend URL.
 */
const buildFrontendUrl = (routeOrUrl = '/login') => {
  const baseUrl = getFrontendUrl();
  const input = String(routeOrUrl || '').trim();
  if (!input) return baseUrl;

  if (/^https?:\/\//i.test(input)) {
    if (process.env.NODE_ENV === 'production' && isLocalhostUrl(input)) {
      try {
        const parsed = new URL(input);
        return `${baseUrl}${parsed.pathname}${parsed.search}${parsed.hash}`;
      } catch {
        return `${baseUrl}/login`;
      }
    }
    return input;
  }

  const cleanPath = input.startsWith('/') ? input : `/${input}`;
  return `${baseUrl}${cleanPath}`;
};

module.exports = {
  PRODUCTION_FRONTEND_URL,
  DEV_FRONTEND_URL,
  isLocalhostUrl,
  getFrontendUrl,
  buildFrontendUrl,
};
