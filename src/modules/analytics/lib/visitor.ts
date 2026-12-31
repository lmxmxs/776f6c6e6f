/**
 * Fraktal Analytics — adres i dzienny skrot goscia (tylko serwer).
 *
 * Sol: 32 losowe bajty na dobe (UTC), w pliku <data>/.analytics-salt/<dzien> na serwerze strony (0600).
 * Nigdy w repo, logu ani odpowiedzi; stare pliki sa kasowane, wiec skrotu z minionych dni nie da sie
 * odtworzyc nawet komus, kto zna adres i przegladarke. Plik (a nie sama pamiec), bo proces bywa
 * restartowany w ciagu dnia i moze ich byc kilka.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { isIP } from 'node:net';

const SALT_DIR = '.analytics-salt';
const SALT_RE = /^[0-9a-f]{64}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const cache = new Map<string, { day: string; salt: Promise<string> }>();

async function loadSalt(dataDir: string, day: string): Promise<string> {
  const fresh = crypto.randomBytes(32).toString('hex');
  try {
    const dir = path.join(dataDir, SALT_DIR);
    const file = path.join(dir, day);
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    // Zapis obok i link(): plik pojawia sie od razu z cala trescia, a przy wyscigu procesow wygrywa pierwszy.
    const tmp = path.join(dir, `tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`);
    await fs.writeFile(tmp, fresh, { mode: 0o600, flag: 'wx' });
    try {
      await fs.link(tmp, file);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    } finally {
      await fs.unlink(tmp).catch(() => {});
    }
    const salt = (await fs.readFile(file, 'utf-8')).trim();
    if (!SALT_RE.test(salt)) throw new Error('bad salt file');
    for (const name of await fs.readdir(dir)) {
      if (DAY_RE.test(name) && name < day) await fs.unlink(path.join(dir, name)).catch(() => {});
    }
    return salt;
  } catch (e) {
    // mode=memory: sol tylko w pamieci tego procesu. Po restarcie ten sam gosc dostanie nowy skrot,
    // ale nigdy nie wracamy do soli, ktora da sie zgadnac.
    console.warn('[Fraktal Analytics] mode=memory reason=salt_file', (e as NodeJS.ErrnoException).code || 'invalid');
    return fresh;
  }
}

function dailySalt(dataDir: string, day: string): Promise<string> {
  const hit = cache.get(dataDir);
  if (hit && hit.day === day) return hit.salt;
  const salt = loadSalt(dataDir, day);
  cache.set(dataDir, { day, salt });
  return salt;
}

export function _resetSaltForTests(): void {
  cache.clear();
}

/** Dzienny skrot goscia: ten sam w ciagu doby UTC, nieporownywalny miedzy dniami i stronami. */
export async function visitorHash(dataDir: string, ip: string, userAgent: string, now: Date = new Date()): Promise<string> {
  const salt = await dailySalt(dataDir, now.toISOString().slice(0, 10));
  return crypto.createHmac('sha256', salt).update(ip + '\n' + userAgent).digest('hex').substring(0, 12);
}

/**
 * Adres goscia. Hosting (nginx) dopisuje prawdziwy adres jako OSTATNI wpis X-Forwarded-For; wpisy wczesniejsze
 * oraz X-Real-IP i CF-Connecting-IP przychodza od klienta bez zmian (sprawdzone 2026-12-27 na logach:
 * serwer ich nie ustawia), wiec nie sa uzywane. Bez X-Forwarded-For: adres polaczenia.
 */
export function clientIp(request: Request, clientAddress: string): string {
  const last = (request.headers.get('x-forwarded-for') || '').split(',').pop()!.trim();
  if (isIP(last)) return last;
  return isIP(clientAddress) ? clientAddress : 'unknown';
}
