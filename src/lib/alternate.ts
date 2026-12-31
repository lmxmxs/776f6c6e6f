import { getCollection } from 'astro:content';

// Sciezka wersji w drugim jezyku albo null, gdy taka podstrona nie istnieje.
// Kanon i dziennik maja inne slugi PL niz EN, wiec laczymy je po numerze z przodu.
type Lang = 'en' | 'pl';

const norm = (p: string) => (p.endsWith('/') ? p : `${p}/`);
const num = (id: string) => id.split('-')[0];

const staticPl = Object.keys(import.meta.glob('../pages/pl/**/*.astro'))
  .filter((f) => !f.includes('['))
  .map((f) => norm(f.replace('../pages', '').replace(/(\/index)?\.astro$/, '')));

const plPages = (await getCollection('pages_pl')).map((e) => {
  const id = e.id.replace(/(^|\/)index$/, '');
  return id ? `/pl/${id}/` : '/pl/';
});

const plRoutes = new Set([...staticPl, ...plPages]);

const sections = [
  { en: '/canon/', pl: '/pl/canon/', enIds: (await getCollection('canon')).map((e) => e.id), plIds: (await getCollection('canon_pl')).map((e) => e.id) },
  { en: '/log/', pl: '/pl/log/', enIds: (await getCollection('log_entries')).map((e) => e.id), plIds: (await getCollection('log_entries_pl')).map((e) => e.id) },
];

export function getAlternatePath(path: string, target: Lang): string | null {
  const current = norm(path);
  const from = target === 'pl' ? 'en' : 'pl';
  for (const s of sections) {
    const prefix = s[from];
    if (current.startsWith(prefix) && current !== prefix) {
      const id = current.slice(prefix.length, -1);
      const match = (target === 'pl' ? s.plIds : s.enIds).find((x) => num(x) === num(id));
      return match ? `${s[target]}${match}/` : null;
    }
  }
  if (target === 'en') return current.replace(/^\/pl\//, '/');
  const candidate = `/pl${current}`;
  return plRoutes.has(candidate) ? candidate : null;
}
