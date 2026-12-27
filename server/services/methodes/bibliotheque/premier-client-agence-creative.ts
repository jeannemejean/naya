/**
 * Méthode « Premier client, agence créative » (validée par Jeanne le 2 déc. 2026).
 * Synthèse de 25 récits sourcés ; les n° 23, 26 et 28 ont été écartés. Les ids de sources
 * reprennent la numérotation de la collecte (s1 à s27). Les durées de phase et les délais de
 * relance sont des propositions de Claude : marqués champ par champ (`dureeNonSourcee`,
 * `nonSource` du déclencheur), même quand l'étape ou le levier est sourcé.
 * Les réels et le Substack n'y sont pas : ce sont des ajouts propres à l'utilisatrice (spec §2).
 */
import type { Methode } from "../types";

const NS = { sources: [] as string[], nonSource: true };

export const premierClientAgenceCreative: Methode = {
  id: "premier-client-agence-creative",
  version: 2,
  famille: "premier_client",
  titre: "Premier client pour une agence créative",

  etapes: [
    { id: "liste-cibles", nature: "reflexion", titre: "Liste de 30 marques cibles", phase: 1, dureeSemaines: { min: 1, max: 2 }, dependDe: [], critique: true, dureeNonSourcee: true, ...NS },
    { id: "offre-entree", nature: "reflexion", titre: "Offre d'entrée à faible risque (essai, mission courte, paiement après livraison)", phase: 1, dureeSemaines: { min: 1, max: 2 }, dependDe: [], critique: true, dureeNonSourcee: true, sources: ["s11", "s12", "s18", "s21"] },
    { id: "vitrine-preuves", nature: "creation", titre: "Vitrine de 2 ou 3 preuves (projets spec compris)", phase: 1, dureeSemaines: { min: 1, max: 2 }, dependDe: [], critique: true, dureeNonSourcee: true, sources: ["s20", "s22"] },
    { id: "rythme-prospection", nature: "prospection", titre: "Rythme de prospection et de contenu installé", phase: 2, dureeSemaines: { min: 4, max: 6 }, dependDe: ["liste-cibles", "offre-entree", "vitrine-preuves"], critique: false, dureeNonSourcee: true, sources: ["s13", "s21"] },
    { id: "contacts-chauds", nature: "prospection", titre: "Premiers contacts chauds", phase: 3, dureeSemaines: { min: 1, max: 4 }, dependDe: ["rythme-prospection"], critique: false, dureeNonSourcee: true, ...NS },
    { id: "rendez-vous", nature: "prospection", titre: "Rendez-vous avec une marque", phase: 3, dureeSemaines: { min: 1, max: 2 }, dependDe: ["contacts-chauds"], critique: false, dureeNonSourcee: true, ...NS },
    { id: "premier-devis", nature: "reflexion", titre: "Premier devis envoyé", phase: 3, dureeSemaines: { min: 1, max: 2 }, dependDe: ["rendez-vous"], critique: false, dureeNonSourcee: true, ...NS },
    { id: "premier-client", nature: "prospection", titre: "Premier client signé", phase: 4, dureeSemaines: { min: 0, max: 1 }, dependDe: ["premier-devis"], critique: false, dureeNonSourcee: true, sources: ["s3", "s13", "s21"] },
  ],

  leviers: [
    {
      id: "prospection-froid", nature: "prospection", nom: "Prospection à froid",
      cadence: { min: 15, max: 20, par: "semaine", unite: "contacts" },
      dependDe: ["liste-cibles", "offre-entree"],
      declenche: [{ cible: "relances", delaisJours: [5, 12], nonSource: true }, { cible: "contacts-chauds" }],
      module: "prospection", critique: false, sources: ["s21", "s13"],
    },
    {
      id: "engagement-marques", nature: "prospection", nom: "Engagement autour des marques visées (2 ou 3 likes ou commentaires)",
      cadence: { min: 2, max: 3, par: "semaine", unite: "interactions par marque visée" },
      dependDe: ["liste-cibles"],
      declenche: [{ cible: "propositions-ciblees", delaisJours: [3], nonSource: true }],
      critique: false, ...NS,
    },
    {
      id: "propositions-ciblees", nature: "prospection", nom: "Propositions ciblées",
      cadence: { min: 1, max: 2, par: "semaine", unite: "propositions" },
      dependDe: ["vitrine-preuves", "engagement-marques"],
      declenche: [{ cible: "relances", delaisJours: [5, 12], nonSource: true }],
      critique: false, sources: ["s15", "s20", "s22"],
    },
    {
      id: "relances", nature: "prospection", nom: "Relances après un envoi",
      cadence: null, dependDe: [],
      declenche: [{ cible: "suivi-contacts-chauds" }],
      module: "envois", critique: false, ...NS,
    },
    {
      id: "contenu-agence", nature: "creation", nom: "Contenu de l'agence",
      cadence: { min: 3, max: 5, par: "semaine", unite: "posts" },
      // Ce qui fait que les gens contactent l'agence : son point de vue, et son travail montré (Jeanne, 8 déc.).
      formes: ["regard", "coulisses"],
      dependDe: [], declenche: [], module: "campagnes", critique: false, sources: ["s10"],
    },
    {
      id: "contenu-createurs", nature: "creation", nom: "Contenu et échanges pensés pour les créatifs (apporteurs d'affaires)",
      cadence: { min: 1, max: 1, par: "semaine", unite: "post" },
      dependDe: [], declenche: [], critique: false, sources: ["s16", "s17"],
    },
    {
      id: "prise-de-parole", nature: "creation", nom: "Prise de parole (formation, conférence, podcast, réels, newsletter)",
      cadence: null, dependDe: [], declenche: [], critique: false, sources: ["s1", "s2", "s5"],
    },
    {
      id: "presse", nature: "reflexion", nom: "Presse et magazines",
      cadence: { min: 1, max: 2, par: "mois", unite: "pitchs" },
      dependDe: ["vitrine-preuves"], declenche: [], critique: false, ...NS,
    },
    {
      id: "ao-plateformes", nature: "reflexion", nom: "Appels d'offres et plateformes",
      cadence: { min: 1, max: 1, par: "semaine", unite: "veille" },
      dependDe: ["vitrine-preuves"], declenche: [], module: "ao", critique: false, sources: ["s7"],
    },
    {
      id: "evenements", nature: "prospection", nom: "Événements ouverts (ateliers, salons pros)",
      cadence: { min: 1, max: 1, par: "mois", unite: "événement" },
      dependDe: [], declenche: [], critique: false, sources: ["s19"],
    },
    {
      id: "suivi-contacts-chauds", nature: "prospection", nom: "Suivi des contacts chauds",
      cadence: { min: 1, max: 1, par: "semaine", unite: "revue" },
      dependDe: [], declenche: [], critique: false, ...NS,
    },
    {
      id: "reseau-existant", nature: "prospection", nom: "Activer son réseau existant",
      cadence: null, dependDe: [], declenche: [], critique: false,
      requiert: ["reseau"], sources: ["s3", "s14", "s24"],
    },
  ],

  // Une stratégie, une seule façon (spec 2026-12-27) : toutes les étapes, et les gestes de prospection seulement.
  facons: [
    {
      id: "ecrire-aux-marques", titre: "Écrire à des marques", complement: "des messages aux marques que tu vises",
      detail: "Naya trouve les marques et prépare les messages, tu valides chaque envoi. Cette façon de faire vient de 25 parcours d'agences.",
      noeuds: [
        "liste-cibles", "offre-entree", "vitrine-preuves", "rythme-prospection", "contacts-chauds", "rendez-vous", "premier-devis", "premier-client",
        "prospection-froid", "engagement-marques", "propositions-ciblees", "relances", "suivi-contacts-chauds",
      ],
    },
  ],

  debloque: [
    { texte: "Une offre d'entrée à faible risque : essai à bas prix, travail contre témoignages ou produits, paiement après livraison.", sources: ["s11", "s12", "s18", "s21"] },
    { texte: "Créer à partir d'une marque précise attire l'attention de marques.", sources: ["s20", "s22"] },
    { texte: "Prendre la parole (formation, conférence, podcast) construit le réseau qui manque.", sources: ["s1", "s2", "s5"] },
    { texte: "Des posts personnels réguliers font signer.", sources: ["s10"] },
    { texte: "Travailler en sous-traitance pour d'autres agences, qui apportent leurs clients.", sources: ["s16"] },
  ],

  echoue: [
    { texte: "Environ 1 000 entreprises démarchées sans succès avant qu'une formation donnée n'amène le premier client.", sources: ["s1"] },
    { texte: "20 rendez-vous sans vente, jusqu'à accepter d'être payé après la livraison.", sources: ["s18"] },
    { texte: "300 e-mails à froid pour 2 clients.", sources: ["s5"] },
  ],

  delais: [
    { texte: "Avec le contenu seul : premiers contacts au bout d'environ 6 mois.", sources: ["s6"] },
    { texte: "Avec une prospection chiffrée et régulière : quelques semaines.", sources: ["s3", "s13", "s21"] },
  ],

  sources: [
    { id: "s1", titre: "Marion Chauloux, Dynamo Neocom", url: "https://www.lejournaldesentreprises.com/article/marion-chauloux-la-virtuose-des-reseaux-sociaux-110370" },
    { id: "s2", titre: "Myriam Ouni, Loup Agency", url: "https://podcast.ausha.co/businessdemeufs/41-comment-creer-une-agence-d-influence-inclusive-avec-myriam-ouni-loup-agency-influence-corner-podcast" },
    { id: "s3", titre: "Adeline Cointe, Collectif Domino", url: "https://podcast.ausha.co/la-methode-rendez-vous/collectif-domino-besancon" },
    { id: "s4", titre: "Sandie Giacobi, My Marketing Xperience", url: "https://podcast.ausha.co/ceo-recto-verso/construire-boite-qui-dure-verite-derriere-15-ans-agence-sandie-giacobi-my-marketing-xperience" },
    { id: "s5", titre: "Grégoire Gambatto, Germinal", url: "https://siecledigital.fr/2020/05/28/comment-trouver-ses-premiers-clients-19-entrepreneurs-repondent/" },
    { id: "s6", titre: "Gabriel Dabi-Schwebel, 1min30", url: "https://siecledigital.fr/2020/05/28/comment-trouver-ses-premiers-clients-19-entrepreneurs-repondent/" },
    { id: "s7", titre: "Roxane Fayol, media buyer", url: "https://podcast.ausha.co/shaperoom-lappel-du-large/de-la-cuisine-au-media-buying-comment-roxane-gagne-7000-mois-en-4-jours" },
    { id: "s8", titre: "Tony Lo, Esekai", url: "https://www.welcometothejungle.com/fr/articles/tony-lo-entrepreneur-21-ans-self-made-debut-legitime" },
    { id: "s9", titre: "Théa Serfaty, Divertère", url: "https://podcast.ausha.co/hemicycle/52-thea-serfaty-divertere-la-generation-z-reinvente-l-influence" },
    { id: "s10", titre: "Mélissa Osmani, Solancia", url: "https://podcast.ausha.co/businessdemeufs/61-freelances-journey-construire-une-agence-de-communication-rentable-en-partant-de-zero-avec-melissa-osmani-agence" },
    { id: "s11", titre: "Kelsey Chance, Good Chance Creative", url: "https://www.starterstory.com/stories/i-started-my-own-20k-month-social-media-marketing-agency" },
    { id: "s12", titre: "Sophia O'Neal, Ignore No More", url: "https://www.starterstory.com/stories/ignore-no-more" },
    { id: "s13", titre: "Vital Traffic Labs", url: "https://www.starterstory.com/how-to-start-a-marketing-agency" },
    { id: "s14", titre: "Milou Pietersz, Simply Media", url: "https://www.starterstory.com/stories/simply-media-and-advertising" },
    { id: "s15", titre: "Jess Gohl, Burnt Toast Design", url: "https://www.sage.com/en-gb/blog/sound-advice-startup-feel-the-fear-jess-gohl/" },
    { id: "s16", titre: "Crafted Studios", url: "https://starterstory.com/stories/crafted-studios" },
    { id: "s17", titre: "Scott Bishop, Up And Social", url: "https://starterstory.com/start-web-design-agency" },
    { id: "s18", titre: "Vesess", url: "https://www.vesess.com/?p=4400" },
    { id: "s19", titre: "Iselle Maddocks, Rhoam", url: "https://www.enterprisenation.com/learn-something/iselle-maddocks-that-first-project-gave-me-the-confidence-that-i-was-on-the-right-path/" },
    { id: "s20", titre: "Hey Reilly × Fendi", url: "https://creative.maworldgroup.com/project/fendi" },
    { id: "s21", titre: "Olivia Bossert × Joules", url: "https://www.adorama.com/alc/how-to-pitch-your-photography" },
    { id: "s22", titre: "Ignasi Monreal × Gucci", url: "https://www.thenationalnews.com/lifestyle/fashion/exclusive-digital-paintings-by-spain-s-ignasi-monreal-for-gucci-1.739074" },
    { id: "s24", titre: "The Digital Fairy × Bleach London", url: "https://screenshot-media.com/the-future/business/eve-the-digi-fairy" },
    { id: "s25", titre: "Métier Creative × Ouai", url: "https://intothegloss.com/2025/10/erin-kleinberg-career-sidia-coveteur-metier" },
    { id: "s27", titre: "School House", url: "https://beautymatter.com/articles/meet-the-beauty-brand-whisperer" },
  ],
};
