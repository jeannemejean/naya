// Ce que Naya écrit pour le week-end : les idées du vendredi, puis la recette, le message ou le premier
// geste, en fond. Sans IA (plafond, panne, réponse inutilisable), il reste toujours une version à montrer.
import { languageDirective, type Language } from "@shared/language";
import { apprentissage, carteDuMoment, samediDe, type Detail, type Idee, type Weekend } from "@shared/weekend";
import { lireQui, messageType, momentEcrit, nomDuJour } from "@shared/weekend-message";
import type { z } from "zod/v4";
import { NAYA_SYSTEM_VOICE } from "../../naya-voice";
import { nettoyerProfond } from "../vie-perso/consignes";
import type { DepsViePerso } from "../vie-perso/service";
import {
  cleTitre, GESTE_CUISINE, ideesSansIa, promptGeste, promptIdees, promptMessage, promptRecette,
  SCHEMA_IDEES, SCHEMA_MESSAGE, SCHEMA_PREMIER_GESTE, SCHEMA_RECETTE, SYSTEME_GESTE, SYSTEME_IDEES, SYSTEME_MESSAGE, SYSTEME_RECETTE,
} from "./consignes";
import { avantParams } from "./journal";
import { destinataire, poserPrenom } from "./prenoms";
import { PASSES } from "./service";
import type { DepsWeekend } from "./types";

const AUTRES_MAX = 2;
// Une version sans IA existe toujours : mieux vaut y passer que faire attendre, ou payer, des reprises.
const DELAI_COURT_MS = 35_000, DELAI_RECETTE_MS = 150_000;

export interface DepsEcrire {
  /** Compte un appel, avant de le payer. Faux si l'IA est bloquée ou le plafond du week-end atteint. */
  reserverAppel(userId: string, samedi: string): Promise<boolean>;
  /** buildNayaContext. `tiers` : rien de privé, pour un message lu par quelqu'un d'autre. */
  contexte(userId: string, projectId: number | null, destinataire: "utilisatrice" | "tiers"): Promise<string>;
  langue(userId: string): Promise<Language>;
  generer: DepsViePerso["generer"];
  recettes: DepsViePerso["recettes"];
  membres: DepsViePerso["membres"];
}
type Deps = DepsWeekend & DepsEcrire;

/** Dans ce processus, un même travail lancé deux fois n'est fait (et payé) qu'une : le second attend le premier. */
const enCours = new Map<string, Promise<unknown>>();
function uneSeuleFois<T>(cle: string, faire: () => Promise<T>): Promise<T> {
  const deja = enCours.get(cle);
  if (deja) return deja as Promise<T>;
  const p = faire().finally(() => enCours.delete(cle));
  enCours.set(cle, p);
  return p;
}

const journal = (etape: string, e: unknown) => console.error(`[weekend] ${etape} :`, avantParams(e));

interface Appel<T> {
  etape: string; schema: z.ZodType<T>; systeme: string; prompt: string; maxTokens: number; rapide: boolean;
  projectId: number | null; destinataire?: "tiers";
}

/** Un appel compté et payé, ou null : IA bloquée, plafond, panne, réponse hors bornes. */
async function appeler<T>(userId: string, samedi: string, a: Appel<T>, d: Deps): Promise<T | null> {
  try {
    if (!await d.reserverAppel(userId, samedi)) return null;
    const [contexte, langue] = await Promise.all([d.contexte(userId, a.projectId, a.destinataire ?? "utilisatrice"), d.langue(userId)]);
    const { valeur } = await d.generer({
      schema: a.schema, system: [NAYA_SYSTEM_VOICE, contexte, a.systeme, languageDirective(langue)].join("\n\n"),
      prompt: a.prompt, maxTokens: a.maxTokens, rapide: a.rapide, userId, etape: a.etape,
      delaiMs: a.rapide ? DELAI_COURT_MS : DELAI_RECETTE_MS, reprises: 0,
    });
    // Revérifié : le nettoyage peut vider ou allonger un texte.
    return a.schema.parse(nettoyerProfond(valeur));
  } catch (e) {
    journal(a.etape, e);
    return null;
  }
}

// ─── Les idées du vendredi ───────────────────────────────────────────────────────────────

type Fournee = { idees: Idee[]; restantes: number };
const fournee = (w: Weekend | null, ouverte: boolean): Fournee =>
  ({ idees: w?.detail.idees ?? [], restantes: ouverte ? Math.max(0, AUTRES_MAX - (w?.detail.fournees ?? 0)) : 0 });

/** Les idées gardées pour ce week-end ; l'IA n'est appelée qu'à la première ouverture, puis pour « trois autres idées ». */
export function idees(userId: string, o: { autres: boolean }, d: Deps): Promise<Fournee> {
  const samedi = samediDe(d.maintenant());
  return uneSeuleFois(`idees:${userId}:${samedi}`, () => chercherIdees(userId, samedi, o.autres, d));
}

async function chercherIdees(userId: string, samedi: string, autres: boolean, d: Deps): Promise<Fournee> {
  const i = d.maintenant();
  const libres = (await d.joursLibres(userId, samedi)).filter((j) => j >= i.jour);
  const lue = await d.lire(userId, samedi);
  if (carteDuMoment(lue, i, libres) !== "question") return fournee(lue, false);
  const w = lue ?? await d.creerSiAbsent(userId, samedi);
  const gardees = w.detail.idees, compte = w.detail.fournees ?? 0;
  if (gardees && (!autres || compte >= AUTRES_MAX)) return fournee(w, true);

  const [recettes, membres, passes, profil] = await Promise.all([
    d.recettes(userId), d.membres(userId), d.passes(userId, samedi, PASSES), d.profil(userId),
  ]);
  const { dureeMax } = apprentissage(passes);
  // Une version flemme n'a pas cuisiné le plat : lui seul, « fait », est écarté.
  const dejaFaites = passes.flatMap((p) => (p.choix === "cuisiner" && p.reponse === "fait" && p.detail.idee ? [p.detail.idee.titre] : []));
  const dejaVues = [...(w.detail.ideesVues ?? []), ...(gardees ?? []).map((x) => x.titre)];

  const r = await appeler(userId, samedi, {
    etape: "week_end_idees", schema: SCHEMA_IDEES, systeme: SYSTEME_IDEES, maxTokens: 1_000, rapide: true, projectId: d.projetCuisine(userId),
    prompt: promptIdees({ membres, equipement: profil.equipement, recettes, dejaFaites, dejaVues, dureeMax }),
  }, d);
  const refusees = recettes.filter((x) => x.avis === "non").map((x) => x.titre);
  const ecartees = new Set([...dejaFaites, ...dejaVues, ...refusees].map(cleTitre));
  const valables = (r?.idees ?? []).filter((x) => {
    const cle = cleTitre(x.titre);
    if (ecartees.has(cle) || (dureeMax !== null && x.dureeMin > dureeMax)) return false;
    ecartees.add(cle); // deux fois le même plat dans une fournée : une seule
    return true;
  });

  // Rien de neuf : elle garde ses idées, et l'essai ne compte pas.
  if (!valables.length && gardees) return fournee(w, true);
  const detail: Detail = !valables.length ? { idees: ideesSansIa(recettes, dejaFaites, dureeMax), sansIa: true }
    : { idees: valables, sansIa: undefined, ...(gardees ? { fournees: compte + 1, ideesVues: dejaVues } : {}) };
  if (await d.ecrire(userId, samedi, ["ouvert"], { detail })) return fournee({ ...w, detail: { ...w.detail, ...detail } }, true);
  return fournee(await d.lire(userId, samedi), false); // décidé ou refusé entre-temps
}

// ─── Après « C'est décidé » ──────────────────────────────────────────────────────────────

/** Le texte de secours d'un choix, et ce que l'IA écrit à la place (null : pas d'appel). */
interface Travail { secours: Detail; ecrire: (() => Promise<Detail | null>) | null }

function travailPour(userId: string, w: Weekend, langue: Language, d: Deps): Travail | null {
  const { samedi, choix, detail: { idee, quoi, qui, sansIa } } = w;
  if (choix === "cuisiner" && idee) {
    return {
      secours: { premierGeste: GESTE_CUISINE[langue] },
      // Idée venue sans IA : le créneau est posé sans courses, pour une durée forfaitaire. Pas de recette.
      ecrire: sansIa ? null : async () => {
        const [membres, { equipement }] = await Promise.all([d.membres(userId), d.profil(userId)]);
        const r = await appeler(userId, samedi, {
          etape: "week_end_recette", schema: SCHEMA_RECETTE, systeme: SYSTEME_RECETTE, maxTokens: 4_000, rapide: false,
          projectId: d.projetCuisine(userId), prompt: promptRecette({ membres, equipement, idee }),
        }, d);
        if (!r) return null;
        const { premierGeste, ...recette } = r;
        return { recette, premierGeste };
      },
    };
  }
  if (choix === "monde") {
    const date = w.jour ?? samedi, heure = w.heure ?? "15:00", jour = nomDuJour(date, d.maintenant().jour, langue);
    // Le moment dont parle le texte : si le créneau bouge ensuite, l'écran ne le montre plus.
    const messagePour = momentEcrit(date, heure);
    return {
      // Le secours reste chez elle (rien n'en part à l'IA) : il peut nommer la personne, comme à l'écran.
      secours: { message: messageType({ nom: lireQui(qui).nom, quoi: quoi ?? null, jour, heure, langue }), messagePour },
      ecrire: async () => {
        // Le nom reste ici : l'IA n'en voit que la place.
        const { nom, plusieurs, quoi: activite } = destinataire(qui ?? null, quoi ?? null, langue);
        const r = await appeler(userId, samedi, {
          etape: "week_end_message", schema: SCHEMA_MESSAGE, systeme: SYSTEME_MESSAGE, maxTokens: 400, rapide: true, projectId: null,
          destinataire: "tiers", prompt: promptMessage({ nom: nom !== null, plusieurs, quoi: activite, jour, heure, langue }),
        }, d);
        const message = r && poserPrenom(r.message, nom);
        return message ? { message, messagePour } : null;
      },
    };
  }
  if (choix === "autre" && quoi) {
    return {
      secours: { premierGeste: quoi },
      ecrire: () => appeler(userId, samedi, {
        etape: "week_end_geste", schema: SCHEMA_PREMIER_GESTE, systeme: SYSTEME_GESTE, maxTokens: 300, rapide: true,
        projectId: null, prompt: promptGeste(quoi),
      }, d),
    };
  }
  return null; // « Bouger » a un texte fixe à l'écran, « rien » n'en a pas
}

/** En fond, après « C'est décidé ». Ne lève jamais. Sans effet si c'est déjà prêt, ou déjà tenté pour cette décision. */
export async function preparer(userId: string, samedi: string, d: Deps): Promise<void> {
  try {
    const w = await d.lire(userId, samedi);
    const decision = w?.detail.decision;
    if (w?.statut !== "decide" || !decision || w.detail.preparation === "prete" || w.detail.prepareePour === decision) return;
    await uneSeuleFois(`preparer:${decision}`, async () => {
      const travail = travailPour(userId, w, await d.langue(userId), d);
      if (!travail) return;
      // Écrit seulement tant que c'est la même décision : rien n'arrive en retard sur un nouveau choix.
      const noter = (detail: Detail) => d.ecrire(userId, samedi, ["decide"], { detail }, { decision });
      if (!travail.ecrire) return void await noter({ ...travail.secours, preparation: "sans_ia", prepareePour: decision });
      // Le secours d'abord : si le serveur s'arrête en route, la carte a déjà quoi montrer.
      if (!await noter({ ...travail.secours, preparation: "en_cours", prepareePour: decision, prepareeDepuis: new Date().toISOString() })) return;
      const ecrit = await travail.ecrire().catch((e) => { journal("week_end_preparer", e); return null; });
      await noter(ecrit ? { ...ecrit, preparation: "prete" } : { preparation: "sans_ia" });
    });
  } catch (e) {
    journal("week_end_preparer", e);
  }
}
