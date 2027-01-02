# GlobeSecure — file de tâches (2026-10-15)

| Priorité | État | Tâche / condition de fin |
|---|---|---|
| P0 | CI validée, non déployée | Vitrine et six services, TAKATAK Auth et séparation des tenants (auth réel non vérifié) |
| P0 | CI validée, non déployée | Agent START/STOP + consentement, incidents, affectations |
| P0 | CI validée, non déployée | Sites, affectations, réaffectations et historique, rapports client |
| P0 | CI validée, non déployée | Pointages/approbations/CSV; paie légale non homologuée |
| P0 | CI validée, non déployée | Demandes client et workflow supervision, confidentialité fermée par défaut |
| P1 | Brouillon lié à #9 | Demandes de service par état et par page. Vérifier avec Taktak le cloisonnement client et supervision, le quota et les transitions. |
| P0 | Brouillon #16 | Vérifier le double envoi simultané à la dixième demande, le reçu après clôture, l’isolation des auteurs et la reprise après une réponse perdue. |
| P0 | Brouillon #16 | Taktak, vérifier les clés échappées et répétées, les types multiples, les notes invalides, les clés de tentative, les 12 000 octets et le dépassement d’un octet. Contrôler le quota et les journaux avant et après les refus. |
| P0 | Brouillon #16 | Taktak, comparer JSON UTF-8 avec et sans guillemets, types répétés, stockage public ou ambigu, plages partielles et réponses tardives pour les six opérations. Vérifier la conservation de la clé et la reprise par consultation manuelle. |
| P0 | Brouillon #16 | Taktak, vérifier deux superviseurs de la même organisation et de deux organisations distinctes, le changement de portail, un écho manquant, la consultation manuelle et l’attribution des deux événements. Vérifier aussi le client et les appels sans repère. |
| P0 | Brouillon #16 | Taktak, vérifier la reprise après suspension et échec réseau, le consentement à refaire, le refus après changement d’auteur ou d’organisation, les réponses sans écho, le reçu incertain et la collecte fermée. |
| P0 | Brouillon #16 | Taktak, vérifier une avancée à la même milliseconde, un recul, une fiche apparue après absence, les deux filtres, la date, le curseur expiré et la sortie explicite. Contrôler le retrait au refus et l’absence de nouvel envoi. |
| P0 | Brouillon #16 | Taktak, comparer les deux rôles avec dates manquantes, égales ou inversées de 1 ms. Tester la création, la reprise, la lecture manuelle et une décision en attente dont la ligne est remplacée. Vérifier la clé et l’absence de renvoi. |
| P0 | Brouillon #16 | Taktak, vérifier l’omission d’une ligne, d’un événement ou d’un audit, un écart d’une microseconde, la reprise du même reçu et la limite de dix demandes. Confirmer les journaux et l’absence de champs privés dans les reçus. |
| P0 | Brouillon #16 | Taktak, vérifier les refus sur les trois opérations, la course entre liste et POST, le formulaire vide après reprise explicite et la conservation de la clé pour une vérification sans renvoi. Contrôler les deux rôles et la collecte désactivée. |
| P0 | Brouillon #16 | Vérifier la prise en charge, la clôture, le conflit, le curseur périmé, le délai et les deux organisations. Comparer les nombres d’événements et d’audits avant et après consultation. |
| P0 | Brouillon #16 | Contrôler les six comparaisons possibles, la demande absente, la sortie explicite, les changements de page et le curseur périmé. Simuler 401 et 403 pendant la liste, la décision et la vérification. Vérifier qu’une réponse tardive ne rétablit aucune référence. |
| P0 | Brouillon #16 | Simuler les plages partielles, y compris sous 200, 201, 400 et 404. Contrôler le corps non lu, la clé conservée, l’absence de renvoi automatique et la reprise par une réponse complète. |
| P0 | Brouillon #16 | Vérifier au clavier les deux transitions, le retour et Échap, la perte de visibilité, le retour de cache, deux titres identiques, le refus après changement de ligne et le double clic. Aucun nouvel envoi sans autre confirmation. |
| P0 | Brouillon #16 | Vérifier la place qui se libère pendant l’attente, le quota sans place, la reprise et les deux transitions après verrou. Comparer dates des reçus, lignes, événements et audits dans la base de test. |
| P1 | Brouillon #16 | Contrôler les journées de 23 et 25 h, les curseurs hors filtre et hors périmètre, la navigation et le retour sans filtre après vérification du reçu. |
| P1 | Brouillon #16 | Taktak, vérifier le clavier et le mobile, le texte multiligne, la correction après relecture, le consentement retiré, la double confirmation et la suspension. Contrôler la tentative antérieure et le formulaire inaccessible tant que la collecte reste fermée. |
| P1 | Brouillon #16 | Taktak, vérifier deux objets identiques, un état modifié après envoi, la date à la milliseconde, le changement de filtre, la page suivante, le retrait du signal et le refus. Vérifier le focus, le texte modifié et l’absence de clé dans le rendu. |
| P1 | Brouillon #16 | Taktak, contrôler les objets semblables, les accents composés et décomposés, les références mentionnées dans un objet, les fiches 100 et 200 et la navigation mobile et clavier. Vérifier la disparition de la recherche au changement de page, à la suspension et au refus. |
| P0 | Brouillon #16 | Vérifier les trois états du reçu, les lectures au quota, l’absence temporaire, l’isolement entre auteurs et organisations, un retour tardif et la préservation du texte modifié. |
| P0 | Brouillon #16 | Simuler échec, masquage, réponse tardive et restauration de l’historique. Contrôler le retour à la même page filtrée et l’absence d’envoi tant que la relecture échoue. |
| P0 | Brouillon #16 | Vérifier les caractères supplémentaires, accents décomposés, espaces, valeurs incompatibles et retours à la ligne. Vérifier la même clé après une correction, ainsi que l’absence de réservation de quota pour un texte refusé. |
| P1 | Brouillon #16 | Vérifier le cumul statut et service sur deux pages, les repères hors filtre, les rôles, les réponses retardées et la récupération du reçu sans filtre. |
| P0 | Brouillon #16 | Vérifier les dates d’événements dans les deux portails, les données anciennes sans date, les pages filtrées et l’absence de notes ou d’identifiants des intervenants. |
| P0 | Brouillon #16 | Vérifier sur données fictives les contrats de reçu, le maintien de la clé, les réponses tardives et les décisions concurrentes. Contrôler le fonctionnement avec et sans clé et l’absence de clé dans les listes. |
| P0 | Brouillon #16 | Simuler les lectures interrompues, les filtres modifiés, les pages de 100 et 200, les champs sensibles, les curseurs périmés et la reprise après échec de la première page. |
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
