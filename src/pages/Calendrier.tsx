import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Calendar, MapPin, Trophy, Filter, Search, X, ChevronUp, ChevronDown, RefreshCw, Award, Maximize2, Download, ChevronLeft, ChevronRight, Users, MessageCircle, CalendarPlus, FileSpreadsheet } from 'lucide-react';
import { Layout, GlassCard } from '@/components/Layout';
import { DotWaveBackground } from '@/components/DotWaveBackground';
import { useI18n } from '@/hooks/useI18n';
import { useTournaments, type TournamentData } from '@/hooks/useData';
import { REGION_CONFIG, ROUTE_PATHS } from '@/lib/index';
import type { Region } from '@/lib/index';
import { MPL_CLUBS, MPL_EVENT_COUNT, MPL_CALENDAR_VERSION, MPL_CALENDAR_UPDATED, MPL_SEASON_START, MPL_SEASON_END } from '@/data/mpl2027';

const longDate = (iso: string, lang: string, year = true) => new Date(iso + 'T12:00:00Z').toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
import { useSeo } from '@/hooks/useSeo';
import { getAppStoreUrl, isAppRegistration } from '@/lib/registration';
import { MajorPosterThumb, findMajor } from '@/components/MajorPoster';

// ── Helper : trouver le téléphone WhatsApp du responsable d'un club ──────────
function getClubWhatsApp(clubId?: string, clubName?: string): string | null {
  let club = clubId ? MPL_CLUBS.find(c => c.id === clubId) : null;
  if (!club && clubName) {
    const q = clubName.toLowerCase();
    club = MPL_CLUBS.find(c =>
      c.name.toLowerCase().includes(q) ||
      q.includes(c.name.toLowerCase().split(' ').slice(0, 2).join(' ').toLowerCase())
    );
  }
  if (!club?.phone) return null;
  // Transformer le numéro en format WhatsApp (enlever espaces et +)
  const digits = club.phone.replace(/[\s\-+()]/g, '');
  return `https://wa.me/${digits}`;
}

// ── Constantes ────────────────────────────────────────────────────────────────
const CATEGORIES = ['all', 'M25', 'M50', 'M100', 'M250', 'M500', 'M1000', 'M1500', 'MIXED', 'JUNIOR'];
const CAT_LABELS: Record<string, string> = {
  all: 'Toutes', MIXED: 'Mixte', JUNIOR: 'Junior',
  U11: 'U11', U13: 'U13', U15: 'U15',
};
const REGIONS    = ['all', 'Nord', 'Ouest', 'Centre', 'Est'];
const STATUSES   = ['all', 'upcoming', 'open', 'draw', 'ongoing', 'completed', 'cancelled'];

const MONTHS_FR: Record<string, string> = {
  '01': 'Janvier', '02': 'Février', '03': 'Mars', '04': 'Avril',
  '05': 'Mai', '06': 'Juin', '07': 'Juillet', '08': 'Août',
  '09': 'Septembre', '10': 'Octobre', '11': 'Novembre', '12': 'Décembre',
};
// Abréviations sans ambiguïté (Juin/Juillet)
const MONTHS_FR_SHORT: Record<string, string> = {
  '01': 'Jan', '02': 'Fév', '03': 'Mar', '04': 'Avr',
  '05': 'Mai', '06': 'Jun', '07': 'Jul', '08': 'Août',
  '09': 'Sep', '10': 'Oct', '11': 'Nov', '12': 'Déc',
};
const MONTHS_EN: Record<string, string> = {
  '01': 'January', '02': 'February', '03': 'March', '04': 'April',
  '05': 'May', '06': 'June', '07': 'July', '08': 'August',
  '09': 'September', '10': 'October', '11': 'November', '12': 'December',
};
const MONTHS_EN_SHORT: Record<string, string> = {
  '01': 'Jan', '02': 'Feb', '03': 'Mar', '04': 'Apr',
  '05': 'May', '06': 'Jun', '07': 'Jul', '08': 'Aug',
  '09': 'Sep', '10': 'Oct', '11': 'Nov', '12': 'Dec',
};

const CAT_COLORS: Record<string, string> = {
  M25: '#60a5fa', M50: '#34d399', M100: '#fbbf24', M250: '#f97316',
  M500: '#e879f9', M1000: '#ff4d4d', M1500: '#facc15', MIXED: '#a78bfa', MX250: '#a78bfa', MX500: '#c084fc',
  U11: '#fb923c', U13: '#f97316', U15: '#ef4444',
  Junior: '#fb923c', JUNIOR: '#fb923c',
};

const STATUS_CONFIG: Record<string, { label_fr: string; label_en: string; color: string; bg: string }> = {
  upcoming:  { label_fr: 'À venir',       label_en: 'Upcoming',   color: '#60a5fa', bg: 'rgba(96,165,250,0.15)'  },
  open:      { label_fr: 'Inscriptions ouvertes', label_en: 'Open',       color: '#4ad569', bg: 'rgba(74,213,105,0.15)'  },
  draw:      { label_fr: 'Tirage',        label_en: 'Draw',       color: '#f59e0b', bg: 'rgba(245,158,11,0.15)'  },
  ongoing:   { label_fr: 'En cours',      label_en: 'Ongoing',    color: '#f59e0b', bg: 'rgba(245,158,11,0.15)'  },
  completed: { label_fr: 'Terminé',       label_en: 'Completed',  color: '#a0a0a0', bg: 'rgba(160,160,160,0.15)' },
  cancelled: { label_fr: 'Annulé',        label_en: 'Cancelled',  color: '#ff6b6b', bg: 'rgba(255,107,107,0.15)' },
};

type SortField = 'date' | 'name' | 'region' | 'category' | 'max_teams' | 'teams_registered' | 'status';
type SortDir   = 'asc' | 'desc';

type OfficialCalendarAsset = {
  id: string;
  titleFr: string;
  titleEn: string;
  subtitleFr: string;
  subtitleEn: string;
  tag: string;
  accent: string;
  image: string;
  pdf: string;
};

// Visuels officiels 2027 (calendrier V4) — copiés par scripts/build-2027-calendar.cjs
const cal2027 = (slug: string) => ({ image: `/calendar-2027/${slug}.png`, pdf: `/calendar-2027/${slug}.pdf` });
// Calendrier complet V4 (13 pages) — version Padel Federation générée le 23/11/2026
// par 2027_PADEL_FEDERATION/visuels/calendar_pdf_pf.js (copie : « CALENDRIER MPL 2027 - PADEL FEDERATION.pdf »).
const FULL_CALENDAR_PDF = '/calendar-2027/calendrier-mpl-2027.pdf';

const OFFICIAL_CALENDARS: OfficialCalendarAsset[] = [
  { id: 'm25', tag: 'M25', accent: '#60a5fa', titleFr: 'Calendrier M25 2027', titleEn: 'M25 Calendar 2027', subtitleFr: 'Challengers et opens locaux', subtitleEn: 'Local challengers and opens', ...cal2027('m25') },
  { id: 'm50', tag: 'M50', accent: '#34d399', titleFr: 'Calendrier M50 2027', titleEn: 'M50 Calendar 2027', subtitleFr: 'Tournois ouverts et progression', subtitleEn: 'Open tournaments and progression', ...cal2027('m50') },
  { id: 'm100', tag: 'M100', accent: '#fbbf24', titleFr: 'Calendrier M100 2027', titleEn: 'M100 Calendar 2027', subtitleFr: 'Niveau intermédiaire et ranking', subtitleEn: 'Intermediate ranking events', ...cal2027('m100') },
  { id: 'm250', tag: 'M250', accent: '#f97316', titleFr: 'Calendrier M250 2027', titleEn: 'M250 Calendar 2027', subtitleFr: 'Événements majeurs du circuit', subtitleEn: 'Major circuit events', ...cal2027('m250') },
  { id: 'm500', tag: 'M500', accent: '#e879f9', titleFr: 'Calendrier M500 2027', titleEn: 'M500 Calendar 2027', subtitleFr: 'Tournois premium MPL', subtitleEn: 'Premium MPL tournaments', ...cal2027('m500') },
  { id: 'm1000', tag: 'M1000', accent: '#ff4d4d', titleFr: 'Calendrier M1000 2027', titleEn: 'M1000 Calendar 2027', subtitleFr: 'Élite · vendredi + samedi', subtitleEn: 'Elite · Friday + Saturday', ...cal2027('m1000') },
  { id: 'm1500', tag: 'M1500', accent: '#facc15', titleFr: 'Calendrier M1500 2027', titleEn: 'M1500 Calendar 2027', subtitleFr: 'Masters · 4 étapes nationales · vendredi → dimanche', subtitleEn: 'Masters · 4 national stops · Friday → Sunday', ...cal2027('m1500') },
  { id: 'mixed250', tag: 'MIXTE 250', accent: '#a78bfa', titleFr: 'Calendrier Mixte 250', titleEn: 'Mixed 250 Calendar', subtitleFr: 'Paires mixtes · niveau 250', subtitleEn: 'Mixed pairs · 250 level', ...cal2027('mixed-250') },
  { id: 'mixed500', tag: 'MIXTE 500', accent: '#c084fc', titleFr: 'Calendrier Mixte 500', titleEn: 'Mixed 500 Calendar', subtitleFr: 'Paires mixtes · niveau 500', subtitleEn: 'Mixed pairs · 500 level', ...cal2027('mixed-500') },
  { id: 'junior', tag: 'JUNIOR', accent: '#fb923c', titleFr: 'Calendrier Junior 2027', titleEn: 'Junior Calendar 2027', subtitleFr: 'U11, U13 et U15', subtitleEn: 'U11, U13 and U15', ...cal2027('junior') },
];

const CLUB_CALENDARS: OfficialCalendarAsset[] = MPL_CLUBS
  .slice()
  .sort((a, b) => a.name.localeCompare(b.name))
  .map(c => ({
    id: `club-${c.slug}`, tag: c.region.toUpperCase(), accent: '#4ad569',
    titleFr: c.name, titleEn: c.name,
    subtitleFr: `${c.total_events} épreuves 2027 · ${c.courts} terrains`,
    subtitleEn: `${c.total_events} events 2027 · ${c.courts} courts`,
    image: `/calendar-2027/clubs/${c.slug}.png`, pdf: `/calendar-2027/clubs/${c.slug}.pdf`,
  }));

/** Jour + date : "sam. 09 oct. 27", "ven.–sam. 15–16 janv. 27", "ven.–dim. 12–14 mars 27" (18/12/2026) */
const utcDate = (iso: string) => new Date(iso + 'T12:00:00Z');
const isSunday = (iso: string) => utcDate(iso).getUTCDay() === 0;
const shortDay = (iso: string, lang: string) => utcDate(iso).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { weekday: 'short', timeZone: 'UTC' }).replace(/\.$/, '') + (lang === 'fr' ? '.' : ''); // fr : « sam. », en : « Sat »
function formatEventDate(t: { date: string; end_date?: string }, lang: string) {
  const locale = lang === 'fr' ? 'fr-FR' : 'en-GB';
  const opts = { day: '2-digit', month: 'short', year: '2-digit', timeZone: 'UTC' } as const;
  if (!t.end_date || t.end_date === t.date) {
    return `${shortDay(t.date, lang)} ${utcDate(t.date).toLocaleDateString(locale, opts)}`;
  }
  return `${shortDay(t.date, lang)}–${shortDay(t.end_date, lang)} ${String(utcDate(t.date).getUTCDate()).padStart(2, '0')}–${utcDate(t.end_date).toLocaleDateString(locale, opts)}`;
}

/** Étiquette « Dimanche » pour une épreuve jouée uniquement le dimanche */
function SundayTag({ e, lang }: { e: { date: string; end_date?: string }; lang: string }) {
  if (e.end_date || !isSunday(e.date)) return null;
  return (
    <span style={{ color: '#fb923c', background: 'rgba(251,146,60,0.12)', border: '1px solid rgba(251,146,60,0.45)', borderRadius: '999px', padding: '1px 8px', fontSize: '10px', fontWeight: 800, letterSpacing: '0.3px' }}>
      {lang === 'fr' ? 'Dimanche' : 'Sunday'}
    </span>
  );
}

// ── Composants utilitaires ────────────────────────────────────────────────────
function FilterPill({ label, active, color, bg, onClick }: {
  label: string; active: boolean; color: string; bg: string; onClick: () => void;
}) {
  return (
    <button onClick={onClick} style={{
      padding: '5px 12px', borderRadius: '18px', cursor: 'pointer',
      fontSize: '12px', fontWeight: 600, transition: 'all 0.15s', whiteSpace: 'nowrap',
      background: active ? bg : 'rgba(255,255,255,0.04)',
      color: active ? color : 'rgba(255,255,255,0.45)',
      border: active ? `1px solid ${color}50` : '1px solid rgba(255,255,255,0.07)',
    }}>
      {label}
    </button>
  );
}

function StatusBadge({ status, lang, whatsappUrl, contactName, isAppOnly, registerHref }: {
  status: string; lang: string; whatsappUrl?: string | null; contactName?: string; isAppOnly?: boolean; registerHref?: string;
}) {
  const sc = STATUS_CONFIG[status] ?? STATUS_CONFIG.upcoming;
  // Inscriptions fermees des la phase tirage (7 jours avant) : lien seulement si 'open'.
  const isOpen = status === 'open';
  const baseStyle: React.CSSProperties = {
    background: sc.bg, color: sc.color, borderRadius: '6px',
    padding: '3px 9px', fontSize: '11px', fontWeight: 700,
    whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: '4px',
  };
  const label = lang === 'fr' ? sc.label_fr : sc.label_en;

  // ── M1000 / M1500 / Juniors : inscription via l'application Padel League ─────────────────────────
  if (isOpen && isAppOnly) {
    return (
      <a
        href={getAppStoreUrl()}
        target="_blank"
        rel="noreferrer"
        title={lang === 'fr' ? 'Inscription via l\'application Padel League' : 'Register via Padel League App'}
        style={{
          ...baseStyle,
          cursor: 'pointer', textDecoration: 'none',
          border: `1px solid ${sc.color}50`,
          transition: 'all 0.15s',
          background: 'rgba(232,121,249,0.12)',
          color: '#e879f9',
          boxShadow: '0 0 0 0 #e879f900',
        }}
        onMouseEnter={e => {
          (e.currentTarget as HTMLAnchorElement).style.background = 'rgba(232,121,249,0.25)';
          (e.currentTarget as HTMLAnchorElement).style.boxShadow = '0 0 8px rgba(232,121,249,0.4)';
        }}
        onMouseLeave={e => {
          (e.currentTarget as HTMLAnchorElement).style.background = 'rgba(232,121,249,0.12)';
          (e.currentTarget as HTMLAnchorElement).style.boxShadow = '0 0 0 0 #e879f900';
        }}
      >
        📱 {lang === 'fr' ? 'Via l\'App' : 'Via App'}
      </a>
    );
  }

  // ── Autres categories : inscription en ligne (Espace Joueur), WhatsApp en secours ──
  if (isOpen && registerHref) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
        <a
          href={registerHref}
          title="S'inscrire en ligne"
          style={{
            ...baseStyle,
            cursor: 'pointer', textDecoration: 'none',
            border: `1px solid ${sc.color}50`,
            transition: 'all 0.15s',
            boxShadow: `0 0 0 0 ${sc.color}00`,
          }}
          onMouseEnter={e => {
            (e.currentTarget as HTMLAnchorElement).style.background = sc.color + '30';
            (e.currentTarget as HTMLAnchorElement).style.boxShadow = `0 0 8px ${sc.color}40`;
          }}
          onMouseLeave={e => {
            (e.currentTarget as HTMLAnchorElement).style.background = sc.bg;
            (e.currentTarget as HTMLAnchorElement).style.boxShadow = `0 0 0 0 ${sc.color}00`;
          }}
        >
          {label}
        </a>
        {whatsappUrl && (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noreferrer"
            title={`Ou via WhatsApp${contactName ? ` — ${contactName}` : ''}`}
            style={{
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              width: '24px', height: '24px', borderRadius: '6px',
              border: '1px solid rgba(37,211,102,0.35)', background: 'rgba(37,211,102,0.1)',
              color: '#25d366', textDecoration: 'none', flexShrink: 0,
            }}
          >
            <MessageCircle size={13} />
          </a>
        )}
      </div>
    );
  }
  // ── Cas de secours (registerHref indisponible) : WhatsApp seul ────────────
  if (isOpen && whatsappUrl) {
    return (
      <a
        href={whatsappUrl}
        target="_blank"
        rel="noreferrer"
        title={`S'inscrire via WhatsApp${contactName ? ` — ${contactName}` : ''}`}
        style={{
          ...baseStyle,
          cursor: 'pointer', textDecoration: 'none',
          border: `1px solid ${sc.color}50`,
          transition: 'all 0.15s',
          boxShadow: `0 0 0 0 ${sc.color}00`,
        }}
        onMouseEnter={e => {
          (e.currentTarget as HTMLAnchorElement).style.background = sc.color + '30';
          (e.currentTarget as HTMLAnchorElement).style.boxShadow = `0 0 8px ${sc.color}40`;
        }}
        onMouseLeave={e => {
          (e.currentTarget as HTMLAnchorElement).style.background = sc.bg;
          (e.currentTarget as HTMLAnchorElement).style.boxShadow = `0 0 0 0 ${sc.color}00`;
        }}
      >
        💬 {label}
      </a>
    );
  }
  return (
    <span style={baseStyle}>
      {label}
    </span>
  );
}

function CatBadge({ cat }: { cat: string }) {
  const c = CAT_COLORS[cat] ?? '#4ad569';
  return (
    <span style={{
      background: `${c}18`, color: c, borderRadius: '6px',
      padding: '3px 9px', fontSize: '12px', fontWeight: 800,
      display: 'inline-block', minWidth: '50px', textAlign: 'center',
    }}>
      {cat}
    </span>
  );
}

function SortBtn({ field, current, dir, onSort }: {
  field: SortField; current: SortField; dir: SortDir; onSort: (f: SortField) => void;
}) {
  const active = current === field;
  return (
    <button
      onClick={() => onSort(field)}
      style={{
        background: 'none', border: 'none', cursor: 'pointer',
        color: active ? '#4ad569' : '#555', display: 'inline-flex',
        alignItems: 'center', gap: '3px', padding: 0, fontSize: 'inherit', fontWeight: 'inherit',
      }}
    >
      <span>{field === 'date' ? (active ? '' : '') : ''}</span>
      {active
        ? (dir === 'asc' ? <ChevronUp size={12} /> : <ChevronDown size={12} />)
        : <ChevronDown size={12} style={{ opacity: 0.3 }} />}
    </button>
  );
}

function useIsMobile(breakpoint = 640) {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= breakpoint : false
  );

  useEffect(() => {
    const update = () => setIsMobile(window.innerWidth <= breakpoint);
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [breakpoint]);

  return isMobile;
}

function OfficialCalendarCard({ item, lang, onOpen, isMobile = false }: {
  item: OfficialCalendarAsset;
  lang: string;
  onOpen: () => void;
  isMobile?: boolean;
}) {
  const title = lang === 'fr' ? item.titleFr : item.titleEn;
  const subtitle = lang === 'fr' ? item.subtitleFr : item.subtitleEn;

  return (
    <article
      style={{
        border: `1px solid ${item.accent}33`,
        borderRadius: '14px',
        background: `linear-gradient(180deg, ${item.accent}13 0%, rgba(255,255,255,0.035) 48%, rgba(0,0,0,0.18) 100%)`,
        overflow: 'hidden',
        color: 'white',
        boxShadow: `0 18px 46px ${item.accent}0c`,
        minHeight: '100%',
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        maxWidth: '100%',
        boxSizing: 'border-box',
      }}
    >
      <button
        onClick={onOpen}
        aria-label={`${lang === 'fr' ? 'Ouvrir' : 'Open'} ${title}`}
        style={{
          height: isMobile ? '134px' : '162px',
          width: '100%',
          background: '#0f0f0f',
          border: 'none',
          borderBottom: `1px solid ${item.accent}24`,
          position: 'relative',
          overflow: 'hidden',
          cursor: 'pointer',
          padding: 0,
        }}
      >
        <img
          src={item.image}
          alt={title}
          loading="lazy"
          style={{
            width: '100%',
            height: '100%',
            objectFit: isMobile ? 'contain' : 'cover',
            objectPosition: 'top center',
            opacity: 0.94,
            transform: isMobile ? 'none' : 'scale(1.01)',
          }}
        />
        <span style={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(180deg, rgba(0,0,0,0.02) 45%, rgba(0,0,0,0.58) 100%)',
          pointerEvents: 'none',
        }} />
        <span style={{
          position: 'absolute',
          top: 10,
          left: 10,
          background: `${item.accent}24`,
          border: `1px solid ${item.accent}66`,
          color: item.accent,
          borderRadius: '999px',
          padding: '4px 9px',
          fontSize: '11px',
          fontWeight: 900,
          letterSpacing: '0.4px',
        }}>{item.tag}</span>
        <span style={{
          position: 'absolute',
          right: 11,
          bottom: 10,
          display: isMobile ? 'none' : 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          color: 'white',
          background: 'rgba(0,0,0,0.62)',
          border: '1px solid rgba(255,255,255,0.16)',
          borderRadius: '999px',
          padding: '7px 10px',
          fontSize: '12px',
          fontWeight: 900,
        }}>
          <Maximize2 size={13} /> {lang === 'fr' ? 'Agrandir' : 'Expand'}
        </span>
      </button>
      <div style={{ padding: isMobile ? '12px' : '14px 14px 15px', display: 'flex', flexDirection: 'column', flex: 1 }}>
        <div style={{ fontSize: isMobile ? '15px' : '16px', fontWeight: 950, marginBottom: '4px', letterSpacing: '0' }}>
          {title}
        </div>
        <div style={{ color: '#9a9a9a', fontSize: isMobile ? '12px' : '13px', lineHeight: 1.45, minHeight: isMobile ? 'auto' : '38px' }}>
          {subtitle}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: isMobile ? '11px' : '14px' }}>
          <button
            onClick={onOpen}
            style={{
              minHeight: isMobile ? '34px' : '36px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '7px',
              borderRadius: '10px',
              border: `1px solid ${item.accent}55`,
              background: `${item.accent}16`,
              color: item.accent,
              fontSize: isMobile ? '12px' : '13px',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            <Maximize2 size={isMobile ? 13 : 14} /> {lang === 'fr' ? 'Ouvrir' : 'Open'}
          </button>
          <a
            href={item.pdf}
            target="_blank"
            rel="noreferrer"
            style={{
              minHeight: isMobile ? '34px' : '36px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '7px',
              borderRadius: '10px',
              border: '1px solid rgba(255,255,255,0.11)',
              background: 'rgba(255,255,255,0.045)',
              color: '#d0d0d0',
              fontSize: isMobile ? '12px' : '13px',
              fontWeight: 850,
              textDecoration: 'none',
            }}
          >
            <Download size={isMobile ? 13 : 14} /> PDF
          </a>
        </div>
      </div>
    </article>
  );
}

function CalendarLightbox({ item, list, lang, onClose, onSelect }: {
  item: OfficialCalendarAsset;
  list: OfficialCalendarAsset[];
  lang: string;
  onClose: () => void;
  onSelect: (item: OfficialCalendarAsset) => void;
}) {
  const index = list.findIndex(calendar => calendar.id === item.id);
  const go = (delta: number) => {
    const nextIndex = (index + delta + list.length) % list.length;
    onSelect(list[nextIndex]);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 80,
        background: 'rgba(0,0,0,0.86)',
        backdropFilter: 'blur(10px)',
        padding: 'clamp(12px, 3vw, 34px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(1180px, 96vw)',
          maxHeight: '92vh',
          border: `1px solid ${item.accent}44`,
          borderRadius: '18px',
          background: 'linear-gradient(180deg, #111 0%, #070707 100%)',
          boxShadow: `0 28px 80px rgba(0,0,0,0.65), 0 0 0 1px ${item.accent}16`,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
          padding: '14px 16px',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
        }}>
          <div>
            <span style={{ color: item.accent, fontSize: '12px', fontWeight: 900, letterSpacing: '0.8px' }}>{item.tag}</span>
            <h2 style={{ margin: '3px 0 0', color: 'white', fontSize: 'clamp(18px, 3vw, 26px)', fontWeight: 900 }}>
              {lang === 'fr' ? item.titleFr : item.titleEn}
            </h2>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <a href={item.pdf} target="_blank" rel="noreferrer" style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '9px 12px',
              borderRadius: '10px',
              background: 'rgba(255,255,255,0.06)',
              color: '#d8d8d8',
              border: '1px solid rgba(255,255,255,0.1)',
              textDecoration: 'none',
              fontSize: '13px',
              fontWeight: 800,
            }}>
              <Download size={15} /> PDF
            </a>
            <button onClick={onClose} style={{
              width: '40px',
              height: '40px',
              borderRadius: '12px',
              border: '1px solid rgba(255,255,255,0.12)',
              background: 'rgba(255,255,255,0.06)',
              color: '#bdbdbd',
              cursor: 'pointer',
            }}>
              <X size={20} />
            </button>
          </div>
        </div>

        <div style={{ position: 'relative', overflow: 'auto', padding: '14px', WebkitOverflowScrolling: 'touch' }}>
          <button onClick={() => go(-1)} style={{
            position: 'sticky',
            left: 0,
            top: '45%',
            zIndex: 2,
            width: '38px',
            height: '38px',
            borderRadius: '999px',
            border: '1px solid rgba(255,255,255,0.12)',
            background: 'rgba(10,10,10,0.72)',
            color: 'white',
            cursor: 'pointer',
            float: 'left',
          }}><ChevronLeft size={20} /></button>
          <button onClick={() => go(1)} style={{
            position: 'sticky',
            right: 0,
            top: '45%',
            zIndex: 2,
            width: '38px',
            height: '38px',
            borderRadius: '999px',
            border: '1px solid rgba(255,255,255,0.12)',
            background: 'rgba(10,10,10,0.72)',
            color: 'white',
            cursor: 'pointer',
            float: 'right',
          }}><ChevronRight size={20} /></button>
          <img
            src={item.image}
            alt={lang === 'fr' ? item.titleFr : item.titleEn}
            style={{
              display: 'block',
              width: '100%',
              minWidth: 'min(760px, 100%)',
              maxWidth: '1060px',
              margin: '0 auto',
              borderRadius: '12px',
              border: '1px solid rgba(255,255,255,0.08)',
              background: '#050505',
            }}
          />
        </div>
      </div>
    </div>
  );
}

// ── Épreuves (une épreuve H/D = une ligne) ────────────────────────────────────
type EventRow = {
  key: string;
  date: string;
  end_date?: string;
  weekend: string;           // samedi de compétition (clé de regroupement)
  club_id: string;
  club_name: string;
  region: string;
  category: string;          // M25…M1500, MIXED, JUNIOR
  label: string;             // M250, Mixte 500, Junior…
  name: string;
  status: string;
  tables: TournamentData[];  // tableaux H / D / mixte / U11-U15
  registered: number;
  hasResults: boolean;
};

// Week-end = samedi de référence : une épreuve du dimanche (ou un M1500 qui finit le dimanche) reste rattachée à son samedi
const weekendOf = (t: { date: string; end_date?: string }) => {
  const d = new Date(`${t.end_date ?? t.date}T00:00:00Z`);
  if (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

function eventLabel(t: TournamentData) {
  if (t.type === 'MIXED') return `Mixte ${t.level ?? ''}`.trim();
  if (t.type === 'JUNIOR') return 'Junior';
  return t.category;
}

function groupEvents(list: TournamentData[]): EventRow[] {
  const map = new Map<string, EventRow>();
  for (const t of list) {
    const key = t.event_id ?? t.id;
    let e = map.get(key);
    if (!e) {
      const label = eventLabel(t);
      e = {
        key, date: t.date, end_date: t.end_date, weekend: weekendOf(t),
        club_id: t.club_id, club_name: t.club_name, region: t.region,
        category: t.type === 'JUNIOR' ? 'JUNIOR' : t.category, label,
        name: `${t.club_name} ${label}`, status: t.status, tables: [], registered: 0, hasResults: false,
      };
      map.set(key, e);
    }
    e.tables.push(t);
    e.registered += t.participants_count ?? t.teams_registered ?? 0;
    e.hasResults = e.hasResults || !!t.has_results;
  }
  return [...map.values()];
}

const TABLE_TAGS: Record<string, { label: string; color: string; bg: string }> = {
  MEN:   { label: '♂ H', color: '#60a5fa', bg: 'rgba(96,165,250,0.12)' },
  WOMEN: { label: '♀ D', color: '#ec4899', bg: 'rgba(236,72,153,0.15)' },
  MIXED: { label: '⚥ Mixte', color: '#a78bfa', bg: 'rgba(167,139,250,0.12)' },
};

function TableTags({ tables }: { tables: TournamentData[] }) {
  return (
    <span style={{ display: 'inline-flex', gap: '4px', flexWrap: 'wrap' }}>
      {tables.map(t => {
        const tag = t.type === 'JUNIOR'
          ? { label: t.category, color: '#fb923c', bg: 'rgba(251,146,60,0.12)' }
          : TABLE_TAGS[t.type] ?? { label: t.type, color: '#aaa', bg: 'rgba(255,255,255,0.06)' };
        return (
          <span key={t.id} style={{ background: tag.bg, color: tag.color, borderRadius: '4px', padding: '1px 6px', fontSize: '10px', fontWeight: 800, whiteSpace: 'nowrap' }}>
            {tag.label}
          </span>
        );
      })}
    </span>
  );
}

function weekendTitle(weekend: string, lang: string, items?: { date: string; end_date?: string }[]) {
  const loc = lang === 'fr' ? 'fr-FR' : 'en-GB';
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => {
    const s = utcDate(iso).toLocaleDateString(loc, { ...o, timeZone: 'UTC' });
    return lang === 'fr' ? s.replace(/(^|\s)1(?= [a-zéû])/, '$11er') : s; // « 1er août »
  };
  const full = (iso: string) => fmt(iso, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  if (!items || !items.length) return cap(full(weekend));
  // premier et dernier jour réellement joués dans le groupe
  const first = items.map(e => e.date).sort()[0];
  const last = items.map(e => e.end_date ?? e.date).sort().slice(-1)[0];
  if (first === last) return cap(full(first));
  const sameMonth = first.slice(0, 7) === last.slice(0, 7);
  const a = utcDate(first), b = utcDate(last);
  const year = b.getUTCFullYear();
  const dayMonth = (iso: string) => fmt(iso, { day: 'numeric', month: 'long' });
  const startTxt = sameMonth ? String(a.getUTCDate()) : dayMonth(first);
  const days = Math.round((b.getTime() - a.getTime()) / 864e5);
  if (a.getUTCDay() === 6 && days === 1) // samedi + dimanche
    return lang === 'fr' ? `Week-end des ${startTxt} et ${dayMonth(last)} ${year}` : `Weekend of ${startTxt}–${dayMonth(last)} ${year}`;
  const wd = (iso: string) => fmt(iso, { weekday: 'long' });
  if (days === 1) // vendredi + samedi
    return lang === 'fr' ? cap(`${wd(first)} ${startTxt} et ${wd(last)} ${dayMonth(last)} ${year}`) : `${wd(first)} ${startTxt} and ${wd(last)} ${dayMonth(last)} ${year}`;
  return cap(`${wd(first)} ${startTxt} → ${wd(last)} ${dayMonth(last)} ${year}`); // vendredi → dimanche
}

// ── Exports (sélection affichée) ─────────────────────────────────────────────
function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function tablesText(tables: TournamentData[]) {
  return tables.map(t => t.type === 'MEN' ? 'Hommes' : t.type === 'WOMEN' ? 'Dames' : t.type === 'MIXED' ? 'Mixte' : t.category).join(' / ');
}

function exportIcs(events: EventRow[]) {
  const ymd = (iso: string) => iso.replace(/-/g, '');
  const nextDay = (iso: string) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
  const esc = (s: string) => s.replace(/[\\;,]/g, m => '\\' + m);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mauritius Padel League//Calendrier 2027//FR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:MPL 2027'];
  for (const e of events) {
    const club = MPL_CLUBS.find(c => c.id === e.club_id);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.key}-2027@padelleague.mu`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(e.date)}`,
      `DTEND;VALUE=DATE:${ymd(nextDay(e.end_date ?? e.date))}`,
      `SUMMARY:${esc(`MPL ${e.label} — ${e.club_name}`)}`,
      `LOCATION:${esc(`${e.club_name}${club?.city ? ', ' + club.city : ''}, Maurice`)}`,
      `DESCRIPTION:${esc(`Tableaux : ${tablesText(e.tables)} · Région ${e.region} · Épreuve ${e.key}`)}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  download('MPL_2027_calendrier.ics', lines.join('\r\n'), 'text/calendar;charset=utf-8');
}

function exportCsv(events: EventRow[]) {
  const header = ['Date début', 'Date fin', 'Club', 'Région', 'Catégorie', 'Tableaux', 'Identifiant'];
  const rows = events.map(e => [e.date, e.end_date ?? e.date, e.club_name, e.region, e.label, tablesText(e.tables), e.key]);
  const csv = [header, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  download('MPL_2027_calendrier.csv', '﻿' + csv, 'text/csv;charset=utf-8');
}

const CAT_ORDER = ['M25', 'M50', 'M100', 'M250', 'M500', 'M1000', 'M1500', 'MIXED', 'JUNIOR'];
// Ordre d'affichage dans un week-end : majeurs d'abord, puis niveaux décroissants, Mixte, Junior
const WEEKEND_ORDER = ['M1500', 'M1000', 'M500', 'M250', 'M100', 'M50', 'M25', 'MIXED', 'JUNIOR'];
const splitParam = (v: string | null) => (v ? v.split(',').filter(Boolean) : []);

// ── Page principale ────────────────────────────────────────────────────────────
export default function Calendrier() {
  const { lang } = useI18n();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();
  useSeo({
    title: "Calendrier des Tournois Padel Maurice 2027",
    description: `Calendrier MPL 2027 : ${MPL_EVENT_COUNT} épreuves dans ${MPL_CLUBS.length} clubs. M25, M50, M100, M250, M500, M1000, M1500, Mixte 250/500, Junior.`,
    keywords: "calendrier padel mauritius, tournoi padel 2027, padel tournament mauritius schedule",
    canonical: "https://padelleague.mu/#/calendrier",
  });

  // ── États filtres (initialisés depuis l'URL : ?cat=M1500&club=moka-rangers&month=03&weekend=2027-03-13) ──
  const initialClub = MPL_CLUBS.find(c => c.slug === searchParams.get('club'))?.id ?? 'all';
  const [region,   setRegion]   = useState(searchParams.get('region') ?? 'all');
  const [category, setCategory] = useState<string[]>(splitParam(searchParams.get('cat')));
  const [division, setDivision] = useState(searchParams.get('genre') ?? 'all');
  const [status,   setStatus]   = useState('all');
  const [month,    setMonth]    = useState<string[]>(splitParam(searchParams.get('month')));
  const [club,     setClub]     = useState<string>(initialClub);
  const [weekend,  setWeekend]  = useState<string | null>(searchParams.get('weekend'));
  const [search,   setSearch]   = useState(searchParams.get('q') ?? '');
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir,   setSortDir]   = useState<SortDir>('asc');
  const [selectedCalendar, setSelectedCalendar] = useState<OfficialCalendarAsset | null>(null);
  const [showFilters, setShowFilters] = useState(false); // mobile : filtres repliés par défaut

  // Les filtres sont reflétés dans l'URL : un lien filtré peut être partagé.
  useEffect(() => {
    const p = new URLSearchParams();
    if (category.length) p.set('cat', category.join(','));
    if (month.length) p.set('month', month.join(','));
    if (region !== 'all') p.set('region', region);
    if (division !== 'all') p.set('genre', division);
    const clubSlug = MPL_CLUBS.find(c => c.id === club)?.slug;
    if (clubSlug) p.set('club', clubSlug);
    if (weekend) p.set('weekend', weekend);
    if (search.trim()) p.set('q', search.trim());
    if (p.toString() !== searchParams.toString()) setSearchParams(p, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, month, region, division, club, weekend, search]);

  const { tournaments, loading } = useTournaments({
    region, category, division, status, month, club_id: club === 'all' ? undefined : club,
  });

  const toggleInArray = (arr: string[], val: string) =>
    arr.includes(val) ? arr.filter(x => x !== val) : [...arr, val];

  // ── Recherche + regroupement par épreuve + tri ──
  const events = useMemo(() => {
    let res = tournaments;
    if (weekend) res = res.filter(t => weekendOf(t) === weekend);
    if (search.trim()) {
      const q = search.toLowerCase();
      res = res.filter(t =>
        t.name.toLowerCase().includes(q) ||
        t.club_name.toLowerCase().includes(q) ||
        t.region.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    }
    const grouped = groupEvents(res);
    const dir = sortDir === 'asc' ? 1 : -1;
    const value = (e: EventRow): string | number => {
      switch (sortField) {
        case 'name': return e.name.toLowerCase();
        case 'region': return e.region;
        case 'category': return CAT_ORDER.indexOf(e.category) * 1000 + Number(e.label.replace(/\D/g, '') || 0);
        case 'status': return e.status;
        case 'teams_registered': return e.registered;
        default: return e.weekend;
      }
    };
    return grouped.sort((a, b) => {
      const va = value(a), vb = value(b);
      if (va < vb) return -dir;
      if (va > vb) return dir;
      // ordre stable : date, puis catégorie décroissante (les majeurs en tête du week-end), puis club
      return a.weekend.localeCompare(b.weekend)
        || a.date.localeCompare(b.date) // vendredi, puis samedi, puis dimanche
        || WEEKEND_ORDER.indexOf(a.category) - WEEKEND_ORDER.indexOf(b.category)
        || a.club_name.localeCompare(b.club_name);
    });
  }, [tournaments, search, weekend, sortField, sortDir]);

  const tableCount = useMemo(() => events.reduce((s, e) => s + e.tables.length, 0), [events]);
  const weekendCount = useMemo(() => new Set(events.map(e => e.weekend)).size, [events]);
  const clubCount = useMemo(() => new Set(events.map(e => e.club_id)).size, [events]);
  const openCount = useMemo(() => events.filter(e => e.status === 'open').length, [events]);
  const total = events.length;
  const groupByWeekend = sortField === 'date';

  const handleSort = (f: SortField) => {
    if (f === sortField) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(f); setSortDir('asc'); }
  };

  const activeCount = [region, division, status, club].filter(f => f !== 'all').length
    + (category.length ? 1 : 0) + (month.length ? 1 : 0) + (search ? 1 : 0) + (weekend ? 1 : 0);

  const clearAll = () => {
    setRegion('all'); setCategory([]); setDivision('all'); setStatus('all'); setMonth([]);
    setClub('all'); setWeekend(null); setSearch('');
  };

  // Affiche officielle des M1000 / M1500 ; « Voir le week-end » filtre cette même page.
  const renderPoster = (e: EventRow, width: number) => {
    const major = findMajor(e);
    return major && <MajorPosterThumb major={major} width={width} fr={lang === 'fr'} onWeekend={wk => { clearAll(); setWeekend(wk); }} />;
  };

  const resultsPathForTournament = (t: { club_name: string; date: string; division?: string; type?: string }) => {
    const rawDivision = (t.division || t.type || '').toLowerCase();
    const division = rawDivision.includes('mixed') ? 'mixed'
      : rawDivision.includes('junior') ? 'junior'
      : rawDivision.includes('women') || rawDivision.includes('dames') ? 'women'
      : rawDivision.includes('men') || rawDivision.includes('hommes') ? 'men'
      : 'all';
    const params = new URLSearchParams({ q: t.club_name, date: t.date });
    if (division !== 'all') params.set('division', division);
    return `${ROUTE_PATHS.RESULTS}?${params.toString()}`;
  };

  const today = new Date().toISOString().slice(0, 10);

  // ── Cellule statut (commune tableau / cartes) ──
  const renderStatus = (e: EventRow) => {
    const first = e.tables[0];
    const isToday = e.date <= today && today <= (e.end_date ?? e.date);
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px' }}>
        {isToday ? (
          <span style={{
            display: 'inline-flex', alignItems: 'center', gap: '4px',
            background: 'rgba(74,213,105,0.15)', color: '#4ad569', border: '1px solid rgba(74,213,105,0.4)',
            borderRadius: '6px', padding: '3px 8px', fontSize: '10px', fontWeight: 800, animation: 'pulse 1.5s infinite',
          }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#4ad569', display: 'inline-block' }} />
            {lang === 'fr' ? 'En cours' : 'Live'}
          </span>
        ) : (
          <StatusBadge
            status={e.status}
            lang={lang}
            isAppOnly={isAppRegistration(e.category)}
            whatsappUrl={getClubWhatsApp(e.club_id, e.club_name)}
            contactName={MPL_CLUBS.find(c => c.id === e.club_id)?.contact}
            registerHref={`#${ROUTE_PATHS.PLAYER_SPACE}?tournament=${first.id}`}
          />
        )}
        {(e.hasResults || e.status === 'completed') && (
          <button
            onClick={() => navigate(resultsPathForTournament(e.tables.find(t => t.has_results) ?? first))}
            style={{
              display: 'flex', alignItems: 'center', gap: '3px',
              background: e.hasResults ? 'rgba(245,158,11,0.1)' : 'rgba(100,100,100,0.1)',
              color: e.hasResults ? '#f59e0b' : '#666',
              border: e.hasResults ? '1px solid rgba(245,158,11,0.25)' : '1px solid rgba(255,255,255,0.08)',
              borderRadius: '6px', padding: '3px 8px', fontSize: '10px', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
            }}
          >
            <Award size={10} /> {lang === 'fr' ? 'Résultats' : 'Results'}{e.hasResults ? ' ✓' : ''}
          </button>
        )}
      </div>
    );
  };

  // ── Regroupement par week-end ──
  const groups = useMemo(() => {
    if (!groupByWeekend) return [{ weekend: '', items: events }];
    const out: { weekend: string; items: EventRow[] }[] = [];
    for (const e of events) {
      const last = out[out.length - 1];
      if (last && last.weekend === e.weekend) last.items.push(e);
      else out.push({ weekend: e.weekend, items: [e] });
    }
    return out;
  }, [events, groupByWeekend]);

  const WeekendHeader = ({ wk, items }: { wk: string; items: EventRow[] }) => {
    const major = items.find(e => e.category === 'M1000' || e.category === 'M1500');
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <span style={{ color: 'white', fontWeight: 800, fontSize: '14px' }}>{weekendTitle(wk, lang, items)}</span>
        <span style={{ color: '#606060', fontSize: '12px' }}>
          {items.length} {lang === 'fr' ? (items.length > 1 ? 'épreuves' : 'épreuve') : (items.length > 1 ? 'events' : 'event')}
        </span>
        {major && (
          <span style={{ color: CAT_COLORS[major.category], background: `${CAT_COLORS[major.category]}1a`, border: `1px solid ${CAT_COLORS[major.category]}55`, borderRadius: '999px', padding: '2px 9px', fontSize: '11px', fontWeight: 800 }}>
            ★ {major.label} {major.club_name} · {lang === 'fr' ? 'dès le vendredi' : 'from Friday'}
          </span>
        )}
        {!weekend && (
          <button onClick={() => setWeekend(wk)} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: '#4ad569', fontSize: '11px', fontWeight: 700, cursor: 'pointer', padding: 0 }}>
            {lang === 'fr' ? 'Voir ce week-end seul' : 'This weekend only'} →
          </button>
        )}
      </div>
    );
  };

  // En-têtes de colonne du tableau
  const COLUMNS: { key: SortField; label_fr: string; label_en: string; align?: 'right' | 'center'; width?: string }[] = [
    { key: 'date',             label_fr: 'Date',        label_en: 'Date',       width: '110px' },
    { key: 'name',             label_fr: 'Épreuve',     label_en: 'Event'                      },
    { key: 'region',           label_fr: 'Région',      label_en: 'Region',     width: '90px'  },
    { key: 'category',         label_fr: 'Catégorie',   label_en: 'Category',   width: '100px', align: 'center' },
    { key: 'status',           label_fr: 'Statut',      label_en: 'Status',     width: '110px', align: 'center' },
    { key: 'teams_registered', label_fr: '● Inscrits',  label_en: '● Entries',  width: '90px', align: 'right'  },
  ];

  const pillLabelStyle: React.CSSProperties = { color: '#505050', fontSize: '11px', fontWeight: 700, minWidth: '68px', display: 'flex', alignItems: 'center', gap: '4px' };
  const actionBtn: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', gap: '7px', padding: '8px 13px', borderRadius: '9px',
    border: '1px solid rgba(74,213,105,0.3)', background: 'rgba(74,213,105,0.08)', color: '#4ad569',
    fontSize: '12px', fontWeight: 800, cursor: 'pointer',
  };

  return (
    <Layout>
      <section style={{ padding: isMobile ? '72px 14px 80px' : '80px 24px 80px', minHeight: '80vh', position: 'relative', overflowY: 'hidden', overflowX: 'hidden', background: 'linear-gradient(180deg, #0a0a0a 0%, #0d0d0d 100%)' }}>
        <DotWaveBackground variant="corner-br" opacity={0.09} animate={false} />
        <div style={{ position: 'absolute', top: 64, left: 0, right: 0, height: '1px', background: 'linear-gradient(90deg, transparent 0%, rgba(74,213,105,0.18) 50%, transparent 100%)' }} />
        <div style={{ maxWidth: '1400px', margin: '0 auto' }}>

          {/* ── Header ── */}
          <div style={{ marginBottom: '24px' }}>
            <h1 style={{ fontSize: 'clamp(24px,4vw,42px)', fontWeight: 900, color: 'white', margin: '0 0 6px', letterSpacing: '-0.5px' }}>
              {lang === 'fr' ? '📅 Calendrier 2027' : '📅 2027 Calendar'}
            </h1>
            <p style={{ color: '#707070', fontSize: '14px', margin: '0 0 18px' }}>
              {lang === 'fr'
                ? `Calendrier officiel du 27 novembre 2026, mis à jour le ${longDate(MPL_CALENDAR_UPDATED, 'fr')} · ${MPL_EVENT_COUNT} épreuves · ${MPL_CLUBS.length} clubs · du ${longDate(MPL_SEASON_START, 'fr', false)} au ${longDate(MPL_SEASON_END, 'fr')}`
                : `Official calendar of 27 November 2026, updated ${longDate(MPL_CALENDAR_UPDATED, 'en')} · ${MPL_EVENT_COUNT} events · ${MPL_CLUBS.length} clubs · ${longDate(MPL_SEASON_START, 'en', false)} to ${longDate(MPL_SEASON_END, 'en')}`}
            </p>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '18px' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '7px 12px', borderRadius: '999px', border: '1px solid rgba(250,204,21,0.35)', background: 'rgba(250,204,21,0.08)', color: '#facc15', fontSize: '12px', fontWeight: 800 }}>
                {lang === 'fr'
                  ? 'Nouveau 2027 : M1500 (Masters) du vendredi au dimanche · M1000 sur vendredi + samedi · Mixte 250 et Mixte 500'
                  : 'New in 2027: M1500 (Masters) Friday to Sunday · M1000 on Friday + Saturday · Mixed 250 and Mixed 500'}
              </span>
              <button
                onClick={() => navigate(ROUTE_PATHS.SEEDING)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '7px 12px', borderRadius: '999px', border: '1px solid rgba(245,158,11,0.3)', background: 'rgba(245,158,11,0.08)', color: '#fbbf24', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
              >
                <Award size={13} />
                {lang === 'fr' ? 'Têtes de série : classement officiel du mois précédent →' : "Seeds: previous month's official ranking →"}
              </button>
            </div>

            {/* Chiffres de la sélection */}
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              {[
                { label: lang === 'fr' ? 'Épreuves' : 'Events', val: total, color: '#4ad569' },
                { label: lang === 'fr' ? 'Tableaux' : 'Draws', val: tableCount, color: '#a0a0a0' },
                { label: lang === 'fr' ? 'Week-ends' : 'Weekends', val: weekendCount, color: '#c084fc' },
                { label: 'Clubs', val: clubCount, color: '#60a5fa' },
                ...(openCount ? [{ label: lang === 'fr' ? 'Inscriptions' : 'Open', val: openCount, color: '#4ad569' }] : []),
              ].map(({ label, val, color }) => (
                <div key={label} style={{
                  background: 'rgba(255,255,255,0.04)', border: `1px solid ${color}22`,
                  borderRadius: '10px', padding: '7px 14px', display: 'flex', alignItems: 'center', gap: '8px',
                }}>
                  <span style={{ color, fontWeight: 800, fontSize: '16px', fontFamily: 'JetBrains Mono,monospace' }}>{val}</span>
                  <span style={{ color: '#606060', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{label}</span>
                </div>
              ))}
              {loading && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#4ad569', fontSize: '12px' }}>
                  <RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} />
                  {lang === 'fr' ? 'Chargement…' : 'Loading…'}
                </div>
              )}
            </div>
          </div>

          {/* ── Filtres ── */}
          <GlassCard style={{ padding: isMobile ? '14px' : '16px 20px', marginBottom: '16px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>

              {/* Ligne 1 : Recherche + Club + Clear */}
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ position: 'relative', flex: '1', minWidth: '200px', maxWidth: '360px' }}>
                  <Search size={13} style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: '#505050' }} />
                  <input
                    type="text"
                    placeholder={lang === 'fr' ? 'Rechercher club, catégorie…' : 'Search club, category…'}
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    style={{
                      width: '100%', padding: '8px 32px 8px 34px', boxSizing: 'border-box',
                      background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: '8px', color: 'white', fontSize: '13px', outline: 'none',
                    }}
                  />
                  {search && (
                    <button onClick={() => setSearch('')} style={{
                      position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)',
                      background: 'none', border: 'none', color: '#505050', cursor: 'pointer', padding: '2px',
                    }}>
                      <X size={12} />
                    </button>
                  )}
                </div>
                <select
                  value={club}
                  onChange={e => setClub(e.target.value)}
                  aria-label={lang === 'fr' ? 'Filtrer par club' : 'Filter by club'}
                  style={{
                    padding: '8px 10px', borderRadius: '8px', fontSize: '13px', minWidth: '200px', flex: isMobile ? '1' : undefined,
                    background: club !== 'all' ? 'rgba(74,213,105,0.12)' : 'rgba(255,255,255,0.05)',
                    color: club !== 'all' ? '#4ad569' : '#c0c0c0',
                    border: club !== 'all' ? '1px solid rgba(74,213,105,0.35)' : '1px solid rgba(255,255,255,0.1)',
                  }}
                >
                  <option value="all" style={{ background: '#111', color: 'white' }}>{lang === 'fr' ? 'Tous les clubs' : 'All clubs'}</option>
                  {MPL_CLUBS.slice().sort((a, b) => a.name.localeCompare(b.name)).map(c => (
                    <option key={c.id} value={c.id} style={{ background: '#111', color: 'white' }}>{c.name} ({c.total_events})</option>
                  ))}
                </select>
                {weekend && (
                  <button onClick={() => setWeekend(null)} style={{
                    display: 'flex', alignItems: 'center', gap: '6px', padding: '7px 12px', borderRadius: '8px',
                    background: 'rgba(192,132,252,0.12)', color: '#c084fc', border: '1px solid rgba(192,132,252,0.3)',
                    fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                  }}>
                    {lang === 'fr' ? 'Week-end du ' : 'Weekend of '}{weekendTitle(weekend, lang).replace(/^\S+\s/, '')} <X size={12} />
                  </button>
                )}
                {activeCount > 0 && (
                  <button onClick={clearAll} style={{
                    background: 'rgba(255,107,107,0.1)', color: '#ff6b6b',
                    border: '1px solid rgba(255,107,107,0.25)', borderRadius: '8px',
                    padding: '7px 14px', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
                    display: 'flex', alignItems: 'center', gap: '5px',
                  }}>
                    <X size={12} />
                    {lang === 'fr' ? `Effacer filtres (${activeCount})` : `Clear filters (${activeCount})`}
                  </button>
                )}
                {isMobile && (
                  <button onClick={() => setShowFilters(v => !v)} style={{
                    display: 'flex', alignItems: 'center', gap: '6px', padding: '7px 12px', borderRadius: '8px',
                    background: showFilters ? 'rgba(74,213,105,0.12)' : 'rgba(255,255,255,0.05)',
                    color: showFilters ? '#4ad569' : '#c0c0c0',
                    border: '1px solid rgba(255,255,255,0.1)', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                  }}>
                    <Filter size={12} />
                    {lang === 'fr' ? 'Filtres' : 'Filters'}
                    {showFilters ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                  </button>
                )}
              </div>

              {(!isMobile || showFilters) && (<>
              {/* Région */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={pillLabelStyle}><MapPin size={11} />{lang === 'fr' ? 'RÉGION' : 'REGION'}</span>
                {REGIONS.map(r => {
                  const cfg = r !== 'all' ? REGION_CONFIG[r as Region] : null;
                  return (
                    <FilterPill key={r}
                      label={r === 'all' ? (lang === 'fr' ? 'Toutes' : 'All') : r}
                      active={region === r}
                      color={cfg ? cfg.color : '#4ad569'}
                      bg={cfg ? cfg.bg : 'rgba(74,213,105,0.15)'}
                      onClick={() => setRegion(r)}
                    />
                  );
                })}
              </div>

              {/* Catégorie (multi-select) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={pillLabelStyle}><Trophy size={11} />{lang === 'fr' ? 'CATÉG.' : 'CATEG.'}</span>
                <FilterPill label={lang === 'fr' ? 'Toutes' : 'All'} active={category.length === 0}
                  color="#4ad569" bg="rgba(74,213,105,0.15)"
                  onClick={() => setCategory([])} />
                {CATEGORIES.filter(c => c !== 'all').map(c => (
                  <FilterPill key={c}
                    label={CAT_LABELS[c] ?? c}
                    active={category.includes(c)}
                    color={CAT_COLORS[c] ?? '#4ad569'}
                    bg={`${CAT_COLORS[c] ?? '#4ad569'}20`}
                    onClick={() => setCategory(prev => toggleInArray(prev, c))}
                  />
                ))}
              </div>

              {/* Genre */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={pillLabelStyle}><Users size={11} />{lang === 'fr' ? 'TABLEAU' : 'DRAW'}</span>
                {[
                  { key: 'all',    label_fr: 'Tous',   label_en: 'All',    color: '#4ad569' },
                  { key: 'men',    label_fr: 'Hommes', label_en: 'Men',    color: '#60a5fa' },
                  { key: 'women',  label_fr: 'Dames',  label_en: 'Women',  color: '#ec4899' },
                  { key: 'mixed',  label_fr: 'Mixte',  label_en: 'Mixed',  color: '#a78bfa' },
                  { key: 'junior', label_fr: 'Junior', label_en: 'Junior', color: '#fb923c' },
                ].map(g => (
                  <FilterPill key={g.key}
                    label={lang === 'fr' ? g.label_fr : g.label_en}
                    active={division === g.key}
                    color={g.color}
                    bg={`${g.color}26`}
                    onClick={() => setDivision(g.key)}
                  />
                ))}
              </div>

              {/* Mois (multi-select) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={pillLabelStyle}><Calendar size={11} />{lang === 'fr' ? 'MOIS' : 'MONTH'}</span>
                <FilterPill label={lang === 'fr' ? 'Tous' : 'All'} active={month.length === 0}
                  color="#4ad569" bg="rgba(74,213,105,0.15)"
                  onClick={() => setMonth([])} />
                {Object.keys(MONTHS_FR).sort().map(k => (
                  <FilterPill key={k}
                    label={lang === 'fr' ? MONTHS_FR_SHORT[k] : MONTHS_EN_SHORT[k]}
                    active={month.includes(k)}
                    color="#c084fc" bg="rgba(192,132,252,0.15)"
                    onClick={() => setMonth(prev => toggleInArray(prev, k))}
                  />
                ))}
              </div>

              {/* Statut */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={pillLabelStyle}><Filter size={11} />{lang === 'fr' ? 'STATUT' : 'STATUS'}</span>
                {STATUSES.map(s => {
                  const sc = STATUS_CONFIG[s];
                  return (
                    <FilterPill key={s}
                      label={s === 'all' ? (lang === 'fr' ? 'Tous' : 'All') : (lang === 'fr' ? sc?.label_fr : sc?.label_en) ?? s}
                      active={status === s}
                      color={sc ? sc.color : '#4ad569'}
                      bg={sc ? sc.bg : 'rgba(74,213,105,0.15)'}
                      onClick={() => setStatus(s)}
                    />
                  );
                })}
              </div>
              </>)}
            </div>
          </GlassCard>

          {/* ── Barre résultats + exports ── */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
            <span style={{ color: '#707070', fontSize: '13px' }}>
              {total} {lang === 'fr' ? (total > 1 ? 'épreuves' : 'épreuve') : (total > 1 ? 'events' : 'event')}
              {activeCount > 0 && <span style={{ color: '#4ad569' }}>{lang === 'fr' ? ' — filtrées' : ' — filtered'}</span>}
              {groupByWeekend && <span style={{ color: '#4a4a4a' }}>{lang === 'fr' ? ' · groupées par week-end' : ' · grouped by weekend'}</span>}
            </span>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button style={actionBtn} disabled={!total} onClick={() => exportIcs(events)} title={lang === 'fr' ? 'Fichier .ics pour Google Agenda, Outlook, iPhone' : '.ics file for Google Calendar, Outlook, iPhone'}>
                <CalendarPlus size={14} /> {lang === 'fr' ? 'Ajouter à mon agenda' : 'Add to my calendar'}
              </button>
              <button style={{ ...actionBtn, color: '#c0c0c0', borderColor: 'rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)' }} disabled={!total} onClick={() => exportCsv(events)}>
                <FileSpreadsheet size={14} /> Excel (CSV)
              </button>
              <a href={FULL_CALENDAR_PDF} target="_blank" rel="noopener noreferrer" download="Calendrier MPL 2027.pdf"
                style={{ ...actionBtn, color: '#c0c0c0', borderColor: 'rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', textDecoration: 'none' }}>
                <Download size={14} /> {lang === 'fr' ? 'Calendrier complet (PDF)' : 'Full calendar (PDF)'}
              </a>
            </div>
          </div>

          {/* ── LISTE ── */}
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {[...Array(12)].map((_, i) => (
                <div key={i} style={{ height: '46px', background: 'rgba(255,255,255,0.025)', borderRadius: '6px', animation: 'pulse 1.6s infinite' }} />
              ))}
            </div>
          ) : total === 0 ? (
            <div style={{ textAlign: 'center', padding: '60px 20px' }}>
              <div style={{ fontSize: '48px', marginBottom: '14px' }}>🔍</div>
              <p style={{ color: '#606060', fontSize: '15px', marginBottom: '16px' }}>
                {lang === 'fr' ? 'Aucune épreuve trouvée' : 'No events found'}
              </p>
              <button onClick={clearAll} style={{
                background: 'rgba(74,213,105,0.1)', color: '#4ad569',
                border: '1px solid rgba(74,213,105,0.3)', borderRadius: '8px',
                padding: '8px 20px', fontSize: '13px', cursor: 'pointer',
              }}>
                {lang === 'fr' ? 'Réinitialiser les filtres' : 'Reset filters'}
              </button>
            </div>
          ) : isMobile ? (
            /* ── Vue mobile : cartes ── */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              {groups.map(g => (
                <div key={g.weekend || 'all'}>
                  {g.weekend && (
                    <div style={{ padding: '0 2px 8px', borderBottom: '1px solid rgba(74,213,105,0.15)', marginBottom: '8px' }}>
                      <WeekendHeader wk={g.weekend} items={g.items} />
                    </div>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {g.items.map(e => {
                      const c = CAT_COLORS[e.category === 'MIXED' ? `MX${e.label.replace(/\D/g, '')}` : e.category] ?? '#4ad569';
                      return (
                        <div key={e.key} style={{
                          border: '1px solid rgba(255,255,255,0.07)', borderLeft: `3px solid ${c}`, borderRadius: '10px',
                          background: 'rgba(255,255,255,0.025)', padding: '11px 12px', display: 'flex', gap: '10px', alignItems: 'center',
                        }}>
                          {renderPoster(e, 64)}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
                              <span style={{ color: c, fontWeight: 900, fontSize: '13px' }}>{e.label}</span>
                              <span style={{ color: '#808080', fontSize: '11px', fontFamily: 'JetBrains Mono,monospace' }}>{formatEventDate(e, lang)}</span>
                            </div>
                            <div style={{ color: 'white', fontWeight: 600, fontSize: '13px', marginBottom: '5px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>{e.club_name}<SundayTag e={e} lang={lang} /></div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <TableTags tables={e.tables} />
                              <span style={{ color: REGION_CONFIG[e.region as Region]?.color ?? '#888', fontSize: '11px', fontWeight: 600 }}>{e.region}</span>
                            </div>
                          </div>
                          {renderStatus(e)}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* ── Vue ordinateur : tableau ── */
            <div style={{ overflowX: 'auto', borderRadius: '12px', border: '1px solid rgba(74,213,105,0.1)' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '860px', fontSize: '13px' }}>
                <thead>
                  <tr style={{ background: 'rgba(74,213,105,0.05)', borderBottom: '1px solid rgba(74,213,105,0.15)' }}>
                    {COLUMNS.map(col => (
                      <th
                        key={col.key}
                        onClick={() => handleSort(col.key)}
                        style={{
                          padding: '11px 14px', textAlign: col.align ?? 'left',
                          color: sortField === col.key ? '#4ad569' : '#505050',
                          fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.8px',
                          width: col.width, cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap',
                          borderRight: '1px solid rgba(255,255,255,0.03)',
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          {lang === 'fr' ? col.label_fr : col.label_en}
                          {sortField === col.key
                            ? (sortDir === 'asc' ? <ChevronUp size={11} /> : <ChevronDown size={11} />)
                            : <ChevronDown size={11} style={{ opacity: 0.2 }} />}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {groups.map(g => (
                    <React.Fragment key={g.weekend || 'all'}>
                      {g.weekend && (
                        <tr style={{ background: 'rgba(74,213,105,0.035)', borderTop: '1px solid rgba(74,213,105,0.14)', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                          <td colSpan={COLUMNS.length} style={{ padding: '9px 14px' }}>
                            <WeekendHeader wk={g.weekend} items={g.items} />
                          </td>
                        </tr>
                      )}
                      {g.items.map((e, i) => {
                        const catKey = e.category === 'MIXED' ? `MX${e.label.replace(/\D/g, '')}` : e.category;
                        const catC = CAT_COLORS[catKey] ?? '#4ad569';
                        const regC = REGION_CONFIG[e.region as Region]?.color ?? '#a0a0a0';
                        const zebra = i % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.015)';
                        return (
                          <tr
                            key={e.key}
                            style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', background: zebra, transition: 'background 0.12s' }}
                            onMouseEnter={ev => (ev.currentTarget.style.background = `${catC}08`)}
                            onMouseLeave={ev => (ev.currentTarget.style.background = zebra)}
                          >
                            <td style={{ padding: '10px 14px', color: '#808080', fontFamily: 'JetBrains Mono,monospace', fontSize: '12px', whiteSpace: 'nowrap', borderRight: '1px solid rgba(255,255,255,0.03)' }}>
                              {formatEventDate(e, lang)}
                              {e.end_date && (
                                <div style={{ color: '#facc15', fontSize: '10px', fontWeight: 700, marginTop: '2px' }}>
                                  {String(e.category) === 'M1500' ?(lang === 'fr' ? 'Ven → Dim' : 'Fri → Sun') : (lang === 'fr' ? 'Ven + Sam' : 'Fri + Sat')}
                                </div>
                              )}
                            </td>
                            <td style={{ padding: '10px 14px', borderRight: '1px solid rgba(255,255,255,0.03)' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                              {renderPoster(e, 76)}
                              <div style={{ minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '3px', flexWrap: 'wrap' }}>
                                <span style={{ fontSize: '13px', color: 'white', fontWeight: 600 }}>{e.club_name}</span>
                                <TableTags tables={e.tables} />
                                <SundayTag e={e} lang={lang} />
                              </div>
                              <button
                                onClick={() => setClub(e.club_id)}
                                style={{ background: 'none', border: 'none', padding: 0, color: '#555', fontSize: '11px', cursor: 'pointer' }}
                                title={lang === 'fr' ? 'Voir toutes les épreuves de ce club' : 'See all events of this club'}
                              >
                                {lang === 'fr' ? 'Toutes les épreuves du club →' : 'All club events →'}
                              </button>
                              </div>
                              </div>
                            </td>
                            <td style={{ padding: '10px 14px', whiteSpace: 'nowrap', borderRight: '1px solid rgba(255,255,255,0.03)' }}>
                              <span style={{ color: regC, fontWeight: 600, fontSize: '12px' }}>{e.region}</span>
                            </td>
                            <td style={{ padding: '10px 14px', textAlign: 'center', borderRight: '1px solid rgba(255,255,255,0.03)' }}>
                              <CatBadge cat={catKey === 'JUNIOR' ? 'JUNIOR' : catKey} />
                            </td>
                            <td style={{ padding: '10px 14px', textAlign: 'center', borderRight: '1px solid rgba(255,255,255,0.03)' }}>
                              {renderStatus(e)}
                            </td>
                            <td style={{ padding: '10px 14px', textAlign: 'right', borderRight: '1px solid rgba(255,255,255,0.03)' }}>
                              {e.registered > 0 ? (
                                <span style={{ fontFamily: 'JetBrains Mono,monospace', fontSize: '12px', color: e.hasResults ? '#4ad569' : '#a0a0a0', fontWeight: 600 }}>
                                  {e.registered}
                                </span>
                              ) : (
                                <span style={{ color: '#333', fontSize: '12px' }}>—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ── Calendriers officiels en image ── */}
          <GlassCard style={{
            padding: 'clamp(16px, 2.3vw, 24px)',
            marginTop: '26px',
            border: '1px solid rgba(74,213,105,0.35)',
            background: 'linear-gradient(180deg, rgba(74,213,105,0.055), rgba(255,255,255,0.025))',
            overflow: 'hidden',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '18px', marginBottom: '18px', flexWrap: 'wrap' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '9px', color: '#4ad569', fontSize: '12px', fontWeight: 900, letterSpacing: '0.6px', textTransform: 'uppercase' }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#4ad569', boxShadow: '0 0 12px rgba(74,213,105,0.7)' }} />
                  {lang === 'fr' ? 'Calendriers officiels par catégorie' : 'Official calendars by category'}
                </div>
                <p style={{ margin: '7px 0 0', color: '#9a9a9a', fontSize: '14px', lineHeight: 1.5, maxWidth: '680px' }}>
                  {lang === 'fr'
                    ? 'Ouvre le visuel en grand ou télécharge le PDF officiel.'
                    : 'Open the visual full size or download the official PDF.'}
                </p>
              </div>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#9a9a9a', fontSize: '12px', whiteSpace: 'nowrap', border: '1px solid rgba(255,255,255,0.09)', borderRadius: '999px', padding: '7px 10px', background: 'rgba(0,0,0,0.18)' }}>
                <Calendar size={14} color="#4ad569" />
                {OFFICIAL_CALENDARS.length} {lang === 'fr' ? 'calendriers' : 'calendars'}
              </span>
            </div>
            {/* Calendrier complet (PDF, un mois par page) */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '14px', flexWrap: 'wrap', marginBottom: '16px', padding: '14px 16px', borderRadius: '12px', border: '1px solid rgba(74,213,105,0.3)', background: 'rgba(0,0,0,0.25)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <Calendar size={22} color="#4ad569" />
                <div>
                  <div style={{ color: 'white', fontWeight: 800, fontSize: '15px' }}>{lang === 'fr' ? 'Calendrier complet 2027' : 'Full 2027 calendar'}</div>
                  <div style={{ color: '#8a8a8a', fontSize: '12.5px' }}>
                    {lang === 'fr'
                      ? `${MPL_EVENT_COUNT} épreuves · ${MPL_CLUBS.length} clubs · un mois par page · PDF`
                      : `${MPL_EVENT_COUNT} events · ${MPL_CLUBS.length} clubs · one month per page · PDF`}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <a href={FULL_CALENDAR_PDF} target="_blank" rel="noopener noreferrer"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', padding: '9px 14px', borderRadius: '10px', fontSize: '13px', fontWeight: 800, textDecoration: 'none', color: '#4ad569', border: '1px solid rgba(74,213,105,0.4)', background: 'rgba(74,213,105,0.08)' }}>
                  <Maximize2 size={14} /> {lang === 'fr' ? 'Ouvrir' : 'Open'}
                </a>
                <a href={FULL_CALENDAR_PDF} download="Calendrier MPL 2027.pdf"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', padding: '9px 14px', borderRadius: '10px', fontSize: '13px', fontWeight: 800, textDecoration: 'none', color: '#0a0a0a', background: '#4ad569' }}>
                  <Download size={14} /> {lang === 'fr' ? 'Télécharger' : 'Download'}
                </a>
              </div>
            </div>
            <div style={{
              display: 'grid',
              gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
              gap: isMobile ? '12px' : '14px',
            }}>
              {OFFICIAL_CALENDARS.map(item => (
                <OfficialCalendarCard key={item.id} item={item} lang={lang} isMobile={isMobile} onOpen={() => setSelectedCalendar(item)} />
              ))}
            </div>
          </GlassCard>

          {/* ── Calendriers par club (visuels V4) ── */}
          <GlassCard style={{ padding: 'clamp(16px, 2.3vw, 24px)', marginTop: '18px', border: '1px solid rgba(255,255,255,0.1)', overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '9px', color: '#4ad569', fontSize: '12px', fontWeight: 900, letterSpacing: '0.6px', textTransform: 'uppercase', marginBottom: '6px' }}>
              <MapPin size={14} />
              {lang === 'fr' ? `Calendrier de chaque club (${CLUB_CALENDARS.length})` : `Each club's calendar (${CLUB_CALENDARS.length})`}
            </div>
            <p style={{ margin: '0 0 16px', color: '#9a9a9a', fontSize: '14px' }}>
              {lang === 'fr' ? 'Toutes les épreuves 2027 accueillies par le club, sur un seul visuel.' : 'All 2027 events hosted by the club, on a single visual.'}
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(auto-fill, minmax(min(100%, 210px), 1fr))', gap: '12px' }}>
              {CLUB_CALENDARS.map(item => (
                <OfficialCalendarCard key={item.id} item={item} lang={lang} isMobile={isMobile} onOpen={() => setSelectedCalendar(item)} />
              ))}
            </div>
          </GlassCard>

        </div>
      </section>
      {selectedCalendar && (
        <CalendarLightbox
          item={selectedCalendar}
          list={selectedCalendar.id.startsWith('club-') ? CLUB_CALENDARS : OFFICIAL_CALENDARS}
          lang={lang}
          onClose={() => setSelectedCalendar(null)}
          onSelect={setSelectedCalendar}
        />
      )}
    </Layout>
  );
}
