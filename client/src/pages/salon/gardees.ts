// Ce qui attend sur le téléphone : les coches et les marques ajoutées sans réseau, les notes pas encore envoyées. PUR.
import type { VueRencontre } from "@shared/salons";

/** Une coche faite ici. `envoyee` : partie, mais la page relue ne la montre pas encore. */
export interface Coche { cle: string; vue: boolean; leadId?: number; id?: number; nom?: string; envoyee?: true }
/** `v` : ce qu'elle a écrit ; `de` : le texte d'où elle partait. */
export interface Brouillon { v: string; de: string }

const net = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
/** La même avant et après l'enregistrement : la note en cours ne change pas de place. */
export const cleMarque = (r: Pick<VueRencontre, "leadId" | "nom">) => (r.leadId != null ? `p${r.leadId}` : `n${net(r.nom)}`);
const estElle = (r: VueRencontre, c: Coche) => cleMarque(r) === c.cle || (c.id != null && r.id === c.id);

export function basculer(attente: Coche[], r: VueRencontre): Coche[] {
  const cle = cleMarque(r), autres = attente.filter((c) => c.cle !== cle), vue = !r.vue;
  if (r.leadId != null) return [...autres, { cle, vue, leadId: r.leadId }];
  if (r.id != null) return [...autres, { cle, vue, id: r.id }];
  return autres; // ajoutée ici, jamais envoyée : elle n'existe plus
}

export const ajouter = (attente: Coche[], nom: string): Coche[] => {
  const cle = cleMarque({ leadId: null, nom });
  return [...attente.filter((c) => c.cle !== cle), { cle, vue: true, nom: nom.trim() }];
};

/** Les marques comme elle les a laissées, réseau ou pas. */
export function fusionner(rencontres: VueRencontre[], attente: Coche[]): VueRencontre[] {
  const connues = rencontres.map((r) => { const c = attente.find((x) => estElle(r, x)); return c && c.vue !== r.vue ? { ...r, vue: c.vue } : r; });
  const ajoutees = attente.filter((c) => c.nom && c.vue && !rencontres.some((r) => estElle(r, c))).map((c): VueRencontre => ({
    id: c.id ?? null, leadId: null, campagneId: null, nom: c.nom!, personne: null, vue: true, notes: "", photos: [], prevenue: false, message: null, canal: null, envoyeLe: null, desinscrit: false,
  }));
  return ajoutees.length ? [...connues, ...ajoutees] : connues;
}

/** Ce que la page relue ne dit pas encore. À n'appeler que si rien n'est en route. */
export const restantes = (rencontres: VueRencontre[], attente: Coche[]): Coche[] =>
  attente.filter((c) => { const r = rencontres.find((x) => estElle(x, c)); return r ? r.vue !== c.vue : c.vue || c.id != null; });

export function demandeDe(c: Coche): { methode: "POST" | "PATCH"; chemin: string; corps: object } {
  if (c.leadId != null) return { methode: "POST", chemin: "/rencontres", corps: { leadId: c.leadId, vue: c.vue } };
  if (c.id != null) return { methode: "PATCH", chemin: `/rencontres/${c.id}`, corps: { vue: c.vue } };
  return { methode: "POST", chemin: "/rencontres", corps: { nom: c.nom, vue: true } };
}

const lu = (brut: string | null): unknown => { try { return brut === null ? null : JSON.parse(brut); } catch { return null; } };
export function cochesLues(brut: string | null): Coche[] {
  const l = lu(brut);
  // Partie avant de quitter la page : c'est la page relue qui fait foi.
  return Array.isArray(l) ? l.filter((c) => c && !c.envoyee && typeof c.cle === "string" && typeof c.vue === "boolean" && (c.leadId != null || c.id != null || typeof c.nom === "string")) : [];
}
/** Une note gardée avant cette version, ou illisible, reste un texte. */
export function brouillonLu(brut: string | null, valeur: string): Brouillon | null {
  if (brut === null) return null;
  const b = lu(brut) as Brouillon | null;
  return b && typeof b === "object" && typeof b.v === "string" && typeof b.de === "string" ? { v: b.v, de: b.de } : { v: brut, de: valeur };
}
