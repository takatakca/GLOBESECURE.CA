# GlobeSecure — file de tâches (2026-10-15)

| Priorité | État | Tâche / condition de fin |
|---|---|---|
| P0 | CI validée, non déployée | Vitrine et six services, TAKATAK Auth et séparation des tenants (auth réel non vérifié) |
| P0 | CI validée, non déployée | Agent START/STOP + consentement, incidents, affectations |
| P0 | CI validée, non déployée | Sites, affectations, réaffectations et historique, rapports client |
| P0 | CI validée, non déployée | Pointages/approbations/CSV; paie légale non homologuée |
| P0 | CI validée, non déployée | Demandes client et workflow supervision, confidentialité fermée par défaut |
| P0 | CI validée, non déployée | Rondes par points de contrôle, QR imprimable localement, passage lié au quart et au site |
| P0 | Brouillon #20 du 2027-01-01, contrôle Taktak attendu | Pointage agent, pause locale, retrait et STOP. Incidents liés au quart affiché. Vérifier les refus, retours tardifs et changements de quart entre onglets avec #19. |
| P0 | Brouillon #20 | Vérifier le journal du quart après réponse incertaine et la reprise sans renvoi automatique. |
| P0 | Brouillon #20 | Contrôler la reprise d’une tentative d’incident sans duplication de l’enregistrement ni de la trace d’audit. |
| P0 | Brouillon #20 | Vérifier avec horloge et GPS simulés le délai pendant la demande de permission, le retour tardif, le masquage, la reprise volontaire et le maintien de STOP ou du retrait déjà engagé. |
| P0 | Brouillon #20 | Contrôler le refus avant transaction et audit, une réponse dans une autre langue, la réponse antérieure exacte, un plafond divergent et une réponse partielle. Vérifier les imports communs aux limites JSON de #20, #22 et #23. |
| P0 | Brouillon #20 | Contrôler 19 et 20 symboles hors BMP, les accents décomposés, NUL, les substituts isolés, le plafond de 4 000 unités, les requêtes de 12 000 et 12 001 octets et le refus 413 complet ou ambigu. |
| P0 | Brouillon #20 | Simuler les refus directs et tardifs des neuf échanges, la perte d’accès pendant un envoi d’incident et la reprise du même quart. Vérifier la priorité de STOP et du retrait sans transmission de position ni exposition de détails serveur. |
| P0 | Brouillon #20 | Masquer pendant les en-têtes et la lecture du corps, déclencher freeze et le retour du cache, contrôler la même tentative après reprise et son absence sur un autre quart. Vérifier l’accès au bouton de vérification après un retrait de consentement et la fermeture par STOP. |
| P0 | Brouillon #20 | Simuler une correction de l’heure, un reçu START perdu, une pause, un refus réseau, une reprise à la limite de 60 s et une horloge invalide. Vérifier le retrait du consentement et STOP indépendamment du suivi, en coordination avec #19. |
| P0 | Brouillon #20 | Contrôler les réponses partielles, les identifiants croisés, les dates, les données de localisation inattendues, le délai pendant le JSON, STOP prioritaire pendant le consentement et STOP sans GPS après un START incertain. Relire avec #19. |
| P0 | Brouillon #20 | Vérifier les 23 entrées synthétiques, les heures identiques, les repères erronés, les réponses partielles, le corps bloqué, le retour depuis le cache et la conservation du brouillon. |
| P1 | Brouillon #20 | Contrôler une édition de catégorie seule, le texte normalisé, un changement de quart, une clé indisponible et deux clics rapprochés. Vérifier que la lecture de l’original préserve les modifications et que la suspension retire la confirmation. |
| P1 | Brouillon #20 | Vérifier les doublons de texte et d’heure, le 7 novembre 2027 à 1 h 30 aux deux décalages, le filtre masquant la ligne, le retour tardif après abandon et la suspension. |
| P1 | Brouillon #20 | Parcourir 22 incidents de sécurité de même heure et un accès plus récent. Vérifier les deux pages, les limites entre agents et organisations, un filtre vide, les erreurs croisées, le quart fermé et l’absence de texte dans la lecture. Contrôler la transmission de l’en-tête par le mandataire. |
| P0 | Brouillon #20 | Simuler la perte du reçu, puis vérifier manuellement la tentative avant et après enregistrement. Comparer un contenu différent, deux organisations, deux agents, un quart fermé et un autre envoi du même texte. Vérifier la lecture seule et le délai de 15 secondes. |
| P0 | Brouillon #20 | Vérifier deux envois concurrents de la même tentative, un autre quart, une réponse étrangère, les deux conflits, une lecture bloquée et le format historique sans tentative. Confirmer un seul signalement et un seul audit. |
| P0 | CI validée, non déployée | Runner migrations SHA-256 001–010, vérifications de santé et SHA de build |
| P0 | **Bloqué accès externe** | Sauvegarde/inventaire vrai code MochaHost existant |
| P0 | **Bloqué configuration** | Staging Node/TLS/SSH + secrets, DB, connexion réelle TAKATAK Auth |
| P0 | **Bloqué validation juridique** | Vie privée, localisation GPS, rétention, responsables et droits |
| P1 | À faire | Distribution NFC, tournées planifiées, alertes, anti-rejeu entre quarts et vérification terrain |
| P1 | À faire | Tours/rondes planifiés, alertes de passages manquants, inspection et rapports |
| P1 | À faire | Gestion des mandats commerciaux et notifications aux agents |
| P1 | À faire | Paie, correction horaire approuvée, exigences réglementaires |
| P1 | À faire | Gestion des formations, permis, recrutement/CV sécurisés |
| P1 | À faire | Sécurité renforcée, WAF, purge automatisée, tests physiques et accessibilité |
| P0 | **Bloqué validation** | Release réelle HTTPS vérifiée et rollback test avant bascule |

Le chantier reprenable immédiatement est la planification des rondes, les alertes ou les mandats; voir `docs/AGENT_HANDOFF.md`. **Ne jamais remplacer la production existante sans sauvegarde.**


- **Terminé dans le dépôt :** génération locale d'images QR, impression, remplacement audité d'un code compromis et préservation des passages. Tests CI de rotation et de rendu réussis.
- **Reste à faire :** intégration NFC, tournées planifiées et alertes, essais sur appareils réels, sécurisation des étiquettes sur site et politique de preuve de présence. Le code QR statique reste transférable.


## Actualisation de la file — 15 octobre 2026

- **Terminé dans le code, CI PostgreSQL validée :** rondes planifiées par affectation/point, échéances, tolérances, annulations auditées, suivi des passages réels, retards et suspensions, affichages agent/supervision. Migration `011_patrol_schedule.sql`.
- **À vérifier après dernier commit :** CSV de supervision avec garde tenant, filtre format et protection contre les formules; dernier run GitHub Actions.
- **À réaliser :** vrais envois d'alertes aux superviseurs, répétition d'un point dans un même quart, notifications aux agents, qualification de présence physique, politique de conservation et audit sur environnement réel.
- **Bloqué côté hébergement :** sauvegarde/source MochaHost, staging Node 22 HTTPS + PostgreSQL, TAKATAK Auth OIDC et secrets, approbation vie privée/contrôles métier, release puis rollback vérifiés. Ne pas modifier la production avant ces étapes.

- **15 octobre 2026 :** rafraîchissement visible toutes les 60 s ajouté dans les portails (sans notification courriel/SMS ni tâche de fond). Voir les dernières Actions avant déploiement.


## Actualisation — 10 décembre 2026 (Taktak)

| Priorité | État | Tâche |
|---|---|---|
| P0 | Fait en branche, CI à relire | Transport SMTP seulement (Resend retiré), smoke SMTP en CI |
| P0 | Fait en branche | Caméra autorisée pour le site (lecteur QR des rondes) |
| P0 | Fait en branche ; build + exécution vérifiés le 2026-12-12 (base de substitution, Docker Hub bloqué) | Dockerfile Coolify + doc PostgreSQL Coolify |
| P0 | **Bloqué propriétaire** | G-01 à G-08 de `docs/OWNER_ACTIONS.md` (Coolify, PostgreSQL, SMTP, OIDC, confidentialité, sauvegarde, DNS, fusions) |
| P1 | À faire (prochain code) | Tâches de site / post-orders (recommandation PR #2) |
| P1 | À faire | Incidents enrichis (pièces jointes privées), alertes via outbox PostgreSQL + SMTP |

- **2026-12-14 — code en revue :** durcissement OIDC TAKATAK sur `fix/auth-endpoint-origin-allowlist-20261214` : endpoints Discovery/token/JWKS épinglés à l'origine de l'émetteur ou allowlist HTTPS approuvée, redirections bloquées, tests ajoutés. Condition de fin : CI exacte verte et revue; ensuite seulement décision de merge explicite et déploiement staging autorisé après sauvegarde.
- **Toujours bloqué P0 :** vraie inscription OIDC de production, sauvegarde/inventaire MochaHost, staging isolé et PostgreSQL, politique de rétention/vie privée, validation des droits réels et preuve SHA sur domaine. Ne pas basculer la production.
