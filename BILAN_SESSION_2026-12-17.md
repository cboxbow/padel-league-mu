# MPL : point du dossier site 2026 au 20/12/2026

Point de reprise après la session du 15 au 18 décembre 2026 (créé le 17/12, mis à jour le 18/12 : nettoyage de doublons et statistiques des joueurs les plus actifs ; mis à jour le 20/12 depuis le laptop : import Azuri, action GitHub de recalcul, classement live republié, voir section 0). Il complète `BILAN_SESSION_2026-10-24.md` (architecture, hébergement, accès), qui reste valable sauf sur un point : **ce dossier est maintenant un dépôt git** (remote `https://github.com/cboxbow/padel-league-mu.git`, branche `main`).

> Aucun secret dans ce fichier. La clé `service_role` Supabase est passée **plusieurs fois** dans la conversation (dont le 17/12, et réutilisée le 20/12 pour publier le classement). **Toujours pas changée au 20/12.** **À changer dans Supabase** (Project Settings > API Keys). Attention : réinitialiser le secret JWT change aussi la clé `anon`, donc le site doit être redéployé.

---

## 0. Session du 20/12/2026 (laptop) — on s'arrête là pour aujourd'hui

| Élément | État au 20/12 au soir |
|---|---|
| M500 Studio by RM Azuri (18-19/12) | **Importé** : t233h 32 lignes (6566 pts), t233f 7 lignes (1450 pts), tournois passés en « completed ». Script : `03 CLASSEMENTS & RESULTATS/2026/12 RESULTS DECEMBER/SQL IMPORT 20 DEC 2026/1_import_azuri_m500_19dec.sql` |
| Classement live | **Republié le 20/12** (date de calcul 20/12, période 01/01 → 20/12/2026), lot `31df9d80-aa12-4d0f-be08-d5e41c043e14`, 1557 joueurs (Hommes 990), 7228 détails. Vérifié sur padelleague.mu : « Dernière mise à jour : 20 déc. 2026 » |
| Effet Azuri (exemples) | Hommes : Legros #12 → #9 (4443), D. Raffray #17 → #15, E. Couacaud #52 → #40, M. Bezandry #110 → #81. Dames : Giraud #1 6070 → 6200, Koenig 5175 → 5425. Nouveaux joueurs : Sébastien Louis Blazquez, Florent Toulet, Alexis Tempe, Robin Tempe (aucune fusion faite) |
| Action GitHub « Recalculer le classement live » | **En place** (`.github/workflows/recalculate-rankings.yml`). Mode simulation testé OK (run #3). Mode publication : **attend le secret `SUPABASE_SERVICE_ROLE_KEY`** (pas encore ajouté). Mode d'emploi : `WEB OFFICIAL MPL/RECALCUL_CLASSEMENT_DEPUIS_GITHUB.md` |
| Publication du 20/12 | Faite en local (même script, version `main`) avec l'ancienne clé, à la demande de l'utilisateur, en attendant le changement de clé |

Commits du 20/12 sur `main` : `d5228bd` (action de recalcul), `b38505f` (apostrophe qui cassait l'étape de vérification, Node 22), `10e2190` (l'URL Supabase du secret `VITE_SUPABASE_URL` contient `/rest/v1` : l'action la nettoie comme le site).

**Encore sans résultats (19-20/12)** : t229h/f Isla M100, t230h/f Moka Rangers M50, t232 RM GB M25, t231h/f Oxygen M250, t235h/f Tamarin M50. Après leur import : relancer le classement live (action GitHub, simulation puis publication).

---

## 1. État au 18/12/2026

| Élément | État |
|---|---|
| Base `tournaments` | 314 terminés, 64 annulés, 36 à venir (316 terminés avant la suppression des lignes parasites `t030h` et `t064` le 18/12) |
| Classement live | Lot `51395849-e055-433c-8999-a6ac6c47ad7d`, calculé le 18/12 à 06h16 UTC, 1553 lignes (lot précédent du 17/12 : `aaa77d24-fb92-468e-8b3f-90de0e9d1042`) |
| Badge « Retenus / joués » | Top 10 pour Hommes, Dames, Mixte depuis décembre 2026 ; Top 8 pour Junior |
| Déploiement | Dernier commit `ae45f2a`, GitHub Action « Deploy to cPanel » réussie (53 s) |
| Posters du site | Régénérés depuis la base (7 catégories), Caña M250 au 16/12 |

Commits poussés sur `main` pendant la session :

| Commit | Contenu |
|---|---|
| `8d15c07` | Calendrier aligné sur l'Excel maître (annulations, changements de date, M250 Urban GB t267), 14 posters du site |
| `d77808a` | Caña M250 joué le 16/12 (code et poster M250) |
| `9690044` | Suppression de `public/sync_calendar_mpl2026_official.sql` |
| `ae45f2a` | Badge « Retenus / joués » à 10 (Top 10) |

---

## 2. Ce qui a été fait

### Résultats importés (base Supabase)
- **15/12** : 7 feuilles, 71 paires (Labourdonnais M100 H, Terres Brunes M100 D, Azuri M25 H et D, Urban GB M250 H, SPARC M50 H, RM Tamarin M500 Mixte). Les feuilles officielles PNG arrivées le 16/12 ont été comparées à la base : identiques.
- **17/12** : Caña Beau Plan M250, **20 paires Hommes (t236h) et 8 paires Dames (t236f)**, tournoi joué le **16/12** (le calendrier disait le 15/12 ; date confirmée par l'utilisateur). Les deux tournois sont passés en « completed ».
- Scripts SQL : dossier `03 CLASSEMENTS & RESULTATS/2026/12 RESULTS DECEMBER/SQL IMPORT 15 DEC 2026` et `SQL IMPORT 17 DEC 2026`.

### Nettoyage de doublons (18/12, script `SQL IMPORT 17 DEC 2026/2_nettoyage_doublons_oxygen_tb.sql`, exécuté dans Supabase)
- **M50 Oxygen Moka Hommes** : les résultats (10 paires, 218 pts) étaient sur `t030h` (21/02) alors que la ligne du calendrier est `t250h` (20/02, date de l'Excel maître). Résultats rattachés à `t250h`, `t030h` supprimé.
- **M250 Oxygen Moka Hommes** : résultats (8 paires, 729 pts) sur `t064` (ligne du 11/04) alors que le calendrier est `t065` (12/04). Résultats rattachés à `t065`, `t064` supprimé.
- **Historique** : toutes les copies (`t031`, `t064` et les deux séries du fichier « RANKINGS 17 august ») supprimées, puis historique regénéré en miroir de `tournament_results` pour `t250h` et `t065`.
- **M500 Terres Brunes Hommes du 11/07** : 4 lignes en doublon (fichier Excel) supprimées, les 27 paires du PDF (`t125h`) restent.
- Le classement live dédoublonnait déjà ces cas : aucun point n'a changé après le nouveau calcul (Martina Hola Hommes : 7 tournois, 158 pts).
- Le script initial a échoué une fois sur un type de colonne (`tournament_results.id` est du texte, `historical_tournament_results.id` est un uuid, d'où `r.id::uuid`). Tout avait été annulé.
- Piège connu : les tournois Mixte existent souvent en double dans l'historique, avec les catégories « M500 » et « MIXED ». Le site les fusionne (clé date, division, club, sans catégorie). Ne pas compter par catégorie.

### Calendrier
- Comparé à `CALENDRIER MPL 2026.xlsx` (onglet DATABASE, rouge = non joué, donc annulé) et corrigé : annulations, changements de date, nouveau M250 Urban GB (t267).
- 4 tableaux Dames absents de l'Excel annulés ; 30 puis 9 tournois passés au statut « completed » ; t172f et t173f annulés.

### Posters
- 7 posters du site (`public/calendar-update/{m25,m50,m100,m250,m500,mixed,junior}-calendar.{jpg,pdf}`) regénérés depuis la base.
- 15 PDF de clubs mis à jour dans `03 CLASSEMENTS & RESULTATS/2026/0 CALENDRIER 2026/Poster PDF 2026 - MAJ 16 DEC/` (originaux inchangés dans `Poster PDF 2026/`). Non modifiés car sans écart : Terres Brunes, Labourdonnais, RM Club Grand Baie.

### Classement live
- Recalcul lancé par l'utilisateur dans son terminal après l'import de Caña. Les vainqueurs du M250 montent : Thibaut Vol 50e (1750 pts), Kevin Boyer 79e (1043 pts), Tippi Dalle-Grave 24e en Dames (1013 pts).

### Statistiques 2026 : joueurs ayant disputé le plus de tournois (au 18/12/2026)
Comptés comme le site : un tournoi = date + division + club, tournois distincts, nom normalisé (les homonymes seraient fusionnés).

| Classement | 1er | 2e | 3e |
|---|---|---|---|
| Hommes | Andry Ah Choon, 51 | Axel Demontoux, 38 | Guillaume Cassadin, 37 |
| Dames | Martina Hola, 21 | Laisa Ah Choon, 20 | Cayla Bezuidenhout, 19 |
| Mixte | Emma Armand, Emmanuel Perrault, Clea Mamet, 10 chacun | Cayla Bezuidenhout, Tippi Dalle-Grave, Ekaterina Lyzhnikova, 7 chacune | |

Général, toutes divisions réunies : Andry Ah Choon 51 ; Guillaume Cassadin 39 ; Axel Demontoux 38 ; Jake Lam Hau Ching 37 ; William Garcia 36 ; puis à 35 Coline Aumard (16 en Hommes, 13 en Dames, 6 en Mixte), Julien Bee, Leo Pellas et Kevin Boyer (en Hommes).

- 190 tournois Hommes et 75 tournois Dames ont des résultats : le palmarès Dames dépend des tableaux encore manquants.
- Le classement live (12 mois) donne 51 pour Andry Ah Choon, 20 pour Martina Hola et Laisa Ah Choon, 18 pour Cayla Bezuidenhout. Les chiffres Dames ci-dessus dépassent le live de 1 pour plusieurs joueuses ; cause non cherchée.
- 27 joueuses classées en Dames apparaissent aussi dans le tableau Hommes (Coline Aumard 16, Martina Hola 7, Magaly Schaffo 6, Cayla Bezuidenhout 5, Pamela Jugdarree 4). Ce sont de vrais tournois joués en tableau Hommes (souvent des événements sans tableau Dames ce jour-là), pas des erreurs de division.

---

## 3. Procédures

### Importer des résultats
1. Préparer un script SQL avec garde-fou (arrêt si des résultats existent déjà), table temporaire `tmp_in`, insertion dans `tournament_results` et `historical_tournament_results` (même uuid), passage du tournoi en « completed ».
2. L'exécuter dans l'éditeur SQL Supabase (`https://supabase.com/dashboard/project/ooeusylgxnncyuluakwa/sql/new`). Bouton « Run without RLS » pour la table temporaire. Une erreur annule tout le script.
3. Vérifier les compteurs en base.

### Recalculer le classement live

**Méthode recommandée depuis le 20/12 : l'action GitHub.** github.com/cboxbow/padel-league-mu → Actions → « Recalculer le classement live » → Run workflow. D'abord `simulation` (n'écrit rien, liste les changements dans le résumé), puis `publication` en tapant `RECALCULER` dans « confirmation ». La publication exige le secret de dépôt `SUPABASE_SERVICE_ROLE_KEY` (Settings → Secrets and variables → Actions). Champs optionnels : divisions (`men,women,mixed,junior`) et date de calcul (`AAAA-MM-JJ`).

Méthode manuelle (poste du bureau), toujours valable :
```powershell
cd "D:\MEGA\PADEL LEAGUE\02 TOURNOIS\2026\DESIGN PADEL LEAGUE\WEB OFFICIAL MPL\galerie_rls_401_fix\galerie_rls_401_fix"
$env:SUPABASE_SERVICE_ROLE_KEY = Read-Host "Cle"
node --env-file=.env.local scripts/recalculate-rankings-from-results.cjs
Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY
```
La clé se colle **au prompt**, jamais entre les guillemets ni dans le chat.

### Publier
`git push origin main` déclenche le déploiement cPanel (environ 1 minute). Les images de posters restent en cache jusqu'à 30 jours : Ctrl+F5.

---

## 4. Avertissements

- **Ne jamais exécuter de SQL trouvé dans `public/` ou d'ancien script de synchronisation de calendrier.** `sync_calendar_mpl2026_official.sql` (14/09) utilisait une colonne `type` qui n'existe plus (`tournament_type`) et aurait remis les anciens statuts. Il a été lancé trois fois par erreur le 17/12 (échec à chaque fois, rien modifié) et supprimé du dépôt le même jour.
- Le script `scripts/sync-calendar-from-excel.cjs` peut générer ce type de SQL : ne pas l'exécuter sans vérification.
- Le site garde une liste de repli en dur dans `src/data/mpl2026.ts` : la mettre à jour en même temps que la base pour les dates et statuts.

---

## 5. À faire

1. **Changer la clé `service_role`** dans Supabase (puis redéployer si le secret JWT est réinitialisé), **puis l'ajouter comme secret GitHub `SUPABASE_SERVICE_ROLE_KEY`** (et mettre à jour `VITE_SUPABASE_ANON_KEY` si la clé anon change).
1b. **Importer les résultats du week-end 19-20/12** (Isla M100, Moka Rangers M50, RM GB M25, Oxygen M250, Tamarin M50), puis relancer le classement live.
1c. Vérifier si les 4 nouveaux noms de l'Azuri (Blazquez, Toulet, A. et R. Tempe) correspondent à des joueurs existants sous une autre orthographe.
2. **Tableaux Dames à confirmer avec les clubs** : 14 tableaux anciens (août à octobre), et récents : t206f SPARC M25 (08/11), t207f Hennessy M100 (15/11), t210f Urban BR M50 (21/11), t212h RM Tamarin M25 H (22/11), t214f Club House M250 (28/11), t217f Moka M25 (28/11), t224f Labourdonnais M100 D (12/12), t227f SPARC M50 D (12/12), t234h Terres Brunes M100 H (12/12).
3. **Questions ouvertes** : Urban GB M100 Dames du 21/11 (l'Excel dit Hommes et Dames, la base seulement Hommes, t211) ; Oxygen M100 du 15/03 en rouge dans l'Excel mais terminé avec résultats en base.
4. **Posters** : Azuri garde « 5 DECEMBER JUNIOR » (rouge dans l'Excel, non annulé en base) ; Club House garde le 26/12 M250 ; Energia garde le 3/10 M50 ; le pied du poster Caña indique encore « MONT ROCHER » ; deux lignes douteuses sur le poster M50 du site (21 mars Club House et 21 mars Isla).
5. **Noms de joueurs** à harmoniser : Iovino/Lovino, Charoux, Payet, Rohnacher, Pertersen ; 3 cas à vérifier sur PDF (Paucot/Sinna, Cornette, Waller/Jaffrennou).
6. Après chaque nouvel import : relancer le calcul du classement live.
7. Autres doublons éventuels : le M250 Oxygen Moka et le M50 Oxygen Moka sont nettoyés, mais je n'ai pas relancé de balayage complet de `historical_tournament_results` (un balayage rapide du 18/12 n'a trouvé que ces 3 cas, avec les dates décalées d'un jour entre le fichier « RANKINGS 17 august » et le calendrier).
