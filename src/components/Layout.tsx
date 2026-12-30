import { useState, useEffect, useRef } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, X, ChevronRight, ChevronDown, UserRound } from 'lucide-react';
import { useI18n } from '@/hooks/useI18n';
import { ROUTE_PATHS, REGION_CONFIG, CATEGORY_CONFIG, MPL_STATS } from '@/lib/index';
import type { Region, TournamentCategory, Language } from '@/lib/index';
import { DotWaveBackground, DotDivider } from '@/components/DotWaveBackground';
import { MPL_CALENDAR_UPDATED } from '@/data/mpl2027';
import { getSupabaseClient, IS_TRIAL_MODE } from '@/lib/supabase';

// Mode public : lien Admin masqué dans la navigation (VITE_PUBLIC_MODE=true au build)
const IS_PUBLIC_MODE = __IS_PUBLIC_BUILD__ || import.meta.env.VITE_PUBLIC_MODE === 'true';

// ── MPL Logo (vraie image) ─────────────────────────────────────────────────────
export function MPLLogo({ size = 40 }: { size?: number }) {
  // Logo transparent 670×441 → ratio paysage ~1.52
  const width = Math.round(size * (670 / 441));
  return (
    <img
      src="/images/mpl-logo.png"
      alt="Mauritius Padel League"
      width={width}
      height={size}
      style={{ objectFit: 'contain', display: 'block' }}
    />
  );
}

// ── Category Badge ────────────────────────────────────────────────────────────
export function CategoryBadge({ category, size = 'sm' }: { category: TournamentCategory | string; size?: 'xs' | 'sm' | 'md' }) {
  // Normaliser : 'M 25' → 'M25', null/undefined → fallback
  const normalized = (category ?? '').toString().replace(/\s/g, '').toUpperCase() as TournamentCategory;
  const cfg = CATEGORY_CONFIG[normalized] ?? { label: category || '?', color: '#4ad569', bg: 'rgba(74,213,105,0.15)' };
  const pad = size === 'xs' ? '2px 6px' : size === 'md' ? '4px 12px' : '3px 8px';
  const fs  = size === 'xs' ? '10px' : size === 'md' ? '13px' : '11px';
  return (
    <span style={{
      background: cfg.bg, color: cfg.color, border: `1px solid ${cfg.color}40`,
      borderRadius: '6px', padding: pad, fontSize: fs, fontWeight: 700, letterSpacing: '0.5px',
    }}>
      {cfg.label}
    </span>
  );
}

// ── Region Badge ──────────────────────────────────────────────────────────────
export function RegionBadge({ region, lang = 'fr' }: { region: string; lang?: string }) {
  const cfg = REGION_CONFIG[region as Region] ?? { color: '#4ad569', bg: 'rgba(74,213,105,0.15)', name_en: region };
  const label = lang === 'en' ? cfg.name_en : region;
  return (
    <span style={{
      background: cfg.bg, color: cfg.color, border: `1px solid ${cfg.color}40`,
      borderRadius: '6px', padding: '2px 8px', fontSize: '11px', fontWeight: 600,
    }}>
      {label}
    </span>
  );
}

// ── Status Badge ──────────────────────────────────────────────────────────────
export function StatusBadge({ status, lang = 'fr' }: { status: string; lang?: string }) {
  const cfg: Record<string, { fr: string; en: string; color: string; bg: string }> = {
    open:      { fr: 'Ouvert',   en: 'Open',        color: '#10b981', bg: 'rgba(16,185,129,0.15)' },
    closed:    { fr: 'Fermé',    en: 'Closed',      color: '#ef4444', bg: 'rgba(239,68,68,0.15)'  },
    soon:      { fr: 'Bientôt',  en: 'Coming Soon', color: '#f59e0b', bg: 'rgba(245,158,11,0.15)' },
    upcoming:  { fr: 'À venir',  en: 'Upcoming',    color: '#60a5fa', bg: 'rgba(96,165,250,0.15)' },
    draw:      { fr: 'Tirage',   en: 'Draw',        color: '#f59e0b', bg: 'rgba(245,158,11,0.15)' },
    cancelled: { fr: 'Annulé',   en: 'Cancelled',   color: '#ef4444', bg: 'rgba(239,68,68,0.15)'  },
    ongoing:   { fr: 'En cours', en: 'Ongoing',     color: '#8b5cf6', bg: 'rgba(139,92,246,0.15)' },
    completed: { fr: 'Terminé',  en: 'Completed',   color: '#a0a0a0', bg: 'rgba(160,160,160,0.15)'},
  };
  const c = cfg[status] ?? cfg.soon;
  return (
    <span style={{
      background: c.bg, color: c.color, border: `1px solid ${c.color}40`,
      borderRadius: '6px', padding: '3px 8px', fontSize: '11px', fontWeight: 700,
    }}>
      {lang === 'en' ? c.en : c.fr}
    </span>
  );
}

// ── Trend Arrow ───────────────────────────────────────────────────────────────
export function TrendArrow({ trend }: { trend: 'up' | 'down' | 'same' }) {
  if (trend === 'up')   return <span style={{ color: '#4ad569', fontSize: '14px' }}>▲</span>;
  if (trend === 'down') return <span style={{ color: '#ef4444', fontSize: '14px' }}>▼</span>;
  return <span style={{ color: '#a0a0a0', fontSize: '14px' }}>—</span>;
}

// ── Rank Medal ────────────────────────────────────────────────────────────────
export function RankMedal({ rank }: { rank: number }) {
  if (rank === 1) return <span style={{ fontSize: '20px' }}>🏆</span>;
  if (rank === 2) return <span style={{ fontSize: '20px' }}>🥈</span>;
  if (rank === 3) return <span style={{ fontSize: '20px' }}>🥉</span>;
  return (
    <span style={{
      width: '28px', height: '28px', borderRadius: '50%',
      background: 'rgba(74,213,105,0.1)', border: '1px solid rgba(74,213,105,0.3)',
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      color: '#4ad569', fontWeight: 700, fontSize: '12px',
    }}>
      {rank}
    </span>
  );
}

// ── Glass Card ────────────────────────────────────────────────────────────────
export function GlassCard({
  children, className = '', style = {}, hoverable = true,
}: {
  children: React.ReactNode; className?: string; style?: React.CSSProperties; hoverable?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  return (
    <div
      className={`mpl-card ${className}`}
      style={{
        /* rim-light top border always visible, intensifies on hover */
        borderTop: hovered && hoverable
          ? '1px solid rgba(74,213,105,0.55)'
          : '1px solid rgba(74,213,105,0.22)',
        /* left accent line on hover — premium sport card feel */
        borderLeft: hovered && hoverable
          ? '1px solid rgba(74,213,105,0.45)'
          : '1px solid rgba(74,213,105,0.12)',
        ...style,
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* Shimmer highlight on hover */}
      {hovered && hoverable && (
        <div style={{
          position: 'absolute', top: 0, left: '-100%', right: 0,
          height: '1px',
          background: 'linear-gradient(90deg, transparent 0%, rgba(74,213,105,0.6) 50%, transparent 100%)',
          animation: 'shimmer 1.2s ease forwards',
          pointerEvents: 'none',
        }} />
      )}
      {children}
    </div>
  );
}

// ── Navbar ────────────────────────────────────────────────────────────────────
type NavItem = { to: string; label: string };
type NavEntry = NavItem | { label: string; items: NavItem[] };

function navLinkStyle(isActive: boolean): React.CSSProperties {
  return {
    padding: '7px 14px', borderRadius: '8px', textDecoration: 'none',
    fontSize: '14px', fontWeight: isActive ? 600 : 500,
    color: isActive ? '#4ad569' : 'rgba(255,255,255,0.78)',
    background: isActive ? 'rgba(74,213,105,0.08)' : 'transparent',
    transition: 'color 0.2s ease, background 0.2s ease',
    letterSpacing: '0.1px',
    display: 'inline-flex', alignItems: 'center', gap: '4px',
  };
}

function mobileLinkStyle(isActive: boolean, nested: boolean): React.CSSProperties {
  return {
    display: 'block', padding: nested ? '11px 10px 11px 22px' : '13px 10px', textDecoration: 'none',
    color: isActive ? '#4ad569' : 'rgba(255,255,255,0.85)',
    borderBottom: nested ? 'none' : '1px solid rgba(255,255,255,0.05)',
    borderRadius: '8px',
    background: isActive ? 'rgba(74,213,105,0.08)' : 'transparent',
    fontWeight: isActive ? 600 : 400,
  };
}

// Menu deroulant (desktop) : ouvert au clic ou au clavier, ferme sur Echap,
// clic exterieur ou changement de page. Actif si une de ses pages est ouverte.
function NavGroup({ label, items }: { label: string; items: NavItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const location = useLocation();
  const active = items.some(item => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`));
  const menuId = `nav-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

  useEffect(() => { setOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);

  return (
    <div ref={ref} style={{ position: 'relative' }} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={menuId}
        // Le survol ouvre deja le menu : un clic souris (detail >= 1) le garde
        // ouvert au lieu de le refermer ; au clavier (detail 0), Entree bascule.
        onClick={e => { const fromKeyboard = e.detail === 0; setOpen(v => (fromKeyboard ? !v : true)); }}
        onMouseEnter={() => setOpen(true)}
        className={`mpl-nav-link${active ? ' active' : ''}`}
        style={{ ...navLinkStyle(active), border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
      >
        {label} <ChevronDown size={14} style={{ transition: 'transform 0.2s', transform: open ? 'rotate(180deg)' : 'none' }} />
      </button>
      {open && (
        <div id={menuId} style={{
          position: 'absolute', top: '100%', left: 0, paddingTop: '6px', minWidth: '190px', zIndex: 120,
        }}>
          <div style={{
            background: 'rgba(12,12,12,0.98)', border: '1px solid rgba(74,213,105,0.18)', borderRadius: '12px',
            padding: '6px', boxShadow: '0 16px 40px rgba(0,0,0,0.55)',
          }}>
            {items.map(item => (
              <NavLink key={item.to} to={item.to} style={({ isActive }) => ({ ...navLinkStyle(isActive), display: 'flex', width: '100%', boxSizing: 'border-box' })}>
                {item.label}
              </NavLink>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Session joueur Supabase (lien magique) : le bouton du header passe de
// "Se connecter" a "Mon espace" quand un joueur est connecte, et revient a
// "Se connecter" a la deconnexion (signOut depuis l'Espace Joueur).
function usePlayerSignedIn(): boolean {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    let cancelled = false;
    client.auth.getSession().then(({ data }) => {
      if (!cancelled) setSignedIn(!!data.session);
    });
    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      if (!cancelled) setSignedIn(!!session);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);
  return signedIn;
}

export function Navbar() {
  const { lang, setLang, t } = useI18n();
  const signedIn = usePlayerSignedIn();
  const accountLabel = signedIn ? t.nav.mySpace : t.nav.login;
  const signedInDot = (
    <span aria-hidden style={{ width: '7px', height: '7px', borderRadius: '50%', background: '#0a0a0a', boxShadow: '0 0 0 2px rgba(10,10,10,0.25)' }} />
  );
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  // Le header (limité à 1600px) n'a la place pour les 3 logos
  // (MPL+Padel Federation+AfrAsia) ET tous les liens de nav (+ Admin +
  // Se connecter + FR/EN) sans se chevaucher qu'au-dela de ~1600px
  // -> on masque Padel Federation+AfrAsia en dessous (comme sur mobile) et on
  // garde juste le logo MPL. Seuil volontairement large : chaque ajout
  // au header (bouton Se connecter, lien Admin) a deja fait deborder ce
  // calcul deux fois par le passe, mieux vaut trop de marge que pas assez.
  const [isCompact, setIsCompact] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    // Meme en cachant Padel Federation+AfrAsia (isCompact), le seul logo MPL + les 10
    // liens de nav + (Admin en version admin) + Se connecter + FR/EN ne
    // rentrent plus en dessous de ~1300px sans deborder - verifie a la main
    // en mesurant chaque lien jusqu'a ce que rien ne depasse. Seuil au menu
    // mobile releve en consequence (au lieu de 820px) pour que ce soit fiable
    // sur les deux versions (admin, plus chargee d'un lien, y compris).
    const mediaQuery = window.matchMedia('(max-width: 1100px)');
    const syncMobile = () => {
      setIsMobile(mediaQuery.matches);
      if (!mediaQuery.matches) setOpen(false);
    };
    syncMobile();
    mediaQuery.addEventListener('change', syncMobile);
    return () => mediaQuery.removeEventListener('change', syncMobile);
  }, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 1360px)');
    const syncCompact = () => setIsCompact(mediaQuery.matches);
    syncCompact();
    mediaQuery.addEventListener('change', syncCompact);
    return () => mediaQuery.removeEventListener('change', syncCompact);
  }, []);

  // Navigation regroupee : 5 entrees au lieu de 10. Toutes les routes
  // existantes restent accessibles (et leurs liens directs inchanges).
  const navEntries: NavEntry[] = [
    { label: t.nav.tournaments, items: [
      { to: ROUTE_PATHS.CALENDAR, label: t.nav.calendar },
      { to: ROUTE_PATHS.RESULTS,  label: t.nav.results  },
    ] },
    { to: ROUTE_PATHS.RANKINGS,     label: t.nav.rankings },
    { to: ROUTE_PATHS.HISTORY,      label: t.nav.history  },
    { to: ROUTE_PATHS.PLAYER_SPACE, label: t.nav.players  },
    { to: ROUTE_PATHS.CLUBS,        label: t.nav.clubs    },
    { label: t.nav.league, items: [
      { to: ROUTE_PATHS.LEAGUE,  label: t.nav.presentation },
      { to: ROUTE_PATHS.REGIONS, label: t.nav.regions },
      { to: ROUTE_PATHS.GALLERY, label: t.nav.gallery },
    ] },
  ];

  return (
    <nav style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100,
      background: scrolled
        ? 'rgba(8,8,8,0.97)'
        : 'rgba(10,10,10,0.72)',
      backdropFilter: 'blur(24px)',
      WebkitBackdropFilter: 'blur(24px)',
      borderBottom: scrolled
        ? '1px solid rgba(74,213,105,0.18)'
        : '1px solid rgba(74,213,105,0.08)',
      boxShadow: scrolled
        ? '0 4px 32px rgba(0,0,0,0.5), 0 1px 0 rgba(74,213,105,0.08)'
        : 'none',
      transition: 'all 0.35s cubic-bezier(0.4, 0, 0.2, 1)',
      // Sur ordinateur, les sous-menus Tournois / La Ligue debordent sous la
      // barre : overflow-x: hidden forcait overflow-y: auto et les masquait.
      overflowX: isMobile ? 'hidden' as const : 'visible' as const,
    }}>
      <div style={{
        maxWidth: '1600px',
        margin: '0 auto',
        padding: isMobile ? '0 14px' : '0 24px',
        height: isMobile ? '58px' : '64px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: isMobile ? '10px' : '18px',
      }}>
        {/* Logo MPL + Padel Federation + badge AfrAsia */}
        <Link to={ROUTE_PATHS.HOME} style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: isMobile ? '10px' : '14px', flexShrink: 0 }}>
          <MPLLogo size={isMobile ? 32 : 44} />
          {/* Séparateur + logo Padel Federation (fédération de tutelle 2027) */}
          <div style={{
            display: (isMobile || isCompact) ? 'none' : 'flex', alignItems: 'center', gap: '10px', flexShrink: 0,
            borderLeft: '1px solid rgba(255,255,255,0.1)', paddingLeft: '12px',
          }}>
            <img
              src="/images/padel-federation.png"
              alt="Padel Federation"
              style={{ height: '40px', width: 'auto', flexShrink: 0, objectFit: 'contain' }}
            />
          </div>
          {/* Séparateur + logo AfrAsia Bank Padel League */}
          <div style={{
            display: (isMobile || isCompact) ? 'none' : 'flex', alignItems: 'center', gap: '8px', flexShrink: 0,
            borderLeft: '1px solid rgba(255,255,255,0.1)', paddingLeft: '12px',
          }}>
            <img
              src="/logos/afrasia-padel-league.png"
              alt="AfrAsia Bank Padel League"
              style={{
                height: '52px', width: 'auto', flexShrink: 0, objectFit: 'contain',
                filter: 'brightness(1.1)',
                opacity: 0.9,
              }}
            />
          </div>
        </Link>

        {/* Desktop links */}
        <div style={{ display: isMobile ? 'none' : 'flex', gap: '2px', alignItems: 'center' }}>
          {navEntries.map(entry => ('items' in entry
            ? <NavGroup key={entry.label} label={entry.label} items={entry.items} />
            : (
            <NavLink
              key={entry.to}
              to={entry.to}
              className={({ isActive }) => `mpl-nav-link${isActive ? ' active' : ''}`}
              style={({ isActive }) => navLinkStyle(isActive)}
            >
              {entry.label}
            </NavLink>
          )))}
          {!IS_PUBLIC_MODE && (
            <NavLink
              to={ROUTE_PATHS.ADMIN}
              className={({ isActive }) => `mpl-nav-link${isActive ? ' active' : ''}`}
              style={({ isActive }) => ({
                padding: '7px 14px', borderRadius: '8px', textDecoration: 'none',
                fontSize: '14px', fontWeight: isActive ? 600 : 500,
                color: isActive ? '#4ad569' : 'rgba(255,255,255,0.72)',
                background: isActive ? 'rgba(74,213,105,0.08)' : 'transparent',
                transition: 'color 0.2s ease, background 0.2s ease',
              })}
            >
              {t.nav.admin}
            </NavLink>
          )}
        </div>

        {/* Right side: connexion joueur + lang toggle */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <Link
            to={ROUTE_PATHS.PLAYER_SPACE}
            style={{
              display: isMobile ? 'none' : 'flex', alignItems: 'center', gap: '6px',
              padding: '7px 14px', borderRadius: '20px', textDecoration: 'none',
              fontSize: '13px', fontWeight: 700, color: '#0a0a0a',
              background: '#4ad569', whiteSpace: 'nowrap',
            }}
          >
            <UserRound size={15} /> {accountLabel} {signedIn && signedInDot}
          </Link>
          <div style={{
            display: 'flex', background: 'rgba(255,255,255,0.05)',
            borderRadius: '20px', padding: '3px', border: '1px solid rgba(255,255,255,0.1)',
          }}>
            {(['fr','en'] as Language[]).map(l => (
              <button
                key={l}
                onClick={() => setLang(l)}
                style={{
                  padding: '4px 12px', borderRadius: '16px', border: 'none', cursor: 'pointer',
                  fontSize: '12px', fontWeight: 700, transition: 'all 0.2s',
                  background: lang === l ? '#4ad569' : 'transparent',
                  color: lang === l ? '#0a0a0a' : 'rgba(255,255,255,0.5)',
                  textTransform: 'uppercase',
                }}
              >
                {l}
              </button>
            ))}
          </div>
          {/* Hamburger */}
          <button
            onClick={() => setOpen(!open)}
            aria-label={open ? 'Fermer le menu' : 'Ouvrir le menu'}
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              border: '1px solid rgba(255,255,255,0.12)',
              background: open ? 'rgba(74,213,105,0.14)' : 'rgba(255,255,255,0.06)',
              color: 'white',
              cursor: 'pointer',
              display: isMobile ? 'inline-flex' : 'none',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {open ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {open && isMobile && (
        <div style={{
          background: 'rgba(10,10,10,0.98)', padding: '10px 14px 16px',
          borderTop: '1px solid rgba(74,213,105,0.1)',
          maxHeight: 'calc(100vh - 58px)',
          overflowY: 'auto',
        }}>
          <Link
            to={ROUTE_PATHS.PLAYER_SPACE}
            onClick={() => setOpen(false)}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
              padding: '13px 10px', margin: '0 0 10px', borderRadius: '8px', textDecoration: 'none',
              fontSize: '14px', fontWeight: 700, color: '#0a0a0a', background: '#4ad569',
            }}
          >
            <UserRound size={16} /> {accountLabel} {signedIn && signedInDot}
          </Link>
          {[
            { to: ROUTE_PATHS.HOME, label: t.nav.home } as NavEntry,
            ...navEntries,
            ...(!IS_PUBLIC_MODE ? [{ to: ROUTE_PATHS.ADMIN, label: t.nav.admin } as NavEntry] : []),
          ].map(entry => ('items' in entry
            ? (
              <div key={entry.label} role="group" aria-label={entry.label} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)', padding: '6px 0' }}>
                <div style={{ padding: '8px 10px 4px', color: '#6b7280', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px' }}>{entry.label}</div>
                {entry.items.map(item => (
                  <NavLink key={item.to} to={item.to} onClick={() => setOpen(false)} style={({ isActive }) => mobileLinkStyle(isActive, true)}>
                    {item.label}
                  </NavLink>
                ))}
              </div>
            )
            : (
              <NavLink key={entry.to} to={entry.to} end={entry.to === '/'} onClick={() => setOpen(false)} style={({ isActive }) => mobileLinkStyle(isActive, false)}>
                {entry.label}
              </NavLink>
            )))}
        </div>
      )}
    </nav>
  );
}

// ── Footer ────────────────────────────────────────────────────────────────────
export function Footer() {
  const { t, lang } = useI18n();
  const links = [
    { to: ROUTE_PATHS.HOME,     label: t.nav.home     },
    { to: ROUTE_PATHS.LEAGUE,   label: t.nav.league   },
    { to: ROUTE_PATHS.REGIONS,  label: t.nav.regions  },
    { to: ROUTE_PATHS.CLUBS,    label: t.nav.clubs    },
    { to: ROUTE_PATHS.CALENDAR, label: t.nav.calendar },
    { to: ROUTE_PATHS.RANKINGS, label: t.nav.rankings },
    { to: ROUTE_PATHS.PLAYER_SPACE, label: t.nav.players },
    { to: ROUTE_PATHS.RESULTS,  label: t.nav.results  },
    { to: ROUTE_PATHS.HISTORY,  label: t.nav.history  },
    { to: ROUTE_PATHS.GALLERY,  label: t.nav.gallery  },
  ];
  return (
    <footer style={{
      background: 'linear-gradient(180deg, #060606 0%, #030303 100%)',
      borderTop: '1px solid rgba(74,213,105,0.12)',
      padding: '60px 0 24px',
      position: 'relative',
      overflow: 'hidden',
    }}>
      {/* Dot-wave background — bottom-right corner */}
      <DotWaveBackground variant="corner-br" opacity={0.10} animate={false} />
      {/* Subtle top gradient line */}
      <div style={{
        position: 'absolute', top: 0, left: 0, right: 0, height: '1px',
        background: 'linear-gradient(90deg, transparent 0%, rgba(74,213,105,0.35) 40%, rgba(201,168,76,0.2) 60%, transparent 100%)',
      }} />
      <div style={{ maxWidth: '1280px', margin: '0 auto', padding: '0 24px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: '40px', marginBottom: '48px' }}>
          {/* Col 1 */}
          <div>
            <MPLLogo size={36} />
            <p style={{ color: '#a0a0a0', fontSize: '14px', lineHeight: 1.7, marginTop: '16px', maxWidth: '240px' }}>
              {t.footer.description}
            </p>
          </div>
          {/* Col 2 */}
          <div>
            <h4 style={{ color: 'white', fontWeight: 700, marginBottom: '16px', fontSize: '15px' }}>{t.footer.navigation}</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {links.map(l => (
                <Link key={l.to} to={l.to} style={{ color: '#a0a0a0', textDecoration: 'none', fontSize: '14px', transition: 'color 0.2s' }}
                  onMouseEnter={e => (e.currentTarget.style.color = '#4ad569')}
                  onMouseLeave={e => (e.currentTarget.style.color = '#a0a0a0')}>
                  {l.label}
                </Link>
              ))}
            </div>
          </div>
          {/* Col 3 */}
          <div>
            <h4 style={{ color: 'white', fontWeight: 700, marginBottom: '16px', fontSize: '15px' }}>{t.footer.tournaments}</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {(['M25','M50','M100','M250','M500','M1000'] as TournamentCategory[]).map(cat => (
                <div key={cat} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <CategoryBadge category={cat} size="xs" />
                </div>
              ))}
            </div>
          </div>
          {/* Col 4 — Contacts officiels */}
          <div>
            <h4 style={{ color: 'white', fontWeight: 700, marginBottom: '16px', fontSize: '15px' }}>{t.footer.contact}</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>

              {/* ── Pascal Hoffmann / Padel Federation ── */}
              <div>
                <p style={{ color: 'white', fontSize: '13px', fontWeight: 700, margin: '0 0 1px' }}>Pascal Hoffmann</p>
                <p style={{ color: '#3b82f6', fontSize: '11px', fontWeight: 600, margin: '0 0 7px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Padel Federation
                </p>
                {[
                  { icon: '📞', href: 'tel:+23059449474',           label: '+230 5944 9474' },
                  { icon: '✉️', href: 'mailto:pascal@padelleague.mu', label: 'pascal@padelleague.mu' },
                  { icon: '📍', href: null,                          label: 'C/o Urban Sport, Chemin 20 Pieds, Grand Baie, Mauritius' },
                ].map(({ icon, href, label }) => (
                  <div key={label} style={{ display: 'flex', gap: '7px', alignItems: 'flex-start', marginBottom: '5px' }}>
                    <span style={{ fontSize: '11px', marginTop: '1px', flexShrink: 0 }}>{icon}</span>
                    {href ? (
                      <a href={href} style={{ color: '#a0a0a0', fontSize: '12px', textDecoration: 'none', lineHeight: 1.4 }}
                        onMouseEnter={e => (e.currentTarget.style.color = '#4ad569')}
                        onMouseLeave={e => (e.currentTarget.style.color = '#a0a0a0')}>{label}</a>
                    ) : (
                      <span style={{ color: '#a0a0a0', fontSize: '12px', lineHeight: 1.4 }}>{label}</span>
                    )}
                  </div>
                ))}
              </div>

              {/* séparateur */}
              <div style={{ borderTop: '1px solid rgba(255,255,255,0.07)' }} />

              {/* ── Mathieu Vallet / Responsable technique ── */}
              <div>
                <p style={{ color: 'white', fontSize: '13px', fontWeight: 700, margin: '0 0 1px' }}>Mathieu Vallet</p>
                <p style={{ color: '#f59e0b', fontSize: '11px', fontWeight: 600, margin: '0 0 7px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Responsable Technique
                </p>
                {[
                  { icon: '📞', href: 'tel:+23059792962',              label: '+230 5979 2962' },
                  { icon: '💬', href: 'https://wa.me/23059792962',     label: 'WhatsApp' },
                  { icon: '✉️', href: 'mailto:mathieu@padelleague.mu', label: 'mathieu@padelleague.mu' },
                ].map(({ icon, href, label }) => (
                  <div key={label} style={{ display: 'flex', gap: '7px', alignItems: 'flex-start', marginBottom: '5px' }}>
                    <span style={{ fontSize: '11px', marginTop: '1px', flexShrink: 0 }}>{icon}</span>
                    <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noreferrer"
                      style={{ color: '#a0a0a0', fontSize: '12px', textDecoration: 'none', lineHeight: 1.4 }}
                      onMouseEnter={e => (e.currentTarget.style.color = '#f59e0b')}
                      onMouseLeave={e => (e.currentTarget.style.color = '#a0a0a0')}>{label}</a>
                  </div>
                ))}
              </div>

              {/* séparateur */}
              <div style={{ borderTop: '1px solid rgba(255,255,255,0.07)' }} />

              {/* ── Christian Bezandry / MPL ── */}
              <div>
                <p style={{ color: 'white', fontSize: '13px', fontWeight: 700, margin: '0 0 1px' }}>Christian Bezandry</p>
                <p style={{ color: '#4ad569', fontSize: '11px', fontWeight: 600, margin: '0 0 7px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Mauritius Padel League
                </p>
                {[
                  { icon: '📞', href: 'tel:+23052541007',                    label: '+230 5254 1007' },
                  { icon: '✉️', href: 'mailto:christian@padelleague.mu',      label: 'christian@padelleague.mu' },
                ].map(({ icon, href, label }) => (
                  <div key={label} style={{ display: 'flex', gap: '7px', alignItems: 'flex-start', marginBottom: '5px' }}>
                    <span style={{ fontSize: '11px', marginTop: '1px', flexShrink: 0 }}>{icon}</span>
                    {href ? (
                      <a href={href} style={{ color: '#a0a0a0', fontSize: '12px', textDecoration: 'none', lineHeight: 1.4 }}
                        onMouseEnter={e => (e.currentTarget.style.color = '#3b82f6')}
                        onMouseLeave={e => (e.currentTarget.style.color = '#a0a0a0')}>{label}</a>
                    ) : (
                      <span style={{ color: '#a0a0a0', fontSize: '12px', lineHeight: 1.4 }}>{label}</span>
                    )}
                  </div>
                ))}
              </div>

            </div>
          </div>
        </div>

        {/* ── Sponsors strip ─────────────────────────────────────────── */}
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '36px' }}>

          {/* ── Titre partenaire officiel ── */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '12px' }}>
            <span style={{ color: '#444', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '2px', fontWeight: 700, flexShrink: 0 }}>
              {t.footer.partner}
            </span>
            <div style={{ flex: 1, height: '1px', background: 'rgba(255,255,255,0.05)' }} />
          </div>

          {/* Logo Padel Federation + MPL + AfrAsia Bank Padel League */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'center', marginBottom: '28px' }}>
            {/* Padel Federation / MPL */}
            <div style={{ background: '#000', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '10px', padding: '8px 16px' }}>
              <img src="/images/padel-federation-mpl.png" alt="Padel Federation – Mauritius Padel League"
                style={{ height: '96px', maxWidth: '78vw', width: 'auto', objectFit: 'contain', display: 'block' }} />
            </div>
            {/* ── AfrAsia Bank Padel League — sponsor titre mis en évidence ── */}
            <div style={{
              background: 'linear-gradient(135deg, rgba(74,213,105,0.08) 0%, rgba(0,0,0,0.6) 100%)',
              border: '1px solid rgba(74,213,105,0.25)',
              borderRadius: '14px', padding: '16px 24px',
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px',
              position: 'relative', overflow: 'hidden',
              boxShadow: '0 0 32px rgba(74,213,105,0.08)',
            }}>
              {/* Dot accent */}
              <div style={{ position: 'absolute', top: 8, right: 8, width: 4, height: 4, borderRadius: '50%', background: '#4ad569', opacity: 0.4 }} />
              <span style={{ color: '#4ad569', fontSize: '9px', letterSpacing: '2px', textTransform: 'uppercase', fontWeight: 700 }}>
                Sponsor Titre
              </span>
              <img
                src="/logos/afrasia-padel-league.png"
                alt="AfrAsia Bank Padel League"
                style={{ height: '40px', width: 'auto', objectFit: 'contain', filter: 'brightness(1.1)' }}
              />
              <img
                src="/logos/afrasia-bank.png"
                alt="AfrAsia Bank"
                style={{ height: '28px', width: 'auto', objectFit: 'contain', filter: 'brightness(1.05)', opacity: 0.8 }}
              />
            </div>
          </div>

          {/* ── Titre sponsors ── */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '14px' }}>
            <span style={{ color: '#444', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '2px', fontWeight: 700, flexShrink: 0 }}>
              {t.footer.sponsor}
            </span>
            <div style={{ flex: 1, height: '1px', background: 'rgba(255,255,255,0.05)' }} />
          </div>

          {/* ── Sponsors : 2 lignes ── */}
          {(() => {
            // Partenaires 2027 — ordre de la bande logos 2027 (06 DESIGN & LOGOS/LOGO 2027, brief du 06/11/2026) :
            // San Pellegrino retiré ; Varta ajouté tout à droite de la ligne 1 ; Secure Services n'est plus partenaire.
            // VARTA.svg : logo officiel « Negative RGB » (fond sombre), dossier « VARTA Logo All (1) ».
            // Ligne 1 : sponsors premium
            const line1 = [
              { src: '/images/AFRASIA.png',       alt: 'AfrAsia Bank',    h: 84  },
              { src: '/images/MONT CHOISY.png',   alt: 'Mont Choisy',     h: 80  },
              { src: '/images/LEAL.png',           alt: 'Leal Group',      h: 72  },
              { src: '/images/HEINEKEN.png',       alt: 'Heineken 0.0',   h: 100 },
              { src: '/images/VARTA.svg',         alt: 'Varta',           h: 44  },
            ];
            // Ligne 2 : sponsors secondaires
            const line2 = [
              { src: '/images/SIS.png',            alt: 'SiS Science in Sport',      h: 84  },
              { src: '/images/CRYSTAL.png',        alt: 'Crystal',                   h: 76  },
              { src: '/images/PADEL HOUSE.png',    alt: 'Padel House',               h: 92  },
              { src: '/images/DOVE.png',           alt: 'Dove Men+Care',             h: 104 },
            ];
            // Ligne 3 : partenaires
            const line3 = [
              { src: '/images/BEACHCOMBER.png',    alt: 'Beachcomber Resorts',   h: 80  },
              { src: '/images/METAL CONCEPT.png',  alt: 'Metal Concept Ltee',    h: 92  },
              { src: '/images/PROTEZ MORIS.png',   alt: 'Protez Moris',          h: 104 },
            ];
            const logoCard = ({ src, alt, h }: { src: string; alt: string; h: number }) => (
              <div key={alt} style={{
                background: '#000',
                border: '1px solid rgba(255,255,255,0.07)',
                borderRadius: '10px',
                padding: '10px 18px',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'border-color 0.2s, opacity 0.2s',
                opacity: 0.85,
              }}
                onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.borderColor = 'rgba(74,213,105,0.3)'; (e.currentTarget as HTMLDivElement).style.opacity = '1'; }}
                onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.borderColor = 'rgba(255,255,255,0.07)'; (e.currentTarget as HTMLDivElement).style.opacity = '0.85'; }}
              >
                <img src={src} alt={alt} style={{ height: `${h}px`, width: 'auto', objectFit: 'contain', display: 'block' }} />
              </div>
            );
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '32px' }}>
                {/* Ligne 1 — sponsors principaux */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                  {line1.map(logoCard)}
                </div>
                {/* Ligne 2 — sponsors secondaires */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                  {line2.map(logoCard)}
                </div>
                {/* Ligne 3 — partenaires */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                  {line3.map(logoCard)}
                </div>
              </div>
            );
          })()}

          {/* Copyright + réseaux sociaux */}
          <DotDivider color="#4ad569" opacity={0.2} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', paddingTop: '16px' }}>
            <p style={{ color: '#444', fontSize: '12px', margin: 0 }}>
              © 2027 Mauritius Padel League · {lang === 'fr' ? 'Tous droits réservés' : 'All rights reserved'}
            </p>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
              {/* 2027 : liens Facebook / Instagram de la MSRA retirés (passage sous la Padel Federation) */}
              {/* YouTube */}
              <a href="https://www.youtube.com/channel/UCgOrn3BlAsqyqY2G0JTT--Q" target="_blank" rel="noopener noreferrer"
                style={{ color: '#555', transition: 'color 0.2s', textDecoration: 'none', fontSize: '13px', fontWeight: 500 }}
                onMouseEnter={e => (e.currentTarget.style.color = '#ff0000')}
                onMouseLeave={e => (e.currentTarget.style.color = '#555')}>
                YouTube
              </a>
              <span style={{ color: '#333' }}>·</span>
              <span style={{ color: '#2a2a2a', fontSize: '11px' }}>
                {lang === 'fr' ? 'Saison 2027' : 'Season 2027'}
              </span>
            </div>
          </div>

        </div>
      </div>
    </footer>
  );
}

// ── Page Layout ────────────────────────────────────────────────────────────────
// Bandeau permanent de la version d'essai (VITE_TRIAL_MODE=true uniquement).
function TrialBanner() {
  // Les pages fixent leur titre (useSeo) apres ce composant : on re-prefixe a
  // chaque changement du <title>.
  useEffect(() => {
    const prefix = () => { if (!document.title.startsWith('[ESSAI]')) document.title = `[ESSAI] ${document.title}`; };
    prefix();
    const title = document.querySelector('title');
    if (!title) return;
    const observer = new MutationObserver(prefix);
    observer.observe(title, { childList: true, characterData: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return (
    <div role="status" style={{
      position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 200,
      background: '#f59e0b', color: '#0a0a0a', textAlign: 'center',
      padding: '7px 12px', fontSize: '12px', fontWeight: 900, letterSpacing: '0.4px',
      boxShadow: '0 -6px 20px rgba(0,0,0,0.45)',
    }}>
      VERSION D'ESSAI · non publiée · aucune écriture ni e-mail · données réelles en lecture seule
    </div>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const { lang } = useI18n();
  const updated = new Date(MPL_CALENDAR_UPDATED + 'T12:00:00Z').toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <div style={{ minHeight: '100vh', background: '#0a0a0a', color: 'white', fontFamily: 'Inter,sans-serif', minWidth: '360px', paddingBottom: IS_TRIAL_MODE ? '34px' : 0 }}>
      <Navbar />
      <main style={{ paddingTop: '64px' }}>
        {children}
      </main>
      <Footer />
      {/* Bandeau saison 2027 — date de mise à jour lue dans mpl2027.ts (générée depuis le CSV du calendrier) */}
      <div style={{
        position: 'fixed', left: 12, bottom: 12, zIndex: 90,
        padding: '6px 11px', borderRadius: '999px',
        background: 'rgba(250,204,21,0.92)', color: '#111',
        fontSize: '11px', fontWeight: 900, letterSpacing: '0.3px',
        boxShadow: '0 6px 18px rgba(0,0,0,0.45)', pointerEvents: 'none',
      }}>
        {lang === 'fr' ? `MPL 2027 · calendrier officiel, mis à jour le ${updated}` : `MPL 2027 · official calendar, updated ${updated}`}
      </div>
      {IS_TRIAL_MODE && <TrialBanner />}
    </div>
  );
}
