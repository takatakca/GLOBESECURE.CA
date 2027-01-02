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

### Chargement des demandes de service, brouillon #16

Après `7c5cef4`, dernier commit technique `069c56e815e9de2f6b873c26f5c717d9ea955f0a`. Chaque lecture de liste a un délai propre de 30 secondes qui inclut le décodage. Les deux portails contrôlent les champs autorisés, les statuts, les dates et les curseurs avant affichage. Les dates d’étapes historiques manquantes restent admises. Une première page sans filtre lisible est requise pour abandonner une tentative non confirmée, avec un bouton pour la recharger. Une reprise à l’identique conserve sa clé. Aucun changement de rôle, de quota ni de requête SQL.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 22 h 10 HNE.

### Confirmation des demandes et décisions, brouillon #16

Après `4c93318`, dernier commit technique `2da2c8d963e9392a67507f128ab8713391220ff7`. Le POST avec clé retourne la même clé normalisée dans son reçu privé, y compris lors d’une reprise. Les anciens appels sans clé gardent leur réponse. Une décision n’est confirmée que si l’identifiant et le nouvel état correspondent à l’action proposée sur la ligne affichée. Les écritures sont limitées à 45 secondes, lecture JSON comprise. En cas de doute, la reprise reste manuelle avec la même clé tant que le formulaire reste monté. Aucun envoi automatique ni changement de quota.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 22 h 14 HNE.

### Filtrage des demandes par service, brouillon #16

Après `1284572`, dernier commit technique `ae7ba6773f48fbb7178d6fcae2a22572225aa998`. Les deux portails peuvent combiner service, statut et étapes. La portée de lecture du client reste limitée à ses propres demandes. Le repère et la page utilisent le même filtre avant les limites de 100 et 200. Après un envoi incertain, la préparation d’une autre demande exige toujours une vérification de la première page sans filtre. Les écritures et les règles de confidentialité ne changent pas.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 00 h 55 HNE.

### Saisie Unicode des demandes client, brouillon #16

Après `b50aba9`, dernier commit technique `c756b9b649268ecf3a0c326e1adefd59fd358427`. Le formulaire et l’API vérifient les minima PostgreSQL de 5 et 30 points de code après retrait des espaces aux extrémités. Les deux champs indiquent le manque. Les caractères NUL et les substituts isolés sont rejetés avant la création d’une tentative. Les plafonds HTML et JS, la taille de corps, le quota, le consentement, la clé en attente et le gel de collecte restent en place.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 00 h 58 HNE.

### Relecture au retour dans le portail, brouillon #16

Après `cc866dc`, dernier commit technique `cccb240627b7bfc2c8bad93a9ef913eece34b315`. Les deux files retirent les résultats à la mise en arrière-plan ou au départ de la page et relisent la requête courante au retour, y compris après restauration par l’historique. Les actions vérifient que la lecture est valide et non interrompue. Une erreur de lecture bloque l’envoi et conserve la saisie locale et la clé de reprise. La relecture ne rejoue aucune écriture. Les droits du serveur restent inchangés.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 01 h 01 HNE.

### Consultation d’un reçu client, brouillon #16

Après `9868a5d`, dernier commit technique `6850f0010d393c984ee72605fc9522dee0905637`. Après un envoi non confirmé, le client peut consulter le reçu en lecture seule. La clé de tentative passe dans X-Request-Attempt, hors URL. L’auteur et l’organisation proviennent exclusivement de la session. Une réponse exacte confirme la demande d’origine, conserve les modifications dans le formulaire et bloque un nouvel envoi jusqu’au choix explicite. Une absence ou une panne garde la clé en mémoire pendant la vie du formulaire. La recherche ne consomme pas de quota et ne modifie ni la collecte ni le consentement.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 01 h 05 HNE.

### Jour de réception des demandes, brouillon #16

Après `b5c9849`, dernier commit technique `85e6e388e95c7dbd095a199279e2700d13733490`. Les deux files combinent statut, service et jour civil à Montréal. La page et son curseur partagent les deux bornes locales, minuit inclus et minuit suivant exclu. Le lecteur écarte les réponses hors du jour demandé. Les dates et les étapes indiquent le décalage UTC pour distinguer les deux heures d’automne. Le reçu reste accessible et la préparation d’une autre demande passe par la première page sans filtre.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 01 h 11 HNE.

### Réception et décision après attente, brouillon #16

Après `1dbe53e`, dernier commit technique `24f6f5eebf0e463deac03484f59858f64634e4ff`. Le verrou auteur précède la lecture du reçu. Pour un nouvel envoi, une seule instruction SQL date la fenêtre de 24 h, la demande et l’audit. La supervision verrouille la ligne dans son organisation et son état, puis date la décision sans reculer par rapport aux dates existantes. Les événements et l’audit conservent la précision de la base. Aucune migration. La vérification isolée attend une dépendance réelle sur le verrou avant de faire expirer la dixième demande fictive.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 01 h 14 HNE.

### État après décision incertaine, brouillon #16

Après `09a2721`, dernier commit technique `28244ddb99b606eba4336737490eabc40a5bf717`. Un conflit ou une réponse incertaine propose une lecture manuelle, même si le curseur de la liste a expiré. L’identifiant est transmis par X-Service-Request à la route de supervision. Seuls l’état, la date et l’identifiant correspondant sont lus dans l’organisation active. La consultation n’attribue pas l’action. Délai de 15 s, aucun renvoi de décision, aucun contenu de la demande dans la réponse. Le repère reste en mémoire jusqu’à une autre action ou au départ de la page.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 01 h 26 HNE.

### Confirmation par demande en supervision, brouillon #16

Après `af4ca32`, dernier commit technique `1c961e1806452e3ee3b610e8f7d507c1fb3f7936`. La fenêtre de confirmation affiche le titre, le service, la date, la référence, l’auteur et le changement d’état. Revenir ou masquer la page retire l’accord. La ligne, la requête, son signal et la projection sont revérifiés une seule fois avant la décision. Les contrôles serveur restent inchangés.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 06 HNE.

### Réponses partielles des deux files, brouillon #16

Après `8e97592`, dernier commit technique `b5982984dadff28e3474475ddbde82e6f20a22e9`. Une réponse HTTP 206 ou portant Content-Range, même vide, ne donne ni liste exploitable, ni reçu, ni preuve d’absence ou de transition. Un refus partiel laisse la tentative en attente. La récupération exige une action manuelle avec la même clé ou la lecture de la décision. Aucun renvoi automatique.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 08 HNE.

### Suivi d’une décision incertaine, brouillon #16

Après `275b62c`, dernier commit technique `0d8628129e5976021827a6567ea685f15a8cfc70`. Une autre décision ne peut pas écraser un suivi ouvert. La supervision peut consulter l’état même après expiration du curseur et comparer celui-ci à l’étape attendue, sans attribution. Terminer le suivi libère les commandes sans envoi. La liste et le suivi disparaissent sur 401 ou 403, y compris pendant une écriture en retard. La reprise passe par une action manuelle.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 11 HNE.

### Retrait des demandes client au refus d’accès, brouillon #16

Après `a0f99c4`, dernier commit technique `cdaef8008d4857ed8d2011703926a1775efebd30`. Un 401 ou 403 direct sur liste, envoi ou lecture du reçu interrompt les opérations et retire formulaire, liste et avis. Après une relecture explicite autorisée, le formulaire est vierge. Une tentative antérieure non confirmée garde sa clé en mémoire et peut être vérifiée sans renvoi. Réponse partielle, tardive ou redirigée sans effet de confirmation. La collecte reste soumise au verrou de confidentialité.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 20 HNE.

### Concordance de l’audit des demandes de service, brouillon #16

Après `047ca45`, dernier commit technique `b5a9458e00326f2dc2e929840a396ce9360f37c1`. Avant de confirmer une création, le serveur distingue le quota épuisé d’une insertion incomplète. Une décision exige la ligne modifiée, son événement et l’audit concordants. Les comparaisons de locataire, acteur, action et horodatage se font en SQL. Toute divergence provoque le retour arrière prévu par la route, sans reçu. Les scénarios écrits utilisent uniquement des tables temporaires dans la transaction de la base jetable.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 23 HNE.

### Recherche locale sur la page de demandes, brouillon #16

Après `1529bdb`, dernier commit technique `332edf299a73b40a6ce7c1203aca79454e9f0d7b`. Les deux rôles disposent des références sur les fiches et d’une recherche par objet ou référence exacte. Une référence complète n’est jamais assimilée à un objet. Les correspondances gardent leur ordre. Aucun corps de demande ni auteur ne participe à la recherche. Le saut cible la fiche et Échap ramène au champ. Aucun changement de filtre, curseur, envoi, décision ou stockage.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 25 HNE.

### Fiche correspondant au reçu client, brouillon #16

Après `dd94129`, dernier commit technique `580b77746d32cb1a4702ae546029c0bd87e167e3`. Un reçu vérifié après envoi, reprise ou consultation manuelle fournit seulement la référence et la date de création au mécanisme de rapprochement. Si elles concordent sur la page personnelle active, le client peut lire l’état actuel et rejoindre la fiche. Une absence sur une page filtrée n’invalide pas le reçu. Aucun appel ni stockage supplémentaire.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 27 HNE.

### Ordre des dates d’une demande et de ses reçus, brouillon #16

Après `f52760d`, dernier commit technique `55c33aedf1e21105b42f63875019f8b4a5f9c843`. Les deux files vérifient l’ordre interne de chaque demande, de la création à la mise à jour, avec les étapes datées connues. Les dates identiques ou historiques absentes restent valables. Un reçu client antérieur à la création ne libère aucune clé. Un reçu de décision antérieur à la mise à jour examinée reste à vérifier manuellement, même si la ligne change pendant l’attente.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 29 HNE.

### Décision vérifiée puis demande relue, brouillon #16

Après `2060a35`, dernier commit technique `ed23b5ff1064354376d8a156b060fe628b860858`. La supervision compare la vérification manuelle à la fiche de même référence dans la liste relue. Une demande apparue ou modifiée est signalée avec son état relu. En cas de retour en arrière dans le temps ou dans les étapes, la comparaison masque les deux états et propose une nouvelle vérification sans renvoi. Une absence de la page filtrée ne résout aucune commande.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 32 HNE.

### Relecture de la demande client avant envoi, brouillon #16

Après `4a8093c`, dernier commit technique `327fb39abca77eaef74b7a9ad6fde583364c5b00`. Avant envoi, le client peut relire les trois champs normalisés et revenir à son texte avec Modifier ou Échap. Toute correction, modification de consentement ou perte de la lecture de référence invalide la confirmation à usage unique. Une relecture ne crée pas de clé et ne remplace pas le reçu antérieur. Le formulaire et le serveur gardent le verrou de collecte.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 35 HNE.

### Brouillon du formulaire réservé à son auteur, brouillon #16

Après `c55c949`, dernier commit technique `5bfdb414b85127c655291fa15a46ceff420adeea`. Le formulaire disparaît lors d’une suspension ou d’une relecture. Seuls le service, l’objet et la description restent en mémoire pour la reprise. Après lecture autorisée, le consentement et la relecture sont à renouveler. Un refus efface cette saisie. Le serveur contrôle le repère opaque de la page selon l’organisation et l’auteur sur la liste, l’envoi et le reçu. L’interface exige le même repère en retour avant d’utiliser une réponse positive. Les appels historiques sans repère et le verrou de collecte restent inchangés.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 40 HNE.

### Identité du superviseur au moment de la décision, brouillon #16

Après `a401d72`, dernier commit technique `f02b0d74b1510bcd0356da0b91c866246f9d083e`. La liste, la prise en charge, la clôture et la vérification manuelle contrôlent le repère de page du superviseur avant toute lecture de données ou transition. Les deux portails sont séparés même à identité égale. Après refus, la file abandonne la sélection et les références. Sans écho positif concordant, une décision reste à vérifier sans réémission automatique. Les appels antérieurs sans repère restent soumis aux droits de la session.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 43 HNE.

### Réponses privées des demandes de service, brouillon #16

Après `433716b`, dernier commit technique `3e3d632823bbb88078f4e662b213c609b4ebb352`. Les listes des deux rôles, les créations et reprises, le reçu, les décisions et l’état manuel utilisent la règle JSON privée de #26 à contenu identique. Un succès sans interdiction de stockage ou avec un type ambigu ne permet aucune lecture du corps. La clé de tentative reste disponible. Les refus et les délais gardent leur traitement. Les réponses simulées et le scénario d’intégration isolé décrivent les en-têtes attendus.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 45 HNE.

### Consentement et décision sans champ répété, brouillon #16

Après `208eecf`, dernier commit technique `b99d6820b33a71219ddc9c13c18bc08c10b0d1cd`. Les écritures de demande et de décision contrôlent le type JSON UTF-8 et comptent les champs de premier niveau avant d’accepter le résultat de la lecture. Un nom répété, même échappé, entraîne un refus. Le texte cité et les métadonnées imbriquées restent distincts des champs de commande. Une note de supervision fournie doit être une chaîne compatible avec PostgreSQL. Le lecteur borné conserve son comportement par défaut pour les autres routes.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 47 HNE.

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

## 1er janvier 2027 — consultation des demandes clients, brouillon lié à #9

Signé Codex 57244799 pour Taktak. [Réservation](https://github.com/takatakca/takatak-v1/issues/675#issuecomment-8293592602) et [suivi](https://github.com/takatakca/takatak-v1/issues/675#issuecomment-8293617422). Branche `codex/globesecure-request-queues-57244799` depuis `967891d926d2c54865a63202a2ff8182b9239464`, dernier commit de code `dc6a012fb44f8d20a23acb2328f57822d1526881`.

Les demandes sont consultables par état et par page, dans l’ordre décroissant de réception puis d’identifiant. Le client voit uniquement ses propres demandes dans son organisation, par pages de 100. La supervision traite les demandes de son organisation par pages de 200. Un repère sorti de la liste filtrée déclenche une erreur explicite. Revenir à la première page permet de reprendre la lecture. Les notes internes restent exclues.

Une confirmation d’écriture reste distincte de toute erreur de lecture ultérieure. L’interface n’effectue aucune reprise automatique des écritures. Le contrôle de confidentialité, le consentement, le quota de dix demandes sur 24 heures et les transitions existantes sont inchangés.

À vérifier par Taktak après accord sur les limites de validation. Les scénarios prévoient 104 demandes pour un auteur, 206 pour la supervision, des dates identiques, une décision qui déplace un repère et un autre tenant. Tests écrits et relus seulement. Aucun envoi, test, build, CI, changement réel, fusion ou déploiement. G-01 à G-08 intacts.

### Reprise d’une demande de service après perte du reçu, brouillon #16

Après `6c1d33d`, dernier commit technique `7ffcde30a1ebdd674b032c2bce550626033a7de4`. Chaque tentative du nouveau formulaire utilise une clé temporaire. Sous le verrou de l’auteur, l’API cherche le reçu avant le quota. Une reprise identique retrouve le statut courant sans ajouter de demande ou d’audit. Un autre contenu sous la même clé entraîne un refus 409. Une saisie modifiée après perte du reçu exige de vérifier la liste puis de préparer explicitement un autre envoi. La clé ne survit pas au rechargement, ni au changement d’onglet vers un autre formulaire. Les anciens clients sans clé gardent le comportement initial. Aucune migration.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 20 h 30 HNE.

### Historique des étapes de traitement, brouillon #16

Après `1962baf`, dernier commit technique `54ec375c90cd83ee0f6174fa481cd54e16faeb95`. Chaque fiche des deux portails propose le détail des étapes franchies. La réception provient de la demande, les dates de prise en charge et de clôture viennent des événements de la page autorisée. Les dates absentes sont signalées. Aucune note interne ni identité de l’intervenant n’est projetée. Le paramètre facultatif `timeline=1` conserve le format antérieur en son absence.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 20 h 33 HNE.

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
