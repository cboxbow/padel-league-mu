// Genere l'import des tournois 2027 dans la table Supabase `tournaments`
// a partir de src/data/mpl2027.ts. N'ecrit rien en base : le SQL est a executer
// dans Supabase > SQL Editor. Usage : node scripts/build-2027-import-sql.cjs
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const root = path.join(__dirname, '..');
const { code } = esbuild.transformSync(fs.readFileSync(path.join(root, 'src/data/mpl2027.ts'), 'utf8'), { loader: 'ts', format: 'cjs' });
const mod = { exports: {} };
new Function('module', 'exports', code)(mod, mod.exports);
const rows = mod.exports.MPL_TOURNAMENTS;
const events = mod.exports.MPL_EVENT_COUNT;
const ids = new Set(rows.map(r => r.id));
if (ids.size !== rows.length) throw new Error('Identifiants en double');
for (const r of rows) if (!/^2027-\d\d-\d\d$/.test(r.date)) throw new Error('Date invalide ' + r.id);
const q = v => (v == null || v === '' ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const values = rows.map(r => `  (${[r.id, r.name, r.club_id, r.club_name].map(q).join(', ')}, date ${q(r.date)}, date ${q(r.date)}, date ${q(r.end_date || r.date)}, ${[r.region, r.category, r.division, r.type].map(q).join(', ')}, 'upcoming', ${Number(r.max_teams)}, 0)`).join(',\n');
const out = path.join(root, 'supabase', 'saison-2027');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, '01_import_tournois_2027.sql'), `-- MPL 2027 : import de ${rows.length} tableaux (${events} epreuves) dans public.tournaments
-- Genere par scripts/build-2027-import-sql.cjs. Ne pas modifier a la main.
-- N'ajoute que des lignes 2027 : aucune ligne existante n'est modifiee.
-- Peut etre relance sans creer de doublon. En cas d'ecart, tout est annule.
begin;

insert into public.tournaments
  (id, name, club_id, club_name, tournament_date, date, end_date, region, category, division, tournament_type, status, max_teams, teams_registered)
values
${values}
on conflict (id) do nothing;

do $$
declare n integer;
begin
  select count(*) into n from public.tournaments where date between date '2027-01-01' and date '2027-12-31';
  if n <> ${rows.length} then
    raise exception 'Import annule : % tableaux 2027 trouves, ${rows.length} attendus', n;
  end if;
end $$;

commit;

select count(*) as tableaux_2027, min(date) as premier, max(date) as dernier
  from public.tournaments where date >= date '2027-01-01';
`);
fs.writeFileSync(path.join(out, '02_retour_arriere_tournois_2027.sql'), `-- MPL 2027 : retire les tableaux importes par 01_import_tournois_2027.sql.
-- A n'utiliser qu'avant toute inscription validee ou tout resultat 2027 (le script s'arrete sinon).
begin;
do $$
begin
  if exists (select 1 from public.registrations r join public.tournaments t on t.id::text = r.tournament_id::text where t.date >= date '2027-01-01')
     or exists (select 1 from public.tournament_results r join public.tournaments t on t.id::text = r.tournament_id::text where t.date >= date '2027-01-01') then
    raise exception 'Annule : des inscriptions ou des resultats 2027 existent deja';
  end if;
end $$;
delete from public.tournaments where id in (
${rows.map(r => '  ' + q(r.id)).join(',\n')}
);
commit;
`);
console.log(rows.length, 'tableaux,', events, 'epreuves');
