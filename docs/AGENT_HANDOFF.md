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

### Confirmation du signalement et de sa reprise, brouillon #20

Après `53191db`, dernier commit technique `624ac2419553bf7f7a4bd79e3e99d1d2ae0e180b`. La création et la reprise d’une tentative identifiée renvoient son identifiant et le quart verrouillé. Le formulaire vérifie le statut, le type de reçu, les deux références, l’identifiant du signalement et son horodatage avant d’effacer le récit. Les échecs de transport ou les réponses incohérentes laissent la saisie disponible pour contrôle manuel. Délai de 15 secondes incluant le corps, sans redirection ni reprise automatique. Les appels sans tentative gardent le même format.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 02 h 49 HNE.

### Retrouver un signalement sans le renvoyer, brouillon #20

Après `3647326`, dernier commit technique `4c45321641339c32aa45eb3d17d9029984ba1d00`. Après une réponse incertaine, un bouton permet de vérifier cette tentative tant que le brouillon est en mémoire. La requête GET transmet uniquement les deux références en en-têtes. Le serveur vérifie le quart actif, l’organisation et l’agent dans la même lecture. La comparaison du signalement retrouvé avec la saisie reste locale. Seule une correspondance exacte confirme et libère le formulaire. Une absence peut être provisoire. Une divergence conserve la saisie et impose de revoir le journal. Aucun envoi automatique ni migration.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 02 h 52 HNE.

### Protection du journal des signalements de l’agent, brouillon #20

Après `f861ab3`, dernier commit technique `52edbd1ab4f633f418272bd9c2d5cd5d6b042499`. Le journal contrôle le quart et la page sur les réponses de lecture, de page absente et de quart changé. Les champs du signalement, les dates décroissantes et les repères traversés sont vérifiés. Après un masquage ou un retour depuis le cache, une action de l’agent recharge la page. Aucun renvoi du texte. Le mode historique sans paramètre est conservé.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 02 h 56 HNE.

### Reçus et transport du pointage, brouillon #20

Après `ba3a0c7`, dernier commit technique `f716399aa6a8b11cb907dd2f50fe62534f7128f0`. La lecture du quart, le consentement, START, STOP et les positions restent sur la même origine sans redirection. Le délai de 15 secondes couvre aussi le décodage. Les erreurs du serveur ne sont pas affichées. START et STOP exigent des dates valides et STOP vérifie l’identifiant connu. En cas de START incertain, la fermeture de secours reste sans GPS ni identifiant connu. Le #19 reste nécessaire pour faire appliquer la référence au serveur. Les réponses de position et de consentement se limitent encore à la confirmation simple de ce contrat.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 02 h 59 HNE.

### Localisation initiale et onglet masqué, brouillon #20

Après `158691e`, dernier commit technique `60976b7970513309553c6375bb940867cb35b19e`. La localisation initiale dispose de 12 secondes, demande de permission comprise. Une réponse tardive est ignorée avant lecture des coordonnées. Le masquage, le départ et la restauration du cache suspendent le suivi local, sans reprendre ni terminer le quart. Une demande de STOP ou de retrait déjà lancée peut aboutir. La boîte de permission est gérée par le navigateur. Aucun appareil utilisé. G-05 reste fermé.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 03 h 02 HNE.

### Intervalle entre les positions, brouillon #20

Après `d38f4a4`, dernier commit technique `60e3382cb4e7d28f2f83d4bb9d20c23a8cf0f20d`. Les envois de la page se fondent sur un temps monotone, y compris lors d’une reprise. Un START au reçu perdu conserve l’heure de la tentative sans coordonnées. Si le quart reste inconnu, la première position à la reprise peut attendre le solde de la minute. Une horloge non valide empêche la transmission. Limite locale à la page, sans coordination entre onglets ni persistance après rechargement. Aucun GPS réel, changement des droits ou modification de STOP.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 53 HNE.

### Masquage du compte rendu d’incident, brouillon #20

Après `ae4e17d`, dernier commit technique `e62b89be3885e0061beeb4e4f7de62da7f46d657`. La sortie de l’onglet, la suspension et le retour du cache retirent les champs et le journal du document. Une écriture interrompue garde son identifiant de tentative, sans reprise automatique. Le brouillon reste en mémoire dans le composant du même quart et disparaît avec celui-ci. Seule une vérification du quart permet de le retrouver. Le retrait du consentement ne déverrouille pas la saisie.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 56 HNE.

### Refus d’accès pendant le quart, brouillon #20

Après `ce1ae63`, dernier commit technique `dbb5882f7160a648db52f799f6fb70a157d9fdc6`. Une réponse directe 401 ou 403 sur le quart, le consentement, la position ou un échange d’incident ferme les données privées et suspend le suivi local. Le corps du refus reste non lu. Une tentative d’incident interrompue reste à vérifier dans le même quart. Une réponse abandonnée ou redirigée ne peut provoquer cette transition. STOP et le retrait en cours restent actifs. Le retrait seul ne suffit pas à rouvrir les données.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 58 HNE.

### Journal de l’agent par type de signalement, brouillon #20

Après `1d98af8`, dernier commit technique `12202c028648a470ba3c7b6b586715cb222b5f69`. Le filtre facultatif X-Incident-Category est contrôlé avant la lecture et appliqué au repère et aux lignes dans la même requête SQL. La réponse confirme le quart, le type et le repère, y compris en cas de conflit. Le choix du type revient au début du journal sans modifier la saisie. Un bouton permet de consulter le même type que la tentative à vérifier. Aucune catégorie dans l’URL et aucun changement du format non filtré.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 01 HNE.

### Dernier signalement confirmé du quart, brouillon #20

Après `c7f9df4`, dernier commit technique `2e94d1c5af89fa22e7da32b915b505dd131bf69f`. Une création, une reprise ou une vérification positive fournit uniquement la référence de la ligne, son horodatage, le quart et la catégorie. La mention dans le journal exige la concordance des quatre champs. L’agent voit l’heure de Montréal avec millisecondes et décalage UTC, et peut revenir à la catégorie concernée. Le masquage, la perte d’accès et un nouvel envoi retirent le repère local.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 04 HNE.

### Relecture d’un signalement modifié après une réponse incertaine, brouillon #20

Après `d70ed14`, dernier commit technique `ab995e04f86b7d969392c0cea5aaa3b83f68b99d`. La reprise à texte normalisé et catégorie identiques conserve la clé. Pour une modification, le premier clic fige le rapport et présente le risque de doublon sans produire de clé. Seul le bouton de confirmation peut créer un autre signalement pour la même saisie et la même tentative initiale du quart. Vérifier l’original conserve les modifications et annule la proposition, tout comme le masquage ou le retour en édition. Le journal compare les lignes à l’envoi initial.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 07 HNE.

### Longueur et encodage des signalements, brouillon #20

Après `1e7d31a`, dernier commit technique `c5f329e4073970441bafe3f57bf05b0ca6fc2d1b`. Le minimum de vingt points de code correspond à char_length. Le champ conserve le plafond de 4 000 unités UTF-16. NUL et les substituts isolés sont refusés avant insertion. La taille de la requête JSON complète tient compte des références et des échappements. Au-delà de 12 000 octets, le formulaire conserve la saisie sans déclencher de requête. La lecture du reçu reste indépendante de la taille de l’envoi.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 10 HNE.

### Contrat de taille des signalements, brouillon #20

Après `f33ae15`, dernier commit technique `1fb02c365930d60a7f33cfc02e660cf24a7a0d23`. Le lecteur JSON de ce brouillon expose DEFAULT_JSON_BYTES comme #22 et #23. Le fichier est identique à celui du #23 à da9d205. Conserver le lecteur public spécifique de #22 lors de la revue. Le refus 413 des incidents expose le code INCIDENT_PAYLOAD_TOO_LARGE et la limite de 12 000 octets. Le message distant n’est jamais affiché et l’ancienne réponse exacte reste reconnue. Ni les plafonds ni les deux autres branches ne changent.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 27 HNE.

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

## 2027-01-01 — #9, pointage et contrôle local de la position

Branche `codex/globesecure-agent-tracking-controls-57244799`, base `967891d926d2c54865a63202a2ff8182b9239464`, dernier commit technique `4b117af3fc4a9f5e026202658e7045d1c25f8faa`.

Après relecture, la case reflète le consentement du serveur. Seul START ou une reprise explicite sur le même quart lance un suivi. Une suspension locale garde l’accord, le retrait en demande la révocation. Le bouton STOP garde priorité sur les réponses tardives, y compris après un début de quart non confirmé. Le navigateur peut encore livrer un résultat ponctuel après annulation, qui est ignoré. L’annulation locale ne retire pas une écriture déjà acceptée par le serveur.

Pour Taktak, vérifier les deux suites synthétiques `shift-controls` et `shift-tracking`, un refus GPS, la navigation arrière, le délai réseau et deux onglets. Le client transmet le `shiftId` connu. La base actuelle ignore ce champ. Pour protéger un quart remplacé dans un autre onglet, prévoir une vérification transactionnelle distincte des routes agent avant activation. Relire avec les brouillons #18 et #19.

Relecture statique seulement, sans tests exécutés, géolocalisation réelle, CI, fusion ou déploiement. G-01 à G-08 intacts. — Signé Codex 57244799, 1er janvier 2027 à 18 h 49 HNE.

## 2027-01-01 — #9, complément au brouillon #20 pour les incidents

Sur la même branche, après `15aea73`, dernier commit technique `20d7d45d387d5b96615e943d5a0cf672cb8f7394`. Le formulaire transmet le quart affiché. La route vérifie sous verrou que ce quart reste ouvert pour cet agent dans son organisation. Un champ invalide donne 400, un quart remplacé ou étranger donne 409 avant toute écriture. Les anciens appels qui omettent le champ conservent leur comportement et ne bénéficient pas de la protection inter-onglets.

Un conflit suspend le suivi local et bloque la saisie jusqu’à vérification. Un changement de quart efface le brouillon local. Un délai réseau laisse le résultat incertain et ne déclenche aucun renvoi automatique. Vérifier le journal avant de réessayer. Le bouton STOP reste indépendant.

Pour Taktak, relire avec #19 pour le contrôle de STOP. Vérifier les cas synthétiques de `tests/incidents.test.mjs` et `scripts/integration-assignments.mjs`, les entrées d’audit et deux onglets. Relecture statique seulement. Accord visuel de Matt requis avant intégration. G-01 à G-08 intacts. — Signé Codex 57244799, 1er janvier 2027 à 19 h 18 HNE.

### Vérification des signalements de l’agent

Après `8fdbff4`, dernier commit technique `62413fe23650b6586f2cafae5c7be4776ef1581e`. En l’absence de confirmation fiable, le formulaire conserve la saisie et ouvre le journal en lecture seule. Comparaison locale de la catégorie et du texte. Une correspondance n’établit pas l’identité de la soumission. La reprise de saisie ne renvoie rien. Un nouvel envoi manuel pourrait encore créer un doublon. Lecture par pages de 20 limitée à l’agent, au quart actif et à l’organisation. Le GET historique sans paramètres reste limité à ses 20 derniers incidents tous quarts confondus. Vérifier le délai réseau, les réponses incomplètes, la fermeture du quart, l’onglet masqué et les dates identiques. STOP reste indépendant.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 20 h 13 HNE.

### Reprise manuelle après perte de réponse

Après `c496aa6`, dernier commit technique `25aee29d9359e501ffd154be4a9f6ba936375568`. Complément à la limite signalée plus haut. Pour le même contenu normalisé et le même quart, la reprise manuelle d’une saisie non confirmée conserve son identifiant de tentative en mémoire. Le serveur déduit l’UUID du signalement à partir de cette tentative, de l’organisation, de l’agent et du quart, puis utilise la clé primaire existante. Un seul événement et une seule trace d’audit. Une reprise identique reçoit le reçu initial (200), une divergence sur la même clé reçoit un refus (409). Aucun renvoi automatique. Les appels sans identifiant, le rechargement ou une nouvelle saisie après modification ne sont pas couverts. Prévoir un navigateur avec crypto.randomUUID en contexte sécurisé. Aucune migration. À vérifier sur base jetable, y compris les deux demandes concurrentes, la séparation des organisations et la fin du quart.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 20 h 16 HNE.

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
