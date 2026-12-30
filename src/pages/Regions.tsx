import { lazy, Suspense, useState } from 'react';
import { motion } from 'framer-motion';
import { Compass, LocateFixed, Sunrise, Waves } from 'lucide-react';
import { DotWaveBackground } from '@/components/DotWaveBackground';
import { Layout } from '@/components/Layout';
import type { ClubsMapFilter } from '@/components/ClubsMap';
import { CLUBS_MAP, type ClubMapRegion } from '@/data/clubsMap';
import { useI18n } from '@/hooks/useI18n';
import { MPL_TOURNAMENTS } from '@/data/mpl2027';
import { REGION_CONFIG, MPL_STATS } from '@/lib/index';
import type { Region } from '@/lib/index';

type LocalRegion = 'Nord' | 'Ouest' | 'Est' | 'Centre';
const REGION_ORDER: LocalRegion[] = ['Nord', 'Ouest', 'Est', 'Centre'];

function RegionEmblem({ region, color, bg }: { region: LocalRegion; color: string; bg: string }) {
  const Icon = {
    Nord: Compass,
    Ouest: Waves,
    Est: Sunrise,
    Centre: LocateFixed,
  }[region];

  return (
    <div
      aria-hidden="true"
      style={{
        width: '72px',
        height: '72px',
        borderRadius: '18px',
        position: 'relative',
        display: 'grid',
        placeItems: 'center',
        overflow: 'hidden',
        marginBottom: '10px',
        background: `linear-gradient(145deg, ${bg}, rgba(255,255,255,0.025))`,
        border: `1px solid ${color}45`,
        boxShadow: `0 18px 42px ${color}12, inset 0 1px 0 rgba(255,255,255,0.08)`,
      }}
    >
      <span
        style={{
          position: 'absolute',
          width: '46px',
          height: '46px',
          borderRadius: '999px',
          border: `1px solid ${color}28`,
          opacity: 0.95,
        }}
      />
      <span
        style={{
          position: 'absolute',
          inset: '8px',
          borderTop: `2px solid ${color}`,
          borderRight: `2px solid ${color}55`,
          borderRadius: '16px',
          opacity: 0.7,
        }}
      />
      <Icon size={24} strokeWidth={1.8} color={color} />
    </div>
  );
}

function RegionCardLabel({ region, color, bg }: { region: LocalRegion; color: string; bg: string }) {
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: '96px',
        padding: '7px 16px',
        borderRadius: '999px',
        background: `linear-gradient(135deg, ${bg}, rgba(255,255,255,0.035))`,
        border: `1px solid ${color}45`,
        boxShadow: `0 10px 26px ${color}14`,
        color,
        fontSize: '15px',
        fontWeight: 850,
        lineHeight: 1,
        textAlign: 'center',
      }}
    >
      {region}
    </div>
  );
}

// Carte Leaflet partagee avec la page Clubs (chargee a part).
const ClubsMap = lazy(() => import('@/components/ClubsMap'));

// Clubs et terrains : meme source que la carte (src/data/clubsMap.ts).
const MAP_REGION: Record<LocalRegion, ClubMapRegion> = { Nord: 'NORD', Ouest: 'OUEST', Centre: 'CENTRE', Est: 'EST' };
const LOCAL_REGION: Record<ClubMapRegion, LocalRegion> = { NORD: 'Nord', OUEST: 'Ouest', CENTRE: 'Centre', EST: 'Est' };
const regionClubs = (region: LocalRegion) =>
  CLUBS_MAP.filter((club) => club.region === MAP_REGION[region]).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
const TOTAL_CLUBS = CLUBS_MAP.length;
const TOTAL_COURTS = CLUBS_MAP.reduce((sum, club) => sum + club.courts, 0);

// ── Régions 2027 : textes + chiffres (clubs/terrains : carte ; épreuves : calendrier V4) ──
const REGION_INTRO: Record<LocalRegion, { fr: string; en: string }> = {
  Nord: {
    fr: 'Grand Baie, Beau Plan, Mapou, Mont Choisy, Pointe aux Canonniers et Petit Raffray : la région la plus dense du padel mauricien.',
    en: 'Grand Baie, Beau Plan, Mapou, Mont Choisy, Pointe aux Canonniers and Petit Raffray: the densest padel region in Mauritius.',
  },
  Ouest: {
    fr: 'Black River, Cascavelle et Tamarin : une côte ouest très équipée, avec deux étapes M1500 en 2027.',
    en: 'Black River, Cascavelle and Tamarin: a well-equipped west coast, with two M1500 stops in 2027.',
  },
  Centre: {
    fr: 'Ébène / Hennessy, Port Chambly, Moka et Curepipe : le cœur de l’île.',
    en: 'Ébène / Hennessy, Port Chambly, Moka and Curepipe: the heart of the island.',
  },
  Est: {
    fr: 'Azuri, sur la côte nord-est : la région en développement, avec un M1000 en mai 2027.',
    en: 'Azuri, on the north-east coast: the developing region, with an M1000 in May 2027.',
  },
};

const MONTHS_SHORT = {
  fr: ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};

function majorDate(m: { date: string; end_date?: string }, lang: string) {
  const months = lang === 'en' ? MONTHS_SHORT.en : MONTHS_SHORT.fr;
  const end = m.end_date ?? m.date;
  return `${Number(m.date.slice(8))}–${Number(end.slice(8))} ${months[Number(end.slice(5, 7)) - 1]}`;
}

function regionMajors(region: LocalRegion) {
  const majors = new Map<string, { club: string; label: string; date: string; end_date?: string }>();
  for (const t of MPL_TOURNAMENTS) {
    if (t.region !== region || (t.category !== 'M1000' && t.category !== 'M1500')) continue;
    majors.set(t.event_id ?? t.id, { club: t.club_name, label: t.category, date: t.date, end_date: t.end_date });
  }
  return [...majors.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function getRegionStats(region: LocalRegion) {
  const clubs = regionClubs(region);
  return {
    clubs: clubs.length,
    courts: clubs.reduce((sum, club) => sum + club.courts, 0),
    tournaments: MPL_STATS.by_region[region],
  };
}

export default function Regions() {
  const { t, lang } = useI18n();
  const [active, setActive] = useState<LocalRegion | null>(null);

  return (
    <Layout>
      {/* ── HERO ── */}
      <section style={{
        padding: '100px 24px 80px',
        background: 'radial-gradient(ellipse at 70% 50%, rgba(74,213,105,0.08) 0%, #0a0a0a 65%)',
        borderBottom: '1px solid rgba(74,213,105,0.08)',
        position: 'relative', overflow: 'hidden',
      }}>
        <DotWaveBackground variant="hero-right" opacity={0.13} animate={false} />
        <div style={{ maxWidth: '1200px', margin: '0 auto', minWidth: '320px' }}>
          <motion.h1
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
            style={{ fontSize: 'clamp(36px,5vw,64px)', fontWeight: 900, color: 'white', margin: '0 0 16px', lineHeight: 1.1 }}
          >
            {t.regions.title}
          </motion.h1>
          <motion.p
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}
            style={{ color: '#a0a0a0', fontSize: '17px', maxWidth: '600px', lineHeight: 1.7 }}
          >
            {t.regions.subtitle}
          </motion.p>

          {/* Global stats */}
          <motion.div
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}
            style={{ display: 'flex', gap: '40px', flexWrap: 'wrap', marginTop: '48px' }}
          >
            {[
              { value: String(TOTAL_CLUBS), label: lang === 'fr' ? 'Clubs au total' : 'Total clubs',        color: '#4ad569' },
              { value: String(TOTAL_COURTS), label: lang === 'fr' ? 'Terrains au total' : 'Total courts',    color: '#3b82f6' },
              { value: String(MPL_STATS.tournaments), label: lang === 'fr' ? 'Épreuves en 2027' : 'Events in 2027',    color: '#8b5cf6' },
              { value: '4',  label: lang === 'fr' ? 'Régions' : 'Regions',                   color: '#f59e0b' },
            ].map(s => (
              <div key={s.label} style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 'clamp(32px,4vw,48px)', fontWeight: 900, color: s.color, lineHeight: 1, fontFamily: 'JetBrains Mono,monospace' }}>{s.value}</div>
                <div style={{ color: '#666', fontSize: '13px', marginTop: '4px', textTransform: 'uppercase', letterSpacing: '1px' }}>{s.label}</div>
              </div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* ── GRILLE DES 4 RÉGIONS ── */}
      <section style={{ padding: '80px 24px' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', minWidth: '320px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '24px' }}>
            {REGION_ORDER.map((region, i) => {
              const intro = REGION_INTRO[region];
              const majors = regionMajors(region);
              const stats = getRegionStats(region);
              const cfg  = REGION_CONFIG[region as Region] ?? { color: '#4ad569', bg: 'rgba(74,213,105,0.12)' };
              const isOpen = active === region;
              return (
                <motion.div
                  key={region}
                  initial={{ opacity: 0, y: 30 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.1 }}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    aria-expanded={isOpen}
                    aria-label={`${region} : ${stats.clubs} club${stats.clubs > 1 ? 's' : ''}, ${stats.courts} terrains${isOpen ? '' : ' — afficher sur la carte'}`}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setActive(isOpen ? null : region); }
                    }}
                    style={{
                      padding: '28px', cursor: 'pointer',
                      border: isOpen ? `1px solid ${cfg.color}` : '1px solid rgba(255,255,255,0.06)',
                      transition: 'all 0.3s', borderRadius: '16px',
                      background: isOpen ? `${cfg.bg}` : 'rgba(255,255,255,0.02)',
                    }}
                    onClick={() => setActive(isOpen ? null : region)}
                  >
                    {/* Header */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                        <RegionEmblem region={region} color={cfg.color} bg={cfg.bg} />
                        <RegionCardLabel region={region} color={cfg.color} bg={cfg.bg} />
                      </div>
                      <div style={{
                        width: '28px', height: '28px', borderRadius: '50%',
                        border: `1px solid ${cfg.color}30`, display: 'flex',
                        alignItems: 'center', justifyContent: 'center',
                        color: cfg.color, fontSize: '16px', transition: 'transform 0.3s',
                        transform: isOpen ? 'rotate(180deg)' : 'none',
                        flexShrink: 0,
                      }}>
                        ▾
                      </div>
                    </div>

                    {/* Stats mini */}
                    <div style={{ display: 'flex', gap: '20px', marginBottom: '16px' }}>
                      {[
                        { v: stats.clubs,       l: t.regions.clubs_label },
                        { v: stats.courts,      l: t.regions.courts_label },
                        { v: stats.tournaments, l: t.regions.tournaments_label },
                      ].map(s => (
                        <div key={s.l} style={{ textAlign: 'center' }}>
                          <div style={{ fontSize: '22px', fontWeight: 800, color: cfg.color, lineHeight: 1, fontFamily: 'JetBrains Mono,monospace' }}>{s.v}</div>
                          <div style={{ fontSize: '11px', color: '#666', marginTop: '2px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{s.l}</div>
                        </div>
                      ))}
                    </div>

                    {/* Description */}
                    <p style={{ color: '#a0a0a0', fontSize: '14px', lineHeight: 1.65, margin: '0 0 14px' }}>
                      {lang === 'fr' ? intro.fr : intro.en}
                    </p>

                    {/* Majeurs accueillis en 2027 */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {majors.map(m => {
                        const c = m.label === 'M1500' ? '#facc15' : '#ff4d4d';
                        return (
                          <div key={m.date + m.club} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', padding: '5px 9px', borderRadius: '8px', background: `${c}12`, border: `1px solid ${c}33` }}>
                            <span style={{ color: c, fontWeight: 900, minWidth: '50px' }}>★ {m.label}</span>
                            <span style={{ color: '#ddd', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.club}</span>
                            <span style={{ color: '#999', whiteSpace: 'nowrap' }}>{majorDate(m, lang)}</span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Expanded clubs list */}
                    {isOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        style={{ marginTop: '20px', borderTop: `1px solid ${cfg.color}20`, paddingTop: '16px' }}
                      >
                        <p style={{ color: cfg.color, fontSize: '12px', fontWeight: 700, marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '1px' }}>
                          {lang === 'fr' ? 'Clubs de la région' : 'Region clubs'}
                        </p>
                        <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          {regionClubs(region).map((club) => (
                            <li key={club.id}>
                              <a
                                href={`#/calendrier?club=${club.slug ?? ''}`}
                                onClick={(event) => event.stopPropagation()}
                                title={lang === 'fr' ? 'Calendrier 2027 du club' : "Club's 2027 calendar"}
                                style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '13px', color: '#ccc', textDecoration: 'none' }}
                              >
                                <span style={{ color: cfg.color, fontSize: '8px' }}>●</span>
                                <span style={{ flex: 1 }}>{club.name}</span>
                                <span style={{ color: '#888', fontSize: '11px' }}>{club.events ?? 0} {lang === 'fr' ? 'épr.' : 'ev.'}</span>
                                <span style={{ color: cfg.color, fontFamily: 'JetBrains Mono,monospace', fontWeight: 700 }}>
                                  {club.courts} {lang === 'fr' ? (club.courts > 1 ? 'terrains' : 'terrain') : 'courts'}
                                </span>
                              </a>
                            </li>
                          ))}
                        </ul>
                        <button type="button" onKeyDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); document.getElementById('regions-carte')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} style={{ display: 'inline-block', marginTop: '12px', padding: 0, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', color: cfg.color, fontSize: '13px', fontWeight: 700 }}>
                          {lang === 'fr' ? 'Voir sur la carte ↓' : 'See on the map ↓'}
                        </button>
                      </motion.div>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── CARTE INTERACTIVE (meme composant et memes donnees que la page Clubs) ── */}
      <section id="regions-carte" style={{ padding: '0 24px 72px', scrollMarginTop: '80px' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', minWidth: '320px' }}>
          <Suspense fallback={<div style={{ height: 'clamp(380px, 64vh, 640px)', borderRadius: '16px', border: '1px solid rgba(74,213,105,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#666', fontSize: '13px' }}>Chargement de la carte…</div>}>
            <ClubsMap
              region={active ? MAP_REGION[active] : 'ALL'}
              onRegionChange={(next: ClubsMapFilter) => setActive(next === 'ALL' ? null : LOCAL_REGION[next])}
            />
          </Suspense>
        </div>
      </section>
    </Layout>
  );
}
