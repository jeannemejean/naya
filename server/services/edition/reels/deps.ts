// Les Reels de L'édito : le câblage réel du dossier et du texte (réseau, recherche, IA).
import type { Edition, EditionReglages } from "@shared/schema";
import { route } from "../../ai/router";
import type { ImageIa } from "../../ai/types";
import { SERP_COST_EUR } from "../../usage";
import { chercher } from "../../veille/collecte";
import { telecharger, telechargerTexte } from "../adresse-sure";
import { appelEdition } from "../deps";
import { ajouterCout } from "../stockage";
import { SCHEMA_FAITS, type DepsDossier } from "./dossier";
import { lirePage, typeImage, type PageLue } from "./page";
import { SCHEMA_RELECTURE, type DepsRedaction } from "./rediger";
import { SCHEMA_TEXTE } from "./texte";

/** Une image plus lourde serait refusée par l'IA (5 Mo une fois encodée). */
const IMAGE_MAX = 3_500_000;
const PAGE_MIN = 300;

/** Lue directement chez l'éditeur. Un refus reste un refus. */
export async function telechargerPage(url: string): Promise<PageLue | null> {
  const adresse = url.replace(/^http:/i, "https:");
  const page = lirePage(await telechargerTexte(adresse), adresse);
  return page.texte.length >= PAGE_MIN ? page : null;
}

export async function telechargerImage(url: string): Promise<ImageIa | null> {
  const { octets } = await telecharger(url, undefined, IMAGE_MAX);
  const mediaType = typeImage(octets);
  return mediaType ? { mediaType, base64: octets.toString("base64"), legende: "" } : null;
}

export async function depsReel(e: Edition, r: EditionReglages): Promise<DepsDossier & DepsRedaction> {
  const appeler = await appelEdition(e, r);
  const model = route("edition").model;
  return {
    chercher: async (q) => {
      const l = await chercher(e.userId, q, {});
      await ajouterCout(e.id, SERP_COST_EUR);
      return l;
    },
    lirePage: telechargerPage, lireImage: telechargerImage,
    faits: (prompt, images) => appeler({ schema: SCHEMA_FAITS, prompt, images, model, maxTokens: 12_000, etape: "faits d'un Reel", effort: "low", delaiMs: 240_000, reprises: 0 }),
    ecrire: (prompt, images) => appeler({ schema: SCHEMA_TEXTE, prompt, images, model, maxTokens: 14_000, etape: "texte d'un Reel", effort: "high", delaiMs: 300_000, reprises: 0 }),
    relire: (prompt, images) => appeler({ schema: SCHEMA_RELECTURE, prompt, images, model, maxTokens: 10_000, etape: "relecture d'un Reel", effort: "medium", delaiMs: 240_000, reprises: 0 }),
  };
}
