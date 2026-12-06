# Revue concurrentielle et plan de finalisation — 2026-12-06

Signé : Taktak
Branche de travail : taktak/finalisation-live-2026-12-06
Base vérifiée : main `010d6fb9bd82e8d026e9a12e21a6136b909bfa08`

## Périmètre et limites de cette passe

Cette note distingue les capacités présentes dans le dépôt des capacités réellement déployées. Le dépôt contient une base Next.js et des modules opérationnels, mais le dernier état documentaire indique que le staging est désactivé et que la production de ce code n'est pas vérifiée. Le site public historique demeure la source officielle de contenu. La lecture directe du site via l'outil web a échoué pendant cette passe; aucun état HTTP, contenu actuel, sauvegarde cPanel ou SHA de production n'est donc revendiqué.

Vérifications GitHub du 2026-12-06 :
- dépôt `takatakca/GLOBESECURE.CA`, branche par défaut `main`, droits d'administration disponibles;
- HEAD `010d6fb9bd82e8d026e9a12e21a6136b909bfa08`;
- aucune PR ouverte et aucune issue ouverte dans la requête de recherche actuelle;
- workflow `GlobeSecure CI` sur HEAD : run `38844731753`, conclusion `success`;
- le succès CI prouve tests/build/intégration simulée CI selon le workflow, pas l'intégration avec le vrai fournisseur TAKATAK Auth, la base de production, le SMTP, ni un déploiement.

## Règles permanentes reprises

- Courriel : SMTP seulement. Resend est refusé; toute configuration ou code Resend existant doit être remplacé avant activation de formulaires.
- Backend : PostgreSQL auto-hébergé sur Coolify; MongoDB interdit.
- Aucun achat/abonnement, aucun secret copié dans Git, aucun envoi externe sans approbation de Matt par item.
- Ne pas supprimer, expirer, révoquer ou renouveler de clé Stripe existante.
- Ne pas remplacer le site historique sans sauvegarde, inventaire, rapprochement des sources et plan de retour arrière.
- OIDC/DB secrets, approbation de confidentialité/rétention et opérations cPanel/DNS sont des actions du propriétaire lorsqu'elles exigent ses comptes ou décisions.

## Un concurrent direct étudié : Trackforce / TrackTik

Sources officielles consultées le 2026-12-06 :
- https://www.trackforce.com/
- https://www.trackforce.com/fr-ca/products/tracktik/security-incident-reporting/
- https://www.trackforce.com/wp-content/uploads/2025/08/Solution-Brief-Security-Operations.pdf

Capacités que le concurrent documente :
1. rapports d'incident guidés et configurables, enrichis de photos, vidéos, audio, texte et position GPS horodatés;
2. rapports récurrents/obligatoires planifiés et notifications courriel/SMS aux équipes/parties prenantes;
3. gestion des tâches de site, gestion des visiteurs et actifs;
4. dispatch/centre de commandement, rondes mobiles et optimisation de parcours;
5. intégrations avec systèmes de contrôle d'accès, CCTV, alarmes et IoT via écosystème API;
6. intégration des opérations aux fonctions de contrats, facturation et préparation de paie.

## Écart GlobeSecure constaté dans le code/documentation

Déjà présents dans le dépôt : incidents textuels, affectations, suivi GPS volontaire en quart, sites, QR de checkpoint, rondes planifiées, retards visibles dans le portail et CSV, approbations de quarts et rapports client partiels.

Écarts explicitement non livrés ou non vérifiés :
- preuves multimédias (photo/vidéo/audio) sécurisées et attachées aux incidents;
- tâches/post-orders par site avec responsable, échéance, preuve et audit;
- registre visiteurs et inventaire d'actifs;
- notifications proactives d'incidents/retards et rapports récurrents;
- dispatch et optimisation des routes;
- intégrations d'accès/CCTV/alarmes;
- pipeline contrats → heures approuvées → facturation/paie;
- mode hors ligne avec file locale chiffrée et synchronisation idempotente (non prouvé par le code actuellement recherché).

## Recommandation d'ajout — ordre de valeur et garde-fous

P1 — Tâches de site / post-orders : modèle tenant-scopé, version des consignes, affectation à un agent/quart, échéance, état, preuve facultative, événements append-only et tableau superviseur. C'est l'amélioration concurrentielle la plus directement alignée sur les sites, affectations et rondes existants. Exiger migrations PostgreSQL, autorisations rôle/tenant et tests d'isolation avant toute activation.

P1 — Incidents enrichis : pièces jointes privées (stockage chiffré contrôlé par le propriétaire), type MIME/limite/taille/scan, empreinte, horodatage serveur, métadonnées de consentement et journal d'accès. Ne pas stocker d'images/vidéos/audio dans le dépôt public ni les exposer par URL publique.

P1 — Alertes et rapports planifiés : d'abord file d'outbox PostgreSQL et worker sur Coolify, déduplication/idempotence, reprises, journal de livraison et préférences de destinataires. Transport SMTP seulement; aucun SMS/push sans fournisseur, secret et autorisation distincts. Ne pas déclarer « envoyé » avant confirmation du relais SMTP.

P2 — Visiteurs et actifs : registre par site, entrées/sorties, responsable, retour d'actifs et journal d'audit; minimisation des renseignements personnels et rétention approuvée.

P2 — Dispatch/route optimization et connecteurs CCTV/alarme : spécifications et adaptateurs seulement après sélection/autorisation des systèmes réels et évaluation de sécurité.

P2 — Facturation/paie : exporter des heures déjà approuvées et rapprocher contrats/taux; ne pas calculer ni soumettre une paie légale sans validation métier et juridique.

## Bloqueurs propriétaire — ne pas contourner

1. Sauvegarde complète et inventaire de l'application historique MochaHost/cPanel, racines exactes, dépendances, données et plan de rollback.
2. Accès hébergeur / cPanel pour configurer une instance de staging isolée, Node 22/TLS et la publication, sans écraser le site actuel.
3. Valeurs privées TAKATAK OIDC et PostgreSQL/Coolify, client/issuer exacts et rôle/tenant réels.
4. Politique de confidentialité, responsable légal, consentement GPS, durées de rétention et approbation de collecte des candidatures/formulaires.
5. Configuration des paramètres SMTP réels et destinataires approuvés. Ne pas configurer Resend.
6. Confirmation des coordonnées commerciales, permis/certifications et déclarations publiques avant publication d'une nouvelle version.

## Critères objectifs de fin

- sauvegarde et inventaire vérifiés; correspondance du contenu et du code validée;
- staging isolé déployé, tests d'intégration OIDC réel, PostgreSQL réel, SMTP réel, sécurité et parcours utilisateur réussis;
- release SHA de `/api/health` identique au commit prévu;
- bascule et retour arrière documentés, site principal vérifié en direct;
- modules agents/superviseurs/clients vérifiés avec au moins deux tenants et rôles réels;
- politique de localisation/rétention approuvée et appliquée;
- aucun transport courriel autre que SMTP, aucune dépendance MongoDB;
- toutes les fonctionnalités concurrentielles ajoutées ou explicitement reportées avec décision propriétaire;
- rapport de preuve actualisé dans GitHub.

## Résultat de cette passe

Aucun déploiement, changement DNS, modification de secrets, envoi externe, changement de base réelle ou merge n'a été effectué. Les dépendances propriétaire restent ouvertes. Cette note est une analyse vérifiée et un plan d'exécution, pas une déclaration de complétion.

— Taktak

## Vérification complémentaire du registre GitHub

- Issue historique #1 relue directement : elle est **fermée le 2026-11-29 avec state_reason `not_planned`**, et non résolue/validée. Son texte mentionnait encore la sauvegarde/réconciliation MochaHost et la configuration email Resend. La fermeture n'est pas une preuve que ces gestes ont été réalisés. La présente directive remplace explicitement Resend par SMTP seulement.
- Au moment de la dernière lecture, la CI de la présente PR #2 est encore **en cours** : run `47669528992`, étape d'installation des dépendances en cours; tests/build/DB intégration pas encore exécutés. Ne pas qualifier la PR de CI verte avant la fin du run.
