// Deux salons à quelques jours d'écart (Maison&Objet le vendredi, Who's Next le samedi) : un post d'annonce et un
// post de retour par compte suffisent, ils parlent des deux. Chaque salon garde sa fiche, ses jours et ses notes. PUR.
import type { EtatPost } from "@shared/atelier";
import { dernierJour, plusJours, premierJour, type LigneSuite, type RoleSalon, type Suite } from "@shared/salons";
import type { FicheSalon } from "./geste";

/** Un post relié à un salon suivi. */
export interface PostRelie {
  id: number; salonId: number; projetId: number | null; projet: string; role: RoleSalon; anglais: boolean;
  titre: string; reseau: string; format: string; jour: string | null; heure: string | null; etat: EtatPost;
}
export interface Voisinage { fiches: FicheSalon[]; posts: PostRelie[] }

const ECART = 3;
type Dates = Pick<FicheSalon, "id" | "jours" | "debut" | "fin">;
export const seSuivent = (a: Dates, b: Dates): boolean =>
  a.id !== b.id && premierJour(a) <= plusJours(dernierJour(b), ECART) && premierJour(b) <= plusJours(dernierJour(a), ECART);

/** Les salons validés juste avant ou juste après celui-ci. */
export const voisinsDe = <F extends FicheSalon>(f: Dates, fiches: F[]): F[] => fiches.filter((v) => v.statut === "suivi" && seSuivent(f, v));

/** À sa date, ce post peut-il annoncer ce salon, ou en revenir ? */
const peutParler = (p: PostRelie, f: Dates): boolean =>
  p.jour !== null && (p.role === "annonce" ? p.jour < premierJour(f) : p.role === "apres" && p.jour > dernierJour(f));

/** Les autres salons dont ce post parle aussi : validés, à côté, et sans post à eux du même genre sur ce compte. */
export const salonsAussi = <F extends FicheSalon>(p: PostRelie, fiches: F[], posts: PostRelie[]): F[] => {
  const sien = fiches.find((f) => f.id === p.salonId);
  return !sien ? [] : voisinsDe(sien, fiches).filter((v) =>
    peutParler(p, v) && !posts.some((x) => x.salonId === v.id && x.projetId === p.projetId && x.role === p.role && x.anglais === p.anglais));
};

/** La suite proposée, sans ce qu'un salon voisin déjà validé dit ou dira : ces posts-là se montrent, ils ne se recréent pas. */
export function partager(suite: Suite, f: Dates, { fiches, posts }: Voisinage): Suite {
  const noms = new Map(voisinsDe(f, fiches).map((v) => [v.id, v.nom]));
  const montres = new Set<number>();
  return {
    lignes: suite.lignes.flatMap((l): LigneSuite[] => {
      if (l.genre !== "post" || (l.contentId !== null && !l.repris)) return [l];
      // Déjà écrit, le post du voisin ne parlera pas de ce salon-ci : sa propre annonce reste proposée.
      const p = posts.find((x) => noms.has(x.salonId) && (l.repris ? x.id === l.contentId
        : x.etat === "a_rediger" && x.projetId === l.projetId && x.role === l.role && x.anglais === (l.langue === "en") && peutParler(x, f)));
      if (!p) return [l];
      if (montres.has(p.id)) return [];
      montres.add(p.id);
      return [{
        ...l, cle: `avec-${p.id}`, titre: p.titre, idee: "", reseau: p.reseau, format: p.format, jour: p.jour ?? l.jour, heure: p.heure ?? l.heure,
        contentId: p.id, repris: true, remplace: null, avec: { salon: noms.get(p.salonId)!, aEcrire: p.etat === "a_rediger" },
      }];
    }),
  };
}
