/**
 * HolidayHero2027 — édition festive temporaire du Hero de l'accueil.
 * Dates, activation et prévisualisation : src/config/holidayHero2027.ts
 * Le Hero original (pages/Home.tsx) n'est pas modifié et revient à la fin.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, Users, ChevronRight, LayoutGrid, Trophy, MapPin, Pause, Play } from 'lucide-react';
import { GlassCard } from '@/components/Layout';
import { DotWaveBackground } from '@/components/DotWaveBackground';
import { useI18n } from '@/hooks/useI18n';
import { ROUTE_PATHS, MPL_STATS } from '@/lib/index';
import { festiveConfig } from '@/config/holidayHero2027';
import './HolidayHero2027.css';

const WISHES = {
  fr: { christmas: 'JOYEUX NOËL', newYear: 'BONNE ANNÉE 2027', pause: 'Suspendre les animations', play: 'Relancer les animations' },
  en: { christmas: 'MERRY CHRISTMAS', newYear: 'HAPPY NEW YEAR 2027', pause: 'Pause animations', play: 'Play animations' },
};

const FONT_URL =
  'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@1,600&display=swap';

// Lampes déjà présentes sur les branches : [x %, y %, durée, décalage] — durée 0 = allumée en permanence
const LEDS_LEFT = [[5, 3.4, 4.2, 0], [25.4, 9.4, 0, 0], [47.6, 5.1, 3.1, -1], [75.6, 2.4, 4.6, -3], [11.3, 21.8, 2.7, -2.6], [16.3, 33, 0, 0], [4, 59.7, 4.9, -3.4], [62.6, 21.3, 3.6, -1.9]];
const LEDS_RIGHT = [[38.1, 6.7, 4.4, -1.2], [49.4, 13.8, 0, 0], [37.8, 30.5, 2.9, -0.4], [68, 10.8, 4.7, -2.2], [83, 10.2, 0, 0], [55.6, 32.3, 3.4, -1.5]];

const ARC = 'M188 18 C80 45 2 108 22 164 C44 216 200 222 350 198 C520 172 620 236 770 206 C860 188 912 168 950 150';

// Points d'appui de la courbe pour semer les particules (tirage fixe, donc stable au rendu)
const ARC_POINTS = [[188, 18], [110, 48], [52, 92], [22, 140], [40, 186], [110, 208], [200, 213], [300, 205], [400, 192], [500, 192], [600, 206], [700, 212], [800, 199], [880, 179], [950, 150]];
const DUST = Array.from({ length: 84 }, (_, i) => {
  const rnd = (n: number) => { const v = Math.sin((i + 1) * n) * 43758.5453; return v - Math.floor(v); };
  const at = rnd(12.9898) * (ARC_POINTS.length - 1);
  const k = Math.floor(at);
  const [x1, y1] = ARC_POINTS[k];
  const [x2, y2] = ARC_POINTS[k + 1];
  const spread = (rnd(78.233) + rnd(39.425) - 1) * 34;
  return {
    x: +(x1 + (x2 - x1) * (at - k) + spread * 0.5).toFixed(1),
    y: +(y1 + (y2 - y1) * (at - k) + spread + 4).toFixed(1),
    r: +(0.5 + rnd(4.17) ** 3 * 1.9).toFixed(2),
    o: +(0.35 + rnd(9.31) * 0.6).toFixed(2),
    delay: +(-rnd(5.77) * 3.6).toFixed(2),
  };
});

function Leds({ items }: { items: number[][] }) {
  return (
    <>
      {items.map(([x, y, duration, delay]) => (
        <span key={`${x}-${y}`} className={duration ? 'hh-led hh-loop' : 'hh-led'} style={{ left: `${x}%`, top: `${y}%`, ...(duration ? { animationDuration: `${duration}s`, animationDelay: `${delay}s` } : {}) }} />
      ))}
    </>
  );
}

/** Pendule autonome : fil, attache, nœud, boule, reflet et emblème oscillent ensemble autour de la branche. */
function Ornament({ kind, src, emblem }: { kind: 'main' | 'small' | 'right'; src: string; emblem?: string }) {
  return (
    <div className={`hh-orn hh-orn-${kind}`}>
      <div className="hh-swing hh-loop">
        <span className="hh-string" />
        <div className="hh-ball">
          <img src={src} alt="" />
          <span className="hh-sphere"><i className="hh-loop" /></span>
          {emblem && <img className="hh-emblem" src={emblem} alt="" />}
        </div>
      </div>
    </div>
  );
}

function ChristmasDecor() {
  return (
    <div aria-hidden="true">
      <div className="hh-corner hh-corner-l">
        <img className="hh-branch" src="/images/holiday/branche-gauche.webp" alt="" />
        <div className="hh-leds"><Leds items={LEDS_LEFT} /></div>
        <Ornament kind="small" src="/images/holiday/boule-petite.webp" />
        <Ornament kind="main" src="/images/holiday/boule-mpl.webp" emblem="/images/holiday/embleme-afrasia.webp" />
      </div>
      <div className="hh-corner hh-corner-r">
        <img className="hh-branch" src="/images/holiday/branche-droite.webp" alt="" />
        <div className="hh-leds"><Leds items={LEDS_RIGHT} /></div>
        <Ornament kind="right" src="/images/holiday/boule-droite.webp" />
      </div>
    </div>
  );
}

function Star({ x, y, size }: { x: number; y: number; size: number }) {
  const s = size;
  const t = size * 0.045;
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="hh-star hh-loop">
        <circle r={s * 0.62} fill="url(#hh-glow)" />
        <path d={`M0 ${-s} L${t} ${-t} L${s * 1.25} 0 L${t} ${t} L0 ${s} L${-t} ${t} L${-s * 1.25} 0 L${-t} ${-t}Z`} fill="#ffe9b0" />
        <circle r={s * 0.11} fill="#fff" />
      </g>
    </g>
  );
}

function GoldenArc() {
  // Deux calques : la courbe floutée reste fixe, seul le calque léger est redessiné.
  return (
    <>
    <svg className="hh-arc" viewBox="0 0 980 240" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="hh-stroke" x1="0" x2="1">
          <stop offset="0" stopColor="#ffd76a" /><stop offset="0.35" stopColor="#f5d78a" />
          <stop offset="0.6" stopColor="#b88728" /><stop offset="1" stopColor="#fff4d6" />
        </linearGradient>
        <radialGradient id="hh-glow">
          <stop offset="0" stopColor="#fff4d6" stopOpacity="0.95" /><stop offset="0.25" stopColor="#ffd76a" stopOpacity="0.55" />
          <stop offset="1" stopColor="#b88728" stopOpacity="0" />
        </radialGradient>
        <filter id="hh-blur" x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="7" /></filter>
        <filter id="hh-soft" x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="2" /></filter>
      </defs>
      <path d={ARC} stroke="#b88728" strokeWidth="13" strokeLinecap="round" opacity="0.5" filter="url(#hh-blur)" />
      <path d={ARC} stroke="#ffd76a" strokeWidth="4.5" strokeLinecap="round" opacity="0.7" filter="url(#hh-soft)" />
      <path d="M196 20 C92 50 14 110 32 162 C52 210 204 214 350 191 C520 165 620 229 770 201 C850 185 905 166 946 150" stroke="#f5d78a" strokeWidth="0.9" opacity="0.5" />
      <path d={ARC} stroke="url(#hh-stroke)" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
    <svg className="hh-arc" viewBox="0 0 980 240" fill="none" aria-hidden="true" focusable="false">
      <path className="hh-trail hh-loop" d={ARC} pathLength={1} stroke="#f5d98b" strokeWidth="5" opacity="0" />
      <path className="hh-trail hh-trail-2 hh-loop" d={ARC} pathLength={1} stroke="#fff4d6" strokeWidth="2.6" opacity="0" />
      <path className="hh-point hh-loop" d={ARC} pathLength={1} stroke="#ffe4a3" strokeWidth="15" strokeLinecap="round" opacity="0" />
      <path className="hh-point hh-point-2 hh-loop" d={ARC} pathLength={1} stroke="#fffdf6" strokeWidth="7" strokeLinecap="round" opacity="0" />
      {DUST.map((p, i) => (
        <circle key={i} className={i % 3 === 0 ? 'hh-dust hh-loop' : undefined} cx={p.x} cy={p.y} r={p.r} fill={i % 4 ? '#ffd76a' : '#fff4d6'} opacity={p.o} style={i % 3 === 0 ? { animationDelay: `${p.delay}s` } : undefined} />
      ))}
      <Star x={188} y={18} size={44} />
      <Star x={950} y={150} size={38} />
    </svg>
    </>
  );
}

function Holly() {
  const leaf = 'M0 0 C5 -3 6 -9 12 -8 C14 -13 20 -11 22 -14 C25 -10 31 -12 36 -9 C33 -5 35 -1 30 1 C27 5 22 3 19 6 C15 3 9 6 0 0Z';
  return (
    <div className="hh-holly" aria-hidden="true">
      <svg viewBox="-38 -20 76 36">
        <g stroke="#0d3b18" strokeWidth="0.8">
          <path d={leaf} fill="#2c8a3d" transform="translate(2 1)" />
          <path d={leaf} fill="#1f6f30" transform="translate(-2 1) scale(-1 1)" />
        </g>
        <path d="M4 0 Q18 -6 32 -8 M-4 0 Q-18 -6 -32 -8" stroke="#a6d99a" strokeWidth="0.7" fill="none" opacity="0.7" />
        {[[-5, 3], [5, 3], [0, 9]].map(([x, y]) => (
          <g key={`${x}${y}`}><circle cx={x} cy={y} r="4.9" fill="#b71920" /><circle cx={x - 1.5} cy={y - 1.6} r="1.3" fill="#ffb9b0" /></g>
        ))}
      </svg>
    </div>
  );
}

// L'animation d'entrée ne joue qu'au premier chargement, pas à chaque retour sur l'accueil.
let introPlayed = false;

export function HolidayHero2027({ phase }: { phase: 'christmas' | 'newyear' }) {
  const { t, lang } = useI18n();
  const nav = useNavigate();
  const wish = WISHES[lang];
  const christmas = phase === 'christmas';
  const ref = useRef<HTMLElement>(null);
  const [intro] = useState(() => !introPlayed);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    introPlayed = true;
    if (!ref.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  const className = [
    'hh',
    festiveConfig.animationEnabled ? '' : 'hh-static',
    festiveConfig.animationEnabled && intro ? 'hh-intro' : '',
    paused || !visible ? 'hh-paused' : '',
  ].filter(Boolean).join(' ');

  return (
    <section ref={ref} className={className}>
      <link rel="stylesheet" href={FONT_URL} />
      <div className="hh-dots"><DotWaveBackground variant="hero-right" opacity={0.18} animate={true} /></div>
      <img className="hh-photo" src="/images/hero-background.png" alt="" width={1802} height={872} />
      <div className="hh-veil" />

      <div className="hh-side">
        {['PLAY', 'COMPETE', 'GROW', 'TOGETHER'].map((w) => (
          <div key={w} style={{ color: 'rgba(255,255,255,0.7)', fontSize: '15px', fontWeight: 600, letterSpacing: '3px', lineHeight: 1.7 }}>{w}</div>
        ))}
        <div style={{ width: '28px', height: '2px', background: '#4ad569', margin: '14px 0 12px' }} />
        <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: '11px', letterSpacing: '1.5px', lineHeight: 1.6 }}>
          MORE THAN A SPORT<br />A STRONGER MAURITIUS
        </div>
      </div>
      <div className="hh-side-r">
        {['MAURITIUS', 'PADEL', 'FOR A BRIGHTER', 'TOMORROW'].map((w) => (
          <div key={w} style={{ color: 'rgba(255,255,255,0.5)', fontSize: '13px', fontWeight: 600, letterSpacing: '2.5px', lineHeight: 1.6, textShadow: '0 2px 10px rgba(0,0,0,0.9)' }}>{w}</div>
        ))}
        <div style={{ width: '28px', height: '2px', background: '#4ad569', margin: '10px 0 0', marginLeft: 'auto' }} />
      </div>

      {christmas && <ChristmasDecor />}

      <div className="hh-content">
        <img className="hh-lockup" src="/images/padel-federation-mpl.png" alt="Padel Federation — Mauritius Padel League" />
        <div className="hh-badge">
          <img src="/logos/afrasia-padel-league.png" alt="AfrAsia Bank Padel League" />
          <i />
          <span>Saison 2027</span>
        </div>

        <h1 className="hh-title">
          <span>MAURITIUS</span>
          <span className="mpl-text-green">PADEL LEAGUE</span>
        </h1>
        <div className="hh-tag">{t.hero.tagline}</div>

        <div className={christmas ? 'hh-wish' : 'hh-wish hh-wish-ny'} lang={lang}>
          <GoldenArc />
          {christmas && (
            <>
              <span className="hh-line hh-l1"><span>{wish.christmas}</span></span>
              <Holly />
            </>
          )}
          <span className="hh-line hh-l2"><span>{wish.newYear}</span></span>
        </div>

        <div className="hh-cta">
          <button onClick={() => nav(ROUTE_PATHS.CALENDAR)} className="mpl-btn-primary">
            <Calendar size={16} /> {t.hero.cta2} <ChevronRight size={16} />
          </button>
          <button onClick={() => nav(ROUTE_PATHS.LEAGUE)} className="mpl-btn-outline">
            <Users size={16} /> {t.hero.cta1} <ChevronRight size={16} />
          </button>
        </div>

        <div className="hh-stats">
          {[
            { val: MPL_STATS.clubs,       label: t.hero.stats.clubs,       Icon: Users },
            { val: MPL_STATS.courts,      label: t.hero.stats.courts,      Icon: LayoutGrid },
            { val: MPL_STATS.tournaments, label: t.hero.stats.tournaments, Icon: Trophy },
            { val: MPL_STATS.regions,     label: t.hero.stats.regions,     Icon: MapPin },
          ].map((s) => (
            <GlassCard key={s.label} style={{ padding: '22px 12px', textAlign: 'center', position: 'relative' }}>
              <div style={{ position: 'absolute', top: '-1px', left: '50%', transform: 'translateX(-50%)', width: '4px', height: '4px', borderRadius: '50%', background: '#c9a84c', opacity: 0.8 }} />
              <s.Icon size={18} color="#4ad569" style={{ marginBottom: '8px' }} />
              <div className="mpl-stat-num" style={{ fontSize: 'clamp(22px,3.5vw,38px)' }}>{s.val}</div>
              <div style={{ color: '#888', fontSize: '12px', marginTop: '6px', textTransform: 'uppercase', letterSpacing: '0.8px', fontWeight: 600 }}>{s.label}</div>
            </GlassCard>
          ))}
        </div>
      </div>

      {festiveConfig.animationEnabled && (
        <button type="button" className="hh-pause" onClick={() => setPaused((p) => !p)} aria-label={paused ? wish.play : wish.pause} title={paused ? wish.play : wish.pause}>
          {paused ? <Play size={13} /> : <Pause size={13} />}
        </button>
      )}
    </section>
  );
}
