// Kitchen Book link reader: a Vercel serverless function.
//
//   GET /api/import?url=<recipe page or TikTok link>  → recipe JSON
//   GET /api/import?image=<image url>                 → the image bytes (so the app can resize it)
//
// It only reads public web pages. It never logs in anywhere, stores nothing, and
// refuses private/internal network addresses.
'use strict';
const dns = require('dns').promises;
const net = require('net');

const MAX_HTML = 3 * 1024 * 1024;
const MAX_IMG = 4 * 1024 * 1024;
const TIMEOUT_MS = 8000;
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

const httpErr = (status, message) => Object.assign(new Error(message), { status });

/* ---------------- safe fetching ---------------- */
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const x = ip.toLowerCase();
  if (x.startsWith('::ffff:')) return isPrivateIp(x.slice(7));
  return x === '::1' || x === '::' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe80');
}
async function assertPublic(u) {
  if (!/^https?:$/.test(u.protocol)) throw httpErr(400, 'Only web links (http/https) can be read');
  if (u.username || u.password) throw httpErr(400, 'That link isn’t allowed');
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host === 'localhost' || /\.(local|internal|localhost)$/.test(host)) throw httpErr(400, 'That address isn’t allowed');
  let addrs;
  if (net.isIP(host)) addrs = [{ address: host }];
  else {
    try { addrs = await dns.lookup(host, { all: true }); }
    catch { throw httpErr(400, 'Couldn’t find that website'); }
  }
  if (!addrs.length || addrs.some(a => isPrivateIp(a.address))) throw httpErr(400, 'That address isn’t allowed');
}
async function readCapped(res, max) {
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks = []; let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > max) { reader.cancel().catch(() => {}); throw httpErr(413, 'That page is too large to read'); }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}
/** Fetch a public URL, re-checking every redirect hop. */
async function safeFetch(url, { accept = '*/*', max = MAX_HTML, resolveOnly = false } = {}) {
  let u = new URL(url);
  for (let hop = 0; hop < 6; hop++) {
    await assertPublic(u);
    const res = await fetch(u, {
      redirect: 'manual',
      headers: { 'user-agent': UA, accept, 'accept-language': 'en-US,en;q=0.9' },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    const loc = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && loc) { res.body?.cancel().catch(() => {}); u = new URL(loc, u); continue; }
    if (resolveOnly) { res.body?.cancel().catch(() => {}); return { url: u.href }; }
    if (!res.ok) {
      res.body?.cancel().catch(() => {});
      if (res.status === 401 || res.status === 403 || res.status === 429) throw httpErr(502, 'That website blocks automatic reading — paste the recipe text instead');
      if (res.status === 404) throw httpErr(404, 'That page wasn’t found');
      throw httpErr(502, `The website answered with an error (${res.status})`);
    }
    return { url: u.href, type: res.headers.get('content-type') || '', buf: await readCapped(res, max) };
  }
  throw httpErr(502, 'Too many redirects');
}

/* ---------------- text helpers ---------------- */
const ENT = { amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' ', frac12:'½', frac14:'¼', frac34:'¾', frac13:'⅓', frac23:'⅔', frac18:'⅛',
  deg:'°', ndash:'–', mdash:'—', rsquo:'’', lsquo:'‘', ldquo:'“', rdquo:'”', hellip:'…', times:'×', bull:'•', middot:'·',
  eacute:'é', egrave:'è', ecirc:'ê', aacute:'á', agrave:'à', iacute:'í', oacute:'ó', uacute:'ú', ntilde:'ñ', uuml:'ü', ouml:'ö', auml:'ä', ccedil:'ç',
  reg:'®', copy:'©', trade:'™', laquo:'«', raquo:'»' };
const decodeOnce = s => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e) => {
  if (e[0] === '#') {
    const c = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    try { return String.fromCodePoint(c); } catch { return m; }
  }
  return ENT[e.toLowerCase()] ?? m;
});
const decode = s => decodeOnce(decodeOnce(s)); // JSON-LD is often double-encoded (&amp;#8217;)
const clean = s => decode(String(s ?? '')
  .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|div|h\d)>/gi, '\n').replace(/<[^>]+>/g, ''))
  .replace(/<[^>]+>/g, '')
  .replace(/[ \t ]+/g, ' ').replace(/ *\n\s*/g, '\n').trim();
function meta(html, key) {
  const k = key.replace(/[:.]/g, m => '\\' + m);
  const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*?content=["']([^"']*)["']`, 'i'))
    || html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*?(?:property|name)=["']${k}["']`, 'i'));
  return m ? clean(m[1]) : '';
}
const abs = (u, base) => { try { return u ? new URL(u, base).href : ''; } catch { return ''; } };

/* ---------------- recipe extraction ---------------- */
function isoMinutes(v) {
  if (!v) return null;
  const m = String(v).match(/P(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+)S)?)?/i);
  if (!m || m[0].length < 2) return null;
  const t = (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) + Math.round((+m[4] || 0) / 60);
  return t > 0 ? Math.round(t) : null;
}
function firstNumber(y) {
  for (const x of [].concat(y ?? [])) { const m = String(x).match(/\d+(?:\.\d+)?/); if (m) return +m[0]; }
  return null;
}
function imageOf(img, base) {
  for (const x of [].concat(img ?? [])) {
    const u = typeof x === 'string' ? x : (x && (x.url || x.contentUrl || x['@id']));
    const a = abs(typeof u === 'string' ? u : '', base);
    if (a) return a;
  }
  return '';
}
function flattenSteps(x) {
  if (!x) return [];
  if (typeof x === 'string') return clean(x).split('\n').map(s => s.trim()).filter(Boolean);
  if (Array.isArray(x)) return x.flatMap(flattenSteps);
  if (typeof x === 'object') {
    if (x.itemListElement) return flattenSteps(x.itemListElement);
    if (x.text) return flattenSteps(x.text);
    if (x.name) return flattenSteps(x.name);
  }
  return [];
}
function findRecipe(node, depth = 0) {
  if (!node || depth > 8) return null;
  if (Array.isArray(node)) { for (const n of node) { const r = findRecipe(n, depth + 1); if (r) return r; } return null; }
  if (typeof node !== 'object') return null;
  if ([].concat(node['@type'] || []).some(t => String(t).toLowerCase() === 'recipe')) return node;
  for (const [k, v] of Object.entries(node)) {
    if (k === '@context' || !v || typeof v !== 'object') continue;
    const r = findRecipe(v, depth + 1); if (r) return r;
  }
  return null;
}
function fromJsonLd(html, pageUrl) {
  const blocks = [...html.matchAll(/<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1].trim());
  for (const b of blocks) {
    let data;
    try { data = JSON.parse(b); }
    catch { try { data = JSON.parse(b.replace(/[\n\r\t]+/g, ' ')); } catch { continue; } }
    const r = findRecipe(data);
    if (!r) continue;
    const ingredients = [].concat(r.recipeIngredient || r.ingredients || []).map(clean).filter(Boolean);
    const steps = flattenSteps(r.recipeInstructions).filter((s, i, a) => s !== a[i - 1]);
    if (!ingredients.length && !steps.length) continue;
    return {
      kind: 'recipe',
      title: clean(r.name || r.headline),
      prepMin: isoMinutes(r.prepTime), cookMin: isoMinutes(r.cookTime), totalMin: isoMinutes(r.totalTime),
      servings: firstNumber(r.recipeYield),
      ingredients, steps,
      image: imageOf(r.image, pageUrl),
      keywords: [].concat(r.keywords || []).join(',').split(',').map(s => clean(s)).filter(Boolean).slice(0, 20),
      cuisine: [].concat(r.recipeCuisine || []).map(s => clean(s)).filter(Boolean),
      category: [].concat(r.recipeCategory || []).map(s => clean(s)).filter(Boolean)
    };
  }
  return null;
}
function fromMicrodata(html, pageUrl) {
  const grab = prop => [...html.matchAll(new RegExp(`<(\\w+)[^>]*itemprop=["']${prop}["'][^>]*>([\\s\\S]*?)<\\/\\1>`, 'gi'))].map(m => clean(m[2])).filter(Boolean);
  const ingredients = grab('recipeIngredient').concat(grab('ingredients'));
  if (ingredients.length < 2) return null;
  return {
    kind: 'recipe', title: meta(html, 'og:title') || clean((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]),
    prepMin: null, cookMin: null, totalMin: null, servings: null,
    ingredients, steps: grab('recipeInstructions').flatMap(s => s.split('\n')).filter(Boolean),
    image: abs(meta(html, 'og:image'), pageUrl), keywords: [], cuisine: [], category: []
  };
}
function pageText(html) {
  let h = html.replace(/<(script|style|noscript|svg|header|footer|nav|form|iframe|aside|button)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  h = h.replace(/<li[^>]*>/gi, '\n- ').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h\d|li|tr|section|article|ul|ol)>/gi, '\n');
  return decode(h.replace(/<[^>]+>/g, ' ')).replace(/[ \t ]+/g, ' ').split('\n').map(s => s.trim()).filter(Boolean).join('\n');
}
function fromText(html, pageUrl) {
  const title = meta(html, 'og:title') || clean((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]);
  const text = pageText(html);
  const i = text.search(/^(ingredients?|what you(?:'|’)?ll need)\b/im);
  const body = i >= 0 ? text.slice(i, i + 8000) : meta(html, 'og:description') || meta(html, 'description');
  return { kind: 'text', title, text: [title, body].filter(Boolean).join('\n'), image: abs(meta(html, 'og:image'), pageUrl), found: i >= 0 };
}
function extract(html, pageUrl) {
  const out = fromJsonLd(html, pageUrl) || fromMicrodata(html, pageUrl) || fromText(html, pageUrl);
  if (!out.image) out.image = abs(meta(html, 'og:image'), pageUrl);
  return out;
}

/* ---------------- TikTok ---------------- */
const TT_ID = /(?:\/(?:video|photo|v)\/|[?&](?:share_item_id|item_id)=)(\d{6,})/;
const TT_FULL = /https?:\\?\/\\?\/(?:www\.|m\.)?tiktok\.com\\?\/@[\w.-]+\\?\/(?:video|photo)\\?\/\d+/;
/** Find the post's caption inside a TikTok page (embedded app data first, then meta tags). */
function ttCaptionFromHtml(html) {
  const blob = (id) => { const m = html.match(new RegExp(`<script[^>]*id=["']${id}["'][^>]*>([\\s\\S]*?)</script>`, 'i')); try { return m && JSON.parse(m[1]); } catch { return null; } };
  const found = [];
  const walk = (o, depth) => {
    if (!o || typeof o !== 'object' || depth > 9 || found.length) return;
    if (typeof o.desc === 'string' && o.desc.trim() && (o.id || o.author || o.video || o.imagePost)) { found.push(o.desc); return; }
    for (const v of Object.values(o)) walk(v, depth + 1);
  };
  for (const id of ['__UNIVERSAL_DATA_FOR_REHYDRATION__', 'SIGI_STATE', '__NEXT_DATA__']) { const j = blob(id); if (j) walk(j, 0); if (found.length) return found[0].trim(); }
  const d = meta(html, 'og:description') || meta(html, 'description') || meta(html, 'twitter:description');
  if (!d) return '';
  const q = d.match(/[“"]([\s\S]{8,})[”"]/); // “12K likes, 40 comments. TikTok video from X: "caption"”
  return decode(q ? q[1] : d).trim();
}
async function tiktok(u) {
  const t0 = Date.now(), tried = [];
  const timeLeft = () => Date.now() - t0 < 7000;
  let full = u.href, html = '';
  if (!TT_ID.test(full)) { // short links: www.tiktok.com/t/…, vm.tiktok.com/…, vt.tiktok.com/…
    try { const pg = await safeFetch(u.href, { accept: 'text/html,*/*;q=0.8' }); full = pg.url; html = pg.buf.toString('utf8'); }
    catch (e) { tried.push('open link: ' + e.message); }
    if (!TT_ID.test(full)) {
      const m = html.match(TT_FULL) || html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)/i);
      if (m) full = (m[1] || m[0]).replace(/\\\//g, '/');
    }
  }
  const id = (full.match(TT_ID) || [])[1];
  const user = (full.match(/tiktok\.com\/(@[^/?#]+)/) || [])[1];
  const kind = /\/photo\//.test(full) ? 'photo' : 'video';
  const canonical = id && user ? `https://www.tiktok.com/${user}/${kind}/${id}` : full.split('?')[0];
  tried.push('resolved to ' + canonical);
  const cands = [...new Set([canonical, id && user ? `https://www.tiktok.com/${user}/${kind === 'photo' ? 'video' : 'photo'}/${id}` : '', u.href].filter(Boolean))];
  let thumb = '', author = '';
  for (const c of cands) {
    if (!timeLeft()) break;
    try {
      const { buf } = await safeFetch('https://www.tiktok.com/oembed?url=' + encodeURIComponent(c), { accept: 'application/json', max: 512 * 1024 });
      const d = JSON.parse(buf.toString('utf8'));
      thumb ||= d.thumbnail_url || ''; author ||= d.author_name || '';
      if (d && typeof d.title === 'string' && d.title.trim()) return { kind: 'caption', text: decode(d.title), author: d.author_name || '', image: d.thumbnail_url || '', sourceUrl: canonical };
      tried.push('oembed ' + c.replace('https://www.tiktok.com', '') + ': empty');
    } catch (e) { tried.push('oembed ' + c.replace('https://www.tiktok.com', '') + ': ' + e.message); }
  }
  // Backup: read the caption from the post page itself.
  let text = html ? ttCaptionFromHtml(html) : '';
  if (!text && canonical !== u.href && timeLeft()) {
    try { const pg = await safeFetch(canonical, { accept: 'text/html,*/*;q=0.8' }); html = pg.buf.toString('utf8'); text = ttCaptionFromHtml(html); }
    catch (e) { tried.push('open post: ' + e.message); }
  }
  if (text) return { kind: 'caption', text, author, image: thumb || abs(meta(html, 'og:image'), canonical), sourceUrl: canonical };
  tried.push('page: no caption found');
  throw Object.assign(httpErr(404, 'Couldn’t get this TikTok’s caption — paste it instead'), { detail: tried.join(' · ') });
}

/* ---------------- handler ---------------- */
async function handler(req, res) {
  const send = (code, obj) => {
    res.statusCode = code;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', code === 200 ? 'public, max-age=0, s-maxage=86400' : 'no-store');
    res.end(JSON.stringify(obj));
  };
  if (req.method !== 'GET') return send(405, { error: 'Only GET is supported' });
  const q = new URL(req.url, 'http://localhost').searchParams;
  try {
    if (q.get('image')) {
      const { type, buf } = await safeFetch(q.get('image'), { accept: 'image/avif,image/webp,image/jpeg,image/png,image/*', max: MAX_IMG });
      if (!/^image\/(jpeg|jpg|png|webp|gif|avif)\b/i.test(type)) return send(415, { error: 'That isn’t a photo' });
      res.statusCode = 200;
      res.setHeader('content-type', type);
      res.setHeader('x-content-type-options', 'nosniff');
      res.setHeader('cache-control', 'public, max-age=86400, s-maxage=604800');
      return res.end(buf);
    }
    const raw = (q.get('url') || '').trim();
    if (!raw) return send(400, { error: 'Missing ?url=' });
    let u;
    try { u = new URL(raw); } catch { return send(400, { error: 'That doesn’t look like a link' }); }
    if (/(^|\.)tiktok\.com$/i.test(u.hostname)) return send(200, await tiktok(u));
    if (/(^|\.)instagram\.com$/i.test(u.hostname)) return send(422, { error: 'Instagram doesn’t allow apps to read posts — paste the caption instead' });
    const page = await safeFetch(u.href, { accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8' });
    if (!/html|xml/i.test(page.type)) return send(415, { error: 'That link isn’t a web page' });
    const out = extract(page.buf.toString('utf8'), page.url);
    out.sourceUrl = u.href;
    return send(200, out);
  } catch (e) {
    const timeout = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
    return send(e.status || (timeout ? 504 : 502), { error: e.status ? e.message : timeout ? 'The website took too long to answer' : 'Couldn’t read that link', ...(e.detail ? { detail: e.detail } : {}) });
  }
}
module.exports = handler;
module.exports._test = { tiktok, ttCaptionFromHtml, extract, isoMinutes, isPrivateIp, assertPublic, decode, clean };
