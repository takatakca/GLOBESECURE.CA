# GLOBESECURE.CA — RELÈVE OPÉRATIONNELLE

## 1er janvier 2027 — rapport de rondes par période, brouillon lié à #9

Signé Codex 57244799 pour Taktak. [Réservation](https://github.com/takatakca/takatak-v1/issues/675#issuecomment-8293394228) et [suivi](https://github.com/takatakca/takatak-v1/issues/675#issuecomment-8293432539). Branche `codex/globesecure-patrol-period-57244799` depuis `967891d926d2c54865a63202a2ff8182b9239464`, dernier commit de code `7d3dcc2338be1af12876b1c75809fd54d33e5e70`.

Les dates de début et de fin s’appliquent à l’échéance du contrôle, en heure de Montréal. La lecture conserve la règle des sept jours depuis la fin de l’affectation. L’API accepte une paire de dates complètes ou la vue habituelle. Le CSV utilise les dates appliquées et garde ses horodatages UTC. Au-delà de 200 contrôles, le rapport indique de réduire la plage et n’exporte aucune liste partielle. Pour une journée dépassant ce seuil, voir les tranches d’une heure du brouillon #13 ci-dessous.

Le formulaire de création et le rapport peuvent signaler une erreur indépendamment. Il reste à paginer le répertoire des points de contrôle au-delà de 200 points. Lors de la revue croisée avec #12, conserver le décompte « À replanifier » et les deux conditions de masquage dans `PatrolScheduleManager.jsx`.

Taktak pourra vérifier après autorisation les dates, le passage à l’heure avancée, les limites de 200 et 201 lignes, le renouvellement des données avec filtre, l’isolation et le CSV. Tests écrits, relecture statique seulement. Aucun test, build, CI, changement de base, envoi, déploiement ou fusion. G-01 à G-08 intacts.

## Passe du 2026-12-10 (Taktak) — SMTP, caméra QR, Coolify

**Base vérifiée :** `main` = `010d6fb9bd82e8d026e9a12e21a6136b909bfa08` (CI `success`), PR #2 ouverte (docs, revue Trackforce, CI `verify` verte), aucune issue ouverte (#1 fermée « not_planned », rien de réalisé). Branche de cette passe : `taktak/smtp-camera-coolify-2026-12-10` — **non fusionnée, non déployée**.

Fait et vérifié localement (Node 22) :
1. **Resend retiré, SMTP seulement** (`lib/mailer.mjs`, nodemailer MIT-0) pour `/api/contact` et `/api/careers` ; pages et API utilisent la même décision `intakeReady()`. STARTTLS obligatoire par défaut, TLS ≥ 1.2, texte clair refusé hors relais local, destinataire unique validé (aucune injection d'en-tête), 201 seulement si le relais accepte le destinataire.
2. **Bogue corrigé :** l'en-tête `Permissions-Policy: camera=()` bloquait la caméra en production, donc le lecteur QR des rondes (`AgentPatrol.jsx`, `getUserMedia`) ne pouvait pas fonctionner. Désormais `camera=(self)` ; micro toujours bloqué.
3. **Prêt pour Coolify :** `Dockerfile` (tests + build dans l'image, non-root, HEALTHCHECK `/api/health`, SHA via `SOURCE_COMMIT`), `.dockerignore`, migrations incluses mais jamais lancées au démarrage. Image construite et testée le 2026-12-12 avec une image de base de substitution (voir « Reprise du 2026-12-12 » ci-dessous).
4. Preuves : `npm test` 84/84 ; `next build` OK ; serveur standalone compilé + relais SMTP local : soumission 201, candidature 201, deux messages reçus, `release` = SHA passé, en-tête caméra corrigé. Ajouté à la CI (`scripts/smoke-smtp.mjs`). **CI GitHub PR #3 : run `48584744343` sur `1d95477` = success** (tests, build, smoke HTTP, smoke SMTP, intégration PostgreSQL multi-tenant). Premier run `48583759468` échoué (403 : le smoke présentait l'origine locale au lieu de l'origine canonique — contrôle anti-CSRF correct) ; corrigé dans `1d95477`. Relire la CI du dernier commit avant fusion.

Non fait / bloqué (gestes propriétaire, `docs/OWNER_ACTIONS.md` G-01 à G-08) : accès Coolify, PostgreSQL Coolify, identifiants SMTP, client OIDC, approbation confidentialité, sauvegarde MochaHost, accord DNS. Le site LIVE globesecure.ca n'a pas été touché ; son SHA n'est pas lisible (`/api/health` refusé par robots à l'outil web).

### Reprise du 2026-12-12 ~14:10 EST (Taktak) — vérification Docker

- **Aucune réponse de Matt depuis le 2026-12-10 10:39** : `main` toujours `010d6fb`, PR #2 et #3 ouvertes sans commentaire ni revue, aucune issue nouvelle ; fichier maître hébergement Drive inchangé pour GlobeSecure (O-18 : reste chez MochaHost). G-01 à G-08 toujours en attente.
- **Dockerfile vérifié par un vrai `docker build` (Docker 29.9.3), fichier inchangé**, sur `9544c7c`. Limite : Docker Hub est refusé par le proxy de la session, donc `node:22-alpine` a été **remplacée localement** par une image de substitution construite avec le Node 22.23.5 de l'environnement (glibc) et deux petits scripts imitant `addgroup -S`/`adduser -S` de BusyBox. Le résultat prouve les étapes du Dockerfile, pas l'image Alpine officielle ; la taille mesurée (493 Mo) n'est **pas** représentative. Coolify, lui, tirera la vraie image.
- Preuves dans le conteneur : `npm test` 84/84 et `next build` OK **pendant** le build ; HEALTHCHECK → `healthy` ; processus sous l'utilisateur `app` (uid 100, non-root) ; `/api/health.release` = `9544c7cb889953a408f2b8f6b5a97975288448bf` (SHA exact) ; sans SMTP, soumission et carrières → 503 ; avec relais SMTP local → 201/201, deux destinataires reçus ; `Permissions-Policy: camera=(self), microphone=(), geolocation=(self)` ; `migrate-db.mjs --plan` liste 11 migrations sans connexion ; `--apply` sans garde-fous → refus explicite, code 1, aucune connexion ; aucune valeur secrète dans l'environnement ni l'historique de l'image.
- Non vérifié : image Alpine officielle, PostgreSQL dans un conteneur (image `postgres` aussi sur Docker Hub ; l'intégration PostgreSQL reste prouvée par la CI GitHub), vrai relais SMTP, OIDC TAKATAK.

### Point de contrôle du 2026-12-13 ~08:45 EST (Taktak)

- **Aucun changement depuis le 2026-12-12 19:35** : `main` = `010d6fb`, PR #2 = `fcf5ffd`, PR #3 = `f0d232a`, aucune revue ni commentaire de Matt, aucune issue nouvelle. Drive : fichier maître de coordination identique (contenu complet comparé) ; GlobeSecure toujours « réconciliation site en ligne à valider ». G-01/G-02 (Coolify, PostgreSQL) toujours en attente, **non contournés**.
- **Re-vérifié sur `f0d232a`** (Node 22.23.5) : `npm ci` OK, `npm test` 84/84, `next build` OK (avec `NEXT_PUBLIC_SITE_URL=https://globesecure.ca`, comme la CI), smoke SMTP sur le serveur compilé → soumission 201, candidature 201, deux destinataires reçus, `release` = `f0d232a9a51fe52effb6ab3cb1155297bffb14bd`, `camera=(self)`. CI GitHub du même SHA : run `49014236616` = success.
- **Prêtes à fusionner ensemble (si Matt dit oui)** : même base `010d6fb` ; GitHub `mergeable_state = clean` pour les deux ; aucun fichier commun (PR #2 = un seul document `docs/COMPETITIVE-REVIEW-AND-FINALIZATION-2026-12-06.md`) ; fusion simulée localement dans les deux ordres (#2 puis #3, #3 puis #2) **sans conflit et avec le même arbre final** `9feaf75`. Le document de la PR #2 exige le remplacement de Resend avant d'activer les formulaires : c'est ce que fait la PR #3 — aucune contradiction. Rien à corriger.
- Rien fait : aucune fusion, aucun déploiement, aucun DNS, aucun envoi externe.

**Prochaine action exacte :** dès G-01 + G-02 : créer l'app Coolify de staging, appliquer les migrations 001–011 avec garde-fous, vérifier `release`. Sinon, travail de code suivant sans propriétaire : P1 « tâches de site / post-orders » (PR #2), tenant-scopé, avec tests PostgreSQL.

---

**Mise à jour :** 15 octobre 2026, 23 h (heure de Montréal).
**Dépôt :** `takatakca/GLOBESECURE.CA` — branche `main`.
**Dernier commit technique avant cette relève :** `e7119793328dd068c498056ce7048e75619c104a`. Un nouveau SHA est créé par le présent commit documentaire : lire GitHub HEAD au prochain lancement.

## Dernière tâche terminée — rondes planifiées et signalement des contrôles manquants

Suite de la gestion des sites, agents et QR de sécurité déjà existante :

- Migration additive `011_patrol_schedule.sql` : planification d'un passage par point et affectation, fenêtre de tolérance de 5 à 120 minutes, annulation contrôlée et journal d'événements append-only.
- API de supervision `/api/supervision/patrol/schedule` : lecture des statuts calculés depuis PostgreSQL (`upcoming`, `due`, `overdue`, `completed`, `cancelled`, `suspended`), programmation et annulation des contrôles futurs, export CSV privé et protégé contre l'injection de formules.
- API agent `/api/agent/patrol/schedule` : chaque agent voit exclusivement les passages attendus de ses affectations, sans liste de tous les sites ou agents.
- Interfaces `PatrolScheduleManager.jsx` et `AgentPatrolSchedule.jsx` : planification, état des passages, compte des contrôles en retard, actualisation manuelle et export.
- Le passage n'est réputé confirmé que si le point, l'agent authentifié, la fenêtre d'échéance et l'affectation correspondent à un véritable scan enregistré. Une affectation annulée ou un point/site désactivé ne crée pas une fausse alerte de retard.
- **Les tableaux de bord actualisent automatiquement les échéances toutes les 60 secondes lorsque l'onglet reste visible**, et les alertes sont seulement affichées dans l'application et le CSV. Aucun SMS, courriel, push ou ordonnanceur distant n'est connecté ; ne pas présenter un affichage de retard comme une notification envoyée.
- Le modèle actuel limite un contrôle attendu à chaque `(affectation,point)` et un scan à chaque `(quart,point)`. Les rondes répétées au même point durant un même quart nécessiteront une évolution coordonnée du schéma et des règles d'anti-rejeu.

## Vérifications

La CI de référence avant le présent travail : `38792757570` (réussie).
- `38844177738` (migration 011 et tests unitaires), **réussie**.
- `38844162817` (API + scénarios PostgreSQL de planification), **réussie**.
- `38844303675` (statuts suspendus et tests multi-tenant), **réussie**.
- Le dernier lot CSV `f1b86824` et le présent commit documentaire doivent être **revérifiés** sur GitHub Actions avant de déclarer le SHA final valide.
- CI : `npm ci`, `npm test`, `npm run build`, démarrage Next.js standalone + smoke HTTP, `scripts/integration-assignments.mjs` avec PostgreSQL 16 jetable; `scripts/migrate-db.mjs --apply` deux fois pour tester l'idempotence des migrations 001–011.
- Tests couvrent rôles TAKATAK simulés, deux tenants, propriétaires de données, échéance réelle et volontairement dépassée en DB de test, scans réconciliés, annulations, suspension, et confidentialité CSV. Les tests CI ne prouvent **pas** une connexion au vrai fournisseur TAKATAK OIDC.

### Tranches d’une heure du rapport de rondes, brouillon #13

Après `875070c`, dernier commit technique `dae7bc8ac2c0c0195995f2e639e952a55a66c46d`. Après application de deux dates identiques, une heure peut être choisie explicitement. Les heures réelles de Montréal sont indiquées avec leur décalage, y compris les deux occurrences de 1 h à l’automne. Le JSON et le CSV utilisent le même intervalle, début inclus et fin exclue, avec le même filtre d’organisation et la même limite de sept jours après la fin de l’affectation. Chaque fichier horaire porte son heure UTC. Une tranche qui dépasse encore 200 contrôles reste bloquée sans liste partielle. Rapprocher les modifications du même composant dans #12 et #14 lors de la revue de Taktak.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 21 h 45 HNE.

### Actualisation du rapport de rondes, brouillon #13

Après `8eb2d3f`, dernier commit technique `21f0c6483d363753332da80716b39f3264bfc4e2`. Les lectures du rapport, des affectations et des points disposent chacune de 15 secondes, corps compris. La visibilité pilote la cadence de 60 secondes. Au retour de l’onglet ou de la page, une nouvelle lecture conserve la période et l’heure demandées. Le rapport et le lien CSV sont masqués avant validation des lignes et de la période. La date affichée provient du serveur. Un échec des choix ne supprime pas un rapport valide. Le composant de supervision doit être rapproché des brouillons #12 et #14 par Taktak.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 21 h 50 HNE.

### Rapports mixtes après réaffectation, brouillon #13

Après `1aa1264`, dernier commit technique `1c45ad4630df4760b53d70aaf232b5ba066d84aa`. Les lignes du rapport sont vérifiées avant réponse JSON ou CSV puis à la lecture. La ligne signalée hors affectation par le #12 ne doit contenir ni identité d’agent ni passage. Elle reste visible avec son statut et deux cellules CSV vides. Le #13 seul lit toujours la projection initiale. Le calcul de correspondance SQL est fourni séparément dans le #12. Conserver cette projection et les filtres de dates du #13 à l’intégration.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 23 h 42 HNE.

### Vérification du CSV des rondes, brouillon #13

Après `86940e6`, dernier commit technique `677082d622d543072f077220ed1e65e8a5568b5d`. Au clic, une seule relecture JSON de la même période doit confirmer l’ordre, tous les champs et les états du rapport. Le fichier est construit sur cette réponse. Une modification, une lecture partielle, un dépassement, un refus ou une interruption bloque le téléchargement. Un changement de période, un rafraîchissement ou une sortie invalide la demande. Route CSV et mutations inchangées. Conserver le masquage de #12 et les choix de création de #14 lors de la revue croisée.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 02 h 07 HNE.

### Rondes par état et par page, brouillon #13

Après `acfc790`, dernier commit technique `92f6be2a997f1b10e59f0425079ff2e4dcb6556e`. Le filtre garde les sept états et leurs totaux même si l’un devient vide. Les cartes reprennent l’ordre du rapport par groupes de 25 et les deux occurrences d’une heure de Montréal sont distinguées par leur décalage. Le CSV reste celui de la période complète, indépendamment de l’état et de la page. Aucun changement au serveur, aux mutations ou à la vérification de l’export.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 02 h 09 HNE.

### Retour au rapport de supervision, brouillon #13

Après `ee83d9a`, dernier commit technique `5887524c057ec98a9e3731a13d3c6f92287a3efa`. Le navigateur retire le rapport, les choix et l’export en cours avant de relire la période active, même si le cache revient sans événement de sortie. Toutes les lectures exigent une réponse JSON complète. Le rapport et les vérifications CSV retiennent le dernier instant validé en mémoire dans le composant pour refuser les retours en arrière. Le filtre d’état et la page sont conservés dans les limites des nouvelles données.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 03 h 43 HNE.

### Contrôles les plus en retard, brouillon #13

Après `5345012`, dernier commit technique `d76096db3c8f68250270064cf297643ec5687d27`. L’accès direct filtre les retards et trie les contrôles avant pagination, selon la fin de leur délai de tolérance. Un sélecteur rétablit l’ordre initial. Durées en minutes entières à la dernière vérification serveur, avec indication distincte pour moins d’une minute. Les ex æquo, les masquages et le CSV gardent l’ordre et les données du rapport. Aucun envoi ni lecture supplémentaire.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 03 h 45 HNE.

### Fin réelle de la fenêtre de passage, brouillon #13

Après `ef91023`, dernier commit technique `88ca329297df3d4575d1f0395f94b08a5b9c4945`. Dans les contrôles à effectuer, la supervision indique combien de fenêtres étaient ouvertes au moment vérifié. La fin d’affectation est exclusive, la tolérance est inclusive et la plus proche de ces limites prévaut. La création et les dix minutes d’avance permises bornent aussi le début. Le tri local place les fenêtres ouvertes par fin croissante avant pagination. États, masquage, ordre du CSV intégral et plafonds restent inchangés.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 13 HNE.

### Retrait du panneau après refus de lecture, brouillon #13

Après `71f19a6`, dernier commit technique `370324192c17e12319602229ddd97e9dcf39a32e`. Un refus direct 401 ou 403 du rapport, des affectations, des points ou de la vérification CSV retire immédiatement les listes, la sélection et le rapport. L’export, les lectures concurrentes et la minuterie sont arrêtés. La reprise manuelle conserve la période et sa tranche horaire. Aucun corps de refus affiché. Les autres erreurs restent indépendantes. À rapprocher des sélecteurs des brouillons #12 et #14 lors de la revue.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 17 HNE.

### Recherche d’un lieu dans les rondes, brouillon #13

Après `2ebea3e`, dernier commit technique `9d9520c786ed178abaab11f0ff8513f7a2ddbaab`. Le champ local compare uniquement le nom du site et le libellé du point du rapport vérifié. Les accents, la casse et les espaces sont harmonisés pour la comparaison. La ponctuation reste littérale. Le filtre précède les décomptes, le classement et les pages. Le masquage, la perte d’accès et le changement de période effacent la recherche. Le CSV conserve toutes les lignes de la période.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 19 HNE.

## Fichiers modifiés dans cette reprise

`db/migrations/011_patrol_schedule.sql`,
`lib/patrol-schedule.mjs`, `tests/patrol-schedule.test.mjs`,
`app/api/supervision/patrol/schedule/route.js`,
`app/api/agent/patrol/schedule/route.js`,
`app/supervision/PatrolScheduleManager.jsx`,
`app/agent/AgentPatrolSchedule.jsx`,
`app/supervision/page.jsx`, `app/agent/page.jsx`,
`scripts/integration-assignments.mjs`, `tests/migrations.test.mjs`,
`docs/AGENT_HANDOFF.md`, `docs/PROJECT_STATUS.md`, `docs/TASK_QUEUE.md`, `docs/DEPLOYMENT.md`, `docs/DECISIONS.md`, `README.md`.

## Déploiement réel, problèmes et accès

Le staging `.github/workflows/staging.yml` **reste désactivé/ignoré**, et l'ancienne production **https://globesecure.ca** n'a pas été remplacée. Aucun déploiement du code nouveau sur un domaine accessible n'est vérifié ; ne pas prétendre « déployé ». Avant toute publication : sauvegarde et inventaire de l'ancienne installation MochaHost, staging réellement isolé sur Node 22/HTTPS, variables OIDC TAKATAK, PostgreSQL, Resend, configuration sûre des comptes et politique de confidentialité/conservation approuvée. Ne jamais ajouter les secrets ou QR confidentiels dans GitHub.

Autres chantiers non clos : alertes proactives (email/SMS/push conditionnées aux services/configurations réels), roulements répétés par point, rattachement contractuel aux mandats clients, vérification de présence sur le terrain, NFC, régularisation/paie, recrutement, purge, tests e2e smartphone, exploitation et déploiement réels.

## Prochaine action exacte

1. Vérifier le SHA HEAD et le dernier run CI; corriger les échecs éventuels, puis consigner le résultat.
2. Poursuivre les rondes répétées/notifications avec une politique et un fournisseur de livraison réellement configurés, ou les mandats clients et rapports opérationnels; couvrir tous les droits/tenants par tests.
3. Lorsque l'infrastructure réelle est accessible : sauvegarder MochaHost, configurer staging isolé et sa base, y appliquer les migrations 001–011 avec les garde-fous, connecter TAKATAK Auth et contrôler le SHA renvoyé par `/api/health` sur l'URL effective avant toute bascule.

**Le dépôt conserve le travail, mais une session ChatGPT ne redémarre pas automatiquement sans orchestrateur autorisé.**

## Correctif de rafraîchissement (15 octobre 2026)

Le commit technique `e7119793328dd068c498056ce7048e75619c104a` fait actualiser les contrôles agent et superviseur à chaque minute lorsque l'onglet est visible. Les erreurs réseau sont affichées dans l'interface; aucun service d'envoi de notification externe n'est supposé actif. Vérifier le dernier pipeline après la publication de cette relève.

## 2026-12-14 — durcissement TAKATAK OIDC (branche de revue)
- La revue du code a trouvé que l'émetteur Discovery était épinglé, mais que les endpoints autorisation/token/JWKS pouvaient pointer vers toute URL HTTPS (y compris une URL HTTP localhost) sans origine approuvée; l'échange de code suivait aussi les redirections HTTP.
- Branche `fix/auth-endpoint-origin-allowlist-20261214` : origine de l'émetteur comme frontière de confiance par défaut; liste facultative `TAKATAK_OIDC_ALLOWED_ENDPOINT_ORIGINS` limitée aux origines exactes; Discovery, token et JWKS en no-store; redirections refusées/manuelles.
- Tests synthétiques couvrent les trois endpoints, la liste explicite, les valeurs invalides et le refus d'une redirection JWKS.
- Aucune valeur de production, aucun secret ni identifiant client réel n'a été lu ou modifié. Pas de connexion OIDC réelle, pas de courriel, pas de reset/logout, pas de DB réelle, pas de déploiement ni de bascule. CI exacte et revue restent à terminer.
- Blocage live inchangé : sauvegarde/inventaire MochaHost, staging isolé, client TAKATAK de production, PostgreSQL, politique de confidentialité/rétention et autorisations restent nécessaires; la production existante ne doit pas être remplacée.

## 2026-12-26 — lane C4 — issue #7

Migration 012 : unicité des noms de sites sous LC_CTYPE=C. Reproduit puis corrigé sur PostgreSQL 16 jetable. Aucune base réelle, aucun déploiement ; appliquer 012 en staging (voir docs/DEPLOYMENT.md).
