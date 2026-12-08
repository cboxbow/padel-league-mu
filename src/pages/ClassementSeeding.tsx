import { useState, useMemo, useEffect, Fragment } from 'react';
import { Link } from 'react-router-dom';
import { Search, Lock, CalendarDays, ShieldCheck, ArrowUp, ArrowDown, Minus, ChevronDown, ChevronUp, Trophy, Download } from 'lucide-react';
import { Layout, GlassCard } from '@/components/Layout';
import { DotWaveBackground } from '@/components/DotWaveBackground';
import { useI18n } from '@/hooks/useI18n';
import { useSeo } from '@/hooks/useSeo';
import { getSupabaseClient } from '@/lib/supabase';
import { ROUTE_PATHS } from '@/lib/index';

// Classement de seeding : instantanes mensuels officiels, publies et verrouilles
// (ranking_snapshots). Contrairement au classement en direct, ils ne bougent
// plus une fois publies : c'est exactement ce qui a servi aux tetes de serie.

type DivKey = 'men' | 'women' | 'mixed' | 'junior';

interface Snapshot {
  id: string;
  division: DivKey;
  reference_month: string;
  applicable_month: string;
  window_start: string;
  window_end: string;
  version: number;
  published_at: string;
  entries_count: number;
  revision_reason: string | null;
  // Periode de validite figee a la publication (lot L4) ; absente avant la migration.
  validity_start?: string | null;
  validity_end?: string | null;
}

interface ValidityPeriod {
  reference_month: string;
  validity_start: string;
  validity_end: string;
  registration_opening_month: string;
  status: 'confirmed' | 'provisional';
}

type SeedingStatus = 'approved' | 'proposed' | 'pending_snapshot' | 'rejected' | 'not_assigned' | 'no_period';

interface Entry {
  entry_id: number;
  player_name: string;
  rank: number;
  previous_rank: number | null;
  points: number;
  results_counted: number;
}

interface MonthTournament {
  id: string;
  name: string;
  date: string;
  division: string;
  category: string | null;
  seeding_status?: SeedingStatus;
  snapshot_version?: number | null;
}

interface Result {
  event_name: string;
  event_date: string;
  category: string;
  position: string | null;
  points: number;
  status: 'counted' | 'excluded';
}

const DIVS: { key: DivKey; fr: string; en: string; color: string; icon: string }[] = [
  { key: 'men',    fr: 'Hommes', en: 'Men',    color: '#3b82f6', icon: 'H' },
  { key: 'women',  fr: 'Dames',  en: 'Women',  color: '#ec4899', icon: 'D' },
  { key: 'mixed',  fr: 'Mixte',  en: 'Mixed',  color: '#8b5cf6', icon: 'M' },
  { key: 'junior', fr: 'Junior', en: 'Junior', color: '#f59e0b', icon: 'J' },
];

const MONTHS_FR = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function monthLabel(iso: string, lang: string): string {
  const [y, m] = iso.split('-').map(Number);
  return `${(lang === 'fr' ? MONTHS_FR : MONTHS_EN)[m - 1]} ${y}`;
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function dateFr(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

// Points des ex aequo (ex. 23,5) arrondis a l'entier superieur, comme le moteur.
function formatPoints(value: number): string {
  return Math.ceil(Number(value) - 1e-9).toLocaleString('fr-FR');
}

function useNarrow(breakpoint = 560): boolean {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < breakpoint);
  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < breakpoint);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [breakpoint]);
  return narrow;
}

// supabase-js annule parfois une requete pendant la lecture de la session
// ("AbortError: signal is aborted without reason", plusieurs onglets ouverts,
// reseau lent) : on reessaie quelques fois avant d'afficher une erreur.
async function withRetry<T>(run: () => PromiseLike<{ data: T | null; error: { message: string } | null }>, tries = 4): Promise<T> {
  let last: unknown = null;
  for (let attempt = 0; attempt < tries; attempt += 1) {
    try {
      const { data, error } = await run();
      if (!error) return data as T;
      last = error;
    } catch (err) {
      last = err;
    }
    await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
  }
  throw last;
}

async function fetchEntries(snapshotId: string): Promise<Entry[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const out: Entry[] = [];
  for (let from = 0; ; from += 1000) {
    const data = await withRetry<Entry[]>(() => sb
      .from('ranking_snapshot_entries')
      .select('entry_id,player_name,rank,previous_rank,points,results_counted')
      .eq('snapshot_id', snapshotId)
      .order('rank', { ascending: true })
      .order('entry_id', { ascending: true })
      .range(from, from + 999));
    out.push(...(data as Entry[]).map(e => ({ ...e, points: Number(e.points) })));
    if (!data || data.length < 1000) break;
  }
  return out;
}

function exportBaseName(s: Snapshot): string {
  return `MPL_classement_officiel_${s.reference_month.slice(0, 7)}_${s.division}_v${s.version}`;
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportRows(entries: Entry[]) {
  return entries.map(e => ({ Rang: e.rank, Joueur: e.player_name, Points: Number(e.points), 'Rang precedent': e.previous_rank ?? '', 'Resultats retenus': e.results_counted }));
}

function exportCsv(s: Snapshot, entries: Entry[]) {
  const rows = exportRows(entries);
  const head = Object.keys(rows[0] ?? { Rang: '', Joueur: '', Points: '', 'Rang precedent': '', 'Resultats retenus': '' });
  const esc = (v: unknown) => { const t = String(v ?? ''); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const csv = [head.join(';'), ...rows.map(r => head.map(h => esc((r as Record<string, unknown>)[h])).join(';'))].join('\r\n');
  downloadBlob(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }), `${exportBaseName(s)}.csv`);
}

async function exportXlsx(s: Snapshot, entries: Entry[], period: { start?: string | null; end?: string | null }) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(exportRows(entries)), 'Classement');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([
    { Element: 'Classement officiel', Valeur: s.reference_month.slice(0, 7) },
    { Element: 'Division', Valeur: s.division },
    { Element: 'Version', Valeur: s.version },
    { Element: 'Publie le', Valeur: s.published_at },
    { Element: 'Valable pour les tournois commencant du', Valeur: period.start ?? 'a confirmer' },
    { Element: 'au', Valeur: period.end ?? 'a confirmer' },
    { Element: 'Finales prises en compte', Valeur: `${s.window_start} -> ${s.window_end}` },
  ]), 'Informations');
  XLSX.writeFile(wb, `${exportBaseName(s)}.xlsx`);
}

const STATUS_LABEL: Record<SeedingStatus, { fr: string; en: string; color: string }> = {
  approved: { fr: 'approuve', en: 'approved', color: '#4ad569' },
  proposed: { fr: 'propose', en: 'proposed', color: '#93c5fd' },
  pending_snapshot: { fr: 'en attente', en: 'pending', color: '#f59e0b' },
  rejected: { fr: 'refuse', en: 'rejected', color: '#ef4444' },
  not_assigned: { fr: '', en: '', color: '#777' },
  no_period: { fr: '', en: '', color: '#777' },
};

function Evolution({ entry }: { entry: Entry }) {
  if (entry.previous_rank == null) {
    return <span style={{ color: '#4ad569', fontSize: '10px', fontWeight: 900, letterSpacing: '0.6px' }}>NEW</span>;
  }
  const diff = entry.previous_rank - entry.rank;
  if (diff === 0) return <Minus size={13} color="#555" />;
  const up = diff > 0;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', color: up ? '#4ad569' : '#ef4444', fontSize: '12px', fontWeight: 800, fontFamily: 'JetBrains Mono, monospace' }}>
      {up ? <ArrowUp size={12} /> : <ArrowDown size={12} />}{Math.abs(diff)}
    </span>
  );
}

function PlayerResults({ entryId, color, lang, narrow }: { entryId: number; color: string; lang: string; narrow: boolean }) {
  const [rows, setRows] = useState<Result[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    const sb = getSupabaseClient();
    if (!sb) return;
    withRetry<Result[]>(() => sb.from('ranking_snapshot_results')
      .select('event_name,event_date,category,position,points,status')
      .eq('entry_id', entryId))
      .catch(() => [] as Result[])
      .then(data => {
        if (cancelled) return;
        const list = ((data ?? []) as Result[]).map(r => ({ ...r, points: Number(r.points) }));
        list.sort((a, b) => (a.status === b.status ? b.points - a.points || b.event_date.localeCompare(a.event_date) : a.status === 'counted' ? -1 : 1));
        setRows(list);
      });
    return () => { cancelled = true; };
  }, [entryId]);

  if (!rows) return <div style={{ color: '#666', fontSize: '12px', padding: '10px 0' }}>{lang === 'fr' ? 'Chargement...' : 'Loading...'}</div>;
  if (!rows.length) return <div style={{ color: '#666', fontSize: '12px', padding: '10px 0' }}>{lang === 'fr' ? 'Detail non disponible.' : 'No detail available.'}</div>;
  return (
    <div style={{ display: 'grid', gap: '4px', padding: '6px 0 10px' }}>
      {rows.map((r, i) => {
        const counted = r.status === 'counted';
        return (
          <div key={i} style={{
            display: 'grid', gridTemplateColumns: narrow ? '70px minmax(0, 1fr) auto' : '78px minmax(0, 1fr) auto auto', gap: narrow ? '8px' : '10px', alignItems: 'center',
            padding: '6px 10px', borderRadius: '8px', fontSize: '12px',
            background: counted ? `${color}0f` : 'rgba(255,255,255,0.02)',
            color: counted ? 'rgba(255,255,255,0.85)' : '#555',
          }}>
            <span style={{ fontFamily: 'JetBrains Mono, monospace' }}>{dateFr(r.event_date)}</span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {r.event_name}{r.position ? <span style={{ color: '#777' }}> · {lang === 'fr' ? 'place' : 'place'} {r.position}</span> : null}
            </span>
            {!narrow && <span style={{ fontSize: '10px', fontWeight: 800, color: counted ? color : '#555' }}>{counted ? (lang === 'fr' ? 'RETENU' : 'COUNTED') : (lang === 'fr' ? 'NON RETENU' : 'NOT COUNTED')}</span>}
            <span style={{ fontFamily: 'JetBrains Mono, monospace', fontWeight: 800, textAlign: 'right', minWidth: '48px' }}>{formatPoints(r.points)}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function ClassementSeeding() {
  const { lang } = useI18n();
  useSeo({
    title: 'Classement de seeding MPL - Classement officiel mensuel',
    description: 'Classement officiel mensuel de la Mauritius Padel League utilise pour les tetes de serie des tournois : 8 meilleurs resultats sur 12 mois calendaires (10 pour Hommes, Dames et Mixte a partir du classement de decembre 2026).',
    keywords: 'seeding padel mauritius, tetes de serie MPL, classement officiel mensuel padel',
    canonical: 'https://padelleague.mu/#/classements/seeding',
  });

  const [snapshots, setSnapshots] = useState<Snapshot[] | null>(null);
  const [monthTournaments, setMonthTournaments] = useState<MonthTournament[] | null>(null);
  const [periods, setPeriods] = useState<Record<string, ValidityPeriod>>({});
  const [error, setError] = useState('');
  const [month, setMonth] = useState('');
  const [division, setDivision] = useState<DivKey>('men');
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [search, setSearch] = useState('');
  const [openEntry, setOpenEntry] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const narrow = useNarrow();
  const loadError = lang === 'fr'
    ? 'Le classement n\'a pas pu etre charge (connexion lente ou interrompue).'
    : 'The ranking could not be loaded (slow or interrupted connection).';
  const retry = () => { setError(''); setSnapshots(null); setReloadKey(k => k + 1); };
  const edge = narrow ? '10px' : '16px';

  // Instantanes publies (la RLS ne montre au public que ceux-la).
  useEffect(() => {
    const sb = getSupabaseClient();
    if (!sb) { setError(lang === 'fr' ? 'Donnees indisponibles.' : 'Data unavailable.'); setSnapshots([]); return; }
    let cancelled = false;
    (async () => {
      let list: Snapshot[];
      try {
        list = (await withRetry<Snapshot[]>(() => sb
          .from('ranking_snapshots')
          .select('*')
          .eq('status', 'published')
          .order('reference_month', { ascending: false }))) ?? [];
      } catch {
        if (!cancelled) { setError(loadError); setSnapshots([]); }
        return;
      }
      if (cancelled) return;
      setSnapshots(list);
      if (list.length) setMonth(m => (m && list.some(x => x.reference_month === m) ? m : list[0].reference_month));
      // Periodes de validite (table absente avant la migration L4 : ignore).
      const per = await withRetry<ValidityPeriod[]>(() => sb.from('ranking_validity_periods').select('*'), 2).catch((): null => null);
      if (!cancelled && per) setPeriods(Object.fromEntries(per.map(p => [p.reference_month, p])));
    })();
    return () => { cancelled = true; };
  }, [lang, reloadKey]);

  const months = useMemo(() => [...new Set((snapshots ?? []).map(s => s.reference_month))], [snapshots]);
  const monthSnapshots = useMemo(() => (snapshots ?? []).filter(s => s.reference_month === month), [snapshots, month]);
  // Periode : celle figee sur le classement publie, sinon la periode CONFIRMEE de la table.
  const periodOf = (s: Snapshot | null | undefined) => {
    if (!s) return { start: null as string | null, end: null as string | null, registration: null as string | null };
    const p = periods[s.reference_month];
    const confirmed = p && p.status === 'confirmed' ? p : null;
    return {
      start: s.validity_start ?? confirmed?.validity_start ?? null,
      end: s.validity_end ?? confirmed?.validity_end ?? null,
      registration: confirmed?.registration_opening_month ?? s.applicable_month,
    };
  };
  const availableDivs = DIVS.filter(d => monthSnapshots.some(s => s.division === d.key));
  const snapshot = monthSnapshots.find(s => s.division === division) ?? null;
  const divConfig = DIVS.find(d => d.key === division)!;

  useEffect(() => {
    if (availableDivs.length && !availableDivs.some(d => d.key === division)) setDivision(availableDivs[0].key);
  }, [availableDivs, division]);

  // Tournois dont la DATE DE DEBUT tombe dans la periode de validite du classement.
  const monthPeriod = periodOf(monthSnapshots[0]);
  useEffect(() => {
    setMonthTournaments(null);
    const sb = getSupabaseClient();
    if (!sb || !monthPeriod.start || !monthPeriod.end) return;
    let cancelled = false;
    (async () => {
      const rows = await withRetry<MonthTournament[]>(() => sb.from('tournaments')
        .select('id,name,date,division,category')
        .gte('date', monthPeriod.start!).lte('date', monthPeriod.end!)
        .neq('status', 'cancelled')
        .order('date', { ascending: true })
        .order('name', { ascending: true })).catch(() => [] as MonthTournament[]);
      const ids = (rows ?? []).map(t => t.id);
      const st = ids.length
        ? await withRetry<{ tournament_id: string; seeding_status: SeedingStatus; snapshot_version: number | null }[]>(() => sb
          .from('tournament_seeding_status').select('tournament_id,seeding_status,snapshot_version').in('tournament_id', ids), 2).catch((): null => null)
        : null;
      const byId = new Map((st ?? []).map(x => [x.tournament_id, x]));
      if (!cancelled) setMonthTournaments((rows ?? []).map(t => ({ ...t, seeding_status: byId.get(t.id)?.seeding_status, snapshot_version: byId.get(t.id)?.snapshot_version })));
    })();
    return () => { cancelled = true; };
  }, [month, monthPeriod.start, monthPeriod.end, reloadKey]);

  const divisionTournaments = useMemo(
    () => (monthTournaments ?? []).filter(t => String(t.division).toLowerCase() === division),
    [monthTournaments, division],
  );

  useEffect(() => {
    setEntries(null); setOpenEntry(null);
    if (!snapshot) return;
    let cancelled = false;
    fetchEntries(snapshot.id)
      .then(rows => { if (!cancelled) setEntries(rows); })
      .catch(() => { if (!cancelled) { setError(loadError); setEntries([]); } });
    return () => { cancelled = true; };
  }, [snapshot?.id, reloadKey]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (entries ?? []).filter(e => !q || e.player_name.toLowerCase().includes(q));
  }, [entries, search]);

  const pill = (active: boolean, color: string): React.CSSProperties => ({
    padding: '9px 14px', borderRadius: '999px', cursor: 'pointer', fontSize: '13px', fontWeight: 800,
    border: active ? `1px solid ${color}90` : '1px solid rgba(255,255,255,0.08)',
    background: active ? `${color}20` : 'rgba(255,255,255,0.035)',
    color: active ? 'white' : 'rgba(255,255,255,0.6)',
  });

  return (
    <Layout>
      <section style={{ padding: '88px 24px 60px', minHeight: '80vh', position: 'relative', overflowY: 'hidden', overflowX: 'auto', background: 'linear-gradient(180deg, #0a0a0a 0%, #0c0c0c 100%)' }}>
        <DotWaveBackground variant="hero-right" opacity={0.10} animate={false} />
        <div style={{ position: 'absolute', top: 64, left: 0, right: 0, height: '1px', background: 'linear-gradient(90deg, transparent 0%, rgba(74,213,105,0.2) 50%, transparent 100%)' }} />
        <div style={{ maxWidth: '1100px', margin: '0 auto', minWidth: '320px', position: 'relative' }}>

          {/* Bascule direct / seeding */}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '22px' }}>
            <Link to={ROUTE_PATHS.RANKINGS} style={{ ...pill(false, '#4ad569'), textDecoration: 'none' }}>
              {lang === 'fr' ? 'Classement en direct' : 'Live ranking'}
            </Link>
            <span style={pill(true, '#4ad569')}>{lang === 'fr' ? 'Classement de seeding' : 'Seeding ranking'}</span>
          </div>

          {/* En-tete */}
          <div style={{ marginBottom: '24px' }}>
            <div style={{
              display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '7px 11px', borderRadius: '999px',
              border: '1px solid rgba(245,158,11,0.3)', background: 'rgba(245,158,11,0.08)', color: '#f59e0b',
              fontSize: '11px', fontWeight: 900, letterSpacing: '0.9px', textTransform: 'uppercase', marginBottom: '14px',
            }}>
              <Lock size={13} />
              {lang === 'fr' ? 'Classement officiel mensuel - fige' : 'Official monthly ranking - frozen'}
            </div>
            <h1 style={{ fontSize: 'clamp(34px,5vw,64px)', fontWeight: 950, color: 'white', margin: '0 0 10px', letterSpacing: '-1px', lineHeight: 0.95 }}>
              {lang === 'fr' ? 'Classement de seeding' : 'Seeding ranking'}
            </h1>
            <p style={{ color: '#9ca3af', margin: 0, fontSize: '15px', lineHeight: 1.6, maxWidth: '760px' }}>
              {lang === 'fr'
                ? "Les tetes de serie d'un tournoi sont etablies sur le classement officiel dont la periode de validite (du 21 au 20) contient la date de debut du tournoi : 8 meilleurs resultats des tournois dont la finale a eu lieu sur les 12 mois calendaires du classement (10 meilleurs resultats pour Hommes, Dames et Mixte a partir du classement de decembre 2026). Une fois publie, ce classement ne change plus. Le classement en direct, lui, evolue chaque jour."
                : "Tournament seeds use the official ranking whose validity period (21st to 20th) contains the tournament start date: best 8 results from tournaments whose final took place over the ranking's 12 calendar months (best 10 for Men, Women and Mixed from the December 2026 ranking). Once published, it never changes. The live ranking, by contrast, moves every day."}
            </p>
          </div>

          {error && (
            <GlassCard style={{ padding: '16px', marginBottom: '20px', color: '#fca5a5', fontSize: '13px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }} hoverable={false}>
              <span>{error}</span>
              <button onClick={retry} style={{ padding: '8px 14px', borderRadius: '999px', border: '1px solid rgba(74,213,105,0.5)', background: 'rgba(74,213,105,0.12)', color: 'white', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}>
                {lang === 'fr' ? 'Reessayer' : 'Retry'}
              </button>
            </GlassCard>
          )}

          {snapshots === null && <div style={{ color: '#777', fontSize: '14px' }}>{lang === 'fr' ? 'Chargement...' : 'Loading...'}</div>}
          {snapshots !== null && !snapshots.length && !error && (
            <div style={{ color: '#777', fontSize: '14px' }}>{lang === 'fr' ? 'Aucun classement officiel publie pour le moment.' : 'No official ranking published yet.'}</div>
          )}

          {!!months.length && (
            <>
              {/* Mois de tournois */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '14px' }}>
                <span style={{ color: '#777', fontSize: '12px', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <CalendarDays size={13} />{lang === 'fr' ? 'Classement de :' : 'Ranking of:'}
                </span>
                {months.map(m => {
                  const p = periodOf((snapshots ?? []).find(x => x.reference_month === m));
                  return (
                    <button key={m} onClick={() => setMonth(m)} style={pill(m === month, '#f59e0b')} title={p.start ? `${dateFr(p.start)} -> ${dateFr(p.end!)}` : ''}>
                      {monthLabel(m, lang)}
                      {p.start && <span style={{ color: '#9ca3af', fontWeight: 600, marginLeft: '6px', fontSize: '11px' }}>{dateFr(p.start).slice(0, 5)}-{dateFr(p.end!).slice(0, 5)}</span>}
                    </button>
                  );
                })}
              </div>

              {/* Divisions */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(138px, 1fr))', gap: '10px', marginBottom: '18px' }}>
                {availableDivs.map(d => {
                  const s = monthSnapshots.find(x => x.division === d.key);
                  const active = d.key === division;
                  return (
                    <button key={d.key} onClick={() => { setDivision(d.key); setSearch(''); }} style={{
                      padding: '13px 14px', borderRadius: '12px', cursor: 'pointer', fontSize: '14px', fontWeight: 800,
                      background: active ? `linear-gradient(135deg, ${d.color}22 0%, rgba(255,255,255,0.06) 100%)` : 'rgba(255,255,255,0.035)',
                      color: active ? 'white' : 'rgba(255,255,255,0.62)',
                      border: active ? `1px solid ${d.color}80` : '1px solid rgba(255,255,255,0.07)',
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px',
                    }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ width: '24px', height: '24px', borderRadius: '8px', background: `${d.color}20`, color: d.color, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'JetBrains Mono, monospace', fontSize: '12px', fontWeight: 900 }}>{d.icon}</span>
                        {lang === 'fr' ? d.fr : d.en}
                      </span>
                      <span style={{ color: active ? d.color : '#777', fontFamily: 'JetBrains Mono, monospace', fontSize: '12px', fontWeight: 900 }}>{s?.entries_count ?? '-'}</span>
                    </button>
                  );
                })}
              </div>

              {snapshot && (
                <>
                  {/* Fiche du classement */}
                  <div style={{
                    display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px', marginBottom: '18px',
                  }}>
                    {[
                      { label: lang === 'fr' ? 'Classement officiel' : 'Official ranking', val: cap(monthLabel(snapshot.reference_month, lang)), color: divConfig.color },
                      { label: lang === 'fr' ? 'Valable pour les tournois commencant' : 'Valid for tournaments starting', val: monthPeriod.start ? `${lang === 'fr' ? 'du' : 'from'} ${dateFr(monthPeriod.start)} ${lang === 'fr' ? 'au' : 'to'} ${dateFr(monthPeriod.end!)}` : (lang === 'fr' ? 'periode a confirmer' : 'period to be confirmed'), color: '#f59e0b' },
                      { label: lang === 'fr' ? 'Inscriptions ouvertes en' : 'Registrations open in', val: cap(monthLabel(monthPeriod.registration ?? snapshot.applicable_month, lang)), color: '#fbbf24' },
                      { label: lang === 'fr' ? 'Finales prises en compte' : 'Finals counted', val: `${dateFr(snapshot.window_start)} -> ${dateFr(snapshot.window_end)}`, color: '#93c5fd' },
                      { label: lang === 'fr' ? 'Publie le' : 'Published on', val: `${dateFr(snapshot.published_at)} · v${snapshot.version}`, color: '#4ad569' },
                    ].map(c => (
                      <div key={c.label} style={{ border: `1px solid ${c.color}30`, background: `${c.color}0d`, borderRadius: '12px', padding: '12px 14px' }}>
                        <div style={{ color: '#777', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '5px' }}>{c.label}</div>
                        <div style={{ color: c.color, fontWeight: 900, fontSize: '15px' }}>{c.val}</div>
                      </div>
                    ))}
                  </div>
                  {snapshot.revision_reason && (
                    <div style={{ color: '#fbbf24', fontSize: '12px', margin: '-6px 0 16px', display: 'flex', gap: '6px', alignItems: 'center' }}>
                      <ShieldCheck size={13} />{lang === 'fr' ? `Revision v${snapshot.version} : ${snapshot.revision_reason}` : `Revision v${snapshot.version}: ${snapshot.revision_reason}`}
                    </div>
                  )}
                  {!monthPeriod.start && (
                    <div style={{ color: '#fbbf24', fontSize: '12px', margin: '-6px 0 16px' }}>
                      {lang === 'fr' ? 'Periode de validite non encore confirmee : aucun tournoi n\'est rattache automatiquement a ce classement.' : 'Validity period not yet confirmed: no tournament is linked automatically.'}
                    </div>
                  )}
                  {!!divisionTournaments.length && (
                    <div style={{ border: '1px solid rgba(245,158,11,0.18)', background: 'rgba(245,158,11,0.04)', borderRadius: '12px', padding: '12px 14px', margin: '0 0 18px' }}>
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center', color: '#fbbf24', fontSize: '12px', fontWeight: 800, marginBottom: '10px' }}>
                        <Trophy size={13} />
                        {lang === 'fr'
                          ? `Tetes de serie des ${divisionTournaments.length} tournois ${divConfig.fr} commencant du ${dateFr(monthPeriod.start!)} au ${dateFr(monthPeriod.end!)} :`
                          : `Seeds for the ${divisionTournaments.length} ${divConfig.en} tournaments starting ${dateFr(monthPeriod.start!)} to ${dateFr(monthPeriod.end!)}:`}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        {divisionTournaments.map(t => (
                          <span key={t.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '5px 9px', borderRadius: '8px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)', fontSize: '12px' }}>
                            <span style={{ color: '#777', fontFamily: 'JetBrains Mono, monospace' }}>{dateFr(t.date).slice(0, 5)}</span>
                            <span style={{ color: 'white', fontWeight: 700 }}>{t.name.replace(/\s*\((Hommes|Dames|Mixte)\)\s*$/i, '')}</span>
                            {t.seeding_status && STATUS_LABEL[t.seeding_status]?.fr && (
                              <span style={{ color: STATUS_LABEL[t.seeding_status].color, fontSize: '10px', fontWeight: 800, textTransform: 'uppercase' }}>
                                {lang === 'fr' ? STATUS_LABEL[t.seeding_status].fr : STATUS_LABEL[t.seeding_status].en}{t.seeding_status === 'approved' && t.snapshot_version ? ` v${t.snapshot_version}` : ''}
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Recherche + export */}
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '16px' }}>
                  <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: '400px' }}>
                    <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#555' }} />
                    <input
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      placeholder={lang === 'fr' ? 'Rechercher un joueur...' : 'Search a player...'}
                      style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${divConfig.color}40`, borderRadius: '10px', padding: '9px 12px 9px 36px', color: 'white', fontSize: '13px', outline: 'none', width: '100%', boxSizing: 'border-box' }}
                    />
                  </div>
                  {!!entries?.length && (['CSV', 'Excel'] as const).map(kind => (
                    <button key={kind} onClick={() => (kind === 'CSV' ? exportCsv(snapshot, entries) : exportXlsx(snapshot, entries, monthPeriod))}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 12px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.8)', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}>
                      <Download size={13} />{kind}
                    </button>
                  ))}
                  </div>

                  {/* Tableau */}
                  <GlassCard style={{ padding: '8px 0' }} hoverable={false}>
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
                        <thead>
                          <tr style={{ color: '#666', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.8px', textAlign: 'left' }}>
                            <th style={{ padding: `10px ${edge}`, width: narrow ? '44px' : '70px' }}>{lang === 'fr' ? 'Rang' : 'Rank'}</th>
                            <th style={{ padding: '10px 8px' }}>{lang === 'fr' ? 'Joueur' : 'Player'}</th>
                            <th style={{ padding: '10px 8px', width: narrow ? '48px' : '90px' }} title={lang === 'fr' ? 'Par rapport au classement du mois precedent' : 'Versus previous month'}>{lang === 'fr' ? 'Evol.' : 'Move'}</th>
                            {!narrow && <th style={{ padding: '10px 8px', width: '80px', textAlign: 'center' }}>{lang === 'fr' ? 'Result.' : 'Results'}</th>}
                            <th style={{ padding: `10px ${edge}`, width: narrow ? '64px' : '100px', textAlign: 'right' }}>Points</th>
                          </tr>
                        </thead>
                        <tbody>
                          {entries === null && (
                            <tr><td colSpan={narrow ? 4 : 5} style={{ padding: '18px 16px', color: '#777', fontSize: '13px' }}>{lang === 'fr' ? 'Chargement...' : 'Loading...'}</td></tr>
                          )}
                          {entries !== null && !filtered.length && (
                            <tr><td colSpan={narrow ? 4 : 5} style={{ padding: '18px 16px', color: '#777', fontSize: '13px' }}>{lang === 'fr' ? 'Aucun joueur trouve.' : 'No player found.'}</td></tr>
                          )}
                          {filtered.map(e => {
                            const open = openEntry === e.entry_id;
                            return (
                              <Fragment key={e.entry_id}>
                                <tr
                                  onClick={() => setOpenEntry(open ? null : e.entry_id)}
                                  style={{ borderTop: '1px solid rgba(255,255,255,0.05)', cursor: 'pointer', background: open ? `${divConfig.color}0a` : 'transparent' }}
                                >
                                  <td style={{ padding: `10px ${edge}`, color: e.rank <= 3 ? '#f59e0b' : divConfig.color, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', fontSize: '14px' }}>{e.rank}</td>
                                  <td style={{ padding: '10px 8px', color: 'white', fontWeight: 700, fontSize: narrow ? '13px' : '14px' }}>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                      {e.player_name}
                                      {open ? <ChevronUp size={13} color="#666" /> : <ChevronDown size={13} color="#444" />}
                                    </span>
                                  </td>
                                  <td style={{ padding: '10px 8px' }}><Evolution entry={e} /></td>
                                  {!narrow && <td style={{ padding: '10px 8px', textAlign: 'center', color: '#888', fontFamily: 'JetBrains Mono, monospace', fontSize: '12px' }}>{e.results_counted}</td>}
                                  <td style={{ padding: `10px ${edge}`, textAlign: 'right', color: 'white', fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', fontSize: '14px' }}>{formatPoints(e.points)}</td>
                                </tr>
                                {open && (
                                  <tr>
                                    <td colSpan={narrow ? 4 : 5} style={{ padding: narrow ? '0 8px' : '0 16px' }}>
                                      <PlayerResults entryId={e.entry_id} color={divConfig.color} lang={lang} narrow={narrow} />
                                    </td>
                                  </tr>
                                )}
                              </Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </GlassCard>
                  <p style={{ color: '#666', fontSize: '12px', marginTop: '14px', lineHeight: 1.6 }}>
                    {lang === 'fr'
                      ? "Evolution par rapport au classement officiel du mois precedent. Cliquez sur un joueur pour voir les resultats retenus. Ex aequo : meme rang pour un meme total."
                      : 'Movement versus the previous official ranking. Click a player to see the counted results. Ties share the same rank.'}
                  </p>
                </>
              )}
            </>
          )}
        </div>
      </section>
    </Layout>
  );
}
