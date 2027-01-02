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

### Quart de la tâche de site, brouillon #11

Après `0e92880`, dernier commit technique `50b013a7bd321e61fc0741210cb628e1a8b04613`. La liste agent renvoie le quart et son début pour les tâches sur lesquelles il peut agir. La lecture et la réalisation exigent le quart affiché. Son identifiant, son organisation, son titulaire et son état sont revérifiés sous verrou jusqu’à l’écriture de l’événement et de l’audit. Un écran périmé après reprise est refusé. Après actualisation, une lecture de la même version reste valable et la réalisation porte le nouveau quart. Aucun changement de migration ou d’activation.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 21 h 35 HNE.

### Pages des tâches et des affectations, brouillon #11

Après `3c9037b`, dernier commit technique `6164081ae2bd9572980fba537c492916ed2e5c3e`. Chaque lecture rend au plus 100 tâches et, pour la supervision, 200 affectations. Les deux listes avancent indépendamment. Les paramètres tasks et assignments portent le numéro demandé et le dernier identifiant de la page précédente. Un repère décalé entraîne un refus 409. Ce contrôle ne fige pas l’ensemble des données entre deux lectures. Pendant l’édition, la navigation est bloquée. Une actualisation explicite ou un enregistrement réussi revient au début. Le journal reste limité aux 20 derniers événements affichés et l’option demeure désactivée.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 21 h 38 HNE.

### Reçus et délais des tâches de site, brouillon #11

Après `939c9d7`, dernier commit technique `0ba76d840aa3c5a066a6a90a543e1de62e7f688e`. Délai choisi de 15 secondes pour chaque lecture ou écriture, réponse JSON comprise. Les confirmations vérifient le code HTTP, la version, le statut et les champs normalisés selon l’action, y compris l’affectation à la création et le quart des actions de l’agent. Une réponse incertaine impose une vérification manuelle. Après confirmation, l’échec de la lecture suivante conserve le message d’enregistrement. Un délai expiré ne prouve pas l’absence d’écriture. Aucun renvoi automatique ni changement d’activation.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 21 h 41 HNE.

### Historique antérieur de la consigne, brouillon #11

Après `2693354`, dernier commit technique `413b688781140c27b8cd244c7bd05418a2941cdb`. La supervision peut parcourir les événements antérieurs par pages de vingt dans la fenêtre existante de quatorze jours. Le repère est la version et l’action de l’événement le plus ancien affiché. La lecture lie le statut et la version de la tâche à son organisation, sans exposer les identifiants internes des événements ou des quarts. Un changement rend la suite indisponible et invite à actualiser. Aucune activation de la fonction ou migration.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 23 h 12 HNE.

### Séparation des listes agent et supervision, brouillon #11

Après `9b81496`, dernier commit technique `656276866b9f04819df168cd5e3fa9025c4c0a7b`. Avant la réponse HTTP puis avant le rendu, les lignes doivent correspondre au rôle. Seul l’agent reçoit les renseignements du quart actif, seule la supervision reçoit le journal et les choix d’affectation. Contrôle de cohérence des versions, actions, notes, heures et limites. Les anciennes consignes restent en lecture seule et les retards restent visibles à l’agent hors quart. Ni migration ni activation.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 23 h 15 HNE.

### Échéance de consigne en heure de Montréal, brouillon #11

Après `60aa8b4`, dernier commit technique `c5cfe24964a2ebcb9f7f9ac0cbc6bc00e71ca589`. Le superviseur choisit une minute et, au besoin, son occurrence ou la fin exacte du quart. Les bornes sont comparées en temps réel écoulé. Une révision sans changement de minute ni d’occurrence conserve les millisecondes. L’API reçoit toujours une échéance UTC et vérifie les bornes inclusives. Le champ et le module Montréal sont identiques à ceux de #12 et #15. Les cartes et le journal indiquent le décalage. Aucune activation ou migration.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 23 h 18 HNE.

### Filtrer les tâches de la supervision, brouillon #11

Après `0cd88c2`, dernier commit technique `cd681b7582ce623cf2c1e601af1833b2dced4ab0`. Après sélection des tâches visibles, le serveur applique le filtre avant la pagination. Les retards sont inclus dans « À faire ». Le répertoire des affectations garde son propre repère. Le filtre reste sélectionné après modification, navigation et actualisation. Les écritures et la lecture agent refusent ces paramètres. Aucun changement de schéma ni activation.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 23 h 34 HNE.

### Consignes inactives non terminées, brouillon #11

Après `a7ef329`, dernier commit technique `07b7e9189b4e45a2357c94618f3c3f3451a2400a`. La nouvelle vue de supervision filtre avant la pagination les tâches non terminées dont l’affectation ne permet plus d’agir. Le motif reflète la situation actuelle, par priorité de fin prévue, annulation, site inactif puis modification de l’affectation. Il reste limité à cette vue et ne donne aucune information sur la personne de remplacement. Le répertoire des affectations garde sa propre pagination. Option désactivée, aucune migration exécutée.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 01 h 57 HNE.

### Journal et audit des tâches de site, brouillon #11

Après `8bcf954`, dernier commit technique `b54854e3d039e33c7de00a1ce61e11992c051eac`. La création, la révision, la confirmation de lecture et la réalisation consignent directement la version verrouillée en base. Le journal préserve l’échéance de la ligne y compris les fractions de milliseconde des données existantes. L’audit reprend l’heure exacte de l’événement, l’organisation, l’auteur, l’action et le quart éventuel. Une écriture incomplète empêche la validation et la remise du reçu. Le formulaire conserve ses millisecondes. Aucun changement à la migration ou à l’option désactivée.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 01 h 59 HNE.

### Consignes à lire, à terminer et en retard pour l’agent, brouillon #11

Après `148a8d1`, dernier commit technique `dc5d9f75d0d206cc9350a9097c5b34cf2485c5ef`. Les vues À lire, À terminer, En retard et Terminées s’appliquent avant pagination aux seules affectations déjà visibles. Le choix reste actif après lecture ou réalisation. Une consigne révisée revient dans À lire. Les repères appartiennent à leur vue et les paramètres de supervision restent refusés. L’action requiert toujours le quart actif. Aucune activation ni migration.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 03 h 05 HNE.

### Suspension des consignes de poste, brouillon #11

Après `61b2389`, dernier commit technique `4b6af8445f72d2ad50f98c02e571c590a1f36ea1`. Le masquage ou la sortie de page interrompt la liste, le journal et les envois en cours. Le retour du cache impose aussi une actualisation manuelle. Une saisie non envoyée reste dans le formulaire masqué tant que sa cible peut être revue. Elle ne reparaît qu’après confirmation de la même affectation ou de la même tâche encore modifiable, y compris le quart de l’agent. Un envoi interrompu reste sans confirmation, sans renvoi automatique. Un reçu déjà confirmé reste visible si la relecture est interrompue.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 03 h 11 HNE.

### Réponses complètes et reçus propres à chaque action, brouillon #11

Après `b8b1e2c`, dernier commit technique `620c2d15e3e323363587b2cc620d76b6b71c41a6`. Le client lit une liste, une page du journal ou un reçu uniquement au statut attendu, sans Content-Range et avec application/json, éventuellement assorti d’un charset UTF-8. Les champs de chaque reçu correspondent aux colonnes de son opération. Le pointage de l’agent, les textes conservés, la version et le format UTC de l’échéance sont contrôlés. Un retour ambigu ne confirme jamais un envoi. Les refus HTTP restent distincts et le corps d’un refus reste privé.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 03 h 14 HNE.

### Consignes d’une affectation courante en supervision, brouillon #11

Après `6b32f05`, dernier commit technique `7259e8b21e054a6a89a15e8ba73986802381bac3`. Le sélecteur limite les consignes à une affectation et sa version exacte du répertoire. Le site, l’agent et les heures restent visibles dans la sélection. Les vues à faire, en retard et terminées restent disponibles. La création est liée au choix affiché. Une lecture PostgreSQL cohérente vérifie le répertoire puis filtre avant pagination. Une affectation déplacée, réattribuée ou étrangère donne le même refus. L’ancienne consigne demeure accessible dans la vue générale selon les règles antérieures. Aucun identifiant d’affectation sélectionnée n’est accepté comme filtre côté agent.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 03 h 19 HNE.

### Totaux et tranches de consignes, brouillon #11

Après `9e580c6`, dernier commit technique `97e3d4256b8069fb249c3fb8a473522dd9d2fde8`. Pour chaque liste, PostgreSQL compte les lignes accessibles après filtrage et avant pagination dans la requête de lecture. L’agent voit uniquement le nombre de ses consignes. La supervision voit aussi la taille du répertoire, indépendante du filtre. Les deux portails présentent le nombre de résultats, la tranche et la dernière page. Le serveur et le client écartent les totaux manquants ou incompatibles avec les lignes et la suite annoncée.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 03 h 23 HNE.

### Retrait des consignes après perte d’accès, brouillon #11

Après `ea13b47`, dernier commit technique `f58dc350a815b8dbd3bafc1c7a87580744dcc35f`. Un refus 401, 403 ou 404 pendant la lecture d’un historique encore ouvert retire la liste, le répertoire et les éditeurs. Les lectures voisines sont arrêtées, les écritures en cours restent non confirmées et la reprise exige Actualiser. Un conflit 409 reste propre à la tâche. Un historique déjà quitté n’a plus d’effet sur l’accès.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 19 HNE.

### Continuité des versions du journal, brouillon #11

Après `1b171f5`, dernier commit technique `d8fdad7771e3e066bca9251ed00c82cb6dd8e83f`. La lecture PostgreSQL et la navigation comparent chaque ancienne page à son repère indépendant. Pour une même version, titre, consignes et échéance à la microseconde doivent concorder. Une lecture ou fin doit correspondre à l’agent affecté. Le repère complet et le sujet de contrôle restent hors URL et hors enveloppe de réponse.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 23 HNE.

### Comparer les révisions d’une consigne, brouillon #11

Après `f26bd84`, dernier commit technique `2254c05a7ee8ed72e5f4f44870dbdc3d2991306e`. La supervision voit les changements de titre, de consigne et d’échéance, avec les valeurs avant et après. Si la révision commence la page, le lien de navigation existant vers les événements plus anciens permet de retrouver la comparaison au-dessus de la page précédente. Aucune lecture supplémentaire. Les différences sous la milliseconde restent visibles à l’heure de Montréal.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 25 HNE.

### Échéance inchangée lors d’une révision de texte, brouillon #11

Après `dcee694`, dernier commit technique `a55e56a0ca8b2e8e1c341af244014e9615c134f9`. Le client n’exprime pas les fractions sous la milliseconde. La même milliseconde que sur la ligne verrouillée conserve donc l’échéance PostgreSQL exacte. Une milliseconde différente utilise la nouvelle valeur. Les bornes du quart et l’heure courante sont contrôlées sur la valeur retenue. Le reçu reste en millisecondes et le journal conserve les microsecondes.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 28 HNE.

### Vue cohérente du répertoire et des consignes, brouillon #11

Après `fd3b232`, dernier commit technique `e5cebe318e112ff2091e68f1b96c9f3014fe19b3`. Toutes les vues de supervision lisent le répertoire et les tâches dans une même transaction PostgreSQL en lecture seule et isolation répétable. La lecture agent reste une seule requête. Une erreur de retour arrière entraîne le retrait de la connexion du pool et conserve l’erreur initiale.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 30 HNE.

### Fin de consultation des consignes agent, brouillon #11

Après `6353d02`, dernier commit technique `df15525ced99e34156693204166d2b2127a01886`. Chaque liste agent reçue utilise l’heure serveur X-Task-Read-At. La durée du trajet complet est soustraite par prudence. La page entière devient indisponible dès la première fin d’affectation, même après une veille. Les saisies expirées sont retirées et une écriture interrompue reste incertaine. Actualiser relit la première page sans renvoyer. Le retard d’une tâche ne ferme pas la consultation.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 33 HNE.

### Fin de consultation en supervision, brouillon #11

Après `6e29366`, dernier commit technique `652ac5dcbe20f11832828ce073f59a6b231021b3`. L’API indique la première limite des lignes affichées. PostgreSQL calcule les quatorze jours des consignes en lecture seule. Les affectations proposées et les tâches modifiables restent bornées par leur fin prévue. Les témoins de pagination restent exclus du calcul et le JSON public garde sa forme. La liste, le formulaire, la sélection et les historiques se ferment ensemble. La durée du GET est soustraite par prudence, ce qui peut avancer la fermeture. Actualiser recharge le début sans renvoyer une écriture incertaine.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 37 HNE.

### Retards des consignes affichées, brouillon #11

Après `ebd8f3f`, dernier commit technique `431cfe837e0813c7d02bf01315e355995ee960a6`. Un seul minuteur par page regroupe les échéances dépassées. La référence est l’heure serveur à réception, ce qui peut retarder le badge du temps de transport. La vue agent inclut les tâches en attente de pointage. La supervision exclut les anciennes affectations. Le nombre de nouveaux retards est annoncé sans modifier les filtres ni l’ordre, les totaux ou la saisie. Actualiser reste nécessaire pour inclure les autres consignes. Aucun envoi externe.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 39 HNE.

### Lecture et révision concurrentes, brouillon #11

Après `fcce00e`, dernier commit technique `cc6949745cd1bf700f39220fba009f81b176a057`. Le formulaire de révision envoie l’état observé dans expectedStatus, obligatoire uniquement pour cette action. Un ancien client sans ce champ reçoit 400. Sous verrou de la tâche, une lecture confirmée depuis l’ouverture du formulaire provoque un conflit 409 avant toute écriture. Une révision après actualisation reste possible et demande une nouvelle lecture à l’agent. Les reçus, le schéma et les droits restent inchangés.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 42 HNE.

### Vérification avant révision, brouillon #11

Après `d68af48`, dernier commit technique `1cb19029ecb6803e324c032753b6449ec1080518`. Le premier bouton présente localement les différences normalisées et la précision du dernier événement. L’envoi exige une confirmation distincte. Une version identique reste possible, avec avertissement sur la nouvelle lecture. Revenir conserve les champs. Une reprise après suspension exige une nouvelle vérification. L’estimation de l’heure pour les deux formulaires inclut le temps de transport par prudence. Une échéance très proche peut donc être refusée un peu en avance. La base conserve le contrôle final.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 04 h 45 HNE.

### Accès direct aux consignes en retard, brouillon #11

Après `3d789fc`, dernier commit technique `c28935bd7b8318b77c7f3cc2a94594463fb6f54f`. Le sélecteur de la page courante regroupe les retards déjà présents et ceux du minuteur. Numéro sur la page, heure de Montréal, titre et site permettent de retrouver une fiche. La sélection exige la même position, le même identifiant et la même version. Échap sur la fiche ramène au sélecteur. Le choix disparaît pendant la saisie ou la suspension. Les filtres, les résultats et les droits restent inchangés. Aucun appel réseau ajouté. Option fermée.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 50 HNE.

### Vérification avant création d’une consigne, brouillon #11

Après `2741a5a`, dernier commit technique `2e12c301a0e4fb5ba3861f464544990806e7b998`. Le premier bouton présente le site, l’affectation, l’agent, le quart, le titre, la consigne normalisée et l’échéance en heure de Montréal. La création exige une confirmation à usage unique liée à la ligne et à sa version. La fin de la période de consultation, une autre cible ou la reprise imposent une nouvelle vérification. Échap et Revenir conservent la saisie. L’heure serveur estimée retire la confirmation à l’échéance. Le serveur conserve ses contrôles. Option toujours fermée.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 53 HNE.

### Reçu lié à la consigne affichée à l’agent, brouillon #11

Après `6cc9562`, dernier commit technique `ae8f90b523f1dee9db0bd3f28a5691d448372c88`. La lecture et la réalisation exigent une seule tâche de la page autorisée, le bon état, la version, le droit d’agir et le même quart. Avant l’envoi, la page conserve localement le titre, la consigne et l’échéance. Le reçu doit les reproduire exactement, avec la note normalisée. Un écart reste incertain sans autre envoi. Le corps de commande ne contient aucun de ces champs de comparaison. Option fermée.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 55 HNE.

### Concordance de l’événement et de l’audit de consigne, brouillon #11

Après `30ae984`, dernier commit technique `a3fe6a1cf39076258d1723e69047e0269d113d15`. Avant validation, la transaction des quatre actions compare la ligne verrouillée au reçu, l’événement à la ligne avec toute sa précision PostgreSQL et l’audit à l’événement. La comparaison du quart accepte les deux valeurs nulles des actions de supervision. Une divergence laisse la transaction sans reçu. Un scénario isolé décrit les suppressions et altérations sur tables temporaires. Aucune modification du schéma ni de l’activation.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 58 HNE.

### Relecture de la note de réalisation, brouillon #11

Après `b42f467`, dernier commit technique `bcdd05242ea04ca8ec18d42ca097f3f4239ff21f`. L’agent relit la version, la consigne, le site, le quart et la note avant de confirmer la fin. Une note vide est annoncée explicitement. La confirmation exige le même texte saisi et la même tâche modifiable. Échap conserve la note. L’ancien accord est inutilisable sur la page relue, même si le formulaire peut reprendre. Le dépassement de l’échéance de la consigne ne clôt pas le quart. Option fermée.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 00 HNE.

### Ordre de priorité des tâches de site, brouillon #11

Après `a0a73e4`, dernier commit technique `3148ada4cffc5f5f42ade070ca74be272e765d80`. Les pages agent distinguent les tâches à faire des tâches terminées même avant pointage. La supervision affiche en premier les consignes modifiables par échéance croissante, puis les archives par échéance décroissante. Les affectations suivent leur début. Le contrôle commun au serveur et aux deux portails refuse les inversions sans trier les données reçues. Il accepte les instants égaux à la milliseconde puisque PostgreSQL peut les départager à une précision supérieure.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 04 HNE.

### Confidentialité des réponses et commandes de tâches, brouillon #11

Après `c33d8c5`, dernier commit technique `2eda1f1093b7b5d2296d873bc6b8667adfe2b8ce`. Pour les deux listes, le journal et les quatre reçus, le portail exige une réponse JSON complète portant no-store sans directive contradictoire avant de lire le corps. Après un POST au reçu inexploitable, l’issue reste incertaine, sans répétition automatique. Les commandes sont contrôlées après vérification des droits et de l’origine, avant la transaction. Les doubles clés, même échappées, et types ambigus sont refusés. Le lecteur borné à 12 000 octets et les deux modules de contrôle reprennent les fichiers de #16 sans modifier cet autre brouillon.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 07 HNE.

### Saisie des consignes et des notes sans troncature, brouillon #11

Après `d6d3d6c`, dernier commit technique `70869ff3db4d9500f9985dd5e413e59fedd79e5c`. Le titre, la consigne et la note de réalisation affichent des compteurs reliés aux champs et des messages accessibles. Les collages restent modifiables sans troncature selon la longueur UTF-16 du navigateur. Le parseur partagé compte les points de code après normalisation et contrôle aussi les caractères interdits avant suppression des espaces extérieurs. Les limites de 140, 2 000 et 500 caractères sont inchangées. Le titre conserve les retours à la ligne collés pour correction, sans les accepter à l’enregistrement.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 10 HNE.

### Confirmation unique des révisions, brouillon #11

Après `7f4ec6b`, dernier commit technique `c550ddcff33fcf51e89f33f640024b36480c7abb`. Une comparaison ne peut être confirmée qu’une fois, même si la tentative échoue. Elle garde les différences immuables, vérifie la tâche, l’affectation, le destinataire, les consignes, la lecture et la date exacte du journal. Les versions identiques exigent toujours une confirmation explicite. Si l’échéance proposée passe pendant la relecture, le formulaire retrouve les saisies et place le focus sur le choix de l’échéance sans envoi.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 12 HNE.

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

## 1er janvier 2027 — tâches de site, brouillon lié à #9

Signé Codex 57244799 pour Taktak. [Réservation](https://github.com/takatakca/takatak-v1/issues/675#issuecomment-8293179952) et [suivi](https://github.com/takatakca/takatak-v1/issues/675#issuecomment-8293285192).

Branche `codex/globesecure-site-tasks-57244799` depuis `967891d926d2c54865a63202a2ff8182b9239464`. Dernier commit de code `8e3adc919a7e7a3b5940e2c50b9febc85bf4d255`.

- La supervision choisit un site actif via une affectation planifiée et fixe une échéance dans le quart. Une réaffectation fige les anciennes tâches. Le nouveau titulaire ne reçoit aucune ancienne consigne.
- L’agent voit ses tâches pendant la plage prévue. Seul un quart ouvert permet de confirmer la lecture puis la réalisation. Une révision exige une nouvelle lecture. La note de réalisation est facultative et limitée à 500 caractères. Ne pas y consigner de secrets ou de renseignements personnels.
- La supervision voit les tâches à traiter en premier, avec un recul de 14 jours pour les quarts passés. Les écrans indiquent toute coupure à 100 tâches, 200 affectations et 20 événements par tâche. Le journal PostgreSQL conserve les versions complètes. Les retards sont calculés à chaque actualisation.
- L’option serveur `GLOBESECURE_SITE_TASKS_ENABLED` reste désactivée en l’absence de la valeur exacte `true`. Seul le scénario d’intégration local la demande explicitement dans le code proposé. La retirer masque les écrans et ferme les API sans effacer le journal.
- Pour Taktak, après accord sur les limites de validation, vérifier les tests unitaires, le build et `scripts/integration-assignments.mjs` sur PostgreSQL local jetable uniquement. Contrôler les deux passages du migrateur, la séparation des organisations, une réaffectation concurrente, un double clic de fin et les écrans avec l’option absente. Vérifier aussi la conservation des notes et les droits sur le journal avant activation.

Relecture statique seulement. Aucune exécution de test, compilation, migration, CI, activation, fusion ou livraison. G-01 à G-08 restent en vigueur.
