# GlobeSecure — état vérifié au 15 octobre 2026

Dépôt : `takatakca/GLOBESECURE.CA` ; branche principale : `main`. Le site actuel **https://globesecure.ca** est la source commerciale de vérité et ne doit pas être remplacé sans sauvegarde.

## 1er janvier 2027 — brouillon lié à #9

Les portails agent et supervision proposent des tâches de site versionnées sur la branche `codex/globesecure-site-tasks-57244799`. Les écrans et les routes restent désactivés par défaut. La migration 013 est proposée dans le dépôt. Elle n’a pas été appliquée. Aucun essai, build ou déploiement effectué pour ce brouillon. Les conditions G-01 à G-08 restent ouvertes.

Signé Codex 57244799 pour Taktak.

## Disponible dans le code (non vérifié en production)

- Site vitrine GlobeSecure, contenu du site existant, six services et médias.
- Identité TAKATAK via OIDC/PKCE, autorisations de produits par rôle, séparation stricte `tenant_id`; raccordement réel non prouvé.
- Agent : START/STOP, consentement explicite GPS, incidents, affectations, historique de pointage et consultation des statuts d'approbation.
- Supervision : sites actifs, affectations, modifications/annulations avec historique, rapports clients publiés, heures et décisions auditées, export CSV.
- Client TAKATAK : demandes de service individuelles, traitement supervision `submitted → acknowledged → closed`, quota 10/24 h et politiques de confidentialité en défaut fermées.
- **Nouveau : rondes** par code secret aléatoire sur site actif, quart actif et affectation valide; un passage par point et quart. Supervision des points et passages; lecture QR possible sur navigateurs prenant en charge `BarcodeDetector`, saisie manuelle disponible.
- PostgreSQL migrations 001–010 et exécuteur vérifiant les empreintes SHA-256, gardes environnement/sauvegarde et idempotence.

## Contrôles réellement observés

CI `38791376787` sur `82f2fd1b1a33acda89bb5332e8c3fc525e7a0faf` : **succès**, incluant migration 010, code de ronde, test PostgreSQL multi-tenant, compilation Next.js et smoke HTTP. Dernier commit technique de la session : `2b60b6782921c181a6715e986b17bb79b156b847`; ses contrôles complémentaires et ceux du commit documentaire doivent être consultés séparément dans `https://github.com/takatakca/GLOBESECURE.CA/actions`.

**Staging : ignoré/non activé. Production du nouveau code : non vérifiée et non modifiée.** Aucune preuve de fonctionnement réel PostgreSQL/OIDC/Resend sur MochaHost.

## Limites critiques restantes

1. Sauvegarder et comparer l'installation MochaHost actuelle; configurer staging isolé, Node/TLS, secrets et base réelle.
2. Vérifier TAKATAK Auth OIDC, permissions par client, consentement, protection des données et politiques de conservation.
3. Les codes de rondes statiques peuvent être transférés/copiés : ils ne constituent pas une preuve de présence physique; génération QR locale disponible; support NFC et protection renforcée contre le partage de codes entre quarts restent à réaliser.
4. Mandats commerciaux/contrats, paie, validations réglementaires, recrutement avec CV, notifications, audits et tests appareils à compléter.

**Critère de fin :** compilation verte seule ≠ 100 %. Les services tiers, données réelles, sécurité et déploiement doivent être validés.


## QR imprimables et régénération (2026-10-15)

Le code comprend désormais la régénération des secrets de checkpoint sans supprimer les visites précédentes. L'image QR est produite localement via une implémentation MIT conservée dans `vendor/`; le code n'est jamais communiqué à un service tiers. L'impression est disponible lors de l'émission unique d'un secret. Les QR restent des codes copiables et ne prouvent pas physiquement le déplacement.

CI `38791984213` réussie pour la rotation auditée en PostgreSQL, CI `38792303953` réussie pour les tests du générateur QR. Les dernières Actions sur `main` doivent être contrôlées. **Aucun déploiement réel constaté sur globesecure.ca.**


## Complément — 15 octobre 2026 : rondes programmées et retards

Migration 011, API et interfaces permettent désormais de programmer des attentes de passages de rondes dans une affectation, visualiser les échéances, les passages confirmés, manquants, annulés et suspendus, et exporter en CSV tenant-scopé. Les statuts proviennent des visites conservées dans PostgreSQL. Les points/sites désactivés et les affectations annulées ne sont pas signalés abusivement comme « en retard ». La CI PostgreSQL `38844303675` a réussi; vérifier également la dernière CI de l'export CSV.

Ce sont des **signalements dans le portail uniquement** : aucune notification proactive externe n'est envoyée et aucun service de planification en production n'est connecté. Une visite est un enregistrement d'utilisation du code, pas une preuve irréfutable de présence. Un scan par point et quart est actuellement pris en charge. Ni staging ni production de cette version ne sont vérifiés.

Le tableau de rondes superviseur et celui des agents se rafraîchissent toutes les 60 secondes lorsque leur onglet est visible. Cette fonction n'est pas un ordonnanceur autonome ni une notification externe.


## Complément — 10 décembre 2026 (Taktak)

- Courriel : **SMTP seulement**, Resend retiré du code. Formulaires fermés (503) tant que SMTP, destinataire et `PRIVACY_POLICY_APPROVED=true` manquent. Chemin d'envoi prouvé contre un relais SMTP local (CI), **pas** contre le vrai relais (identifiants absents).
- Lecteur QR des rondes : en-tête caméra corrigé (`camera=(self)`) ; auparavant bloqué en production.
- Déploiement cible : **Coolify + PostgreSQL 16 sur Coolify** (Dockerfile prêt, non construit ici, rien créé sur Coolify). MochaHost reste l'hôte actuel du site LIVE, non modifié.
- Branche `taktak/smtp-camera-coolify-2026-12-10`, PR ouverte, non fusionnée.
- 2026-12-12 : Dockerfile vérifié par un vrai `docker build` + exécution (santé, non-root, SHA exact, 503 sans SMTP, 201 avec relais local, garde-fou migrations) — base `node:22-alpine` remplacée localement car Docker Hub est bloqué dans l'environnement de l'agent. Aucune réponse de Matt depuis le 10 décembre ; G-01 à G-08 en attente.

## Addendum 2026-12-14 — OIDC TAKATAK
La revue source a identifié et corrigé sur une branche de revue le manque de restriction d'origine des endpoints Discovery, le suivi possible des redirections pendant l'échange de code, et l'absence de politique explicite de récupération JWKS. La branche `fix/auth-endpoint-origin-allowlist-20261214` ajoute une origine de confiance par défaut (issuer), une allowlist HTTPS facultative et des tests synthétiques. CI et intégration réelle restent à vérifier. Aucun secret/configuration de production n'a été lu ou changé; aucune connexion, email, logout, reset, migration, déploiement ou remplacement du site n'a été effectué. GlobeSecure reste non déployé/non vérifié en production.
