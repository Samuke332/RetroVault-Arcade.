import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import express from 'express';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

const ROM_ALLOWED_HOSTS = new Set([
  'raw.githubusercontent.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'archive.org',
]);

function isAllowedRomHost(hostname) {
  const host = hostname.toLowerCase();
  if (ROM_ALLOWED_HOSTS.has(host)) return true;
  if (host.endsWith('.archive.org')) return true;
  return false;
}

function isPrivateIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && parts[2] === 0) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIp(ip) {
  const normalized = ip.toLowerCase();
  if (net.isIPv4(normalized)) {
    return isPrivateIpv4(normalized);
  }
  if (net.isIPv6(normalized)) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('::ffff:')) {
      return isPrivateIpv4(normalized.slice(7));
    }
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true;
    }
    if (normalized.startsWith('ff')) return true;
    return false;
  }
  return true;
}

async function validateExternalUrl(rawUrl, options = {}) {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.length > 4096) {
    throw new Error('Invalid URL length.');
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Malformed URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS protocols are permitted.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs containing embedded credentials are blocked.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new Error('Access to local or internal hosts is restricted.');
  }
  if (options.romAllowlist && !isAllowedRomHost(host)) {
    throw new Error('ROM host is not in the verified archive allowlist.');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error('Private or loopback IP addresses are blocked.');
    }
    return parsed;
  }
  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Could not resolve target hostname.');
  }
  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new Error('Resolved IP address belongs to a restricted network.');
    }
  }
  return parsed;
}

async function fetchWithSafeRedirects(initialUrl, options = {}) {
  let currentUrl = await validateExternalUrl(initialUrl, options);
  const maxRedirects = 5;
  const method = options.method || 'GET';
  let currentMethod = method;
  let currentBody = options.body;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 25000);
    let response;
    try {
      const headers = {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: options.accept || '*/*',
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: currentUrl.origin + '/',
      };
      if (currentMethod !== 'GET' && currentMethod !== 'HEAD') {
        headers.Origin = currentUrl.origin;
      }
      if (options.contentType && currentBody && currentMethod !== 'GET' && currentMethod !== 'HEAD') {
        headers['Content-Type'] = options.contentType;
      }
      response = await fetch(currentUrl.href, {
        method: currentMethod,
        body: currentMethod !== 'GET' && currentMethod !== 'HEAD' ? currentBody : undefined,
        redirect: 'manual',
        signal: controller.signal,
        headers,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        return { response, finalUrl: currentUrl.href };
      }
      if (response.status === 301 || response.status === 302 || response.status === 303) {
        currentMethod = 'GET';
        currentBody = undefined;
      }
      const nextUrl = new URL(location, currentUrl);
      currentUrl = await validateExternalUrl(nextUrl.href, options);
      continue;
    }

    return { response, finalUrl: currentUrl.href };
  }

  throw new Error('Too many redirects.');
}

function escapeHtmlAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function toProxyPath(rawVal, baseUrl) {
  if (!rawVal) return rawVal;
  const trimmed = rawVal.trim();
  if (
    !trimmed ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('javascript:') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('tel:') ||
    trimmed.startsWith('/api/proxy')
  ) {
    return rawVal;
  }
  try {
    const resolved = new URL(trimmed, baseUrl).href;
    if (resolved.startsWith('http://') || resolved.startsWith('https://')) {
      return `/api/proxy?url=${encodeURIComponent(resolved)}`;
    }
  } catch {
    return rawVal;
  }
  return rawVal;
}

function rewriteCssUrls(css, baseUrl) {
  return css
    .replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (match, quote, assetUrl) => {
      const proxied = toProxyPath(assetUrl, baseUrl);
      if (proxied === assetUrl) return match;
      return `url(${quote || '"'}${proxied}${quote || '"'})`;
    })
    .replace(/@import\s+(['"])([^'"]+)\1/gi, (match, quote, assetUrl) => {
      const proxied = toProxyPath(assetUrl, baseUrl);
      if (proxied === assetUrl) return match;
      return `@import ${quote}${proxied}${quote}`;
    });
}

function rewriteResourceTags(html, finalUrl) {
  // Rewrite src/href/data/poster/style on tags and strip SRI/crossorigin attributes that fail under proxying
  let out = html.replace(
    /<(script|link|img|source|video|audio|iframe|embed|object|input)\b([^>]*)>/gi,
    (_fullMatch, tagName, attrs) => {
      const lowerTag = tagName.toLowerCase();
      let updatedAttrs = attrs
        .replace(/\s+integrity\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/\s+crossorigin(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/gi, '');

      const primaryAttr = lowerTag === 'link' ? 'href' : lowerTag === 'object' ? 'data' : 'src';
      const attrRegex = new RegExp(`\\b(${primaryAttr}|poster|data-src)\\s*=\\s*("([^"]*)"|'([^']*)')`, 'gi');
      updatedAttrs = updatedAttrs.replace(attrRegex, (m, attrName, quoted, dVal, sVal) => {
        const val = dVal !== undefined ? dVal : sVal;
        const proxied = toProxyPath(val, finalUrl);
        if (proxied === val) return m;
        const q = quoted[0];
        return `${attrName}=${q}${escapeHtmlAttr(proxied)}${q}`;
      });

      // Rewrite srcset if present
      updatedAttrs = updatedAttrs.replace(/\bsrcset\s*=\s*("([^"]*)"|'([^']*)')/gi, (_m, quoted, dVal, sVal) => {
        const val = dVal !== undefined ? dVal : sVal;
        const rewrittenSet = val
          .split(',')
          .map((part) => {
            const pieces = part.trim().split(/\s+/);
            if (!pieces[0]) return part;
            pieces[0] = toProxyPath(pieces[0], finalUrl);
            return pieces.join(' ');
          })
          .join(', ');
        const q = quoted[0];
        return `srcset=${q}${escapeHtmlAttr(rewrittenSet)}${q}`;
      });

      return `<${tagName}${updatedAttrs}>`;
    }
  );

  // Rewrite inline style="...url(...)..." and <style>...</style>
  out = out.replace(/\bstyle\s*=\s*("([^"]*)"|'([^']*)')/gi, (m, quoted, dVal, sVal) => {
    const val = dVal !== undefined ? dVal : sVal;
    if (!val || !val.toLowerCase().includes('url(')) return m;
    const q = quoted[0];
    return `style=${q}${escapeHtmlAttr(rewriteCssUrls(val, finalUrl))}${q}`;
  });
  out = out.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_m, open, body, close) => {
    return `${open}${rewriteCssUrls(body, finalUrl)}${close}`;
  });

  // Rewrite <form action="..."> so native submits work even before JS listeners
  out = out.replace(/<form\b([^>]*)>/gi, (_m, attrs) => {
    const updated = attrs.replace(/\baction\s*=\s*("([^"]*)"|'([^']*)')/gi, (fm, quoted, dVal, sVal) => {
      const val = dVal !== undefined ? dVal : sVal;
      const proxied = toProxyPath(val, finalUrl);
      if (proxied === val) return fm;
      const q = quoted[0];
      return `action=${q}${escapeHtmlAttr(proxied)}${q}`;
    });
    return `<form${updated}>`;
  });

  return out;
}

function injectProxyBridge(html, finalUrl) {
  const bridgeScript = `
<script>
(function() {
  var BASE_URL = ${JSON.stringify(finalUrl)};
  var ORIGIN_PREFIX = window.location.origin + '/api/proxy?url=';
  function unwrapSearchRedirect(href) {
    try {
      var u = new URL(href, BASE_URL);
      if (u.hostname.indexOf('duckduckgo.com') !== -1 && u.pathname.indexOf('/l/') === 0) {
        var uddg = u.searchParams.get('uddg');
        if (uddg && (uddg.indexOf('http://') === 0 || uddg.indexOf('https://') === 0)) {
          return uddg;
        }
      }
      if (u.hostname.indexOf('bing.com') !== -1 && u.pathname.indexOf('/ck/a') === 0) {
        var b64 = u.searchParams.get('u');
        if (b64 && b64.indexOf('a1') === 0) {
          var rawB64 = b64.slice(2).replace(/-/g, '+').replace(/_/g, '/');
          while (rawB64.length % 4) rawB64 += '=';
          var decoded = atob(rawB64);
          if (decoded.indexOf('http://') === 0 || decoded.indexOf('https://') === 0) {
            return decoded;
          }
        }
      }
    } catch (_) {}
    return href;
  }

  function wrapProxyUrl(inputUrl) {
    if (!inputUrl || typeof inputUrl !== 'string') return inputUrl;
    var trimmed = inputUrl.trim();
    if (
      !trimmed ||
      trimmed.indexOf('#') === 0 ||
      trimmed.indexOf('data:') === 0 ||
      trimmed.indexOf('blob:') === 0 ||
      trimmed.indexOf('javascript:') === 0 ||
      trimmed.indexOf('mailto:') === 0 ||
      trimmed.indexOf('tel:') === 0 ||
      trimmed.indexOf('/api/proxy') === 0 ||
      trimmed.indexOf('/api/gh-game') === 0 ||
      trimmed.indexOf('/api/rom-proxy') === 0 ||
      trimmed.indexOf(ORIGIN_PREFIX) === 0
    ) {
      return inputUrl;
    }
    try {
      var resolved = new URL(trimmed, BASE_URL).href;
      if (resolved.indexOf('http://') === 0 || resolved.indexOf('https://') === 0) {
        return '/api/proxy?url=' + encodeURIComponent(resolved);
      }
    } catch (_) {}
    return inputUrl;
  }

  try {
    if (window.fetch) {
      var origFetch = window.fetch;
      window.fetch = function(input, init) {
        try {
          if (typeof input === 'string') {
            input = wrapProxyUrl(input);
          } else if (input && typeof input === 'object' && typeof input.url === 'string') {
            var nextUrl = wrapProxyUrl(input.url);
            if (nextUrl !== input.url) {
              input = new Request(nextUrl, input);
            }
          }
        } catch (_) {}
        return origFetch.call(this, input, init);
      };
    }

    if (window.XMLHttpRequest && window.XMLHttpRequest.prototype) {
      var origOpen = window.XMLHttpRequest.prototype.open;
      window.XMLHttpRequest.prototype.open = function(method, url) {
        try {
          if (typeof url === 'string') {
            arguments[1] = wrapProxyUrl(url);
          }
        } catch (_) {}
        return origOpen.apply(this, arguments);
      };
    }

    if (window.Element && Element.prototype && Element.prototype.setAttribute) {
      var origSetAttr = Element.prototype.setAttribute;
      Element.prototype.setAttribute = function(name, value) {
        try {
          if (typeof name === 'string' && typeof value === 'string') {
            var lower = name.toLowerCase();
            var tag = (this.tagName || '').toLowerCase();
            if ((lower === 'src' || lower === 'poster' || (lower === 'href' && tag === 'link') || (lower === 'data' && tag === 'object')) &&
                value.indexOf('/api/proxy') !== 0) {
              value = wrapProxyUrl(value);
            }
          }
        } catch (_) {}
        return origSetAttr.call(this, name, value);
      };
    }

    if (window.history) {
      var origPush = window.history.pushState;
      var origReplace = window.history.replaceState;
      window.history.pushState = function() {
        try {
          return origPush.apply(this, arguments);
        } catch (_) {
          return undefined;
        }
      };
      window.history.replaceState = function() {
        try {
          return origReplace.apply(this, arguments);
        } catch (_) {
          return undefined;
        }
      };
    }

    window.open = function(url) {
      try {
        if (typeof url === 'string') {
          var resolved = unwrapSearchRedirect(new URL(url, BASE_URL).href);
          if (resolved.indexOf('http://') === 0 || resolved.indexOf('https://') === 0) {
            window.parent.postMessage({ type: 'RV_PROXY_NAV', url: resolved }, '*');
          }
        }
      } catch (_) {}
      return null;
    };

    document.addEventListener('click', function(e) {
      var el = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!el) return;
      var href = el.getAttribute('href');
      if (!href || href.indexOf('#') === 0 || href.indexOf('javascript:') === 0 || href.indexOf('mailto:') === 0 || href.indexOf('tel:') === 0) return;
      try {
        var rawTarget = href;
        if (rawTarget.indexOf('/api/proxy?url=') === 0) {
          rawTarget = decodeURIComponent(rawTarget.slice('/api/proxy?url='.length));
        }
        var resolved = unwrapSearchRedirect(new URL(rawTarget, BASE_URL).href);
        if (resolved.indexOf('http://') === 0 || resolved.indexOf('https://') === 0) {
          e.preventDefault();
          window.parent.postMessage({ type: 'RV_PROXY_NAV', url: resolved }, '*');
        }
      } catch (_) {}
    }, true);

    document.addEventListener('submit', function(e) {
      var form = e.target;
      if (!form || form.tagName !== 'FORM') return;
      var method = (form.getAttribute('method') || 'GET').toUpperCase();
      var action = form.getAttribute('action') || BASE_URL;
      if (action.indexOf('/api/proxy?url=') === 0) {
        try {
          action = decodeURIComponent(action.slice('/api/proxy?url='.length));
        } catch (_) {}
      }
      try {
        var target = new URL(action, BASE_URL);
        if (method === 'GET') {
          var fd = e.submitter ? new FormData(form, e.submitter) : new FormData(form);
          fd.forEach(function(val, key) {
            if (typeof val === 'string') target.searchParams.set(key, val);
          });
          e.preventDefault();
          window.parent.postMessage({ type: 'RV_PROXY_NAV', url: target.href }, '*');
        } else {
          form.setAttribute('action', '/api/proxy?url=' + encodeURIComponent(target.href));
          form.setAttribute('target', '_self');
        }
      } catch (_) {}
    }, true);

    function notifyTitle() {
      try {
        window.parent.postMessage({ type: 'RV_PROXY_TITLE', title: document.title || '', url: BASE_URL }, '*');
      } catch (_) {}
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', notifyTitle);
    } else {
      notifyTitle();
    }
    window.addEventListener('load', notifyTitle);
  } catch (_) {}
})();
</script>`;

  // Note: Do NOT inject <base href="..."> because root-relative /api/proxy?url=... paths must resolve to our server origin, not the upstream domain!
  let cleaned = html
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<meta[^>]+http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi, '')
    .replace(/<meta[^>]+http-equiv=["']?X-Frame-Options["']?[^>]*>/gi, '')
    .replace(
      /<meta([^>]+http-equiv=["']?refresh["']?[^>]+)content=(["'])\s*\d+\s*;\s*url=["']?([^"'>\s]+)["']?\2([^>]*)>/gi,
      (_m, before, quote, targetUrl, after) => {
        const proxied = toProxyPath(targetUrl, finalUrl);
        return `<meta${before}content=${quote}0;url=${escapeHtmlAttr(proxied)}${quote}${after}>`;
      }
    )
    .replace(/target=["']_(top|parent|blank)["']/gi, 'target="_self"');

  cleaned = rewriteResourceTags(cleaned, finalUrl);

  if (/<head[^>]*>/i.test(cleaned)) {
    cleaned = cleaned.replace(/<head[^>]*>/i, (match) => `${match}\n${bridgeScript}`);
  } else {
    cleaned = `${bridgeScript}\n${cleaned}`;
  }

  return cleaned;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, _res, next) => {
    if (typeof req.url === 'string') {
      req.url = req.url.replace(/%(?![0-9A-Fa-f]{2})/g, '%25');
    }
    next();
  });
  app.use(express.json({ limit: '1mb' }));
  app.use(express.raw({ type: ['application/x-www-form-urlencoded', 'text/plain', 'multipart/form-data'], limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Inbuilt Web Proxy Browser endpoint (supports GET, POST, HEAD, etc.)
  app.all('/api/proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing url query parameter.' });
      return;
    }

    try {
      let bodyPayload;
      if (req.method !== 'GET' && req.method !== 'HEAD' && req.body) {
        if (Buffer.isBuffer(req.body)) {
          bodyPayload = req.body;
        } else if (typeof req.body === 'object' && Object.keys(req.body).length > 0) {
          bodyPayload = JSON.stringify(req.body);
        }
      }

      const { response, finalUrl } = await fetchWithSafeRedirects(rawUrl, {
        method: req.method,
        body: bodyPayload,
        contentType: req.headers['content-type'],
        accept: req.headers.accept || 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        timeoutMs: 25000,
      });

      const contentType = response.headers.get('content-type') || 'application/octet-stream';
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Proxied-URL', finalUrl);

      if (contentType.toLowerCase().includes('text/html')) {
        const html = await response.text();
        const rewritten = injectProxyBridge(html, finalUrl);
        res.status(response.status);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(rewritten);
        return;
      }

      if (contentType.toLowerCase().includes('text/css')) {
        const css = await response.text();
        const rewrittenCss = rewriteCssUrls(css, finalUrl);
        res.status(response.status);
        res.setHeader('Content-Type', 'text/css; charset=utf-8');
        res.send(rewrittenCss);
        return;
      }

      const buffer = Buffer.from(await response.arrayBuffer());
      res.status(response.status);
      res.setHeader('Content-Type', contentType);
      res.send(buffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Proxy request failed.';
      res.status(502).setHeader('Content-Type', 'text/html; charset=utf-8').send(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Proxy Connection Error</title>
    <style>
      body { font-family: system-ui, sans-serif; background: #111827; color: #f3f4f6; margin: 0; padding: 32px; }
      .box { max-width: 560px; margin: 40px auto; background: #1f2937; border: 1px solid #374151; border-radius: 10px; padding: 24px; }
      h1 { margin: 0 0 8px; font-size: 18px; }
      p { margin: 0; color: #9ca3af; font-size: 14px; line-height: 1.5; }
    </style>
  </head>
  <body>
    <div class="box">
      <h1>Unable to load proxied page</h1>
      <p>${escapeHtmlAttr(message)}</p>
    </div>
  </body>
</html>`);
    }
  });

  // GitHub Raw HTML5 Game Proxy (Express 4 wildcard `/*` -> req.params[0])
  app.get('/api/gh-game/:owner/:repo/:branch/*', async (req, res) => {
    const { owner, repo, branch } = req.params;
    const pathParam = req.params[0] || '';
    const safeIdent = /^[A-Za-z0-9_.-]+$/;

    if (!safeIdent.test(owner) || !safeIdent.test(repo) || !safeIdent.test(branch)) {
      res.status(400).send('Invalid repository identifier.');
      return;
    }

    let cleanedPath = String(pathParam).replace(/^\/+/, '');
    if (!cleanedPath || cleanedPath.endsWith('/')) {
      cleanedPath = `${cleanedPath}index.html`;
    }
    if (cleanedPath.includes('..') || cleanedPath.includes('\\') || cleanedPath.includes('\0')) {
      res.status(400).send('Invalid file path.');
      return;
    }

    const encodedPath = cleanedPath
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    const targetUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${encodedPath}`;

    try {
      const upstream = await fetch(targetUrl, {
        headers: { 'User-Agent': 'RetroVaultArcade/1.0' },
      });

      if (!upstream.ok) {
        res.status(upstream.status).send(`Upstream returned ${upstream.status}`);
        return;
      }

      const ext = path.extname(cleanedPath).toLowerCase();
      const mime = MIME_TYPES[ext] || upstream.headers.get('content-type') || 'application/octet-stream';
      res.setHeader('Content-Type', mime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=1800');

      if (ext === '.html' || ext === '.htm') {
        let html = await upstream.text();
        const dirParts = cleanedPath.split('/').slice(0, -1).map((seg) => encodeURIComponent(seg));
        const basePath = `/api/gh-game/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${dirParts.length ? `${dirParts.join('/')}/` : ''}`;
        html = html.replace(
          /<base\s+href=["']https?:\/\/(?:cdn\.jsdelivr\.net\/gh|rawcdn\.githack\.com)\/genizy\/[^"']*["'][^>]*>/gi,
          `<base href="${basePath}">`
        );
        res.send(html);
        return;
      }

      const buffer = Buffer.from(await upstream.arrayBuffer());
      res.send(buffer);
    } catch {
      res.status(502).send('Failed to fetch GitHub game asset.');
    }
  });

  // CORS-safe ROM & cover image proxy for EmulatorJS and Switch .nro downloads
  app.get('/api/rom-proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const forceDownload = req.query.download === '1' || req.query.download === 'true';
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing url query parameter.' });
      return;
    }

    try {
      const { response, finalUrl } = await fetchWithSafeRedirects(rawUrl, {
        romAllowlist: true,
        timeoutMs: 45000,
      });

      if (!response.ok) {
        res.status(response.status).json({ error: `Archive returned status ${response.status}` });
        return;
      }

      const pathname = new URL(finalUrl).pathname;
      const ext = path.extname(pathname.toLowerCase());
      const mime = MIME_TYPES[ext] || 'application/octet-stream';

      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Type', mime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      if (forceDownload) {
        const rawBase = path.basename(pathname) || 'retrovault-rom.bin';
        const safeName = rawBase.replace(/[^A-Za-z0-9._-]/g, '_');
        res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      }

      const buffer = Buffer.from(await response.arrayBuffer());
      res.send(buffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch ROM.';
      res.status(502).json({ error: message });
    }
  });

  // Fetch legal IPS/BPS ROM hack patches (including extracting .ips/.bps from GitHub release .zip bundles)
  app.get('/api/rom-patch', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const wantedEntry = typeof req.query.entry === 'string' ? req.query.entry.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing url query parameter.' });
      return;
    }

    function extractPatchEntryFromZip(zipBuf, hint) {
      // Locate End of Central Directory (0x06054b50)
      let eocdOffset = -1;
      const minStart = Math.max(0, zipBuf.length - 65557);
      for (let i = zipBuf.length - 22; i >= minStart; i -= 1) {
        if (zipBuf.readUInt32LE(i) === 0x06054b50) {
          eocdOffset = i;
          break;
        }
      }
      if (eocdOffset === -1) {
        throw new Error('Invalid ZIP archive.');
      }

      const cdSize = zipBuf.readUInt32LE(eocdOffset + 12);
      const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
      let cursor = cdOffset;
      const candidates = [];

      while (cursor + 46 <= cdOffset + cdSize && cursor + 46 <= zipBuf.length) {
        if (zipBuf.readUInt32LE(cursor) !== 0x02014b50) break;
        const method = zipBuf.readUInt16LE(cursor + 10);
        const compSize = zipBuf.readUInt32LE(cursor + 20);
        const nameLen = zipBuf.readUInt16LE(cursor + 28);
        const extraLen = zipBuf.readUInt16LE(cursor + 30);
        const commentLen = zipBuf.readUInt16LE(cursor + 32);
        const localOffset = zipBuf.readUInt32LE(cursor + 42);
        const entryName = zipBuf.slice(cursor + 46, cursor + 46 + nameLen).toString('utf8');
        cursor += 46 + nameLen + extraLen + commentLen;

        if (/\.(bps|ips)$/i.test(entryName)) {
          candidates.push({ entryName, method, compSize, localOffset });
        }
      }

      if (candidates.length === 0) {
        throw new Error('No .bps or .ips patch file found inside archive.');
      }

      const selected =
        (hint &&
          candidates.find(
            (c) => c.entryName === hint || c.entryName.toLowerCase().includes(hint.toLowerCase())
          )) ||
        candidates[0];

      if (zipBuf.readUInt32LE(selected.localOffset) !== 0x04034b50) {
        throw new Error('Corrupt ZIP local header.');
      }
      const lNameLen = zipBuf.readUInt16LE(selected.localOffset + 26);
      const lExtraLen = zipBuf.readUInt16LE(selected.localOffset + 28);
      const dataStart = selected.localOffset + 30 + lNameLen + lExtraLen;
      const compressed = zipBuf.subarray(dataStart, dataStart + selected.compSize);

      let extracted;
      if (selected.method === 0) {
        extracted = Buffer.from(compressed);
      } else if (selected.method === 8) {
        extracted = zlib.inflateRawSync(compressed);
      } else {
        throw new Error(`Unsupported ZIP compression method ${selected.method}.`);
      }

      return { filename: path.basename(selected.entryName), buffer: extracted };
    }

    try {
      const { response, finalUrl } = await fetchWithSafeRedirects(rawUrl, {
        romAllowlist: true,
        timeoutMs: 45000,
      });

      if (!response.ok) {
        res.status(response.status).json({ error: `Patch host returned status ${response.status}` });
        return;
      }

      const rawBuffer = Buffer.from(await response.arrayBuffer());
      const pathname = new URL(finalUrl).pathname.toLowerCase();
      let patchFilename = path.basename(pathname) || 'patch.bps';
      let outBuffer = rawBuffer;

      if (pathname.endsWith('.zip') || (rawBuffer.length >= 4 && rawBuffer.readUInt32LE(0) === 0x04034b50)) {
        const extracted = extractPatchEntryFromZip(rawBuffer, wantedEntry);
        patchFilename = extracted.filename;
        outBuffer = extracted.buffer;
      }

      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('X-Patch-Filename', patchFilename.replace(/[^A-Za-z0-9._-]/g, '_'));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(outBuffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch ROM patch.';
      res.status(502).json({ error: message });
    }
  });

  // Inspect Nintendo Switch .nro (NRO0/ASET/NACP + embedded icon) or .zip package via safe Range/HEAD requests
  app.get('/api/switch-inspect', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing url query parameter.' });
      return;
    }

    async function fetchRange(targetUrl, start, end) {
      const parsed = await validateExternalUrl(targetUrl, { romAllowlist: true });
      let currentUrl = parsed;
      for (let hop = 0; hop <= 5; hop += 1) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);
        let r;
        try {
          r = await fetch(currentUrl.href, {
            method: 'GET',
            redirect: 'manual',
            signal: controller.signal,
            headers: {
              'User-Agent': 'RetroVaultArcade/1.0',
              Range: `bytes=${start}-${end}`,
            },
          });
        } finally {
          clearTimeout(timeout);
        }
        if (r.status >= 300 && r.status < 400) {
          const loc = r.headers.get('location');
          if (!loc) break;
          currentUrl = await validateExternalUrl(new URL(loc, currentUrl).href, { romAllowlist: true });
          continue;
        }
        return { response: r, finalUrl: currentUrl.href };
      }
      throw new Error('Too many redirects.');
    }

    try {
      const lowerPath = new URL(rawUrl).pathname.toLowerCase();
      if (!lowerPath.endsWith('.nro')) {
        const { response, finalUrl } = await fetchWithSafeRedirects(rawUrl, {
          method: 'HEAD',
          romAllowlist: true,
          timeoutMs: 15000,
        });
        const totalBytes = Number(response.headers.get('content-length') || 0);
        res.json({
          ok: response.ok,
          format: lowerPath.endsWith('.zip') ? 'Nintendo Switch Release Archive (.zip)' : 'Switch Binary Package',
          finalUrl,
          totalBytes,
        });
        return;
      }

      const head = await fetchRange(rawUrl, 0, 63);
      if (!head.response.ok) {
        res.status(head.response.status).json({ error: `Upstream returned ${head.response.status}` });
        return;
      }
      const rangeHeader = head.response.headers.get('content-range') || '';
      const totalMatch = rangeHeader.match(/\/(\d+)$/);
      const totalBytes = totalMatch ? Number(totalMatch[1]) : 0;
      const headBuf = Buffer.from(await head.response.arrayBuffer());
      if (headBuf.length < 0x20) {
        res.json({ ok: true, format: 'Switch Binary', totalBytes, finalUrl: head.finalUrl });
        return;
      }

      const magic = headBuf.subarray(0x10, 0x14).toString('ascii');
      const nroSize = headBuf.readUInt32LE(0x18);
      if (magic !== 'NRO0' || !nroSize || (totalBytes && nroSize >= totalBytes)) {
        res.json({
          ok: true,
          format: magic === 'NRO0' ? 'NRO0 Switch Homebrew' : 'Switch Binary',
          magic,
          nroSize,
          totalBytes,
          finalUrl: head.finalUrl,
        });
        return;
      }

      const asetRes = await fetchRange(head.finalUrl, nroSize, nroSize + 55);
      const asetBuf = Buffer.from(await asetRes.response.arrayBuffer());
      const aMagic = asetBuf.length >= 4 ? asetBuf.subarray(0, 4).toString('ascii') : '';
      if (aMagic !== 'ASET' || asetBuf.length < 40) {
        res.json({
          ok: true,
          format: 'NRO0 Switch Homebrew',
          magic,
          nroSize,
          totalBytes,
          finalUrl: head.finalUrl,
        });
        return;
      }

      const iconOffset = Number(asetBuf.readBigUInt64LE(0x08));
      const iconSize = Number(asetBuf.readBigUInt64LE(0x10));
      const nacpOffset = Number(asetBuf.readBigUInt64LE(0x18));
      const nacpSize = Number(asetBuf.readBigUInt64LE(0x20));

      let title = '';
      let author = '';
      let version = '';
      if (nacpSize >= 0x3070 && nacpSize <= 0x10000) {
        const nacpRes = await fetchRange(
          head.finalUrl,
          nroSize + nacpOffset,
          nroSize + nacpOffset + 0x307f
        );
        const nacpBuf = Buffer.from(await nacpRes.response.arrayBuffer());
        if (nacpBuf.length >= 0x3070) {
          title = nacpBuf.subarray(0, 512).toString('utf8').replace(/\0.*$/, '').trim();
          author = nacpBuf.subarray(512, 768).toString('utf8').replace(/\0.*$/, '').trim();
          version = nacpBuf.subarray(0x3060, 0x3070).toString('utf8').replace(/\0.*$/, '').trim();
        }
      }

      let iconDataUrl = '';
      if (iconSize > 0 && iconSize <= 262144) {
        const iconRes = await fetchRange(
          head.finalUrl,
          nroSize + iconOffset,
          nroSize + iconOffset + iconSize - 1
        );
        const iconBuf = Buffer.from(await iconRes.response.arrayBuffer());
        if (iconBuf.length > 0) {
          iconDataUrl = `data:image/jpeg;base64,${iconBuf.toString('base64')}`;
        }
      }

      res.json({
        ok: true,
        format: 'NRO0 Switch Homebrew (Horizon OS ARM64)',
        magic,
        nroSize,
        totalBytes,
        title,
        author,
        version,
        iconDataUrl,
        finalUrl: head.finalUrl,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to inspect Switch package.';
      res.status(502).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err, _req, res, next) => {
    if (err instanceof URIError) {
      res.status(400).send('Malformed request URL.');
      return;
    }
    next(err);
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RetroVault Arcade running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
