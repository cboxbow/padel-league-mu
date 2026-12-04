/* eslint-disable no-console */
// One-off: add results for 2 draws whose PDFs arrived on 2026-12-04 in "11 RESULTS NOVEMBER 2026":
//   t214h  Club House Black River M250 Men (28/11)  - PDF header says "Club House - Tamarin"
//   t219h  Studio by RM Azuri M250 Men (29/11)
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
    tournamentId: 't214h',
    pairs: [
      ['Fedor Lyzhnikov', 'Andrey Shevchenko', 250],
      ['Cameron De Robillard', 'Samuel Desjardins', 175],
      ['Pierre Gadait', 'Sebastien Motte', 150],
      ['Kirill Lyzhnikov', 'Guillaume Cassadin', 138],
      ['William De Robillard', 'Przemek Palczynski', 113],
      ['Fabrice Noguera', 'Xavier Mamet', 100],
      ['Axel Demontoux', 'Hugo Curt', 88],
      ['Thomas Renneteau', 'Pierre Charpentier', 75],
      ['Philippe Cavaignac', 'Bertrand Cavaignac', 63],
      ['Johann Hacklbauer', 'Edgar Timmermans', 53],
      ['Kevin Blanc', 'Joachim Wuilmet', 45],
      ['Gregory Vayre', 'Jess Samuelian', 38],
      ['Alexis Yon', 'Emile Gustin', 25],
      ['Max Muller', 'Romain Beltrando', 13],
      ['Franck Baque', 'Bertrand Vercamer', 8],
      ['Roger Dupont', 'Olivier Mamet', 3],
    ],
  },
  {
    tournamentId: 't219h',
    pairs: [
      ['Adam Auckland', 'Pierre Lebreton', 250],
      ['Kevin Boyer', 'Jake Lam Hau Ching', 175],
      ['Sanjay Delaporte', 'Leo Pellas', 150],
      ['Julien Bee', 'Noa Bee', 138],
      ['Axel Demontoux', 'Pierre-Yves Delabre', 113],
      ['Emile Gustin', 'Nathan Currimjee', 100],
      ['Victor Lagesse', 'Tristan Lagesse', 82],
      ['Stephane Herve', 'Loic Mamet', 82],
      ['Coline Aumard', 'Philipp Demidoff', 63],
      ['Max Schaffo', 'Guillaume Cassadin', 53],
      ['William Garcia', 'Enzo Garcia', 45],
      ['Charlie Goupil', 'Hirad Tabibi', 38],
      ['Hicham Rharbaoui', 'Antoine Bosseler', 25],
      ['Tom Schaffo', 'Julien Hue', 13],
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
