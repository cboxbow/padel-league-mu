// Rapprochement entre les fiches joueurs (players_public) et les classements.
//
// Les fiches et les classements n'ecrivent pas toujours un nom de la meme facon
// (prenom et nom inverses, second prenom, faute de frappe). Un lien par le nom
// seul affichait ces joueurs a 0 point avec un rang provisoire, et faussait donc
// leur acces aux categories. Ordre de recherche :
//   1. l'identifiant du joueur (rankings.player_id) ;
//   2. le nom exact ;
//   3. les memes mots dans un autre ordre, si un seul profil correspond.

export function normalizeName(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]+/gi, ' ')
    .trim()
    .toUpperCase();
}

function wordsKey(key: string) {
  return key.split(' ').sort().join(' ');
}

type RankingLike = { name: string; player_id?: string | null };
type ProfileLike = { key: string; rankings: RankingLike[]; aliases: string[] };
export type PlayerIdentity = { id?: string | null; first_name?: string | null; last_name?: string | null };

export function playerFullName(player: PlayerIdentity) {
  return `${player.first_name ?? ''} ${player.last_name ?? ''}`.trim();
}

export function createProfileFinder<T extends ProfileLike>(profiles: Iterable<T>) {
  const byId = new Map<string, T>();
  const byKey = new Map<string, T>();
  const byWords = new Map<string, T | null>();
  for (const profile of profiles) {
    byKey.set(profile.key, profile);
    const words = wordsKey(profile.key);
    byWords.set(words, byWords.has(words) ? null : profile); // null = ambigu
    for (const ranking of profile.rankings) {
      if (ranking.player_id) byId.set(ranking.player_id, profile);
    }
  }
  return (player: PlayerIdentity): T | undefined => {
    const linked = player.id ? byId.get(player.id) : undefined;
    if (linked) return linked;
    const key = normalizeName(playerFullName(player));
    if (!key) return undefined;
    return byKey.get(key) ?? byWords.get(wordsKey(key)) ?? undefined;
  };
}

// Recherche a l'ecran : tous les mots saisis, dans n'importe quel ordre, dans le
// nom du classement ou dans celui de la fiche.
export function profileMatchesQuery(profile: Pick<ProfileLike, 'key' | 'aliases'>, query: string) {
  const words = normalizeName(query).split(' ').filter(Boolean);
  return [profile.key, ...profile.aliases].some(name => words.every(word => name.includes(word)));
}

// Classement a afficher en resume : le rang et les points viennent toujours de
// la MEME division. Celle demandee si le joueur y est classe, sinon celle de
// son meilleur rang (a rang egal, celle ou il a le plus de points).
export function headlineRanking<R extends { division: string; rank: number; points: number }>(
  rankings: R[],
  division: string = 'all',
): R | undefined {
  const inDivision = rankings.filter(ranking => ranking.division === division);
  const rankOf = (ranking: R) => ranking.rank || Number.MAX_SAFE_INTEGER;
  return (inDivision.length ? inDivision : rankings)
    .slice()
    .sort((a, b) => rankOf(a) - rankOf(b) || Number(b.points ?? 0) - Number(a.points ?? 0))[0];
}
