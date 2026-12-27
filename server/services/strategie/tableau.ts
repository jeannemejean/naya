// Le tableau des projets : une ligne par projet actif, ce qui en est fait, ce que ça donne, et quoi faire.
import type { EtapeAvant, LigneProjet, Tableau, VueStrategie } from "@shared/strategie/vue";
import type { JourISO } from "@shared/strategie/types";
import { aujourdhuiParis } from "../repack-from";
import { projetsDuCompte } from "./vue-deps";
import { vueStrategie, type ProjetLu } from "./vue";

export interface DepsTableau {
  projets: (userId: string) => Promise<(ProjetLu & { enPauseDepuis: JourISO | null; campagnesArretees: number })[]>;
  vue: (userId: string, projectId: number, maintenant: Date) => Promise<VueStrategie | null>;
}
export const depsTableau: DepsTableau = {
  projets: projetsDuCompte,
  vue: (userId, projectId, maintenant) => vueStrategie(userId, projectId, maintenant, undefined, { leger: true }),
};

/** Du plus proche du résultat au plus lointain. */
const SIGNES: EtapeAvant["cle"][] = ["rendez_vous", "reponses", "messages", "posts"];
const signe = (avant: EtapeAvant[]) => SIGNES.map((cle) => avant.find((a) => a.cle === cle && a.valeur !== null)).find(Boolean) ?? null;

export async function tableauProjets(userId: string, maintenant: Date, deps: DepsTableau = depsTableau): Promise<Tableau> {
  const tous = await deps.projets(userId);
  const actifs = tous.filter((p) => !p.enPause);
  const projets = await Promise.all(actifs.map(async (p): Promise<LigneProjet> => {
    const base = { id: p.id, nom: p.name, client: p.client, principal: p.principal };
    try {
      const v = await deps.vue(userId, p.id, maintenant);
      if (!v) throw new Error("projet introuvable");
      const s = v.strategie;
      return {
        ...base, indisponible: false, strategieId: s?.id ?? null, but: s?.but ?? (v.attente.find((o) => o.actif) ?? v.attente[0])?.titre ?? null, echeance: s?.echeance ?? null,
        etat: v.etat, phrase: v.phrase,
        resultat: v.resultat && s ? { ...v.resultat, cible: s.cible, unite: s.unite, mesure: s.mesure } : null, avant: signe(v.avant),
        miseEnPlace: v.miseEnPlace && { faites: v.miseEnPlace.faites, total: v.miseEnPlace.total, prevues: v.miseEnPlace.prevues }, aReplacer: v.aReplacer,
        dernierMouvement: v.dernierMouvement, joursSansNouvelles: v.joursSansNouvelles,
      };
    } catch (e: any) {
      console.error(`[strategie] tableau, projet ${p.id} :`, e?.message ?? e);
      return {
        ...base, indisponible: true, strategieId: null, but: null, echeance: null, etat: null, phrase: null, resultat: null, avant: null, miseEnPlace: null, aReplacer: 0,
        dernierMouvement: null, joursSansNouvelles: null,
      };
    }
  }));
  projets.sort((a, b) => Number(!!b.etat?.besoin) - Number(!!a.etat?.besoin) || Number(b.principal) - Number(a.principal) || a.nom.localeCompare(b.nom, "fr"));
  return {
    aujourdhui: aujourdhuiParis(maintenant), besoins: projets.filter((p) => p.etat?.besoin).length, projets,
    enPause: tous.filter((p) => p.enPause).map((p) => ({ id: p.id, nom: p.name, depuis: p.enPauseDepuis, campagnes: p.campagnesArretees })),
  };
}
