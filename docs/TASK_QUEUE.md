# GlobeSecure — file de tâches (2026-10-15)

| Priorité | État | Tâche / condition de fin |
|---|---|---|
| P0 | CI validée, non déployée | Vitrine et six services, TAKATAK Auth et séparation des tenants (auth réel non vérifié) |
| P0 | CI validée, non déployée | Agent START/STOP + consentement, incidents, affectations |
| P1 | Brouillon lié à #9 | Affectations agent par pages de 100 et actualisation en lecture seule. Validation à confier à Taktak. |
| P0 | Complément du brouillon #15 | Vérifier avec Taktak la pagination indépendante des agents et des affectations en supervision, la sélection conservée et le maximum de 200 par liste. |
| P0 | Répertoire du brouillon #15 | Vérifier les pages de 100 sites, le choix actif hors page et le maintien de la limite historique de 500 sites pour les appels sans paramètres. |
| P0 | Brouillon #15 | Vérifier la protection du formulaire contre les réaffectations concurrentes, puis la reprise après relecture. |
| P0 | Brouillon #15 | Simuler pagehide sans événement de visibilité, pageshow persistant seul, navigation entre curseurs, interruption du corps JSON, retrait d’accès, horodatage antérieur et doublons UUID de casse différente. |
| P0 | Brouillon #15 | Vérifier un retour à la page initiale après consultation d’un avis, une page finale vide avec avis, les majuscules, le cache restauré et le repère d’une autre organisation ou journée. |
| P0 | Brouillon #15 | Taktak, contrôler pagehide seul, pageshow persistant, simple changement d’onglet, formulaire rempli, historique et répertoire ouverts, relecture tardive, refus avant navigation et retour sans nouvel envoi. Vérifier aussi le démontage des écouteurs. |
| P0 | Brouillon #15 | Taktak, vérifier deux mandats de même révision, des changements simultanés sur deux pages, un champ privé imbriqué, la limite de 16 heures, une ancienne révision, une page hors plage, le contrat sans page et l’isolation entre organisations. |
| P0 | Brouillon #15 | Taktak, simuler 401 et 403 en historique, en comparaison ou dans le répertoire pendant une autre lecture ou une écriture. Vérifier les deux formulaires retirés, la fin de lecture à 15 s, le refus des réponses tardives, une reprise indisponible puis la réouverture manuelle sans renvoi. |
| P0 | Brouillon #15 | Simuler un refus de lecture pendant l’inscription, deux clics, les en-têtes et corps bloqués, le masquage, la restauration du cache et une réponse périmée. Vérifier que la reprise manuelle ne déclenche qu’une lecture sans nouvel envoi. |
| P1 | Brouillon #15 | Vérifier une recherche sur plusieurs pages, l’absence de texte dans l’URL, les accents recomposés, les signes % et _, le choix actif hors filtre et le retrait du filtre. |
| P0 | Brouillon #15 | Vérifier deux versions à une microseconde près, une désactivation suivie d’une réactivation, les écritures concurrentes et le journal limité aux modifications acceptées. |
| P0 | Brouillon #15 | Comparer Édifice et édifice dans deux organisations, exclure edifice et contrôler le retour au champ après refus. Vérifier le scénario avec la locale C et la collation ICU disponible. |
| P1 | Brouillon #15 | Vérifier homonymes dans deux organisations, site hors page ou inactif, absence, lecture refusée, heure limite et fermeture de l’onglet. Confirmer qu’aucune comparaison ne renvoie la commande. |
| P0 | Brouillon #15 | Vérifier les reçus POST et PATCH, la coupure après les en-têtes, la navigation après doute, puis une reprise sans renvoi. |
| P0 | Brouillon #15 | Simuler des listes incohérentes, un refus de lecture en édition puis une reprise indisponible et enfin autorisée. Vérifier séparément une panne temporaire et une sélection hors page. |
| P1 | Brouillon #15 | Vérifier les journées de 23 et 25 h, 201 quarts sur deux pages, les repères hors filtre et la conservation de la page des agents. |
| P0 | Brouillon #15 | Vérifier sur base jetable le début à une microseconde du début de transaction et un mandat encore futur. Distinguer le refus de départ des conflits de révision et de chevauchement. Vérifier aussi l’absence d’historique et d’audit après refus. |
| P0 | Brouillon #15 | Vérifier les courses entre anciens et nouveaux formulaires, le premier enregistrement sans révision, le refus d’une répétition sans nouvel audit et le véritable refus de chevauchement avec une révision exacte. |
| P1 | Brouillon #15 | Vérifier le 203e mandat, un déplacement après conflit, les versions hors précision JavaScript, l’autre organisation et les mandats expirés. Contrôler conservation, reprise, abandon et réouverture au clavier. |
| P0 | Brouillon #15 | Vérifier la création, la réaffectation, l’autre occurrence de 1 h 30, les révisions périmées, les réponses croisées et la reprise manuelle à la suite d’une réponse perdue. Un seul POST par action. |
| P0 | Brouillon #15 | Valider la comparaison des horaires et la reprise de l’historique paginé après modification concurrente. |
| P1 | Brouillon #15 | Contrôler les avis sur plusieurs pages, les anciens titulaires, le masquage de l’onglet, les limites de lecture, les deux organisations et les deux bornes à la milliseconde dans les scénarios du formulaire. |
| P1 | Brouillon #15 | Vérifier au clavier une nuit sur deux dates, la fin à minuit, deux titres identiques, une carte hors page, un avis déplacé ou sorti de la liste et le retour à la page d’origine après refus. |
| P1 | Brouillon #15 | Vérifier le filtre personnel avec 101 mandats sur deux pages, un curseur hors journée, une journée vide avec avis, des quarts de nuit, les deux changements d’heure et un retour de navigation. |
| P1 | Brouillon #15 | Taktak, vérifier au clavier et au lecteur d’écran les pages de 100 cartes, deux titres identiques, les deux occurrences de 1 h 30, la fin exclusive, une nuit sur deux dates, un avis qui cible le même quart et la disparition des repères pendant un changement de page. |
| P1 | Brouillon #15 | Taktak, simuler un reçu perdu, un conflit et le début du mandat. Vérifier changement de site à nom égal, différence de 1 ms, grande révision, concordance complète et reprise explicite sans nouvel envoi. |
| P1 | Brouillon #15 | Taktak, vérifier création et réaffectation au clavier, changement puis retour à l’occurrence initiale, perte de la durée en cas de champ vide, écart de 1 ms au plafond et absence d’envoi à la saisie. |
| P1 | Brouillon #15 | Contrôler les nuits de cinq et sept heures, les deux occurrences de 1 h, minuit à la milliseconde, le maximum de seize heures, l’annulation et le retour à la journée d’un avis. |
| P1 | Brouillon #15 | Vérifier minuit en hiver et en été, les journées de 23 et de 25 heures, le 29 février, la veille et le lendemain d’aujourd’hui, une journée vide et le clavier. Contrôler la première page sans ancien curseur. |
| P0 | Brouillon #15 | Vérifier un changement d’agent seul, des quarts de nuit lors des deux transitions, les dates impossibles et la limite de 16 heures écoulées. |
| P0 | CI validée, non déployée | Sites, affectations, réaffectations et historique, rapports client |
| P0 | CI validée, non déployée | Pointages/approbations/CSV; paie légale non homologuée |
| P0 | CI validée, non déployée | Demandes client et workflow supervision, confidentialité fermée par défaut |
| P0 | CI validée, non déployée | Rondes par points de contrôle, QR imprimable localement, passage lié au quart et au site |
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
