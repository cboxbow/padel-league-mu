/* eslint-disable no-console */
// One-off: add results for 5 draws whose PDFs arrived on 2026-12-08 in "12 RESULTS DECEMBER":
//   t220h  Energia Pointe aux Canonniers M250 Men (05/12)
//   t222   Urban Sport Grand Baie M25 Men          (05/12)
//   t221h  Urban Sport Black River M100 Men        (05/12)
//   t223h  I Padel by RM Port Chambly M50 Men      (06/12)
//   t213   Cana Beau Plan M100 Men - the calendar had it on 28/11; it was played on 04/12/2026
//          (confirmed by MPL), so t213 is moved to 2026-12-04 first (mpl2026.ts and the sync SQL are edited alongside).
// PDFs show no date; club, region, date come from the tournaments table.
// Verified beforehand: zero existing results for these tournament_ids.
const crypto = require('node:crypto');
const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://ooeusylgxnncyuluakwa.supabase.co';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_SERVICE_ROLE_KEY) { console.error('Missing SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const CANA_NEW_DATE = '2026-12-04';

const EVENTS = [
  {
    tournamentId: 't220h',
    pairs: [
      ['Mathieu Vallet', 'Nathan Currimjee', 250],
      ['Aaron Sanchez', 'Emile Gustin', 163],
      ['Stephane Herve', 'Pierre Mouton', 138],
      ['Brice Lescroart', 'Axel Demontoux', 125],
      ['Axel Bellancourt', 'Stephane Thomas', 88],
      ['Clinton Ellis', 'Jean Christophe Schaffo', 63],
      ['Kevin Boyer', 'Adam Auckland', 50],
      ['Florian Manson', 'Julien Hue', 38],
      ['Gregory Vayre', 'Jess Samuelian', 25],
      ['Sanjay Delaporte', 'Pierre-Yves Delabre', 13],
      ['Max Schaffo', 'Noa Bee', 8],
      ['Charlie Goupil', 'Victor Ravier', 3],
    ],
  },
  {
    tournamentId: 't222',
    pairs: [
      ['Sergei Vasilev', 'Sylvain Liotard', 25],
      ['Adrien Schwarz', 'Thomas Rousset', 18],
      ['Enzo Fressart', 'Levi Pelissier', 16],
      ['Gustave Morand', 'Michael Ziganek', 15],
      ['Michel Maurel', 'Samuel Obert', 14],
      ['Rafael Lebrasse', 'Yohance Deora', 13],
      ['Marouane Chebbi', 'Sarhan Guediche', 12],
      ['Christophe Quinta', 'Eric Thoreux', 11],
      ['Nicolas Rey (2)', 'Nicolas Aznavour', 10],
      ['Liam Mills', 'Yasin Essak', 9],
      ['Jeff Garcia', 'Leo Garcia', 7],
      ['Alberto Ronchi', 'Thierry Micalet', 5],
    ],
  },
  {
    tournamentId: 't221h',
    pairs: [
      ['Max Muller', 'Matthieu Gossart', 100],
      ['Alexis Yon', 'Kevin Blanc', 65],
      ['Fedor Lyzhnikov', 'Alexandre Jean Pierre', 55],
      ['Seth Simpson', 'Jesse Kyle', 50],
      ['Franck Baque', 'Philippe Cavaignac', 35],
      ['William Garcia', 'Enzo Garcia', 25],
      ['Abdullah Toorawa', 'Uzayr Joonus', 20],
      ['Ekaterina Lyzhnikova', 'Frederique Oxenham', 15],
      ['Thierry Nicolas', 'Sebastien Lye', 10],
    ],
  },
  {
    tournamentId: 't223h',
    pairs: [
      ['Hugues Trijasse', 'Levi Pelissier', 50],
      ['Darren Li', 'Coline Aumard', 34],
      ['Dean Li', 'Richie Wan', 30],
      ['Aleksei Grigorev', 'Gary Lan', 26],
      ['Eric Laporte', 'Gregory Vayre', 22],
      ['Tony Leung', 'Michael Jones', 18],
      ['Jean David Martinet', 'Julien Paul', 14],
      ['Aldric Meneghel', 'Edouard Bizot', 10],
      ['Daryl Lan', 'Brian Lam', 8],
      ['Gregory Rose', 'Amaury Nicolin', 6],
      ['Clement Molina', 'Didier Liennel', 4],
      ['Jonathan Wong', 'Neel Booth', 2],
    ],
  },
  {
    tournamentId: 't213',
    pairs: [
      ['Joffrey Chabanne', 'Axel Bourdet', 100],
      ['Max Schaffo', 'Noa Bee', 65],
      ['Ibrahim Dala', 'Andre Gerard', 55],
      ['Pierre Clarenc', 'Paul Doger De Speville', 50],
      ['Gary Lan', 'Adrien Wong', 35],
      ['Bryan John Chuan', 'Andry Ah Choon', 25],
      ['Johan Espitalier Noel', 'Tristan Wiehe', 20],
      ['Joey Foo Kune', 'Angelo Galuppi', 15],
      ['Gaspard Hippert', 'Romain Clarenc', 10],
      ['Lucas Hirigoyen', 'Thomas Baeumlin', 5],
      ['Guillaume Lefebure', 'Edouard Masse', 3],
      ['Lucas Sanier', 'Sacha Sanier', 1],
    ],
  },
];

async function main() {
  const ids = EVENTS.map(ev => ev.tournamentId);
  const { count, error: cErr } = await supabase.from('tournament_results').select('id', { count: 'exact', head: true }).in('tournament_id', ids);
  if (cErr) throw new Error(`count: ${cErr.message}`);
  if (count) throw new Error(`${count} resultats existent deja pour ces tournois - arret pour eviter les doublons`);

  const { error: dErr } = await supabase.from('tournaments').update({ tournament_date: CANA_NEW_DATE, date: CANA_NEW_DATE }).eq('id', 't213');
  if (dErr) throw new Error(`t213 date: ${dErr.message}`);
  console.log(`Cana Beau Plan M100 (t213) -> ${CANA_NEW_DATE}`);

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
