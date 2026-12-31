export type VisitorType = 'human' | 'ai_bot' | 'search_bot' | 'social_bot' | 'seo_bot' | 'scraper' | 'junk_bot' | 'own' | 'unknown';

/** view = odslona (zapis serwerowy albo przekazany bez dowodu z przegladarki);
 *  confirm = potwierdzenie z przegladarki (JS podal rozmiar ekranu). Nie jest druga odslona:
 *  czytnik paruje je z wpisem view tego samego goscia, dnia i sciezki.
 *  act = pierwszy ruch na stronie (dotyk, klik, klawisz). Sama flaga, bez ekranu i zrodla; nie jest odslona.
 *  Odroznia czlowieka od robota z przegladarka, ktory strone laduje, ale jej nie rusza. */
export type EntryKind = 'view' | 'confirm' | 'act';

export interface AnalyticsEntry {
  site_id: string;
  path: string;
  referrer: string;
  screen: string;
  visitor_id: string;
  visitor_type: VisitorType;
  bot_name: string;       // e.g. "GPTBot", "ClaudeBot", "Googlebot", "" for humans
  user_agent: string;     // raw UA (truncated to 200 chars)
  timestamp: string;
  kind?: EntryKind;       // brak pola = wpis sprzed 2026-12-27
}

export interface SiteStats {
  totalPageViews: number;
  uniqueVisitors: number;
  topPages: { path: string; views: number }[];
  topReferrers: { referrer: string; count: number }[];
  screenBreakdown: { screen: string; count: number }[];
  botBreakdown: { bot_name: string; visits: number; type: VisitorType }[];
  visitorTypes: { type: VisitorType; count: number }[];
  humanVisitors?: number;  // goscie z potwierdzeniem z przegladarki (nie boty, nie nasze narzedzia)
  humanViews?: number;
  period: { from: string; to: string };
}

export interface AnalyticsConfig {
  siteId: string;
  dataDir?: string;
  corsOrigins?: string[];
}

/** Nasze narzedzia przedstawiaja sie jako Fraktal<Nazwa>/<wersja> albo fraktal-<nazwa>/<wersja>
 *  (FraktalAudytStron/1.0, FraktalZrzut/1.0, fraktal-uptime/1, fraktal-audyt/1). */
const OWN_UA_RE = /\bfraktal[-_]?([a-z]+)\/\d/i;
/** Nazwa narzedzia pochodzi z User-Agent (kazdy moze wpisac cokolwiek), wiec w logu ma stala gorna dlugosc. */
export const MAX_OWN_NAME = 32;
/** Odslona wywolana z lokalnej kopii strony (podglad, zrzuty) to nasz ruch, nie gosc. */
const OWN_REFERRER_RE = /^https?:\/\/(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\]|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?(\/|$)/i;

export function isOwnReferrer(referrer: string): boolean {
  return OWN_REFERRER_RE.test(referrer || '');
}

/** Junk bots checked FIRST: security scanners, spam harvesters — no analytical value. */
const JUNK_BOT_SIGNATURES: [RegExp, string][] = [
  [/nikto/i, 'Nikto'],
  [/sqlmap/i, 'SQLMap'],
  [/nessus/i, 'Nessus'],
  [/acunetix/i, 'Acunetix'],
  [/masscan/i, 'Masscan'],
  [/zgrab/i, 'ZGrab'],
  [/nuclei/i, 'Nuclei'],
  [/dirbuster/i, 'DirBuster'],
  [/gobuster/i, 'GoBuster'],
  [/wfuzz/i, 'WFuzz'],
  [/burpsuite/i, 'BurpSuite'],
  [/semalt/i, 'Semalt'],
  [/harvest.*email|email.*harvest/i, 'EmailHarvester'],
];

/** Known bot patterns: [regex, bot_name, visitor_type] */
export const BOT_SIGNATURES: [RegExp, string, VisitorType][] = [
  // AI Assistants & LLM crawlers
  [/GPTBot/i, 'GPTBot', 'ai_bot'],
  [/ChatGPT-User/i, 'ChatGPT-User', 'ai_bot'],
  [/OAI-SearchBot/i, 'OAI-SearchBot', 'ai_bot'],
  [/ClaudeBot/i, 'ClaudeBot', 'ai_bot'],
  [/anthropic-ai/i, 'Anthropic', 'ai_bot'],
  [/Claude-Web/i, 'Claude-Web', 'ai_bot'],
  [/PerplexityBot/i, 'PerplexityBot', 'ai_bot'],
  [/Bytespider/i, 'Bytespider', 'ai_bot'],
  [/CCBot/i, 'CCBot', 'ai_bot'],
  [/Google-Extended/i, 'Gemini', 'ai_bot'],
  [/cohere-ai/i, 'Cohere', 'ai_bot'],
  [/YouBot/i, 'You.com', 'ai_bot'],
  [/AI2Bot/i, 'AI2Bot', 'ai_bot'],
  [/Diffbot/i, 'Diffbot', 'ai_bot'],
  [/Applebot.*extended/i, 'AppleAI', 'ai_bot'],
  [/Meta-ExternalAgent/i, 'MetaAI', 'ai_bot'],
  [/meta-externalfetcher/i, 'MetaAI', 'ai_bot'],
  [/facebookexternalhit/i, 'FacebookBot', 'ai_bot'],
  [/Amazonbot/i, 'Amazonbot', 'ai_bot'],
  [/iaskspider/i, 'iAsk', 'ai_bot'],
  [/Timpibot/i, 'Timpi', 'ai_bot'],
  [/Webzio-Extended/i, 'Webzio', 'ai_bot'],
  [/omgili/i, 'Omgili', 'ai_bot'],
  [/PetalBot/i, 'PetalBot', 'ai_bot'],

  // Search engine crawlers
  [/Googlebot/i, 'Googlebot', 'search_bot'],
  [/bingbot/i, 'Bingbot', 'search_bot'],
  [/Baiduspider/i, 'Baidu', 'search_bot'],
  [/YandexBot/i, 'Yandex', 'search_bot'],
  [/DuckDuckBot/i, 'DuckDuckGo', 'search_bot'],
  [/Sogou/i, 'Sogou', 'search_bot'],
  [/Applebot(?!.*extended)/i, 'Applebot', 'search_bot'],
  [/Slurp/i, 'Yahoo', 'search_bot'],
  [/SeznamBot/i, 'Seznam', 'search_bot'],
  [/Qwantify/i, 'Qwant', 'search_bot'],
  [/Brave/i, 'BraveSearch', 'search_bot'],

  // Social media crawlers
  [/Twitterbot/i, 'Twitterbot', 'social_bot'],
  [/LinkedInBot/i, 'LinkedInBot', 'social_bot'],
  [/Pinterestbot/i, 'Pinterestbot', 'social_bot'],
  [/ia_archiver/i, 'Alexa', 'social_bot'],

  // SEO tools
  [/AhrefsBot/i, 'AhrefsBot', 'seo_bot'],
  [/SemrushBot/i, 'SemrushBot', 'seo_bot'],
  [/MJ12bot/i, 'MJ12bot', 'seo_bot'],
  [/DotBot/i, 'DotBot', 'seo_bot'],
  [/DataForSeoBot/i, 'DataForSeoBot', 'seo_bot'],
  [/CriteoBot/i, 'CriteoBot', 'seo_bot'],

  // Generic crawlers/scrapers
  [/Scrapy/i, 'Scrapy', 'scraper'],
  [/curl\//i, 'curl', 'scraper'],
  [/wget/i, 'wget', 'scraper'],
  [/python-requests/i, 'python-requests', 'scraper'],
  [/httpx/i, 'httpx', 'scraper'],
  [/HeadlessChrome/i, 'HeadlessChrome', 'scraper'],
  [/PhantomJS/i, 'PhantomJS', 'scraper'],
  [/Puppeteer/i, 'Puppeteer', 'scraper'],
  [/Selenium/i, 'Selenium', 'scraper'],
  [/bot|crawl|spider/i, 'unknown_bot', 'scraper'],
];

export function classifyVisitor(userAgent: string): { type: VisitorType; botName: string } {
  // Empty/minimal UA = junk probe (security scanners often omit UA)
  if (!userAgent || userAgent.trim().length < 8 || userAgent.trim() === '-') {
    return { type: 'junk_bot', botName: 'Empty UA' };
  }

  // Nasze narzedzia: oznaczane u zrodla, zeby nie trafialy do grupy, w ktorej szukamy ludzi
  const own = OWN_UA_RE.exec(userAgent);
  if (own) {
    return { type: 'own', botName: ('Fraktal' + own[1].charAt(0).toUpperCase() + own[1].slice(1)).slice(0, MAX_OWN_NAME) };
  }

  // Junk bots checked first — security scanners, spam harvesters
  for (const [pattern, name] of JUNK_BOT_SIGNATURES) {
    if (pattern.test(userAgent)) {
      return { type: 'junk_bot', botName: name };
    }
  }

  // Known useful bots
  for (const [pattern, name, type] of BOT_SIGNATURES) {
    if (pattern.test(userAgent)) {
      return { type, botName: name };
    }
  }

  return { type: 'unknown', botName: '' };
}
