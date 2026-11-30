/* eslint-disable no-console */
// One-off: add results for 3 draws of 28/11/2026 (PDFs received 2026-11-30 in "11 RESULTS NOVEMBER 2026"):
//   t217h  Moka Rangers M25 Men          (file named "M50 MOKA RANGERS ... MEN" but the badge says M25)
//   t216h  Isla Padel Grand Baie M50 Men
//   t216f  Isla Padel Grand Baie M50 Women
// PDFs show no date; club, region, date come from the tournaments table.
// Verified beforehand: zero existing results for these tournament_ids.
const crypto = require('node:crypto');
const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://ooeusylgxnncyuluakwa.supabase.co';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_SERVICE_ROLE_KEY) { console.error('Missing SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const EVENTS = [
  {
    tournamentId: 't217h',
    pairs: [
      ['Theo Park', 'Tommaso Fortunato', 25],
      ['Jayteen Adnath', 'Yaz Rujbally', 18],
      ['Geoffrey Glover', 'Julien Paul', 16],
      ['Jonathan Wong', 'Neel Booth', 15],
      ['Viv Gujadhur', 'Lailesh Sidaya', 14],
      ['Theo Gelle', 'Matthew Lam', 13],
      ['Zain Patel', 'Faraz Ahamed', 12],
      ['Dip Soohinesh', 'Hishaam Salehmohamed', 11],
      ['Amrit Dindoyal', 'Kenny Fong', 10],
      ['Jean-Vincent Dacruz', 'Olivier Chavagnan', 9],
      ['Selwyn Moothy', 'Luigi Paumero Maury', 7],
      ['Akshay Rambhojun', 'Jatin Jankee', 5],
      ['Marouane Chebbi', 'Sarhan Guediche', 4],
      ['Ashfaaq Purahoo', 'Virish Seechurn', 3],
    ],
  },
  {
    tournamentId: 't216h',
    pairs: [
      ['Thomas Mousseron', 'Thomas Maujean', 50],
      ['Bryan Foo-Kune', 'Khim Lee Baw', 36],
      ['Tom Hagen', 'Levi Pelissier', 32],
      ['Michael Jones', 'Kelvin Jagloo', 30],
      ['Jordan Leung', 'Deny Cornette', 28],
      ['Nassim Sheikh Ali', 'Esteban Soodun', 26],
      ['Xavier Lagesse', 'Zaid Jeewon', 24],
      ['Sylvain Liotard', 'Sergei Vasilev', 22],
      ['Jean Christophe Lan', 'Didier Manuel', 20],
      ['Wallace Lewis', 'Enzo Veeren', 18],
      ['Damien Huntzinger', 'Christophe Tauzin', 14],
      ['Nicolas Rey (2)', 'Gregory Stacherski', 10],
      ['Viv Gujadhur', 'Alexandre Hurdowar', 8],
      ['Laurent Say', 'Loic Duflot', 6],
      ['Jeremy Nobels', 'Thomas Brunet', 4],
      ['Christophe Quinta', 'Thierry Benoiston', 2],
    ],
  },
  {
    tournamentId: 't216f',
    pairs: [
      ['Svetlana Sidorova', 'Lotticia Law Lam', 50],
      ['Meline Colas', 'Sienna Hardy', 30],
      ['Shamira Kaumaya', 'Anne-Sophie De La Gourner', 24],
      ['Dominique Savreux', 'Anne Laure Jeudy', 18],
      ['Irma Laas', 'Vanessa Descroizilles', 12],
      ['Sandrine Soulage', 'France Lini', 8],
      ['Christelle Coutarel', 'Florence Boulard', 4],
      ['Yulia Gomanova', 'Olga Verkhorubova', 2],
    ],
  },
];

async function main() {
  const ids = EVENTS.map(ev => ev.tournamentId);
  const { count, error: cErr } = await supabase.from('tournament_results').select('id', { count: 'exact', head: true }).in('tournament_id', ids);
  if (cErr) throw new Error(`count: ${cErr.message}`);
  if (count) throw new Error(`${count} resultats existent deja pour ces tournois - arret pour eviter les doublons`);

  const { data: tournaments, error: tErr } = await supabase.from('tournaments').select('id,name,tournament_date,club_name,region,category,division').in('id', ids);
  if (tErr) throw new Error(`tournaments: ${tErr.message}`);
  const byId = Object.fromEntries(tournaments.map(t => [t.id, t]));

  const trRows = [];
  const histRows = [];
  for (const ev of EVENTS) {
    const t = byId[ev.tournamentId];
    if (!t) throw new Error(`Tournoi introuvable: ${ev.tournamentId}`);
    console.log(`${ev.tournamentId}: ${t.name} | ${t.tournament_date} | ${t.club_name} | ${t.region} | ${t.category} ${t.division} | ${ev.pairs.length} paires`);
    ev.pairs.forEach(([p1, p2, points], i) => {
      const rank = i + 1;
      const id = crypto.randomUUID();
      const teamName = [p1, p2].map(n => n.trim().split(' ')[0].toUpperCase()).join('/');
      trRows.push({
        id, rank, player1_name: p1, player2_name: p2, points, team_name: teamName,
        tournament_id: t.id, tournament_name: t.name, tournament_date: t.tournament_date,
        category: t.category, division: t.division, region: t.region, club_name: t.club_name,
      });
      histRows.push({
        id, source_file: 'admin_results', sheet_name: t.name, event_key: t.id, event_name: t.name,
        event_year: 2026, season: 2026, category: t.category, division: t.division, junior_category: null,
        club_name: t.club_name, event_date: t.tournament_date, region: t.region,
        rank_label: `#${rank}`, rank_min: rank, rank_max: rank, team_name: teamName,
        player1_name: p1, player2_name: p2, points,
      });
    });
  }

  console.log(`Upsert tournament_results (${trRows.length} lignes)...`);
  const { error: trErr } = await supabase.from('tournament_results').upsert(trRows, { onConflict: 'id' });
  if (trErr) throw new Error(`tournament_results: ${trErr.message}`);
  console.log(`Upsert historical_tournament_results (${histRows.length} lignes)...`);
  const { error: histErr } = await supabase.from('historical_tournament_results').upsert(histRows, { onConflict: 'id' });
  if (histErr) throw new Error(`historical_tournament_results: ${histErr.message}`);
  const { error: statusErr } = await supabase.from('tournaments').update({ status: 'completed' }).in('id', ids);
  if (statusErr) throw new Error(`tournaments status: ${statusErr.message}`);
  console.log(`OK: ${trRows.length} paires ajoutees pour ${EVENTS.length} tableaux.`);
}

main().catch(err => { console.error('ECHEC:', err.message); process.exit(1); });
