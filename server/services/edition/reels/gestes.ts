// Les Reels de L'édito : ce que Jeanne corrige ou demande sur une carte (PUR). Rien ici ne lance
// d'IA, ne publie ni ne programme.
import { isDeepStrictEqual } from "node:util";
import { z } from "zod/v4";
import type { ReelEdito } from "@shared/schema";
import { lireChoixMetricool } from "@shared/envoi-metricool";
import { sain } from "../texte-sain";
import { assezLoin } from "./horaires";
import { propreTexte } from "./texte";

const LEGENDE_MAX = 2200;
const DEMANDE_MAX = 1000;
const DEPART_MAX_MS = 60 * 86_400_000;

const ligne = z.string().max(90);
const SCHEMA_TEXTE = z.object({
  titre: ligne, sousTitre: ligne, pages: z.array(z.string().max(300)).max(8), fin: z.object({ formule: ligne, lignes: z.array(ligne).max(4) }),
});

export type Refus = { statut: 400 | 409; erreur: string };
type Geste = { patch: Partial<ReelEdito> } | Refus;

const refus = (statut: Refus["statut"], erreur: string): Refus => ({ statut, erreur });
/** Pourquoi cette carte ne bouge pas en ce moment ; null : elle le peut. */
function bloque(r: ReelEdito, maintenant: Date, o: { valide: boolean; nouvelleHeure?: boolean }): Refus | null {
  const passee = !!r.prevuLe && r.prevuLe <= maintenant;
  switch (r.etat) {
    case "a_monter": case "en_montage": case "a_regarder": return null;
    case "valide":
      if (!o.valide) return refus(409, "valide");
      if (r.postStatus === "uploading") return refus(409, "en_cours");
      if (r.postStatus === "failed" || !r.prevuLe || assezLoin(r.prevuLe, maintenant)) return null;
      // Un brouillon ne part jamais seul : il lui faut une nouvelle heure, et tout redevient possible.
      if (r.envoiMetricool?.brouillon !== false) return o.nouvelleHeure ? null : refus(409, "brouillon_passe");
      return refus(409, passee ? "parti" : "imminent");
    case "a_ecrire": case "a_reprendre": return refus(409, "en_cours");
    default: return refus(409, r.etat);
  }
}

/** Le texte refait un montage ; la légende, le départ, la musique et les comptes, non. */
export function corriger(r: ReelEdito, corps: unknown, maintenant: Date): Geste {
  const c = (corps ?? {}) as Record<string, unknown>;
  const non = bloque(r, maintenant, { valide: c.texte === undefined, nouvelleHeure: !!c.depart });
  if (non) return non;
  const patch: Partial<ReelEdito> = {};

  if (c.texte !== undefined) {
    const lu = SCHEMA_TEXTE.safeParse(c.texte);
    const texte = lu.success ? propreTexte(sain(lu.data)) : null;
    if (!texte?.titre || !texte.pages.length || !texte.fin.formule) return refus(400, "texte");
    if (!isDeepStrictEqual(texte, r.texte)) Object.assign(patch, { texte, etat: "a_monter", versionTexte: r.versionTexte + 1, reserveJusqua: null, raison: null });
  }
  if (c.legende !== undefined) {
    const legende = typeof c.legende === "string" ? sain(c.legende.trim()) : "";
    if (!legende || legende.length > LEGENDE_MAX) return refus(400, "legende");
    if (legende !== r.legende) Object.assign(patch, { legende, comptes: r.comptes.filter((x) => legende.toLowerCase().includes(`@${x.compte}`)) });
  }
  if (c.depart !== undefined) {
    const le = typeof c.depart === "string" ? new Date(c.depart) : null;
    // Un Reel validé a toujours une heure ; avant, l'effacer rend la main à Naya.
    if (c.depart === null ? r.etat === "valide" : !le || Number.isNaN(le.getTime()) || le <= maintenant || le.getTime() - maintenant.getTime() > DEPART_MAX_MS) return refus(400, "depart");
    patch.prevuLe = le;
  }
  const choix = lireChoixMetricool({ ...("musique" in c ? { musique: c.musique } : {}), ...("identifications" in c ? { identifications: c.identifications } : {}) });
  if (!choix) return refus(400, "choix");
  if (Object.keys(choix).length) patch.envoiMetricool = { ...(r.envoiMetricool ?? {}), ...choix };

  return ["texte", "legende", "depart", "musique", "identifications"].some((k) => c[k] !== undefined) ? { patch } : refus(400, "rien");
}

/** Sa phrase passe d'abord par Naya, qui dit si elle touche au texte, à la vidéo ou aux deux. */
export function demander(r: ReelEdito, demande: unknown, maintenant: Date): Geste {
  const texte = typeof demande === "string" ? sain(demande.trim()) : "";
  if (!texte || texte.length > DEMANDE_MAX) return refus(400, "demande");
  const non = bloque(r, maintenant, { valide: false });
  if (non) return non;
  return { patch: { etat: "a_reprendre", reserveJusqua: null, raison: null, essais: 0, demandes: [...r.demandes, { le: maintenant.toISOString(), texte, genre: null, faite: false }] } };
}
