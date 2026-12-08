import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Trophy, Plus, Pencil, Trash2, Save, X, RefreshCw,
  ChevronDown, ChevronUp, Zap, CheckCircle, AlertCircle,
  Award, Calendar, MapPin, Users, Upload, Copy, Check,
  BarChart3,
} from 'lucide-react';
import { getSupabaseClient, isSupabaseConnected, safeSupabaseQuery } from '@/lib/supabase';
import { normalizeJuniorCategory, normalizeTournamentDisplayName } from '@/lib/tournamentNames';
import { computeTournamentStatus } from '@/hooks/useData';
import { isCancelledTournament } from '@/lib/cancelledTournaments';
import { getPoints, getBracketIndex, POINTS_BRACKETS } from '@/lib/pointsAllocation';

// ─────────────────────────────────────────────────────────────────────────────
//  TYPES
// ─────────────────────────────────────────────────────────────────────────────
export interface TResult {
  id: string;
  tournament_id: string;
  tournament_name: string;
  tournament_date: string;
  category: string;
  division: string;
  region: string;
  club_name: string;
  rank: number;
  team_name: string;
  player1_name: string;
  player2_name: string;
  points: number;
  _source?: 'legacy' | 'historical';
  _match_key?: string;
}

interface HistoricalResultRow {
  id: string;
  source_file?: string | null;
  sheet_name?: string | null;
  event_key: string;
  event_name: string;
  event_year: number;
  season: number;
  category: string;
  division: string;
  junior_category?: string | null;
  club_name: string;
  event_date?: string | null;
  region?: string | null;
  rank_label?: string | null;
  rank_min?: number | null;
  rank_max?: number | null;
  team_name?: string | null;
  player1_name: string;
  player2_name: string;
  points: number;
}

export interface TournRow {
  id: string;
  name: string;
  date?: string;
  tournament_date?: string;
  category?: string;
  region?: string;
  status?: string;
  club_name?: string;
  type?: string;
  tournament_type?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
//  CONSTANTES
// ─────────────────────────────────────────────────────────────────────────────
const DIV_LABELS: Record<string, string>  = { men:'Hommes', women:'Dames', mixed:'Mixte', junior:'Junior' };
const DIV_COLORS: Record<string, string>  = { men:'#60a5fa', women:'#f472b6', mixed:'#a78bfa', junior:'#4ade80' };
const CAT_COLORS: Record<string, string>  = {
  M25:'#6b7280', M50:'#10b981', M100:'#3b82f6', M250:'#8b5cf6',
  M500:'#f59e0b', M1000:'#ef4444', MIXED:'#a78bfa',
  U11:'#fb923c', U13:'#f97316', U15:'#ef4444', JUNIOR:'#fb923c',
};
const DIVS = ['men','women','mixed','junior'];
type RankingDivision = 'men' | 'women' | 'mixed' | 'junior';

interface RankingInputRow {
  id: string;
  player_id?: string | null;
  partner_id?: string | null;
  event_name: string;
  event_date: string;
  category: string;
  division: RankingDivision;
  club_name: string;
  rank: number;
  player_name: string;
  partner_name: string;
  points: number;
  is_retained?: boolean;
}

interface ComputedRankingRow {
  id: string;
  player_id?: string | null;
  player_name: string;
  rank: number;
  rank_before: number;
  points: number;
  division: RankingDivision;
  tournaments_played: number;
  trend: 'up' | 'down' | 'same';
  season: number;
  details: RankingInputRow[];
}

const HISTORICAL_RESULT_COLUMNS = [
  'id',
  'source_file',
  'sheet_name',
  'event_key',
  'event_name',
  'event_year',
  'season',
  'category',
  'division',
  'junior_category',
  'club_name',
  'event_date',
  'region',
  'rank_label',
  'rank_min',
  'rank_max',
  'team_name',
  'player1_name',
  'player2_name',
  'points',
].join(',');

function pts(rank: number, category = 'M25', totalTeams = 8) {
  return getPoints(category, rank, totalTeams);
}
function medal(rank: number) {
  if (rank === 1) return { icon: '🥇', color: '#f59e0b' };
  if (rank === 2) return { icon: '🥈', color: '#94a3b8' };
  if (rank === 3) return { icon: '🥉', color: '#cd7c2f' };
  return { icon: `#${rank}`, color: '#555' };
}
function fmtDate(d: string) {
  if (!d) return '—';
  try { return new Date(d).toLocaleDateString('fr-FR', { day:'2-digit', month:'long', year:'numeric' }); }
  catch { return d; }
}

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

const PLAYER_NAME_ALIASES: Record<string, string> = {
  'DALLE GRAVE TIPPI': 'TIPPI DALLE-GRAVE',
  'TIPPI DALLE GRAVE': 'TIPPI DALLE-GRAVE',
  'DANE DOHERTY BIGARA': 'DANE DOHERTY-BIGARA',
  'SOOHINESH DIP': 'DIP SOOHINESH',
  'ROBERT LARRY': 'LARRY ROBERT',
  'SHEIKH ALI NASSIM': 'NASSIM SHEIKH ALI',
  'SHONA LI QUERY': 'SHONA-LI QUERY',
  'ZAKARIA AFIF': 'AFIF ZAKARIA',
  'ELIAN BESSONART': 'ELIAN BESSONNART',
  'JOHAN ESPITALIER NOEL': 'JOHAN ESPITALIER-NOEL',
  'HICHAM HARBAOUI': 'HICHAM RHARBAOUI',
  'ANTHONY WOK': 'ANTHONY KWOK',
  'SAMUEL AVAN': 'SAMUEL AVA',
  'SAMUEL AVAR': 'SAMUEL AVA',
  'KIRILL YZHNIKOV': 'KIRILL LYZHNIKOV',
  'CHARLIE GOURPIL': 'CHARLIE GOUPIL',
  'NATHAN CURIMJEE': 'NATHAN CURRIMJEE',
  'QUENTIN TELOHAN': 'QUENTIN THELOHAN',
  'FABRICE NOUGERA': 'FABRICE NOGUERA',
  'LEONARDO NAVARINI': 'LEONARDO NAVARRINI',
  'JORDAN JAUFERET': 'JORDAN JAUFFRET',
  'THOMAS RENETEAU': 'THOMAS RENNETEAU',
  'MATHIEU DELACHE': 'MATTHIEU DELACHE',
  'ANDREW VAN WAH': 'ANDREW KAN WAH',
  'DAMIEN PUTTEA': 'DAMIEN PUTTEEA',
  'ROMAIN DE BRAKELEER': 'ROMAIN DE BRAEKELEER',
  'JEAN EDERIN ROUGAGNOU': 'JEAN-EDERN ROUGAGNOU',
  'MAXENCE VAN BENEDEDEN': 'MAXENCE VAN BENEDEN',
  'PHILIP ROHNACHET': 'PHILIP ROHNACHER',
  'RAJEEV MOHONEE': 'RAJEEV MOHOONEE',
  'ELIZABETH RETCHER': 'ELIZABETH RECTER',
  'ARMELLE DESVAUX DE MARIGI': 'ARMELLE DESVAUX DE MARIGNY',
  'ANNE SOPHIE DE LA GOURNER': 'ANNE-SOPHIE DE LA GOURNERIE',
  'CHARLENE PERTERSEN': 'CHARLENE PETERSEN',
  'MARINE GIRAUD': 'MARINNE GIRAUD',
};

function canonicalPlayerName(value: unknown): string {
  const cleaned = cleanText(value).replace(/\s+/g, ' ').toUpperCase();
  if (!cleaned) return '';
  return PLAYER_NAME_ALIASES[normKey(cleaned)] || cleaned;
}

function playerIdentityKey(row: { player_id?: unknown; player_name?: unknown }): string {
  return cleanText(row.player_id) || normKey(row.player_name);
}

function playerNameCandidates(player: Record<string, unknown>): string[] {
  return [
    [player.first_name, player.last_name].filter(Boolean).join(' '),
    [player.last_name, player.first_name].filter(Boolean).join(' '),
    player.player_name,
    player.full_name,
    player.name,
  ].map(canonicalPlayerName).filter(Boolean);
}

function createPlayerResolver(players: Record<string, unknown>[]) {
  const byName = new Map<string, Record<string, unknown>[]>();
  for (const player of players) {
    for (const name of playerNameCandidates(player)) {
      const key = normKey(name);
      if (!key) continue;
      byName.set(key, [...(byName.get(key) ?? []), player]);
    }
  }
  return (name: unknown): string | null => {
    const matches = byName.get(normKey(canonicalPlayerName(name))) ?? [];
    const ids = Array.from(new Set(matches.map(player => cleanText(player.id)).filter(Boolean)));
    return ids.length === 1 ? ids[0] : null;
  };
}

function parseRankingPoints(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const text = cleanText(value).replace(/\s+/g, '').replace(',', '.');
  if (!text || text === '-') return 0;
  const match = text.match(/-?\d+(?:\.\d+)?/);
  if (!match) return 0;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeClubName(value: unknown): string {
  const name = cleanText(value);
  if (!name) return '';
  return name
    .replace(/Ca\?a|Ca\u00f1a|CANA/gi, 'Ca\u00f1a')
    .replace(/Isla Padel de Beau Plan/gi, 'Isla Padel Beau Plan')
    .replace(/Labourdonnais Sports Club|LAB SPORTS CLUB/gi, 'Labourdonnais Mapou')
    .replace(/RM\s*Forbach|RM Club Grand Baie\s*\(Forbach\)|Grand Baie\s*\(Forbach\)/gi, 'RM Club Grand Baie')
    .replace(/I Padel RM/gi, 'I Padel by RM')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeDivision(value: unknown, category?: unknown, eventName?: unknown): string {
  const eventDivision = inferDivisionFromEventName(eventName);
  if (eventDivision) return eventDivision;
  const raw = cleanText(value).toLowerCase();
  if (['men', 'hommes', 'h', 'mens'].includes(raw)) return 'men';
  if (['women', 'dames', 'femmes', 'w'].includes(raw)) return 'women';
  if (['mixed', 'mixte'].includes(raw)) return 'mixed';
  if (['junior', 'juniors'].includes(raw)) return 'junior';
  const cat = cleanText(category).toUpperCase();
  if (['U11', 'U13', 'U15', 'U10', 'U12', 'U14'].includes(cat)) return 'junior';
  if (cat === 'MIXED') return 'mixed';
  return raw || 'men';
}

function inferDivisionFromEventName(eventName: unknown): RankingDivision | '' {
  const event = ` ${normKey(eventName)} `;
  if (/\b(JUNIOR|U10|U11|U12|U13|U14|U15)\b/.test(event)) return 'junior';
  if (/\b(MIXED|MIXTE)\b/.test(event)) return 'mixed';
  if (/\b(WOMEN|WOME|WOM|DAMES|DAME|FEMMES|FEMME)\b/.test(event)) return 'women';
  if (/\b(MEN|HOMMES|HOMME)\b/.test(event)) return 'men';
  return '';
}

function normalizeRankingDivision(value: unknown, category?: unknown, eventName?: unknown): RankingDivision {
  const eventDivision = inferDivisionFromEventName(eventName);
  if (eventDivision) return eventDivision;
  const normalized = normalizeDivision(value, category);
  return DIVS.includes(normalized) ? normalized as RankingDivision : 'men';
}

function newId() {
  return crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2);
}

// PostgREST plafonne toute reponse a 1000 lignes quel que soit le .limit()
// demande -- paginer via .range() pour tout recuperer sur une table qui peut
// depasser ce plafond (tournament_results a 2300+ lignes).
async function fetchAllRanged<T>(
  sb: NonNullable<ReturnType<typeof getSupabaseClient>>,
  table: string,
  buildQuery: (q: ReturnType<typeof sb.from>) => ReturnType<typeof sb.from>,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const pageSize = 1000;
  const rows: T[] = [];
  for (let from = 0; from < 12000; from += pageSize) {
    const { data, error } = await buildQuery(sb.from(table)).range(from, from + pageSize - 1);
    if (error) return { data: rows, error };
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }
  return { data: rows, error: null };
}

async function withAdminTimeout<T>(promise: PromiseLike<T>, label: string, ms = 25000): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(`${label}: delai depasse (${Math.round(ms / 1000)}s)`)), ms);
  });
  try {
    return await Promise.race([Promise.resolve(promise), timeout]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

function rankTrend(rank: number, rankBefore: number): 'up' | 'down' | 'same' {
  if (!rankBefore || rankBefore === rank) return 'same';
  return rank < rankBefore ? 'up' : 'down';
}

function isSchemaCacheError(message: string): boolean {
  return message.includes('schema cache') || message.includes('Could not find') || message.includes('column');
}

function computeRollingPeriod(today = new Date()) {
  const end = new Date(today);
  end.setHours(23, 59, 59, 999);
  // Meme regle que le fichier Excel des classements : du 1er jour du mois M-11
  // jusqu'a aujourd'hui (mois en cours + 11 mois precedents).
  const start = new Date(end.getFullYear(), end.getMonth() - 11, 1, 0, 0, 0, 0);
  return {
    start,
    end,
    startIso: start.toISOString().slice(0, 10),
    endIso: end.toISOString().slice(0, 10),
    season: end.getFullYear(),
  };
}

function rankNumber(row: HistoricalResultRow): number {
  const direct = Number(row.rank_min ?? row.rank_max);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const match = cleanText(row.rank_label).match(/\d+/);
  return match ? Number(match[0]) : 999;
}

function tournamentDate(tourn: TournRow): string {
  return (tourn.date ?? tourn.tournament_date ?? '').toString().slice(0, 10);
}

function resultMatchKey(parts: { date?: string; category?: string; club?: string; division?: string }): string {
  return [
    cleanText(parts.date).slice(0, 10),
    cleanText(parts.category).toUpperCase(),
    normKey(parts.club),
    normalizeDivision(parts.division, parts.category),
  ].join('|');
}

export function tournMatchKeys(tourn: TournRow): string[] {
  const date = tournamentDate(tourn);
  const category = normalizeJuniorCategory(tourn.category ?? '');
  const division = normalizeDivision(tourn.division ?? tourn.tournament_type ?? tourn.type, category, tourn.name ?? tourn.tournament_name);
  const club = normalizeClubName(tourn.club_name);
  const keys = [resultMatchKey({ date, category, club, division })];
  if ((tourn.tournament_type ?? tourn.type ?? '').toString().toUpperCase() === 'MEN&WOMEN') {
    keys.push(resultMatchKey({ date, category, club, division: 'men' }));
    keys.push(resultMatchKey({ date, category, club, division: 'women' }));
  }
  return Array.from(new Set(keys));
}

function mapHistorical(row: HistoricalResultRow): TResult {
  const category = normalizeJuniorCategory(row.category || row.junior_category || '');
  const clubName = normalizeClubName(row.club_name);
  const division = normalizeDivision(row.division, category, row.event_name);
  const date = cleanText(row.event_date);
  return {
    id: row.id,
    tournament_id: row.event_key,
    tournament_name: normalizeTournamentDisplayName(row.event_name, clubName),
    tournament_date: date,
    category,
    division,
    region: cleanText(row.region),
    club_name: clubName,
    rank: rankNumber(row),
    team_name: row.team_name ?? '',
    player1_name: cleanText(row.player1_name),
    player2_name: cleanText(row.player2_name),
    points: parseRankingPoints(row.points),
    _source: 'historical',
    _match_key: resultMatchKey({ date, category, club: clubName, division }),
  };
}

function historicalPayload(row: Partial<TResult>) {
  const date = cleanText(row.tournament_date);
  const year = Number(date.slice(0, 4)) || 2026;
  const category = normalizeJuniorCategory(row.category ?? '');
  const division = normalizeDivision(row.division, category, row.tournament_name);
  const clubName = normalizeClubName(row.club_name);
  const eventName = normalizeTournamentDisplayName(row.tournament_name ?? '', clubName);
  const rank = Number(row.rank ?? 1);
  // historical_tournament_results.id is a uuid column: the composite-key
  // slug this used to build for non-historical rows always failed with
  // "invalid input syntax for type uuid" (every admin bulk import and
  // single-row save reported "0 OK" as a result). Callers already resolve
  // a proper uuid before calling this (savedId / row.id from the batch
  // transform), so just reuse it -- fall back to the slug only in the
  // unexpected case where no id was provided at all.
  const id = row.id
    ? row.id
    : `admin-${row.tournament_id}-${division}-${rank}-${normKey(row.player1_name)}-${normKey(row.player2_name)}`
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .slice(0, 160);

  return {
    id,
    source_file: 'admin_results',
    sheet_name: `${eventName} - ${DIV_LABELS[division] ?? division}`,
    event_key: row.tournament_id ?? `${date}-${eventName}-${division}`,
    event_name: eventName,
    event_year: year,
    season: year,
    category,
    division,
    junior_category: division === 'junior' ? category : null,
    club_name: clubName,
    event_date: date,
    region: row.region ?? '',
    rank_label: `#${rank}`,
    rank_min: rank,
    rank_max: rank,
    team_name: row.team_name ?? '',
    player1_name: row.player1_name ?? '',
    player2_name: row.player2_name ?? '',
    points: parseRankingPoints(row.points),
  };
}

export async function fetchHistoricalAdminResults(sb: ReturnType<typeof getSupabaseClient>): Promise<TResult[]> {
  if (!sb) return [];
  const pageSize = 1000;
  const baseQuery = () => sb
    .from('historical_tournament_results')
    .select(HISTORICAL_RESULT_COLUMNS)
    .eq('event_year', 2026)
    .order('event_date', { ascending: false, nullsFirst: false })
    .order('rank_min', { ascending: true });

  // Compter d'abord pour paginer en parallele plutot qu'en sequentiel : avec
  // 3000+ lignes cette annee, 3-4 aller-retours l'un apres l'autre pouvaient
  // a eux seuls approcher l'ancien timeout de 8s des que la connexion n'etait
  // pas ideale.
  const { count, error: countError } = await sb
    .from('historical_tournament_results')
    .select('id', { count: 'exact', head: true })
    .eq('event_year', 2026);
  if (countError) throw countError;

  const totalPages = Math.max(1, Math.ceil((count ?? 0) / pageSize));
  const pages = await Promise.all(
    Array.from({ length: totalPages }, (_, i) => {
      const from = i * pageSize;
      return baseQuery().range(from, from + pageSize - 1);
    }),
  );
  const rows: HistoricalResultRow[] = [];
  for (const { data, error } of pages) {
    if (error) throw error;
    rows.push(...((data ?? []) as HistoricalResultRow[]));
  }
  return rows.map(mapHistorical);
}

export function mergeResults(legacyRows: TResult[], historicalRows: TResult[]): TResult[] {
  const map = new Map<string, TResult>();
  for (const row of legacyRows) {
    const category = normalizeJuniorCategory(row.category);
    const clubName = normalizeClubName(row.club_name);
    const division = normalizeDivision(row.division, category, row.tournament_name);
    const normalized: TResult = {
      ...row,
      category,
      division,
      club_name: clubName,
      tournament_name: normalizeTournamentDisplayName(row.tournament_name, clubName),
      points: parseRankingPoints(row.points),
      _source: 'legacy',
      _match_key: resultMatchKey({ date: row.tournament_date, category, club: clubName, division }),
    };
    map.set(`legacy:${normalized.id}`, normalized);
  }
  for (const row of historicalRows) {
    const dedupeKey = [
      row._match_key,
      row.rank,
      normKey(canonicalPlayerName(row.player1_name)),
      normKey(canonicalPlayerName(row.player2_name)),
      row.points,
    ].join('|');
    if (![...map.values()].some(existing => [
      existing._match_key,
      existing.rank,
      normKey(canonicalPlayerName(existing.player1_name)),
      normKey(canonicalPlayerName(existing.player2_name)),
      existing.points,
    ].join('|') === dedupeKey)) {
      map.set(`historical:${row.id}`, row);
    }
  }
  return Array.from(map.values());
}

function historicalToRankingInputs(row: HistoricalResultRow): RankingInputRow[] {
  const rawCategory = normalizeJuniorCategory(row.category || row.junior_category || '');
  const division = normalizeRankingDivision(row.division, rawCategory, row.event_name);
  const category = division === 'mixed' ? 'MIXED' : rawCategory;
  const date = cleanText(row.event_date).slice(0, 10);
  const clubName = normalizeClubName(row.club_name);
  const rank = rankNumber(row);
  const points = parseRankingPoints(row.points);
  const player1 = canonicalPlayerName(row.player1_name);
  const player2 = canonicalPlayerName(row.player2_name);
  const base = {
    id: row.id,
    event_name: normalizeTournamentDisplayName(row.event_name, clubName),
    event_date: date,
    category,
    division,
    club_name: clubName,
    rank,
    points,
  };
  return [
    player1 ? { ...base, player_name: player1, partner_name: player2, player_id: cleanText((row as Record<string, unknown>).player1_id) || null, partner_id: cleanText((row as Record<string, unknown>).player2_id) || null } : null,
    player2 ? { ...base, player_name: player2, partner_name: player1, player_id: cleanText((row as Record<string, unknown>).player2_id) || null, partner_id: cleanText((row as Record<string, unknown>).player1_id) || null } : null,
  ].filter(Boolean) as RankingInputRow[];
}

function resultToRankingInputs(row: TResult): RankingInputRow[] {
  const rawCategory = normalizeJuniorCategory(row.category);
  const division = normalizeRankingDivision(row.division, rawCategory, row.tournament_name);
  const category = division === 'mixed' ? 'MIXED' : rawCategory;
  const date = cleanText(row.tournament_date).slice(0, 10);
  const clubName = normalizeClubName(row.club_name);
  const points = parseRankingPoints(row.points);
  const player1 = canonicalPlayerName(row.player1_name);
  const player2 = canonicalPlayerName(row.player2_name);
  const base = {
    id: row.id,
    event_name: normalizeTournamentDisplayName(row.tournament_name, clubName),
    event_date: date,
    category,
    division,
    club_name: clubName,
    rank: Number(row.rank ?? 999),
    points,
  };
  return [
    player1 ? { ...base, player_name: player1, partner_name: player2, player_id: cleanText((row as Record<string, unknown>).player1_id) || null, partner_id: cleanText((row as Record<string, unknown>).player2_id) || null } : null,
    player2 ? { ...base, player_name: player2, partner_name: player1, player_id: cleanText((row as Record<string, unknown>).player2_id) || null, partner_id: cleanText((row as Record<string, unknown>).player1_id) || null } : null,
  ].filter(Boolean) as RankingInputRow[];
}

function dedupeRankingInputs(rows: RankingInputRow[]): RankingInputRow[] {
  const byKey = new Map<string, RankingInputRow>();
  const qualityScore = (row: RankingInputRow) => {
    let score = 0;
    if (cleanText(row.partner_name)) score += 12;
    if (Number(row.rank) > 0 && Number(row.rank) < 999) score += 8;
    if (cleanText(row.id)) score += 2;
    if (cleanText(row.club_name)) score += 2;
    if (cleanText(row.event_date)) score += 2;
    return score;
  };

  for (const row of rows) {
    if (!cleanText(row.player_name) || !cleanText(row.event_date) || !parseRankingPoints(row.points)) continue;
    const key = [
      row.event_date,
      row.division,
      row.division === 'mixed' ? 'MIXED' : row.category,
      normKey(row.club_name || row.event_name),
      playerIdentityKey(row),
    ].join('|');
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, row);
      continue;
    }
    const rowQuality = qualityScore(row);
    const existingQuality = qualityScore(existing);
    if (
      rowQuality > existingQuality ||
      (rowQuality === existingQuality && parseRankingPoints(row.points) > parseRankingPoints(existing.points))
    ) {
      byKey.set(key, row);
    }
  }
  return Array.from(byKey.values());
}

// Nombre de meilleurs resultats retenus : 8 jusqu'a novembre 2026 ; a partir de decembre 2026,
// 10 pour les classements Hommes, Dames et Mixte. Cle sur la fin de periode.
function topResultsCount(division: string, periodEnd: Date): number {
  return (division === 'men' || division === 'women' || division === 'mixed') && periodEnd >= new Date(2026, 11, 1) ? 10 : 8;
}

function computeRankingRows(
  inputs: RankingInputRow[],
  previousRanks: Map<string, number>,
  period: ReturnType<typeof computeRollingPeriod>
): ComputedRankingRow[] {
  const byDivision = new Map<RankingDivision, Map<string, RankingInputRow[]>>();
  for (const row of inputs) {
    const date = new Date(`${row.event_date}T12:00:00`);
    if (!row.player_name || !row.event_date || Number.isNaN(date.getTime())) continue;
    if (date < period.start || date > period.end) continue;
    if (!byDivision.has(row.division)) byDivision.set(row.division, new Map());
    const playerName = canonicalPlayerName(row.player_name);
    const key = cleanText(row.player_id) || normKey(playerName);
    const playerRows = byDivision.get(row.division)!;
    playerRows.set(key, [...(playerRows.get(key) ?? []), { ...row, player_name: playerName }]);
  }

  const computed: ComputedRankingRow[] = [];
  for (const [division, players] of byDivision) {
    const topN = topResultsCount(division, period.end);
    const divisionRows = Array.from(players.values()).map(playerRows => {
      const sortedDetails = [...playerRows].sort((a, b) =>
        b.points - a.points ||
        b.event_date.localeCompare(a.event_date) ||
        a.rank - b.rank
      );
      const retained = sortedDetails.slice(0, topN);
      const retainedTotal = retained.reduce((sum, row) => sum + parseRankingPoints(row.points), 0);
      return {
        player_id: cleanText(sortedDetails[0].player_id) || null,
        player_name: sortedDetails[0].player_name,
        points: retainedTotal,
        tournaments_played: sortedDetails.length,
        division,
        details: sortedDetails.map((detail, index) => ({ ...detail, is_retained: index < topN })),
      };
    }).filter(row => row.points > 0)
      .sort((a, b) => b.points - a.points || a.player_name.localeCompare(b.player_name));

    let lastPoints = -1;
    let lastRank = 0;
    divisionRows.forEach((row, index) => {
      const rank = row.points === lastPoints ? lastRank : index + 1;
      lastPoints = row.points;
      lastRank = rank;
      const rankBefore = previousRanks.get(`${division}|${playerIdentityKey(row)}`) ?? rank;
      computed.push({
        id: newId(),
        player_id: row.player_id,
        player_name: row.player_name,
        rank,
        rank_before: rankBefore,
        points: parseRankingPoints(row.points),
        division,
        tournaments_played: row.tournaments_played,
        trend: rankTrend(rank, rankBefore),
        season: period.season,
        details: row.details,
      });
    });
  }
  return computed;
}

function assertRankingDetailsMatch(rows: ComputedRankingRow[]) {
  const mismatches = rows
    .map(row => {
      const detailTotal = row.details
        .filter(detail => detail.is_retained)
        .reduce((sum, detail) => sum + parseRankingPoints(detail.points), 0);
      return { row, detailTotal, gap: parseRankingPoints(row.points) - detailTotal };
    })
    .filter(entry => entry.gap !== 0);

  if (mismatches.length) {
    const sample = mismatches.slice(0, 12).map(({ row, detailTotal, gap }) =>
      `${row.division} | ${row.player_name} | ranking ${row.points} | details ${detailTotal} | ecart ${gap}`
    ).join('\n');
    throw new Error(`Controle des meilleurs resultats impossible: ${mismatches.length} joueurs avec ecart.\n${sample}`);
  }
}

async function fetchPreviousOfficialRanks(sb: NonNullable<ReturnType<typeof getSupabaseClient>>) {
  const previous = new Map<string, number>();
  // PostgREST plafonne toute reponse a 1000 lignes quel que soit le .limit()
  // demande -- paginer via .range(), sinon la moitie des joueurs (players
  // au-dela des 1000 premiers par created_at) n'a jamais de rang precedent
  // ni de fleche de tendance.
  const pageSize = 1000;
  const rows: Record<string, unknown>[] = [];
  let useFallbackSelect = false;
  for (let from = 0; from < 12000; from += pageSize) {
    const select = useFallbackSelect
      ? 'player_name,division,rank,batch_id,created_at'
      : 'player_id,player_name,division,rank,batch_id,created_at';
    const { data, error } = await withAdminTimeout(
      sb.from('official_rankings').select(select).order('created_at', { ascending: false }).range(from, from + pageSize - 1),
      `Lecture anciens classements officiels ${from + 1}-${from + pageSize}`,
      12000
    );
    if (error && !useFallbackSelect && isSchemaCacheError(error.message)) {
      useFallbackSelect = true;
      from -= pageSize; // retry this same page with the fallback select
      continue;
    }
    if (error) throw new Error(`official_rankings: ${error.message}`);
    const batch = (data ?? []) as Record<string, unknown>[];
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }
  const latestBatch = String(rows.find(row => row.batch_id)?.batch_id ?? '');
  const latestCreatedAt = String(rows[0]?.created_at ?? '').slice(0, 16);
  for (const row of rows) {
    if (latestBatch && String(row.batch_id ?? '') !== latestBatch) continue;
    if (!latestBatch && latestCreatedAt && String(row.created_at ?? '').slice(0, 16) !== latestCreatedAt) continue;
    const division = normalizeRankingDivision(row.division);
    const name = cleanText(row.player_id) || normKey(canonicalPlayerName(row.player_name));
    const rank = Number(row.rank ?? 0);
    if (name && Number.isFinite(rank) && rank > 0) previous.set(`${division}|${name}`, rank);
  }
  return previous;
}

async function fetchPlayerResolver(sb: NonNullable<ReturnType<typeof getSupabaseClient>>) {
  // Meme plafond PostgREST a 1000 lignes : sans pagination, la resolution de
  // player_id ne voyait jamais les joueurs au-dela des 1000 premiers (sur
  // 1800+), les laissant tous non-resolus a chaque publication.
  const pageSize = 1000;
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; from < 12000; from += pageSize) {
    const { data, error } = await withAdminTimeout(
      sb.from('players').select('id,first_name,last_name').range(from, from + pageSize - 1),
      `Lecture joueurs ${from + 1}-${from + pageSize}`,
      12000
    );
    if (error) throw new Error(`players: ${error.message}`);
    const batch = (data ?? []) as Record<string, unknown>[];
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }
  return createPlayerResolver(rows);
}

async function fetchRollingRankingInputs(sb: NonNullable<ReturnType<typeof getSupabaseClient>>, period: ReturnType<typeof computeRollingPeriod>) {
  const inputs: RankingInputRow[] = [];
  const pageSize = 1000;
  for (let from = 0; from < 12000; from += pageSize) {
    const { data, error } = await withAdminTimeout(
      sb.from('historical_tournament_results')
        .select(HISTORICAL_RESULT_COLUMNS)
        .gte('event_date', period.startIso)
        .lte('event_date', period.endIso)
        .order('event_date', { ascending: false, nullsFirst: false })
        .range(from, from + pageSize - 1),
      `Lecture historique resultats ${from + 1}-${from + pageSize}`,
      12000
    );
    if (error) throw new Error(`historical_tournament_results: ${error.message}`);
    const batch = (data ?? []) as HistoricalResultRow[];
    inputs.push(...batch.flatMap(historicalToRankingInputs));
    if (batch.length < pageSize) break;
  }

  // Meme plafond PostgREST a 1000 lignes : tournament_results a 2300+ lignes,
  // donc une partie des resultats "recents" (legacy, hors historical) etait
  // silencieusement ignoree du calcul Top 8 au-dela de la 1000e ligne.
  for (let from = 0; from < 12000; from += pageSize) {
    const { data: legacyData, error: legacyError } = await withAdminTimeout(
      sb.from('tournament_results')
        .select('*')
        .gte('tournament_date', period.startIso)
        .lte('tournament_date', period.endIso)
        .range(from, from + pageSize - 1),
      `Lecture resultats recents ${from + 1}-${from + pageSize}`,
      12000
    );
    if (legacyError) throw new Error(`tournament_results: ${legacyError.message}`);
    const legacyBatch = (legacyData ?? []) as TResult[];
    inputs.push(...legacyBatch.flatMap(resultToRankingInputs));
    if (legacyBatch.length < pageSize) break;
  }
  return dropDuplicatedEvents(dedupeRankingInputs(inputs));
}

// Meme regle que scripts/lib/mpl-ranking-engine.cjs : un tableau importe deux
// fois sous deux dates (saisie site + feuille Excel datee a J+1, ou Club Med
// Albion M100 au 28/02 ET au 28/03) ne compte qu'une fois. Au-dela de 80 % de
// lignes identiques (joueur + rang + points) entre deux tableaux de meme
// division/categorie/club, on garde la date la plus ancienne. Sans ce filet,
// "Publier les classements" depuis l'admin recomptait ces tableaux en double.
function dropDuplicatedEvents(rows: RankingInputRow[]): RankingInputRow[] {
  const scopeOf = (row: RankingInputRow) => [row.division, row.division === 'mixed' ? 'MIXED' : row.category, normKey(row.club_name)].join('|');
  const events = new Map<string, { scope: string; date: string; signatures: Set<string> }>();
  for (const row of rows) {
    const key = `${scopeOf(row)}|${row.event_date}`;
    if (!events.has(key)) events.set(key, { scope: scopeOf(row), date: row.event_date, signatures: new Set() });
    events.get(key)!.signatures.add([playerIdentityKey(row), Number(row.rank) || 0, parseRankingPoints(row.points)].join('|'));
  }
  const dropped = new Set<string>();
  const sorted = [...events.entries()].sort(([, a], [, b]) => a.date.localeCompare(b.date));
  for (let i = 0; i < sorted.length; i += 1) {
    const [keyA, a] = sorted[i];
    if (dropped.has(keyA)) continue;
    for (let j = i + 1; j < sorted.length; j += 1) {
      const [keyB, b] = sorted[j];
      if (dropped.has(keyB) || b.scope !== a.scope || b.date === a.date) continue;
      const smaller = Math.min(a.signatures.size, b.signatures.size);
      if (smaller < 4) continue;
      let common = 0;
      for (const signature of b.signatures) if (a.signatures.has(signature)) common += 1;
      if (common / smaller >= 0.8) dropped.add(keyB);
    }
  }
  return dropped.size ? rows.filter(row => !dropped.has(`${scopeOf(row)}|${row.event_date}`)) : rows;
}

async function clearCurrentRankingDetails(sb: NonNullable<ReturnType<typeof getSupabaseClient>>, divisions: RankingDivision[]) {
  for (const division of divisions) {
    const { error } = await withAdminTimeout(
      sb.from('official_ranking_details').delete().eq('division', division),
      `Nettoyage details ${DIV_LABELS[division]}`,
      12000
    );
    if (error) throw new Error(`official_ranking_details: ${error.message}`);
  }
}

async function replaceRankingsFromComputed(sb: NonNullable<ReturnType<typeof getSupabaseClient>>, rows: ComputedRankingRow[]) {
  for (const division of Array.from(new Set(rows.map(row => row.division)))) {
    for (;;) {
      const { data, error } = await withAdminTimeout(
        sb.from('rankings').select('id').eq('division', division).limit(250),
        `Lecture rankings ${DIV_LABELS[division]}`,
        12000
      );
      if (error) throw new Error(`rankings: ${error.message}`);
      const ids = ((data ?? []) as { id: string }[]).map(row => row.id).filter(Boolean);
      if (!ids.length) break;
      const { error: deleteError } = await withAdminTimeout(
        sb.from('rankings').delete().in('id', ids),
        `Suppression rankings ${DIV_LABELS[division]}`,
        12000
      );
      if (deleteError) throw new Error(`rankings: ${deleteError.message}`);
    }
  }

  const fullPayload = rows.map(row => ({
    id: row.id,
    player_id: row.player_id,
    player_name: row.player_name,
    rank: row.rank,
    rank_before: row.rank_before,
    points: row.points,
    division: row.division,
    tournaments_played: row.tournaments_played,
    trend: row.trend,
    season: row.season,
    updated_at: new Date().toISOString(),
  }));
  const leanPayload = fullPayload.map(row => ({
    id: row.id,
    player_name: row.player_name,
    rank: row.rank,
    points: row.points,
    division: row.division,
    tournaments_played: row.tournaments_played,
    trend: row.trend,
    season: row.season,
    updated_at: row.updated_at,
  }));
  let lastError = '';
  for (const payload of [fullPayload, leanPayload]) {
    let inserted = 0;
    let tryNext = false;
    for (let i = 0; i < payload.length; i += 250) {
      const { error } = await withAdminTimeout(
        sb.from('rankings').upsert(payload.slice(i, i + 250), { onConflict: 'id' }),
        `Publication rankings ${i + 1}-${Math.min(i + 250, payload.length)}`,
        25000
      );
      if (error) {
        lastError = error.message;
        if (inserted === 0 && isSchemaCacheError(error.message)) {
          tryNext = true;
          break;
        }
        throw new Error(`rankings: ${error.message}`);
      }
      inserted += Math.min(i + 250, payload.length) - i;
    }
    if (!tryNext) return;
  }
  throw new Error(`rankings: ${lastError}`);
}

async function publishOfficialRankingsFromResults(onProgress?: (message: string) => void) {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase non configure.');

  const period = computeRollingPeriod();
  onProgress?.(`Periode ${period.startIso} -> ${period.endIso}: lecture des resultats...`);
  const [rawInputs, previousRanks, resolvePlayerId] = await Promise.all([
    fetchRollingRankingInputs(sb, period),
    fetchPreviousOfficialRanks(sb),
    fetchPlayerResolver(sb),
  ]);
  const inputs = rawInputs.map(row => ({
    ...row,
    player_id: cleanText(row.player_id) || resolvePlayerId(row.player_name),
    partner_id: cleanText(row.partner_id) || resolvePlayerId(row.partner_name),
  }));

  onProgress?.(`${inputs.length} lignes joueurs detectees: calcul top 8...`);
  const rows = computeRankingRows(inputs, previousRanks, period);
  if (!rows.length) throw new Error('Aucun resultat exploitable pour recalculer les classements.');
  assertRankingDetailsMatch(rows);
  const divisions = Array.from(new Set(rows.map(row => row.division)));
  const batchId = newId();
  const now = new Date().toISOString();

  const officialFullPayload = rows.map(row => ({
    id: newId(),
    player_id: row.player_id,
    player_name: row.player_name,
    rank: row.rank,
    rank_before: row.rank_before,
    points: row.points,
    division: row.division,
    tournaments_played: row.tournaments_played,
    trend: row.trend,
    season: row.season,
    is_current: true,
    batch_id: batchId,
  }));

  onProgress?.('Publication classement officiel courant...');
  const officialLeanPayload = officialFullPayload.map(row => ({
    id: row.id,
    player_name: row.player_name,
    rank: row.rank,
    points: row.points,
    division: row.division,
    batch_id: row.batch_id,
  }));
  let officialLastError = '';
  let officialPublished = false;
  for (const payload of [officialFullPayload, officialLeanPayload]) {
    let inserted = 0;
    let tryNext = false;
    for (let i = 0; i < payload.length; i += 250) {
      const { error } = await withAdminTimeout(
        sb.from('official_rankings').upsert(payload.slice(i, i + 250), { onConflict: 'id' }),
        `Publication official_rankings ${i + 1}-${Math.min(i + 250, payload.length)}`,
        25000
      );
      if (error) {
        officialLastError = error.message;
        if (inserted === 0 && isSchemaCacheError(error.message)) {
          tryNext = true;
          break;
        }
        throw new Error(`official_rankings: ${error.message}`);
      }
      inserted += Math.min(i + 250, payload.length) - i;
    }
    if (!tryNext) {
      officialPublished = true;
      break;
    }
  }
  if (!officialPublished) throw new Error(`official_rankings: ${officialLastError}`);

  onProgress?.('Mise a jour details joueurs...');
  await clearCurrentRankingDetails(sb, divisions);
  const detailPayload = rows.flatMap(row => row.details.map(detail => ({
    id: newId(),
    player_id: row.player_id,
    player_name: row.player_name,
    division: row.division,
    event_name: detail.event_name,
    event_date: detail.event_date,
    category: detail.category,
    club_name: detail.club_name,
    partner_name: detail.partner_name,
    rank_label: `#${detail.rank}`,
    points: parseRankingPoints(detail.points),
    season: Number(detail.event_date.slice(0, 4)) || row.season,
    batch_id: batchId,
  })));
  const detailLeanPayload = detailPayload.map(row => ({
    id: row.id,
    player_name: row.player_name,
    division: row.division,
    event_name: row.event_name,
    points: row.points,
    season: row.season,
    batch_id: row.batch_id,
  }));
  let detailLastError = '';
  let detailsPublished = detailPayload.length === 0;
  for (const payload of [detailPayload, detailLeanPayload]) {
    let inserted = 0;
    let tryNext = false;
    for (let i = 0; i < payload.length; i += 500) {
      const { error } = await withAdminTimeout(
        sb.from('official_ranking_details').upsert(payload.slice(i, i + 500), { onConflict: 'id' }),
        `Publication details ${i + 1}-${Math.min(i + 500, payload.length)}`,
        25000
      );
      if (error) {
        detailLastError = error.message;
        if (inserted === 0 && isSchemaCacheError(error.message)) {
          tryNext = true;
          break;
        }
        throw new Error(`official_ranking_details: ${error.message}`);
      }
      inserted += Math.min(i + 500, payload.length) - i;
    }
    if (!tryNext) {
      detailsPublished = true;
      break;
    }
  }
  if (!detailsPublished) throw new Error(`official_ranking_details: ${detailLastError}`);

  onProgress?.('Publication vers la page Classements...');
  await replaceRankingsFromComputed(sb, rows);

  return {
    totalPlayers: rows.length,
    totalDetails: detailPayload.length,
    period,
    publishedAt: now,
  };
}

const inp: React.CSSProperties = {
  width:'100%', background:'#1a1a1a',
  border:'1px solid rgba(255,255,255,0.15)', borderRadius:'8px',
  padding:'9px 12px', color:'white', fontSize:'13px',
  outline:'none', boxSizing:'border-box', colorScheme:'dark',
};
const lbl: React.CSSProperties = {
  display:'block', color:'#888', fontSize:'11px',
  fontWeight:600, marginBottom:'5px', textTransform:'uppercase', letterSpacing:'0.04em',
};
const btn = (color = '#4ad569', text = '#0a0a0a'): React.CSSProperties => ({
  background: color, color: text, border: 'none', borderRadius: '9px',
  padding: '9px 16px', cursor: 'pointer', fontWeight: 700, fontSize: '13px',
  display: 'flex', alignItems: 'center', gap: '6px',
});

// ─────────────────────────────────────────────────────────────────────────────
//  MODAL SAISIE D'UNE LIGNE
// ─────────────────────────────────────────────────────────────────────────────
function RowModal({
  row, tourn, onSave, onClose,
}: {
  row: Partial<TResult>;
  tourn: TournRow;
  onSave: (r: Partial<TResult>) => Promise<boolean>;
  onClose: () => void;
}) {
  const [f, setF] = useState<Partial<TResult>>({
    tournament_id:   row.tournament_id   ?? tourn.id,
    tournament_name: row.tournament_name ?? tourn.name,
    tournament_date: row.tournament_date ?? (tourn.date ?? tourn.tournament_date ?? ''),
    category:        row.category        ?? (tourn.category ?? 'M25'),
    region:          row.region          ?? (tourn.region ?? ''),
    club_name:       row.club_name       ?? (tourn.club_name ?? ''),
    division:        row.division        ?? 'men',
    rank:            row.rank            ?? 1,
    team_name:       row.team_name       ?? '',
    player1_name:    row.player1_name    ?? '',
    player2_name:    row.player2_name    ?? '',
    points:          row.points          ?? pts(row.rank ?? 1, row.category ?? tourn.category ?? 'M25', 8),
    id:              row.id,
  });
  const [totalTeams, setTotalTeams] = useState<number>(row.points && row.rank ? 8 : 8);
  const [saving, setSaving] = useState(false);

  const set = (k: keyof TResult, v: string | number) => {
    setF(prev => {
      const next = { ...prev, [k]: v };
      if (k === 'rank') next.points = pts(Number(v), next.category ?? 'M25', totalTeams);
      return next;
    });
  };

  const recalcPoints = (teams: number) => {
    setTotalTeams(teams);
    setF(prev => ({ ...prev, points: pts(prev.rank ?? 1, prev.category ?? 'M25', teams) }));
  };

  const handleSave = async () => {
    setSaving(true);
    const ok = await onSave(f);
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <div style={{ position:'fixed',inset:0,background:'rgba(0,0,0,0.75)',zIndex:200,display:'flex',alignItems:'center',justifyContent:'center',padding:'20px' }}>
      <div style={{ background:'#111',border:'1px solid rgba(255,255,255,0.1)',borderRadius:'16px',padding:'28px',width:'100%',maxWidth:'480px',display:'flex',flexDirection:'column',gap:'16px' }}>
        <div style={{ display:'flex',justifyContent:'space-between',alignItems:'center' }}>
          <h3 style={{ color:'white',margin:0,fontSize:'16px',fontWeight:700 }}>
            {f.id ? 'Modifier' : 'Ajouter'} un résultat
          </h3>
          <button onClick={onClose} style={{ background:'none',border:'none',color:'#666',cursor:'pointer' }}><X size={18}/></button>
        </div>

        {/* Tournoi (lecture seule) */}
        <div style={{ background:'rgba(74,213,105,0.06)',borderRadius:'10px',padding:'10px 14px',border:'1px solid rgba(74,213,105,0.15)' }}>
          <div style={{ color:'#4ad569',fontWeight:700,fontSize:'13px' }}>{tourn.name}</div>
          <div style={{ color:'#666',fontSize:'11px',marginTop:'2px' }}>{fmtDate((tourn.date ?? tourn.tournament_date ?? '').toString())} · {tourn.category} · {tourn.region}</div>
        </div>

        <div style={{ display:'grid',gridTemplateColumns:'1fr 1fr',gap:'12px' }}>
          {/* Division */}
          <div>
            <label style={lbl}>Division</label>
            <select value={f.division ?? 'men'} onChange={e => set('division', e.target.value)}
              style={{ ...inp }}>
              {DIVS.map(d => <option key={d} value={d} style={{ background:'#1a1a1a' }}>{DIV_LABELS[d]}</option>)}
            </select>
          </div>
          {/* Nb équipes */}
          <div>
            <label style={lbl}>Nb équipes total</label>
            <select value={totalTeams} onChange={e => recalcPoints(parseInt(e.target.value))}
              style={{ ...inp }}>
              {[4,8,12,16,20,24,28,32].map(n => (
                <option key={n} value={n} style={{ background:'#1a1a1a' }}>{n} équipes ({POINTS_BRACKETS[getBracketIndex(n)]})</option>
              ))}
            </select>
          </div>
          {/* Rang */}
          <div>
            <label style={lbl}>Rang</label>
            <select value={f.rank ?? 1} onChange={e => set('rank', parseInt(e.target.value))}
              style={{ ...inp }}>
              {Array.from({length:32},(_,i)=>i+1).map(r => (
                <option key={r} value={r} style={{ background:'#1a1a1a' }}>#{r} — {pts(r, f.category ?? 'M25', totalTeams)} pts</option>
              ))}
            </select>
          </div>
        </div>

        {/* Joueurs */}
        <div>
          <label style={lbl}>Joueur 1</label>
          <input value={f.player1_name ?? ''} onChange={e => set('player1_name', e.target.value)}
            placeholder="Prénom Nom" style={inp} />
        </div>
        <div>
          <label style={lbl}>Joueur 2</label>
          <input value={f.player2_name ?? ''} onChange={e => set('player2_name', e.target.value)}
            placeholder="Prénom Nom (ou vide si solo)" style={inp} />
        </div>

        {/* Nom de l'équipe (auto) */}
        <div style={{ display:'grid',gridTemplateColumns:'1fr auto',gap:'8px',alignItems:'end' }}>
          <div>
            <label style={lbl}>Nom équipe</label>
            <input value={f.team_name ?? ''} onChange={e => set('team_name', e.target.value)}
              placeholder="Ex: NICOLAS/VALENTIN" style={inp} />
          </div>
          <button type="button" onClick={() => {
            const t = [f.player1_name, f.player2_name].filter(Boolean).map(n => (n ?? '').split(' ')[0].toUpperCase()).join('/');
            set('team_name', t);
          }} style={{ ...btn('rgba(255,255,255,0.06)', '#aaa'), border:'1px solid rgba(255,255,255,0.1)', padding:'9px 12px', fontSize:'11px', borderRadius:'8px', whiteSpace:'nowrap' }}>
            Auto
          </button>
        </div>

        {/* Points */}
        <div>
          <label style={lbl}>Points <span style={{color:'#4ad569',fontWeight:400,fontSize:'11px'}}>(auto-calculé selon {f.category ?? 'M25'} / {totalTeams} équipes)</span></label>
          <input type="number" value={f.points ?? 0} onChange={e => set('points', parseRankingPoints(e.target.value))}
            style={inp} min={0} max={2000} step="0.01" />
        </div>

        {/* Actions */}
        <div style={{ display:'flex',gap:'10px',marginTop:'4px' }}>
          <button onClick={onClose} style={{ ...btn('rgba(255,255,255,0.05)', '#888'), border:'1px solid rgba(255,255,255,0.1)', flex:1 }}>
            Annuler
          </button>
          <button onClick={handleSave} disabled={saving} style={{ ...btn('#4ad569'), flex:2, justifyContent:'center', opacity:saving?0.7:1 }}>
            <Save size={14}/>{saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  PANNEAU SAISIE RAPIDE (inline, par division)
// ─────────────────────────────────────────────────────────────────────────────
function QuickEntryPanel({
  tourn, onImport, onClose,
}: {
  tourn: TournRow;
  onImport: (rows: Partial<TResult>[]) => Promise<{ ok: number; fail: number; message?: string }>;
  onClose: () => void;
}) {
  const [division, setDivision] = useState('men');
  const [totalTeams, setTotalTeams] = useState(16);
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<Partial<TResult>[]>([]);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<{ ok: number; fail: number; message?: string } | null>(null);
  const [mode, setMode] = useState<'quick' | 'csv' | 'sql'>('quick');
  const [copied, setCopied] = useState(false);

  const d = (tourn.date ?? tourn.tournament_date ?? '').toString().slice(0, 10);
  const cat = tourn.category ?? 'M25';
  const ctxBase: Partial<TResult> = {
    tournament_id: tourn.id,
    tournament_name: tourn.name,
    tournament_date: d,
    category: tourn.category ?? 'M25',
    region: tourn.region ?? '',
    club_name: tourn.club_name ?? '',
    division,
  };

  // Parser le texte
  useEffect(() => {
    const lines = text.trim().split('\n').filter(l => l.trim());
    if (!lines.length) { setPreview([]); return; }

    const rows: Partial<TResult>[] = [];

    if (mode === 'quick') {
      // Formats acceptés (1 paire par ligne) :
      //  A) "1. Joueur1 / Joueur2"          → rang explicite
      //  B) "1. Joueur1 / Joueur2 (250)"    → rang + points explicites
      //  C) "1. Joueur1 / Joueur2 | 250"    → rang + points avec |
      //  D) "Joueur1 / Joueur2 | 250"        → rang auto + points explicites
      //  E) "Joueur1 / Joueur2"              → rang auto, points calculés
      //  Séparateurs joueurs : / | virgule
      let autoRank = 1;
      lines.forEach((line, i) => {
        let rank = 0;
        let p1 = '', p2 = '', customPts = 0;

        // 1) Extraire rang en début de ligne : "3." ou "3)" ou "3 " ou "5-6."
        //    (paires ex aequo, une ligne par paire, le rang affiche est le
        //    plus bas des deux ; sans le "(?:-\d+)?" le tiret casse le
        //    match et "5-6. " reste colle au nom du joueur 1)
        const rankPrefixMatch = line.match(/^(\d+)(?:-(\d+))?[.)\s]\s*/);
        if (rankPrefixMatch) {
          rank = parseInt(rankPrefixMatch[1]);
          const rangeEnd = rankPrefixMatch[2] ? parseInt(rankPrefixMatch[2]) : rank;
          line = line.slice(rankPrefixMatch[0].length).trim();
          autoRank = rangeEnd + 1;
        } else {
          rank = autoRank++;
        }

        // 2) Extraire points en fin de ligne : "(250)" ou "| 250" ou "- 250"
        const ptsSuffixMatch = line.match(/(?:\(|\||-)\s*(\d+(?:[.,]\d+)?)\s*\)?\s*$/);
        if (ptsSuffixMatch) {
          customPts = parseRankingPoints(ptsSuffixMatch[1]);
          line = line.slice(0, line.lastIndexOf(ptsSuffixMatch[0])).trim();
        }

        // 3) Séparer joueur1 / joueur2
        const parts = line.split(/\//).map(s => s.trim()).filter(Boolean);
        p1 = parts[0] ?? '';
        p2 = parts[1] ?? '';

        const teamName = [p1, p2].filter(Boolean).map(n => n.split(' ')[0].toUpperCase()).join('/');
        const finalPts = customPts || pts(rank, cat, totalTeams);
        rows.push({ ...ctxBase, id: `res-${Date.now()}-${Math.random().toString(36).slice(2,8)}-${i}`, rank, player1_name: p1, player2_name: p2, team_name: teamName, points: finalPts });
      });
    } else {
      // CSV : colonnes auto-détectées
      const sep = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
      const hasHeader = /rank|rang|joueur|player|equipe|team/i.test(lines[0]);
      const dataLines = hasHeader ? lines.slice(1) : lines;
      dataLines.forEach((line, i) => {
        const cols = line.split(sep).map(s => s.trim().replace(/^["']|["']$/g, ''));
        // Essayer de détecter: rang, joueur1, joueur2, division, points
        let rank = i + 1, p1 = '', p2 = '', div = division, p = 0, team = '';
        if (cols.length >= 4) {
          const maybeRank = parseInt(cols[0]);
          if (!isNaN(maybeRank)) {
            rank = maybeRank; p1 = cols[1]; p2 = cols[2];
            if (cols[3] && DIVS.includes(cols[3].toLowerCase())) div = cols[3].toLowerCase();
            if (cols[4]) p = parseRankingPoints(cols[4]) || pts(rank, cat, totalTeams);
            else p = pts(rank, cat, totalTeams);
          } else {
            p1 = cols[0]; p2 = cols[1];
          }
        } else if (cols.length === 3) {
          p1 = cols[0]; p2 = cols[1]; p = parseRankingPoints(cols[2]) || pts(rank, cat, totalTeams);
        } else if (cols.length === 2) {
          p1 = cols[0]; p2 = cols[1]; p = pts(rank, cat, totalTeams);
        } else {
          p1 = cols[0]; p = pts(rank, cat, totalTeams);
        }
        team = [p1, p2].filter(Boolean).map(n => n.split(' ')[0].toUpperCase()).join('/');
        rows.push({ ...ctxBase, division: div, id: `res-${Date.now()}-${Math.random().toString(36).slice(2,8)}-${i}`, rank, player1_name: p1, player2_name: p2, team_name: team, points: p || pts(rank, cat, totalTeams) });
      });
    }
    setPreview(rows);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, division, mode, totalTeams]);

  // SQL preview
  const sqlRows = preview.map(r =>
    `  ('${r.id}','${r.tournament_id}','${r.tournament_name}','${r.tournament_date}','${r.category}','${r.division}','${r.region}','${r.club_name}',${r.rank},'${r.team_name}','${r.player1_name}','${r.player2_name}',${r.points})`
  ).join(',\n');
  const sql = preview.length
    ? `INSERT INTO tournament_results (id,tournament_id,tournament_name,tournament_date,category,division,region,club_name,rank,team_name,player1_name,player2_name,points)\nVALUES\n${sqlRows}\nON CONFLICT (id) DO UPDATE SET rank=EXCLUDED.rank,points=EXCLUDED.points;`
    : '';

  const doImport = async () => {
    if (!preview.length) return;
    setImporting(true);
    try {
      const r = await onImport(preview);
      setResult(r);
    } catch (e) {
      // Sans ce filet, une exception ici laissait le bouton bloque sur
      // "Import..." indefiniment, sans aucun message d'erreur visible.
      const msg = e instanceof Error ? e.message : String(e);
      setResult({ ok: 0, fail: preview.length, message: msg });
    } finally {
      setImporting(false);
    }
  };

  const copySQL = () => {
    navigator.clipboard.writeText(sql).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  };

  return (
    <div style={{ background:'#0d0d0d',border:'1px solid rgba(74,213,105,0.2)',borderRadius:'14px',padding:'22px',marginTop:'12px',display:'flex',flexDirection:'column',gap:'14px' }}>
      {/* Header */}
      <div style={{ display:'flex',justifyContent:'space-between',alignItems:'center' }}>
        <div style={{ display:'flex',alignItems:'center',gap:'8px' }}>
          <Zap size={15} color="#f59e0b"/>
          <span style={{ color:'white',fontWeight:700,fontSize:'14px' }}>Saisie rapide — {tourn.name}</span>
        </div>
        <button onClick={onClose} style={{ background:'none',border:'none',color:'#555',cursor:'pointer' }}><X size={16}/></button>
      </div>

      {/* Mode tabs */}
      <div style={{ display:'flex',gap:'6px',background:'rgba(255,255,255,0.04)',borderRadius:'10px',padding:'4px' }}>
        {(['quick','csv','sql'] as const).map(m => (
          <button key={m} onClick={() => setMode(m)} style={{
            flex:1, padding:'7px', border:'none', borderRadius:'8px', cursor:'pointer', fontSize:'12px', fontWeight:600,
            background: mode === m ? '#1a1a1a' : 'transparent',
            color: mode === m ? 'white' : '#555',
          }}>
            {m === 'quick' ? '✏️ Saisie rapide' : m === 'csv' ? '📋 Coller CSV' : '🗄️ SQL'}
          </button>
        ))}
      </div>

      {/* Division + Nb équipes */}
      <div style={{ display:'flex',gap:'12px',flexWrap:'wrap',alignItems:'center' }}>
        <div style={{ display:'flex',gap:'8px',flexWrap:'wrap',alignItems:'center' }}>
          <label style={{ ...lbl, margin:0 }}>Division :</label>
          {DIVS.map(d => (
            <button key={d} onClick={() => setDivision(d)} style={{
              padding:'5px 12px', borderRadius:'20px', border:`1px solid ${division===d?DIV_COLORS[d]:'rgba(255,255,255,0.1)'}`,
              background: division===d ? `${DIV_COLORS[d]}18` : 'transparent',
              color: division===d ? DIV_COLORS[d] : '#666', cursor:'pointer', fontSize:'12px', fontWeight:600,
            }}>{DIV_LABELS[d]}</button>
          ))}
        </div>
        <div style={{ display:'flex',gap:'8px',alignItems:'center' }}>
          <label style={{ ...lbl, margin:0 }}>Nb équipes :</label>
          <select value={totalTeams} onChange={e => { setTotalTeams(parseInt(e.target.value)); setText(t => t); }}
            style={{ background:'rgba(255,255,255,0.06)', border:'1px solid rgba(255,255,255,0.12)', borderRadius:'8px', padding:'5px 10px', color:'white', fontSize:'12px' }}>
            {[4,8,12,16,20,24,28,32].map(n => (
              <option key={n} value={n} style={{ background:'#1a1a1a' }}>{n} ({POINTS_BRACKETS[getBracketIndex(n)]})</option>
            ))}
          </select>
          <span style={{ color:'#4ad569', fontSize:'11px' }}>→ {cat} #{1} = {pts(1, cat, totalTeams)}pts</span>
        </div>
      </div>

      {mode !== 'sql' && (
        <div>
          <label style={lbl}>
            {mode === 'quick'
              ? 'Saisie rapide — 1 paire par ligne :'
              : 'Collez un tableau CSV (colonnes: rang, joueur1, joueur2, division, points) :'}
          </label>
          <textarea
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder={mode === 'quick'
              ? '1. Nicolas De Caritat / Valentin Beriot (250)\n2. Ibrahim Dala / Mohammad Peersaib (163)\n3. Mahe Henri / Jean François Henri (138)\n...\n\n— OU sans rang ni points —\nNicolas De Caritat / Valentin Beriot\nIbrahim Dala / Mohammad Peersaib'
              : '1,Nicolas De Caritat,Valentin Beriot,men,25\n2,Ibrahim Dala,Mohammad Peersaib,men,15\n...'}
            rows={9}
            style={{ ...inp, resize:'vertical', fontFamily:'monospace', fontSize:'12px', lineHeight:'1.6' }}
          />
          <div style={{ color:'#555',fontSize:'11px',margin:'6px 0 0',lineHeight:'1.7' }}>
            {mode === 'quick' ? (
              <>
                <span style={{color:'#4ad569'}}>Formats acceptés :</span><br/>
                <code style={{color:'#aaa'}}>1. Joueur1 / Joueur2 (points)</code> — rang + points explicites<br/>
                <code style={{color:'#aaa'}}>1. Joueur1 / Joueur2</code> — rang explicite, points auto-calculés<br/>
                <code style={{color:'#aaa'}}>Joueur1 / Joueur2 (points)</code> — rang auto, points explicites<br/>
                <code style={{color:'#aaa'}}>Joueur1 / Joueur2</code> — rang auto, points auto-calculés
              </>
            ) : 'En-tête optionnel. Séparateurs: virgule, point-virgule, tabulation.'}
          </div>
        </div>
      )}

      {/* SQL output */}
      {mode === 'sql' && (
        <div style={{ display:'flex',flexDirection:'column',gap:'8px' }}>
          {sql ? (
            <>
              <div style={{ display:'flex',justifyContent:'space-between',alignItems:'center' }}>
                <label style={lbl}>SQL généré depuis la saisie rapide :</label>
                <button onClick={copySQL} style={{ ...btn('rgba(255,255,255,0.05)', '#aaa'), border:'1px solid rgba(255,255,255,0.1)', padding:'5px 10px', fontSize:'11px', borderRadius:'7px' }}>
                  {copied ? <><Check size={11}/>Copié !</> : <><Copy size={11}/>Copier</>}
                </button>
              </div>
              <pre style={{ background:'#0a0a0a',border:'1px solid rgba(255,255,255,0.08)',borderRadius:'10px',padding:'14px',fontSize:'11px',color:'#4ad569',overflowX:'auto',margin:0,lineHeight:'1.6',whiteSpace:'pre-wrap',fontFamily:'monospace',maxHeight:'260px',overflowY:'auto' }}>
                {sql}
              </pre>
            </>
          ) : (
            <div style={{ color:'#444',textAlign:'center',padding:'30px',background:'rgba(255,255,255,0.02)',borderRadius:'10px',border:'1px solid rgba(255,255,255,0.05)' }}>
              ← Saisissez d'abord des données dans "Saisie rapide" ou "CSV"
            </div>
          )}
        </div>
      )}

      {/* Aperçu */}
      {preview.length > 0 && mode !== 'sql' && (
        <div>
          <label style={{ ...lbl, color:'#4ad569' }}>Aperçu — {preview.length} paires à importer</label>
          <div style={{ background:'rgba(255,255,255,0.02)',border:'1px solid rgba(255,255,255,0.07)',borderRadius:'10px',overflow:'hidden',maxHeight:'220px',overflowY:'auto' }}>
            <table style={{ width:'100%',borderCollapse:'collapse',fontSize:'12px' }}>
              <thead style={{ position:'sticky',top:0,background:'#141414' }}>
                <tr>
                  {['#','Joueur 1','Joueur 2','Pts'].map(h=>(
                    <th key={h} style={{ padding:'7px 10px',color:'#555',textAlign:h==='#'||h==='Pts'?'center':'left',fontWeight:600,fontSize:'10px',textTransform:'uppercase' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.map((r,i)=>{
                  const m = medal(r.rank??1);
                  return (
                    <tr key={i} style={{ borderTop:'1px solid rgba(255,255,255,0.04)' }}>
                      <td style={{ padding:'6px 10px',textAlign:'center',fontWeight:700,color:m.color }}>{m.icon}</td>
                      <td style={{ padding:'6px 10px',color:'rgba(255,255,255,0.85)' }}>{r.player1_name}</td>
                      <td style={{ padding:'6px 10px',color:'rgba(255,255,255,0.5)' }}>{r.player2_name||'—'}</td>
                      <td style={{ padding:'6px 10px',textAlign:'center',color:'#4ad569',fontWeight:700 }}>+{r.points}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Résultat */}
      {result && (
        <div style={{ background:result.fail===0?'rgba(74,213,105,0.08)':'rgba(239,68,68,0.08)',border:`1px solid ${result.fail===0?'rgba(74,213,105,0.2)':'rgba(239,68,68,0.2)'}`,borderRadius:'10px',padding:'12px 16px',display:'flex',flexDirection:'column',gap:'6px' }}>
          <div style={{ display:'flex',alignItems:'center',gap:'10px' }}>
            {result.fail===0
              ? <><CheckCircle size={16} color="#4ad569"/><span style={{ color:'#4ad569',fontWeight:700 }}>{result.ok} paires importées avec succès !</span></>
              : <><AlertCircle size={16} color="#ef4444"/><span style={{ color:'#ef4444',fontWeight:700 }}>{result.ok} OK · {result.fail} erreurs</span></>
            }
          </div>
          {result.message && (
            <span style={{ color:'#ef4444', fontSize:'12px', fontFamily:'monospace' }}>{result.message}</span>
          )}
        </div>
      )}

      {/* Actions */}
      {mode !== 'sql' && (
        <div style={{ display:'flex',gap:'8px' }}>
          <button onClick={onClose} style={{ ...btn('rgba(255,255,255,0.05)', '#888'), border:'1px solid rgba(255,255,255,0.1)', flex:1, justifyContent:'center' }}>
            {result ? 'Fermer' : 'Annuler'}
          </button>
          {!result && (
            <button onClick={doImport} disabled={importing || preview.length === 0} style={{
              ...btn(preview.length ? '#4ad569' : '#1a1a1a', preview.length ? '#0a0a0a' : '#444'),
              flex:2, justifyContent:'center', opacity:importing?0.7:1,
              cursor:preview.length?'pointer':'not-allowed',
            }}>
              <Upload size={14}/>{importing ? 'Import…' : `Importer ${preview.length} paire${preview.length>1?'s':''}`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  CARTE TOURNOI TERMINÉ
// ─────────────────────────────────────────────────────────────────────────────
function TournamentCard({
  tourn, results, onAdd, onAddSingle, onEdit, onDelete,
}: {
  tourn: TournRow;
  results: TResult[];
  onAdd: (tourn: TournRow) => void;
  onAddSingle: (tourn: TournRow) => void;
  onEdit: (r: TResult, tourn: TournRow) => void;
  onDelete: (id: string, name: string) => void;
}) {
  const [open, setOpen] = useState(true);

  const d = (tourn.date ?? tourn.tournament_date ?? '').toString().slice(0, 10);
  const catColor = CAT_COLORS[tourn.category ?? 'M25'] ?? '#4ad569';

  // Grouper par division
  const byDiv: Record<string, TResult[]> = {};
  for (const r of results) {
    if (!byDiv[r.division]) byDiv[r.division] = [];
    byDiv[r.division].push(r);
    byDiv[r.division].sort((a, b) => a.rank - b.rank);
  }
  const hasResults = results.length > 0;

  return (
    <div style={{ background:'#0d0d0d',border:`1px solid ${hasResults ? 'rgba(255,255,255,0.08)' : 'rgba(245,158,11,0.2)'}`,borderRadius:'14px',marginBottom:'14px',overflow:'hidden' }}>
      {/* Header de la carte */}
      <div
        onClick={() => setOpen(o => !o)}
        style={{ display:'flex',alignItems:'center',gap:'12px',padding:'14px 18px',cursor:'pointer',
          background: hasResults ? 'rgba(255,255,255,0.02)' : 'rgba(245,158,11,0.04)' }}
      >
        {/* Badge catégorie */}
        <span style={{ background:`${catColor}20`,color:catColor,border:`1px solid ${catColor}40`,borderRadius:'6px',padding:'3px 9px',fontSize:'11px',fontWeight:800,letterSpacing:'0.05em',flexShrink:0 }}>
          {tourn.category ?? '—'}
        </span>
        {/* Nom */}
        <div style={{ flex:1,minWidth:0 }}>
          <div style={{ color:'white',fontWeight:700,fontSize:'14px',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap' }}>{tourn.name}</div>
          <div style={{ display:'flex',gap:'12px',marginTop:'2px',flexWrap:'wrap' }}>
            <span style={{ color:'#555',fontSize:'11px',display:'flex',alignItems:'center',gap:'3px' }}>
              <Calendar size={10}/>{fmtDate(d)}
            </span>
            {tourn.region && <span style={{ color:'#555',fontSize:'11px',display:'flex',alignItems:'center',gap:'3px' }}><MapPin size={10}/>{tourn.region}</span>}
            {tourn.club_name && <span style={{ color:'#555',fontSize:'11px',display:'flex',alignItems:'center',gap:'3px' }}><Users size={10}/>{tourn.club_name}</span>}
          </div>
        </div>
        {/* Stats */}
        <div style={{ display:'flex',gap:'8px',alignItems:'center',flexShrink:0 }}>
          {hasResults
            ? <span style={{ background:'rgba(74,213,105,0.1)',color:'#4ad569',borderRadius:'20px',padding:'3px 10px',fontSize:'11px',fontWeight:700 }}>
                ✓ {results.length} paires
              </span>
            : <span style={{ background:'rgba(245,158,11,0.1)',color:'#f59e0b',borderRadius:'20px',padding:'3px 10px',fontSize:'11px',fontWeight:700 }}>
                ⚠ Sans résultats
              </span>
          }
          {open ? <ChevronUp size={14} color="#555"/> : <ChevronDown size={14} color="#555"/>}
        </div>
      </div>

      {/* Corps */}
      {open && (
        <div style={{ padding:'0 18px 18px' }}>
          {/* Boutons actions */}
          <div style={{ display:'flex',gap:'8px',marginBottom:'14px',marginTop:'2px',flexWrap:'wrap' }}>
            <button onClick={() => onAdd(tourn)} style={{
              ...btn('rgba(245,158,11,0.1)','#f59e0b'),
              border:`1px solid rgba(245,158,11,0.25)`, padding:'7px 12px', fontSize:'12px',
            }}>
              <Zap size={12}/>Saisie rapide
            </button>
            <button onClick={() => onAddSingle(tourn)} style={{
              ...btn('rgba(74,213,105,0.08)','#4ad569'),
              border:'1px solid rgba(74,213,105,0.2)', padding:'7px 12px', fontSize:'12px',
            }}>
              <Plus size={12}/>Ajouter une paire
            </button>
          </div>



          {/* Tableau par division */}
          {Object.keys(byDiv).length > 0 ? (
            DIVS.filter(d => byDiv[d]?.length > 0).map(div => (
              <div key={div} style={{ marginBottom:'12px' }}>
                <div style={{ display:'flex',alignItems:'center',gap:'8px',marginBottom:'6px' }}>
                  <span style={{ background:`${DIV_COLORS[div]}18`,color:DIV_COLORS[div],border:`1px solid ${DIV_COLORS[div]}30`,borderRadius:'20px',padding:'2px 10px',fontSize:'11px',fontWeight:700 }}>
                    {DIV_LABELS[div]}
                  </span>
                  <span style={{ color:'#444',fontSize:'11px' }}>{byDiv[div].length} paires</span>
                </div>
                <div style={{ background:'#0a0a0a',borderRadius:'10px',border:'1px solid rgba(255,255,255,0.05)',overflow:'hidden' }}>
                  <table style={{ width:'100%',borderCollapse:'collapse',fontSize:'12px' }}>
                    <thead>
                      <tr style={{ background:'rgba(255,255,255,0.03)' }}>
                        {['#','Équipe','Joueur 1','Joueur 2','Pts',''].map(h => (
                          <th key={h} style={{ padding:'7px 10px',color:'#444',textAlign:h==='#'||h==='Pts'?'center':'left',fontWeight:600,fontSize:'10px',textTransform:'uppercase',whiteSpace:'nowrap' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {byDiv[div].map(r => {
                        const m = medal(r.rank);
                        return (
                          <tr key={r.id} style={{ borderTop:'1px solid rgba(255,255,255,0.04)' }}>
                            <td style={{ padding:'8px 10px',textAlign:'center',fontWeight:700,color:m.color,fontSize:'14px' }}>{m.icon}</td>
                            <td style={{ padding:'8px 10px',color:'#aaa',fontSize:'11px',maxWidth:'120px',overflow:'hidden',textOverflow:'ellipsis' }}>{r.team_name}</td>
                            <td style={{ padding:'8px 10px',color:'rgba(255,255,255,0.85)',fontWeight:500 }}>{r.player1_name}</td>
                            <td style={{ padding:'8px 10px',color:'rgba(255,255,255,0.5)' }}>{r.player2_name || '—'}</td>
                            <td style={{ padding:'8px 10px',textAlign:'center',color:'#4ad569',fontWeight:700 }}>+{r.points}</td>
                            <td style={{ padding:'8px 10px',textAlign:'right' }}>
                              <div style={{ display:'flex',gap:'4px',justifyContent:'flex-end' }}>
                                <button onClick={() => onEdit(r, tourn)} style={{ background:'rgba(255,255,255,0.04)',border:'none',borderRadius:'5px',padding:'4px 7px',cursor:'pointer',color:'#888' }}>
                                  <Pencil size={11}/>
                                </button>
                                <button onClick={() => onDelete(r.id, r.team_name || r.player1_name)} style={{ background:'rgba(239,68,68,0.08)',border:'none',borderRadius:'5px',padding:'4px 7px',cursor:'pointer',color:'#ef4444' }}>
                                  <Trash2 size={11}/>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          ) : (
            <div style={{ textAlign:'center',padding:'24px',color:'#444',background:'rgba(255,255,255,0.02)',borderRadius:'10px',border:'1px solid rgba(255,255,255,0.04)',fontSize:'13px' }}>
              <Award size={24} color="#222" style={{ marginBottom:'8px',display:'block',margin:'0 auto 8px' }}/>
              Aucun résultat saisi — cliquez sur <strong style={{ color:'#f59e0b' }}>Saisie rapide</strong> pour commencer
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  PAGE PRINCIPALE
// ─────────────────────────────────────────────────────────────────────────────
export default function ResultsAdminPage() {
  const [results,      setResults]     = useState<TResult[]>([]);
  const [tournaments,  setTournaments] = useState<TournRow[]>([]);
  const [loading,      setLoading]     = useState(true);
  const [error,        setError]       = useState('');
  const [editing,      setEditing]     = useState<{ row: Partial<TResult>; tourn: TournRow } | null>(null);
  const [quickTourn,   setQuickTourn]  = useState<TournRow | null>(null);
  const [search,       setSearch]      = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'done' | 'missing'>('all');
  const [recalcBusy,   setRecalcBusy]  = useState(false);
  const [recalcMessage,setRecalcMessage] = useState('');
  const [recalcOk,     setRecalcOk]    = useState(false);
  const [rankingDirty, setRankingDirty] = useState(false);

  const markRankingsDirty = useCallback((reason = 'Resultats modifies') => {
    setRankingDirty(true);
    setRecalcOk(false);
    setRecalcMessage(`${reason} - classements a republier.`);
  }, []);

  // ── Chargement ──────────────────────────────────────────────────────────────
  const load = useCallback(async () => {
    setLoading(true); setError('');
    const sb = getSupabaseClient();
    if (isSupabaseConnected() && sb) {
      // ── Timeout de sécurité : 25 secondes max ─────────────────────────────
      // fetchHistoricalAdminResults() pagine sequentiellement (1000 lignes par
      // appel) -- avec 3000+ lignes 2026 desormais, 8s etait trop juste des
      // que la connexion n'etait pas ideale, et se declenchait meme quand
      // l'ecriture (upsert) avait deja reussi.
      let timedOut = false;
      const timeoutId = setTimeout(() => {
        timedOut = true;
        setLoading(false);
        setError('⏱ Chargement trop long — vérifiez la connexion Supabase ou les permissions RLS.');
      }, 25000);

      try {
        const [rd, hd, td] = await Promise.all([
          fetchAllRanged<TResult>(sb, 'tournament_results', q => q.select('*')),
          fetchHistoricalAdminResults(sb).then(data => ({ data, error: null })).catch(error => ({ data: [] as TResult[], error })),
          sb.from('tournaments').select('*').limit(1000),
        ]);
        if (timedOut) return; // le timeout a déjà affiché l'erreur
        clearTimeout(timeoutId);

        if (rd.error && hd.error) {
          setError(`❌ Résultats : ${rd.error.message ?? 'Erreur inconnue'}`);
        } else {
          if (hd.error) console.warn('[Admin Results] historique indisponible:', hd.error);
          setResults(mergeResults((rd.data ?? []) as TResult[], (hd.data ?? []) as TResult[]));
        }

        if (td.error) {
          if (!rd.error) setError(`❌ Tournois : ${td.error.message ?? 'Erreur inconnue'}`); // n'écrase pas l'erreur de results si déjà présente
        } else {
          setTournaments(((td.data ?? []) as TournRow[]).map(tournament => ({
            ...tournament,
            category: normalizeJuniorCategory(tournament.category ?? ''),
            name: normalizeTournamentDisplayName(tournament.name, tournament.club_name),
          })));
        }
      } catch (e: unknown) {
        if (!timedOut) {
          clearTimeout(timeoutId);
          const msg = e instanceof Error ? e.message : String(e);
          setError(`❌ Erreur inattendue : ${msg}`);
        }
      }
    } else {
      setError('⚠ Supabase non connecté — mode lecture seule (données de démonstration)');
      setResults([]);
      setTournaments([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  // ── Sauvegarder une ligne ────────────────────────────────────────────────────
  const saveSingle = async (row: Partial<TResult>): Promise<boolean> => {
    const sb = getSupabaseClient();
    if (!sb) return false;
    const payload = {
      tournament_id:   row.tournament_id   ?? '',
      tournament_name: row.tournament_name ?? '',
      tournament_date: row.tournament_date ?? '',
      category:        row.category        ?? '',
      division:        row.division        ?? 'men',
      region:          row.region          ?? '',
      club_name:       row.club_name       ?? '',
      rank:            row.rank            ?? 1,
      team_name:       row.team_name       ?? '',
      player1_name:    row.player1_name    ?? '',
      player2_name:    row.player2_name    ?? '',
      points:          row.points          ?? 0,
    };
    const isEdit = results.some(r => r.id === row.id);
    let err: { message: string } | null = null;
    const savedId = row.id && !row.id.startsWith('res-') ? row.id : crypto.randomUUID();
    if (isEdit && row._source !== 'historical') {
      ({ error: err } = await sb.from('tournament_results').update(payload).eq('id', row.id!));
    } else {
      ({ error: err } = await sb.from('tournament_results').upsert({ id: savedId, ...payload }, { onConflict: 'id' }));
    }
    if (err) { setError(err.message); return false; }
    const hist = historicalPayload({ id: row._source === 'historical' ? row.id : savedId, _source: row._source, ...payload });
    const { error: histErr } = await sb.from('historical_tournament_results').upsert(hist, { onConflict: 'id' });
    if (histErr) { setError(histErr.message); return false; }
    markRankingsDirty(isEdit ? 'Resultat modifie' : 'Resultat ajoute');
    await load(); return true;
  };

  // ── Import en lot ────────────────────────────────────────────────────────────
  const bulkImport = async (rows: Partial<TResult>[]): Promise<{ ok: number; fail: number; message?: string }> => {
    const sb = getSupabaseClient();
    if (!sb) return { ok: 0, fail: rows.length, message: 'Supabase non connecte.' };
    let ok = 0, fail = 0;
    let message: string | undefined;
    for (let i = 0; i < rows.length; i += 20) {
      const batch = rows.slice(i, i + 20).map(r => ({
        id: (r.id && !r.id.startsWith('res-')) ? r.id : crypto.randomUUID(),
        tournament_id: r.tournament_id ?? '', tournament_name: r.tournament_name ?? '',
        tournament_date: r.tournament_date ?? '', category: r.category ?? '',
        division: r.division ?? 'men', region: r.region ?? '', club_name: r.club_name ?? '',
        rank: r.rank ?? 1, team_name: r.team_name ?? '',
        player1_name: r.player1_name ?? '', player2_name: r.player2_name ?? '',
        points: r.points ?? 0,
      }));
      try {
        const { error: e, timedOut: t1 } = await safeSupabaseQuery(
          () => sb.from('tournament_results').upsert(batch, { onConflict: 'id' }),
          15000,
        );
        const historicalBatch = batch.map(row => historicalPayload(row));
        const { error: histError, timedOut: t2 } = await safeSupabaseQuery(
          () => sb.from('historical_tournament_results').upsert(historicalBatch, { onConflict: 'id' }),
          15000,
        );
        if (t1 || t2) {
          fail += batch.length;
          message = 'Delai depasse (15s) -- verifiez la connexion et reessayez.';
          setError(message);
        } else if (e || histError) {
          fail += batch.length;
          message = (e as { message?: string } | null)?.message ?? (histError as { message?: string } | null)?.message ?? 'Erreur import resultats';
          setError(message);
        } else ok += batch.length;
      } catch (err) {
        // Un rejet non catche ici (ex: reseau) faisait planter tout l'import
        // sans retour au bouton "Importer", qui restait bloque indefiniment.
        // safeSupabaseQuery couvre aussi le cas d'une requete qui ne repond
        // jamais (ni succes ni erreur), qui bloquait le bouton pour de bon.
        fail += batch.length;
        message = err instanceof Error ? err.message : String(err);
        setError(message);
      }
    }
    if (ok > 0) markRankingsDirty(`${ok} resultats importes`);
    try {
      await load();
    } catch {
      // load() a deja son propre timeout interne ; si elle rejette quand
      // meme, ne pas laisser ca invalider un import par ailleurs reussi.
    }
    return { ok, fail, message };
  };


  // ── Suppression ──────────────────────────────────────────────────────────────
  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Supprimer "${name}" ?`)) return;
    const sb = getSupabaseClient();
    if (!sb) return;
    const [legacyDelete, historicalDelete] = await Promise.all([
      sb.from('tournament_results').delete().eq('id', id),
      sb.from('historical_tournament_results').delete().eq('id', id),
    ]);
    const e = legacyDelete.error ?? historicalDelete.error;
    if (e) setError(e.message); else {
      markRankingsDirty('Resultat supprime');
      await load();
    }
  };

  const handlePublishRankings = async () => {
    if (!isSupabaseConnected()) {
      setError('Supabase non connecte: impossible de recalculer les classements officiels.');
      return;
    }
    if (!confirm('Recalculer et publier les classements officiels depuis tous les resultats saisis (du 1er jour du mois M-11 a ce jour) ?')) return;

    setRecalcBusy(true);
    setRecalcOk(false);
    setError('');
    setRecalcMessage('Preparation du recalcul...');
    try {
      const summary = await publishOfficialRankingsFromResults(message => setRecalcMessage(message));
      setRecalcOk(true);
      setRecalcMessage(
        `Classements recalcules: ${summary.totalPlayers} joueurs, ${summary.totalDetails} details, periode ${summary.period.startIso} -> ${summary.period.endIso}.`
      );
      setRankingDirty(false);
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(`Recalcul classements: ${msg}`);
      setRecalcMessage('');
    } finally {
      setRecalcBusy(false);
    }
  };

  // ── Tournois terminés + résultats groupés ────────────────────────────────────
  // Un tournoi est "terminé" si :
  //   1. Son statut Supabase est explicitement 'completed'/'terminé', OU
  //   2. Sa date est passée (< aujourd'hui) selon computeTournamentStatus
  const completedTourns = useMemo(() => tournaments
    .filter(t => {
      if ((t.status ?? '').toString().toLowerCase() === 'cancelled' || isCancelledTournament(t)) return false;
      const d = (t.date ?? t.tournament_date ?? '').toString();
      const autoStat = computeTournamentStatus(d, t.status);
      return autoStat === 'completed';
    })
    .sort((a, b) => {
      const da = (a.date ?? a.tournament_date ?? '').toString();
      const db = (b.date ?? b.tournament_date ?? '').toString();
      return db.localeCompare(da);
    }), [tournaments]);

  const resultsByTourn: Record<string, TResult[]> = useMemo(() => {
    const map: Record<string, TResult[]> = {};
    for (const r of results) {
      if (!map[r.tournament_id]) map[r.tournament_id] = [];
      map[r.tournament_id].push(r);
      if (r._match_key) {
        if (!map[r._match_key]) map[r._match_key] = [];
        map[r._match_key].push(r);
      }
    }
    return map;
  }, [results]);

  const resultsForTournament = useCallback((t: TournRow): TResult[] => {
    const seen = new Set<string>();
    const rows: TResult[] = [];
    for (const key of [t.id, ...tournMatchKeys(t)]) {
      for (const row of resultsByTourn[key] ?? []) {
        const dedupe = `${row.id}|${row.rank}|${row.player1_name}|${row.player2_name}`;
        if (seen.has(dedupe)) continue;
        seen.add(dedupe);
        rows.push(row);
      }
    }
    return rows.sort((a, b) => normalizeDivision(a.division, a.category).localeCompare(normalizeDivision(b.division, b.category)) || a.rank - b.rank);
  }, [resultsByTourn]);

  // Filtrage + recherche
  const filtered = completedTourns.filter(t => {
    const q = search.toLowerCase();
    const matchSearch = !q || t.name.toLowerCase().includes(q) || (t.club_name ?? '').toLowerCase().includes(q);
    const hasRes = resultsForTournament(t).length > 0;
    const matchStatus = filterStatus === 'all' || (filterStatus === 'done' && hasRes) || (filterStatus === 'missing' && !hasRes);
    return matchSearch && matchStatus;
  });

  const totalMissing  = completedTourns.filter(t => resultsForTournament(t).length === 0).length;
  const totalWithRes  = completedTourns.length - totalMissing;
  const pctComplete   = completedTourns.length > 0
    ? Math.round((totalWithRes / completedTourns.length) * 100) : 0;

  return (
    <div>
      {/* ── En-tête ── */}
      <div style={{ display:'flex',alignItems:'flex-start',justifyContent:'space-between',flexWrap:'wrap',gap:'12px',marginBottom:'16px' }}>
        <div>
          <div style={{ display:'flex',alignItems:'center',gap:'10px',marginBottom:'6px' }}>
            <Trophy size={20} color="#4ad569"/>
            <h2 style={{ color:'white',fontWeight:700,margin:0,fontSize:'19px' }}>Résultats des Tournois</h2>
            {isSupabaseConnected()
              ? <span style={{ background:'rgba(74,213,105,0.1)',color:'#4ad569',border:'1px solid rgba(74,213,105,0.2)',borderRadius:'6px',padding:'2px 8px',fontSize:'10px',fontWeight:700 }}>🟢 Supabase</span>
              : <span style={{ background:'rgba(245,158,11,0.1)',color:'#f59e0b',border:'1px solid rgba(245,158,11,0.2)',borderRadius:'6px',padding:'2px 8px',fontSize:'10px',fontWeight:700 }}>🟡 Hors ligne</span>
            }
          </div>
          {/* Barre de progression résultats */}
          <div style={{ display:'flex',gap:'16px',alignItems:'center',flexWrap:'wrap' }}>
            {[
              { label:'Terminés',           value: completedTourns.length, color:'#6b7280' },
              { label:'Avec résultats ✓',   value: totalWithRes,           color:'#4ad569' },
              { label:'Sans résultats ⚠',   value: totalMissing,           color: totalMissing > 0 ? '#f59e0b' : '#555' },
            ].map(s => (
              <div key={s.label} style={{ display:'flex',alignItems:'center',gap:'5px' }}>
                <span style={{ color:s.color, fontWeight:800, fontSize:'16px' }}>{s.value}</span>
                <span style={{ color:'#555', fontSize:'11px' }}>{s.label}</span>
              </div>
            ))}
            {/* Barre progression */}
            <div style={{ display:'flex',alignItems:'center',gap:'6px' }}>
              <div style={{ width:'120px',height:'5px',background:'rgba(255,255,255,0.08)',borderRadius:'3px',overflow:'hidden' }}>
                <div style={{ width:`${pctComplete}%`,height:'100%',background: pctComplete === 100 ? '#4ad569' : '#f59e0b',borderRadius:'3px',transition:'width 0.5s' }}/>
              </div>
              <span style={{ color: pctComplete === 100 ? '#4ad569' : '#f59e0b', fontSize:'11px', fontWeight:700 }}>{pctComplete}%</span>
            </div>
          </div>
        </div>
        <div style={{ display:'flex',alignItems:'center',gap:'8px',flexWrap:'wrap' }}>
          <button onClick={handlePublishRankings} disabled={recalcBusy || !isSupabaseConnected()} style={{
            display:'flex',alignItems:'center',gap:'6px',
            background: rankingDirty ? 'rgba(245,158,11,0.18)' : (recalcBusy ? 'rgba(74,213,105,0.08)' : 'rgba(74,213,105,0.12)'),
            color: rankingDirty ? '#fbbf24' : (recalcBusy ? '#86efac' : '#4ad569'),
            border:`1px solid ${rankingDirty ? 'rgba(245,158,11,0.42)' : 'rgba(74,213,105,0.28)'}`,
            borderRadius:'8px',padding:'8px 12px',
            cursor: recalcBusy ? 'wait' : 'pointer',fontSize:'12px',fontWeight:700,
            boxShadow: rankingDirty ? '0 0 0 1px rgba(245,158,11,0.16), 0 0 22px rgba(245,158,11,0.12)' : 'none',
            opacity: !isSupabaseConnected() ? 0.45 : 1,
          }}>
            <BarChart3 size={13}/>{recalcBusy ? 'Recalcul...' : (rankingDirty ? 'Publier maintenant' : 'Publier classements')}
          </button>
          <button onClick={load} style={{ display:'flex',alignItems:'center',gap:'5px',background:'rgba(255,255,255,0.04)',color:'#888',border:'1px solid rgba(255,255,255,0.08)',borderRadius:'8px',padding:'8px 12px',cursor:'pointer',fontSize:'12px' }}>
            <RefreshCw size={12}/> Actualiser
          </button>
        </div>
      </div>

      {/* ── Erreur ── */}
      {error && (
        <div style={{ background:'rgba(245,158,11,0.06)',color:'#f59e0b',borderRadius:'10px',padding:'10px 14px',marginBottom:'16px',fontSize:'12px',display:'flex',alignItems:'center',gap:'8px',border:'1px solid rgba(245,158,11,0.2)' }}>
          <AlertCircle size={14}/>{error}
        </div>
      )}

      {rankingDirty && !recalcBusy && (
        <div style={{
          background:'rgba(245,158,11,0.08)',
          color:'#fbbf24',
          borderRadius:'10px',padding:'10px 14px',marginBottom:'16px',
          fontSize:'12px',display:'flex',alignItems:'center',gap:'8px',
          border:'1px solid rgba(245,158,11,0.24)',
        }}>
          <AlertCircle size={14}/>
          Resultats modifies - cliquez sur Publier classements pour recalculer les points joueurs.
        </div>
      )}

      {recalcMessage && (
        <div style={{
          background: rankingDirty ? 'rgba(245,158,11,0.08)' : (recalcOk ? 'rgba(74,213,105,0.08)' : 'rgba(59,130,246,0.08)'),
          color: rankingDirty ? '#fbbf24' : (recalcOk ? '#4ad569' : '#60a5fa'),
          borderRadius:'10px',padding:'10px 14px',marginBottom:'16px',
          fontSize:'12px',display:'flex',alignItems:'center',gap:'8px',
          border:`1px solid ${rankingDirty ? 'rgba(245,158,11,0.24)' : (recalcOk ? 'rgba(74,213,105,0.22)' : 'rgba(59,130,246,0.22)')}`,
        }}>
          {recalcBusy ? <RefreshCw size={14} style={{ animation:'spin 1s linear infinite' }}/> : (rankingDirty ? <AlertCircle size={14}/> : <CheckCircle size={14}/>)}
          {recalcMessage}
        </div>
      )}

      {/* ── Barre filtres ── */}
      <div style={{ display:'flex',gap:'8px',marginBottom:'16px',flexWrap:'wrap' }}>
        <div style={{ position:'relative',flex:1,minWidth:'200px' }}>
          <span style={{ position:'absolute',left:'10px',top:'50%',transform:'translateY(-50%)',color:'#444',fontSize:'12px' }}>🔍</span>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Rechercher un tournoi…"
            style={{ ...inp,paddingLeft:'30px' }}/>
        </div>
        {(['all','done','missing'] as const).map(f => (
          <button key={f} onClick={() => setFilterStatus(f)} style={{
            padding:'8px 14px',borderRadius:'8px',border:`1px solid ${filterStatus===f?'rgba(74,213,105,0.3)':'rgba(255,255,255,0.08)'}`,
            background:filterStatus===f?'rgba(74,213,105,0.08)':'transparent',
            color:filterStatus===f?'#4ad569':'#555',cursor:'pointer',fontSize:'12px',fontWeight:600,
          }}>
            {f==='all' ? '📋 Tous' : f==='done' ? '✅ Avec résultats' : '⚠ Sans résultats'}
          </button>
        ))}
      </div>

      {/* ── Contenu ── */}
      {loading ? (
        <div style={{ textAlign:'center',padding:'60px',color:'#444',display:'flex',flexDirection:'column',alignItems:'center',gap:'12px' }}>
          <RefreshCw size={24} style={{ animation:'spin 1s linear infinite' }}/>
          <p style={{ margin:0,fontSize:'13px' }}>Chargement…</p>
        </div>
      ) : completedTourns.length === 0 ? (
        <div style={{ textAlign:'center',padding:'50px',color:'#444',background:'#0d0d0d',borderRadius:'14px',border:'1px solid rgba(255,255,255,0.06)' }}>
          <Trophy size={32} color="#222" style={{ marginBottom:'10px',display:'block',margin:'0 auto 12px' }}/>
          <p style={{ margin:'0 0 8px',fontSize:'14px',color:'#666',fontWeight:600 }}>Aucun tournoi terminé trouvé</p>
          <p style={{ margin:0,fontSize:'12px',color:'#444' }}>Les tournois avec le statut "completed" / "Terminé" apparaîtront ici.</p>
        </div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign:'center',padding:'40px',color:'#555',fontSize:'13px' }}>Aucun tournoi correspond à la recherche.</div>
      ) : (
        filtered.map(t => (
          <TournamentCard
            key={t.id}
            tourn={t}
            results={resultsForTournament(t)}
            onAdd={tourn => setQuickTourn(tourn)}
            onAddSingle={tourn => setEditing({ row: {}, tourn })}
            onEdit={(row, tourn) => setEditing({ row, tourn })}
            onDelete={handleDelete}
          />
        ))
      )}

      {/* ── Modal édition ligne ── */}
      {editing && (
        <RowModal
          row={editing.row}
          tourn={editing.tourn}
          onSave={saveSingle}
          onClose={() => setEditing(null)}
        />
      )}

      {/* ── Panneau saisie rapide ── */}
      {quickTourn && (
        <div style={{ position:'fixed',inset:0,background:'rgba(0,0,0,0.75)',zIndex:200,display:'flex',alignItems:'flex-end',justifyContent:'center',padding:'0' }}>
          <div style={{ background:'#111',borderRadius:'20px 20px 0 0',width:'100%',maxWidth:'700px',maxHeight:'90vh',overflow:'auto',padding:'28px' }}>
            <QuickEntryPanel
              tourn={quickTourn}
              onImport={bulkImport}
              onClose={() => setQuickTourn(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
