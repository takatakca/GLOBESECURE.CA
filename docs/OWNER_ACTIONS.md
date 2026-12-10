# GlobeSecure — gestes du propriétaire (Matt)

Mis à jour : 2026-12-10 — signé Taktak. Aucun secret ici : seulement les noms de variables et les étapes.
Même logique que le fichier maître Drive « TAKATAK hosting (MochaHost → Coolify) — MAIN FILE » : un geste OWNER fait, dites son numéro à l'agent (« G-02 fait ») et il reprend la suite.

| Nº | État | Geste du propriétaire | Débloque |
|---|---|---|---|
| G-01 | À faire | Donner à l'agent un accès Coolify de courte durée (jeton API ou action à la main) pour créer l'application `globesecure` (build pack Dockerfile, branche `main`) dans un projet de **staging**, puis faire tourner le jeton. | Staging Coolify |
| G-02 | À faire | Créer dans ce même projet Coolify une ressource **PostgreSQL 16** (jamais MongoDB) et un compte applicatif à droits minimaux ; saisir `DATABASE_URL` dans les variables d'exécution de l'application. | Migrations 001–011 |
| G-03 | À faire | Saisir les variables SMTP de la boîte d'envoi GlobeSecure : `SMTP_HOST`, `SMTP_PORT`, `SMTP_TLS_MODE`, `SMTP_USER`, `SMTP_PASSWORD`, `CONTACT_FROM_EMAIL`, `CONTACT_TO_EMAIL`, `CAREERS_TO_EMAIL`. **Pas de Resend.** | Formulaires soumission + carrières |
| G-04 | À faire | Fournir/valider le client OIDC TAKATAK Auth de GlobeSecure : `TAKATAK_OIDC_ISSUER`, `TAKATAK_OIDC_CLIENT_ID` (+ secret si client confidentiel), `SESSION_SECRET`, redirection exacte `https://<url staging>/api/auth/callback`. | Portails agent / superviseur / client |
| G-05 | Décision | Approuver l'avis de confidentialité, la localisation GPS au quart et les durées de conservation ; seulement ensuite `PRIVACY_POLICY_APPROVED=true`. | Collecte réelle de données |
| G-06 | À faire | Sauvegarde complète et inventaire de l'installation actuelle de globesecure.ca chez MochaHost (racines `/home/bolonca/apps/globesecure` et/ou `/home/bolonca/globesecure.ca`) avant toute bascule. | Bascule |
| G-07 | Décision | Après staging vérifié par l'agent (SHA `/api/health`, formulaires, OIDC, PostgreSQL) : dire « oui » pour pointer l'enregistrement DNS du site vers Coolify. Courrier/FTP/cPanel restent chez MochaHost. | Mise en ligne LIVE du nouveau code |
| G-08 | À faire | Fusionner les PR prêtes quand vous les approuvez : #2 (revue concurrentielle, docs) et la PR SMTP + caméra + Coolify du 2026-12-10. | `main` à jour |

Côté agent (après chaque geste) : créer/relier l'app Coolify, appliquer les migrations avec les garde-fous, vérifier `/api/health.release` = SHA de `main`, tester formulaires (relais réel), OIDC et rôles sur deux tenants, puis consigner la preuve ici et dans Drive.
