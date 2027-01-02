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

## 2027-01-01 — #9, cohérence des décisions de pointage

Branche `codex/globesecure-timesheet-review-57244799`, base `967891d926d2c54865a63202a2ff8182b9239464`, dernier commit technique `67acecdb5e219193f466e5cccea60c4f7a03cd57`.

Le relevé de supervision fournit `review_version`, nombre d’événements de décision pour le quart et son organisation, en chaîne décimale. La route d’approbation exige la même valeur dans `expectedVersion`. Les anciens onglets doivent recharger l’interface. L’historique doit rester en ajout seul. Après verrouillage du quart terminé, une version périmée entraîne un refus 409 avant toute modification. La mise en œuvre repose sur le niveau d’isolation PostgreSQL par défaut READ COMMITTED et sur le verrou commun à chaque décision.

Changer les dates ou perdre la confirmation du relevé retire l’accès aux actions et au lien d’export. Le début du quart définit la période UTC. Le CSV conserve ses cinq colonnes et relit l’état courant lors du téléchargement. Aucun changement des heures, de la paie, du schéma ou des limites de 93 jours et 2 000 lignes.

Pour Taktak, vérifier les scénarios synthétiques `approval`, `timesheet-review` et `integration-assignments`, deux confirmations simultanées et une ancienne décision après retrait. Vérifier aussi une date modifiée pendant la lecture et un échec de relecture après confirmation. Relecture statique seulement. Accord visuel de Matt avant intégration. G-01 à G-08 intacts. — Signé Codex 57244799, 1er janvier 2027 à 19 h 26 HNE.

## 2027-01-01 — #9, complément agent au brouillon #26

Même branche, après `130845b`, dernier commit technique `ef3f37a48beba6befe65810f15e14a6c0251146f`. Le relevé de l’agent utilise les paramètres de dates existants. Sans dates, il couvre aujourd’hui et les 29 dates UTC précédentes. Les paramètres vides ou répétés sont refusés. La date de début du quart détermine son inclusion. La lecture reste limitée à l’agent et à son organisation, aux quarts terminés, à 93 jours et à 500 résultats.

Pour Taktak, vérifier `agent-timesheets`, `timesheet-review` et les cas synthétiques de `scripts/integration-assignments.mjs`. Vérifier aussi un changement de dates pendant la consultation, puis une actualisation après décision du superviseur. Les agents ne reçoivent ni les notes ni les versions de décision. Aucun calcul de paie. Relecture statique uniquement. Accord visuel de Matt et G-01 à G-08 intacts. — Signé Codex 57244799, 1er janvier 2027 à 19 h 29 HNE.

### Navigation du relevé de supervision, brouillon #26

Après `838601e`, dernier commit technique `39a5f2a1342e8aff7dcce1ad256f58dcb249f050`. Après un 422, le responsable peut choisir une des deux périodes UTC contiguës puis demander le relevé. Les autres plages restent accessibles si un nouveau découpage est nécessaire. Une seule journée de plus de 2 000 quarts demeure bloquée. Pour un relevé complet, les filtres d’état et pages de 50 fonctionnent localement. Seules les lignes de la page affichée permettent une décision sur la version consultée. Le CSV relit toute la période sélectionnée, tous états confondus. Aucun changement de plafond, d’heures, de paie ou de requête SQL.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 21 h 19 HNE.

### Paramètres des relevés, brouillon #26

Après `2285ad3`, dernier commit technique `2a445765f67c2ee7d6f2843c0c6bf35c3ca46ee0`. Les routes de consultation exigent des paramètres uniques et non vides. Les paramètres pris en charge sont `start`, `end` et `format`. Les dates absentes restent facultatives, les valeurs vides et l’année zéro sont refusées. Seule la supervision dispose du format CSV. Une demande portant un filtre inconnu renvoie désormais 400 au lieu de produire un relevé plus large que prévu. Le scénario isolé compare l’ordre de 2 000 lignes sur les deux formats et vérifie que le dépassement ne produit aucune pièce jointe. Aucun changement des plafonds, droits ou décisions.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 21 h 22 HNE.

### Historique individuel des quarts, brouillon #26

Après `5a253d7`, dernier commit technique `7f0f519319958d3b34947ae0f955707f4e1badb1`. L’agent peut filtrer ses pointages par état, puis parcourir les pages de 50 lignes, une fois les données personnelles vérifiées. Une période au-delà de 500 quarts propose des sous-périodes UTC adjacentes sans les charger. Une seule journée trop chargée reste signalée sans résultat partiel. Le délai de 15 secondes inclut la lecture JSON. Les commandes de navigation sont communes avec la supervision. Aucune action d’approbation ni export dans la vue agent.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 22 h 17 HNE.

### Décision de supervision et version du pointage, brouillon #26

Après `74a3093`, dernier commit technique `690dee05c68cc9a2ba54ba61ae986c57b8c1b704`. La durée affichée doit correspondre au quart avec la tolérance d’arrondi du serveur. Une décision confirmée identifie le quart, la cible et la version suivante après insertion d’un événement sous verrou. La version reste une chaîne décimale exacte. Chaque lecture et décision dispose de 15 secondes, sans nouvel essai automatique. Un échec de la relecture ne supprime pas le reçu. Aucun changement de rôle, de paie ni de confirmation manuelle.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 22 h 21 HNE.

### Concordance du CSV avec les pointages consultés, brouillon #26

Après `f6d5cf1`, dernier commit technique `84c69271b4b76083fd8b3ba62f95604b8fa23898`. Au clic, le portail relit la période complète par la route JSON de supervision. Il compare les quarts dans l’ordre, y compris les versions et les états hors page. En cas de concordance, il produit localement les cinq colonnes avec le formateur de l’API, sans deuxième lecture. Un écart, un délai dépassé ou un changement de période interdit l’export. Un dépassement de 2 000 quarts propose le découpage existant. L’API CSV directe reste disponible avec son comportement antérieur. La demande de téléchargement ne prouve pas l’enregistrement sur disque.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 01 h 17 HNE.

### Sommes des heures enregistrées, brouillon #26

Après `c752197`, dernier commit technique `8dbec2d42955b218c05f53ee9debb20e49522bac`. Les deux portails additionnent les centièmes inscrits sur chaque quart du relevé UTC complet. Le filtre souligne le sous-total correspondant même sur les pages suivantes. La synthèse disparaît avec le relevé si les dates changent ou si une consultation échoue. Chaque portée repose uniquement sur les lignes déjà autorisées, sans requête supplémentaire ni calcul de paie. Le format du CSV reste inchangé.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 01 h 19 HNE.

### Révision des heures d’un agent, brouillon #26

Après `229130e`, dernier commit technique `1523c3f7068ebf4a2c01d0e224984f690b4b1b8f`. La supervision peut limiter le relevé à un identifiant exact déjà présent dans la période. Ses heures, ses états et ses pages sont calculés avant de proposer une décision. La sélection persiste après relecture. Si l’agent manque, aucune donnée de remplacement ni action ne s’affiche sans nouveau choix. Le CSV reste celui de tous les agents et de tous les états. Sélecteur local, sans identifiant en URL ni changement des accès.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 01 h 22 HNE.

### Chronologie des approbations, brouillon #26

Après `f6d1e9a`, dernier commit technique `b18b44298bc479d0c11f01aa906ef84efb2e9d87`. L’heure de la décision vient de l’instruction qui suit les verrous et le contrôle de version. Elle ne précède ni la fin du quart ni la décision précédente. L’événement et l’audit reprennent cet instant avec la précision PostgreSQL. Toute chaîne incomplète déclenche une annulation de la transaction. Heures déclarées, versions, états, limites et CSV inchangés. Le scénario local attend un blocage confirmé de la demande de retrait, puis pose sa borne avant la libération du quart.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 01 h 47 HNE.

### Reprise des relevés de pointage, brouillon #26

Après `eb0423f`, dernier commit technique `aaf9925cab5594a02d708aad84d8d4928d00653e`. Les deux vues retirent les relevés et les totaux au départ de la page ou quand l’onglet passe en arrière-plan. Le retour déclenche une lecture de la seule période demandée. Les dates en cours de modification n’entraînent aucune requête. Une décision interrompue reste incertaine et doit être vérifiée sur le relevé. Ni le POST ni le CSV ne sont relancés. Le module de visibilité et ses scénarios reprennent les fichiers communs aux brouillons #17 et #23.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 01 h 51 HNE.

### Contrat des relevés et des reçus, brouillon #26

Après `0d38c66`, dernier commit technique `3f825c558c89767cb9f48979916a4b834054062b`. L’enveloppe du relevé de supervision, sa période et les sept champs de chaque ligne sont vérifiés avant affichage et export. Une ligne invalide ne peut pas produire de décision. La lecture des deux portails et celle du reçu refusent un statut 200 accompagné de Content-Range avant de lire le corps. Versions, limites et écritures inchangées.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 02 h 21 HNE.

### Identifier un pointage avant décision, brouillon #26

Après `a955871`, dernier commit technique `03337eebcdc623cee9a11d1191acc169e25068d6`. La ligne, le libellé accessible et le dialogue s’appuient sur les mêmes données. Les dates UTC gardent leurs millisecondes. La référence complète, l’état et la version exacte différencient les pointages similaires. Les caractères invisibles de l’identité sont représentés explicitement sans altérer la valeur envoyée ni le CSV. Une divergence entre le contenu affiché et le dialogue bloque la demande.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 02 h 23 HNE.

### Chevauchements entre quarts terminés, brouillon #26

Après `9daf3d3`, dernier commit technique `095dae2a8af50c0c59724bb97cbd36ada890cac2`. La supervision repère les intervalles positifs qui se recoupent pour le même identifiant exact, avant filtre par état et pagination. Une ligne concernée indique un exemple et l’intervalle UTC commun, repris avant décision. Seuls les quarts terminés du relevé consulté sont comparés, à la milliseconde affichée. Un quart commençant hors de la période ne fait pas partie de cette vérification. Heures, totaux, export et demande de décision inchangés.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 03 h 48 HNE.

### Comparaison locale des quarts signalés, brouillon #26

Après `5d14787`, dernier commit technique `480a1e5ddf5537f15fd9f0b7c23f8fa3ed6ded9d`. La supervision peut limiter le tableau aux chevauchements sans changer la portée des heures ni celle du CSV. Le filtre reste explicite quand tous les chevauchements disparaissent. Un volet en lecture seule indique la référence de l’autre quart, ses heures UTC, sa durée, son état et sa version. Seule la ligne principale peut porter une décision. Aucune lecture ni opération supplémentaire.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 03 h 50 HNE.

### Arrêt des relectures de pointage sur refus, brouillon #26

Après `7f93279`, dernier commit technique `5dca53bed6ec3eb1c88c79c56e05d5da61ad240c`. Les écrans de pointage de l’agent et de la supervision retirent les lignes, les totaux et les choix privés sur un 401 ou 403 courant. La vérification du CSV et la décision peuvent fermer uniquement le relevé dont elles dépendent. La reprise du navigateur ne relance pas la lecture après un refus. Le formulaire permet une consultation manuelle. Les reçus confirmés restent distincts du résultat des relectures. Aucun changement de commande, de serveur ou de paie.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 53 HNE.

### Référence et heures exactes du pointage personnel, brouillon #26

Après `043b72f`, dernier commit technique `71a57f0fdb5e2cd1485b0db7f3f17d0f80c09770`. Le volet de chaque ligne individuelle donne la référence du quart et ses deux bornes en UTC et à Montréal à la milliseconde près. Le décalage correspond à chaque instant, y compris durant les changements d’heure. Seules les lignes personnelles déjà autorisées sont admises. Aucune requête, donnée de supervision ou modification des heures et des états.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 56 HNE.

### Rechercher une référence dans le relevé affiché, brouillon #26

Après `3e65fab`, dernier commit technique `005fb1d70090cab96bd2314d15f2a0712addb8dc`. Le formulaire de recherche des deux portails retrouve un quart par référence complète dans les données déjà vérifiées. Il conserve les filtres courants et place le focus sur la ligne de la page trouvée. Le message d’absence reste identique pour une référence inconnue ou masquée par un filtre. Aucun paramètre d’URL, décision, téléchargement ou accès supplémentaire. Les totaux restent ceux du relevé.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 59 HNE.

### Rapprocher la dernière décision non confirmée, brouillon #26

Après `696670e`, dernier commit technique `5a3b10e0c58f74c1a5fe424cd8db354a6ff7365c`. Une réponse incertaine ou une interruption conserve en mémoire la référence, la version initiale et les deux états utiles. Une relecture du quart dans les filtres actuels peut indiquer une version inchangée, l’état demandé à la version suivante, un écart ou plusieurs changements. La position est celle du tableau filtré. Une correspondance ne confirme pas l’opération. Le changement de période ou d’agent, la fermeture et le retrait d’accès effacent la comparaison. Aucun nouvel envoi.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 02 HNE.

### Parcourir les chevauchements directs, brouillon #26

Après `c2d87dd`, dernier commit technique `0b63df814c200f65c953ca06242e585b8db32cd8`. À l’ouverture du volet de supervision, la comparaison recherche tous les quarts du même agent qui recoupent directement le quart étudié dans la période autorisée, tous états confondus. Le volet montre cinq quarts à la fois avec leur référence, les bornes communes en UTC et les états relus. Les quarts liés ne portent aucune action. La commande, les totaux et le CSV restent inchangés.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 05 HNE.

### Relevés et reçus privés avant décodage, brouillon #26

Après `5cf8314`, dernier commit technique `65a67bc33050a4c929988de39399e9a9d86b1a24`. Les deux portails, la relecture avant CSV et le reçu de décision exigent un type JSON unique, éventuellement en UTF-8, sans plage partielle et avec no-store explicite. Une politique de cache contradictoire ou un type ambigu interrompt la lecture avant le corps. Les refus, conflits, dépassements et délais gardent leurs chemins distincts. Aucun renvoi automatique.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 08 HNE.

### Retrait immédiat des pointages privés, brouillon #26

Après `3dd6be1`, dernier commit technique `effd5bb6b1dcebd47d5e1c30e0df49a8feeaa4b7`. Les deux portails retirent le contenu de l’ancienne consultation dans l’événement de suspension, de restauration persistée sans départ observé ou de refus. React applique ce retrait avec flushSync après l’arrêt du signal. La supervision efface aussi le reçu précédent. Une relecture autorisée peut rétablir les filtres et la comparaison en attente sans renvoyer de décision ni redémarrer un export.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 10 HNE.

### Heures de la sélection par jour UTC, brouillon #26

Après `02c82e1`, dernier commit technique `fe2ea7130d2e1b92846facb2fb29cc6789e1c25e`. Le sous-total du tableau additionne uniquement les quarts retenus sur toutes les pages, même avec les filtres agent, chevauchement et état simultanés. Le volet des deux portails indique effectif et heures par jour UTC de début. Les centièmes restent entiers et chaque quart est compté en entier. Les totaux de période et le CSV complet sont inchangés. Aucun calcul de paie.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 12 HNE.

### Contrôle des réponses de pointage côté serveur, brouillon #26

Après `507080d`, dernier commit technique `ac95b70c651daf98992fd6ffd3b06bf2db1ad1d9`. Avant la première émission de JSON ou de CSV direct, les routes valident les bornes, l’ordre, les identifiants, les colonnes exactes, les durées et les états des lignes PostgreSQL. La version NULL du CSV reste distincte de la version de décision. Une ligne invalide bloque la réponse complète avec une erreur générique 503 sans pièce jointe. Les 422, le cloisonnement et les cinq colonnes sont conservés.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 15 HNE.

### Commande de validation de pointage avant transaction, brouillon #26

Après `9687e3a`, dernier commit technique `368479b66eddb7b6c20e1662acddbe2ce3c2aef8`. Après contrôle du rôle et de l’origine, seules les trois propriétés de commande et la note facultative sont admises. Les clés répétées, même échappées, les champs inconnus et les notes invalides pour PostgreSQL sont refusés avant connexion. Le type JSON et son encodage sont contrôlés avant lecture. Le plafond de 12 000 octets reste en vigueur. La décision interne et le reçu conservent leur contrat.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 06 h 17 HNE.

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
