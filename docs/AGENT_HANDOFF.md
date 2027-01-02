# GLOBESECURE.CA — RELÈVE OPÉRATIONNELLE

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

## 2027-01-01 — #9, relecture des rapports destinés au client

Branche `codex/globesecure-report-review-57244799`, base `967891d926d2c54865a63202a2ff8182b9239464`, première version technique `7007122270f84e9cd123c8d2760a2c3afa279a28`. Le formulaire conserve le brouillon en mémoire dans l’onglet. Si l’incident quitte la page, la sélection reste explicite et la publication est bloquée. Changer l’incident, le titre ou le résumé invalide la confirmation. Seul le texte destiné au client apparaît dans l’aperçu.

Pour Taktak après autorisation, vérifier la sélection après actualisation, le clavier et les cas de relecture. Sur base jetable, vérifier les rôles, deux organisations, les doublons et le journal. Relire avec #17 et #18. La vérification du contenu demeure humaine. Aucun filtre ne garantit l’absence de renseignements sensibles dans le texte saisi. Aucune conservation du brouillon après fermeture ou rechargement.

Relecture statique uniquement. Aucun essai, rapport publié, envoi, CI, fusion ou déploiement. Confirmation visuelle de Matt requise avant intégration. G-01 à G-08 intacts. — Signé Codex 57244799, 1er janvier 2027 à 19 h 09 HNE.

### Complément du brouillon #23 — incidents sans rapport

Après `856ff2b`, dernier commit technique `fa615abe4e4db15b6a8b48c007bd81f3c250dac6`. La supervision peut parcourir par pages de 30 les incidents de son organisation sans rapport client. La date et l’identifiant de la dernière ligne définissent la page suivante. La date est relue en base, même si un autre superviseur a publié un rapport depuis. Le journal récent conserve sa limite de 30.

La navigation et l’actualisation invalident la confirmation. Un changement d’incident demande confirmation avant de réutiliser un texte déjà rédigé. L’observation interne apparaît séparément et ne fait partie ni de l’aperçu ni de la requête de publication. La liste est une lecture ponctuelle. Une publication concurrente reste soumise à la contrainte d’unicité et au traitement du conflit 409.

Pour Taktak, relire avec #18 et conserver le blocage externe du formulaire en l’absence d’une vue courante. Vérifier les cas de `pending-reports`, les dates à égalité et la publication du dernier élément entre deux lectures dans `integration-assignments`. Aucun test exécuté, aucune publication réelle. G-01 à G-08 et accord visuel de Matt intacts. — Signé Codex 57244799, 1er janvier 2027 à 19 h 33 HNE.

### Vérification d’une publication sans renvoi, brouillon #23

Après `c76bc8f`, dernier commit technique `2ee57507468b27a075a6555b4a5d3b2c6df91244`. Après 30 secondes sans reçu exploitable, le texte reste en mémoire dans cet onglet. Le superviseur peut demander une lecture séparée de 15 secondes avec la seule référence de l’incident dans `X-Report-Incident`. La réponse confirme l’existence éventuelle et l’heure de publication sans identifier le contenu ni l’auteur. Une première tentative peut encore aboutir après une vérification négative. Toute nouvelle publication exige une relecture. Aucun changement à l’unicité en base.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 20 h 56 HNE.

### Taille de la publication, brouillon #23

Après `b0675b9`, dernier commit technique `ecb0f75a1a9de2df53c21f55729a82be0ae21b93`. L’aperçu et l’envoi mesurent le même JSON UTF-8 après retrait des espaces de bord et exclusion des notes internes. Le formulaire indique le nombre d’octets en trop et bloque la confirmation au-delà de 12 000 octets. Un refus 413 garde le texte en mémoire et demande une correction. L’export de la limite dans `lib/read-json.mjs` est identique à celui proposé dans #22. Les seuils du serveur restent inchangés.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 21 h 00 HNE.

### Minimum de caractères des rapports, brouillon #23

Après `e40ccdd`, dernier commit technique `014538ba97340730c4e429b8a704dbcd3fd11dcc`. Les minima de 5 et 40 caractères sont vérifiés en points de code Unicode après retrait des espaces de bord, comme dans `char_length` de la migration 004. Le titre et le résumé refusent NUL et les demi-paires UTF-16 isolées. Un message identifie le champ à corriger quand le minimum du navigateur est atteint. Les plafonds HTML existants en unités UTF-16 et la limite JSON de 12 000 octets restent inchangés. Aucun texte n’est corrigé à l’insu du responsable.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 21 h 05 HNE.

### Publication et vérification du bon incident, brouillon #23

Après `59d4675`, dernier commit technique `ac7044e460a37fbe040ab01ae8b927fef02ea831`. Les réponses privées de création, de conflit et de vérification incluent la référence de l’incident de l’organisation. La supervision exige que cette référence corresponde au document relu. Un conflit générique, une réponse incomplète ou une date incohérente laissent le résultat indéterminé et le texte dans l’onglet. Seule la contrainte existante sur l’organisation et l’incident signale une publication concurrente. Aucun ajout au rapport visible par le client, aucune migration.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 22 h 40 HNE.

### Incidents en attente et délai de lecture, brouillon #23

Après `91a42cb`, dernier commit technique `80dc4232b1b55df2655420f4a08efe9f53602380`. La page vérifie le curseur demandé, les champs autorisés, les catégories, la longueur en points de code et l’ordre chronologique sans réordonner les égalités à la milliseconde. Une réponse tardive ou annulée ne peut plus rendre un incident sélectionnable. La reprise explicite du même GET conserve le texte et impose une nouvelle relecture. Aucune publication automatique.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 22 h 43 HNE.

### Recherche dans les incidents à publier, brouillon #23

Après `1e6f77d`, dernier commit technique `d657d4b71da6a6ac6a9bc1a3343a1593e1defb6b`. La supervision peut limiter la liste à une catégorie et à une date de Montréal, ensemble ou séparément. Les deux minuits locaux sont convertis indépendamment. La pagination reste liée aux filtres et à l’organisation. Changer de recherche conserve le texte et exige de relire le rapport. Les contrôles de recherche sont séparés du formulaire de publication. Aucun changement au journal général.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 22 h 47 HNE.

### Relecture du rapport au retour de l’onglet, brouillon #23

Après `7b865bd`, dernier commit technique `c1f6a077d0556c28f7ba9d7a128222e63225a858`. Le formulaire conserve le brouillon en mémoire et retire la liste, la note interne et l’accord à la perte de visibilité. La même page filtrée est relue au retour, sans envoi. L’accord doit viser le document et la lecture en cours. Une publication interrompue impose une consultation explicite du reçu avant une autre tentative. Le module visible-read.mjs et son scénario sont identiques à ceux du brouillon #17. Aucun changement des routes ni des droits.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 01 h 35 HNE.

### Avertissement de confidentialité, brouillon #23

Après `8fb847c`, dernier commit technique `7f19563ddf0ef420c34ccb4ca5e178c46caacc06`. La comparaison locale cherche la note interne complète de l’incident choisi dans le titre et le résumé client. Elle accepte la casse, les espaces variables et les formes Unicode équivalentes. Le message ne répète aucun contenu et permet de revenir à chaque champ concerné au clavier. Ce rappel reste consultatif. Les extraits ou reformulations nécessitent toujours la relecture humaine. L’aperçu, le texte transmis et les règles d’autorisation sont inchangés.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 01 h 37 HNE.

### Confidentialité de la saisie pendant la relecture, brouillon #23

Après `ea7865a`, dernier commit technique `0b767ffb99305b816b9ddd7ba53b5c7ee09c8981`. Le titre, le résumé et l’aperçu sont retirés pendant la suspension et quand la lecture de la liste n’est plus validée. Un brouillon absent de la liste peut être relu après un contrôle manuel positif du même incident sur la page active. Cette preuve disparaît au changement de page et ne permet aucune publication. Une saisie masquée n’est jamais transférée à un autre incident. Les réponses JSON partielles ou redirigées sont écartées.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 22 HNE.

### Limites de page des incidents à publier, brouillon #23

Après `5ca62e3`, dernier commit technique `ccfa432b98d983afd9a17529af7bc2fe18ae494c`. Une seule requête établit la limite et la page de l’organisation, de la catégorie et du jour demandés. Une limite publiée reste utilisable. Le JSON historique est préservé. L’en-tête X-Pending-Anchor distingue une suite vide valide d’une limite indisponible sans en indiquer la cause. En cas de boucle ou de limite manquante, le superviseur peut revenir manuellement avec les mêmes filtres. Une page vide sans preuve n’autorise pas de relecture.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 25 HNE.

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
