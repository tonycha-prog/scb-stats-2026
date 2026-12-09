# Contexte du projet (à lire en premier)

Application de statistiques de l'équipe de volley **SCB** (Sporting Club de Bernay, Régionale 1 masculine poule B, FFVB), saison 2026/2027. Porteur du projet : Tony. Saisie des matchs : Antoine. Public du site : toute l'équipe.

## Les trois morceaux

| Morceau | Où | Rôle |
|---|---|---|
| Saisie | `saisie/index.html` → https://scb-stats-2026.vercel.app/saisie/ | Antoine saisit les stats pendant/après le match, set par set, puis enregistre dans la base. |
| Base | Supabase, projet `dglmohqqoidmdiirriul` | Tables `public.matchs`, `sets`, `stats_par_set`, `joueurs`. |
| Dashboard | `index.html` → https://scb-stats-2026.vercel.app/ | Lit la base et affiche les stats et les comptes rendus. |

Le dépôt GitHub `tonycha-prog/scb-stats-2026` est publié automatiquement par Vercel à chaque push sur `main`. Pas d'étape de build : deux pages HTML autonomes.

## Base Supabase

- On n'écrit **jamais** directement dans les tables depuis les pages : uniquement via les fonctions `save_match(code, payload)` et `add_player` (SECURITY DEFINER, protégées par un code de saisie qui ne doit pas être écrit dans le dépôt).
- `stats_par_set.bloc_touche` vaut `null` pour les matchs 1 à 3 (stat pas encore suivie) ; `poste` est nullable (les postes ne sont plus saisis).
- Toute suppression de match est archivée dans `private.archive_matchs` (déclencheur `archiver_avant_suppression`) ; `supabase/restaurer_match.sql` permet de restaurer une version.
- Scripts déjà appliqués : `supabase/etape1_archive_et_poste.sql`.
- Toute suppression ou modification de structure (DELETE, DDL) : demander l'accord de Tony avant.

## Page de saisie (`saisie/index.html`)

- Fonctionne hors ligne (état dans `localStorage`), envoi à la base avec `saveMatch()`.
- Confirmation obligatoire avant de remplacer un match déjà en base (un renvoi d'Antoine avait déjà écrasé des corrections).
- Bouton « + Nouveau match » (`startNewMatch`), modification date/adversaire/lieu (`editMeta`), export CSV.
- Plus de postes dans l'interface.

## Dashboard (`index.html`)

- d3 inline. Onglets : Équipe, Dernier match, Joueurs, Matchs, Comptes rendus, Stats brutes, Volleydex.
- **Aucune donnée en dur** : tout vient de la base. Si elle est injoignable, bandeau d'erreur (`#lx-down`) plutôt que des chiffres périmés. Le titre d'accroche (`drawTake`) est calculé.
- Carte « Notre championnat » (classement, prochain match, liste dépliable « Tous nos matchs ») depuis `calendrier/ffvb.json`.
- Indicateurs clés : coefficient points/fautes (`drawPF`, légende cliquable), blocs par set, tuiles.
- Onglet Comptes rendus : historique, frise des focus d'entraînement, tableaux de comparaison avec les matchs précédents, super-pouvoirs. Onglet Joueurs : « Le palmarès de chacun ».

## Volleydex (onglet de trophées, style arcade)

- Fichiers : `volleydex/trophees.json` (catalogue : 70 trophées, 10 familles, seuils, fiches d'entraînement), `volleydex/icones.json` (une icône par trophée, game-icons.net, licence CC BY 3.0 : garder la mention en bas de l'onglet), `volleydex/volleydex.js` (calcul + affichage), `volleydex/volleydex.css`.
- Tout est calculé à chaque chargement depuis `stats_par_set` (aucun trophée stocké). Présent à un match = au moins une ligne de stats dans ce match.
- « Mieux classé » : rang de l'adversaire et le nôtre à la veille du match, champs `rang_adv` / `notre_rang` des matchs de `calendrier/ffvb.json` (sinon classement courant). Les remplir à chaque mise à jour du classement.
- Seuils calibrés le 01/12/2026 sur 7 matchs + simulation de fin de saison : ~40 % des trophées aujourd'hui pour les plus actifs, 47 à 75 % en fin de saison. Si c'est trop facile, ajouter des niveaux « légende » aux familles qui s'arrêtent à l'or.
- Choix de Tony : style arcade, noms ludiques puis accomplissement, fiche (popup) avec missions d'entraînement, trophées collectifs pour tous les présents.
- Armoire à trophées en haut du profil : icônes des trophées débloqués, du plus rare au plus courant, sur des étagères ; ceux débloqués au dernier match du joueur brillent.
- Nouvelles quêtes (07/12/2026) : à l'ouverture du Volleydex, écran « QUÊTE DÉBLOQUÉE ! » une seule fois par appareil (trophées déjà vus dans `localStorage`, clé `vdx-vus` ; première visite = quêtes du dernier match), puis les trophées tombent dans l'armoire et les compteurs sautent. Bandeau défilant en haut du dashboard (`#vdx-tick`) : « PRÉNOM : DÉBLOQUÉ « quête » » pour le dernier match. Carte « Quêtes débloquées pendant ce match » dans Dernier match et Comptes rendus, calculée en direct par `VOLLEYDEX.unlockedAt(match_id)` (rien dans `index.json`). Animations coupées si le téléphone réduit les animations.
- Vue « Classement » (demandée par Tony le 01/12/2026) : joueurs classés par nombre de trophées, égalités départagées par légende, or, argent. C'est la seule exception voulue à la règle « ne jamais comparer deux joueurs » ; elle ne s'applique pas aux comptes rendus.

## Définitions des indicateurs (identiques en JS et en Python)

- Points marqués = aces + attaques gagnantes + points au bloc. Fautes = fautes de service + fautes d'attaque + autres fautes.
- `coeff_pf` = points marqués / fautes (affiché « sans faute » si aucune faute).
- `blocs_set` = (points au bloc + ballons touchés au bloc) / sets, calculé seulement sur les matchs où la stat était suivie (à partir du match 4).
- Arrondis « au plus proche, 0,5 vers le haut » dans les deux langages.

## Comptes rendus de match

Procédure complète et règles d'écriture : **`analyses/REGLES.md`**. En bref : quand Tony annonce un match enregistré, on interroge la base (`analyses/requete_donnees.sql`), on calcule les faits avec `analyses/faits.py`, on rédige avec des références `{{…}}` (aucun chiffre en dur), le script valide puis écrit `analyses/index.json`, et on publie directement (pas de brouillon). Le calendrier et le classement sont dans `calendrier/ffvb.json`, mis à jour depuis le site de la FFVB quand il est accessible.

## Choix faits avec Tony (à respecter)

- Ton positif, pour toute l'équipe ; jamais de poste ni de rôle ; ne jamais comparer deux joueurs ; ne pas spéculer sur les absences.
- Pas de nombre minimal d'actions affiché à l'écran ; colonne figée = adversaire dans les tableaux de matchs.
- Ne rien supprimer ni réécrire dans la base sans accord explicite.

## Pistes en attente (rien n'est lancé)

1. **Attaques contrées dans le coefficient points/fautes** : les compter comme fautes (option A) et/ou ajouter un duel « points gagnés seuls, nous / eux » (option B). En attendant la décision de Tony, on garde la définition actuelle.
2. **Plan d'optimisation, étapes 2 à 4** (l'étape 1 est faite : accroche calculée, plus de données de secours, nettoyage) :
   - une seule définition des indicateurs partagée entre le dashboard et `faits.py` ;
   - vitesse de chargement (d3 et requêtes) ;
   - outillage de tests et de vérification.
3. Classement FFVB : mis à jour le 01/12/2026, avec le rang des deux équipes à la veille de chacun de nos matchs (recalculé depuis tous les résultats de la poule).
4. ~~Volleydex dans les comptes rendus~~ : fait le 07/12/2026 côté dashboard (carte calculée en direct), pas dans `faits.py`.

## Pour une nouvelle conversation avec Claude

Rattacher le dépôt `tonycha-prog/scb-stats-2026` (accès push) et le connecteur Supabase, lire ce fichier puis le code concerné avant toute modification. Tester les pages (Playwright) avant de pousser.
