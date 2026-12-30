/**
 * Édition festive du Hero (page d'accueil) — configuration unique.
 *
 * ARRÊT IMMÉDIAT : `enabled: false`, puis publier. Le Hero original revient tel quel.
 *
 * Prévisualisation (n'affecte que votre navigateur) :
 *   /?holiday=christmas   Joyeux Noël + Bonne Année
 *   /?holiday=newyear     Bonne Année seulement
 *   /?holiday=off         Hero original
 */
export type HolidayPhase = 'christmas' | 'newyear' | 'off';

export const festiveConfig = {
  /** false = Hero original, quoi qu'il arrive. */
  enabled: true,
  /** false = décorations fixes, sans aucun mouvement. */
  animationEnabled: true,
  /** Sans calendrier automatique : affiche Noël + Bonne Année. */
  christmasMode: true,
  /** Sans calendrier automatique : affiche Bonne Année (seule si christmasMode est false). */
  newYearMode: true,
  /** true = suivre `schedule` (retour automatique au Hero original). */
  autoSchedule: true,
  timezone: 'Indian/Mauritius',
  /** Heures de Maurice (UTC+4, sans heure d'été). */
  schedule: {
    /** Jusqu'au 31 décembre 2026 inclus : Noël et Bonne Année. */
    christmasStart: '2026-12-26T00:00:00+04:00',
    /** Du 1er au 10 janvier 2027 inclus : Bonne Année seule. */
    newYearStart: '2027-01-01T00:00:00+04:00',
    /** À partir du 11 janvier 2027 : Hero original. */
    end: '2027-01-11T00:00:00+04:00',
  },
  previewParam: 'holiday',
};

const isPhase = (v: string | null): v is HolidayPhase =>
  v === 'christmas' || v === 'newyear' || v === 'off';

/** Phase demandée dans l'URL (avant ou après le # du HashRouter). */
function previewPhase(): HolidayPhase | null {
  if (typeof window === 'undefined') return null;
  const { search, hash } = window.location;
  const inHash = hash.includes('?') ? hash.slice(hash.indexOf('?')) : '';
  for (const query of [search, inHash]) {
    const value = new URLSearchParams(query).get(festiveConfig.previewParam);
    if (isPhase(value)) return value;
  }
  return null;
}

export function getHolidayPhase(now: number = Date.now()): HolidayPhase {
  const preview = previewPhase();
  if (preview) return preview;
  const { enabled, autoSchedule, christmasMode, newYearMode, schedule } = festiveConfig;
  if (!enabled) return 'off';
  if (!autoSchedule) return christmasMode ? 'christmas' : newYearMode ? 'newyear' : 'off';
  if (now < Date.parse(schedule.christmasStart) || now >= Date.parse(schedule.end)) return 'off';
  return now < Date.parse(schedule.newYearStart) ? 'christmas' : 'newyear';
}

/** Millisecondes avant le prochain changement de phase (null s'il n'y en a plus). */
export function msToNextPhase(now: number = Date.now()): number | null {
  if (!festiveConfig.enabled || !festiveConfig.autoSchedule) return null;
  const { christmasStart, newYearStart, end } = festiveConfig.schedule;
  const next = [christmasStart, newYearStart, end].map((d) => Date.parse(d)).find((d) => d > now);
  return next === undefined ? null : next - now;
}
