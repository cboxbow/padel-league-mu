import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  LockKeyhole,
  LogOut,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserRound,
} from 'lucide-react';
import { CategoryBadge, Layout, StatusBadge } from '@/components/Layout';
import { useRankings, useTournaments, usePlayersDirectory, type SimpleRanking, type TournamentData } from '@/hooks/useData';
import { ROUTE_PATHS } from '@/lib/index';
import { useSeo } from '@/hooks/useSeo';
import { getSupabaseClient, isSupabaseConnected, safeSupabaseQuery } from '@/lib/supabase';

type DivisionKey = 'men' | 'women' | 'junior' | 'mixed';

type RankingWithDivision = SimpleRanking & {
  division: DivisionKey;
};

type PlayerProfile = {
  key: string;
  name: string;
  rankings: RankingWithDivision[];
  bestRank: number;
  bestPoints: number;
  divisions: string[];
  played: number;
};

type PlayerAccountRow = {
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
  license_no?: string | null;
  active?: boolean | null;
};

function errorMessage(error: unknown): string {
  if (!error) return '';
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (typeof error === 'object' && 'message' in error) return String((error as { message?: unknown }).message ?? '');
  return String(error);
}

function isTemporaryVerificationIssue(message: string): boolean {
  return /abort|signal|timeout|failed to fetch|network/i.test(message);
}

type RegistrationDraft = {
  player: string;
  tournament: TournamentData;
  status: string;
  eligibilityDetail: string;
  nextStep: string;
  submitted?: boolean;
  existingStatus?: string;
};

type PairEligibility = {
  label: string;
  tone: string;
  detail: string;
  allowed: boolean;
  playerRank?: number;
  partnerRank?: number;
  pairRankSum?: number;
  playerPoints?: number;
  partnerPoints?: number;
  pairPoints?: number;
};

type PlayerGender = 'M' | 'F' | 'unknown';

const divisionLabels: Record<DivisionKey, string> = {
  men: 'Hommes',
  women: 'Dames',
  junior: 'Junior',
  mixed: 'Mixte',
};

const divisionTone: Record<DivisionKey, string> = {
  men: '#3b82f6',
  women: '#ec4899',
  junior: '#f59e0b',
  mixed: '#8b5cf6',
};

type AccessDivision = 'men' | 'women';

const individualAccessRules: Record<AccessDivision, Partial<Record<string, number>>> = {
  men: { M25: 250, M50: 125, M100: 60 },
  women: { M25: 150, M50: 75, M100: 40 },
};

const pairAccessRules: Record<AccessDivision, Partial<Record<string, number>>> = {
  men: { M25: 600, M50: 300, M100: 150, M250: 50 },
  women: { M25: 350, M50: 175, M100: 100, M250: 40 },
};

function normalizeName(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]+/gi, ' ')
    .trim()
    .toUpperCase();
}

function formatNumber(value: number | undefined) {
  // `|| 0` : Math.ceil(0 - 1e-9) vaut -0, affiche "-0" pendant le chargement.
  return (Math.ceil(Number(value ?? 0) - 1e-9) || 0).toLocaleString('fr-FR').replace(/\u202f/g, ' ');
}

function tournamentDateValue(tournament: TournamentData) {
  const date = Date.parse(tournament.date);
  return Number.isFinite(date) ? date : 0;
}

function humanDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || 'Date a confirmer';
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function tournamentDivision(tournament: TournamentData): DivisionKey | 'all' {
  const value = `${tournament.division} ${tournament.type} ${tournament.name}`.toUpperCase();
  if (value.includes('MIX')) return 'mixed';
  if (value.includes('JUNIOR') || value.includes('U11') || value.includes('U13') || value.includes('U15')) return 'junior';
  if (value.includes('WOMEN') || value.includes('DAMES') || value.includes('FEMME')) return 'women';
  if (value.includes('MEN') || value.includes('HOMMES')) return 'men';
  return 'all';
}

function isUuid(value?: string | null) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value ?? '');
}

function compactKey(value?: string | null) {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

function tournamentRequestKey(tournament: TournamentData) {
  const targetDivision = tournamentDivision(tournament);
  const division = targetDivision === 'all' ? tournament.division : divisionLabels[targetDivision];
  return [
    tournament.date,
    tournament.category,
    division,
    tournament.club_name,
    tournament.name,
  ]
    .map(compactKey)
    .filter(Boolean)
    .join('|');
}

function activeRequestStatus(status?: string | null) {
  const value = (status ?? 'pending').toLowerCase();
  return value === 'pending' || value === 'approved';
}

// Regle MPL : inscriptions fermees des la phase tirage (7 jours avant le
// tournoi), puis le jour du tournoi. Meme regle que le calendrier.
const REGISTRATION_CLOSED_LABEL = 'Inscriptions closes';
const REGISTRATION_NOT_YET_LABEL = 'Ouverture à J-21';

function registrationBlockedLabel(tournament: TournamentData) {
  return tournament.status === 'upcoming' ? REGISTRATION_NOT_YET_LABEL : REGISTRATION_CLOSED_LABEL;
}

function registrationClosedReason(tournament: TournamentData): string | null {
  if (tournament.status === 'upcoming') return 'Inscriptions pas encore ouvertes : ouverture 21 jours avant le tournoi.';
  if (tournament.status === 'draw') return 'Tirage en preparation : les inscriptions ferment 7 jours avant le tournoi.';
  if (tournament.status === 'ongoing') return 'Tournoi en cours : les inscriptions sont fermees.';
  return null;
}

function isRegistrationOpen(tournament: TournamentData) {
  return tournament.status !== 'cancelled' && tournament.status !== 'completed' && !registrationClosedReason(tournament);
}

function shortDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || '-';
  return date.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' });
}

// Lundi de la semaine du tournoi (AAAA-MM-JJ), pour regrouper la liste complete.
function weekStartKey(value: string) {
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

// Statuts d eligibilite individuelle affiches au joueur. Les seuils et les
// exceptions (individualAccessRules / pairAccessRules) sont inchanges : seuls
// les libelles sont harmonises. La validation de la PAIRE reste une etape
// separee (pairEligibilityFor).
const ELIGIBLE = 'Éligible';
const NOT_ELIGIBLE = 'Non éligible';
const INFO_MISSING = 'Informations à compléter';
const VALIDATION_REQUIRED = 'Validation requise';
const NO_PROFILE = 'Profil requis';

function eligibilityFor(profile: PlayerProfile | undefined, tournament: TournamentData) {
  if (!profile) return { label: NO_PROFILE, tone: '#a0a0a0', detail: 'Sélectionne un joueur pour évaluer les conditions d\x27accès.' };

  const targetDivision = tournamentDivision(tournament);
  const hasTargetDivision = targetDivision === 'all' || profile.rankings.some(r => r.division === targetDivision);
  const hasMenRanking = profile.rankings.some(r => r.division === 'men');
  const hasWomenRanking = profile.rankings.some(r => r.division === 'women');
  const bestRankForDivision = profile.rankings
    .filter(r => targetDivision === 'all' || r.division === targetDivision)
    .map(r => r.rank)
    .sort((a, b) => a - b)[0];

  if (tournament.status === 'cancelled') {
    return { label: 'Annulé', tone: '#ef4444', detail: 'Tournoi annulé selon le calendrier officiel MPL.' };
  }

  if (tournament.status === 'completed') {
    return { label: 'Terminé', tone: '#a0a0a0', detail: 'Résultats disponibles s\x27ils sont publiés.' };
  }

  const closed = tournament.status === 'upcoming' ? null : registrationClosedReason(tournament);
  if (closed) {
    return { label: REGISTRATION_CLOSED_LABEL, tone: '#a0a0a0', detail: closed };
  }

  // Epreuves junior (U11/U13/U15) : l age n est pas public. Sans classement
  // junior, l eligibilite ne peut pas etre confirmee (et l epreuve n est pas
  // proposee comme compatible) ; avec un classement junior, la categorie d age
  // reste a confirmer par l admin.
  if (targetDivision === 'junior') {
    return profile.rankings.some(r => r.division === 'junior')
      ? { label: VALIDATION_REQUIRED, tone: '#f59e0b', detail: 'Épreuve junior : la catégorie d\x27âge (U11, U13, U15) sera confirmée par l\x27admin.' }
      : { label: INFO_MISSING, tone: '#a0a0a0', detail: 'Épreuve junior : l\x27âge de ce joueur n\x27est pas connu, l\x27éligibilité junior ne peut pas être confirmée.' };
  }

  if (targetDivision === 'mixed') {
    return { label: ELIGIBLE, tone: '#4ad569', detail: 'Épreuve mixte : la paire (1 homme + 1 dame) sera vérifiée à l\x27étape suivante.' };
  }

  if (targetDivision === 'women' && hasMenRanking && !hasWomenRanking) {
    return { label: NOT_ELIGIBLE, tone: '#ef4444', detail: 'Un joueur de la division Hommes ne peut pas participer en division Dames.' };
  }

  if (!hasTargetDivision) {
    return { label: VALIDATION_REQUIRED, tone: '#f59e0b', detail: 'Joueur classé dans une autre division : validation par l\x27admin requise.' };
  }

  if ((targetDivision === 'men' || targetDivision === 'women') && ['M25', 'M50', 'M100', 'M250'].includes(tournament.category)) {
    const individualLimit = individualAccessRules[targetDivision][tournament.category];
    const pairLimit = pairAccessRules[targetDivision][tournament.category];

    if (individualLimit && bestRankForDivision && bestRankForDivision < individualLimit) {
      return {
        label: NOT_ELIGIBLE,
        tone: '#ef4444',
        detail: `Catégorie réservée aux joueurs classés #${individualLimit} ou au-delà. Rang actuel : #${bestRankForDivision}.`,
      };
    }

    if (individualLimit && bestRankForDivision && bestRankForDivision >= individualLimit) {
      return {
        label: ELIGIBLE,
        tone: '#4ad569',
        detail: `Rang individuel #${bestRankForDivision} valide. La paire devra respecter le cumul minimum #${pairLimit} (contrôle à l'étape suivante).`,
      };
    }

    if (pairLimit && !individualLimit) {
      const partnerNeeded = bestRankForDivision ? Math.max(1, pairLimit - bestRankForDivision) : pairLimit;
      return {
        label: ELIGIBLE,
        tone: '#4ad569',
        detail: bestRankForDivision
          ? `Pas de seuil individuel. Cumul de la paire minimum #${pairLimit} : avec le rang #${bestRankForDivision}, partenaire classé #${partnerNeeded} ou au-delà.`
          : `Pas de seuil individuel. Cumul de la paire minimum #${pairLimit}, contrôlé à l'étape suivante.`,
      };
    }

    return {
      label: INFO_MISSING,
      tone: '#a0a0a0',
      detail: individualLimit
        ? `Rang requis : #${individualLimit} ou au-delà. Rang de ce joueur non disponible dans cette division.`
        : `Contrôle de la paire requis : cumul minimum #${pairLimit}.`,
    };
  }

  if (['M500', 'M1000'].includes(tournament.category)) {
    return {
      label: ELIGIBLE,
      tone: '#4ad569',
      detail: 'Tournoi open, ouvert aux licenciés. Acceptation selon les places disponibles et l\x27ordre de classement.',
    };
  }

  return { label: ELIGIBLE, tone: '#4ad569', detail: 'Inscription possible selon les places disponibles.' };
}

// Droit de PREPARER une demande (inchange : seuls les cas refuses avant le sont
// encore ; l admin valide ensuite).
function canPrepareRegistration(label: string) {
  return ![NOT_ELIGIBLE, 'Terminé', 'Annulé', NO_PROFILE, REGISTRATION_CLOSED_LABEL].includes(label);
}

// Tournois presentes comme « compatibles » avec le joueur affiche.
function isCompatible(label: string) {
  return label === ELIGIBLE || label === VALIDATION_REQUIRED;
}

function rankingForDivision(profile: PlayerProfile | undefined, division: DivisionKey | 'all') {
  if (!profile) return undefined;
  const rows = profile.rankings.filter(ranking => division === 'all' || ranking.division === division);
  return rows.slice().sort((a, b) => a.rank - b.rank || b.points - a.points)[0];
}

function pairKeyForPlayers(playerA: string, playerB: string) {
  return [normalizeName(playerA), normalizeName(playerB)].sort().join('|');
}

function inferredPlayerGender(profile: PlayerProfile | undefined): PlayerGender {
  if (!profile) return 'unknown';
  if (profile.rankings.some(ranking => ranking.division === 'women')) return 'F';
  if (profile.rankings.some(ranking => ranking.division === 'men')) return 'M';
  return 'unknown';
}

function genderLabel(gender: PlayerGender) {
  if (gender === 'M') return 'Homme';
  if (gender === 'F') return 'Dame';
  return 'genre non confirme';
}

function pairEligibilityFor(
  profile: PlayerProfile | undefined,
  partner: PlayerProfile | undefined,
  tournament: TournamentData | undefined,
): PairEligibility {
  if (!profile || !tournament) {
    return { label: 'Profil requis', tone: '#a0a0a0', detail: 'Selectionne ton profil avant de verifier la paire.', allowed: false };
  }
  if (tournament.status === 'cancelled') {
    return { label: 'Tournoi annule', tone: '#ef4444', detail: 'Ce tournoi est annule selon le calendrier officiel MPL.', allowed: false };
  }
  const closed = tournament.status === 'completed' ? 'Tournoi termine : les inscriptions sont fermees.' : registrationClosedReason(tournament);
  if (closed) {
    return { label: registrationBlockedLabel(tournament), tone: '#a0a0a0', detail: closed, allowed: false };
  }
  if (!partner) {
    return { label: 'Partenaire requis', tone: '#f59e0b', detail: 'Choisis ton partenaire pour confirmer l eligibilite de la paire.', allowed: false };
  }

  const targetDivision = tournamentDivision(tournament);
  const category = tournament.category;

  if (targetDivision === 'women' && profile.rankings.some(r => r.division === 'men') && !profile.rankings.some(r => r.division === 'women')) {
    return { label: 'Non eligible', tone: '#ef4444', detail: 'Un joueur Hommes ne peut pas entrer en division Dames.', allowed: false };
  }

  if (targetDivision === 'mixed') {
    const playerGender = inferredPlayerGender(profile);
    const partnerGender = inferredPlayerGender(partner);

    if (playerGender !== 'unknown' && partnerGender !== 'unknown' && playerGender === partnerGender) {
      return {
        label: 'Paire refusee',
        tone: '#ef4444',
        detail: `Un tournoi Mixte exige 1 Homme + 1 Dame. Ici: ${genderLabel(playerGender)} + ${genderLabel(partnerGender)}.`,
        allowed: false,
      };
    }

    if (playerGender === 'unknown' || partnerGender === 'unknown') {
      return {
        label: 'Genre a valider',
        tone: '#f59e0b',
        detail: 'Impossible de confirmer Homme + Dame automatiquement. L admin devra verifier avant acceptation.',
        allowed: true,
      };
    }

    return {
      label: 'Paire mixte OK',
      tone: '#8b5cf6',
      detail: 'Composition valide: 1 Homme + 1 Dame. L admin verifiera les licences et les places.',
      allowed: true,
    };
  }

  if (targetDivision === 'junior') {
    return {
      label: 'Junior a valider',
      tone: '#f59e0b',
      detail: 'Demande possible. L admin confirmera la categorie junior et les licences.',
      allowed: true,
    };
  }

  if (targetDivision !== 'men' && targetDivision !== 'women') {
    return {
      label: 'Demande possible',
      tone: '#4ad569',
      detail: 'Tournoi ouvert. L admin confirmera les informations de la paire.',
      allowed: true,
    };
  }

  if (category === 'M500' || category === 'M1000') {
    return {
      label: 'Open',
      tone: '#4ad569',
      detail: 'Tournoi open: demande possible pour les licencies, sous reserve des places disponibles.',
      allowed: true,
    };
  }

  const pairLimit = pairAccessRules[targetDivision][category];
  const playerRanking = rankingForDivision(profile, targetDivision);
  const partnerRanking = rankingForDivision(partner, targetDivision);
  const playerRank = playerRanking?.rank;
  const partnerRank = partnerRanking?.rank;
  const playerPoints = Number(playerRanking?.points ?? 0);
  const partnerPoints = Number(partnerRanking?.points ?? 0);
  const pairPoints = playerPoints + partnerPoints;

  if (!pairLimit) {
    return {
      label: 'A valider',
      tone: '#f59e0b',
      detail: 'Categorie non standard: l admin verifiera la demande.',
      allowed: true,
      playerRank,
      partnerRank,
      playerPoints,
      partnerPoints,
      pairPoints,
    };
  }

  if (!playerRank || !partnerRank) {
    return {
      label: 'A valider',
      tone: '#f59e0b',
      detail: `Cumul minimum requis: ${pairLimit}. Rang manquant sur un des deux joueurs, validation admin necessaire.`,
      allowed: true,
      playerRank,
      partnerRank,
      playerPoints,
      partnerPoints,
      pairPoints,
    };
  }

  const pairRankSum = playerRank + partnerRank;
  const allowed = pairRankSum >= pairLimit;
  return {
    label: allowed ? 'Paire eligible' : 'Paire hors seuil',
    tone: allowed ? '#4ad569' : '#ef4444',
    detail: allowed
      ? `Cumul paire ${pairRankSum} valide pour le minimum ${pairLimit}.`
      : `Cumul paire ${pairRankSum}. Minimum requis: ${pairLimit}.`,
    allowed,
    playerRank,
    partnerRank,
    pairRankSum,
    playerPoints,
    partnerPoints,
    pairPoints,
  };
}

export default function EspaceJoueur() {
  useSeo({
    title: 'Espace Joueur MPL - Profil, Classements et Inscriptions',
    description: 'Espace joueur Mauritius Padel League: datasheet personnelle, classement Top 10, tournois eligibles et preparation des inscriptions.',
    path: ROUTE_PATHS.PLAYER_SPACE,
  });

  const location = useLocation();

  const men = useRankings('men');
  const women = useRankings('women');
  const junior = useRankings('junior');
  const mixed = useRankings('mixed');
  const { tournaments, loading: tournamentsLoading, source: tournamentSource } = useTournaments();
  const { players: playerDirectory } = usePlayersDirectory();

  const [query, setQuery] = useState('');
  const [divisionFilter, setDivisionFilter] = useState<DivisionKey | 'all'>('all');
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [accountEmail, setAccountEmail] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authLicense, setAuthLicense] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authMessage, setAuthMessage] = useState('');
  const [linkedPlayer, setLinkedPlayer] = useState<PlayerAccountRow | null>(null);
  const [linkMessage, setLinkMessage] = useState('');
  const [magicEmail, setMagicEmail] = useState('');
  const [magicLoading, setMagicLoading] = useState(false);
  const [magicSent, setMagicSent] = useState(false);
  const [magicMessage, setMagicMessage] = useState('');
  const [needsLicenseClaim, setNeedsLicenseClaim] = useState(false);
  const [claimLicense, setClaimLicense] = useState('');
  const [claimLoading, setClaimLoading] = useState(false);
  const [showLegacyAuth, setShowLegacyAuth] = useState(false);
  const [showAllUpcoming, setShowAllUpcoming] = useState(false);
  const [upcomingCategoryFilter, setUpcomingCategoryFilter] = useState('all');
  const [onlyOpenFilter, setOnlyOpenFilter] = useState(true);
  const [onlyEligibleFilter, setOnlyEligibleFilter] = useState(false);
  const [registrationDraft, setRegistrationDraft] = useState<RegistrationDraft | null>(null);
  const [partnerQuery, setPartnerQuery] = useState('');
  const [selectedPartnerKey, setSelectedPartnerKey] = useState('');
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [checkingExistingRequest, setCheckingExistingRequest] = useState(false);

  const loadingRankings = men.loading || women.loading || junior.loading || mixed.loading;
  const liveSource = [men.source, women.source, junior.source, mixed.source, tournamentSource].includes('supabase')
    ? 'supabase'
    : [men.source, women.source, junior.source, mixed.source, tournamentSource].includes('csv')
      ? 'csv'
      : 'local';

  const allRankings = useMemo<RankingWithDivision[]>(() => {
    const pack = (rows: SimpleRanking[], division: DivisionKey) => rows.map(row => ({ ...row, division }));
    return [
      ...pack(men.rankings, 'men'),
      ...pack(women.rankings, 'women'),
      ...pack(junior.rankings, 'junior'),
      ...pack(mixed.rankings, 'mixed'),
    ].filter(row => row.name);
  }, [men.rankings, women.rankings, junior.rankings, mixed.rankings]);

  // Rang provisoire des joueurs sans aucun resultat, aligne sur la formule du
  // classement officiel Excel (RANK.EQ) : un total de 0 point se classe a
  // "nombre de joueurs avec des points + 1", pas "meilleur rang affiche + 1"
  // -- les deux ne coincident pas quand le dernier groupe de joueurs classes
  // est lui-meme en egalite a plusieurs.
  const scoringPlayerCountByDivision = useMemo(() => {
    const count: Record<DivisionKey, number> = { men: 0, women: 0, junior: 0, mixed: 0 };
    for (const ranking of allRankings) {
      count[ranking.division] += 1;
    }
    return count;
  }, [allRankings]);

  const profiles = useMemo<PlayerProfile[]>(() => {
    const grouped = new Map<string, PlayerProfile>();
    for (const ranking of allRankings) {
      const key = normalizeName(ranking.name);
      if (!key) continue;
      const current = grouped.get(key) ?? {
        key,
        name: ranking.name,
        rankings: [],
        bestRank: Number.MAX_SAFE_INTEGER,
        bestPoints: 0,
        divisions: [],
        played: 0,
      };
      current.rankings.push(ranking);
      current.bestRank = Math.min(current.bestRank, ranking.rank || Number.MAX_SAFE_INTEGER);
      current.bestPoints = Math.max(current.bestPoints, Number(ranking.points ?? 0));
      current.played = Math.max(current.played, Number(ranking.tournaments_played ?? 0));
      current.divisions = Array.from(new Set(current.rankings.map(r => divisionLabels[r.division])));
      grouped.set(key, current);
    }

    // Joueurs licencies sans aucun resultat publie : invisibles dans les
    // classements ci-dessus, donc introuvables et non selectionnables pour
    // preparer une inscription. On leur cree un profil "provisoire" avec le
    // rang du dernier joueur de leur division + 1 (0 point, 0 tournoi joue) --
    // suffisant pour les categories d'entree (M25/M50/M100/M250) qui exigent
    // justement un rang faible, et pour se retrouver apres connexion.
    for (const player of playerDirectory) {
      if (player.active === false) continue;
      const fullName = `${player.first_name ?? ''} ${player.last_name ?? ''}`.trim();
      const key = normalizeName(fullName);
      if (!key || grouped.has(key)) continue;

      const division: DivisionKey = player.division === 'women' || player.division === 'junior' || player.division === 'mixed'
        ? player.division
        : player.division === 'men'
          ? 'men'
          : (player.gender ?? '').toUpperCase() === 'F' ? 'women' : 'men';

      const provisionalRank = scoringPlayerCountByDivision[division] + 1;
      grouped.set(key, {
        key,
        name: fullName,
        rankings: [{ name: fullName, rank: provisionalRank, points: 0, tournaments_played: 0, division }],
        bestRank: provisionalRank,
        bestPoints: 0,
        divisions: [divisionLabels[division]],
        played: 0,
      });
    }

    return Array.from(grouped.values())
      .sort((a, b) => a.bestRank - b.bestRank || b.bestPoints - a.bestPoints || a.name.localeCompare(b.name));
  }, [allRankings, playerDirectory, scoringPlayerCountByDivision]);

  const filteredProfiles = useMemo(() => {
    const q = normalizeName(query);
    return profiles
      .filter(profile => divisionFilter === 'all' || profile.rankings.some(r => r.division === divisionFilter))
      .filter(profile => !q || profile.key.includes(q))
      .slice(0, 8);
  }, [profiles, query, divisionFilter]);

  // Cle du profil de classement lie au compte authentifie (email+licence),
  // independante du profil actuellement parcouru via la recherche. Sert a
  // s'assurer qu'on ne prepare jamais une inscription pour un autre joueur
  // que celui reellement connecte.
  const authenticatedProfileKey = useMemo(() => {
    if (!linkedPlayer) return '';
    return normalizeName(`${linkedPlayer.first_name ?? ''} ${linkedPlayer.last_name ?? ''}`.trim());
  }, [linkedPlayer]);

  // Aucun joueur n'est selectionne arbitrairement : profil choisi dans la
  // recherche, sinon celui du compte connecte, sinon aucun (etat vide).
  const selectedProfile = useMemo(() => {
    if (selectedKey) return profiles.find(profile => profile.key === selectedKey);
    if (authenticatedProfileKey) return profiles.find(profile => profile.key === authenticatedProfileKey);
    return undefined;
  }, [profiles, selectedKey, authenticatedProfileKey]);
  const isViewingOwnProfile = !!accountEmail
    && !!authenticatedProfileKey
    && selectedProfile?.key === authenticatedProfileKey;

  // Tournois a venir non annules : base commune de toutes les vues.
  const upcomingPool = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return tournaments
      .filter(t => tournamentDateValue(t) >= today.getTime())
      .filter(t => t.status !== 'cancelled')
      .sort((a, b) => tournamentDateValue(a) - tournamentDateValue(b));
  }, [tournaments]);

  // Inscriptions ouvertes et, si un profil est choisi, accessibles a ce profil.
  const openForYou = useMemo(() => upcomingPool
    .filter(isRegistrationOpen)
    .filter(t => !selectedProfile || isCompatible(eligibilityFor(selectedProfile, t).label)),
  [upcomingPool, selectedProfile]);

  // Tournois de la semaine dont les inscriptions sont deja closes (tirage, en
  // cours), regroupes par tournoi : les tableaux Hommes et Dames d'un meme
  // club, meme jour et meme categorie forment une seule pastille.
  const closedSoonTournaments = useMemo(() => {
    const groups: { key: string; tournament: TournamentData; name: string; divisions: string[] }[] = [];
    for (const t of upcomingPool.filter(item => item.status === 'draw' || item.status === 'ongoing')) {
      const key = `${t.date}|${t.category}|${t.club_name}`;
      const division = /\(Dames\)/i.test(t.name) ? 'D' : /\(Hommes\)/i.test(t.name) ? 'H' : '';
      const existing = groups.find(group => group.key === key);
      if (existing) {
        if (division && !existing.divisions.includes(division)) existing.divisions.push(division);
      } else {
        groups.push({ key, tournament: t, name: t.name.replace(/\s*\((Hommes|Dames)\)\s*$/i, ''), divisions: division ? [division] : [] });
      }
    }
    return groups;
  }, [upcomingPool]);

  const upcomingTournaments = useMemo(() => {
    // Le classement chronologique brut ne montre presque jamais de M500/M1000 :
    // ces paliers sont beaucoup plus rares que M25/M50/M100/M250, qui se jouent
    // chaque semaine sur plusieurs clubs en parallele. On prend donc d'abord le
    // prochain tournoi ouvert de chaque palier, puis on complete jusqu'a 6
    // suggestions (2 par palier au plus) dans l'ordre chronologique.
    const TIERS = ['M25', 'M50', 'M100', 'M250', 'M500', 'M1000'];
    const picked = TIERS
      .map(tier => openForYou.find(t => t.category === tier))
      .filter((t): t is NonNullable<typeof t> => Boolean(t));
    for (const t of openForYou) {
      if (picked.length >= 6) break;
      if (picked.includes(t) || picked.filter(p => p.category === t.category).length >= 2) continue;
      picked.push(t);
    }
    return picked.slice(0, 6).sort((a, b) => tournamentDateValue(a) - tournamentDateValue(b));
  }, [openForYou]);

  // Liste complete, filtrable : categorie, ouverts seulement, eligibles pour le profil.
  const allUpcomingTournaments = useMemo(() => upcomingPool
    .filter(t => upcomingCategoryFilter === 'all' || t.category === upcomingCategoryFilter)
    .filter(t => !onlyOpenFilter || isRegistrationOpen(t))
    .filter(t => !onlyEligibleFilter || !selectedProfile || isCompatible(eligibilityFor(selectedProfile, t).label)),
  [upcomingPool, upcomingCategoryFilter, onlyOpenFilter, onlyEligibleFilter, selectedProfile]);

  const upcomingWeeks = useMemo(() => {
    const weeks: { key: string; items: TournamentData[] }[] = [];
    for (const t of allUpcomingTournaments) {
      const key = weekStartKey(t.date);
      const last = weeks[weeks.length - 1];
      if (last && last.key === key) last.items.push(t);
      else weeks.push({ key, items: [t] });
    }
    return weeks;
  }, [allUpcomingTournaments]);

  const upcomingCategories = useMemo(() => {
    const cats = new Set(upcomingPool.map(t => t.category));
    return Array.from(cats).sort((a, b) => {
      const order = ['M25', 'M50', 'M100', 'M250', 'M500', 'M1000'];
      return order.indexOf(a) - order.indexOf(b);
    });
  }, [upcomingPool]);

  const selectedBestRankings = selectedProfile?.rankings
    .slice()
    .sort((a, b) => a.rank - b.rank || b.points - a.points) ?? [];

  const partnerCandidates = useMemo(() => {
    const q = normalizeName(partnerQuery);
    if (!selectedProfile) return [];
    const targetDivision = registrationDraft ? tournamentDivision(registrationDraft.tournament) : 'all';
    const selectedGender = inferredPlayerGender(selectedProfile);

    return profiles
      .filter(profile => profile.key !== selectedProfile.key)
      .filter(profile => {
        if (targetDivision !== 'mixed' || selectedGender === 'unknown') return true;
        const partnerGender = inferredPlayerGender(profile);
        return partnerGender === 'unknown' || partnerGender !== selectedGender;
      })
      .filter(profile => !q || profile.key.includes(q))
      .slice(0, 7);
  }, [profiles, selectedProfile, partnerQuery, registrationDraft]);

  const selectedPartner = useMemo(
    () => profiles.find(profile => profile.key === selectedPartnerKey),
    [profiles, selectedPartnerKey],
  );

  const draftPairCheck = useMemo(
    () => pairEligibilityFor(selectedProfile, selectedPartner, registrationDraft?.tournament),
    [selectedProfile, selectedPartner, registrationDraft],
  );

  const supabaseReady = isSupabaseConnected();

  useEffect(() => {
    const storedMessage = window.localStorage.getItem('mpl_player_auth_message');
    const storedEmail = window.localStorage.getItem('mpl_player_login_email');
    if (storedMessage) {
      setAuthMessage(storedMessage);
      window.localStorage.removeItem('mpl_player_auth_message');
    }
    if (storedEmail) {
      setAuthEmail(storedEmail);
      window.localStorage.removeItem('mpl_player_login_email');
    }
  }, []);

  // Lien profond depuis le Calendrier ("Inscriptions" -> /joueurs?tournament=ID) :
  // le tournoi vise n'est pas forcement dans l'apercu "1 par palier", on
  // bascule donc sur la liste complete pour qu'il soit visible.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('tournament')) setShowAllUpcoming(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Session Supabase reelle (lien magique) : la restaurer au chargement de
  // la page, et reagir a une connexion etablie apres redirection depuis
  // App.tsx (usePlayerMagicLinkRedirect) ou une restauration de session.
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    let cancelled = false;

    client.auth.getSession().then(({ data }) => {
      if (cancelled || !data.session) return;
      linkAccountFromSession();
    });

    const { data: sub } = client.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      if (event === 'SIGNED_IN' && session) {
        linkAccountFromSession();
      } else if (event === 'SIGNED_OUT') {
        setAccountEmail('');
        setLinkedPlayer(null);
        setNeedsLicenseClaim(false);
      }
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // linkAccountFromSession() peut s'executer avant que les classements
  // (profiles, charges de facon asynchrone depuis Supabase) soient prets -
  // le matching par nom echoue alors silencieusement a ce moment-la. On le
  // retente ici des que profiles se charge, une seule fois par joueur lie.
  const autoSelectedForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!linkedPlayer || !profiles.length) return;
    const license = linkedPlayer.license_no ?? linkedPlayer.email ?? '';
    if (!license || autoSelectedForRef.current === license) return;

    const fullName = `${linkedPlayer.first_name ?? ''} ${linkedPlayer.last_name ?? ''}`.trim();
    const playerKey = normalizeName(fullName);
    const matchingProfile = profiles.find(profile => profile.key === playerKey);
    if (matchingProfile) {
      autoSelectedForRef.current = license;
      setSelectedKey(matchingProfile.key);
      setLinkMessage('Profil joueur verifie.');
    }
  }, [linkedPlayer, profiles]);

  async function verifyPlayerAccess() {
    const email = authEmail.trim();
    const license = authLicense.trim();
    const phone = authPhone.trim();
    const hasPhoneAccess = Boolean(phone);
    const hasEmailLicenseAccess = Boolean(email && license);

    if (!hasPhoneAccess && !hasEmailLicenseAccess) {
      setAuthMessage('Entre ton email + licence, ou ton numero de telephone.');
      return;
    }
    if (!hasPhoneAccess && email && !license) {
      setAuthMessage('Ajoute ton numero de licence MPL avec ton email.');
      return;
    }
    if (!hasPhoneAccess && license && !email) {
      setAuthMessage('Ajoute ton email MPL avec ta licence.');
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setAuthMessage('Verification joueur indisponible pour le moment.');
      return;
    }

    setAuthLoading(true);
    setAuthMessage('');

    const verifyPayload = {
        p_email: hasEmailLicenseAccess ? email : null,
        p_license: hasEmailLicenseAccess ? license : null,
        p_phone: hasPhoneAccess ? phone : null,
    };
    const verifyOnce = async () => {
      const result = await safeSupabaseQuery<unknown>(
        () => client.rpc('verify_player_profile', verifyPayload),
        12000,
      );
      const message = errorMessage(result.error);

      if (!hasPhoneAccess && /verify_player_profile|p_phone|function/i.test(message)) {
        return safeSupabaseQuery<unknown>(
          () => client.rpc('verify_player_profile', {
            p_email: email,
            p_license: license,
          }),
          12000,
        );
      }

      return result;
    };
    const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

    let result = await verifyOnce();
    let verificationError = errorMessage(result.error);

    // Reseau mobile/pooler Supabase parfois lent au premier appel : jusqu'a
    // 2 essais supplementaires, avec une courte pause pour laisser passer
    // un blip transitoire plutot que de re-tenter immediatement.
    let attempts = 1;
    while (!result.data && attempts < 3 && (result.timedOut || isTemporaryVerificationIssue(verificationError))) {
      await wait(600);
      result = await verifyOnce();
      verificationError = errorMessage(result.error);
      attempts += 1;
    }

    setAuthLoading(false);
    if (verificationError) {
      setAuthMessage(
        isTemporaryVerificationIssue(verificationError)
          ? 'Verification temporairement indisponible. Reessaie dans quelques secondes.'
          : `Verification impossible: ${verificationError}`,
      );
      return;
    }

    const rows = Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];
    if (!rows.length) {
      setAuthMessage(hasPhoneAccess ? 'Numero de telephone introuvable.' : 'Email ou numero de licence incorrect.');
      return;
    }

    const player = rows[0] as PlayerAccountRow;
    if (player.active === false) {
      setAuthMessage('Profil trouve, mais la licence est inactive. Contacte l admin MPL.');
      return;
    }

    const verifiedEmail = String(player.email ?? (email || phone)).trim().toLowerCase();
    const fullName = `${player.first_name ?? ''} ${player.last_name ?? ''}`.trim();
    const playerKey = normalizeName(fullName);
    const matchingProfile = profiles.find(profile => profile.key === playerKey);

    setAccountEmail(verifiedEmail);
    setLinkedPlayer(player);
    setLinkMessage(matchingProfile ? 'Profil joueur verifie.' : 'Compte trouve, classement a associer manuellement.');
    if (matchingProfile) setSelectedKey(matchingProfile.key);
    setAuthMessage('Profil MPL connecte.');
  }

  // Associe (ou retrouve) la fiche players liee a la session Supabase active.
  // Appelee au chargement de page (session restauree) et juste apres le
  // clic sur le lien magique (evenement SIGNED_IN).
  async function linkAccountFromSession(license?: string) {
    const client = getSupabaseClient();
    if (!client) return;

    const { data, error } = await client.rpc('link_player_account', { p_license: license ?? null });
    if (error) {
      setMagicMessage(`Association impossible: ${errorMessage(error)}`);
      return;
    }

    const rows = Array.isArray(data) ? data : data ? [data] : [];
    if (!rows.length) {
      setNeedsLicenseClaim(true);
      return;
    }

    const player = rows[0] as PlayerAccountRow;
    if (player.active === false) {
      setMagicMessage('Profil trouve, mais la licence est inactive. Contacte l admin MPL.');
      return;
    }

    const { data: sessionData } = await client.auth.getSession();
    const sessionEmail = String(sessionData.session?.user.email ?? player.email ?? '').trim().toLowerCase();
    const fullName = `${player.first_name ?? ''} ${player.last_name ?? ''}`.trim();
    const playerKey = normalizeName(fullName);
    const matchingProfile = profiles.find(profile => profile.key === playerKey);

    setAccountEmail(sessionEmail);
    setLinkedPlayer(player);
    setLinkMessage(matchingProfile ? 'Profil joueur verifie.' : 'Compte trouve, classement a associer manuellement.');
    if (matchingProfile) setSelectedKey(matchingProfile.key);
    setNeedsLicenseClaim(false);
    setMagicMessage('');
  }

  async function sendMagicLink() {
    const email = magicEmail.trim();
    if (!email) {
      setMagicMessage('Entre ton email pour recevoir le lien de connexion.');
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      setMagicMessage('Connexion indisponible pour le moment.');
      return;
    }
    setMagicLoading(true);
    setMagicMessage('');
    const { error } = await client.auth.signInWithOtp({
      email,
      // Racine du site, SANS route dans le hash : le HashRouter du site
      // utilise deja "#/route" pour naviguer, et un ?code=... colle a un
      // hash de route casse soit la lecture du hash par React Router, soit
      // celle du code par supabase-js. La redirection est geree au niveau
      // de App.tsx (usePlayerMagicLinkRedirect) une fois la session etablie.
      options: { emailRedirectTo: window.location.origin },
    });
    setMagicLoading(false);
    if (error) {
      setMagicMessage(`Envoi impossible: ${errorMessage(error)}`);
      return;
    }
    setMagicSent(true);
    setMagicMessage(`Lien envoye a ${email} - verifie ta boite mail (et les spams).`);
  }

  async function submitClaimLicense() {
    const license = claimLicense.trim();
    if (!license) {
      setMagicMessage('Entre ton numero de licence MPL pour associer ton compte.');
      return;
    }
    setClaimLoading(true);
    await linkAccountFromSession(license);
    setClaimLoading(false);
  }

  async function signOutPlayer() {
    const client = getSupabaseClient();
    if (client) await client.auth.signOut();
    window.localStorage.removeItem('mpl_player_login_pending');
    window.localStorage.removeItem('mpl_player_login_email');
    setAccountEmail('');
    setLinkedPlayer(null);
    setLinkMessage('');
    setMagicEmail('');
    setMagicSent(false);
    setMagicMessage('');
    setNeedsLicenseClaim(false);
    setClaimLicense('');
    setAuthMessage('Session joueur fermee.');
  }

  async function findExistingRegistrationRequest(tournament: TournamentData, partner?: PlayerProfile) {
    const client = getSupabaseClient();
    if (!client || !selectedProfile) return null;

    const key = tournamentRequestKey(tournament);
    if (!key) return null;

    const pair = partner ? pairKeyForPlayers(selectedProfile.name, partner.name) : '';
    const email = accountEmail.trim().toLowerCase();

    // player_registration_requests revokes SELECT from anon by design (players
    // must not browse each other's pending requests). This RPC returns only
    // rows matching the caller's own email/player key/pair key for this
    // tournament, so the existence check works without exposing the queue.
    const { data, error } = await client.rpc('check_existing_registration_request', {
      p_tournament_key: key,
      p_player_email: email || null,
      p_player_key: selectedProfile.key || null,
      p_pair_key: pair || null,
    });

    if (error || !data) return null;
    const rows = data as Array<{
      status?: string | null;
      pair_key?: string | null;
      player1_email?: string | null;
      player1_key?: string | null;
    }>;

    return rows.find(request => {
      if (!activeRequestStatus(request.status)) return false;
      const sameEmail = email && String(request.player1_email ?? '').trim().toLowerCase() === email;
      const sameProfile = request.player1_key === selectedProfile.key;
      const samePair = pair && request.pair_key === pair;
      return Boolean(sameEmail || sameProfile || samePair);
    }) ?? null;
  }

  async function prepareRegistration(tournament: TournamentData, label: string) {
    if (!accountEmail) {
      setAuthMessage('Connecte ton email joueur avant de preparer une inscription.');
      return;
    }
    if (!selectedProfile) {
      setAuthMessage('Selectionne ton profil joueur avant de preparer une inscription.');
      return;
    }
    if (!isViewingOwnProfile) {
      setAuthMessage(`Tu consultes le classement de ${selectedProfile.name}, pas ton propre profil. Recherche ton nom pour preparer ta propre inscription.`);
      return;
    }
    if (tournament.status === 'upcoming') {
      setAuthMessage('Inscriptions pas encore ouvertes : ouverture 21 jours avant le tournoi.');
      return;
    }
    if (!canPrepareRegistration(label)) {
      setAuthMessage('Ce tournoi n est pas disponible pour ce profil.');
      return;
    }

    const eligibility = eligibilityFor(selectedProfile, tournament);
    const partnerNote = 'Prochaine etape: choisis ton partenaire pour valider la paire.';
    setSelectedPartnerKey('');
    setPartnerQuery('');
    const nextDraft: RegistrationDraft = {
      player: selectedProfile.name,
      tournament,
      status: label,
      eligibilityDetail: eligibility.detail,
      nextStep: partnerNote,
    };
    setRegistrationDraft(nextDraft);
    setAuthMessage(`Pre-inscription preparee pour ${selectedProfile.name} - ${tournament.name}.${partnerNote}`);

    setCheckingExistingRequest(true);
    const existing = await findExistingRegistrationRequest(tournament);
    setCheckingExistingRequest(false);
    if (existing) {
      const status = (existing.status ?? 'pending').toLowerCase();
      const isApproved = status === 'approved';
      setRegistrationDraft({
        ...nextDraft,
        submitted: true,
        existingStatus: status,
        status: isApproved ? 'Deja inscrit' : 'Demande deja envoyee',
        nextStep: isApproved
          ? 'Tu es deja inscrit sur ce tournoi. Une nouvelle demande n est pas necessaire.'
          : 'Une demande est deja en attente pour ce tournoi. L admin MPL peut la traiter dans Inscriptions.',
      });
      setAuthMessage(isApproved ? 'Deja inscrit sur ce tournoi.' : 'Demande deja envoyee pour ce tournoi.');
    }
  }

  async function submitRegistrationRequest() {
    if (!registrationDraft || !selectedProfile || !selectedPartner) {
      setAuthMessage('Choisis un tournoi et un partenaire avant d envoyer la demande.');
      return;
    }
    if (!isViewingOwnProfile) {
      setAuthMessage(`Tu consultes le classement de ${selectedProfile.name}, pas ton propre profil. Recherche ton nom pour preparer ta propre inscription.`);
      return;
    }
    if (!draftPairCheck.allowed) {
      setAuthMessage(draftPairCheck.detail);
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setAuthMessage('Envoi impossible: Supabase indisponible.');
      return;
    }

    const targetDivision = tournamentDivision(registrationDraft.tournament);
    const requestDivision = targetDivision === 'all'
      ? registrationDraft.tournament.division
      : divisionLabels[targetDivision];
    const playerRanking = rankingForDivision(selectedProfile, targetDivision);
    const partnerRanking = rankingForDivision(selectedPartner, targetDivision);

    setSubmittingRequest(true);
    const existing = await findExistingRegistrationRequest(registrationDraft.tournament, selectedPartner);
    if (existing) {
      const status = (existing.status ?? 'pending').toLowerCase();
      const isApproved = status === 'approved';
      setSubmittingRequest(false);
      setRegistrationDraft(prev => prev ? {
        ...prev,
        submitted: true,
        existingStatus: status,
        status: isApproved ? 'Deja inscrit' : 'Demande deja envoyee',
        nextStep: isApproved
          ? 'Tu es deja inscrit sur ce tournoi. Une nouvelle demande n est pas necessaire.'
          : 'Une demande active existe deja pour ce tournoi. Attends la validation admin.',
      } : prev);
      setAuthMessage(isApproved ? 'Deja inscrit sur ce tournoi.' : 'Demande deja envoyee pour ce tournoi.');
      return;
    }

    const { error } = await client.from('player_registration_requests').insert({
      tournament_id: isUuid(registrationDraft.tournament.id) ? registrationDraft.tournament.id : null,
      tournament_key: tournamentRequestKey(registrationDraft.tournament),
      tournament_name: registrationDraft.tournament.name,
      tournament_date: registrationDraft.tournament.date || null,
      category: registrationDraft.tournament.category,
      division: requestDivision,
      region: registrationDraft.tournament.region,
      club_name: registrationDraft.tournament.club_name,
      player1_name: selectedProfile.name,
      player1_key: selectedProfile.key,
      player1_email: accountEmail,
      player1_license: linkedPlayer?.license_no ?? null,
      player1_rank: playerRanking?.rank ?? null,
      player1_points: playerRanking?.points ?? null,
      player2_name: selectedPartner.name,
      player2_key: selectedPartner.key,
      player2_rank: partnerRanking?.rank ?? null,
      player2_points: partnerRanking?.points ?? null,
      pair_rank_sum: draftPairCheck.pairRankSum ?? null,
      eligibility_label: draftPairCheck.label,
      eligibility_detail: draftPairCheck.detail,
      pair_key: pairKeyForPlayers(selectedProfile.name, selectedPartner.name),
      status: 'pending',
    });
    setSubmittingRequest(false);

    if (error) {
      const message = error.code === '23505'
        ? 'Cette paire a deja une demande pour ce tournoi.'
        : `Envoi impossible: ${error.message}`;
      setAuthMessage(message);
      return;
    }

    setRegistrationDraft(prev => prev ? { ...prev, submitted: true, status: 'Envoyee a l admin', nextStep: 'Demande recue. L admin peut maintenant la valider dans Inscriptions.' } : prev);
    setAuthMessage('Demande envoyee a l admin MPL.');
  }

  function renderRegistrationButton(tournament: TournamentData, label: string, compact = false) {
    return (
      <button
        type="button"
        className={`registration-button${compact ? ' compact' : ''}`}
        disabled={!accountEmail || !isViewingOwnProfile || tournament.status === 'upcoming' || !canPrepareRegistration(label) || checkingExistingRequest}
        title={tournament.status === 'upcoming' ? registrationClosedReason(tournament) ?? undefined : undefined}
        onClick={() => prepareRegistration(tournament, label)}
      >
        {!accountEmail
          ? 'Connexion requise'
          : !isViewingOwnProfile
            ? 'Réservé au joueur connecté'
          : checkingExistingRequest
            ? 'Contrôle…'
          : tournament.status === 'upcoming' && canPrepareRegistration(label)
            ? REGISTRATION_NOT_YET_LABEL
          : canPrepareRegistration(label)
            ? "Préparer l'inscription"
            : label === REGISTRATION_CLOSED_LABEL
              ? REGISTRATION_CLOSED_LABEL
              : 'Non disponible'}
      </button>
    );
  }

  return (
    <Layout>
      <section className="player-space">
        <div className="player-hero">
          <div className="hero-copy">
            <div className="eyebrow"><Sparkles size={14} /> Espace joueurs MPL</div>
            <h1>Joueurs</h1>
            <p>Consulte le profil public d'un joueur : classement Top 10, divisions et tournois compatibles. Connecte-toi pour gérer ton propre profil et tes inscriptions.</p>
            <div className="hero-flow">
              <span><i /> Profil</span>
              <span><i /> Top 10</span>
              <span><i /> Éligibilité</span>
              <span><i /> Inscription</span>
            </div>
          </div>
          <div className="hero-metrics">
            <div>
              <span className="source-pill source-supabase">Joueurs</span>
              <strong>{loadingRankings ? '…' : formatNumber(profiles.length)}</strong>
              <small>{loadingRankings ? 'chargement…' : 'joueurs référencés'}</small>
            </div>
            <div>
              <span className="source-pill source-supabase">Classement</span>
              <strong>Top 10</strong>
              <small>meilleurs résultats sur 12 mois</small>
            </div>
          </div>
        </div>

        <div className="player-panel search-panel">
          <div className="search-box">
            <Search size={18} />
            <input
              value={query}
              onChange={event => {
                setQuery(event.target.value);
                setSelectedKey('');
              }}
              placeholder="Rechercher un joueur..."
              aria-label="Rechercher un joueur"
            />
          </div>
          {query.trim() && (
            <div className="search-results" style={{ gridColumn: '1 / -1' }}>
              {filteredProfiles.length ? filteredProfiles.map(profile => (
                <button
                  key={profile.key}
                  type="button"
                  className={selectedProfile?.key === profile.key ? 'active' : ''}
                  onClick={() => setSelectedKey(profile.key)}
                >
                  <strong>{profile.name}</strong>
                  <span>#{profile.bestRank} - {formatNumber(profile.bestPoints)} pts</span>
                </button>
              )) : (
                <div className="search-empty">Aucun joueur trouvé pour « {query.trim()} ».</div>
              )}
            </div>
          )}
          <div className="division-tabs">
            {(['all', 'men', 'women', 'junior', 'mixed'] as const).map(key => (
              <button
                key={key}
                type="button"
                className={divisionFilter === key ? 'active' : ''}
                onClick={() => {
                  setDivisionFilter(key);
                  setSelectedKey('');
                }}
              >
                {key === 'all' ? 'Tous' : divisionLabels[key]}
              </button>
            ))}
          </div>
        </div>

        <div className="player-panel account-panel">
          <div className="account-copy">
            <div className="section-title">
              <LockKeyhole size={18} />
              <span>Acces joueur</span>
            </div>
            <h2>{accountEmail ? 'Profil MPL connecte' : 'Connecte ton profil MPL'}</h2>
            <p>
              {accountEmail
                ? 'Verifie ton profil avec ton email et ta licence, ou directement avec ton numero de telephone.'
                : 'Recois un lien de connexion par email - un clic et tu es connecte, sans mot de passe.'}
            </p>
            <div className="account-steps">
              <span className={accountEmail ? 'done' : ''}>Acces controle</span>
              <span className={linkedPlayer?.license_no ? 'done' : ''}>Licence verifiee</span>
              <span className={linkedPlayer ? 'done' : ''}>Profil associe</span>
              <span className={accountEmail ? 'current' : ''}>Inscription guidee</span>
            </div>
          </div>

          <div className="account-box">
            {accountEmail ? (
              <>
                <span className="account-status">Connecte</span>
                <strong>{accountEmail}</strong>
                <small>
                  Profil actif: {linkedPlayer ? `${linkedPlayer.first_name ?? ''} ${linkedPlayer.last_name ?? ''}`.trim() : 'selection a faire'}
                  {linkedPlayer?.license_no ? ` - licence ${linkedPlayer.license_no}` : ''}
                </small>
                {!isViewingOwnProfile && selectedProfile && (
                  <small style={{ color: '#f59e0b' }}>
                    Tu consultes le classement de {selectedProfile.name} — les inscriptions restent liees a ton propre profil.
                  </small>
                )}
                {linkMessage && <small>{linkMessage}</small>}
                <button type="button" className="account-button secondary" onClick={signOutPlayer}>
                  <LogOut size={16} /> Se deconnecter
                </button>
              </>
            ) : needsLicenseClaim ? (
              <>
                <span className="account-status">Boite mail verifiee</span>
                <small>
                  Aucun profil MPL n est encore associe a cet email. Entre ton numero de licence pour l associer.
                </small>
                <div className="email-input">
                  <input
                    id="player-claim-license"
                    value={claimLicense}
                    onChange={event => setClaimLicense(event.target.value)}
                    placeholder="Numero de licence (ex: MPL0000223)"
                  />
                </div>
                <button
                  type="button"
                  className="account-button"
                  onClick={submitClaimLicense}
                  disabled={claimLoading}
                >
                  {claimLoading ? 'Association...' : 'Associer mon profil'}
                </button>
                <button type="button" className="account-button secondary" onClick={signOutPlayer}>
                  Annuler
                </button>
              </>
            ) : (
              <>
                <span className={`account-status ${supabaseReady ? '' : 'offline'}`}>
                  {supabaseReady ? 'Acces securise' : 'Connexion indisponible'}
                </span>

                {magicSent ? (
                  <>
                    <small>
                      Lien envoye a <strong>{magicEmail.trim()}</strong>. Ouvre ta boite mail (et les spams) et clique dessus pour te connecter.
                    </small>
                    <button
                      type="button"
                      className="account-button secondary"
                      onClick={() => { setMagicSent(false); setMagicMessage(''); }}
                    >
                      Changer d email
                    </button>
                  </>
                ) : (
                  <>
                    <div className="email-input">
                      <input
                        id="player-magic-email"
                        value={magicEmail}
                        onChange={event => setMagicEmail(event.target.value)}
                        placeholder="Ton email MPL"
                        type="email"
                      />
                    </div>
                    <button
                      type="button"
                      className="account-button"
                      onClick={sendMagicLink}
                      disabled={magicLoading || !supabaseReady}
                    >
                      <Send size={16} /> {magicLoading ? 'Envoi...' : 'Recevoir mon lien de connexion'}
                    </button>
                  </>
                )}

                <button
                  type="button"
                  className="account-button secondary"
                  onClick={() => setShowLegacyAuth(show => !show)}
                >
                  {showLegacyAuth ? 'Masquer l autre methode' : 'Autre methode de connexion'}
                </button>

                {showLegacyAuth && (
                  <>
                    <div className="email-input">
                      <input
                        id="player-email"
                        value={authEmail}
                        onChange={event => setAuthEmail(event.target.value)}
                        placeholder="Email MPL"
                        type="email"
                      />
                    </div>
                    <div className="email-input">
                      <input
                        id="player-license"
                        value={authLicense}
                        onChange={event => setAuthLicense(event.target.value)}
                        placeholder="Numero de licence"
                        inputMode="numeric"
                      />
                    </div>
                    <div className="email-input">
                      <input
                        id="player-phone"
                        value={authPhone}
                        onChange={event => setAuthPhone(event.target.value)}
                        placeholder="Ou numero de telephone"
                        inputMode="tel"
                        type="tel"
                      />
                    </div>
                    <button
                      type="button"
                      className="account-button"
                      onClick={verifyPlayerAccess}
                      disabled={authLoading || !supabaseReady}
                    >
                      {authLoading ? 'Verification...' : 'Acceder a mon profil'}
                    </button>
                  </>
                )}
              </>
            )}
            {authMessage && <p className="auth-message">{authMessage}</p>}
            {magicMessage && <p className="auth-message">{magicMessage}</p>}
          </div>
        </div>

        {registrationDraft && (
          <div className="player-panel draft-panel">
            <div className="draft-head">
              <div>
                <span className={`source-pill ${registrationDraft.submitted ? 'source-supabase' : 'source-csv'}`}>
                  {registrationDraft.existingStatus === 'approved'
                    ? 'Deja inscrit'
                    : registrationDraft.submitted
                      ? 'Demande envoyee'
                      : checkingExistingRequest
                        ? 'Controle en cours'
                        : 'Demande en preparation'}
                </span>
                <h3>{registrationDraft.tournament.name}</h3>
                <p>{registrationDraft.player} - {registrationDraft.status}</p>
                <small>{registrationDraft.eligibilityDetail}</small>
              </div>
              <button type="button" className="registration-button secondary" onClick={() => setRegistrationDraft(null)}>
                Modifier le choix
              </button>
            </div>
            {registrationDraft.submitted ? (
              <div className="pair-check success">
                <CheckCircle2 size={16} />
                <span>{registrationDraft.nextStep}</span>
              </div>
            ) : (
              <div className="draft-workflow">
                <div className="partner-picker">
                  <label>Partenaire</label>
                  <div className="search-box compact">
                    <Search size={16} />
                    <input
                      value={partnerQuery}
                      onChange={event => {
                        setPartnerQuery(event.target.value);
                        setSelectedPartnerKey('');
                      }}
                      placeholder="Rechercher le partenaire..."
                    />
                  </div>
                  <div className="partner-results">
                    {partnerCandidates.map(partner => (
                      <button
                        key={partner.key}
                        type="button"
                        className={selectedPartnerKey === partner.key ? 'active' : ''}
                        onClick={() => {
                          setSelectedPartnerKey(partner.key);
                          setPartnerQuery(partner.name);
                        }}
                      >
                        <strong>{partner.name}</strong>
                        <span>#{partner.bestRank} - {formatNumber(partner.bestPoints)} pts</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pair-submit">
                  <div className="pair-check" style={{ borderColor: `${draftPairCheck.tone}55`, color: draftPairCheck.tone }}>
                    <CheckCircle2 size={16} />
                    <div>
                      <strong>{draftPairCheck.label}</strong>
                      <span>{draftPairCheck.detail}</span>
                    </div>
                  </div>
                  {selectedPartner && (
                    <div className="pair-summary">
                      <span>{selectedProfile?.name}</span>
                      <b>+</b>
                      <span>{selectedPartner.name}</span>
                    </div>
                  )}
                  <button
                    type="button"
                    className="registration-button send"
                    disabled={!draftPairCheck.allowed || submittingRequest || checkingExistingRequest}
                    onClick={submitRegistrationRequest}
                  >
                    <Send size={15} />
                    {checkingExistingRequest ? 'Controle...' : submittingRequest ? 'Envoi...' : 'Envoyer a l admin'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {!selectedProfile && !loadingRankings && (
          <div className="player-panel empty-selection" role="status">
            <Search size={20} />
            <div>
              <strong>Recherche et sélectionne un joueur pour consulter son profil.</strong>
              <span>Tape un nom dans la recherche ci-dessus{accountEmail ? '' : ', ou connecte-toi pour afficher ton propre profil'}.</span>
            </div>
          </div>
        )}

        <div className="player-grid player-grid-summary">
          <div className="player-panel player-summary-card">
            <div className="section-title">
              <UserRound size={18} />
              <span>Parcours MPL</span>
            </div>
            {loadingRankings ? (
              <p className="muted">Chargement du profil...</p>
            ) : selectedProfile ? (
              <>
                <div className="summary-player">
                  <span className="summary-rank">#{selectedProfile.bestRank}</span>
                  <div>
                    <strong>{selectedProfile.name}</strong>
                    <small>{selectedProfile.divisions.join(' / ')}</small>
                  </div>
                </div>
                <div className="summary-status">
                  {isViewingOwnProfile ? (
                    <>
                      <span><i /> Compte connecté</span>
                      <span><i /> {linkedPlayer?.license_no ? 'Licence vérifiée' : 'Licence à vérifier'}</span>
                    </>
                  ) : (
                    <span><i /> Profil public consulté</span>
                  )}
                  <span><i /> {selectedProfile.played ? `${selectedProfile.played} tournoi${selectedProfile.played > 1 ? 's' : ''} joué${selectedProfile.played > 1 ? 's' : ''} sur 12 mois` : 'Aucun tournoi publié sur 12 mois'}</span>
                </div>
                <div className="summary-divisions">
                  {selectedProfile.rankings.map(ranking => (
                    <span key={`${ranking.division}-${ranking.rank}`} style={{ borderColor: `${divisionTone[ranking.division]}55`, color: divisionTone[ranking.division] }}>
                      {divisionLabels[ranking.division]} #{ranking.rank}
                    </span>
                  ))}
                </div>
                {/* HashRouter : un href="#ancre" changerait de route ; on fait defiler la page a la place. */}
                <a
                  className="summary-action"
                  href="#tournois-eligibles"
                  onClick={(event) => {
                    event.preventDefault();
                    document.getElementById('tournois-eligibles')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                >
                  {isViewingOwnProfile ? 'Voir mes tournois compatibles' : 'Voir les tournois compatibles avec ce joueur'} <ArrowRight size={15} />
                </a>
                <p className="summary-help">
                  {isViewingOwnProfile ? 'Ce profil est associé à ton compte.' : 'Pour consulter un autre joueur, utilise la recherche en haut de page.'}
                </p>
              </>
            ) : (
              <p className="muted">Recherche et sélectionne un joueur pour consulter son profil.</p>
            )}
          </div>

          <div className="player-panel profile-card">
            {selectedProfile ? (
              <>
                <div className="profile-head">
                  <div>
                    <span className="eyebrow compact">{isViewingOwnProfile ? 'Mon profil' : 'Profil public'}</span>
                    <h2>{selectedProfile.name}</h2>
                    <p>{selectedProfile.divisions.join(' / ')}</p>
                  </div>
                  <Link className="outline-link" to={ROUTE_PATHS.RANKINGS}>
                    Voir classement <ArrowRight size={15} />
                  </Link>
                </div>

                <div className="stat-grid">
                  <div><b>#{selectedProfile.bestRank}</b><span>Meilleur rang</span></div>
                  <div><b>{formatNumber(selectedProfile.bestPoints)}</b><span>Points Top 10</span></div>
                  <div><b>{selectedProfile.rankings.length}</b><span>Divisions classées</span></div>
                  <div><b>{selectedProfile.played || 0}</b><span>Tournois joués (12 mois)</span></div>
                </div>

                <div className="ranking-strip">
                  {selectedBestRankings.map(ranking => (
                    <div key={`${ranking.division}-${ranking.rank}-${ranking.name}`} style={{ borderColor: `${divisionTone[ranking.division]}55` }}>
                      <span style={{ color: divisionTone[ranking.division] }}>{divisionLabels[ranking.division]}</span>
                      <strong>#{ranking.rank}</strong>
                      <b>{formatNumber(ranking.points)} pts</b>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="muted">Recherche et sélectionne un joueur pour consulter son profil.</p>
            )}
          </div>
        </div>

        <div id="tournois-eligibles" className="player-panel registration-panel">
          <div className="section-title split">
            <span><CalendarCheck size={18} /> Tournois à venir et éligibilité</span>
            <small title="Un tableau = une épreuve (ex. M100 Hommes) ; un même tournoi peut compter plusieurs tableaux. Les tableaux à venir incluent ceux en phase de tirage.">
              {tournamentsLoading
                ? 'Chargement…'
                : `${openForYou.length} tableau${openForYou.length > 1 ? 'x' : ''} ouvert${openForYou.length > 1 ? 's' : ''}${selectedProfile ? (isViewingOwnProfile ? ' compatibles avec ton profil' : ' compatibles avec ce joueur') : ' aux inscriptions (de J-21 à J-8)'} · ${upcomingPool.length} tableaux à venir`}
            </small>
          </div>
          <div className="registration-intro">
            <span><i /> M500 et M1000 : ouverts aux licenciés</span>
            <span><i /> M25, M50, M100, M250 : seuils de classement MPL</span>
            <span><i /> Éligibilité individuelle ici, validation de la paire à l'étape suivante</span>
          </div>
          <div className="upcoming-toggle">
            <button
              type="button"
              className={`upcoming-toggle-btn ${!showAllUpcoming ? 'active' : ''}`}
              onClick={() => setShowAllUpcoming(false)}
            >
              {selectedProfile ? (isViewingOwnProfile ? 'Ouverts pour toi' : 'Ouverts pour ce joueur') : 'Demandes possibles'}
            </button>
            <button
              type="button"
              className={`upcoming-toggle-btn ${showAllUpcoming ? 'active' : ''}`}
              onClick={() => setShowAllUpcoming(true)}
            >
              Voir tous les tournois à venir
            </button>
            {showAllUpcoming && (
              <>
                <select
                  className="upcoming-category-select"
                  value={upcomingCategoryFilter}
                  onChange={event => setUpcomingCategoryFilter(event.target.value)}
                >
                  <option value="all">Toutes catégories</option>
                  {upcomingCategories.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className={`upcoming-filter-chip ${onlyOpenFilter ? 'active' : ''}`}
                  aria-pressed={onlyOpenFilter}
                  onClick={() => setOnlyOpenFilter(value => !value)}
                >
                  Ouverts seulement
                </button>
                <button
                  type="button"
                  className={`upcoming-filter-chip ${onlyEligibleFilter && selectedProfile ? 'active' : ''}`}
                  aria-pressed={onlyEligibleFilter && !!selectedProfile}
                  disabled={!selectedProfile}
                  title={selectedProfile ? undefined : 'Sélectionne un joueur pour filtrer selon son éligibilité'}
                  onClick={() => setOnlyEligibleFilter(value => !value)}
                >
                  {isViewingOwnProfile ? 'Compatibles avec mon profil' : 'Compatibles avec ce joueur'}
                </button>
              </>
            )}
          </div>

          {!showAllUpcoming && closedSoonTournaments.length > 0 && (
            <div className="closed-strip">
              <span className="closed-strip-title"><LockKeyhole size={14} /> Cette semaine : inscriptions closes</span>
              <div className="closed-chips">
                {closedSoonTournaments.map(({ key, tournament, name, divisions }) => (
                  <span key={key} className="closed-chip" title={registrationClosedReason(tournament) ?? undefined}>
                    <b>{tournament.category}</b>
                    <span>{name}{divisions.length ? ` (${divisions.sort().reverse().join(' + ')})` : ''}</span>
                    <em>{shortDate(tournament.date)} · {tournament.status === 'ongoing' ? 'En cours' : 'Tirage'}</em>
                  </span>
                ))}
              </div>
            </div>
          )}

          {!showAllUpcoming ? (
            upcomingTournaments.length > 0 ? (
              <div className="tournament-grid">
                {upcomingTournaments.map(tournament => {
                  const eligibility = eligibilityFor(selectedProfile, tournament);
                  return (
                    <article key={tournament.id} className="tournament-card">
                      <div className="tournament-top">
                        <CategoryBadge category={tournament.category} />
                        <StatusBadge status={tournament.status} />
                      </div>
                      <h3>{tournament.name}</h3>
                      <p>{humanDate(tournament.date)} - {tournament.region} - {tournament.club_name}</p>
                      <div className="eligibility" style={{ borderColor: `${eligibility.tone}55`, color: eligibility.tone }}>
                        <CheckCircle2 size={15} />
                        <strong>{eligibility.label}</strong>
                      </div>
                      <small>{eligibility.detail}</small>
                      {renderRegistrationButton(tournament, eligibility.label)}
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="muted upcoming-empty">
                {tournamentsLoading
                  ? 'Chargement des tournois...'
                  : `Aucun tableau ouvert${selectedProfile ? ' compatible avec ce joueur' : ''} pour le moment.`}{' '}
                {!tournamentsLoading && (
                  <button type="button" className="link-button" onClick={() => setShowAllUpcoming(true)}>
                    Voir tous les tournois à venir
                  </button>
                )}
              </p>
            )
          ) : (
            <div className="tournament-list">
              {upcomingWeeks.map(week => (
                <section key={week.key} className="tournament-week">
                  <h4>
                    Semaine du {humanDate(week.key)}
                    <small>{week.items.length} tableau{week.items.length > 1 ? 'x' : ''}</small>
                  </h4>
                  {week.items.map(tournament => {
                    const eligibility = eligibilityFor(selectedProfile, tournament);
                    return (
                      <div key={tournament.id} className="tournament-row">
                        <span className="row-date">{shortDate(tournament.date)}</span>
                        <CategoryBadge category={tournament.category} />
                        <div className="row-main">
                          <strong>{tournament.name}</strong>
                          <span>{tournament.region} - {tournament.club_name}</span>
                        </div>
                        <StatusBadge status={tournament.status} />
                        <span
                          className="row-eligibility"
                          style={{ borderColor: `${eligibility.tone}55`, color: eligibility.tone }}
                          title={eligibility.detail}
                        >
                          {eligibility.label}
                        </span>
                        {renderRegistrationButton(tournament, eligibility.label, true)}
                      </div>
                    );
                  })}
                </section>
              ))}
              {upcomingWeeks.length === 0 && (
                <p className="muted upcoming-empty">Aucun tableau ne correspond à ces filtres.</p>
              )}
            </div>
          )}
        </div>

      </section>

      <style>{`
        .empty-selection {
          display: flex;
          align-items: center;
          gap: 14px;
          margin-bottom: 18px;
          border-color: rgba(74,213,105,0.35) !important;
          color: #4ad569;
        }
        .empty-selection div { display: flex; flex-direction: column; gap: 4px; }
        .empty-selection strong { color: white; font-size: 16px; }
        .empty-selection span { color: #9ca3af; font-size: 13px; }
        .player-space {
          max-width: 1280px;
          margin: 0 auto;
          padding: 54px 24px 76px;
          position: relative;
        }
        .player-space::before {
          content: '';
          position: absolute;
          top: 26px;
          right: 6px;
          width: 300px;
          height: 220px;
          pointer-events: none;
          opacity: 0.34;
          background-image: radial-gradient(circle, rgba(74,213,105,0.35) 0 4px, transparent 5px);
          background-size: 28px 28px;
          mask-image: linear-gradient(90deg, transparent, black 30%, black 70%, transparent);
        }
        .player-hero {
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(300px, 420px);
          gap: 24px;
          align-items: center;
          margin-bottom: 22px;
          position: relative;
          z-index: 1;
        }
        .eyebrow {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          color: #4ad569;
          border: 1px solid rgba(74,213,105,0.28);
          background: rgba(74,213,105,0.1);
          border-radius: 999px;
          padding: 7px 12px;
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 0.04em;
          text-transform: uppercase;
        }
        .eyebrow.compact {
          padding: 0;
          border: 0;
          background: transparent;
        }
        .player-hero h1 {
          margin: 14px 0 8px;
          font-size: clamp(46px, 6vw, 72px);
          line-height: 0.96;
          letter-spacing: 0;
        }
        .player-hero p {
          max-width: 620px;
          color: #a0a0a0;
          font-size: 17px;
          line-height: 1.48;
          margin: 0;
        }
        .hero-flow {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          margin-top: 18px;
        }
        .hero-flow span,
        .registration-intro span {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          color: rgba(255,255,255,0.72);
          font-size: 13px;
          font-weight: 800;
        }
        .hero-flow i,
        .registration-intro i {
          width: 7px;
          height: 7px;
          border-radius: 999px;
          background: #4ad569;
          box-shadow: 0 0 18px rgba(74,213,105,0.8);
        }
        .hero-metrics,
        .player-panel,
        .roadmap-card {
          background: linear-gradient(180deg, rgba(20,20,20,0.92), rgba(13,13,13,0.92));
          border: 1px solid rgba(74,213,105,0.18);
          border-radius: 16px;
          box-shadow: 0 22px 60px rgba(0,0,0,0.24);
        }
        .hero-metrics {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
          padding: 12px;
        }
        .hero-metrics div {
          min-height: 118px;
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 12px;
          background:
            radial-gradient(circle at 100% 0%, rgba(74,213,105,0.12), transparent 38%),
            rgba(255,255,255,0.025);
          padding: 16px;
          display: flex;
          flex-direction: column;
          justify-content: center;
          gap: 8px;
        }
        .hero-metrics strong {
          color: #3b82f6;
          font-size: 38px;
          line-height: 1;
        }
        .hero-metrics small,
        .muted,
        .tournament-card p,
        .tournament-card small,
        .profile-head p,
        .roadmap-card span {
          color: #8b8b8b;
        }
        .source-pill {
          width: fit-content;
          border-radius: 999px;
          padding: 5px 10px;
          font-size: 12px;
          font-weight: 800;
        }
        .source-supabase { color: #4ad569; background: rgba(74,213,105,0.12); }
        .source-csv { color: #f59e0b; background: rgba(245,158,11,0.12); }
        .source-local { color: #ef4444; background: rgba(239,68,68,0.12); }
        .player-panel { padding: 18px; }
        .account-panel {
          display: grid;
          grid-template-columns: minmax(0, 1fr) 360px;
          gap: 20px;
          align-items: stretch;
          margin-bottom: 20px;
          border-color: rgba(59,130,246,0.28);
        }
        .account-copy h2 {
          margin: 8px 0 8px;
          font-size: 28px;
          line-height: 1.05;
        }
        .account-copy p {
          margin: 0;
          color: #a0a0a0;
          line-height: 1.55;
          max-width: 720px;
        }
        .account-steps {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-top: 16px;
        }
        .account-steps span {
          border: 1px solid rgba(255,255,255,0.1);
          color: #8b8b8b;
          background: rgba(255,255,255,0.04);
          border-radius: 999px;
          padding: 7px 10px;
          font-size: 12px;
          font-weight: 800;
        }
        .account-steps span.done {
          color: #4ad569;
          border-color: rgba(74,213,105,0.36);
          background: rgba(74,213,105,0.12);
        }
        .account-steps span.current {
          color: #f59e0b;
          border-color: rgba(245,158,11,0.34);
          background: rgba(245,158,11,0.1);
        }
        .account-box {
          display: flex;
          flex-direction: column;
          gap: 10px;
          border: 1px solid rgba(255,255,255,0.1);
          background: rgba(255,255,255,0.035);
          border-radius: 14px;
          padding: 16px;
        }
        .account-box label {
          color: #a0a0a0;
          font-size: 12px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.05em;
        }
        .account-box strong {
          color: white;
          overflow-wrap: anywhere;
        }
        .account-box small {
          color: #8b8b8b;
          line-height: 1.45;
        }
        .account-status {
          width: fit-content;
          color: #4ad569;
          background: rgba(74,213,105,0.12);
          border: 1px solid rgba(74,213,105,0.3);
          border-radius: 999px;
          padding: 6px 10px;
          font-size: 12px;
          font-weight: 900;
        }
        .account-status.offline {
          color: #ef4444;
          border-color: rgba(239,68,68,0.36);
          background: rgba(239,68,68,0.12);
        }
        .email-input {
          display: flex;
          align-items: center;
          min-height: 48px;
          border: 1px solid rgba(78,168,255,0.24);
          border-radius: 2px;
          padding: 0 14px;
          background: #0d1a2b;
        }
        .email-input input {
          width: 100%;
          border: 0;
          outline: 0;
          background: transparent;
          color: white;
          font: inherit;
        }
        .email-input input::placeholder {
          color: rgba(116,154,196,0.88);
        }
        .account-button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          min-height: 44px;
          border: 0;
          border-radius: 12px;
          background: #4ad569;
          color: #061008;
          font-weight: 900;
          cursor: pointer;
        }
        .account-button:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }
        .account-button.secondary {
          background: rgba(255,255,255,0.06);
          color: white;
          border: 1px solid rgba(255,255,255,0.12);
        }
        .draft-panel {
          display: flex;
          flex-direction: column;
          gap: 18px;
          margin-bottom: 20px;
          border-color: rgba(245,158,11,0.34);
          background:
            radial-gradient(circle at 100% 0%, rgba(245,158,11,0.14), transparent 38%),
            linear-gradient(180deg, rgba(20,20,20,0.94), rgba(13,13,13,0.94));
        }
        .draft-head {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 14px;
        }
        .draft-panel h3 {
          margin: 10px 0 6px;
          font-size: 22px;
          line-height: 1.15;
        }
        .draft-panel p {
          margin: 0;
          color: #a0a0a0;
        }
        .draft-panel small {
          display: block;
          margin-bottom: 12px;
          color: #c8c8c8;
          line-height: 1.5;
        }
        .draft-workflow {
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(280px, 420px);
          gap: 16px;
        }
        .partner-picker label {
          display: block;
          margin-bottom: 8px;
          color: #a0a0a0;
          font-size: 12px;
          font-weight: 900;
          letter-spacing: 0.05em;
          text-transform: uppercase;
        }
        .search-box.compact {
          min-height: 44px;
          padding: 0 12px;
        }
        .partner-results {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
          margin-top: 10px;
        }
        .partner-results button {
          min-height: 58px;
          text-align: left;
          border-radius: 12px;
          border: 1px solid rgba(255,255,255,0.1);
          background: rgba(255,255,255,0.035);
          color: white;
          padding: 10px 12px;
          cursor: pointer;
        }
        .partner-results button.active {
          border-color: rgba(74,213,105,0.65);
          background: rgba(74,213,105,0.12);
        }
        .partner-results strong,
        .partner-results span {
          display: block;
        }
        .partner-results span {
          margin-top: 4px;
          color: #8b8b8b;
          font-size: 12px;
        }
        .pair-submit {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .pair-check {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          border: 1px solid;
          border-radius: 14px;
          padding: 12px;
          background: rgba(255,255,255,0.035);
        }
        .pair-check.success {
          color: #4ad569;
          border-color: rgba(74,213,105,0.35);
          background: rgba(74,213,105,0.1);
        }
        .pair-check strong,
        .pair-check span {
          display: block;
        }
        .pair-check span {
          margin-top: 3px;
          color: #a0a0a0;
          line-height: 1.45;
        }
        .pair-summary {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
          gap: 8px;
          align-items: center;
          color: white;
          font-weight: 900;
        }
        .pair-summary span {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          border-radius: 999px;
          border: 1px solid rgba(255,255,255,0.1);
          padding: 8px 10px;
          background: rgba(255,255,255,0.04);
        }
        .registration-button.send {
          gap: 8px;
        }
        .registration-button.secondary {
          background: rgba(255,255,255,0.06);
          color: white;
          border-color: rgba(255,255,255,0.12);
        }
        .auth-message {
          margin: 0;
          color: #f59e0b;
          font-size: 13px;
          line-height: 1.45;
        }
        .search-panel {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          gap: 12px;
          align-items: center;
          margin-bottom: 18px;
          padding: 14px;
        }
        .search-box {
          display: flex;
          align-items: center;
          gap: 12px;
          min-height: 52px;
          padding: 0 16px;
          border-radius: 12px;
          border: 1px solid rgba(255,255,255,0.1);
          background: rgba(255,255,255,0.04);
        }
        .search-box input {
          width: 100%;
          border: 0;
          outline: 0;
          background: transparent;
          color: white;
          font: inherit;
        }
        .division-tabs {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          padding: 4px;
          border-radius: 14px;
          background: rgba(255,255,255,0.025);
          border: 1px solid rgba(255,255,255,0.06);
        }
        .division-tabs button,
        .outline-link {
          border: 1px solid rgba(255,255,255,0.12);
          background: rgba(255,255,255,0.04);
          color: rgba(255,255,255,0.76);
          border-radius: 10px;
          padding: 11px 14px;
          font-weight: 800;
          cursor: pointer;
          text-decoration: none;
        }
        .division-tabs button.active,
        .outline-link {
          border-color: rgba(74,213,105,0.45);
          background: rgba(74,213,105,0.12);
          color: #4ad569;
        }
        .search-results {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
          gap: 8px;
          margin-top: 4px;
          max-height: 260px;
          overflow-y: auto;
        }
        .search-results button {
          min-height: 58px;
          text-align: left;
          border-radius: 12px;
          border: 1px solid rgba(255,255,255,0.1);
          background: rgba(255,255,255,0.035);
          color: white;
          padding: 10px 12px;
          cursor: pointer;
        }
        .search-results button:hover {
          border-color: rgba(74,213,105,0.35);
        }
        .search-results button.active {
          border-color: rgba(74,213,105,0.65);
          background: rgba(74,213,105,0.12);
        }
        .search-results strong,
        .search-results span {
          display: block;
        }
        .search-results span {
          margin-top: 4px;
          color: #8b8b8b;
          font-size: 12px;
        }
        .search-empty {
          grid-column: 1 / -1;
          padding: 14px 4px;
          color: #8b8b8b;
          font-size: 13px;
        }
        .player-grid {
          display: grid;
          grid-template-columns: minmax(300px, 360px) minmax(0, 1fr);
          gap: 20px;
          margin-bottom: 20px;
        }
        .player-grid-summary {
          align-items: stretch;
        }
        .section-title {
          display: flex;
          align-items: center;
          gap: 9px;
          color: white;
          font-weight: 900;
          margin-bottom: 16px;
        }
        .section-title.split {
          justify-content: space-between;
        }
        .section-title.split span {
          display: inline-flex;
          align-items: center;
          gap: 9px;
        }
        .player-summary-card {
          display: flex;
          flex-direction: column;
          gap: 16px;
          border-color: rgba(245,158,11,0.26);
          background:
            radial-gradient(circle at 0% 0%, rgba(245,158,11,0.12), transparent 34%),
            linear-gradient(180deg, rgba(20,20,20,0.92), rgba(13,13,13,0.92));
        }
        .summary-player {
          display: grid;
          grid-template-columns: 58px minmax(0, 1fr);
          gap: 14px;
          align-items: center;
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 14px;
          background: rgba(255,255,255,0.035);
          padding: 14px;
        }
        .summary-rank {
          display: grid;
          place-items: center;
          width: 48px;
          height: 48px;
          border-radius: 16px;
          color: #f59e0b;
          background: rgba(245,158,11,0.12);
          border: 1px solid rgba(245,158,11,0.24);
          font-weight: 900;
        }
        .summary-player strong {
          display: block;
          color: white;
          font-size: 18px;
          line-height: 1.15;
          overflow-wrap: anywhere;
        }
        .summary-player small,
        .summary-help {
          color: #8b8b8b;
          line-height: 1.45;
        }
        .summary-status {
          display: grid;
          gap: 10px;
        }
        .summary-status span {
          display: flex;
          align-items: center;
          gap: 10px;
          color: rgba(255,255,255,0.76);
          font-size: 13px;
          font-weight: 800;
        }
        .summary-status i {
          width: 7px;
          height: 7px;
          border-radius: 999px;
          background: #4ad569;
          box-shadow: 0 0 16px rgba(74,213,105,0.75);
        }
        .summary-divisions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .summary-divisions span {
          border: 1px solid;
          border-radius: 999px;
          background: rgba(255,255,255,0.035);
          padding: 7px 10px;
          font-size: 12px;
          font-weight: 900;
        }
        #tournois-eligibles {
          scroll-margin-top: 90px;
        }

        .summary-action {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          min-height: 44px;
          margin-top: auto;
          border-radius: 12px;
          border: 1px solid rgba(74,213,105,0.38);
          background: rgba(74,213,105,0.12);
          color: #4ad569;
          text-decoration: none;
          font-weight: 900;
        }
        .summary-help {
          margin: -6px 0 0;
          font-size: 12px;
        }
        .profile-head {
          display: flex;
          justify-content: space-between;
          gap: 14px;
          align-items: flex-start;
          margin-bottom: 18px;
        }
        .profile-head h2 {
          font-size: clamp(26px, 4vw, 44px);
          line-height: 1;
          margin: 10px 0 8px;
        }
        .outline-link {
          display: inline-flex;
          gap: 8px;
          align-items: center;
          white-space: nowrap;
        }
        .stat-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 12px;
          margin-bottom: 16px;
        }
        .stat-grid div,
        .ranking-strip div {
          border: 1px solid rgba(255,255,255,0.1);
          border-radius: 12px;
          padding: 14px;
          background: rgba(255,255,255,0.035);
        }
        .stat-grid b {
          display: block;
          color: #3b82f6;
          font-size: 28px;
          line-height: 1.1;
        }
        .stat-grid span,
        .ranking-strip span {
          display: block;
          color: #8b8b8b;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.05em;
          text-transform: uppercase;
          margin-top: 6px;
        }
        .ranking-strip {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
          gap: 12px;
        }
        .ranking-strip strong {
          display: block;
          font-size: 24px;
          margin: 8px 0 2px;
        }
        .ranking-strip b {
          color: #f59e0b;
        }
        .tournament-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 14px;
        }
        .upcoming-toggle {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          align-items: center;
          margin: -4px 0 16px;
        }
        .upcoming-toggle-btn {
          padding: 7px 14px;
          border-radius: 20px;
          border: 1px solid rgba(255,255,255,0.12);
          background: rgba(255,255,255,0.04);
          color: rgba(255,255,255,0.7);
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .upcoming-toggle-btn.active {
          background: rgba(74,213,105,0.15);
          border-color: rgba(74,213,105,0.4);
          color: #4ad569;
        }
        .upcoming-category-select {
          padding: 7px 12px;
          border-radius: 20px;
          border: 1px solid rgba(255,255,255,0.12);
          background: rgba(255,255,255,0.04);
          color: white;
          font-size: 13px;
          font-weight: 600;
        }
        .upcoming-filter-chip {
          padding: 7px 12px;
          border-radius: 20px;
          border: 1px dashed rgba(255,255,255,0.18);
          background: transparent;
          color: rgba(255,255,255,0.65);
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        }
        .upcoming-filter-chip.active {
          border-style: solid;
          border-color: rgba(74,213,105,0.4);
          background: rgba(74,213,105,0.1);
          color: #4ad569;
        }
        .upcoming-filter-chip:disabled {
          opacity: 0.4;
          cursor: not-allowed;
        }
        .closed-strip {
          margin: 0 0 16px;
          padding: 12px 14px;
          border: 1px solid rgba(255,255,255,0.07);
          border-radius: 12px;
          background: rgba(255,255,255,0.02);
        }
        .closed-strip-title {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          color: #a0a0a0;
          font-size: 12px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          margin-bottom: 10px;
        }
        .closed-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .closed-chip {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          max-width: 100%;
          padding: 6px 10px;
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 999px;
          background: rgba(255,255,255,0.03);
          font-size: 12px;
          color: rgba(255,255,255,0.8);
        }
        .closed-chip b {
          color: #f59e0b;
          font-size: 11px;
        }
        .closed-chip span {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .closed-chip em {
          font-style: normal;
          color: #a0a0a0;
          white-space: nowrap;
        }
        .upcoming-empty {
          padding: 18px 0;
        }
        .link-button {
          border: 0;
          background: none;
          padding: 0;
          color: #4ad569;
          font-weight: 800;
          cursor: pointer;
          text-decoration: underline;
        }
        .tournament-list {
          display: grid;
          gap: 18px;
        }
        .tournament-week h4 {
          display: flex;
          align-items: baseline;
          gap: 10px;
          margin: 0 0 8px;
          font-size: 13px;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: rgba(255,255,255,0.75);
        }
        .tournament-week h4 small {
          color: #a0a0a0;
          font-weight: 600;
          text-transform: none;
          letter-spacing: 0;
        }
        .tournament-row {
          display: grid;
          grid-template-columns: 92px auto minmax(0, 1fr) auto auto 190px;
          align-items: center;
          gap: 12px;
          padding: 10px 12px;
          border: 1px solid rgba(255,255,255,0.07);
          border-radius: 10px;
          background: rgba(255,255,255,0.025);
        }
        .tournament-row + .tournament-row {
          margin-top: 6px;
        }
        .row-date {
          color: #a0a0a0;
          font-size: 12px;
          font-weight: 700;
          text-transform: capitalize;
        }
        .row-main {
          display: grid;
          min-width: 0;
        }
        .row-main strong {
          font-size: 14px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .row-main span {
          color: #a0a0a0;
          font-size: 12px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .row-eligibility {
          border: 1px solid;
          border-radius: 999px;
          padding: 4px 9px;
          font-size: 11px;
          font-weight: 800;
          white-space: nowrap;
        }
        .registration-button.compact {
          margin-top: 0;
          min-height: 34px;
          font-size: 12px;
          border-radius: 10px;
        }
        .registration-panel {
          position: relative;
          overflow: hidden;
        }
        .registration-panel::before {
          content: '';
          position: absolute;
          inset: 0;
          pointer-events: none;
          background: radial-gradient(circle at 85% 0%, rgba(74,213,105,0.08), transparent 35%);
        }
        .registration-panel > * {
          position: relative;
          z-index: 1;
        }
        .registration-intro {
          display: flex;
          flex-wrap: wrap;
          gap: 12px 18px;
          margin: -4px 0 16px;
          padding: 12px 14px;
          border: 1px solid rgba(255,255,255,0.07);
          border-radius: 12px;
          background: rgba(255,255,255,0.025);
        }
        .tournament-card {
          border: 1px solid rgba(255,255,255,0.1);
          background: linear-gradient(180deg, rgba(255,255,255,0.045), rgba(255,255,255,0.02));
          border-radius: 12px;
          padding: 16px;
          min-height: 205px;
          display: flex;
          flex-direction: column;
        }
        .tournament-top {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          margin-bottom: 14px;
        }
        .tournament-card h3 {
          margin: 0 0 8px;
          line-height: 1.18;
          font-size: 18px;
        }
        .eligibility {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          border: 1px solid;
          border-radius: 999px;
          padding: 7px 10px;
          margin: auto 0 10px;
          background: rgba(255,255,255,0.03);
        }
        .eligibility + small {
          display: block;
          line-height: 1.55;
        }
        .registration-button {
          width: 100%;
          min-height: 42px;
          margin-top: 14px;
          border: 1px solid rgba(74,213,105,0.3);
          border-radius: 12px;
          background: rgba(74,213,105,0.12);
          color: #4ad569;
          font-weight: 900;
          cursor: pointer;
        }
        .registration-button:disabled {
          cursor: not-allowed;
          opacity: 0.46;
          border-color: rgba(255,255,255,0.12);
          background: rgba(255,255,255,0.04);
          color: #a0a0a0;
        }
        .roadmap-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 14px;
          margin-top: 20px;
        }
        .roadmap-card {
          padding: 18px;
          display: grid;
          gap: 10px;
        }
        .roadmap-card svg,
        .roadmap-card.ready strong {
          color: #4ad569;
        }
        @media (max-width: 900px) {
          .player-space {
            padding: 34px 14px 60px;
          }
          .player-hero,
          .search-panel,
          .account-panel,
          .draft-panel,
          .draft-workflow,
          .player-grid,
          .tournament-grid,
          .roadmap-grid {
            grid-template-columns: 1fr;
          }
          .partner-results,
          .search-results {
            grid-template-columns: 1fr;
          }
          .player-hero h1 {
            font-size: 44px;
          }
          .hero-metrics {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .division-tabs {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .profile-head,
          .section-title.split {
            flex-direction: column;
            align-items: flex-start;
          }
          .stat-grid {
            grid-template-columns: repeat(2, 1fr);
          }
        }
        @media (max-width: 520px) {
          .player-space::before {
            width: 190px;
            height: 180px;
            opacity: 0.24;
          }
          .player-hero h1 {
            font-size: 36px;
          }
          .player-hero p {
            font-size: 15px;
          }
          .hero-metrics,
          .stat-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .hero-metrics div {
            min-height: 96px;
            padding: 13px;
          }
          .hero-metrics strong {
            font-size: 30px;
          }
          .player-panel {
            padding: 14px;
            border-radius: 14px;
          }
          .search-panel {
            padding: 12px;
          }
          .division-tabs {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
          .division-tabs button {
            padding: 10px 8px;
          }
          .account-panel {
            gap: 14px;
          }
          .tournament-card {
            min-height: 0;
          }
          .tournament-row {
            grid-template-columns: auto minmax(0, 1fr);
            gap: 8px 10px;
          }
          .tournament-row .row-main,
          .tournament-row .registration-button {
            grid-column: 1 / -1;
          }
          .tournament-row > span {
            justify-self: start;
          }
          .row-main strong,
          .row-main span {
            white-space: normal;
          }
        }
      `}</style>
    </Layout>
  );
}
