import { lazy, Suspense, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapPin, Phone, Users, Calendar, ChevronRight, Grid3x3, Star, Image as ImageIcon } from 'lucide-react';
import { DotWaveBackground } from '@/components/DotWaveBackground';
import { Layout, RegionBadge } from '@/components/Layout';
import { useI18n } from '@/hooks/useI18n';
import { useSeo } from '@/hooks/useSeo';
import { useClubs } from '@/hooks/useData';
import { REGION_CONFIG, ROUTE_PATHS } from '@/lib/index';
import type { Region } from '@/lib/index';
import { MPL_TOURNAMENTS, MPL_CLUBS } from '@/data/mpl2027';
import { MajorPosterThumb, accent, findMajor } from '@/components/MajorPoster';

// Carte Leaflet chargee a part : la bibliotheque n'alourdit pas les autres pages.
const ClubsMap = lazy(() => import('@/components/ClubsMap'));

// ─── Mapping logos clubs ────────────────────────────────────────────────────
// Noms de clubs tels qu'ils existent dans mpl2026.ts (insensible à la casse)
// bg: 'dark' = zone fond noir profond | 'color' = logo coloré natif affiché tel quel
// strategy: 'transparent' = logo PNG transparent sur fond sombre (défaut)
//           'white-on-dark' = logo blanc sur fond blanc → affiché sur fond sombre CSS
const CLUB_LOGOS: {
  match: string[];
  src: string;
  bg: 'dark' | 'color';
  filter?: string;
}[] = [
  // ── Caña Beau Plan ────────────────────────────────────────────────────────
  {
    match: ['caña', 'cana padel', 'cana beau plan', 'caña beau plan'],
    src: '/logos/cana-padel.png',
    bg: 'dark',
    filter: 'brightness(1.1)',
  },
  // ── Urban Sport (Grand Baie & Black River) ────────────────────────────────
  {
    match: ['urban sport', 'urban padel'],
    src: '/logos/urban-padel.png',  // URBAN SPORT blanc+jaune sur fond noir natif
    bg: 'dark',
    filter: 'brightness(1.05) saturate(1.1)',
  },
  // ── Club Med Albion ───────────────────────────────────────────────────────
  {
    match: ['club med'],
    src: '/logos/club-med.png',
    bg: 'dark',
    filter: 'brightness(1.2)',
  },
  // ── RM Club Tamarin ───────────────────────────────────────────────────────
  {
    match: ['rm club tamarin'],
    src: '/logos/rm-tamarin.png',   // logo noir natif RN1 TAMARIN, fond supprimé
    bg: 'dark',
    filter: 'brightness(1.15)',
  },
  // ── Hennessy Park Hotel (hors RM Club depuis le 16/12/2026) ────────────────
  {
    match: ['hennessy park hotel', 'hennessy park'],
    src: '/logos/ipadel-hotels.png',  // logo iPadel (Hennessy Park Hotel), fourni par le club le 17/12/2026, tons éclaircis pour fond sombre
    bg: 'dark',
  },
  // ── Port Chambly — The Address (hors RM Club depuis le 16/12/2026) ──────────
  {
    match: ['port chambly', 'the address'],
    src: '/logos/ipadel-hotels.png',  // logo iPadel (Port Chambly), fourni par le club le 17/12/2026, tons éclaircis pour fond sombre
    bg: 'dark',
  },
  // ── I Padel by RM Hennessy & Port Chambly ────────────────────────────────
  {
    match: ['i padel by rm', 'ipadel by rm', 'i padel by rn', 'ipadel by rn', 'rm club hennessy', 'rm club port chambly'],
    src: '/logos/ipadel-rm.png',   // logo noir natif, fond supprimé
    bg: 'dark',
    filter: 'brightness(1.05)',
  },
  // ── RM Club Grand Baie (Forbach) ────────────────────────────────────────────
  {
    match: ['rm club grand baie', 'rm grand baie', 'rm1 grand baie', 'forbach'],
    src: '/logos/rm-club-mauritius.png',  // RN1 CLUB MAURITIUS gris+doré, fond transparent
    bg: 'dark',
    filter: 'brightness(1.1) saturate(1.05)',
  },
  // ── Studio by RM Azuri ────────────────────────────────────────────────────
  {
    match: ['studio by rm', 'studio rm'],
    src: '/logos/studio-rm.png',   // STUDIO doré + "by" script blanc + RM1, fond sombre supprimé
    bg: 'dark',
    filter: 'brightness(1.05)',
  },
  // ── Labourdonnais Mapou ───────────────────────────────────────────────────
  {
    match: ['labourdonnais', 'laboudonnais'],
    src: '/logos/labourdonnais-v2.png',
    bg: 'dark',
    filter: 'brightness(1.1) saturate(1.1)',
  },
  // ── SPARC Cascavelle ──────────────────────────────────────────────────────
  {
    match: ['sparc'],
    src: '/logos/sparc.png',
    bg: 'dark',
    filter: 'brightness(1.05)',
  },
  // ── Isla Padel Grand Baie ─────────────────────────────────────────────────
  {
    match: ['isla padel', 'isla'],
    src: '/logos/isla-padel-v2.png',
    bg: 'dark',
    filter: 'brightness(1.05)',
  },
  // ── Terres Brunes Sports & Leisure ───────────────────────────────────────
  {
    match: ['terres brunes'],
    src: '/logos/terres-brunes.png',
    bg: 'color',
    filter: 'brightness(1.05) saturate(1.1)',
  },
  // ── Mont Choisy Golf ──────────────────────────────────────────────────────
  {
    match: ['mont choisy'],
    src: '/logos/mont-choisy.png',
    bg: 'dark',
    filter: 'brightness(1.05)',
  },
  // ── Oxygen Azuri et Oxygen Dodo Club Curepipe (MY FITNESS SPACE Ltd, même logo) ───────────────────────────────────────────────────────────
  {
    match: ['oxygen'],
    src: '/logos/oxygen.png',
    bg: 'dark',
    filter: 'brightness(1.1)',
  },
  // ── Club House Black River ────────────────────────────────────────────────
  {
    match: ['club house'],
    src: '/logos/club-house-tamarin.png',
    bg: 'dark',
    filter: 'brightness(1.1)',
  },
  // ── Energia Pointe aux Canonniers ─────────────────────────────────────────
  {
    match: ['energia'],
    src: '/logos/energia.png',
    bg: 'dark',
    filter: 'brightness(1.1) saturate(1.1)',
  },
  // ── Moka Rangers — logo officiel 2027 (blanc, fourni le 21/12/2026) ───────
  {
    match: ['moka rangers', 'synergy'],
    src: '/logos/moka-rangers-white-logo.png',
    bg: 'dark',
  },
  // ── Rêve Padel Club (Petit Raffray) — logo rond, coins transparents ───────
  {
    match: ['rêve padel', 'reve padel'],
    src: '/logos/reve-padel.png',
    bg: 'dark',
  },
  // ── Leal Group ────────────────────────────────────────────────────────────
  {
    match: ['leal', 'icn'],
    src: '/logos/leal-group.png',
    bg: 'dark',
    filter: 'brightness(1.1)',
  },
];

// ─── Programme 2027 d'un club (une épreuve H/D = 1) ──────────────────────────
const PROGRAM_ORDER = ['M1500', 'M1000', 'M500', 'M250', 'M100', 'M50', 'M25', 'Mixte 500', 'Mixte 250', 'Junior'];
const PROGRAM_COLORS: Record<string, string> = {
  M1500: '#facc15', M1000: '#ff4d4d', M500: '#e879f9', M250: '#f97316', M100: '#fbbf24',
  M50: '#34d399', M25: '#60a5fa', 'Mixte 500': '#c084fc', 'Mixte 250': '#a78bfa', Junior: '#fb923c',
};
const MONTHS_SHORT = {
  fr: ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};
function shortDate(e: { date: string; end_date?: string }, lang: string) {
  const months = lang === 'en' ? MONTHS_SHORT.en : MONTHS_SHORT.fr;
  const [, m, d] = e.date.split('-');
  if (!e.end_date) return `${Number(d)} ${months[Number(m) - 1]}`;
  return `${Number(d)}–${Number(e.end_date.slice(8))} ${months[Number(e.end_date.slice(5, 7)) - 1]}`;
}

type ClubProgram = {
  counts: { label: string; n: number }[];
  majors: { label: string; date: string; end_date?: string }[];
  first?: { date: string; end_date?: string; label: string };
};

const CLUB_PROGRAMS: Record<string, ClubProgram> = (() => {
  const byClub: Record<string, Map<string, { label: string; date: string; end_date?: string }>> = {};
  for (const t of MPL_TOURNAMENTS) {
    const label = t.type === 'MIXED' ? `Mixte ${t.level ?? ''}`.trim() : t.type === 'JUNIOR' ? 'Junior' : t.category;
    (byClub[t.club_id] ??= new Map()).set(t.event_id ?? t.id, { label, date: t.date, end_date: t.end_date });
  }
  const out: Record<string, ClubProgram> = {};
  for (const [clubId, events] of Object.entries(byClub)) {
    const list = [...events.values()].sort((a, b) => a.date.localeCompare(b.date));
    const counts = PROGRAM_ORDER
      .map(label => ({ label, n: list.filter(e => e.label === label).length }))
      .filter(c => c.n > 0);
    out[clubId] = {
      counts,
      majors: list.filter(e => e.label === 'M1000' || e.label === 'M1500'),
      first: list[0],
    };
  }
  return out;
})();

function getClubLogo(clubName: string) {
  const lower = clubName.toLowerCase();
  return CLUB_LOGOS.find(l => l.match.some(m => lower.includes(m))) ?? null;
}

// ─── ClubLogoZone ────────────────────────────────────────────────────────────
function ClubLogoZone({ name, color }: { name: string; color: string }) {
  const logo = getClubLogo(name);
  const initials = name.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase();

  const bgMap: Record<string, string> = {
    dark:  'rgba(4,4,4,0.9)',
    color: 'rgba(0,0,0,0.55)',
  };

  if (!logo) {
    // Fallback monogramme premium
    return (
      <div style={{
        width: '100%', height: '92px',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: `radial-gradient(ellipse at 50% 60%, ${color}1a 0%, rgba(0,0,0,0.6) 70%)`,
        borderBottom: `1px solid ${color}15`,
        position: 'relative', overflow: 'hidden',
      }}>
        <div style={{ position: 'absolute', top: 7, right: 9, width: 4, height: 4, borderRadius: '50%', background: color, opacity: 0.3 }} />
        <div style={{ position: 'absolute', bottom: 7, left: 9, width: 3, height: 3, borderRadius: '50%', background: color, opacity: 0.2 }} />
        <span style={{
          fontSize: '30px', fontWeight: 900, letterSpacing: '-1px',
          color: color,
          textShadow: `0 0 28px ${color}55`,
          fontFamily: 'system-ui, sans-serif',
          userSelect: 'none',
        }}>
          {initials}
        </span>
      </div>
    );
  }

  return (
    <div style={{
      width: '100%', height: '92px',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: bgMap[logo.bg] ?? bgMap.dark,
      borderBottom: `1px solid ${color}12`,
      padding: '12px 24px',
      position: 'relative', overflow: 'hidden',
    }}>
      {/* Gradient couleur accent en overlay */}
      <div style={{
        position: 'absolute', inset: 0,
        background: `linear-gradient(135deg, ${color}05 0%, transparent 55%)`,
        pointerEvents: 'none',
      }} />
      {/* Dot accent coin supérieur droit */}
      <div style={{
        position: 'absolute', top: 7, right: 8,
        width: 4, height: 4, borderRadius: '50%',
        background: color, opacity: 0.22,
      }} />
      <img
        src={logo.src}
        alt={`Logo ${name}`}
        style={{
          maxHeight: '60px',
          maxWidth: '150px',
          objectFit: 'contain',
          filter: logo.filter,
          transition: 'transform 0.35s ease, opacity 0.2s',
          position: 'relative', zIndex: 1,
          objectPosition: 'center',
        }}
        onMouseEnter={e => { (e.currentTarget as HTMLImageElement).style.transform = 'scale(1.06)'; }}
        onMouseLeave={e => { (e.currentTarget as HTMLImageElement).style.transform = 'scale(1)'; }}
        onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
      />
    </div>
  );
}

export default function Clubs() {
  const { t, lang } = useI18n();
  useSeo({
    title: `Clubs de Padel à Maurice — ${MPL_CLUBS.length} Clubs MPL 2027`,
    description: `Les ${MPL_CLUBS.length} clubs affiliés à la Mauritius Padel League en 2027 : Caña Beau Plan, Urban Sport, SPARC, RM Club, Isla Padel, Labourdonnais, Rêve Padel Club et plus. ${MPL_CLUBS.reduce((s, c) => s + c.courts, 0)} terrains sur l'île.`,
    keywords: "padel club mauritius, clubs padel ile Maurice, MPL clubs, padel court mauritius",
    canonical: "https://padelleague.mu/#/clubs",
  });
  const navigate = useNavigate();
  const regions: (Region | 'all')[] = ['all', 'Nord', 'Ouest', 'Centre', 'Est'];
  const [activeRegion, setActiveRegion] = useState<string>('all');
  const { clubs, loading } = useClubs(activeRegion === 'all' ? undefined : activeRegion);
  const displayed = clubs;
  const fr = lang !== 'en';

  // Stats de la sélection
  const totalCourts = clubs.reduce((sum, c) => sum + (c.courts || 0), 0);
  const totalEvents = clubs.reduce((sum, c) => sum + (c.total_events || 0), 0);
  const totalMajors = clubs.reduce((sum, c) => sum + (CLUB_PROGRAMS[c.id]?.majors.length ?? 0), 0);
  const regionCount = (r: string) => MPL_CLUBS.filter(c => r === 'all' || c.region === r).length;

  return (
    <Layout>
      <section style={{
        padding: '88px 24px 80px', minHeight: '80vh',
        position: 'relative', overflow: 'hidden',
        background: 'linear-gradient(180deg, #0a0a0a 0%, #0c0c0c 100%)',
      }}>
        <DotWaveBackground variant="corner-br" opacity={0.09} animate={false} />
        {/* Ligne déco top */}
        <div style={{ position: 'absolute', top: 64, left: 0, right: 0, height: '1px', background: 'linear-gradient(90deg, transparent 0%, rgba(74,213,105,0.2) 50%, transparent 100%)' }} />

        <div style={{ maxWidth: '1200px', margin: '0 auto', minWidth: '320px' }}>

          {/* ── Header ── */}
          <div style={{ marginBottom: '44px' }}>
            <span className="mpl-badge" style={{ marginBottom: '12px', display: 'inline-block' }}>
              {lang === 'fr' ? 'AfrAsia Bank Padel League' : 'AfrAsia Bank Padel League'}
            </span>
            <h1 style={{
              fontSize: 'clamp(28px,4vw,52px)', fontWeight: 900, color: 'white',
              margin: '0 0 8px', letterSpacing: '-1px',
            }}>
              {t.clubs.title}
            </h1>
            <p style={{ color: '#777', marginBottom: '28px', fontSize: '14px', maxWidth: '560px', lineHeight: 1.6 }}>
              {t.clubs.subtitle}
            </p>

            {/* Stats rapides */}
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              {[
                { Icon: Users, val: clubs.length, label: fr ? 'Clubs affiliés' : 'Affiliated Clubs' },
                { Icon: Grid3x3, val: totalCourts, label: fr ? 'Terrains' : 'Courts' },
                { Icon: Calendar, val: totalEvents, label: fr ? 'Épreuves 2027' : 'Events 2027' },
                { Icon: Star, val: totalMajors, label: fr ? 'Majeurs M1000/M1500' : 'M1000/M1500 majors' },
              ].map(({ Icon, val, label }) => (
                <div key={label} style={{
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(74,213,105,0.15)',
                  borderRadius: '12px', padding: '10px 18px',
                  display: 'flex', alignItems: 'center', gap: '10px',
                  transition: 'border-color 0.2s',
                }}>
                  <Icon size={18} color="#4ad569" strokeWidth={2.3} />
                  <div>
                    <div style={{ color: '#4ad569', fontWeight: 800, fontSize: '20px', lineHeight: 1, fontFamily: 'JetBrains Mono, monospace' }}>{val}</div>
                    <div style={{ color: '#666', fontSize: '11px', marginTop: '1px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{label}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* ── Carte interactive des 17 clubs ── */}
          <Suspense fallback={<div style={{ height: 'clamp(380px, 64vh, 640px)', marginBottom: '40px', borderRadius: '16px', border: '1px solid rgba(74,213,105,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#666', fontSize: '13px' }}>Chargement de la carte…</div>}>
            <ClubsMap />
          </Suspense>

          {/* ── Filtres région ── */}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '36px' }}>
            {regions.map(r => {
              const isActive = activeRegion === r;
              const cfg = r !== 'all' ? REGION_CONFIG[r] : null;
              return (
                <button
                  key={r}
                  onClick={() => setActiveRegion(r)}
                  style={{
                    padding: '8px 18px', borderRadius: '24px', cursor: 'pointer',
                    fontSize: '13px', fontWeight: 600, transition: 'all 0.2s',
                    background: isActive ? (cfg ? cfg.bg : 'rgba(74,213,105,0.15)') : 'rgba(255,255,255,0.04)',
                    color:      isActive ? (cfg ? cfg.color : '#4ad569') : 'rgba(255,255,255,0.5)',
                    border:     isActive ? `1px solid ${cfg ? cfg.color : '#4ad569'}50` : '1px solid rgba(255,255,255,0.07)',
                    boxShadow:  isActive ? `0 4px 16px ${cfg ? cfg.color : '#4ad569'}25` : 'none',
                  }}
                >
                  {r === 'all'
                    ? `${t.clubs.filter_all} (${regionCount('all')})`
                    : `${r} (${regionCount(r)})`}
                </button>
              );
            })}
          </div>

          {/* ── Grille clubs ── */}
          {loading ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: '20px' }}>
              {[...Array(9)].map((_, i) => (
                <div key={i} style={{
                  height: '260px', background: 'rgba(255,255,255,0.03)',
                  borderRadius: '18px', border: '1px solid rgba(74,213,105,0.08)',
                  animation: 'pulse 1.5s infinite',
                }} />
              ))}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: '20px' }}>
              {displayed.map(club => {
                const cfg = REGION_CONFIG[club.region as Region] ?? { color: '#4ad569', bg: 'rgba(74,213,105,0.15)', name_en: club.region };
                return (
                  <div
                    key={club.id}
                    style={{
                      borderRadius: '18px',
                      border: `1px solid ${cfg.color}18`,
                      overflow: 'hidden',
                      background: 'rgba(255,255,255,0.025)',
                      backdropFilter: 'blur(12px)',
                      transition: 'transform 0.25s ease, border-color 0.25s ease, box-shadow 0.25s ease',
                      position: 'relative',
                    }}
                    onMouseEnter={e => {
                      const el = e.currentTarget as HTMLElement;
                      el.style.transform = 'translateY(-5px)';
                      el.style.borderColor = `${cfg.color}45`;
                      el.style.boxShadow = `0 16px 40px rgba(0,0,0,0.4), 0 0 0 1px ${cfg.color}20`;
                    }}
                    onMouseLeave={e => {
                      const el = e.currentTarget as HTMLElement;
                      el.style.transform = 'translateY(0)';
                      el.style.borderColor = `${cfg.color}18`;
                      el.style.boxShadow = 'none';
                    }}
                  >
                    {/* Accent left border */}
                    <div style={{
                      position: 'absolute', top: 0, left: 0,
                      width: '3px', height: '100%',
                      background: `linear-gradient(180deg, ${cfg.color} 0%, ${cfg.color}40 100%)`,
                      borderRadius: '3px 0 0 3px',
                    }} />

                    {/* ── Zone Logo ── */}
                    <ClubLogoZone name={club.name} color={cfg.color} />

                    {/* ── Infos club ── */}
                    <div style={{ padding: '16px 18px 14px 20px' }}>

                      {/* Nom + région */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                        <div style={{ flex: 1, paddingRight: '8px' }}>
                          <h3 style={{
                            color: 'white', fontWeight: 700, margin: '0 0 6px',
                            fontSize: '15px', lineHeight: 1.25, letterSpacing: '-0.2px',
                          }}>{club.name}</h3>
                          <RegionBadge region={club.region} lang={lang} />
                        </div>
                        {/* Courts badge */}
                        <div style={{
                          background: `${cfg.color}15`,
                          borderRadius: '10px', padding: '7px 11px',
                          textAlign: 'center', minWidth: '48px', flexShrink: 0,
                        }}>
                          <div style={{ color: cfg.color, fontWeight: 800, fontSize: '20px', lineHeight: 1, fontFamily: 'JetBrains Mono, monospace' }}>
                            {club.courts}
                          </div>
                          <div style={{ color: '#666', fontSize: '10px', marginTop: '2px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                            {t.clubs.courts}
                          </div>
                        </div>
                      </div>

                      {/* Localisation */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '7px', color: '#bbb', fontSize: '13px' }}>
                          <MapPin size={12} style={{ color: cfg.color, flexShrink: 0 }} />
                          <span>{club.city}</span>
                        </div>
                        {club.phone && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '7px', color: '#888', fontSize: '13px' }}>
                            <Phone size={12} style={{ color: cfg.color, flexShrink: 0 }} />
                            <a href={`tel:${club.phone.replace(/\s/g,'')}`} style={{ color: '#888', textDecoration: 'none' }}>
                              {club.phone}
                            </a>
                          </div>
                        )}
                        {club.contact ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '7px', color: '#888', fontSize: '13px' }}>
                            <Users size={12} style={{ color: cfg.color, flexShrink: 0 }} />
                            <span>{club.contact}</span>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '7px', color: '#666', fontSize: '13px', fontStyle: 'italic' }}>
                            <Users size={12} style={{ color: cfg.color, flexShrink: 0 }} />
                            <span>{fr ? 'Contact à venir' : 'Contact coming soon'}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* ── Programme 2027 ── */}
                    {(() => {
                      const program = CLUB_PROGRAMS[club.id];
                      if (!program) return null;
                      const slug = MPL_CLUBS.find(c => c.id === club.id)?.slug ?? club.slug;
                      return (
                        <div style={{ padding: '12px 18px 16px 20px', borderTop: `1px solid ${cfg.color}14` }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px' }}>
                            <span style={{ color: '#666', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px', fontWeight: 700 }}>
                              {fr ? 'Programme 2027' : '2027 programme'}
                            </span>
                            <span style={{ color: cfg.color, fontSize: '12px', fontWeight: 800 }}>
                              {club.total_events} {fr ? 'épreuves' : 'events'}
                            </span>
                          </div>

                          {program.majors.map(m => {
                            const poster = findMajor({ club_id: club.id, date: m.date, category: m.label });
                            return poster ? (
                              <div key={m.date} style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '12px' }}>
                                <MajorPosterThumb major={poster} width={104} fr={fr} />
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ color: '#999', fontSize: '12px' }}>{fr ? 'Club hôte' : 'Host club'}</div>
                                  <div style={{ color: accent(poster), fontSize: '24px', fontWeight: 900, lineHeight: 1.15 }}>{m.label}</div>
                                  <div style={{ color: 'white', fontSize: '14px', fontWeight: 700, marginTop: '4px' }}>{shortDate(m, lang)}</div>
                                </div>
                              </div>
                            ) : (
                            <div key={m.date} style={{
                              display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px',
                              padding: '6px 9px', borderRadius: '8px',
                              background: `${PROGRAM_COLORS[m.label]}14`, border: `1px solid ${PROGRAM_COLORS[m.label]}40`,
                            }}>
                              <Star size={12} color={PROGRAM_COLORS[m.label]} fill={m.label === 'M1500' ? PROGRAM_COLORS[m.label] : 'none'} />
                              <span style={{ color: PROGRAM_COLORS[m.label], fontSize: '12px', fontWeight: 900 }}>
                                {fr ? 'Hôte' : 'Host'} {m.label}
                              </span>
                              <span style={{ color: '#ccc', fontSize: '12px', marginLeft: 'auto' }}>{shortDate(m, lang)}</span>
                            </div>
                            );
                          })}

                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '10px' }}>
                            {program.counts.filter(c => c.label !== 'M1000' && c.label !== 'M1500').map(c => (
                              <span key={c.label} style={{
                                color: PROGRAM_COLORS[c.label], background: `${PROGRAM_COLORS[c.label]}14`,
                                borderRadius: '5px', padding: '2px 7px', fontSize: '11px', fontWeight: 800, whiteSpace: 'nowrap',
                              }}>
                                {c.n > 1 ? `${c.n}× ` : ''}{c.label}
                              </span>
                            ))}
                          </div>

                          {program.first && (
                            <div style={{ color: '#777', fontSize: '12px', marginBottom: '12px' }}>
                              {fr ? 'Première épreuve : ' : 'First event: '}
                              <span style={{ color: '#bbb' }}>{program.first.label} · {shortDate(program.first, lang)}</span>
                            </div>
                          )}

                          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '8px' }}>
                            <button
                              onClick={() => navigate(`${ROUTE_PATHS.CALENDAR}?club=${slug}`)}
                              style={{
                                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                                padding: '8px 10px', borderRadius: '9px', cursor: 'pointer',
                                border: `1px solid ${cfg.color}45`, background: `${cfg.color}14`, color: cfg.color,
                                fontSize: '12px', fontWeight: 800,
                              }}
                            >
                              <Calendar size={13} /> {fr ? 'Calendrier du club' : 'Club calendar'} <ChevronRight size={13} />
                            </button>
                            <a
                              href={`/calendar-2027/clubs/${slug}.png`}
                              target="_blank"
                              rel="noreferrer"
                              title={fr ? 'Visuel officiel 2027 du club' : 'Official 2027 club visual'}
                              style={{
                                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                                padding: '8px 10px', borderRadius: '9px', textDecoration: 'none',
                                border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: '#bbb',
                                fontSize: '12px', fontWeight: 700,
                              }}
                            >
                              <ImageIcon size={13} /> {fr ? 'Visuel' : 'Visual'}
                            </a>
                          </div>
                        </div>
                      );
                    })()}

                  </div>
                );
              })}
            </div>
          )}

          {!loading && (
            <p style={{ textAlign: 'center', color: '#555', fontSize: '13px', marginTop: '28px' }}>
              {displayed.length} {fr ? 'clubs affichés' : 'clubs shown'}
            </p>
          )}

        </div>
      </section>
    </Layout>
  );
}
