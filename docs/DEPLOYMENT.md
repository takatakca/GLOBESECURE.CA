# Déploiement GlobeSecure / MochaHost

La génération Next.js se fait sur un runner GitHub Actions (Node 22), **jamais sur le terminal cPanel**. Les dépendances sont figées par `package-lock.json` et installées via `npm ci` en CI comme en staging. L'application utilise `output: "standalone"`.

## Protection de la production existante

Le nouveau dépôt ne reflète pas nécessairement le contenu déployé. Une cible historique a été identifiée sur MochaHost : `/home/bolonca/apps/globesecure`. Un ancien incident indiquait que la racine documentaire du domaine pouvait être `/home/bolonca/globesecure.ca`. Ne pas écraser l'une ou l'autre avant :
1. sauvegarde complète de l'application actuelle et de sa configuration (hors Git) ;
2. relevé des versions, pages, fonctions, dépendances et schéma DB en place ;
3. validation du mappage Node/cPanel, nom de script startup et des domaines ;
4. validation de la stratégie de bascule et de retour arrière.

## Variables de site

Copier `.env.example` vers `.env.local` pour le développement. En environnement serveur, injecter :

- `NEXT_PUBLIC_SITE_URL=https://globesecure.ca`
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_TLS_MODE`, `SMTP_USER`, `SMTP_PASSWORD`, `CONTACT_FROM_EMAIL`, `CONTACT_TO_EMAIL`, `CAREERS_TO_EMAIL` — **SMTP seulement**, Resend refusé (voir section Coolify ci-dessous)

En l'absence de ces dernières variables, l'API contact renvoie HTTP 503, sans perte silencieuse de demandes.

## CI et publication

`.github/workflows/ci.yml` exécute les tests et la compilation sur chaque push/PR. Le workflow `.github/workflows/staging.yml` peut transférer une version vers une racine de staging **distincte** uniquement après configuration et activation par la variable `GLOBESECURE_STAGING_ENABLED=true`. Le workflow interdit un chemin différent du motif `/home/<utilisateur>/apps/globesecure-staging` et ne touche pas la production historique. Pour publier un build en respectant cPanel :

- Générer `.next/standalone` sur GitHub Actions ;
- copier `.next/static` vers `.next/standalone/.next/static` et `public` vers le standalone ;
- transférer les artefacts vers une **nouvelle** racine de staging isolée via SSH/SFTP ;
- démarrer le `server.js` standalone avec Node 22, `PORT` adapté au service Node cPanel et les variables secrètes côté hébergeur ;
- vérifier `/api/health`, les pages, la réception du formulaire, les logs et le certificat TLS ;
- activer la bascule de production seulement ensuite.

Variables GitHub nécessaires au staging : secrets `GLOBESECURE_STAGING_HOST`, `GLOBESECURE_STAGING_SSH_PORT`, `GLOBESECURE_STAGING_USER`, `GLOBESECURE_STAGING_SSH_PRIVATE_KEY`, `GLOBESECURE_STAGING_KNOWN_HOSTS`, vars `GLOBESECURE_STAGING_APP_ROOT`, `GLOBESECURE_STAGING_URL`, et `GLOBESECURE_STAGING_ENABLED`. Provisionner l'application Node (startup `server.js`) et variables dans cPanel avant activation.

**État actuel : pas de déploiement de production affirmé ni déclenché.**

## Vérifier la version réellement déployée

Le build intègre le SHA Git dans `GET /api/health` (champ `release`). La CI vérifie cette valeur sur son serveur HTTP autonome, puis le workflow staging compare le SHA obtenu via l'URL publique de staging à `DEPLOY_SHA`. Un décalage fait échouer le pipeline, **même si l'endpoint renvoie 200**. Cela ne prouve pas une production saine : les dépendances et secrets réels doivent aussi être validés avant une bascule.

## Sécurité des formulaires publics

Les API de soumission et de recrutement échouent avec HTTP 503 tant que `PRIVACY_POLICY_APPROVED=true` n'a pas été approuvé dans le contexte légal réel et que la configuration SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_TLS_MODE`, identifiants), `CONTACT_FROM_EMAIL` et le destinataire `CONTACT_TO_EMAIL` ou `CAREERS_TO_EMAIL` ne sont pas configurés. Ne pas définir la variable d'accord par simple commodité.

Les formulaires appliquent une limitation en mémoire par instance. Les en-têtes `X-Real-IP` / `X-Forwarded-For` ne sont utilisés que si `GLOBESECURE_TRUST_PROXY_HEADERS=true`, une fois le proxy de confiance configuré pour retirer les valeurs client non fiables. Sinon le quota est partagé par instance. Déployer un contrôle anti-abus côté proxy/WAF pour une exploitation publique à grande échelle.

## Migrations et validation des nouveaux modules opérationnels (2026-10-15)

Après **sauvegarde vérifiée** et sur l'environnement de staging, appliquer dans l'ordre `db/migrations/001_init.sql` à `005_assignments.sql` sur PostgreSQL 16 ; ne jamais tester les migrations sur une base de production non sauvegardée. La migration 005 introduit `gs_agent_roster` et `gs_assignments`, rattachés aux sujets TAKATAK par tenant. Les droits du compte DB doivent rester minimaux.

`GlobeSecure CI` provisionne un conteneur PostgreSQL 16 éphémère et lance `node scripts/integration-assignments.mjs` après le build. Ce script exige explicitement `GLOBESECURE_ALLOW_TEST_DB=true` et refuse tout hôte distant ou base autre que `globesecure_test`. Il ne doit **jamais** être exécuté sur la production. Les exports d'heures nécessitent l'autorisation de superviseur et ne constituent pas des paies approuvées.

Une validation de production requiert toujours les vrais clients OIDC, les environnements certifiés, les données et permissions réelles, une politique de rétention et une procédure d'approbation des heures.

## Migration 006 et décisions des superviseurs

Après les cinq premières migrations, appliquer `db/migrations/006_shift_approvals.sql` uniquement sur une base sauvegardée/staging. Les approbations sont tenant-scopées via clé étrangère composite. L'API `/api/supervision/timesheets/approval` n'accepte que le rôle `globesecure_supervisor` sur un quart déjà terminé du même tenant ; chaque transition est inscrite dans `gs_shift_approval_events` (historique append-only) et `gs_audit`. Ne pas utiliser l'export CSV comme fichier de paie tant que les politiques de correction, double signature éventuelle, gestion d'arrondis, déductions et contrôles légaux n'ont pas été approuvés.

## Migration 007 — registre des sites

Appliquer `db/migrations/007_sites.sql` **après la migration 006**, sur base sauvegardée et en staging. Elle ajoute `gs_sites` (noms uniques par organisation, statut actif/inactif, auteur de création) et un `site_id` facultatif à `gs_assignments` avec FK composite `tenant_id,site_id`. Les anciennes affectations restent inchangées. Les nouveaux horaires liés à un site conservent également un libellé historique.

Les superviseurs gèrent les sites via `/api/supervision/sites` (GET, POST, PATCH); le rôle agent et le rôle client n'y ont pas accès. Désactiver un site bloque sa sélection pour toute **nouvelle** affectation mais n'annule pas les anciennes. Appliquer les migrations sur une base isolée, valider les rôles réels et les accès PostgreSQL avant la publication. Le staging sur MochaHost reste non provisionné selon les derniers états observés.


## Migration 008 et suivi des affectations modifiées

Après sauvegarde vérifiée et migration 007, appliquer `db/migrations/008_assignment_changes.sql` en staging. La table `gs_assignment_changes` contient un historique append-only de chaque modification d'affectation (paramètres précédents et nouveaux, superviseur, tenant). Le code n'effectue aucune modification de ce journal après insertion. Revoir les droits SQL applicatifs et les politiques de rétention avant production.

Le workflow CI utilise `scripts/integration-assignments.mjs` avec un PostgreSQL éphémère pour vérifier le refus d'une réaffectation vers un agent déjà occupé, l'acceptation d'une réaffectation autorisée, l'isolement des organisations, les rôles et les écritures d'audit. Une compilation CI ne remplace pas le test en staging réel avec TAKATAK Auth.


## Migrations guidées avec checksum — 2026-10-15

`node scripts/migrate-db.mjs --plan` énumère les migrations présentes dans `db/migrations` et leurs SHA-256 sans contacter PostgreSQL. L'application n'est **jamais** implicite : `--apply` exige `GLOBESECURE_MIGRATE_ENABLED=true`, `GLOBESECURE_BACKUP_VERIFIED=true`, `GLOBESECURE_DEPLOYMENT_ENV=staging` (ou `production` après validation formelle), et `DATABASE_URL` côté serveur. Ne pas saisir les secrets dans une commande partagée, un log ni dans GitHub.

Les migrations sont appliquées dans l'ordre 001 à 009 avec verrou PostgreSQL, transaction par fichier et empreintes sauvegardées dans `gs_schema_migrations`. Le script refuse qu'un fichier déjà appliqué ait une empreinte différente. L'environnement `ci` n'autorise que `127.0.0.1/localhost`, la base `globesecure_test` et `GLOBESECURE_ALLOW_TEST_DB=true`; ce contrôle empêche de pointer le banc de test sur une base distante. Le banc GitHub Actions exécute l'application puis une seconde fois pour contrôler l'idempotence.

La migration 009 exige de valider la politique de protection des demandes de service des clients avant l'activation. `PRIVACY_POLICY_APPROVED=true` ne doit être défini qu'une fois le traitement et la conservation réels documentés. **Ce runner n'a pas été exécuté sur MochaHost ni sur la production.**

## Migration 010 — points de contrôle et rondes

Après sauvegarde **réellement vérifiée** et migrations 001–009, appliquer `010_patrol_checkpoints.sql` en staging isolé avec `node scripts/migrate-db.mjs --plan` puis `--apply` après l'activation explicite des drapeaux de sauvegarde et d'environnement. La migration crée `gs_patrol_checkpoints` et `gs_patrol_visits` tenant-scopées et lie les visites aux quarts `gs_shifts` et aux sites `gs_sites`.

Les codes aléatoires de 192 bits ne sont **pas récupérables** : seul leur SHA-256 est conservé. En cas de perte/divulgation, désactiver le point puis en créer un nouveau. Leur impression doit rester hors des services QR tiers qui pourraient récupérer le code. Un code partagé entre personnes ou photographié peut être scanné sans présence sur le site : ne pas l'utiliser comme preuve juridique certaine. La caméra utilise seulement le navigateur de l'agent au moment de sa demande explicite.

La CI valide l'exécution et la réexécution sans modifications des migrations 001–010 sur PostgreSQL 16 local jetable. Aucun staging ou déploiement de production n'a été exécuté par cette mise à jour.


## Rotation des points et QR générés localement

La supervision utilise `vendor/qrcode-generator.mjs` (MIT, licence `vendor/LICENSE`) afin de rendre les QR en SVG sans service externe. Toute photographie d'un code constitue une copie exploitable. La fonction de rotation (`PATCH /api/supervision/patrol`, `action=rotate`) invalide le code précédent et garde l'historique des passages. Retirer les anciennes étiquettes après rotation. Le scanner utilise `BarcodeDetector` si disponible; une saisie manuelle existe sur les autres appareils.


## Migration 011 et monitoring des rondes

Exécuter d'abord `node scripts/migrate-db.mjs --plan` ; après validation formelle d'une sauvegarde et sur le **staging isolé**, appliquer `db/migrations/011_patrol_schedule.sql` **après 010** via `--apply` avec les drapeaux d'environnement déjà décrits. La migration crée `gs_patrol_schedule` et un journal append-only `gs_patrol_schedule_events`, liés par FK composites au tenant de l'affectation et du point de contrôle.

L'API superviseur renvoie les échéances calculées à la lecture et peut exporter un CSV. Elle n'effectue aucun envoi externe ou tâche de fond. Les contrôles en retard sont conditionnés au statut de l'affectation et à l'activité du site et du point, avec tolérance configurée. Le schéma actuel limite un passage attendu par couple affectation/point. Les consultations manuelles n'équivalent pas à une surveillance active : avant un lancement, préciser le calendrier de rafraîchissement, les destinataires, les modalités de notification et la conservation légale.

Staging GitHub actuellement **ignoré** ; ne pas réclamer de validation du code déployé tant que `/api/health` ne donne pas le SHA exact du nouveau build sur HTTPS.


## Cible Coolify + PostgreSQL sur Coolify (2026-12-10, Taktak)

Règles du propriétaire : PostgreSQL **sur Coolify seulement** (MongoDB interdit), courriel **SMTP seulement** (Resend refusé), aucun WordPress, aucun achat. Ce dépôt est maintenant prêt pour Coolify ; **rien n'a été créé ni déployé** sur Coolify par cette passe (aucun accès Coolify valide : voir `docs/OWNER_ACTIONS.md`, G-01).

- `Dockerfile` (build pack « Dockerfile » de Coolify) : `npm ci` verrouillé, `npm test` et `next build` **dans** l'image, exécution non-root du `server.js` standalone sur le port 3000, `HEALTHCHECK` sur `/api/health`. Coolify passe `SOURCE_COMMIT` : le champ `release` de `/api/health` doit égaler le SHA déployé.
- L'exécuteur `scripts/migrate-db.mjs` et `db/migrations/` sont inclus dans l'image mais **ne s'exécutent jamais au démarrage**. Après sauvegarde vérifiée : terminal Coolify → `node scripts/migrate-db.mjs --plan`, puis `--apply` avec `GLOBESECURE_MIGRATE_ENABLED=true`, `GLOBESECURE_BACKUP_VERIFIED=true`, `GLOBESECURE_DEPLOYMENT_ENV=staging|production`.
- Base : ressource PostgreSQL 16 dans le même projet Coolify, réseau interne, compte applicatif à droits minimaux dans `DATABASE_URL` (jamais dans Git).
- SMTP : `SMTP_TLS_MODE=starttls` (défaut, STARTTLS obligatoire, TLS ≥ 1.2) ou `implicit` (465). `none` est refusé sauf relais sur 127.0.0.1. Les routes renvoient 201 seulement si le relais **accepte** le destinataire ; un refus donne 502, jamais un faux « envoyé ».
- CI : `scripts/smoke-smtp.mjs` démarre le build compilé avec un relais SMTP local jetable et exige la réception des deux formulaires — aucun envoi externe.
- Bascule DNS de globesecure.ca : **seulement** après sauvegarde MochaHost, staging Coolify vérifié (SHA, formulaires, OIDC réel, PostgreSQL réel) et accord explicite de Matt. Courrier, FTP et cPanel restent chez MochaHost (règle du fichier maître hébergement).

## Migration 012 — noms de sites uniques quelle que soit la locale

Avant d'appliquer `012_site_name_unicode_unique.sql`, vérifier en lecture seule qu'aucun doublon n'existe :
`SELECT tenant_id, lower(name COLLATE "und-x-icu"), count(*) FROM gs_sites GROUP BY 1,2 HAVING count(*)>1;`
S'il y en a, la migration échoue sans rien modifier : les renommer d'abord. PostgreSQL doit avoir ICU.
