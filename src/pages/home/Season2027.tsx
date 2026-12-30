import { useMemo, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Calendar, ChevronRight, Star, Sparkles, Users, Clock, ListOrdered } from 'lucide-react';
import { GlassCard } from '@/components/Layout';
import { DotWaveBackground } from '@/components/DotWaveBackground';
import { useI18n } from '@/hooks/useI18n';
import { ROUTE_PATHS, REGION_CONFIG } from '@/lib/index';
import type { Region } from '@/lib/index';
import { MPL_TOURNAMENTS, MPL_CLUBS, MPL_EVENT_COUNT } from '@/data/mpl2027';

// ── Épreuves uniques (une épreuve H/D = 1) ────────────────────────────────────
type SeasonEvent = {
  id: string; date: string; end_date?: string; club: string; region: string;
  category: string; label: string; women: boolean;
};

function buildEvents(): SeasonEvent[] {
  const map = new Map<string, SeasonEvent>();
  for (const t of MPL_TOURNAMENTS) {
    const id = t.event_id ?? t.id;
    const existing = map.get(id);
    if (existing) { if (t.type === 'WOMEN') existing.women = true; continue; }
    const label = t.type === 'MIXED' ? `Mixte ${t.level ?? ''}`.trim()
      : t.type === 'JUNIOR' ? 'Junior'
      : t.category;
    map.set(id, {
      id, date: t.date, end_date: t.end_date, club: t.club_name, region: t.region,
      category: t.type === 'JUNIOR' ? 'JUNIOR' : t.category, label, women: t.type === 'WOMEN',
    });
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date) || a.club.localeCompare(b.club));
}

const CAT_COLOR: Record<string, string> = {
  M25: '#60a5fa', M50: '#34d399', M100: '#fbbf24', M250: '#f97316', M500: '#e879f9',
  M1000: '#ff4d4d', M1500: '#facc15', MIXED: '#a78bfa', JUNIOR: '#fb923c',
};

const MONTHS = {
  fr: ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};

function dayRange(e: { date: string; end_date?: string }, lang: 'fr' | 'en') {
  const [, m, d] = e.date.split('-');
  const month = MONTHS[lang][Number(m) - 1];
  if (!e.end_date) return `${Number(d)} ${month}`;
  const [, m2, d2] = e.end_date.split('-');
  return m === m2
    ? `${Number(d)}–${Number(d2)} ${month}`
    : `${Number(d)} ${month} – ${Number(d2)} ${MONTHS[lang][Number(m2) - 1]}`;
}

function daysUntil(isoDate: string) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const target = new Date(isoDate + 'T00:00:00');
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

const sectionTitle: CSSProperties = {
  color: '#a0a0a0', fontSize: '13px', textTransform: 'uppercase', letterSpacing: '2px',
  margin: '0 0 16px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px',
};

export function Season2027() {
  const { lang: rawLang } = useI18n();
  const lang: 'fr' | 'en' = rawLang === 'en' ? 'en' : 'fr';
  const fr = lang === 'fr';
  const nav = useNavigate();

  const events = useMemo(buildEvents, []);
  const majors = events.filter(e => e.category === 'M1000' || e.category === 'M1500');
  const firstDate = events[0]?.date ?? '2027-01-09';
  const kickoff = events.filter(e => e.date === firstDate);
  // Un week-end = un samedi de compétition (les majeurs commencent le vendredi)
  const weekends = new Set(events.map(e => e.end_date ?? e.date)).size;
  const days = daysUntil(firstDate);
  const nextMajor = majors.find(e => daysUntil(e.date) >= 0);
  const newClub = MPL_CLUBS.find(c => c.slug === 'reve-padel-club');
  const m1500Count = majors.filter(e => e.category === 'M1500').length;
  const m1000Count = majors.length - m1500Count;

  const novelties = [
    {
      Icon: Star, color: '#facc15',
      title: fr ? `M1500 · ${m1500Count} étapes Masters` : `M1500 · ${m1500Count} Masters stops`,
      desc: fr ? 'Le plus haut niveau de la ligue arrive : mars, juin, août et novembre.' : 'The league’s new top tier: March, June, August and November.',
    },
    {
      Icon: Clock, color: '#ff4d4d',
      title: fr ? 'Majeurs sur deux ou trois jours' : 'Two- and three-day majors',
      desc: fr ? `Les M1000 se jouent le vendredi et le samedi, les M1500 du vendredi au dimanche.` : `M1000 events are played Friday and Saturday, M1500 events Friday to Sunday.`,
    },
    {
      Icon: Sparkles, color: '#a78bfa',
      title: fr ? 'Mixte 250 et Mixte 500' : 'Mixed 250 and Mixed 500',
      desc: fr ? 'Deux niveaux de tournois mixtes, dans chacun des 17 clubs.' : 'Two levels of mixed events, hosted by each of the 17 clubs.',
    },
    {
      Icon: Users, color: '#4ad569',
      title: fr ? `${MPL_CLUBS.length} clubs, ${weekends} week-ends` : `${MPL_CLUBS.length} clubs, ${weekends} weekends`,
      desc: newClub
        ? (fr ? `Bienvenue au ${newClub.name} (${newClub.city}). ${MPL_EVENT_COUNT} épreuves au total.` : `Welcome to ${newClub.name} (${newClub.city}). ${MPL_EVENT_COUNT} events in total.`)
        : (fr ? `${MPL_EVENT_COUNT} épreuves au total.` : `${MPL_EVENT_COUNT} events in total.`),
    },
    {
      Icon: ListOrdered, color: '#38bdf8', wide: true,
      title: fr ? 'Classement : 10 meilleurs résultats' : 'Ranking: best 10 results',
      desc: fr ? 'Le classement retient les 10 meilleurs résultats sur 12 mois (depuis décembre 2026 ; 8 auparavant).' : 'The ranking counts the best 10 results over 12 months (since December 2026; 8 before).',
    },
  ];

  return (
    <section style={{ padding: '96px 24px', background: 'linear-gradient(180deg, #0a0a0a 0%, #0c0c0c 100%)', position: 'relative', overflow: 'hidden' }}>
      <DotWaveBackground variant="corner-tl" opacity={0.07} animate={false} />
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '1px', background: 'linear-gradient(90deg, transparent 0%, rgba(250,204,21,0.25) 50%, transparent 100%)' }} />
      <div style={{ maxWidth: '1200px', margin: '0 auto', position: 'relative' }}>

        {/* ── En-tête ── */}
        <span className="mpl-badge">{fr ? 'Saison 2027' : '2027 Season'}</span>
        <h2 style={{ fontSize: 'clamp(28px,4vw,44px)', fontWeight: 800, color: 'white', margin: '12px 0 12px', letterSpacing: '-0.5px' }}>
          {fr ? 'Le calendrier 2027 est prêt' : 'The 2027 calendar is out'}
        </h2>
        <p style={{ color: '#a0a0a0', fontSize: '16px', maxWidth: '720px', lineHeight: 1.7, margin: '0 0 40px' }}>
          {fr
            ? `${MPL_EVENT_COUNT} épreuves, ${MPL_CLUBS.length} clubs et un temps fort presque chaque mois : ${m1000Count} M1000 et ${m1500Count} M1500 rythment la saison.`
            : `${MPL_EVENT_COUNT} events, ${MPL_CLUBS.length} clubs and a highlight almost every month: ${m1000Count} M1000 and ${m1500Count} M1500 events set the pace of the season.`}
        </p>

        {/* ── Coup d'envoi + nouveautés ── */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: '20px', marginBottom: '56px' }}>
          <GlassCard style={{ padding: '28px', alignSelf: 'start', border: '1px solid rgba(74,213,105,0.3)', background: 'linear-gradient(160deg, rgba(74,213,105,0.08), rgba(255,255,255,0.02))' }}>
            <div style={{ ...sectionTitle, color: '#4ad569', margin: '0 0 14px' }}>
              <Calendar size={14} /> {fr ? 'Coup d’envoi' : 'Kick-off'}
            </div>
            {days > 0 ? (
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' }}>
                <span className="mpl-stat-num" style={{ fontSize: 'clamp(44px,6vw,64px)', lineHeight: 1 }}>{fr ? `J-${days}` : `${days} days`}</span>
                <span style={{ color: '#d0d0d0', fontSize: '15px', fontWeight: 600 }}>
                  {fr ? `samedi ${dayRange({ date: firstDate }, lang)} 2027` : `Saturday ${dayRange({ date: firstDate }, lang)} 2027`}
                </span>
              </div>
            ) : (
              <div style={{ color: 'white', fontSize: '22px', fontWeight: 800 }}>
                {fr ? 'La saison 2027 est lancée' : 'The 2027 season is under way'}
              </div>
            )}
            <p style={{ color: '#8a8a8a', fontSize: '13px', margin: '14px 0 12px' }}>
              {fr ? `${kickoff.length} épreuves au programme du premier week-end :` : `${kickoff.length} events on the opening weekend:`}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {kickoff.map(e => (
                <div key={e.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px' }}>
                  <span style={{ minWidth: '74px', textAlign: 'center', borderRadius: '6px', padding: '2px 6px', fontWeight: 800, fontSize: '11px', color: CAT_COLOR[e.category] ?? '#4ad569', background: `${CAT_COLOR[e.category] ?? '#4ad569'}1c` }}>
                    {e.label}
                  </span>
                  <span style={{ color: '#d8d8d8' }}>{e.club}</span>
                  <span style={{ color: REGION_CONFIG[e.region as Region]?.color ?? '#888', fontSize: '11px', marginLeft: 'auto' }}>{e.region}</span>
                </div>
              ))}
            </div>
            {nextMajor && (
              <p style={{ color: '#8a8a8a', fontSize: '12px', margin: '16px 0 0' }}>
                {fr ? 'Premier majeur : ' : 'First major: '}
                <strong style={{ color: CAT_COLOR[nextMajor.category] }}>{nextMajor.label}</strong>{' '}
                {nextMajor.club}, {dayRange(nextMajor, lang)}
              </p>
            )}
            <button
              onClick={() => nav(`${ROUTE_PATHS.CALENDAR}?weekend=${firstDate}`)}
              style={{ marginTop: '16px', background: 'none', border: 'none', padding: 0, color: '#4ad569', fontSize: '13px', fontWeight: 700, cursor: 'pointer' }}
            >
              {fr ? 'Voir le premier week-end dans le calendrier →' : 'See the opening weekend in the calendar →'}
            </button>
          </GlassCard>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '14px' }}>
            {novelties.map(({ Icon, color, title, desc, wide }) => (
              <GlassCard key={title} style={{ padding: '20px', position: 'relative', ...(wide ? { gridColumn: '1 / -1' } : {}) }}>
                <Icon size={20} color={color} style={{ marginBottom: '10px' }} />
                <h3 style={{ color: 'white', fontWeight: 700, fontSize: '15px', margin: '0 0 6px' }}>{title}</h3>
                <p style={{ color: '#888', fontSize: '13px', lineHeight: 1.55, margin: 0 }}>{desc}</p>
              </GlassCard>
            ))}
          </div>
        </div>

        {/* ── Temps forts : M1000 + M1500 ── */}
        <div style={sectionTitle}>
          <Star size={13} color="#facc15" />
          {fr ? `Les ${majors.length} temps forts de l’année` : `The ${majors.length} highlights of the year`}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 170px), 1fr))', gap: '12px' }}>
          {majors.map((e, i) => {
            const c = CAT_COLOR[e.category];
            const isMasters = e.category === 'M1500';
            return (
              <motion.div
                key={e.id}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ delay: Math.min(i * 0.04, 0.4) }}
                onClick={() => nav(`${ROUTE_PATHS.CALENDAR}?weekend=${e.end_date ?? e.date}`)}
                title={fr ? 'Voir ce week-end dans le calendrier' : 'See this weekend in the calendar'}
                role="link"
              >
                <GlassCard
                  style={{
                  padding: '16px', height: '100%', boxSizing: 'border-box', cursor: 'pointer',
                  border: `1px solid ${c}${isMasters ? '66' : '33'}`,
                  background: isMasters ? `linear-gradient(160deg, ${c}1f, rgba(255,255,255,0.02))` : undefined,
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    <span style={{ color: c, background: `${c}1c`, border: `1px solid ${c}55`, borderRadius: '6px', padding: '2px 8px', fontSize: '11px', fontWeight: 900 }}>
                      {isMasters ? `★ ${e.label}` : e.label}
                    </span>
                    <span style={{ color: REGION_CONFIG[e.region as Region]?.color ?? '#888', fontSize: '11px', fontWeight: 600 }}>{e.region}</span>
                  </div>
                  <div style={{ color: 'white', fontWeight: 800, fontSize: '16px' }}>{dayRange(e, lang)}</div>
                  <div style={{ color: '#9a9a9a', fontSize: '12px', marginTop: '4px', lineHeight: 1.4 }}>{e.club}</div>
                </GlassCard>
              </motion.div>
            );
          })}
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', marginTop: '36px' }}>
          <button
            onClick={() => nav(ROUTE_PATHS.CALENDAR)}
            className="mpl-btn-primary"
            style={{ padding: '13px 26px', fontSize: '15px', borderRadius: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}
          >
            <Calendar size={16} /> {fr ? `Voir les ${MPL_EVENT_COUNT} épreuves` : `See all ${MPL_EVENT_COUNT} events`} <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </section>
  );
}
