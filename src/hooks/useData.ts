import { useState, useEffect, useMemo, useRef } from 'react';
import { getSupabaseClient, getSupabaseRestUrl, isSupabaseConnected, safeSupabaseQuery } from '@/lib/supabase';
import { normalizeJuniorCategory, normalizeTournamentDisplayName } from '@/lib/tournamentNames';
import { applyCancelledTournamentStatus } from '@/lib/cancelledTournaments';
import { MPL_CLUBS, MPL_TOURNAMENTS } from '@/data/mpl2027';
// SAISON 2027 : calendrier et clubs lus uniquement depuis mpl2027.ts (CSV V4).
// Aucune lecture/écriture de la table Supabase 'tournaments' / 'clubs' (le fichier fait foi pour le site public ; la base sert à l'admin).
const LOCAL_CALENDAR_2027 = true;
// MOCK_RANKINGS_* conservés pour compatibilité (non utilisés directement)
import type { Division } from '@/lib/index';
import {
  FULL_RANKINGS_MEN,
  FULL_RANKINGS_WOMEN,
  FULL_RANKINGS_MIXED,
  FULL_RANKINGS_JUNIOR,
} from '@/data/fullRankings';

// Type interne pour les données CSV parsées
interface CsvRow { rank: number; name: string; points: number; }

function parseRankingPoints(value: unknown): number {
  const parsed = typeof value === 'string'
    ? Number(value.replace(/\s+/g, '').replace(',', '.'))
    : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

// ── Types ─────────────────────────────────────────────────────────────────────
export interface ClubData {
  id: string; name: string; slug: string; region: string; city: string;
  courts: number; contact: string; phone: string; email?: string;
  total_events: number;
}

export interface TournamentData {
  id: string; name: string; club_id: string; club_name: string;
  date: string; region: string; category: string; division: string;
  type: string; status: string; max_teams: number;
  start_date?: string;          // ← 1er jour si le tournoi dure plusieurs jours (date = dernier jour)
  registration_deadline?: string; // ← clôture des inscriptions (ISO, heure de Maurice) si différente de J-7
  teams_registered?: number;
  participants_count?: number;  // ← nb équipes réelles depuis tournament_results
  has_results?: boolean;        // ← true si des résultats existent
  event_id?: string; end_date?: string; days?: string; format?: string; level?: string;
}

// ── Source de données (debug visuel) ─────────────────────────────────────────
export type DataSource = 'supabase' | 'csv' | 'local';

// ── Chargement CSV public (rankings) ─────────────────────────────────────────
async function fetchPublicCsv(division: 'men' | 'women' | 'junior' | 'mixed'): Promise<CsvRow[] | null> {
  const fileMap: Record<string, string> = {
    men:    'rankings_2026_men.csv',
    women:  'rankings_2026_women.csv',
    junior: 'rankings_2026_junior.csv',
    mixed:  'rankings_2026_mixte.csv',
  };
  const filename = fileMap[division];
  if (!filename) return null;

  // Essayer plusieurs chemins pour couvrir dev local, CDN, et sous-dossiers
  const base = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');
  const urls = [
    `${base}/${filename}`,          // CDN / sous-chemin
    `/${filename}`,                  // racine absolue
    `./${filename}`,                 // relatif
  ];

  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const text = await res.text();
      if (!text || text.trim().length < 10) continue;
      const lines = text.trim().split('\n').slice(1); // skip header
      const parsed = lines.map(line => {
        const cols = line.split(',');
        return {
          rank:   parseInt(cols[0] ?? '0', 10),
          name:   (cols[1] ?? '').trim().replace(/^"|"$/g, ''),
          points: parseRankingPoints(cols[2] ?? '0'),
        };
      }).filter(r => r.name && !isNaN(r.rank));
      if (parsed.length > 5) {
        console.log(`[useRankings] CSV chargé: ${url} → ${parsed.length} joueurs`);
        return parsed;
      }
    } catch {
      // essayer prochain URL
    }
  }
  console.warn(`[useRankings] CSV public introuvable pour division=${division}, fallback bundle`);
  return null;
}

// ── useClubs ──────────────────────────────────────────────────────────────────
export function useClubs(regionFilter?: string) {
  const [clubs, setClubs]   = useState<ClubData[]>([]);
  const [loading, setLoading] = useState(true);
  const [source, setSource]   = useState<DataSource>('local');

  useEffect(() => {
    async function load() {
      setLoading(true);
      const supabase = getSupabaseClient();

      if (!LOCAL_CALENDAR_2027 && isSupabaseConnected() && supabase) {
        let query = supabase.from('clubs').select('*').order('name');
        if (regionFilter && regionFilter !== 'all') query = query.eq('region', regionFilter);

        const { data, error, timedOut } = await safeSupabaseQuery(() => query);

        if (data && !error && !timedOut && (data as ClubData[]).length > 0) {
          setClubs(data as ClubData[]);
          setSource('supabase');
          setLoading(false);
          return;
        }
        if (timedOut) console.warn('[useClubs] Supabase timeout → fallback local');
        if (error)    console.warn('[useClubs] Supabase error:', error, '→ fallback local');
      }

      // Fallback données locales réelles
      const filtered = regionFilter && regionFilter !== 'all'
        ? MPL_CLUBS.filter(c => c.region === regionFilter)
        : [...MPL_CLUBS];
      setClubs(filtered.sort((a, b) => a.name.localeCompare(b.name)));
      setSource('local');
      setLoading(false);
    }
    load();
  }, [regionFilter]);

  return { clubs, loading, source };
}

// ── useTournaments ────────────────────────────────────────────────────────────

/**
 * Calcule le statut automatique d'un tournoi selon les règles MPL officielles :
 *  - Terminé    : date passée (date < aujourd'hui)
 *  - Draw/Fermé : J-7 à J-1 (inscriptions fermées, tirage imminent)
 *  - Ouvert     : J-21 à J-8 (inscriptions ouvertes)
 *  - À venir    : plus de 21 jours avant la date
 *
 * Tournoi sur plusieurs jours : `date` reste le dernier jour (clé des inscriptions et
 * résultats) et `startDate` le premier ; le tirage et « En cours » partent de `startDate`.
 *
 * Si le statut Supabase est explicitement défini (non vide, non 'upcoming', non 'À venir'),
 * il est respecté tel quel (permet à l'admin de forcer un statut).
 */
export function computeTournamentStatus(date: string, supabaseStatus?: string, startDate?: string, registrationDeadline?: string): string {
  const forced = (supabaseStatus ?? '').toString().trim().toLowerCase();
  // Statuts forcés par l'admin → respectés tels quels
  if (forced && !['upcoming', 'à venir', 'a venir', ''].includes(forced)) {
    return supabaseStatus as string;
  }
  if (!date) return 'upcoming';

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const lastDay  = new Date(date); lastDay.setHours(0, 0, 0, 0);
  const tournDay = new Date(startDate || date); tournDay.setHours(0, 0, 0, 0);
  const diffDays = Math.floor((tournDay.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (lastDay < today) return 'completed';  // date passée
  if (diffDays <= 0)  return 'ongoing';     // jour(s) du tournoi
  // Clôture fixée par tournoi (ex. dimanche 12:00) : remplace la règle J-7.
  if (registrationDeadline) {
    if (new Date() >= new Date(registrationDeadline)) return 'draw';
    return diffDays < 21 ? 'open' : 'upcoming';
  }
  if (diffDays < 7)   return 'draw';      // tirage / inscriptions fermées
  if (diffDays < 21)  return 'open';        // inscriptions ouvertes (J-21 à J-8)
  return 'upcoming';                         // trop tôt pour s'inscrire
}

type ResultPresenceRow = {
  tournament_id?: string | null;
  tournament_date?: string | null;
  event_date?: string | null;
  category?: string | null;
  division?: string | null;
  club_name?: string | null;
  rank?: number | string | null;
  rank_min?: number | string | null;
  rank_max?: number | string | null;
};

function cleanText(value: unknown): string {
  return String(value ?? '').trim();
}

function normKey(value: unknown): string {
  return cleanText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

function normalizeCalendarClub(value: unknown): string {
  return cleanText(value)
    .replace(/Ca\?a|Ca\u00f1a|CANA/gi, 'Cana')
    .replace(/Isla Padel de Beau Plan/gi, 'Isla Padel Beau Plan')
    .replace(/Labourdonnais Sports Club|LAB SPORTS CLUB/gi, 'Labourdonnais Mapou')
    .replace(/RM\s*Forbach|RM Club Grand Baie\s*\(Forbach\)|Grand Baie\s*\(Forbach\)/gi, 'RM Club Grand Baie')
    .replace(/I Padel RM/gi, 'I Padel by RM')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCalendarDivision(value: unknown, category?: unknown): string {
  const raw = cleanText(value).toLowerCase();
  if (['men', 'hommes', 'h', 'mens'].includes(raw)) return 'men';
  if (['women', 'dames', 'femmes', 'w'].includes(raw)) return 'women';
  if (['mixed', 'mixte'].includes(raw)) return 'mixed';
  if (['junior', 'juniors'].includes(raw)) return 'junior';
  const cat = normalizeJuniorCategory(cleanText(category).toUpperCase());
  if (['U11', 'U13', 'U15'].includes(cat)) return 'junior';
  if (cat === 'MIXED') return 'mixed';
  return raw || 'men';
}

function resultPresenceRank(row: ResultPresenceRow): number {
  const rank = Number(row.rank ?? row.rank_max ?? row.rank_min ?? 0);
  return Number.isFinite(rank) && rank > 0 ? rank : 1;
}

function resultPresenceKey(parts: { date?: unknown; category?: unknown; division?: unknown; club?: unknown }): string {
  const category = normalizeJuniorCategory(cleanText(parts.category).toUpperCase());
  return [
    cleanText(parts.date).slice(0, 10),
    category,
    normalizeCalendarDivision(parts.division, category),
    normKey(normalizeCalendarClub(parts.club)),
  ].join('|');
}

function resultPresenceLooseKey(parts: { date?: unknown; division?: unknown; club?: unknown; category?: unknown }): string {
  return [
    cleanText(parts.date).slice(0, 10),
    normalizeCalendarDivision(parts.division, parts.category),
    normKey(normalizeCalendarClub(parts.club)),
  ].join('|');
}

function tournamentPresenceKeys(tournament: TournamentData): string[] {
  const keys = [
    resultPresenceKey({
      date: tournament.date,
      category: tournament.category,
      division: tournament.division || tournament.type,
      club: tournament.club_name,
    }),
  ];

  if (tournament.type === 'MEN&WOMEN') {
    keys.push(resultPresenceKey({ date: tournament.date, category: tournament.category, division: 'men', club: tournament.club_name }));
    keys.push(resultPresenceKey({ date: tournament.date, category: tournament.category, division: 'women', club: tournament.club_name }));
  }

  return Array.from(new Set(keys));
}

function addPresenceCount(map: Map<string, number>, key: string, count: number) {
  if (!key.includes('|')) return;
  const previous = map.get(key) ?? 0;
  if (count > previous) map.set(key, count);
}

async function fetchHistoricalPresenceRows(
  supabase: NonNullable<ReturnType<typeof getSupabaseClient>>
): Promise<ResultPresenceRow[]> {
  const rows: ResultPresenceRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('historical_tournament_results')
      .select('event_date,category,division,club_name,rank_min,rank_max')
      .range(from, from + 999);
    if (error) {
      console.warn('[useTournaments] historical_tournament_results unavailable:', error);
      break;
    }
    rows.push(...((data ?? []) as ResultPresenceRow[]));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

async function fetchLegacyResultPresenceRows(
  supabase: NonNullable<ReturnType<typeof getSupabaseClient>>
): Promise<ResultPresenceRow[]> {
  const rows: ResultPresenceRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('tournament_results')
      .select('tournament_id,tournament_date,category,division,club_name,rank')
      .range(from, from + 999);
    if (error) {
      console.warn('[useTournaments] tournament_results unavailable:', error);
      break;
    }
    rows.push(...((data ?? []) as ResultPresenceRow[]));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

export function useTournaments(filters?: {
  region?: string; category?: string | string[]; division?: string;
  status?: string; month?: string | string[]; club_id?: string;
}) {
  const [dbData, setDbData]   = useState<TournamentData[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [source, setSource]   = useState<DataSource>('local');

  useEffect(() => {
    async function load() {
      setLoading(true);
      const supabase = getSupabaseClient();

      if (!LOCAL_CALENDAR_2027 && isSupabaseConnected() && supabase) {
        const { data, error, timedOut } = await safeSupabaseQuery(() =>
          supabase.from('tournaments').select('*').limit(2000)
        );

        if (data && !error && !timedOut && (data as unknown[]).length > 0) {
          const rows = data as Record<string, unknown>[];
          const normalized: TournamentData[] = rows.map(r => {
            const date = ((r.tournament_date ?? r.date) as string) ?? '';
            const rawStatus = (r.status as string) ?? '';
            return applyCancelledTournamentStatus({
              id:               r.id               as string,
              name:             normalizeTournamentDisplayName(r.name as string, r.club_name as string),
              club_id:          r.club_id          as string,
              club_name:        r.club_name        as string,
              date,
              region:           r.region           as string,
              category:         normalizeJuniorCategory(r.category as string),
              division:         r.division         as string,
              type:             ((r.tournament_type ?? r.type) as string) ?? '',
              // Statut calculé selon les règles MPL (3sem=open, 1sem=draw, passé=completed)
              status:           computeTournamentStatus(date, rawStatus),
              max_teams:        r.max_teams        as number,
              teams_registered: (r.teams_registered ?? 0) as number,
              participants_count: undefined as number | undefined,
              has_results:      false,
            });
          });
          normalized.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));

          const localOfficial = (MPL_TOURNAMENTS as TournamentData[]).map(t => applyCancelledTournamentStatus({
            ...t,
            status: computeTournamentStatus(t.end_date ?? t.date, t.status, t.start_date ?? t.date, t.registration_deadline),
          }));
          const dbById = new Map(normalized.map(t => [t.id, t]));
          const dbByKey = new Map<string, TournamentData>();
          for (const t of normalized) {
            for (const key of tournamentPresenceKeys(t)) dbByKey.set(key, t);
          }
          const officialCalendar = localOfficial.map(t => {
            const dbMatch = dbById.get(t.id) || tournamentPresenceKeys(t).map(key => dbByKey.get(key)).find(Boolean);
            return {
              ...t,
              teams_registered: dbMatch?.teams_registered ?? t.teams_registered ?? 0,
              participants_count: dbMatch?.participants_count,
              has_results: dbMatch?.has_results ?? false,
            };
          });

          // Enrichissement resultats: legacy par tournament_id + archives par date/club/cat/division.
          const countById = new Map<string, number>();
          const countByKey = new Map<string, number>();
          const countByLooseKey = new Map<string, number>();

          const legacyData = await fetchLegacyResultPresenceRows(supabase!);

          for (const row of legacyData) {
            const rank = resultPresenceRank(row);
            if (row.tournament_id) {
              const previous = countById.get(row.tournament_id) ?? 0;
              if (rank > previous) countById.set(row.tournament_id, rank);
            }
            addPresenceCount(
              countByKey,
              resultPresenceKey({
                date: row.tournament_date,
                category: row.category,
                division: row.division,
                club: row.club_name,
              }),
              rank
            );
            addPresenceCount(
              countByLooseKey,
              resultPresenceLooseKey({
                date: row.tournament_date,
                category: row.category,
                division: row.division,
                club: row.club_name,
              }),
              rank
            );
          }

          const historicalRows = await fetchHistoricalPresenceRows(supabase);
          for (const row of historicalRows) {
            addPresenceCount(
              countByKey,
              resultPresenceKey({
                date: row.event_date,
                category: row.category,
                division: row.division,
                club: row.club_name,
              }),
              resultPresenceRank(row)
            );
            addPresenceCount(
              countByLooseKey,
              resultPresenceLooseKey({
                date: row.event_date,
                category: row.category,
                division: row.division,
                club: row.club_name,
              }),
              resultPresenceRank(row)
            );
          }

          for (const t of officialCalendar) {
            const looseKey = resultPresenceLooseKey({
              date: t.date,
              category: t.category,
              division: t.division || t.type,
              club: t.club_name,
            });
            const allowLooseMatch = t.category === 'MIXED' || t.category === 'JUNIOR' || t.type === 'MIXED' || t.type === 'JUNIOR';
            const count = Math.max(
              countById.get(t.id) ?? 0,
              ...tournamentPresenceKeys(t).map(key => countByKey.get(key) ?? 0),
              allowLooseMatch ? (countByLooseKey.get(looseKey) ?? 0) : 0
            );
            if (count > 0) {
              t.participants_count = count;
              t.has_results = true;
            }
          }

          setDbData(officialCalendar);
          setSource('supabase');
          setLoading(false);
          return;
        }
        if (timedOut) console.warn('[useTournaments] Supabase timeout → fallback local');
        if (error)    console.warn('[useTournaments] Supabase error:', error, '→ fallback local');
      }

      setDbData(null);
      setSource('local');
      setLoading(false);
    }
    load();
  }, []);

  const tournaments = useMemo<TournamentData[]>(() => {
    let result: TournamentData[] = dbData ?? (MPL_TOURNAMENTS as TournamentData[]).map(t => applyCancelledTournamentStatus({
      ...t,
      status: computeTournamentStatus(t.end_date ?? t.date, t.status, t.start_date ?? t.date, t.registration_deadline),
    }));

    if (filters?.region   && filters.region   !== 'all') result = result.filter(t => t.region   === filters.region);
    if (filters?.category) {
      const cats = (Array.isArray(filters.category) ? filters.category : [filters.category]).filter(c => c !== 'all');
      if (cats.length) {
        result = result.filter(t => cats.some(cat =>
          cat === 'JUNIOR'
            // JUNIOR regroupe U11, U13, U15 et les anciennes valeurs Supabase U10, U12, U14.
            ? (t.category === 'JUNIOR' || ['U11','U13','U15','U10','U12','U14'].includes(t.category) || t.type === 'JUNIOR')
            : t.category === cat
        ));
      }
    }
    if (filters?.division && filters.division !== 'all') {
      if      (filters.division === 'mixed')  result = result.filter(t => t.type === 'MIXED');
      else if (filters.division === 'junior') result = result.filter(t => t.type === 'JUNIOR');
      else if (filters.division === 'men')    result = result.filter(t => t.type === 'MEN');
      else if (filters.division === 'women')  result = result.filter(t => t.type === 'WOMEN');
    }
    if (filters?.status   && filters.status   !== 'all') result = result.filter(t => t.status   === filters.status);
    if (filters?.club_id)                                result = result.filter(t => t.club_id  === filters.club_id);
    if (filters?.month) {
      const months = (Array.isArray(filters.month) ? filters.month : [filters.month]).filter(m => m !== 'all');
      if (months.length) result = result.filter(t => t.date && months.includes(t.date.slice(5, 7)));
    }
    return result;
  }, [dbData, filters?.region, filters?.category, filters?.division, filters?.status, filters?.month, filters?.club_id]);

  return { tournaments, loading, source };
}

// ── useTournamentStats ────────────────────────────────────────────────────────
export function useTournamentStats() {
  const { tournaments } = useTournaments();
  return useMemo(() => ({
    total:     tournaments.length,
    upcoming:  tournaments.filter(t => t.status === 'upcoming').length,
    completed: tournaments.filter(t => t.status === 'completed').length,
    cancelled: tournaments.filter(t => t.status === 'cancelled').length,
    open:      tournaments.filter(t => t.status === 'open').length,
    byRegion:  {
      Nord:   tournaments.filter(t => t.region === 'Nord').length,
      Ouest:  tournaments.filter(t => t.region === 'Ouest').length,
      Centre: tournaments.filter(t => t.region === 'Centre').length,
      Est:    tournaments.filter(t => t.region === 'Est').length,
      Sud:    tournaments.filter(t => t.region === 'Sud').length,
    },
  }), [tournaments]);
}

// ── useClubTournaments ────────────────────────────────────────────────────────
export function useClubTournaments(clubId: string) {
  return useTournaments({ club_id: clubId });
}

// ── useRankings ───────────────────────────────────────────────────────────────
// Priorité : 1) Supabase table `rankings`  2) CSV public  3) données mock locales
// Même logique que RankingsAdminPage : charge tout sans filtre SQL, filtre côté JS
interface SimpleRanking {
  player_id?: string | null;
  rank: number;
  rank_before?: number;
  name: string;
  points: number;
  tournaments_played?: number;
  trend?: 'up' | 'down' | 'same';
  season?: number;
  updated_at?: string;
}
export type { SimpleRanking };

function asTrend(value: unknown): 'up' | 'down' | 'same' {
  return value === 'up' || value === 'down' || value === 'same' ? value : 'same';
}

function trendFromRanks(rank: unknown, rankBefore: unknown, fallback: unknown): 'up' | 'down' | 'same' {
  const current = Number(rank ?? 0);
  const previous = Number(rankBefore ?? 0);
  if (Number.isFinite(current) && Number.isFinite(previous) && current > 0 && previous > 0) {
    if (current < previous) return 'up';
    if (current > previous) return 'down';
    return 'same';
  }
  return asTrend(fallback);
}

/** Normalise la valeur division stockée en DB vers une valeur canonique */
function normDivision(raw: string | null | undefined): string {
  const v = (raw ?? '').toUpperCase().trim();
  if (v === 'MIXED' || v === 'MIXTE') return 'MIXTE';
  if (v === 'WOMEN') return 'WOMEN';
  if (v === 'JUNIOR') return 'JUNIOR';
  return 'MEN';
}

/** Retourne la valeur normalisée attendue pour une division hook */
function hookDivToNorm(division: 'men' | 'women' | 'junior' | 'mixed'): string {
  if (division === 'mixed')  return 'MIXTE';
  if (division === 'women')  return 'WOMEN';
  if (division === 'junior') return 'JUNIOR';
  return 'MEN';
}

export function useRankings(division: 'men' | 'women' | 'junior' | 'mixed') {
  const [rankings, setRankings] = useState<SimpleRanking[]>([]);
  const [loading, setLoading]   = useState(true);
  const [source, setSource]     = useState<DataSource>('local');
  const lastGoodSupabaseRef = useRef<SimpleRanking[] | null>(null);
  // refreshTick monte chaque fois que l'admin modifie un classement
  const [refreshTick, setRefreshTick] = useState(0);

  // Écoute les mises à jour de classements :
  // • CustomEvent  = même onglet (admin modifie et public est dans le même tab)
  // • BroadcastChannel = onglets différents (admin dans tab A, public dans tab B)
  // • storage event = fallback universel cross-tab
  useEffect(() => {
    const handleUpdate = (payload?: { division?: string; divisions?: string[] }) => {
      const updatedDivision = payload?.division;
      const updatedDivisions = payload?.divisions ?? [];
      if ((!updatedDivision && updatedDivisions.length === 0) || updatedDivision === division || updatedDivisions.includes(division)) {
        setRefreshTick(t => t + 1);
      }
    };

    // Same-tab event
    const localHandler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { division?: string; divisions?: string[] };
      handleUpdate(detail);
    };
    window.addEventListener('mpl:rankings:updated', localHandler);

    // Cross-tab via BroadcastChannel
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel('mpl_rankings_update');
      bc.onmessage = (e: MessageEvent<{ division?: string; divisions?: string[] }>) => {
        handleUpdate(e.data);
      };
    } catch {
      // BroadcastChannel non supporté (très vieux navigateurs)
    }

    // Cross-tab via storage event (fallback universel)
    const storageHandler = (e: StorageEvent) => {
      if (e.key === 'mpl_rankings_updated') {
        try {
          const data = JSON.parse(e.newValue ?? '{}') as { division?: string; divisions?: string[] };
          handleUpdate(data);
        } catch { /* ignore */ }
      }
    };
    window.addEventListener('storage', storageHandler);

    return () => {
      window.removeEventListener('mpl:rankings:updated', localHandler);
      window.removeEventListener('storage', storageHandler);
      bc?.close();
    };
  }, [division]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (!document.hidden) setRefreshTick(t => t + 1);
    }, 30000);

    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    async function load() {
      if (!lastGoodSupabaseRef.current?.length) setLoading(true);

      const applySupabaseRankings = (rows: SimpleRanking[]) => {
        lastGoodSupabaseRef.current = rows;
        setRankings(rows);
        setSource('supabase');
        setLoading(false);
      };

      const sbUrl = getSupabaseRestUrl();
      const sbKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
      const hasValidKey = !!(sbUrl && sbKey && sbKey !== 'VOTRE_ANON_KEY_ICI');
      const normTarget = hookDivToNorm(division);
      const dbDivision = division;

      async function enrichWithOfficialDetails(baseRows: SimpleRanking[]): Promise<SimpleRanking[]> {
        if (!baseRows.length) return baseRows;

        const detailCounts = new Map<string, number>();
        const officialMeta = new Map<string, { trend?: 'up' | 'down' | 'same'; tournaments_played?: number }>();

        try {
          let detailsOffset = 0;
          const PAGE = 1000;
          let includeDetailPlayerId = true;
          for (;;) {
            const params = new URLSearchParams({
              select: includeDetailPlayerId ? 'player_id,player_name,division' : 'player_name,division',
              division: `eq.${dbDivision}`,
              limit: String(PAGE),
              offset: String(detailsOffset),
            });
            const res = await fetch(`${sbUrl}/official_ranking_details?${params}`, {
              headers: { 'apikey': sbKey, 'Authorization': `Bearer ${sbKey}`, 'Accept': 'application/json' },
            });
            if (!res.ok) {
              if (includeDetailPlayerId && detailsOffset === 0) {
                includeDetailPlayerId = false;
                continue;
              }
              break;
            }
            const batch = await res.json() as Record<string, unknown>[];
            if (!Array.isArray(batch) || !batch.length) break;
            for (const row of batch) {
              const name = String(row.player_id || row.player_name || '').trim().toLowerCase();
              if (name) detailCounts.set(name, (detailCounts.get(name) ?? 0) + 1);
            }
            if (batch.length < PAGE) break;
            detailsOffset += PAGE;
          }
        } catch {
          // La table de details est optionnelle tant que le SQL n'a pas ete execute.
        }

        try {
          let metaOffset = 0;
          const PAGE = 1000;
          let includeMetaPlayerId = true;
          for (;;) {
            const params = new URLSearchParams({
            select: includeMetaPlayerId
              ? 'player_id,player_name,division,rank,rank_before,tournaments_played,trend,is_current'
              : 'player_name,division,rank,rank_before,tournaments_played,trend,is_current',
              division: `eq.${dbDivision}`,
              is_current: 'eq.true',
              limit: String(PAGE),
              offset: String(metaOffset),
            });
            const res = await fetch(`${sbUrl}/official_rankings?${params}`, {
              headers: { 'apikey': sbKey, 'Authorization': `Bearer ${sbKey}`, 'Accept': 'application/json' },
            });
            if (!res.ok) {
              if (includeMetaPlayerId && metaOffset === 0) {
                includeMetaPlayerId = false;
                continue;
              }
              break;
            }
            const batch = await res.json() as Record<string, unknown>[];
            if (!Array.isArray(batch) || !batch.length) break;
            for (const row of batch) {
              const name = String(row.player_id || row.player_name || '').trim().toLowerCase();
              if (!name) continue;
              officialMeta.set(name, {
                trend: trendFromRanks(row.rank, row.rank_before, row.trend),
                tournaments_played: Number(row.tournaments_played ?? 0),
              });
            }
            if (batch.length < PAGE) break;
            metaOffset += PAGE;
          }
        } catch {
          // On garde les donnees rankings si official_rankings n'est pas complet.
        }

        return baseRows.map(row => {
          const key = String(row.player_id || row.name).trim().toLowerCase();
          const meta = officialMeta.get(key);
          const detailCount = detailCounts.get(key) ?? 0;
          return {
            ...row,
            tournaments_played: detailCount || meta?.tournaments_played || row.tournaments_played || 0,
            trend: row.trend && row.trend !== 'same' ? row.trend : meta?.trend ?? row.trend ?? 'same',
          };
        });
      }

      // ── 1️⃣ Supabase table `rankings` — même stratégie que RankingsAdminPage ──
      // Charge TOUT sans filtre SQL (pagination par tranches de 1000), filtre côté JS
      // → insensible à la casse exacte stockée en DB
      if (hasValidKey) {
        try {
          // Le nombre de joueurs par division peut depasser 1000 lignes : on
          // determine d'abord le batch_id le plus recent (requete legere),
          // puis on paginate sur ce batch_id pour recuperer TOUTES ses lignes
          // (le plafond "max rows" de Supabase tronquait silencieusement la
          // liste a 1000 joueurs quand on tentait de tout lire en un seul appel).
          const latestBatchParams = new URLSearchParams({
            select: 'batch_id,created_at',
            division: `eq.${dbDivision}`,
            order: 'created_at.desc',
            limit: '1',
          });
          const latestBatchRes = await fetch(`${sbUrl}/official_rankings?${latestBatchParams}`, {
            headers: { 'apikey': sbKey, 'Authorization': `Bearer ${sbKey}`, 'Accept': 'application/json' },
          });
          const latestBatchRow = latestBatchRes.ok
            ? ((await latestBatchRes.json()) as Record<string, unknown>[])[0]
            : undefined;
          const latestBatchId = String(latestBatchRow?.batch_id ?? '');

          const officialRows: Record<string, unknown>[] = [];
          if (latestBatchId) {
            let officialOffset = 0;
            const OFFICIAL_PAGE = 1000;
            let includeOfficialPlayerId = true;
            for (;;) {
              const officialParams = new URLSearchParams({
                select: includeOfficialPlayerId
                  ? 'player_id,player_name,rank,rank_before,points,division,tournaments_played,trend,season,batch_id,created_at'
                  : 'player_name,rank,rank_before,points,division,tournaments_played,trend,season,batch_id,created_at',
                division: `eq.${dbDivision}`,
                batch_id: `eq.${latestBatchId}`,
                order: 'rank.asc',
                limit: String(OFFICIAL_PAGE),
                offset: String(officialOffset),
              });
              const officialRes = await fetch(`${sbUrl}/official_rankings?${officialParams}`, {
                headers: { 'apikey': sbKey, 'Authorization': `Bearer ${sbKey}`, 'Accept': 'application/json' },
              });
              if (!officialRes.ok) {
                if (includeOfficialPlayerId && officialOffset === 0) {
                  includeOfficialPlayerId = false;
                  continue;
                }
                break;
              }
              const officialBatch = await officialRes.json() as Record<string, unknown>[];
              if (!Array.isArray(officialBatch) || !officialBatch.length) break;
              officialRows.push(...officialBatch);
              if (officialBatch.length < OFFICIAL_PAGE) break;
              officialOffset += OFFICIAL_PAGE;
            }
          }

          if (officialRows.length > 0) {
            const currentRows = officialRows.filter(row => String(row.batch_id ?? '') === latestBatchId);
            const officialSorted = currentRows
              .sort((a, b) => Number(a.rank ?? 9999) - Number(b.rank ?? 9999))
              .map(r => ({
                rank:               Number(r.rank ?? 0),
                rank_before:        Number(r.rank_before ?? r.rank ?? 0),
                player_id:          String(r.player_id ?? '') || null,
                name:               String(r.player_name ?? '').trim(),
                points:             parseRankingPoints(r.points),
                tournaments_played: Number(r.tournaments_played ?? 0),
                trend:              trendFromRanks(r.rank, r.rank_before, r.trend),
                season:             Number(r.season ?? 2026),
                updated_at:         r.created_at as string | undefined,
              }))
              .filter(r => r.name);
            const hasPreviousRankData = officialSorted.some(r =>
              Number.isFinite(Number(r.rank_before)) &&
              Number(r.rank_before) > 0 &&
              Number(r.rank_before) !== Number(r.rank)
            );
            if (officialSorted.length && hasPreviousRankData) {
              console.log(`[useRankings] ✅ official_rankings: ${officialSorted.length} joueurs (${division})`);
              applySupabaseRankings(await enrichWithOfficialDetails(officialSorted));
              return;
            }
          }

          const allRows: Record<string, unknown>[] = [];
          let offset = 0;
          const PAGE = 1000;
          let includeRankBefore = true;
          let includePlayerId = true;
          for (;;) {
            const controller = new AbortController();
            const tId = setTimeout(() => controller.abort(), 30000);
            const params = new URLSearchParams({
              select: includeRankBefore
                ? (includePlayerId
                  ? 'player_id,player_name,rank,rank_before,points,division,tournaments_played,trend,season,updated_at'
                  : 'player_name,rank,rank_before,points,division,tournaments_played,trend,season,updated_at')
                : 'player_name,rank,points,division,tournaments_played,trend,season,updated_at',
              order: 'division,rank',
              limit: String(PAGE),
              offset: String(offset),
            });
            const res = await fetch(`${sbUrl}/rankings?${params}`, {
              signal: controller.signal,
              headers: { 'apikey': sbKey, 'Authorization': `Bearer ${sbKey}`, 'Accept': 'application/json' },
            });
            clearTimeout(tId);
            if (!res.ok) {
              if (includePlayerId && offset === 0) {
                includePlayerId = false;
                continue;
              }
              if (includeRankBefore && offset === 0) {
                includeRankBefore = false;
                continue;
              }
              console.warn(`[useRankings] rankings HTTP ${res.status}`);
              break;
            }
            const batch = await res.json() as Record<string, unknown>[];
            if (!Array.isArray(batch) || !batch.length) break;
            allRows.push(...batch);
            if (batch.length < PAGE) break;
            offset += PAGE;
          }

          if (allRows.length) {
            // Filtre côté JS — insensible à la casse
            const filtered = allRows.filter(r => normDivision(r.division as string) === normTarget);
            if (filtered.length) {
              const sorted = filtered
                .sort((a, b) => Number(a.rank ?? 9999) - Number(b.rank ?? 9999))
                .map(r => ({
                  rank:               Number(r.rank ?? 0),
                  rank_before:        Number(r.rank_before ?? r.rank ?? 0),
                  player_id:          String(r.player_id ?? '') || null,
                  name:               String(r.player_name ?? '').trim(),
                  points:             parseRankingPoints(r.points),
                  tournaments_played: Number(r.tournaments_played ?? 0),
                  trend:              trendFromRanks(r.rank, r.rank_before, r.trend),
                  season:             Number(r.season ?? 2026),
                  updated_at:         r.updated_at as string | undefined,
                }))
                .filter(r => r.name);
              if (sorted.length) {
                const enriched = await enrichWithOfficialDetails(sorted);
                console.log(`[useRankings] ✅ Supabase rankings: ${sorted.length} joueurs (${division})`);
                applySupabaseRankings(enriched);
                return;
              }
            }
            console.warn(`[useRankings] rankings: division "${normTarget}" absente (${allRows.length} lignes totales) → fallback tournament_results`);
          }

          console.warn(`[useRankings] Classement officiel indisponible pour ${division} → CSV/local. Fallback tournament_results desactive car non conforme Best 8 / 12 mois.`);
        } catch (e) {
          console.warn('[useRankings] Supabase erreur:', e);
        }
      } else {
        console.info(`[useRankings] Pas de clé Supabase valide → CSV puis bundle`);
      }

      // 2️⃣ CSV public (fichiers /public/rankings_2026_*.csv)
      if (lastGoodSupabaseRef.current?.length) {
        setRankings(lastGoodSupabaseRef.current);
        setSource('supabase');
        setLoading(false);
        return;
      }

      const csvData = await fetchPublicCsv(division);
      if (csvData && csvData.length > 0) {
        setRankings(csvData);
        setSource('csv');
        setLoading(false);
        return;
      }

      // 3️⃣ Données COMPLÈTES bundlées (1131/494/330/37 joueurs)
      const fullMap: Record<string, { rank: number; player_name: string; points: number }[]> = {
        men:    FULL_RANKINGS_MEN,
        women:  FULL_RANKINGS_WOMEN,
        junior: FULL_RANKINGS_JUNIOR,
        mixed:  FULL_RANKINGS_MIXED,
      };
      const full = (fullMap[division] ?? []).map(r => ({
        rank: r.rank, name: r.player_name, points: parseRankingPoints(r.points),
      }));
      setRankings(full);
      setSource('local');
      setLoading(false);
    }
    load();
  }, [division, refreshTick]);

  return { rankings, loading, source };
}

// ── usePlayersDirectory ────────────────────────────────────────────────────
// Liste complete des joueurs licencies (table players), y compris ceux qui
// n'ont encore aucun resultat publie donc n'apparaissent dans aucun
// classement. Sert a retrouver un joueur "nouveau" pour lui attribuer un rang
// provisoire (dernier rang de sa division + 1) tant qu'il n'a pas de resultat
// reel -- voir EspaceJoueur.tsx.
export interface PlayerDirectoryRow {
  id: string;
  first_name: string;
  last_name: string;
  division: string | null;
  gender: string | null;
  active: boolean | null;
}

// Vue publique sans coordonnees : la table players est reservee aux admins.
export function usePlayersDirectory() {
  const [players, setPlayers] = useState<PlayerDirectoryRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const supabase = getSupabaseClient();
      if (!isSupabaseConnected() || !supabase) {
        setLoading(false);
        return;
      }
      const all: PlayerDirectoryRow[] = [];
      const pageSize = 1000;
      // PostgREST plafonne toute reponse a 1000 lignes quel que soit le
      // .limit() demande -- paginer via .range() pour tout recuperer.
      for (let from = 0; ; from += pageSize) {
        const { data, error, timedOut } = await safeSupabaseQuery(
          () => supabase.from('players_public').select('id,first_name,last_name,division,gender,active').order('id').range(from, from + pageSize - 1),
          10000,
        );
        if (error || timedOut || !data) break;
        const rows = data as PlayerDirectoryRow[];
        all.push(...rows);
        if (rows.length < pageSize) break;
      }
      if (!cancelled) {
        setPlayers(all);
        setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  return { players, loading };
}
