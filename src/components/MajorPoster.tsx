import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Calendar, ChevronLeft, ChevronRight, Download, Smartphone, X } from 'lucide-react';
import { MPL_TOURNAMENTS } from '@/data/mpl2027';
import { ROUTE_PATHS } from '@/lib/index';
import { getAppStoreUrl } from '@/lib/registration';

// Affiches officielles V5.4 (validées le 22/12/2026), une par majeur : <AAAAMMJJ>-<catégorie>.
// Consigne : jamais recadrées ni déformées (cartes 4:5, bannière 16:9).
export const IMG = `${import.meta.env.BASE_URL}images/majors-2027/`;
export const GREEN = '#3ddc84';
export const GOLD = '#e3c15a';

export type Major = { key: string; date: string; end: string; club: string; club_id: string; category: 'M1000' | 'M1500' };

export const MAJORS: Major[] = [...new Map(
  MPL_TOURNAMENTS
    .filter(t => t.category === 'M1000' || t.category === 'M1500')
    .map(t => {
      const key = `${t.date.replace(/-/g, '')}-${t.category.toLowerCase()}`;
      return [key, { key, date: t.date, end: t.end_date ?? t.date, club: t.club_name, club_id: t.club_id, category: t.category as Major['category'] }] as const;
    }),
).values()].sort((a, b) => a.date.localeCompare(b.date));

export function daysUntil(iso: string) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.round((new Date(`${iso}T00:00:00`).getTime() - today.getTime()) / 86_400_000);
}

export function range(m: Major, fr: boolean) {
  const month = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(fr ? 'fr-FR' : 'en-GB', { month: 'long', timeZone: 'UTC' });
  const day = (iso: string) => Number(iso.slice(8));
  return m.date.slice(0, 7) === m.end.slice(0, 7)
    ? `${day(m.date)}–${day(m.end)} ${month(m.end)}`
    : `${day(m.date)} ${month(m.date)} – ${day(m.end)} ${month(m.end)}`;
}

// Le calendrier regroupe par samedi : un M1500 finit le dimanche, on revient au samedi.
export function weekendOf(m: Major) {
  const d = new Date(`${m.end}T00:00:00Z`);
  if (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// Même règle que le calendrier : ouvert de J-21 à J-8.
export const isOpen = (m: Major) => { const d = daysUntil(m.date); return d < 21 && d >= 7; };
export const accent = (m: Major) => (m.category === 'M1500' ? GOLD : GREEN);

/** Affiche d'une épreuve, ou undefined (autre catégorie, ou date/club différents de l'affiche). */
export function findMajor(e: { club_id: string; date: string; category: string }) {
  return MAJORS.find(m => m.club_id === e.club_id && m.date === e.date && m.category === e.category);
}

/** Vignette cliquable : ouvre l'affiche en plein écran. */
export function MajorPosterThumb({ major, width, fr, onWeekend }: {
  major: Major; width: number; fr: boolean; onWeekend?: (weekend: string) => void;
}) {
  const nav = useNavigate();
  const [open, setOpen] = useState<number | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => { setOpen(null); opener.current?.focus(); }, []);
  const toCalendar = (m: Major) => {
    setOpen(null);
    if (onWeekend) onWeekend(weekendOf(m)); else nav(`${ROUTE_PATHS.CALENDAR}?weekend=${weekendOf(m)}`);
  };
  return (
    <>
      <button ref={opener} type="button" className="majors-thumb" style={{ width, ['--c' as string]: accent(major) }}
        onClick={() => setOpen(MAJORS.indexOf(major))}
        aria-label={fr ? `Voir l’affiche ${major.category} ${major.club}` : `View the ${major.category} ${major.club} poster`}>
        <img src={`${IMG}${major.key}-card.webp`} width={640} height={800} loading="lazy" alt="" />
      </button>
      <style>{MAJOR_POSTER_CSS}</style>
      {open !== null && <MajorLightbox index={open} fr={fr} onIndex={setOpen} onClose={close} onCalendar={toCalendar} />}
    </>
  );
}

export function MajorLightbox({ index, fr, onIndex, onClose, onCalendar }: {
  index: number; fr: boolean; onIndex: (i: number) => void; onClose: () => void; onCalendar: (m: Major) => void;
}) {
  const m = MAJORS[index];
  const box = useRef<HTMLDivElement>(null);
  const go = useCallback((dir: number) => onIndex((index + dir + MAJORS.length) % MAJORS.length), [index, onIndex]);

  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    box.current?.querySelector<HTMLElement>('.majors-close')?.focus();
    return () => { document.body.style.overflow = overflow; };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'Tab' && box.current) {
        const items = [...box.current.querySelectorAll<HTMLElement>('a, button')];
        const edge = e.shiftKey ? items[0] : items[items.length - 1];
        if (document.activeElement === edge) { e.preventDefault(); (e.shiftKey ? items[items.length - 1] : items[0]).focus(); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, onClose]);

  return createPortal(
    <div className="majors-light" ref={box} role="dialog" aria-modal="true" aria-label={`${m.category} ${m.club}`}
      style={{ ['--c' as string]: accent(m) }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <button type="button" className="majors-round majors-close" onClick={onClose} aria-label={fr ? 'Fermer' : 'Close'}><X size={20} /></button>
      <button type="button" className="majors-round majors-prev" onClick={() => go(-1)} aria-label={fr ? 'Affiche précédente' : 'Previous poster'}><ChevronLeft size={22} /></button>
      <button type="button" className="majors-round majors-next" onClick={() => go(1)} aria-label={fr ? 'Affiche suivante' : 'Next poster'}><ChevronRight size={22} /></button>
      <img key={m.key} src={`${IMG}${m.key}.jpg`} width={1080} height={1350} alt={`${m.category} ${m.club}, ${range(m, fr)} 2027`} />
      <div className="majors-actions">
        {isOpen(m) && (
          <a className="majors-btn primary" href={getAppStoreUrl()} target="_blank" rel="noreferrer">
            <Smartphone size={16} /> {fr ? 'S’inscrire via l’App' : 'Register via the App'}
          </a>
        )}
        <button type="button" className="majors-btn" onClick={() => onCalendar(m)}>
          <Calendar size={16} /> {fr ? 'Voir le week-end' : 'See the weekend'}
        </button>
        <a className="majors-btn" href={`${IMG}${m.key}.jpg`} download={`MPL-2027-${m.key}.jpg`}>
          <Download size={16} /> {fr ? 'Télécharger' : 'Download'}
        </a>
      </div>
      <style>{MAJOR_POSTER_CSS}</style>
    </div>,
    document.body,
  );
}

export const MAJOR_POSTER_CSS = `
.majors-thumb { flex: 0 0 auto; display: block; padding: 0; border: 0; background: none; border-radius: 8px; cursor: zoom-in; line-height: 0; }
.majors-thumb img { display: block; width: 100%; height: auto; border-radius: 8px; outline: 1px solid color-mix(in srgb, var(--c) 45%, transparent); transition: outline-color .2s; }
.majors-thumb:hover img { outline: 2px solid var(--c); }
.majors-round { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.2); background: rgba(15,20,17,0.85); color: #fff; cursor: pointer; font-family: inherit; }
.majors-actions { display: flex; flex-wrap: wrap; gap: 10px; }
.majors-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 0 18px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.22); background: rgba(255,255,255,0.05); color: #fff; font: 700 14px/1 inherit; font-family: inherit; text-decoration: none; cursor: pointer; }
.majors-btn:hover { background: rgba(255,255,255,0.12); }
.majors-btn.primary { background: var(--c); border-color: var(--c); color: #06110b; }
.majors-btn.primary:hover { filter: brightness(1.1); }
.majors-light { position: fixed; inset: 0; z-index: 10000; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; padding: 16px; background: rgba(0,0,0,0.93); }
.majors-light > img { max-width: min(100%, 720px); max-height: calc(100dvh - 110px); width: auto; height: auto; min-height: 0; object-fit: contain; border-radius: 12px; }
.majors-light .majors-actions { justify-content: center; }
.majors-light .majors-round { position: absolute; }
.majors-close { top: 14px; right: 14px; }
.majors-prev { left: 14px; top: calc(50% - 22px); }
.majors-next { right: 14px; top: calc(50% - 22px); }
.majors-light :focus-visible, .majors-thumb:focus-visible { outline: 3px solid var(--c, ${GREEN}); outline-offset: 3px; }
@media (max-width: 700px) {
  .majors-light > img { max-height: calc(100dvh - 190px); }
  .majors-light .majors-btn { padding: 0 13px; font-size: 13px; }
}
@media (prefers-reduced-motion: reduce) { .majors-thumb img { transition: none; } }
`;
