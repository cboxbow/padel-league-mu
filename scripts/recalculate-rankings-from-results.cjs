/* eslint-disable no-console */
const fs = require('node:fs');
const crypto = require('node:crypto');
const { createClient } = require('@supabase/supabase-js');

function readEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  return Object.fromEntries(
    fs.readFileSync(filePath, 'utf8')
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(line => line && !line.startsWith('#') && line.includes('='))
      .map(line => {
        const index = line.indexOf('=');
        const key = line.slice(0, index).trim();
        const value = line.slice(index + 1).trim().replace(/^['"]|['"]$/g, '');
        return [key, value];
      })
  );
}

const env = { ...readEnvFile('.env.local'), ...readEnvFile('.env.admin'), ...process.env };
const SUPABASE_URL = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
// DRY_RUN=1 : calcule et affiche les changements de points sans rien ecrire
// (la cle anon publique suffit alors, toutes les tables lues sont publiques).
const DRY_RUN = env.DRY_RUN === '1';
const SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY || (DRY_RUN ? env.VITE_SUPABASE_ANON_KEY : '');

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Missing SUPABASE_URL/VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const DIVS = ['men', 'women', 'mixed', 'junior'];
// RANKING_DIVISIONS=women (ou men,women...) : ne republie que ces divisions,
// les autres gardent leur classement publie actuel.
const ONLY_DIVISIONS = cleanDivisionList(env.RANKING_DIVISIONS);

function cleanDivisionList(value) {
  const list = String(value ?? '').split(',').map((item) => item.trim().toLowerCase()).filter(Boolean);
  const unknown = list.filter((item) => !DIVS.includes(item));
  if (unknown.length) {
    console.error(`RANKING_DIVISIONS inconnue(s): ${unknown.join(', ')} (attendu: ${DIVS.join(', ')})`);
    process.exit(1);
  }
  return list.length ? new Set(list) : null;
}
const DIV_LABELS = {
  men: 'Hommes',
  women: 'Dames',
  mixed: 'Mixte',
  junior: 'Junior',
};

function cleanText(value) {
  return String(value ?? '').trim();
}

function normKey(value) {
  return cleanText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

const PLAYER_NAME_ALIASES = new Map([
  ['DALLE GRAVE TIPPI', 'TIPPI DALLE-GRAVE'],
  ['TIPPI DALLE GRAVE', 'TIPPI DALLE-GRAVE'],
  ['DANE DOHERTY BIGARA', 'DANE DOHERTY-BIGARA'],
  ['SOOHINESH DIP', 'DIP SOOHINESH'],
  ['ROBERT LARRY', 'LARRY ROBERT'],
  ['SHEIKH ALI NASSIM', 'NASSIM SHEIKH ALI'],
  ['SHONA LI QUERY', 'SHONA-LI QUERY'],
  ['ZAKARIA AFIF', 'AFIF ZAKARIA'],
  ['ELIAN BESSONART', 'ELIAN BESSONNART'],
  ['JOHAN ESPITALIER NOEL', 'JOHAN ESPITALIER-NOEL'],
  ['HICHAM HARBAOUI', 'HICHAM RHARBAOUI'],
  ['ANTHONY WOK', 'ANTHONY KWOK'],
  ['SAMUEL AVAN', 'SAMUEL AVA'],
  ['SAMUEL AVAR', 'SAMUEL AVA'],
  ['KIRILL YZHNIKOV', 'KIRILL LYZHNIKOV'],
  ['CHARLIE GOURPIL', 'CHARLIE GOUPIL'],
  ['NATHAN CURIMJEE', 'NATHAN CURRIMJEE'],
  ['QUENTIN TELOHAN', 'QUENTIN THELOHAN'],
  ['FABRICE NOUGERA', 'FABRICE NOGUERA'],
  ['LEONARDO NAVARINI', 'LEONARDO NAVARRINI'],
  ['JORDAN JAUFERET', 'JORDAN JAUFFRET'],
  ['THOMAS RENETEAU', 'THOMAS RENNETEAU'],
  ['MATHIEU DELACHE', 'MATTHIEU DELACHE'],
  ['ANDREW VAN WAH', 'ANDREW KAN WAH'],
  ['DAMIEN PUTTEA', 'DAMIEN PUTTEEA'],
  ['ROMAIN DE BRAKELEER', 'ROMAIN DE BRAEKELEER'],
  ['JEAN EDERIN ROUGAGNOU', 'JEAN-EDERN ROUGAGNOU'],
  ['MAXENCE VAN BENEDEDEN', 'MAXENCE VAN BENEDEN'],
  ['PHILIP ROHNACHET', 'PHILIP ROHNACHER'],
  ['RAJEEV MOHONEE', 'RAJEEV MOHOONEE'],
  ['ELIZABETH RETCHER', 'ELIZABETH RECTER'],
  ['ARMELLE DESVAUX DE MARIGI', 'ARMELLE DESVAUX DE MARIGNY'],
  ['ANNE SOPHIE DE LA GOURNER', 'ANNE-SOPHIE DE LA GOURNERIE'],
  ['CHARLENE PERTERSEN', 'CHARLENE PETERSEN'],
  ['MARINE GIRAUD', 'MARINNE GIRAUD'],

  // Ajouts (audit player_id, 2026-09-02) : joueurs classes dont le nom
  // saisi dans les resultats ne correspondait pas exactement (nom complet,
  // ordre prenom/nom, accents, surnom) au format stocke dans public.players.
  // Verifie individuellement contre la table players avant ajout -- cas
  // ambigus (nom de famille partage mais prenom different, ex. fratrie)
  // volontairement exclus pour ne pas mal attribuer les points de quelqu'un.
  ['AARON SANCHEZ', 'AARON SANCHEZ ROMERO'],
  ['MICKAEL GOSCH', 'MICKAEL JORGE GOSCH'],
  ['OLIVIER DESVAUX', 'OLIVIER DESVAUX DE MARIGNY'],
  ['JULES DE SPEVILLE', 'DOGER DE SPEVILLE JULES'],
  ['LANDRY RABEZAFY', 'MAMITIANA LANDRY RABEZAFY'],
  ['SEBASTIEN NG CHEONG TIN', 'JEAN SEBASTIEN NG CHEONG TIN'],
  ['ALVIN TSE', 'ALVIN TSE CHI SHUM'],
  ['ALAIN LANGLOIS', 'PIERRE ALAIN LANGLOIS'],
  ['KUNAL SEWNAUTH', 'SURENDRA KUNAL SEWNAUTH'],
  ['YANNICK YEW', 'YANNICK YEW HIN'],
  ['YANNICK DE MEZIERES', 'YANNICK DE MEZIERES LEPERVANCHE'],
  ['ZAID JEEWON', 'ZAID MUHAMMAD JEEWON'],
  ['DICK JIA', 'DICK JIA YOUNG CHING'],
  ['AMAURY A R DESVAUX', 'A R AMAURY DESVAUX DE MARIGNY'],
  ['TONY KONG', 'TONY KONG TIN LUN'],
  ['JONATHAN MATHIEU', 'JONATHAN E MATHIEU'],
  ['SANDRINE DE SPEVILLE', 'SANDRINE DOGER DE SPEVILLE'],
  ['WESLEY WATSON', 'WESLEY HOWARD WATSON'],
  ['TIMOTHY LEE', 'TIMOTHY LEE TIN CHIN'],
  ['THOMAS D', 'D UNIENVILLE THOMAS'],
  ['PAMELA JUGDARREE', 'PAMELA PAQUITA JUGDARREE'],
  ['DAMIEN PUTTEEA', 'GREGORI DAMIEN PUTTEEA'],
  ['THIERRY VELVENDRON', 'THIERRY CLOVIS PASCAL VELVENDRON'],
  ['ALEXANDRE HURDOWAR', 'ALEXANDRE ROGER HURDOWAR'],
  ['AVINASH JOGANAH', 'VIGESHWAH NAIDU AVINASH JOGANAH'],
  ['REZA ALIMAMOD NAYAN', 'ALIMAMOD NAYAN REZA'],
  ['MICHAEL BUSSIER', 'MICHAEL BUSSIER MC INTYRE'],
  ['MAHE HARDY', 'MAHE DE BRAGRD HARDY'],
  ['FRANCOIS PIELTAIN', 'PIELTAIN FRANCOIS XAVIER'],
  ['BAPTISTE DESVAUX', 'BAPTISTE DESVAUX DE MARIGNY'],
  ['MAXWELL TERNEL', 'PIERRE YVES MAXWELL TERNEL'],
  ['DARRYL YOUNG', 'RYAN DARRYL NU NAM YOUNG'],
  ['STEPHANE HENRY PAYET', 'PAYET STEPHANE'],
  ['OLIVIER LAURENT PAYET', 'OLIVIER PAYET'],
  ['LEONARDO NOA NAVARRINI', 'LEONARDO NAVARRINI'],
  ['SHANE FONG', 'SHANE FONG YONG'],
  ['YASSIR RABENANTENAINA', 'YASSIR MAMOD RABENANTENAINA'],
  ['CLARA HENRY GOMEZ', 'CLARA GOMEZ HENRY'],
  ['AGNES DESVAUX', 'AGNES DESVAUX DE MARIGNY'],
  ['NICOLE VERMAAK', 'NICOLE MONIQUE VERMAAK'],
  ['DEBORAH ROBERTS', 'DEBORAH ROBERTS ROUSSEL'],
  ['SINDY DE ROBILLARD', 'SKOCZEK DE ROBILLARD SINDY'],
  ['HAVISHA SIMI BUNJUN', 'SIMI BUNJUN'],
  ['ZARAH RAZAFIMAHATRATRA', 'ZARAH NAMBININA RAZAFIMAHATRATRA'],
  ['CORINE PARK', 'CORINE PARK MAZURIER'],
  ['YOANNE LAPORTE', 'YOANNE LAPORTE RAVELONARIVO'],
  ['ANNA BLUE', 'ANNA BLUE HOUAREAU'],
  ['CELINE DESVAUX', 'CELINE DESVAUX DE MARIGNY'],
  ['AMBER LAM', 'AMBER LAM SZE KO'],
  ['ANNA ROMERO', 'ANNA ROMERO MARTINEZ'],
  ['LAURYN LI', 'LAURYN LI YOUN FONG'],
  ['CLAUDIA RONCHI', 'CLAUDIA RONCHI STIERLI'],

  // Croises avec l'export AllApplicationUsers (2026-09-02), matches
  // confirmes par email vers une ligne existante de public.players.
  ['NATHAN DE SPEVILLE', 'NATHAN DOGER DE SPEVILLE'],
  ['ILANE WACHILL', 'WACHILL ILANE'],
  ['GREGORY CHAROUX', 'GREG CHAROUX'],

  // Decision MPL du 24/10/2026 : "Nathan Wong" (Mixte SPARC, sept. 2026)
  // = Jonathan Wong, fiche MPL0001865 (resultat rattache par L5_E1).
  ['NATHAN WONG', 'JONATHAN WONG'],

  // Doublons confirmes par la ligue le 02/01/2027 : orthographe retenue.
  ['ALEXANDRE TSANG', 'ALEXANDRE TSANG MANG KIN'],
  ['JEAN MARIE SYLVAIN', 'JEAN-MARIE SYLVAIN VEERAMALAY'],
  ['TIM WADE', 'TIMOTHY WADE'],
  ['ZAID SHAIKH', 'ZAID AHMAD SHAIKH'],
  ['MATHIS MAZOULE', 'MATHIS MIZOULE'],
  ['ROGER DEMOULIN', 'ROGER DUMOULIN'],
  ['AYMERCI DE CHAZAL', 'AYMERIC DE CHAZAL'],
  ['MATTIAS LAGESSE', 'MATHIAS LAGESSE'],
  ['LARITIANA ANDRIA', 'ANDRIA LARITIANA'],
]);

function canonicalPlayerName(value) {
  const cleaned = cleanText(value).replace(/\s+/g, ' ').toUpperCase();
  if (!cleaned) return '';
  return PLAYER_NAME_ALIASES.get(normKey(cleaned)) || cleaned;
}

function playerIdentityKey(row) {
  return cleanText(row.player_id) || normKey(row.player_name);
}

function playerNameCandidates(player) {
  return [
    [player.first_name, player.last_name].filter(Boolean).join(' '),
    [player.last_name, player.first_name].filter(Boolean).join(' '),
    player.player_name,
    player.full_name,
    player.name,
  ].map(canonicalPlayerName).filter(Boolean);
}

function createPlayerResolver(players) {
  const byName = new Map();
  for (const player of players) {
    for (const name of playerNameCandidates(player)) {
      const key = normKey(name);
      if (!key) continue;
      if (!byName.has(key)) byName.set(key, []);
      byName.get(key).push(player);
    }
  }
  return (name) => {
    const matches = byName.get(normKey(canonicalPlayerName(name))) || [];
    const uniqueIds = Array.from(new Set(matches.map((player) => player.id).filter(Boolean)));
    return uniqueIds.length === 1 ? uniqueIds[0] : null;
  };
}

function compactEventName(value) {
  return normKey(value).replace(/\s+/g, '');
}

function categoryKey(value) {
  const raw = normalizeJuniorCategory(value);
  return normKey(raw).replace(/\s+/g, '');
}

function isPlaceholderText(value) {
  const text = cleanText(value);
  return !text || text === '-' || text === '?' || /^#?-?$/.test(text);
}

function eventIdentity(row) {
  const date = cleanText(row.event_date).slice(0, 10);
  const club = compactEventName(normalizeClubName(row.club_name) || row.club_name || row.event_name);
  const division = normalizeRankingDivision(row.division, row.category, row.event_name);
  const category = division === 'mixed' ? 'MIXED' : categoryKey(row.category);
  if (date && club && category) return [date, club, division, category].join('|');
  return compactEventName(row.event_key || row.event_name || row.id);
}

function normalizeJuniorCategory(category) {
  const value = cleanText(category).toUpperCase().replace(/\s+/g, ' ');
  if (value === 'U10') return 'U11';
  if (value === 'U12') return 'U13';
  if (value === 'U14') return 'U15';
  if (value === 'JUNIOR U10') return 'JUNIOR U11';
  if (value === 'JUNIOR U12') return 'JUNIOR U13';
  if (value === 'JUNIOR U14') return 'JUNIOR U15';
  return cleanText(category);
}

function normalizeClubName(value) {
  const name = cleanText(value);
  if (!name) return '';
  return name
    .replace(/^SPARC$/i, 'SPARC Cascavelle')
    .replace(/\bCascavelle\b/gi, 'SPARC Cascavelle')
    .replace(/Ca\?a|Ca\u00f1a|CANA/gi, 'Ca\u00f1a')
    .replace(/Isla Padel de Beau Plan/gi, 'Isla Padel Beau Plan')
    .replace(/Labourdonnais Sports Club|LAB SPORTS CLUB/gi, 'Labourdonnais Mapou')
    .replace(/RM\s*Forbach|RM Club Grand Baie\s*\(Forbach\)|Grand Baie\s*\(Forbach\)/gi, 'RM Club Grand Baie')
    .replace(/I Padel RM/gi, 'I Padel by RM')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeTournamentDisplayName(name, clubName = '') {
  const original = cleanText(name);
  const club = normalizeClubName(clubName);
  if (!original) return club || 'Tournoi MPL';
  return original
    .replace(/Cascavelle/gi, 'SPARC Cascavelle')
    .replace(/RM\s*Forbach|RM Club Grand Baie\s*\(Forbach\)|Grand Baie\s*\(Forbach\)/gi, 'RM Club Grand Baie')
    .replace(/Ca\?a|Ca\u00f1a|CANA/gi, 'Ca\u00f1a')
    .replace(/Isla Padel de Beau Plan/gi, 'Isla Padel Beau Plan')
    .replace(/Junior U10/gi, 'Junior U11')
    .replace(/Junior U12/gi, 'Junior U13')
    .replace(/Junior U14/gi, 'Junior U15')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeDivision(value, category) {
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

function inferDivisionFromEventName(eventName) {
  const event = ` ${normKey(eventName)} `;
  if (/\b(JUNIOR|U10|U11|U12|U13|U14|U15)\b/.test(event)) return 'junior';
  if (/\b(MIXED|MIXTE)\b/.test(event)) return 'mixed';
  if (/\b(WOMEN|WOME|WOM|DAMES|DAME|FEMMES|FEMME)\b/.test(event)) return 'women';
  if (/\b(MEN|HOMMES|HOMME)\b/.test(event)) return 'men';
  return '';
}

function normalizeRankingDivision(value, category, eventName = '') {
  const eventDivision = inferDivisionFromEventName(eventName);
  if (eventDivision) return eventDivision;
  const normalized = normalizeDivision(value, category);
  return DIVS.includes(normalized) ? normalized : 'men';
}

function newId() {
  return crypto.randomUUID();
}

function computeRollingPeriod(today = new Date()) {
  const end = new Date(today);
  end.setHours(23, 59, 59, 999);
  const start = new Date(end);
  start.setFullYear(start.getFullYear() - 1);
  start.setHours(0, 0, 0, 0);
  return {
    start,
    end,
    startIso: start.toISOString().slice(0, 10),
    endIso: end.toISOString().slice(0, 10),
    season: end.getFullYear(),
  };
}

// RANKING_MONTH=AAAA-MM : regle officielle des classements mensuels (decision
// du 2026-10-24) - finales du 1er jour du mois M-11 au dernier jour du mois M.
// Sinon (classement en direct) : du 1er jour du mois M-11 jusqu'a aujourd'hui, comme le fichier Excel.
function computeFixedMauritiusPeriod() {
  if (process.env.RANKING_MONTH) {
    const m = String(process.env.RANKING_MONTH).match(/^(\d{4})-(\d{2})$/);
    if (!m) throw new Error(`RANKING_MONTH invalide (AAAA-MM attendu) : ${process.env.RANKING_MONTH}`);
    const year = Number(m[1]); const month = Number(m[2]);
    const start = new Date(year, month - 12, 1, 0, 0, 0, 0);
    const end = new Date(year, month, 0, 23, 59, 59, 999);
    const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { start, end, startIso: iso(start), endIso: iso(end), season: year, monthly: true };
  }
  const todayIso = process.env.RANKING_TODAY || new Date().toLocaleDateString('en-CA', { timeZone: 'Indian/Mauritius' });
  const [year, month, day] = todayIso.split('-').map(Number);
  const end = new Date(year, month - 1, day, 23, 59, 59, 999);
  // Meme regle que le fichier Excel des classements (12/11/2026) : du 1er jour du
  // mois M-11 jusqu'a aujourd'hui (mois en cours + 11 mois precedents).
  const start = new Date(year, month - 12, 1, 0, 0, 0, 0);
  return {
    start,
    end,
    startIso: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`,
    endIso: todayIso,
    season: year,
  };
}

function rankNumber(row) {
  const direct = Number(row.rank_min ?? row.rank_max ?? row.rank);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const match = cleanText(row.rank_label).match(/\d+/);
  return match ? Number(match[0]) : 999;
}

function parseRankingPoints(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const text = cleanText(value).replace(/\s+/g, '').replace(',', '.');
  if (!text || text === '-') return 0;
  const match = text.match(/-?\d+(?:\.\d+)?/);
  if (!match) return 0;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? parsed : 0;
}

// Date de reference d'un resultat = jour de la finale (event_end_date, ou
// tournaments.end_date via event_key) ; a defaut, date du tableau.
function historicalToRankingInputs(row, endDates = new Map()) {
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
    event_key: row.event_key,
    tournament_id: /^[tj]\d/.test(cleanText(row.event_key)) ? cleanText(row.event_key) : null,
    event_name: normalizeTournamentDisplayName(row.event_name, clubName),
    event_date: date,
    reference_date: cleanText(row.event_end_date).slice(0, 10) || endDates.get(cleanText(row.event_key)) || date,
    rank_label: cleanText(row.rank_label),
    category,
    division,
    club_name: clubName,
    rank,
    points,
    source: 'historical',
  };
  return [
    player1 ? { ...base, player_name: player1, partner_name: player2, player_id: row.player1_id ?? null, partner_id: row.player2_id ?? null } : null,
    player2 ? { ...base, player_name: player2, partner_name: player1, player_id: row.player2_id ?? null, partner_id: row.player1_id ?? null } : null,
  ].filter(Boolean);
}

function resultToRankingInputs(row, endDates = new Map()) {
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
    tournament_id: cleanText(row.tournament_id) || null,
    event_name: normalizeTournamentDisplayName(row.tournament_name, clubName),
    event_date: date,
    reference_date: endDates.get(cleanText(row.tournament_id)) || date,
    category,
    division,
    club_name: clubName,
    rank: Number(row.rank ?? 999),
    points,
    source: 'current',
  };
  return [
    player1 ? { ...base, player_name: player1, partner_name: player2, player_id: row.player1_id ?? null, partner_id: row.player2_id ?? null } : null,
    player2 ? { ...base, player_name: player2, partner_name: player1, player_id: row.player2_id ?? null, partner_id: row.player1_id ?? null } : null,
  ].filter(Boolean);
}

function dedupeRankingInputs(rows) {
  const byKey = new Map();
  const hasReliableIdentity = (row) => {
    const partner = cleanText(row.partner_name);
    const rank = Number(row.rank);
    return Boolean(!isPlaceholderText(partner) && normKey(partner) !== normKey(row.player_name)) && Number.isFinite(rank) && rank > 0 && rank < 999;
  };
  const isGhostRow = (row) => !hasReliableIdentity(row) && (isPlaceholderText(row.partner_name) || !Number.isFinite(Number(row.rank)) || Number(row.rank) >= 999);
  const qualityScore = (row) => {
    let score = 0;
    if (hasReliableIdentity(row)) score += 100;
    if (!isPlaceholderText(row.partner_name)) score += 12;
    if (Number(row.rank) > 0 && Number(row.rank) < 999) score += 8;
    if (cleanText(row.event_key)) score += 6;
    if (cleanText(row.id)) score += 2;
    if (cleanText(row.club_name)) score += 2;
    if (cleanText(row.event_date)) score += 2;
    if (cleanText(row.source) === 'historical') score += 4;
    if (cleanText(row.source) === 'current') score += 3;
    return score;
  };
  for (const row of rows) {
    if (!cleanText(row.player_name) || !cleanText(row.event_date) || !parseRankingPoints(row.points)) continue;
    const key = [
      eventIdentity(row),
      row.division,
      row.division === 'mixed' ? 'MIXED' : row.category,
      playerIdentityKey(row),
    ].join('|');
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, row);
      continue;
    }
    const rowQuality = qualityScore(row);
    const existingQuality = qualityScore(existing);
    const rowReliable = hasReliableIdentity(row);
    const existingReliable = hasReliableIdentity(existing);
    if (isGhostRow(row) && existingReliable) continue;
    if (rowReliable && isGhostRow(existing)) {
      byKey.set(key, row);
      continue;
    }
    const samePoints = parseRankingPoints(row.points) === parseRankingPoints(existing.points);
    if (
      (rowReliable && !existingReliable) ||
      (rowReliable === existingReliable && rowQuality > existingQuality) ||
      (rowReliable === existingReliable && rowQuality === existingQuality && samePoints && cleanText(row.source) === 'historical' && cleanText(existing.source) !== 'historical') ||
      (rowReliable === existingReliable && rowQuality === existingQuality && parseRankingPoints(row.points) > parseRankingPoints(existing.points) && !existingReliable)
    ) {
      byKey.set(key, row);
    }
  }
  return Array.from(byKey.values());
}

// Un meme tableau importe deux fois sous deux dates (ex. Club Med Albion M100
// Hommes : saisie admin au 2026-02-28 + feuille Excel "M100 CMA - MAR 26"
// datee 2026-03-28, 15 equipes sur 15 identiques) ne doit compter qu'une fois.
// On compare les tableaux entiers (meme division/categorie/club) : au-dela de
// 80 % de lignes identiques (joueur + rang + points), c'est le meme tournoi et
// on garde la date la plus ancienne. Une equipe qui refait seule le meme
// resultat lors d'un vrai autre tournoi n'atteint jamais ce seuil.
const DUPLICATE_EVENT_MIN_OVERLAP = 0.8;
const DUPLICATE_EVENT_MIN_ROWS = 4;

function dropDuplicatedEvents(rows) {
  const events = new Map();
  for (const row of rows) {
    const scope = [row.division, row.division === 'mixed' ? 'MIXED' : row.category, normKey(row.club_name)].join('|');
    const key = `${scope}|${row.event_date}`;
    if (!events.has(key)) events.set(key, { scope, date: row.event_date, name: row.event_name, signatures: new Set() });
    events.get(key).signatures.add([playerIdentityKey(row), Number(row.rank) || 0, parseRankingPoints(row.points)].join('|'));
  }

  const dropped = new Set();
  const sorted = [...events.entries()].sort(([, a], [, b]) => a.date.localeCompare(b.date));
  for (let i = 0; i < sorted.length; i += 1) {
    const [keyA, a] = sorted[i];
    if (dropped.has(keyA)) continue;
    for (let j = i + 1; j < sorted.length; j += 1) {
      const [keyB, b] = sorted[j];
      if (dropped.has(keyB) || b.scope !== a.scope || b.date === a.date) continue;
      const smaller = Math.min(a.signatures.size, b.signatures.size);
      if (smaller < DUPLICATE_EVENT_MIN_ROWS) continue;
      let common = 0;
      for (const signature of b.signatures) if (a.signatures.has(signature)) common += 1;
      if (common / smaller >= DUPLICATE_EVENT_MIN_OVERLAP) {
        dropped.add(keyB);
        console.log(`   Tableau en double ignore: ${b.date} "${b.name}" = ${a.date} "${a.name}" (${common}/${smaller} lignes identiques)`);
      }
    }
  }

  if (!dropped.size) return rows;
  return rows.filter((row) => {
    const scope = [row.division, row.division === 'mixed' ? 'MIXED' : row.category, normKey(row.club_name)].join('|');
    return !dropped.has(`${scope}|${row.event_date}`);
  });
}

function rankTrend(rank, rankBefore) {
  if (!rankBefore || rankBefore === rank) return 'same';
  return rank < rankBefore ? 'up' : 'down';
}

// Nombre de meilleurs resultats retenus par joueur. Regle MPL : 8 jusqu'a novembre 2026 ;
// a partir de decembre 2026, 10 pour les classements Hommes, Dames et Mixte (junior inchange ;
// comme dans le fichier Excel du 04/12/2026). Cle sur la fin de periode calculee.
const TOP_RESULTS_DEFAULT = 8;
const TOP_RESULTS_FROM_DEC_2026 = 10;
const TOP_RESULTS_CHANGE_DATE = new Date(2026, 11, 1, 0, 0, 0, 0);
function topResultsCount(division, period) {
  if (division === 'men' || division === 'women' || division === 'mixed') {
    return period.end >= TOP_RESULTS_CHANGE_DATE ? TOP_RESULTS_FROM_DEC_2026 : TOP_RESULTS_DEFAULT;
  }
  return TOP_RESULTS_DEFAULT;
}

function computeRankingRows(inputs, previousRanks, period) {
  const byDivision = new Map();
  for (const row of inputs) {
    const date = new Date(`${row.reference_date || row.event_date}T12:00:00`);
    if (!row.player_name || !row.event_date || Number.isNaN(date.getTime())) continue;
    if (date < period.start || date > period.end) continue;
    if (!byDivision.has(row.division)) byDivision.set(row.division, new Map());
    const playerName = canonicalPlayerName(row.player_name);
    const key = cleanText(row.player_id) || normKey(playerName);
    const playerRows = byDivision.get(row.division);
    playerRows.set(key, [...(playerRows.get(key) ?? []), { ...row, player_name: playerName }]);
  }

  // dedupeRankingInputs() (avant l'appel a computeRankingRows) manque
  // parfois deux lignes decrivant le meme vrai match sous un event_name
  // different (import historique vs nom du site) - sa cle repose sur
  // eventIdentity()/event_key, absent d'un des deux cotes pour certains
  // resultats. Verifie: le meme match reste alors compte deux fois dans le
  // Top 8 d'un joueur, gonflant son total officiel (ex. Mathieu Vallet
  // +1000 pts). Dernier filet de securite ici, juste avant de retenir le
  // Top 8. La date seule n'est PAS fiable comme cle : un import "backfill"
  // peut dater le meme match a J+1 par rapport a l'import historique (ex.
  // Fabrice Nayna / Oxygen Moka M250, memes player_id des deux cotes,
  // 2026-04-11 vs 2026-04-12) - on se base plutot sur qui a joue
  // (player_id fiable si present, sinon nom) + club + categorie + points +
  // rang, en tolerant quelques jours d'ecart sur la date. Sans aucune limite
  // de date, une vraie deuxieme victoire au meme endroit avec la meme
  // partenaire etait avalee comme doublon (ex. Magaly Schaffo / Marinne
  // Giraud, M500 RM Hennessy gagne le 2025-12-12 ET le 2026-06-20 : -500 pts).
  const MAX_DUPLICATE_DAY_GAP = 3;
  const dayGap = (a, b) => Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86400000;
  const dedupePlayerRows = (playerRows) => {
    const byKey = new Map();
    const kept = [];
    // Tri par date croissante : en cas de doublon, la plus ancienne (source
    // historique) est gardee, pour rester coherent avec le reste du calcul.
    for (const row of [...playerRows].sort((a, b) => a.event_date.localeCompare(b.event_date))) {
      const partnerKey = cleanText(row.partner_id) || normKey(cleanText(row.partner_name));
      const key = [
        row.category,
        normKey(cleanText(row.club_name)),
        partnerKey,
        parseRankingPoints(row.points),
        Number(row.rank) || 0,
      ].join('|');
      const sameKeyRows = byKey.get(key) ?? [];
      if (sameKeyRows.some((existing) => dayGap(existing.event_date, row.event_date) <= MAX_DUPLICATE_DAY_GAP)) continue;
      byKey.set(key, [...sameKeyRows, row]);
      kept.push(row);
    }
    return kept;
  };

  const computed = [];
  for (const [division, players] of byDivision) {
    const topN = topResultsCount(division, period);
    const divisionRows = Array.from(players.values())
      .map((rawPlayerRows) => {
        const playerRows = dedupePlayerRows(rawPlayerRows);
        const sortedDetails = [...playerRows].sort((a, b) =>
          b.points - a.points ||
          b.event_date.localeCompare(a.event_date) ||
          a.rank - b.rank
        );
        const retained = sortedDetails.slice(0, topN);
        const retainedTotal = retained.reduce((sum, row) => sum + parseRankingPoints(row.points), 0);
        // Nom affiche : l'orthographe la plus frequente chez ce joueur, pas
        // celle de son meilleur resultat (sinon une faute de saisie unique,
        // ex. "KEITH LOOONG", devient le nom publie du joueur).
        const nameCounts = new Map();
        for (const row of playerRows) nameCounts.set(row.player_name, (nameCounts.get(row.player_name) || 0) + 1);
        const displayName = [...nameCounts.entries()]
          .sort((a, b) => b[1] - a[1] || sortedDetails.findIndex((d) => d.player_name === a[0]) - sortedDetails.findIndex((d) => d.player_name === b[0]))[0][0];
        return {
          player_name: displayName,
          points: retainedTotal,
          tournaments_played: sortedDetails.length,
          division,
          details: sortedDetails.map((detail, index) => ({ ...detail, is_retained: index < topN })),
        };
      })
      .filter((row) => row.points > 0)
      .sort((a, b) => b.points - a.points || a.player_name.localeCompare(b.player_name));

    let lastPoints = -1;
    let lastRank = 0;
    divisionRows.forEach((row, index) => {
      const rank = row.points === lastPoints ? lastRank : index + 1;
      lastPoints = row.points;
      lastRank = rank;
      // Meme cle que previousRanks : la fiche joueur (portee par les details,
      // pas encore par la ligne a ce stade), sinon le nom.
      const identity = cleanText(row.details[0]?.player_id) || normKey(row.player_name);
      const rankBefore = previousRanks.get(`${division}|${identity}`) ?? rank;
      computed.push({
        id: newId(),
        player_id: cleanText(row.details[0]?.player_id) || null,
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

function assertRankingDetailsMatch(rows) {
  const mismatches = rows
    .map((row) => {
      const detailTotal = row.details
        .filter((detail) => detail.is_retained)
        .reduce((sum, detail) => sum + parseRankingPoints(detail.points), 0);
      return {
        row,
        detailTotal,
        gap: parseRankingPoints(row.points) - detailTotal,
      };
    })
    .filter((entry) => entry.gap !== 0);

  if (mismatches.length) {
    const sample = mismatches.slice(0, 12).map(({ row, detailTotal, gap }) =>
      `${row.division} | ${row.player_name} | ranking ${row.points} | details ${detailTotal} | ecart ${gap}`
    ).join('\n');
    throw new Error(`Controle des meilleurs resultats impossible: ${mismatches.length} joueurs avec ecart.\n${sample}`);
  }
}

async function fetchAll(supabase, table, select, buildQuery) {
  const rows = [];
  const pageSize = 1000;
  for (let from = 0; from < 30000; from += pageSize) {
    let query = supabase.from(table).select(select).range(from, from + pageSize - 1);
    if (buildQuery) query = buildQuery(query);
    const { data, error } = await query;
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...(data ?? []));
    if ((data ?? []).length < pageSize) break;
  }
  return rows;
}

async function hasColumn(supabase, table, column) {
  const { error } = await supabase.from(table).select(column).limit(1);
  return !error;
}

function withOptionalFields(row, fields) {
  const optionalFields = new Set(['player_id']);
  return Object.fromEntries(Object.entries(row).filter(([key, value]) =>
    value !== null && value !== undefined && (!optionalFields.has(key) || fields.has(key))
  ));
}

async function deleteByDivision(supabase, table, division) {
  for (;;) {
    const { data, error } = await supabase.from(table).select('id').eq('division', division).limit(250);
    if (error) throw new Error(`${table}: ${error.message}`);
    const ids = (data ?? []).map((row) => row.id).filter(Boolean);
    if (!ids.length) break;
    const { error: deleteError } = await supabase.from(table).delete().in('id', ids);
    if (deleteError) throw new Error(`${table}: ${deleteError.message}`);
  }
}

// Supprime les details des anciens lots (tout sauf le lot qui vient d'etre publie).
async function deleteOldDetails(supabase, divisions, keepBatchId) {
  for (const division of divisions) {
    for (;;) {
      const { data, error } = await supabase.from('official_ranking_details').select('id').eq('division', division).neq('batch_id', keepBatchId).limit(250);
      if (error) throw new Error(`official_ranking_details: ${error.message}`);
      const ids = (data ?? []).map((row) => row.id).filter(Boolean);
      if (!ids.length) break;
      const { error: deleteError } = await supabase.from('official_ranking_details').delete().in('id', ids);
      if (deleteError) throw new Error(`official_ranking_details: ${deleteError.message}`);
    }
  }
}

async function insertChunks(supabase, table, payload, chunkSize) {
  // upsert (pas insert) : un chunk renvoye deux fois (retry reseau apres un
  // timeout cote client alors que la requete avait deja abouti cote serveur)
  // doit ecraser la meme ligne, pas en creer une copie. Deja vu se produire :
  // ~344 lignes en double trouvees dans "rankings" (meme joueur/points/rang,
  // meme updated_at a la milliseconde pres, id different) apres un recalcul.
  for (let i = 0; i < payload.length; i += chunkSize) {
    const { error } = await supabase.from(table).upsert(payload.slice(i, i + chunkSize), { onConflict: 'id' });
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}

async function main() {
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  console.log('1/5 Correction division vs sheet_name (import mal etiquete)...');
  // Le nom de feuille source (sheet_name) fait foi : au moins deux imports
  // Excel ont produit des lignes ou la colonne division ne correspond pas au
  // sexe indique par la feuille elle-meme (ex: "M250 - URBAN GB - APR 25 -
  // WOME" -> division="men" au lieu de "women"). On scanne TOUTE la table
  // plutot que de corriger un seul evenement connu en dur, pour attraper
  // aussi les futurs cas du meme genre sans intervention manuelle.
  const allSheetRows = await fetchAll(
    supabase,
    'historical_tournament_results',
    'id,sheet_name,division',
  );
  const idsToFix = [];
  for (const row of allSheetRows) {
    const sheet = String(row.sheet_name ?? '').toUpperCase();
    const div = String(row.division ?? '').toLowerCase();
    const sheetSaysMixed = /MIX/.test(sheet);
    const sheetSaysWomen = !sheetSaysMixed && /WOME/.test(sheet);
    const sheetSaysMen = !sheetSaysMixed && !sheetSaysWomen && /\bMEN\b/.test(sheet);
    const expected = sheetSaysMixed ? 'mixed' : sheetSaysWomen ? 'women' : sheetSaysMen ? 'men' : null;
    if (expected && div && expected !== div) idsToFix.push({ id: row.id, expected });
  }
  for (const division of DRY_RUN ? [] : ['men', 'women', 'mixed']) {
    const ids = idsToFix.filter((row) => row.expected === division).map((row) => row.id);
    if (!ids.length) continue;
    const { error } = await supabase
      .from('historical_tournament_results')
      .update({ division })
      .in('id', ids);
    if (error) throw error;
  }
  console.log(`   ${idsToFix.length} lignes corrigees.`);

  const period = computeFixedMauritiusPeriod();
  console.log(`2/5 Lecture resultats ${period.startIso} -> ${period.endIso}...`);
  const schema = {
    historicalPlayerIds: await hasColumn(supabase, 'historical_tournament_results', 'player1_id'),
    tournamentPlayerIds: await hasColumn(supabase, 'tournament_results', 'player1_id'),
    rankingsPlayerId: await hasColumn(supabase, 'rankings', 'player_id'),
    officialRankingsPlayerId: await hasColumn(supabase, 'official_rankings', 'player_id'),
    officialDetailsPlayerId: await hasColumn(supabase, 'official_ranking_details', 'player_id'),
  };
  const players = await fetchAll(supabase, 'players', 'id,first_name,last_name');
  const resolvePlayerId = createPlayerResolver(players);
  const hasEndDates = await hasColumn(supabase, 'tournaments', 'end_date');
  const hasEventEndDates = await hasColumn(supabase, 'historical_tournament_results', 'event_end_date');
  const endDates = new Map();
  if (hasEndDates) {
    for (const t of await fetchAll(supabase, 'tournaments', 'id,end_date', (q) => q.order('id'))) {
      if (t.end_date) endDates.set(t.id, String(t.end_date).slice(0, 10));
    }
  }
  const fetchStart = new Date(period.start); fetchStart.setDate(fetchStart.getDate() - 7);
  const fetchStartIso = `${fetchStart.getFullYear()}-${String(fetchStart.getMonth() + 1).padStart(2, '0')}-${String(fetchStart.getDate()).padStart(2, '0')}`;
  console.log(`   Date de reference = finale (${endDates.size} tournois avec date de fin${hasEventEndDates ? ', dates de fin des tableaux historiques lues' : ''})${period.monthly ? ' - fenetre mensuelle officielle' : ''}`);
  const historicalColumns = [
    'id','source_file','sheet_name','event_key','event_name','event_year','season','category','division',
    'junior_category','club_name','event_date','region','rank_label','rank_min','rank_max','team_name',
    'player1_name','player2_name','points',
    ...(schema.historicalPlayerIds ? ['player1_id','player2_id'] : []),
    ...(hasEventEndDates ? ['event_end_date'] : []),
  ].join(',');
  const historical = await fetchAll(
    supabase,
    'historical_tournament_results',
    historicalColumns,
    (query) => query.gte('event_date', fetchStartIso).lte('event_date', period.endIso).order('event_date', { ascending: false })
  );
  let inputs = historical.flatMap((row) => historicalToRankingInputs(row, endDates));

  try {
    const legacyColumns = schema.tournamentPlayerIds ? '*' : [
      'id','tournament_id','tournament_name','tournament_date','category','division','region','club_name',
      'rank','team_name','player1_name','player2_name','points','created_at',
    ].join(',');
    const legacy = await fetchAll(
      supabase,
      'tournament_results',
      legacyColumns,
      (query) => query.gte('tournament_date', fetchStartIso).lte('tournament_date', period.endIso)
    );
    inputs.push(...legacy.flatMap((row) => resultToRankingInputs(row, endDates)));
  } catch (error) {
    console.warn(`   tournament_results ignore: ${error.message}`);
  }
  // Un nom deja relie a une seule fiche dans les resultats (ex. nom court, alors
  // que la fiche porte le nom complet) garde ce lien pour les nouveaux resultats.
  const linkedIds = new Map();
  for (const row of inputs) {
    const id = cleanText(row.player_id);
    const key = normKey(row.player_name);
    if (id && key) linkedIds.set(key, (linkedIds.get(key) ?? new Set()).add(id));
  }
  const resolveId = (name) => {
    const ids = linkedIds.get(normKey(name));
    return resolvePlayerId(name) || (ids?.size === 1 ? [...ids][0] : null);
  };
  inputs = inputs.map((row) => ({
    ...row,
    player_id: cleanText(row.player_id) || resolveId(row.player_name),
    partner_id: cleanText(row.partner_id) || resolveId(row.partner_name),
  }));
  inputs = dedupeRankingInputs(inputs);
  inputs = dropDuplicatedEvents(inputs);
  console.log(`   ${inputs.length} lignes joueurs detectees.`);

  console.log(`3/5 Calcul des meilleurs resultats (Hommes/Dames: ${topResultsCount('men', period)}, Mixte: ${topResultsCount('mixed', period)}) et rangs...`);
  const previousRows = await fetchAll(
    supabase,
    'official_rankings',
    schema.officialRankingsPlayerId ? 'player_id,player_name,division,rank,batch_id,created_at' : 'player_name,division,rank,batch_id,created_at',
    (query) => query.order('created_at', { ascending: false }).limit(5000)
  );
  const latestBatch = String(previousRows.find((row) => row.batch_id)?.batch_id ?? '');
  const latestCreatedAt = String(previousRows[0]?.created_at ?? '').slice(0, 16);
  const previousRanks = new Map();
  for (const row of previousRows) {
    if (latestBatch && String(row.batch_id ?? '') !== latestBatch) continue;
    if (!latestBatch && latestCreatedAt && String(row.created_at ?? '').slice(0, 16) !== latestCreatedAt) continue;
    const division = normalizeRankingDivision(row.division);
    const name = cleanText(row.player_id) || normKey(canonicalPlayerName(row.player_name));
    const rank = Number(row.rank ?? 0);
    if (name && Number.isFinite(rank) && rank > 0) previousRanks.set(`${division}|${name}`, rank);
  }
  const rows = computeRankingRows(inputs, previousRanks, period)
    .filter((row) => !ONLY_DIVISIONS || ONLY_DIVISIONS.has(row.division));
  if (!rows.length) throw new Error('Aucun classement calcule.');
  assertRankingDetailsMatch(rows);

  if (DRY_RUN) {
    const published = await fetchAll(supabase, 'rankings', 'player_id,player_name,division,rank,points,tournaments_played');
    const publishedByKey = new Map(published.map((row) => [`${row.division}|${cleanText(row.player_id) || normKey(row.player_name)}`, row]));
    const changes = rows
      .map((row) => ({ row, before: publishedByKey.get(`${row.division}|${cleanText(row.player_id) || normKey(row.player_name)}`) }))
      .filter(({ row, before }) => !before || before.points !== row.points || before.tournaments_played !== row.tournaments_played);
    console.log(`DRY_RUN: ${rows.length} joueurs calcules, ${changes.length} changements de points/tournois (rien n'est ecrit).`);
    if (env.DRY_RUN_OUT) {
      fs.writeFileSync(env.DRY_RUN_OUT, JSON.stringify(rows.map(({ details, ...row }) => ({ ...row, details: details.map((d) => ({ event_date: d.event_date, reference_date: d.reference_date || d.event_date, event_name: d.event_name, category: d.category, club_name: d.club_name, rank: d.rank, rank_label: d.rank_label, partner_name: d.partner_name, tournament_id: d.tournament_id || null, points: d.points, is_retained: d.is_retained })) }))));
      console.log(`DRY_RUN: classement complet ecrit dans ${env.DRY_RUN_OUT}`);
      fs.writeFileSync(`${env.DRY_RUN_OUT}.period.json`, JSON.stringify({ startIso: period.startIso, endIso: period.endIso, monthly: Boolean(period.monthly) }));
    }
    for (const { row, before } of changes.sort((a, b) => a.row.division.localeCompare(b.row.division) || a.row.rank - b.row.rank)) {
      console.log(`${row.division} | ${row.player_name} | ${before ? `#${before.rank} ${before.points} pts (${before.tournaments_played})` : 'nouveau'} -> #${row.rank} ${row.points} pts (${row.tournaments_played})`);
    }
    return;
  }
  const divisions = Array.from(new Set(rows.map((row) => row.division)));
  const batchId = newId();
  const now = new Date().toISOString();

  // Les details sont publies AVANT le classement : la page joueur lit le dernier lot
  // de official_rankings puis les details de CE lot. Si le classement passait en
  // premier, la fiche s'ouvrait vide pendant toute l'ecriture des details.
  // Les anciens details ne sont supprimes qu'apres la bascule du classement.
  console.log('4/5 Publication details officiels (avant le classement)...');
  const rawDetails = rows.flatMap((row) => row.details.map((detail) => ({
    id: newId(),
    player_id: row.player_id,
    player_name: row.player_name,
    division: row.division,
    event_name: detail.event_name,
    event_date: detail.event_date,
    category: detail.category,
    club_name: detail.club_name,
    partner_name: detail.partner_name,
    rank_label: Number(detail.rank) > 0 && Number(detail.rank) < 999 ? `#${detail.rank}` : '',
    points: parseRankingPoints(detail.points),
    season: Number(detail.event_date.slice(0, 4)) || row.season,
    batch_id: batchId,
  })).map((row) => withOptionalFields(row, schema.officialDetailsPlayerId ? new Set(['player_id']) : new Set())));
  // historical_tournament_results et tournament_results decrivent parfois le
  // meme match reel avec un event_name different (import CSV vs nom du site)
  // -> dedupeRankingInputs() ne les fusionne pas toujours (event_key absent
  // d'un des deux cotes), et le meme resultat finit stocke deux fois ici.
  // Un joueur/division/date/points/rang/partenaire identiques ne peuvent pas
  // correspondre a deux matchs reels distincts : on ne garde qu'une ligne.
  const detailGroups = new Map();
  for (const detail of rawDetails) {
    const key = [detail.player_name, detail.division, detail.event_date, detail.points, detail.rank_label, detail.partner_name].join('|');
    const existing = detailGroups.get(key);
    if (!existing || (!/\((Hommes|Dames|Mixte)\)/i.test(existing.event_name) && /\((Hommes|Dames|Mixte)\)/i.test(detail.event_name))) {
      detailGroups.set(key, detail);
    }
  }
  const details = [...detailGroups.values()];
  const leanDetails = details.map((detail) => ({
    id: detail.id,
    player_name: detail.player_name,
    division: detail.division,
    event_name: detail.event_name,
    points: detail.points,
    season: detail.season,
    batch_id: detail.batch_id,
  }));
  try {
    await insertChunks(supabase, 'official_ranking_details', details, 500);
  } catch (error) {
    if (!String(error.message || '').includes('schema cache') && !String(error.message || '').includes('Could not find') && !String(error.message || '').includes('column')) {
      throw error;
    }
    await insertChunks(supabase, 'official_ranking_details', leanDetails, 500);
  }


  console.log('5/5 Publication rankings et official_rankings...');
  for (const division of divisions) {
    await deleteByDivision(supabase, 'rankings', division);
  }
  await insertChunks(supabase, 'rankings', rows.map((row) => withOptionalFields({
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
    updated_at: now,
  }, schema.rankingsPlayerId ? new Set(['player_id']) : new Set())), 250);

  for (const division of divisions) {
    await deleteByDivision(supabase, 'official_rankings', division);
  }
  await insertChunks(supabase, 'official_rankings', rows.map((row) => withOptionalFields({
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
  }, schema.officialRankingsPlayerId ? new Set(['player_id']) : new Set())), 250);
  await deleteOldDetails(supabase, divisions, batchId);

  const kate = rows.find((row) => row.division === 'women' && normKey(row.player_name) === 'KATE FOO KUNE');
  console.log(`OK: ${rows.length} joueurs, ${details.length} details, batch ${batchId}.`);
  if (kate) {
    console.log(`KATE FOO KUNE women: rank #${kate.rank}, points ${kate.points}, joues ${kate.tournaments_played}.`);
    console.log(kate.details.slice(0, 10).map((d) => `${d.event_date} | ${d.category} | ${d.event_name} | ${d.points}`).join('\\n'));
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
