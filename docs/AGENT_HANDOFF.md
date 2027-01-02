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

### Bilan hors ligne des observations, brouillon #24

Après `85c4b15`, dernier commit technique `56b7c94f10771911f858e5614beda3878a302164`. `node scripts/summarize-release.mjs --from <début> --to <fin> --step-seconds <pas> --expected-sha <SHA> < checks.jsonl` consomme uniquement la sortie enregistrée de `check-release.mjs`. Fournir les deux instants UTC au format `2027-01-01T00:00:00.000Z`, début inclus et fin exclue, et un nombre entier de créneaux de durée identique. Utiliser une seule version attendue par bilan. Le fichier UTF-8 est limité à 32 Mio et chaque ligne à 2 048 caractères. Une ligne invalide interrompt le bilan. Les observations vérifiées hors fenêtre sont comptées séparément. Dans chaque créneau, le bilan retient en priorité la disponibilité non confirmée, puis la version différente, la version inconnue et enfin la correspondance. Les mesures supplémentaires ne remplissent pas les créneaux vides. Codes de sortie 0 si chaque créneau confirme la version, 1 si un créneau manque ou reste non confirmé, 2 si seule la version pose problème, 64 si les arguments sont invalides, 65 si les observations sont invalides. Le bilan dépend des relevés fournis et ne prouve ni la disponibilité continue ni le SHA de main. Aucune planification ni requête.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 21 h 14 HNE.

### Délai du contrôle de version, brouillon #24

Après `6fb1986`, dernier commit technique `2889ebef1ded71bf48d968933b1d237bee9dbd5f`. Une échéance de huit secondes borne désormais l’attente de la réponse et du corps, y compris si le transport ignore l’interruption. Un lecteur en attente reçoit une demande de fermeture. Le verdict reste disponible même si cette fermeture ne se termine pas. Le contenu d’une réponse tardive est écarté et aucun nouvel appel n’est lancé. Le bilan conserve un délai dépassé comme disponibilité non confirmée. Aucune observation réelle.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 21 h 16 HNE.

### Créneaux de contrôle de version, brouillon #24

Après `793ccdd`, dernier commit technique `09007aa16d121048cfe894284542bb05d566cdc5`. Le contrôle ponctuel réutilise l’instant de vérification de la fraîcheur dans le relevé disponible. Ajouter --intervals au bilan hors ligne pour obtenir le nombre de séries contiguës, la dernière et la plus longue de chaque catégorie (absente, non confirmée, version inconnue ou différente). Bornes UTC, début inclus et fin exclue. À égalité de longueur, la série la plus récente est retenue. Seuls les créneaux observés sont triés. La sortie par défaut et les codes restent inchangés. Ces relevés ne mesurent pas la durée d’une panne. Aucune collecte ni alerte activée.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 22 h 01 HNE.

### Observations de version non ambiguës, brouillon #24

Après `3c535aa`, dernier commit technique `5af275694e58dce3700d78311f9cd4d643d671d3`. Le contrôle et le bilan hors ligne refusent les objets JSON contenant plusieurs fois une même clé de premier niveau, y compris après décodage Unicode. La taille réelle du corps non compressé doit correspondre à la taille déclarée. Les réponses décompressées restent bornées sans comparaison à leur longueur sur le réseau. Une réponse invalide ne confirme pas la version. Une ligne de fichier ambiguë invalide le bilan complet. Ni sonde réelle ni alerte activée.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 22 h 52 HNE.

### Comparaison hors ligne autour d’une transition déclarée, brouillon #24

Après `394d606`, dernier commit technique `a80c4c771705403ab42a4d7cb8eee1d89732ab51`. Le bilan accepte les options facultatives jumelées `--previous-sha <ancienne version>` et `--transition-at <UTC>`. La référence `--expected-sha` s’applique dès cette borne, obligatoirement située entre deux créneaux de la fenêtre. Les deux périodes conservent leurs propres absences, écarts et séries. L’heure du contrôle fait foi. Une référence attendue incompatible invalide tout le fichier. Sans ces options, la sortie à version unique reste inchangée. Un bilan d’échantillons ne prouve ni déploiement ni retour arrière. Aucune requête, collecte ou action externe.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 22 h 56 HNE.

### Trois périodes d’observations en cas de retour déclaré, brouillon #24

Après `0cc5add`, dernier commit technique `7082458228bcf96616d6ad8db6f482d63ee2c3d8`. L’option facultative `--rollback-at <UTC>` complète `--previous-sha` et `--transition-at` dans le bilan hors ligne. La deuxième borne doit suivre la première et tomber entre deux créneaux internes. `before` et `rollback` attendent la version précédente sur deux périodes distinctes. `after` couvre seulement la période intermédiaire. Les trois périodes contribuent au code de sortie. Les anciens formats sont préservés sans cette option. Aucun retour de version effectué ou déduit.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 51 HNE.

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

## 2027-01-01 — #9, contrôle ponctuel de version pour Taktak

Branche `codex/globesecure-release-health-check-57244799`, base `967891d926d2c54865a63202a2ff8182b9239464`, dernier commit technique `260d128600f6b9b6e91d6647c3969e921f61ca93`. L’outil ne modifie pas le build ni la cible de déploiement. Il ne vérifie pas lui-même la valeur de `main`.

Après autorisation d’essai, Taktak peut vérifier hors ligne les sept cas de `tests/release-health.test.mjs`. Pour une observation publique autorisée, relever le SHA GitHub de `main` puis utiliser `node scripts/check-release.mjs --expected-sha <SHA>`. Une seule requête à `https://globesecure.ca/api/health`, sans redirection, identifiant ni nouvelle tentative. La réponse doit identifier le service, être non conservée en cache et présenter un écart d’horloge de 90 secondes au maximum. Limites de 8 secondes et 8 192 octets.

| Sortie | Interprétation |
|---|---|
| 0 | Le service répond et la version correspond au SHA fourni. |
| 1 | La réponse ne permet pas de confirmer la disponibilité actuelle. |
| 2 | Le service répond mais la version est absente, locale ou différente. |
| 64 | Argument invalide, aucune requête. |

Une observation ponctuelle ne prouve ni le taux de disponibilité, ni la santé des dépendances, ni le retour arrière. Aucun essai, appel réel, changement serveur, déclenchement de CI, alerte, tâche planifiée, déploiement ou fusion. G-01 à G-08 intacts.

— Signé Codex 57244799, 1er janvier 2027 à 19 h 13 HNE.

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
