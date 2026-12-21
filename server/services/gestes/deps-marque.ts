// Gestes de Claude sur la marque d'un projet, son offre d'entrée et les personas (spec
// 2026-12-21-claude-modifie-tout-etape-2). Mêmes écritures que l'écran : upsertBrandDnaForProject
// (Projets → la marque), ecrireSection (Stratégie → fondations), le storage des personas.
// Aucun appel IA : rien n'est réanalysé, rien n'est généré.
import { storage } from "../../storage";
import { ecrireSection } from "../fondations/ecrire-section";
import type { Adaptateur, Lu } from "./service";
import {
  changements, enJson, extrait, fait, filtrer, projetIntrouvable, projetsLus, tronque, versChamps, versColonnes,
  type Carte, type Valeurs,
} from "./outils";

// ── Marque ─────────────────────────────────────────────────────────────────────────────

const COL_MARQUE: Carte = {
  nom: "businessName", site: "website", linkedin: "linkedinProfile", instagram: "instagramHandle",
  type_activite: "businessType", modele: "businessModel", positionnement: "uniquePositioning", autorite: "authorityLevel",
  offres: "offers", prix: "priceRange", parcours_client: "clientJourney", concurrence: "competitorLandscape",
  audience: "targetAudience", douleur: "corePainPoint", aspiration: "audienceAspiration",
  mots_voix: "brandVoiceKeywords", mots_interdits: "brandVoiceAntiKeywords", territoire: "editorialTerritory",
  piliers: "contentPillarsDetailed", plateformes: "platformPriority", ton: "communicationStyle", presence: "currentPresence",
  rythme: "contentBandwidth", identite_visuelle: "visualIdentityNotes", marques_reference: "referenceBrands",
  priorite_du_moment: "activeBusinessPriority", stade: "currentBusinessStage", urgence_revenu: "revenueUrgency",
  objectif_revenu: "revenueTarget", objectif_principal: "primaryGoal", reussite: "successDefinition", defis: "currentChallenges",
  equipe: "teamStructure", contraintes: "operationalConstraints", zone: "geographicFocus", langues: "languageStrategy",
};

/** Les piliers en base portent `name`/`frequency` (écran) : aux noms du catalogue, et retour. */
const versPiliersBase = (l: unknown) => (Array.isArray(l) ? l.map((p: any) => ({ name: p.nom, description: p.description, formats: p.formats, frequency: p.frequence })) : l);
const versPiliersLus = (l: unknown) => (Array.isArray(l)
  ? l.map((p: any) => (typeof p === "string" ? { nom: p, description: "", formats: [], frequence: "" }
    : { nom: p?.name ?? "", description: p?.description ?? "", formats: Array.isArray(p?.formats) ? p.formats : [], frequence: p?.frequency ?? "" }))
  : l ?? null);

function colonnesMarque(v: Valeurs): Valeurs {
  const cols = versColonnes(v, COL_MARQUE);
  if ("contentPillarsDetailed" in cols) cols.contentPillarsDetailed = versPiliersBase(cols.contentPillarsDetailed);
  return cols;
}

function marqueLue(projet: { id: number; name: string }, adn: Record<string, any> | undefined, propre: boolean, entier: boolean): Lu {
  const champs = adn ? versChamps(adn, COL_MARQUE) : {};
  if (!entier) for (const k of Object.keys(champs)) champs[k] = tronque(champs[k], 300);
  if ("piliers" in champs) champs.piliers = versPiliersLus(adn?.contentPillarsDetailed);
  return { id: projet.id, projet: projet.name, propre, ...(adn ? champs : { vide: true }) };
}

const marque: Adaptateur = {
  async lire(userId, f) {
    const projets = await projetsLus(userId, f);
    const generale = await storage.getBrandDna(userId);
    const lues = await Promise.all(projets.map(async (p) => {
      const propre = await storage.getBrandDnaForProject(userId, p.id);
      return marqueLue(p, (propre ?? generale) as any, !!propre, !!f.ids?.length);
    }));
    return filtrer(lues, f, (m) => [m.projet, m.nom, m.positionnement]).slice(0, f.limite);
  },
  async controlerModification(userId, id) {
    const refus = await projetIntrouvable(userId, id);
    if (refus) return refus;
    if (await storage.getBrandDnaForProject(userId, id)) return null;
    return (await storage.getBrandDna(userId)) ? null
      : "ce projet n'a pas de marque, ni de marque générale d'où partir : elle se remplit dans Naya (Projets → la marque).";
  },
  async modifier(userId, id, v) {
    const p = (await storage.getProject(id, userId))!;
    const avant = await storage.getBrandDnaForProject(userId, id);
    const cols = colonnesMarque(v);
    // Comme PATCH /api/projects/:id/brand-dna : sans marque propre, elle naît de la générale.
    const r = await storage.upsertBrandDnaForProject(userId, id, cols as any);
    const cles = Object.keys(cols);
    const quoi = changements(avant ?? {}, r, v, COL_MARQUE);
    if (avant) {
      return fait([{ table: "brand_dna", id, avant: extrait(avant, cles), apres: extrait(r, cles) }], p.name, `marque de « ${p.name} » : ${quoi}`);
    }
    // Créée : l'annulation la retire, seulement si personne n'y a touché depuis (updatedAt).
    return fait([{ table: "brand_dna", id, avant: null, apres: { ...extrait(r, cles), updatedAt: enJson(r.updatedAt) } }], p.name,
      `marque de « ${p.name} » créée à partir de la marque générale (comme à l'écran), puis : ${quoi}`);
  },
};

// ── Offre d'entrée (fondations) ────────────────────────────────────────────────────────

const CHAMPS_OFFRE = ["nom", "description", "prix", "pourquoi", "existe"] as const;
const STATUTS: Record<string, string> = { vide: "vide", propose: "proposée", valide: "validée" };

const statutOffre = (f: any): string => f?.statuts?.offre ?? "vide";

const offre: Adaptateur = {
  async lire(userId, f) {
    const projets = await projetsLus(userId, f);
    const lues = await Promise.all(projets.map(async (p): Promise<Lu> => {
      const fo = await storage.getFondations(userId, p.id);
      const o = (fo?.offre ?? null) as Record<string, unknown> | null;
      return { id: p.id, projet: p.name, statut: STATUTS[statutOffre(fo)] ?? statutOffre(fo), ...(o ? Object.fromEntries(CHAMPS_OFFRE.map((k) => [k, o[k] ?? null])) : { vide: true }) };
    }));
    return filtrer(lues, f, (o) => [o.projet, o.nom, o.description]).slice(0, f.limite);
  },
  async controlerModification(userId, id, v) {
    const refus = await projetIntrouvable(userId, id);
    if (refus) return refus;
    const o = (await storage.getFondations(userId, id))?.offre as Record<string, unknown> | null | undefined;
    return o?.nom || v.nom ? null : "ce projet n'a pas encore d'offre : donne au moins son « nom ».";
  },
  async modifier(userId, id, v) {
    const p = (await storage.getProject(id, userId))!;
    const fo = await storage.getFondations(userId, id);
    const avant = (fo?.offre ?? null) as Record<string, unknown> | null;
    const avantStatut = statutOffre(fo);
    const nouvelle: Record<string, unknown> = { ...(avant ?? {}) };
    for (const k of CHAMPS_OFFRE) if (k in v) nouvelle[k] = v[k];
    if (nouvelle.prix == null) delete nouvelle.prix;
    // Claude ne valide jamais : une offre validée qu'il modifie redevient une proposition.
    const r = await ecrireSection(userId, id, "offre", { valeur: nouvelle, statut: avantStatut === "valide" ? "propose" : undefined });
    if (!r.ok) throw new Error(r.message);
    const apres = await storage.getFondations(userId, id);
    const apresStatut = statutOffre(apres);
    const quoi = changements(avant ?? {}, (apres?.offre ?? {}) as any, v, {});
    const devalidee = avantStatut === "valide" && apresStatut !== "valide";
    const nom = String((apres?.offre as any)?.nom ?? p.name);
    return fait([{ table: "fondations", id, avant: { offre: avant, statutOffre: avantStatut }, apres: { offre: apres?.offre ?? null, statutOffre: apresStatut } }],
      nom, `offre « ${nom} » de « ${p.name} » : ${quoi}${devalidee ? " — elle était validée : elle redevient « proposée », Naya ne s'en sert plus avant qu'elle la revalide (Stratégie → fondations)" : ""}`);
  },
};

// ── Persona cible ──────────────────────────────────────────────────────────────────────

const COL_PERSONA: Carte = {
  nom: "name", secteur: "industry", poste: "jobTitle", taille_entreprise: "companySize", motivations: "motivations",
  frustrations: "frustrations", declencheurs: "decisionTriggers", leviers: "persuasionDrivers", canaux: "preferredChannels",
};

const persona: Adaptateur = {
  async lire(userId, f) {
    const l = filtrer(await storage.getTargetPersonas(userId, f.projet), f, (x) => [x.name, x.industry, x.jobTitle]);
    return l.slice(0, f.limite).map((x): Lu => ({ id: x.id, projet: x.projectId ?? null, ...versChamps(x, COL_PERSONA), genere_par_naya: !!x.isAiGenerated }));
  },
  async controlerCreation(userId, v) {
    return projetIntrouvable(userId, v.projet);
  },
  async creer(userId, v) {
    // Rien n'est déduit ni généré (contrairement à « analyser une audience ») : il porte ce que Claude donne.
    const x = await storage.createTargetPersona({ userId, projectId: (v.projet as number) ?? null, ...versColonnes(v, COL_PERSONA), isAiGenerated: false } as any);
    return fait([{ table: "target_personas", id: x.id, avant: null, apres: { name: x.name } }], x.name, `persona #${x.id} « ${x.name} » créé`);
  },
  async controlerModification(userId, id) {
    return (await storage.getTargetPersona(id, userId)) ? null : `persona #${id} introuvable.`;
  },
  async modifier(userId, id, v) {
    const avant = await storage.getTargetPersona(id, userId);
    const cols = versColonnes(v, COL_PERSONA);
    const x = await storage.updateTargetPersona(id, userId, cols as any);
    if (!x) throw new Error("persona introuvable");
    const cles = Object.keys(cols);
    return fait([{ table: "target_personas", id, avant: extrait(avant, cles), apres: extrait(x, cles) }], x.name,
      `persona #${id} « ${x.name} » : ${changements(avant ?? {}, x, v, COL_PERSONA)}`);
  },
};

export const adaptateursMarque = { marque, offre, persona };
