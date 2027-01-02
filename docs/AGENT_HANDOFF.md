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

## 2027-01-01 — #9, confidentialité des formulaires publics

Branche `codex/globesecure-public-form-privacy-57244799`, base `967891d926d2c54865a63202a2ff8182b9239464`, dernier commit technique `f8a9c70eec99e4f48a159362fbe8edd62e0da298`. Les pages de contact, soumission et recrutement gardent leurs conditions d’ouverture. Les champs sont désactivés tant que JavaScript ne prend pas en charge le formulaire. Une transmission native est limitée à POST vers la route locale. La réponse doit confirmer la réception avec 201 et `ok: true`.

Pour Taktak après autorisation, vérifier les quatre cas de `tests/public-intake.test.mjs`, les assertions de rendu initial sur serveur isolé, la navigation clavier, le double clic et la perte de réponse. Le verrou couvre un formulaire monté. Après une interruption, aucune nouvelle tentative n’est automatique. Un nouvel onglet ou une nouvelle tentative manuelle ne sont pas dédupliqués par le serveur.

Relecture statique uniquement. Aucun formulaire activé, essai, envoi, CI, déploiement ou fusion. G-01 à G-08 intacts. — Signé Codex 57244799, 1er janvier 2027 à 19 h 00 HNE.

### Complément mobile du 2027-01-01 — PR #22

Suite de `39f932e`, dernier commit technique `90deff4c2f286c53a40c582b70984eae8ed73162`. Sur `/contact` et `/soumission`, une seule décision `intakeReady` détermine le message initial et la présence du formulaire. Si la réception est fermée, le lien mène aux coordonnées et aux heures de bureau publiées dans l’inventaire du 14 octobre 2026. Aucun téléphone, courriel ou délai de réponse ajouté.

Pour Taktak, vérifier le clavier, le zoom et les écrans de 320 et 390 px. Les deux scripts existants contrôlent désormais les liens et les formulaires à partir des mêmes lectures HTML. Relire `scripts/smoke-http.mjs` avec la branche du catalogue #21. Aucune exécution, activation, transmission, fusion ou livraison. G-01 à G-08 intacts.

— Signé Codex 57244799, 1er janvier 2027 à 19 h 03 HNE.

### Complément du 2027-01-01 — accusé de réception des formulaires, brouillon #22

Après `390f155`, dernier commit technique `843c522aa48480a1b5fdc6ee008141baf2a79c0e`. Le délai client de 45 secondes couvre la requête et la lecture du corps de la réponse. Un départ de la page interrompt l’attente. Une interruption ne retire pas une demande déjà acceptée par le serveur.

Après une réponse incertaine, il faut rouvrir le formulaire pour le relire, puis effectuer une nouvelle soumission explicite. Une confirmation tardive du premier essai ne peut pas valider le suivant. Les refus explicites permettent une correction. Les conditions de réception et le transport sont inchangés. Le verrou reste limité à un formulaire monté. Les nouvelles tentatives manuelles ou depuis un autre onglet ne sont pas dédupliquées côté serveur.

Pour Taktak, vérifier les scénarios ajoutés dans `tests/public-intake.test.mjs` avec horloge simulée, le retour arrière et la navigation au clavier après interruption. Relecture statique seule. Aucune exécution, collecte, transmission ni activation. Accord visuel de Matt avant intégration, G-01 à G-08 intacts. — Signé Codex 57244799, 1er janvier 2027 à 19 h 36 HNE.

### Complément du 2027-01-01 — choix du service, brouillon #22

Après `59a9fe0`, dernier commit technique `19f01bb0939545a5402fdc08da7b03d5a8545716`. Sur `/soumission`, le paramètre `service` peut suggérer un seul des six codes publics existants. Le choix reste modifiable. Les valeurs répétées, inconnues ou réservées à la saisie manuelle laissent le choix vide. Les autres renseignements et le consentement restent à saisir. Le parcours `/contact` et la condition d’ouverture restent inchangés.

Pour Taktak, vérifier les choix avec `quote-services`, le rendu avec et sans réception, le refus des valeurs multiples et la modification manuelle avant envoi. Relire avec le catalogue #21 et conserver les assertions des deux versions de `scripts/smoke-http.mjs`. Aucun essai, envoi, changement de configuration ou déploiement. Accord visuel de Matt avant intégration, G-01 à G-08 intacts. — Signé Codex 57244799, 1er janvier 2027 à 19 h 39 HNE.

### Validation des formulaires publics avant transmission

Après `ab003ea`, dernier commit technique `fab3b0270b3286e5a09f170945bedc2028e07e53`. Le navigateur réutilise les validateurs de soumission et de candidature, vérifie le consentement manuel, refuse les champs connus répétés et ne prépare que les valeurs prévues. Le plafond JSON de 12 000 octets reste inchangé. Une erreur locale cible le champ visible concerné et garde la saisie. Aucun départ de requête ni délai avant validation. Les contrôles serveur, la politique de confidentialité et les conditions de réception restent en vigueur. Vérifier avec des données fictives les espaces seuls, le champ dupliqué, la limite en octets et la correction au clavier, sans envoi réel.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 20 h 19 HNE.

### Adresse de réponse et refus des formulaires

Après `53c66a1`, dernier commit technique `f04ac7ed223bfe79ba539d51538edc14d18a6b01`. Les deux formulaires et le transport appliquent la même règle d’adresse unique. La limite de 254 caractères reste en place pour les réponses. La validation porte sur le format et ne garantit pas la réception. Les routes de candidature et de soumission sont couvertes par un substitut en mémoire qui n’importe pas le transport. Les scénarios comprennent un refus de réponse ambiguë, les destinataires absents, le consentement et les limites indépendantes. Aucun secret ni transport réel requis pour ces cas. Aucun changement du quota ou des conditions d’ouverture.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 20 h 22 HNE.

### Reprise manuelle après un refus temporaire, brouillon #22

Après `84aa37d`, dernier commit technique `84b992f14ed73bc9573fdb5f1c9fbf66bb2e0f55`. Sur un refus 429, les deux routes indiquent le temps restant dans la fenêtre en cours. Les formulaires affichent l’heure locale de reprise et laissent les champs modifiables. Seule une nouvelle action de la personne relance l’envoi. Sans délai valable, le refus reste générique. Les compteurs restent propres au processus serveur et la temporisation de l’interface ne persiste pas au rechargement.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 20 h 26 HNE.

## Vérifications

La CI de référence avant le présent travail : `38792757570` (réussie).
- `38844177738` (migration 011 et tests unitaires), **réussie**.
- `38844162817` (API + scénarios PostgreSQL de planification), **réussie**.
- `38844303675` (statuts suspendus et tests multi-tenant), **réussie**.
- Le dernier lot CSV `f1b86824` et le présent commit documentaire doivent être **revérifiés** sur GitHub Actions avant de déclarer le SHA final valide.
- CI : `npm ci`, `npm test`, `npm run build`, démarrage Next.js standalone + smoke HTTP, `scripts/integration-assignments.mjs` avec PostgreSQL 16 jetable; `scripts/migrate-db.mjs --apply` deux fois pour tester l'idempotence des migrations 001–011.
- Tests couvrent rôles TAKATAK simulés, deux tenants, propriétaires de données, échéance réelle et volontairement dépassée en DB de test, scans réconciliés, annulations, suspension, et confidentialité CSV. Les tests CI ne prouvent **pas** une connexion au vrai fournisseur TAKATAK OIDC.

### Parcours en mémoire, brouillon #22

Après `126321a`, dernier commit technique `cb17a28a955eeac82a533cc4ef1eac1a74d3f39a`. Les scénarios relient FormData, la soumission cliente et le POST de devis ou de candidature avec un substitut de transport en mémoire. Ils couvrent la modification du service proposé, le retrait du consentement avant envoi, la fermeture du canal et la perte du reçu après acceptation. Le navigateur ne confirme que le reçu 201 exact `{ ok: true }` et affiche une erreur locale pour un refus 400. Il n’y a ni navigateur réel ni relais SMTP dans ces scénarios. Le verrou reste propre à chaque formulaire monté.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 21 h 08 HNE.

### Focus des formulaires, brouillon #22

Après `9253049`, dernier commit technique `4847443260850d2471087d6083e683794864ea00`. Dès la transmission, si la sélection se trouve encore dans les champs, elle passe au groupe permanent des messages avant la désactivation. La réponse et l’expiration du délai ne déplacent plus le focus. L’action de relecture suit le reçu incertain. La correction ciblée restaure les attributs d’accessibilité précédents. Aucun changement du consentement, de la collecte ou du transport. Les simulations ne prouvent ni les annonces vocales ni la navigation réelle.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 21 h 32 HNE.

### Lecture bornée des reçus publics, brouillon #22

Après `6393e6a`, dernier commit technique `9c808bd7818374bd48788eec709ca0c7cb1fddbf`. Sur les deux formulaires, le reçu 201 doit être du JSON UTF-8, avec une seule clé littérale ok et la valeur true. La lecture vérifie 1 024 octets au maximum par longueur annoncée puis par flux décodé. La longueur doit correspondre au flux sans compression. Type inattendu, doublon, fin tronquée, départ de page ou délai dépassé imposent une relecture explicite avant toute nouvelle tentative. La fermeture du lecteur ne retarde pas ce verdict. Aucun changement aux canaux, aux quotas ou à l’activation.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 22 h 04 HNE.

### Réception des formulaires publics, brouillon #22

Après `36e07a6`, dernier commit technique `d44ff42d5903c96bfc850fe9be49a75685d6f005`. La lecture JSON des deux formulaires s’arrête sur interruption signalée ou après 15 secondes. Un refus 408 ou 413 ne dépend pas de la fin de la fermeture du lecteur. Aucun traitement du corps tardif, ni changement des 12 000 octets et des quotas. Ce délai porte sur la réception, sans garantie d’annulation si la transmission a déjà commencé.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 22 h 29 HNE.

### Accès mobile à la présentation de candidature, brouillon #22

Après `0c17de0`, dernier commit technique `da6264d263163cb152a1f4dfec920d05ed21a9ae`. La page /carrieres consulte une seule fois la disponibilité de la réception. Si elle est ouverte, une ancre clavier mène au formulaire. Si elle est fermée, seuls les renseignements de préparation et les liens utiles restent accessibles. Aucun dépôt de CV, aucune promesse de poste. Les contrôles de rendu initial incluent des paramètres d’URL fictifs, sans modification des options de collecte.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 22 h 32 HNE.

### Unicité des champs des demandes publiques, brouillon #22

Après `622daa5`, dernier commit technique `22cdecb8732619a1ab294747d9d087efd4913c91`. Après décodage du JSON, une clé répétée au premier niveau du formulaire entraîne un refus 400, même si le nom emploie des échappements Unicode. Le message ne reprend ni clé ni valeur. Les éléments imbriqués ignorés, la ponctuation du texte et les autres API gardent leur comportement. Les limites de débit, de temps et d’octets restent identiques.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 22 h 34 HNE.

### Disponibilité de la réception et confidentialité, brouillon #22

Après `c2cd14d`, dernier commit technique `09ccbdbe8fe96f20311ecb85770b89bcc36841c2`. Les deux pages et leurs routes partagent la validation de la configuration. Le devis refuse désormais une destination indisponible avant de lire les champs. Les deux routes vérifient à nouveau la destination après la lecture et refusent un changement de destinataire, une configuration invalide ou le retrait de l’accord. Une indisponibilité renvoie 503 sans détail de configuration. Ce contrôle précède la transmission et ne peut rappeler un message déjà accepté.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 22 h 37 HNE.

### Retour au service de référence, brouillon #22

Après `6a7f7f1`, dernier commit technique `ea2f1a690115d3f71721c4bf78ba449a68f7e970`. Les six codes de service exacts ouvrent une référence à la fiche française, même quand les demandes en ligne sont indisponibles. La destination ne contient aucun autre paramètre. Le formulaire garde un choix modifiable et distinct. Un paramètre inconnu ou répété et la page de contact restent sans référence. Lors de l’intégration avec #21, importer SiteHeader et SiteFooter depuis ../SiteFrame dans RequestPage.jsx et conserver les contrôles de soumission avec ceux du catalogue.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 23 h 53 HNE.

### Longueur du message public, brouillon #22

Après `ab5e686`, dernier commit technique `9a92f6deda35f4eb99aa332727b85fcf8e77f167`. Les trois parcours partagent un champ natif non contrôlé. Seuls les deux compteurs numériques entrent dans l’état local. Le minimum utilise le texte sans espaces extérieurs, la place restante utilise toutes les unités UTF-16. Les annonces changent aux seuils du minimum, de 100, 20 et 0 restants. Le contrôle distinct en octets reste nécessaire, notamment pour les caractères multioctets. Aucune modification du consentement, du transport ou de la disponibilité.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 23 h 58 HNE.

### Intégrité des formulaires publics, brouillon #22

Après `030ec1f`, dernier commit technique `7694c8612481a897fbc612e37d5265b855b62bbf`. Contact et carrière refusent les plages avant lecture et comparent les octets du contenu à la longueur déclarée avant validation. Une réponse partielle ou redirigée ne peut confirmer un envoi, déclencher un délai ni permettre de renvoyer sans relecture. Limites inchangées. Aucun changement des destinations, du lecteur privé ni de l’activation.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 14 HNE.

### Séparation des champs de contact et de carrière, brouillon #22

Après `0f1a09b`, dernier commit technique `b24b2a724c5e9e7279fb8e72b5d66f23e938a998`. Les deux formulaires refusent les séparateurs de ligne et les contrôles sur une seule ligne avant nettoyage. Les valeurs non textuelles et les unités Unicode isolées sont refusées avant traitement. Le contrôle du navigateur précède la conversion en FormData. Les accents, caractères supplémentaires, paragraphes et tabulations du message restent valides. Aucun changement des canaux ni du consentement.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 17 HNE.

### Délai manuel après refus des formulaires, brouillon #22

Après `08359c3`, dernier commit technique `eff115d40e22fe4ad6ce2391db013524bc72d187`. Une réponse 429 portant un délai valide déclenche la même attente dans l’interface et dans la fonction d’envoi. L’horloge monotone du navigateur mesure le temps et l’heure civile ne sert qu’à informer la personne. Le retour sur une page masquée recalcule l’indication et autorise uniquement une nouvelle action explicite après le délai. Les champs restent modifiables et les limites serveur sont inchangées. Selon le navigateur, une mise en veille peut suspendre aussi l’horloge monotone.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 22 HNE.

### Réponses privées de contact et carrière, brouillon #22

Après `31ac8a1`, dernier commit technique `cb500104e18f2acb7427729898785892d4d995b6`. Les routes retournent du JSON avec private, no-store pour les succès et tous les refus. Seul le 429 porte Retry-After. La lecture des reçus 201 vérifie la politique de cache avant le corps, avec le même module que le #16. En cas de cache absent ou contradictoire, le reçu est écarté sans attendre la fermeture du flux. Le formulaire exige une relecture manuelle. Aucune modification des destinations, de l’activation ou des plafonds.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 24 HNE.

### Encodage des formulaires publics, brouillon #22

Après `5ead907`, dernier commit technique `b56e62aeaa0ab18d01db33f52f59b3415621d173`. Contact et carrière exigent un seul type application/json, avec UTF-8 facultatif et sans compression. Les paramètres supplémentaires ou contradictoires et les codages multiples provoquent un 415 avant ouverture du flux ou démarrage du délai. Les interruptions et contenus partiels gardent la priorité et le lecteur général reste inchangé. Les deux routes sont couvertes par des scénarios en mémoire.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 26 HNE.

### Messages collés sans troncature, brouillon #22

Après `3821644`, dernier commit technique `374da5129ff79b3b67f513e2345e64784c762b2a`. Le champ partagé garde tout le texte et indique le nombre d’unités à retirer. Il recalcule sa validité à la saisie, à la prise de focus et au retour sur la page. Les deux bornes ignorent les espaces extérieurs comme les validateurs. Les annonces changent par seuil sans répéter le contenu. Les 12 000 octets et la validation avant envoi restent indépendants.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 30 HNE.

### Consentement après navigation et relecture, brouillon #22

Après `c7ab99c`, dernier commit technique `09368c438ff69bf4b7909f4cf86cdcfe177179c1`. Un état local associe l’activation de la case au menu et à l’option courants. Une coche restaurée seule ne suffit plus. Le retour en cache, le changement de domaine ou de service, y compris une nouvelle suggestion de fiche, et la relecture après envoi incertain exigent un nouveau choix. Le texte et le délai de reprise restent en place. Les deux contrôles de balisage exigent une case obligatoire, unique, décochée et sans remplissage automatique.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 33 HNE.

### Coordonnées collées sans coupure, brouillon #22

Après `7ce0829`, dernier commit technique `7903b7676efae798e44991c4c9618b0b8dece9c7`. Les champs de nom, courriel, ville, téléphone et organisation laissent le texte trop long modifiable. La validation native et les deux validateurs utilisent les mêmes plafonds après retrait des espaces extérieurs. Les erreurs de longueur ne reprennent pas les coordonnées. Les scénarios incluent une adresse dont le préfixe de 254 unités serait une autre adresse valide. Les règles de consentement, de message et de configuration restent en place.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 46 HNE.

### Entrée au clavier dans les coordonnées, brouillon #22

Après `317ee67`, dernier commit technique `1253c263088840ed092606ef4496681bc7634e4a`. Entrée simple dans un champ court valide passe au prochain champ visible puis au choix de service ou de domaine. Un appui répété ou un champ en erreur ne déplace pas le focus. Les menus, le message multiligne, le consentement et le bouton conservent leurs gestes natifs. Les contrôles de balisage couvrent les indications du clavier mobile et l’ordre des champs.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 49 HNE.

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
