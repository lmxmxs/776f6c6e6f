/**
 * Fraktal Analytics — server-side API handler (SSR only).
 *
 * Privacy-focused: dzienny skrot goscia HMAC-SHA256 z losowa sola (./visitor.ts), no cookies, no PII.
 * Ludzie: odslona = wpis serwerowy (kind 'view'); przegladarka dosyla potwierdzenie (kind 'confirm'),
 * ktore nie jest druga odslona. DNT i Sec-GPC = brak jakiegokolwiek zapisu. Nasze narzedzia = typ 'own'.
 * Bot-aware: classifies AI bots, search bots, scrapers — tracks them all.
 * Stores JSONL logs: one file per day.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import type { AnalyticsEntry, AnalyticsConfig } from '../types/index';
import { classifyVisitor, isOwnReferrer } from '../types/index';
import { clientIp, visitorHash as hashVisitor } from './visitor';

// --- Limity wejscia (kolektor jest publiczny: zapis kontrolowany przez atakujacego musi byc ograniczony) ---
export const MAX_BODY_BYTES = 2048;
export const MAX_PATH = 512;
export const MAX_REFERRER = 512;
export const MAX_SCREEN = 20;
const SCREEN_RE = /^\d{1,5}x\d{1,5}$/;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_BEACON = 30;       // zapisow na minute na odwiedzajacego (hash dzienny) dla beaconow
const RATE_MAX_SERVER = 120;      // dla logowania serwerowego (boty skanujace)
const RATE_MAX_KEYS = 5000;
const rate = new Map<string, { t: number; n: number }>();

/** true = wolno zapisac; false = limit na minute przekroczony (wpis pomijamy). Pamiec ograniczona do RATE_MAX_KEYS. */
export function rateAllow(key: string, max: number, now: number = Date.now()): boolean {
  if (rate.size > RATE_MAX_KEYS) rate.clear();
  const r = rate.get(key);
  if (!r || now - r.t >= RATE_WINDOW_MS) {
    rate.set(key, { t: now, n: 1 });
    return true;
  }
  r.n += 1;
  return r.n <= max;
}

export function _resetRateForTests(): void {
  rate.clear();
}

const CTRL_RE = new RegExp('[\u0000-\u001f\u007f-\u009f\u2028\u2029]', 'g');

/** Pola z beacona (kontrolowane przez klienta) -> bezpieczne, krotkie wartosci. Zle formaty dostaja wartosc domyslna. */
export function sanitizeFields(body: Record<string, unknown>): { path: string; referrer: string; screen: string } {
  const p = typeof body.path === 'string' ? body.path.replace(CTRL_RE, '').slice(0, MAX_PATH) : '/';
  const ref = typeof body.referrer === 'string' ? body.referrer.replace(CTRL_RE, '').slice(0, MAX_REFERRER) : '';
  const scr = typeof body.screen === 'string' ? body.screen.slice(0, MAX_SCREEN) : '';
  return { path: p.startsWith('/') ? p : '/', referrer: ref, screen: SCREEN_RE.test(scr) ? scr : '' };
}

/** Czyta body z twardym limitem bajtow (Content-Length i przerwanie strumienia). null = za duze. */
export async function readBodyLimited(request: Request, max: number = MAX_BODY_BYTES): Promise<string | null> {
  const cl = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(cl) && cl > max) return null;
  const reader = request.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      try { await reader.cancel(); } catch { /* strumien i tak zamykamy */ }
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf-8');
}

export async function handleTrackRequest(
  request: Request,
  clientAddress: string,
  config: AnalyticsConfig
): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  // CORS for cross-origin beacons (e.g. static sites sending to SSR collector)
  if (config.corsOrigins?.length) {
    const origin = request.headers.get('origin') || '';
    if (config.corsOrigins.includes(origin) || config.corsOrigins.includes('*')) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
      headers['Access-Control-Allow-Headers'] = 'Content-Type';
      // Przegladarka pyta wstepnie (OPTIONS) raz na dobe, a nie przed kazda odslona.
      headers['Access-Control-Max-Age'] = '86400';
      headers['Vary'] = 'Origin';
    }
  }

  // Handle preflight
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers });
  }

  // Sprzeciw (DNT albo Sec-GPC) dotyczy ludzi: nic nie zapisujemy. Boty tych naglowkow nie wysylaja.
  const dnt = request.headers.get('dnt');
  const gpc = request.headers.get('sec-gpc');
  const userAgent = request.headers.get('user-agent') || 'unknown';
  const cls = classifyVisitor(userAgent);
  let visitorType = cls.type;
  let botName = cls.botName;
  const isBot = visitorType !== 'human' && visitorType !== 'unknown';

  if (!isBot && (dnt === '1' || gpc === '1')) {
    return new Response(JSON.stringify({ status: 'ok', tracked: false, reason: dnt === '1' ? 'dnt' : 'gpc' }), {
      status: 200,
      headers,
    });
  }

  try {
    let body: Record<string, unknown> = {};
    try {
      const text = await readBodyLimited(request);
      if (text === null) {
        return new Response(JSON.stringify({ error: 'payload_too_large' }), { status: 413, headers });
      }
      const parsed = text ? JSON.parse(text) : {};
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
    } catch {
      // ignore parse errors (some beacon types send empty body)
    }

    const logDir = path.join(config.dataDir || path.join(process.cwd(), 'data'), 'analytics');
    const visitorHash = await hashVisitor(path.dirname(logDir), clientIp(request, clientAddress), userAgent);

    if (!rateAllow('b:' + visitorHash, RATE_MAX_BEACON)) {
      return new Response(JSON.stringify({ error: 'rate_limited' }), { status: 429, headers });
    }
    const f = sanitizeFields(body);
    // Ruch na stronie (kind 'act'): sama flaga dla goscia i sciezki, bez ekranu i zrodla. Nie jest odslona.
    // Boty i przegladarki sterowane automatem jej nie dostaja (dla nich nic nie dowodzi).
    if (body.act === 1 || body.act === true) {
      if (isBot || body.wd === 1 || body.wd === true) {
        return new Response(JSON.stringify({ status: 'ok', tracked: false, reason: 'act_bot' }), { status: 200, headers });
      }
      const act: AnalyticsEntry = {
        site_id: config.siteId,
        path: f.path,
        referrer: '',
        screen: '',
        visitor_id: visitorHash,
        visitor_type: visitorType,
        bot_name: botName,
        user_agent: userAgent.substring(0, 200),
        timestamp: new Date().toISOString(),
        kind: 'act',
      };
      await fs.mkdir(logDir, { recursive: true });
      await fs.appendFile(path.join(logDir, `logs_${act.timestamp.split('T')[0]}.jsonl`), JSON.stringify(act) + '\n');
      return new Response(JSON.stringify({ status: 'ok', tracked: true, kind: 'act' }), { status: 200, headers });
    }
    // Czlowiek: odslone zapisuje serwer (logServerSideVisit). Tu zapisujemy tylko potwierdzenie z przegladarki
    // (kind 'confirm'), ktorego dowodem jest rozmiar ekranu odczytany przez JS. Bez dowodu nie ma czego zapisac.
    // Bez cookies i bez pamieci przegladarki; identyfikator to dzienny skrot liczony na serwerze.
    if (!isBot && !f.screen) {
      return new Response(JSON.stringify({ status: 'ok', tracked: false, reason: 'no_proof' }), { status: 200, headers });
    }
    if (!isBot && (body.wd === 1 || body.wd === true)) {
      // przegladarka sterowana automatem (navigator.webdriver): nie czlowiek
      visitorType = 'scraper';
      botName = 'webdriver';
    }
    if (isOwnReferrer(f.referrer) && visitorType !== 'own') {
      visitorType = 'own';
      botName = botName || 'local_preview';
    }
    const entry: AnalyticsEntry = {
      site_id: config.siteId,
      path: f.path,
      referrer: f.referrer,
      screen: f.screen,
      visitor_id: visitorHash,
      visitor_type: visitorType,
      bot_name: botName,
      user_agent: userAgent.substring(0, 200),
      timestamp: new Date().toISOString(),
      kind: f.screen ? 'confirm' : 'view',
    };

    const dateStr = new Date().toISOString().split('T')[0];
    const logFile = path.join(logDir, `logs_${dateStr}.jsonl`);

    await fs.mkdir(logDir, { recursive: true });
    await fs.appendFile(logFile, JSON.stringify(entry) + '\n');

    return new Response(JSON.stringify({ status: 'ok', tracked: true, visitor_type: visitorType }), {
      status: 200,
      headers,
    });
  } catch (error) {
    console.error('[Fraktal Analytics] Write error:', error);
    return new Response(JSON.stringify({ error: 'internal_error' }), {
      status: 500,
      headers,
    });
  }
}

/**
 * Server-side log from raw request (for tracking bot crawls that don't execute JS).
 * Call this from middleware or SSR page rendering to capture bot visits.
 */
export async function logServerSideVisit(
  request: Request,
  clientAddress: string,
  config: AnalyticsConfig
): Promise<void> {
  const userAgent = request.headers.get('user-agent') || 'unknown';
  const cls = classifyVisitor(userAgent);
  let visitorType = cls.type;
  let botName = cls.botName;
  const referer = (request.headers.get('referer') || '').replace(CTRL_RE, '').slice(0, MAX_REFERRER);
  if (isOwnReferrer(referer) && visitorType !== 'own') {
    visitorType = 'own';
    botName = botName || 'local_preview';
  }

  // Boty zawsze. Ludzie tez po stronie serwera (nie zalezy od JS, adblocka ani GPC w przegladarce):
  // tylko nawigacja HTML (GET), bez DNT/Sec-GPC, bez prefetch. Bez cookies, hash z dziennej soli.
  if (visitorType === 'human' || visitorType === 'unknown') {
    const h = request.headers;
    const isPage = request.method === 'GET' && (h.get('accept') || '').includes('text/html');
    const optOut = h.get('dnt') === '1' || h.get('sec-gpc') === '1';
    const prefetch = (h.get('purpose') || h.get('sec-purpose') || '').includes('prefetch');
    if (!isPage || optOut || prefetch) return;
  }

  const logDir = path.join(config.dataDir || path.join(process.cwd(), 'data'), 'analytics');
  const visitorHash = await hashVisitor(path.dirname(logDir), clientIp(request, clientAddress), userAgent);

  if (!rateAllow('s:' + visitorHash, RATE_MAX_SERVER)) return;
  const url = new URL(request.url);
  const entry: AnalyticsEntry = {
    site_id: config.siteId,
    path: url.pathname.replace(CTRL_RE, '').slice(0, MAX_PATH),
    referrer: referer,
    screen: '',
    visitor_id: visitorHash,
    visitor_type: visitorType,
    bot_name: botName,
    user_agent: userAgent.substring(0, 200),
    timestamp: new Date().toISOString(),
    kind: 'view',
  };

  const dateStr = new Date().toISOString().split('T')[0];
  const logFile = path.join(logDir, `logs_${dateStr}.jsonl`);

  try {
    await fs.mkdir(logDir, { recursive: true });
    await fs.appendFile(logFile, JSON.stringify(entry) + '\n');
  } catch (error) {
    console.error('[Fraktal Analytics] Server-side log error:', error);
  }
}
