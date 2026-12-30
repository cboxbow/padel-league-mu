import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Calendar, ChevronLeft, ChevronRight, Download, Smartphone, X } from 'lucide-react';
import { MPL_TOURNAMENTS } from '@/data/mpl2027';
import { useI18n } from '@/hooks/useI18n';
import { ROUTE_PATHS } from '@/lib/index';
import { getAppStoreUrl } from '@/lib/registration';

// Affiches officielles V5.4 (validées le 22/12/2026), une par majeur : <AAAAMMJJ>-<catégorie>.
// Consigne : jamais recadrées ni déformées (cartes 4:5, bannière 16:9).
const IMG = `${import.meta.env.BASE_URL}images/majors-2027/`;
const GREEN = '#3ddc84';
const GOLD = '#e3c15a';

type Major = { key: string; date: string; end: string; club: string; category: 'M1000' | 'M1500' };

const MAJORS: Major[] = [...new Map(
  MPL_TOURNAMENTS
    .filter(t => t.category === 'M1000' || t.category === 'M1500')
    .map(t => {
      const key = `${t.date.replace(/-/g, '')}-${t.category.toLowerCase()}`;
      return [key, { key, date: t.date, end: t.end_date ?? t.date, club: t.club_name, category: t.category as Major['category'] }] as const;
    }),
).values()].sort((a, b) => a.date.localeCompare(b.date));

function daysUntil(iso: string) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.round((new Date(`${iso}T00:00:00`).getTime() - today.getTime()) / 86_400_000);
}

function range(m: Major, fr: boolean) {
  const month = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(fr ? 'fr-FR' : 'en-GB', { month: 'long', timeZone: 'UTC' });
  const day = (iso: string) => Number(iso.slice(8));
  return m.date.slice(0, 7) === m.end.slice(0, 7)
    ? `${day(m.date)}–${day(m.end)} ${month(m.end)}`
    : `${day(m.date)} ${month(m.date)} – ${day(m.end)} ${month(m.end)}`;
}

// Le calendrier regroupe par samedi : un M1500 finit le dimanche, on revient au samedi.
function weekendOf(m: Major) {
  const d = new Date(`${m.end}T00:00:00Z`);
  if (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// Même règle que le calendrier : ouvert de J-21 à J-8.
const isOpen = (m: Major) => { const d = daysUntil(m.date); return d < 21 && d >= 7; };
const accent = (m: Major) => (m.category === 'M1500' ? GOLD : GREEN);

export function MajorsShowcase2027() {
  const { lang } = useI18n();
  const fr = lang !== 'en';
  const nav = useNavigate();
  const [open, setOpen] = useState<number | null>(null);
  const rail = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  const next = useMemo(() => MAJORS.find(m => daysUntil(m.end) >= 0), []);
  const nextIndex = next ? MAJORS.indexOf(next) : 0;
  const m1500 = MAJORS.filter(m => m.category === 'M1500').length;

  const show = (i: number, el: HTMLElement) => { opener.current = el; setOpen(i); };
  const close = useCallback(() => { setOpen(null); opener.current?.focus(); }, []);
  const toCalendar = (m: Major) => { setOpen(null); nav(`${ROUTE_PATHS.CALENDAR}?weekend=${weekendOf(m)}`); };
  const scroll = (dir: number) => rail.current?.scrollBy({ left: dir * rail.current.clientWidth * 0.8, behavior: 'smooth' });

  // La galerie s'ouvre sur le prochain majeur, sans faire défiler la page.
  useEffect(() => {
    const card = rail.current?.children[nextIndex] as HTMLElement | undefined;
    if (rail.current && card) rail.current.scrollLeft = card.offsetLeft - rail.current.offsetLeft;
  }, [nextIndex]);

  if (!MAJORS.length) return null;
  const countdown = (m: Major) => {
    const d = daysUntil(m.date);
    return d > 0 ? (fr ? `J-${d}` : `${d} days to go`) : (fr ? 'En ce moment' : 'Live now');
  };

  return (
    <section className="majors">
      <div className="majors-inner">
        <span className="majors-eyebrow">Afrasia Bank Padel League 2027</span>
        <h2>{fr ? 'Les grands rendez-vous' : 'The major events'}</h2>
        <p className="majors-lead">
          {fr
            ? `${MAJORS.length - m1500} M1000, ${m1500} M1500 et les Juniors le samedi. Inscriptions via l’application Padel League.`
            : `${MAJORS.length - m1500} M1000, ${m1500} M1500, with Juniors on Saturday. Register via the Padel League app.`}
        </p>

        {next && (
          <div className="majors-feature" style={{ ['--c' as string]: accent(next) }}>
            <button type="button" className="majors-feature-img" onClick={e => show(nextIndex, e.currentTarget)}
              aria-label={fr ? `Agrandir l’affiche ${next.category} ${next.club}` : `Enlarge the ${next.category} ${next.club} poster`}>
              <picture>
                <source media="(max-width: 700px)" srcSet={`${IMG}${next.key}.jpg`} width={1080} height={1350} />
                <img src={`${IMG}${next.key}-banner.webp`} width={1920} height={1080} alt={`${next.category} ${next.club}, ${range(next, fr)} 2027`} />
              </picture>
            </button>
            <div className="majors-feature-bar">
              <div className="majors-count">
                <small>{fr ? 'Prochain majeur' : 'Next major'}</small>
                <strong>{countdown(next)}</strong>
              </div>
              <div className="majors-feature-text">
                <strong>{next.category} · {next.club}</strong>
                <span>{range(next, fr)} 2027 · {isOpen(next)
                  ? (fr ? 'inscriptions ouvertes' : 'registration open')
                  : daysUntil(next.date) >= 21
                    ? (fr ? 'inscriptions 3 semaines avant' : 'registration opens 3 weeks before')
                    : (fr ? 'inscriptions closes' : 'registration closed')}</span>
              </div>
              <div className="majors-actions">
                {isOpen(next) && (
                  <a className="majors-btn primary" href={getAppStoreUrl()} target="_blank" rel="noreferrer">
                    <Smartphone size={16} /> {fr ? 'S’inscrire via l’App' : 'Register via the App'}
                  </a>
                )}
                <button type="button" className="majors-btn" onClick={() => toCalendar(next)}>
                  <Calendar size={16} /> {fr ? 'Voir le week-end' : 'See the weekend'}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="majors-rail-head">
          <h3>{fr ? `Les ${MAJORS.length} affiches de la saison` : `The ${MAJORS.length} posters of the season`}</h3>
          <div>
            <button type="button" onClick={() => scroll(-1)} aria-label={fr ? 'Affiches précédentes' : 'Previous posters'}><ChevronLeft size={20} /></button>
            <button type="button" onClick={() => scroll(1)} aria-label={fr ? 'Affiches suivantes' : 'Next posters'}><ChevronRight size={20} /></button>
          </div>
        </div>
        <div className="majors-rail" ref={rail}>
          {MAJORS.map((m, i) => (
            <button key={m.key} type="button" className={`majors-card${daysUntil(m.end) < 0 ? ' past' : ''}`} style={{ ['--c' as string]: accent(m) }}
              onClick={e => show(i, e.currentTarget)}>
              <img src={`${IMG}${m.key}-card.webp`} width={640} height={800} loading="lazy" alt="" />
              <span className="majors-card-text">
                <strong>{range(m, fr)}</strong>
                <span><b>{m.category}</b> {m.club}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      {open !== null && <Lightbox index={open} fr={fr} onIndex={setOpen} onClose={close} onCalendar={toCalendar} />}
      <style>{CSS}</style>
    </section>
  );
}

function Lightbox({ index, fr, onIndex, onClose, onCalendar }: {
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
    </div>,
    document.body,
  );
}

const CSS = `
.majors { background: #050706; padding: 88px 24px; overflow: hidden; }
.majors-inner { max-width: 1200px; margin: 0 auto; }
.majors button { font-family: inherit; }
.majors-eyebrow { color: ${GOLD}; font-size: 14px; font-weight: 700; }
.majors h2 { color: #fff; font-size: clamp(32px, 5vw, 56px); font-weight: 900; letter-spacing: -0.02em; line-height: 1.05; margin: 10px 0 14px; text-wrap: balance; }
.majors-lead { color: #a9b3ad; font-size: 16px; line-height: 1.65; max-width: 640px; margin: 0 0 32px; }
.majors-feature { border: 1px solid color-mix(in srgb, var(--c) 45%, transparent); border-radius: 18px; overflow: hidden; background: #000; }
.majors-feature-img { display: block; width: 100%; padding: 0; border: 0; background: #000; cursor: zoom-in; }
.majors-feature-img img { display: block; width: 100%; height: auto; }
.majors-feature-bar { display: flex; align-items: center; gap: 14px 28px; flex-wrap: wrap; padding: 18px 24px; background: #0b0f0d; }
.majors-count small { display: block; color: #a9b3ad; font-size: 12px; }
.majors-count strong { color: var(--c); font-size: 30px; font-weight: 900; line-height: 1.1; font-variant-numeric: tabular-nums; }
.majors-feature-text { display: flex; flex-direction: column; gap: 3px; flex: 1 1 220px; }
.majors-feature-text strong { color: #fff; font-size: 17px; }
.majors-feature-text span { color: #a9b3ad; font-size: 14px; }
.majors-actions { display: flex; flex-wrap: wrap; gap: 10px; }
.majors-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 0 18px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.22); background: rgba(255,255,255,0.05); color: #fff; font: 700 14px/1 inherit; font-family: inherit; text-decoration: none; cursor: pointer; }
.majors-btn:hover { background: rgba(255,255,255,0.12); }
.majors-btn.primary { background: var(--c); border-color: var(--c); color: #06110b; }
.majors-btn.primary:hover { filter: brightness(1.1); }
.majors-rail-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin: 48px 0 16px; }
.majors-rail-head h3 { color: #fff; font-size: 20px; font-weight: 800; margin: 0; }
.majors-rail-head div { display: flex; gap: 8px; }
.majors-rail-head button, .majors-round { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.2); background: rgba(15,20,17,0.85); color: #fff; cursor: pointer; }
.majors-rail { display: flex; gap: 18px; overflow-x: auto; scroll-snap-type: x proximity; padding: 4px 4px 16px; margin: 0 -4px; scrollbar-width: thin; scrollbar-color: #2c3a32 transparent; }
.majors-card { flex: 0 0 clamp(220px, 23vw, 270px); padding: 0; border: 0; background: none; text-align: left; cursor: zoom-in; scroll-snap-align: start; }
.majors-card img { display: block; width: 100%; height: auto; border-radius: 12px; outline: 1px solid rgba(255,255,255,0.1); transition: outline-color .2s; }
.majors-card:hover img { outline: 2px solid var(--c); }
.majors-card.past { opacity: .5; }
.majors-card-text { display: flex; flex-direction: column; gap: 3px; padding: 12px 2px 0; }
.majors-card-text strong { color: #fff; font-size: 16px; }
.majors-card-text span { color: #a9b3ad; font-size: 13px; }
.majors-card-text b { color: var(--c); }
.majors :focus-visible, .majors-light :focus-visible { outline: 3px solid var(--c, ${GREEN}); outline-offset: 3px; }
.majors-light { position: fixed; inset: 0; z-index: 10000; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; padding: 16px; background: rgba(0,0,0,0.93); }
.majors-light > img { max-width: min(100%, 720px); max-height: calc(100dvh - 110px); width: auto; height: auto; min-height: 0; object-fit: contain; border-radius: 12px; }
.majors-light .majors-actions { justify-content: center; }
.majors-light .majors-round { position: absolute; }
.majors-close { top: 14px; right: 14px; }
.majors-prev { left: 14px; top: calc(50% - 22px); }
.majors-next { right: 14px; top: calc(50% - 22px); }
@media (max-width: 700px) {
  .majors { padding: 56px 16px; }
  .majors-feature-bar { padding: 16px; }
  .majors-feature-bar .majors-actions, .majors-feature-bar .majors-btn { width: 100%; }
  .majors-card { flex-basis: 68vw; }
  .majors-light > img { max-height: calc(100dvh - 190px); }
  .majors-light .majors-btn { padding: 0 13px; font-size: 13px; }
}
@media (prefers-reduced-motion: reduce) { .majors-card img { transition: none; } .majors-rail { scroll-behavior: auto; } }
`;
