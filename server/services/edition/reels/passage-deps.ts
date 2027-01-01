// Les Reels de L'édito : le câblage réel du passage des textes (base, réseau, IA).
import type { Edition, EditionReglages } from "@shared/schema";
import { CLAUDE_MODELS } from "../../claude";
import { passageUnique } from "../../passage-unique";
import { gardeDepense } from "../../routines/garde";
import { enVacances } from "../../vacances/jours";
import { appelEdition } from "../deps";
import { ceder } from "../ecran";
import { reelsActifsPour } from "../interrupteur";
import { changerSujets, editionDuJour, reglagesDe, sujetsDe } from "../stockage";
import { promptDemande, SCHEMA_DEMANDE } from "./demande";
import { depsReel, telechargerImage } from "./deps";
import { constituerDossier, relireImages } from "./dossier";
import { EXEMPLES_DECEMBRE, type ExempleReel } from "./exemples";
import type { DepsReels } from "./passage";
import { redigerReel } from "./rediger";
import * as s from "./stockage";

/** Trois textes en parallèle peuvent dépasser le bail ordinaire. */
const BAIL_MS = 30 * 60_000;

const exemplesDe = (r: EditionReglages): ExempleReel[] => {
  const choisis = (r.gabarit as { exemples?: ExempleReel[] } | null)?.exemples;
  return choisis?.length ? choisis : EXEMPLES_DECEMBRE;
};

async function classerDemande(e: Edition, r: EditionReglages, demande: string, texte: Parameters<typeof promptDemande>[1]) {
  const appeler = await appelEdition(e, r);
  return (await appeler({ schema: SCHEMA_DEMANDE, prompt: promptDemande(demande, texte), model: CLAUDE_MODELS.fast, maxTokens: 1000, etape: "lecture d'une demande", delaiMs: 60_000, reprises: 1 })).genre;
}

export const depsReels: DepsReels = {
  actif: (u) => reelsActifsPour(u),
  reglages: reglagesDe, enVacances,
  depensePermise: async (u) => !(await gardeDepense(u)),
  editionDuJour, edition: s.editionPar, sujets: sujetsDe, sujet: s.sujetPar,
  reels: (u) => s.reelsDans(u, ["a_ecrire", "a_reprendre"]),
  creer: s.creerReels, maj: s.majReel, rangerDossier: s.rangerDossier,
  ceder: async (u, id, remplacer) => { await changerSujets(u, id, (l) => ceder(l, id, remplacer)); },
  demandes: (u) => s.demandesRecentes(u, "texte"),
  constituer: async (e, r, sujet, jour, editeurs) => constituerDossier(await depsReel(e, r), sujet, jour, editeurs),
  rediger: async (e, r, a) => redigerReel(await depsReel(e, r), { ...a, images: await relireImages(telechargerImage, a.dossier.images), exemples: exemplesDe(r) }),
  classer: (e, r, demande, reel) => classerDemande(e, r, demande, reel.texte!),
  seul: async (u, fn) => {
    const p = await passageUnique(`edito-reels:${u}`, null, fn, { bailMs: BAIL_MS });
    return p.etat === "fait" ? p.valeur : null;
  },
};
