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

### Choix du quart de ronde, brouillon #14

Après `1653b02`, dernier commit technique `0e9e15f2a0a8c4425b4998903bd0f54aed285612`. La vue assignments du répertoire de ronde exclut les quarts terminés et les sites sans point actif avant de paginer par 200. Le formulaire ne télécharge plus le registre général des agents. Les quarts, les points et le rapport sont indépendants. Le sélecteur écarte une réponse périmée ou tardive et invalide un choix modifié. À conserver avec le champ Montréal du #12 et le rapport du #13. Aucun changement de la requête de création.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 23 h 46 HNE.

### Quart modifié pendant la planification, brouillon #14

Après `55e6bf6`, dernier commit technique `2d0220949040e9ef877abecd98aae3599bb13ece`. Le sélecteur reçoit la révision du quart depuis le journal des changements. Le POST la compare après verrouillage, avant toute création. Un ancien formulaire sans compteur reste valable uniquement si le quart n’a jamais changé. La réponse 409 STALE_ASSIGNMENT impose une nouvelle sélection. Le reçu de succès est inchangé. À l’intégration avec #12, transmettre expectedRevision et distinguer ce conflit du doublon de point. Le compteur suit la convention du #15.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 23 h 50 HNE.

### Choix du point sur le site du quart, brouillon #14

Après `a9b52c3`, dernier commit technique `14044c8ded0ad24ce907e29007fe13f22e3552bf`. Le sélecteur limite la lecture à 15 secondes, y compris le décodage JSON. Il vérifie le nom et l’identifiant du site du quart, les statuts actifs, la version, les colonnes, les dates décroissantes et les doublons de toutes les pages parcourues. L’onglet masqué ou une navigation retire les choix précédents. Les pages invalides permettent la reprise manuelle, y compris un retour au début. Les horodatages JSON pouvant perdre les microsecondes, la base conserve le tri précis. Ce contrôle en lecture ne verrouille pas la version au moment de créer la ronde.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 00 h 01 HNE.

### Version du point à la création de ronde, brouillon #14

Après `8ff95ed`, dernier commit technique `6d09ae73cd58ee78ba40e6bb38774b73cb0ead27`. La version en microsecondes accompagne l’option du point et passe dans expectedCheckpointVersion. L’API compare le texte exact sous le verrou partagé du point, indépendamment du compteur du quart. Un écart provoque STALE_CHECKPOINT avant toute insertion. Les anciens clients sans version sont limités aux points dont updated_at égale created_at. La fenêtre de réponse et la date locale de #12, ainsi que le rapport de #13, restent à concilier avec les deux révisions de #14 à l’intégration autorisée. Le reçu de création ne change pas.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 00 h 04 HNE.

### Reçu confidentiel de point et reprise, brouillon #14

Après `8fc9543`, dernier commit technique `c212ed425ddf445a29147915038611c133b85777`. Avant affichage local, le reçu doit correspondre au site, au libellé, à l’action et aux états attendus. Une modification doit aussi correspondre au point et avancer sa version précise. Un changement d’état ne peut émettre de code. Un délai de 15 s couvre l’écriture et le décodage. Une réponse absente ou ambiguë impose une relecture manuelle. Les lectures suivantes sont bornées séparément et un refus d’accès sur le répertoire ou les sites efface le reçu. Ni message serveur brut ni nouvel envoi automatique. Les vérifications locales ne prouvent pas la pose physique du QR.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 00 h 08 HNE.

### Accès au journal des passages, brouillon #14

Après `a7f2c06`, dernier commit technique `703478b2a3793a4857456a2d03467f8bf7e2541f`. Le journal indépendant de la supervision retire les résultats masqués et renouvelle la lecture au retour. Un 401 ou 403 de la lecture courante retire les sites, le répertoire, les passages et le reçu QR du panneau parent, y compris en cours d’écriture. Interrompre l’attente ne garantit pas l’absence d’écriture serveur. L’avis demande donc de vérifier avant toute répétition. Les identifiants, le site choisi, les dates et les limites de pages sont contrôlés avant rendu, même si le site est aujourd’hui suspendu.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 00 h 12 HNE.

### Journée des passages enregistrés, brouillon #14

Après `b95b486`, dernier commit technique `e315e021e0f2e4a2beb98f1189d4b72a104ca5d4`. La vue visits accepte une journée civile de Montréal en plus du site. La base calcule séparément les deux minuits et filtre les passages et le repère avant la limite de 100. Le journal vérifie chaque date reçue, affiche le décalage UTC des deux heures d’automne et conserve la journée appliquée en changeant de site. Les autres vues, le rapport des échéances de #13 et les écritures restent inchangés.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 00 h 15 HNE.

### Heure de création des rondes, brouillon #14

Après `5938d91`, dernier commit technique `1bbb8df4f0b6c58f4115aa77b518e544846c3bbf`. Le POST conserve la révision de l’affectation et la version du point. Après les verrous, une même instruction PostgreSQL contrôle début inclus, fin exclue, quart encore ouvert et fenêtre de cinq minutes en arrière à 120 jours de 24 heures en avant. Plan, événement et audit partagent le même instant. Le reçu garde six champs. Lors du rapprochement avec #12 et #13, conserver ces contrôles et les deux révisions. Aucun changement aux lectures ou au PATCH.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 02 h 02 HNE.

### Retrait du code confidentiel en quittant l’onglet, brouillon #14

Après `5147b11`, dernier commit technique `73c88aabc12c0dd4ecca7022e3e6dbe1652ede14`. Le masquage, la mise en veille de la page ou une restauration depuis le cache retirent le code, le QR, le formulaire, les listes et les passages. Une interruption pendant l’écriture reste signalée. La reprise relit la première page sur demande et ne réémet aucune commande. Un résultat de copie tardif est écarté. Le navigateur peut déjà avoir accepté une copie ou une impression, qui demeurent hors du contrôle de la page. Aucun changement de la planification.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 48 HNE.

### Réponses des points et des passages, brouillon #14

Après `a0c9d44`, dernier commit technique `cbbe890e2ce92c7c76569be153ed770653bcb15a`. Les lecteurs contrôlent le statut prévu, l’absence de redirection ou de plage partielle et les directives de confidentialité avant de décoder du JSON. La liste des directives acceptées est limitée à celles de l’API et aux variantes usuelles de cache privé. Tout remplacement de ces en-têtes par un intermédiaire peut rendre une liste indisponible ou une écriture incertaine. Les refus d’accès et les conflits gardent leur traitement propre. Aucun changement des routes serveur.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 50 HNE.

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

## 1er janvier 2027 — répertoire paginé des points, brouillon lié à #9

Signé Codex 57244799 pour Taktak. [Réservation](https://github.com/takatakca/takatak-v1/issues/675#issuecomment-8293468662) et [suivi](https://github.com/takatakca/takatak-v1/issues/675#issuecomment-8293502894). Branche `codex/globesecure-checkpoint-pages-57244799`, base `967891d926d2c54865a63202a2ff8182b9239464`, dernier commit de code `6d86a57d09bde4eec2af0ba9af966fbc60b07c87`.

Le répertoire accepte `after` avec l’identifiant du dernier point affiché. La réponse contient au plus 200 points, `next_after` et les 100 derniers passages. Le choix par `siteId` limite les points au site actif de l’affectation et exclut les passages. Le serveur vérifie chaque curseur dans la même organisation et le même périmètre. En cas de désactivation d’un point utilisé comme repère, revenir à la page précédente ou actualiser la liste.

Taktak pourra vérifier les 205 points synthétiques, les dates de création identiques, les sites inactifs, les curseurs étrangers, l’affichage unique du code et les changements d’affectation. Garder les filtres du rapport #13 et les contrôles à replanifier de #12 lors de la revue commune de `PatrolScheduleManager.jsx`. Pour les choix de création, charger les affectations puis `PatrolPointPicker` par site, sans charger tout le répertoire. La limite du répertoire des sites reste distincte.

Tests écrits et relus sans exécution. Aucune migration, CI, activation, fusion ou livraison. G-01 à G-08 intacts.

### Version des points avant toute rotation ou modification d’état, brouillon #14

Après `247c0b7`, dernier commit technique `54b48bd1714c41384bb8970f0b3bd235c8207f1b`. La supervision doit désormais joindre la version exacte du point affiché à tout PATCH de son état ou de son code. Sans version conforme, le serveur refuse la requête (400). Une version dépassée sous verrou renvoie 409 avant toute émission de code ou écriture d’audit. La liste doit être relue manuellement. Une nouvelle lecture qui constate un changement du point masque son ancien code, sans réémission. Une page déjà ouverte ne reçoit pas de notification en temps réel. Sans migration ni modification des passages.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 20 h 40 HNE.

### Historique des passages par site, brouillon #14

Après `11e6250`, dernier commit technique `73fd657353c61f4383a309aa64fd5bac60a2e727`. Les passages enregistrés disposent de pages indépendantes de 100 en supervision. Le filtre facultatif par site conserve les visites constatées avant désactivation. La requête ne projette ni marqueur ni position. La sélection de sites utilise le répertoire actuel. Si celui-ci est indisponible, les sites visibles sur la page et le site déjà choisi restent proposés. Le mode historique sans paramètre garde son format. Aucun changement de conservation ou d’écriture.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 20 h 43 HNE.

### État du site et état du point, brouillon #14

Après `567e84f`, dernier commit technique `a008323c40cc89cd0f718dbc8c24e956f9dc5a46`. La fiche et le reçu distinguent le site du point. Le PATCH doit désormais indiquer `siteActive` en plus de la version du point. La comparaison avec le site verrouillé évite de poursuivre à partir d’une indication périmée. Une rotation de précaution sur un site affiché comme inactif reste possible, sans modifier le site ni permettre de passage. L’état affiché est celui de la dernière lecture.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 20 h 46 HNE.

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
