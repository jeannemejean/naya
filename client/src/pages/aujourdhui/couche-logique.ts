// Cerveau, lot 2 : la couche prospection telle que l'écran la montre. PUR.
export type OrigineVue = "existante" | "nouvelle" | "piste";
export type CampagneVue = {
  cle: string; origine: OrigineVue; prospectionCampaignId: number | null;
  nom: string; cible: string | null; offre: string | null; angle: string | null;
  marche: string | null; langue: "fr" | "en" | null; raison: string;
  vagues: { date: string; nombre: number }[];
};
export type CoucheVue = { proposeeLe: string; campagnes: CampagneVue[] };

const CLES: Record<OrigineVue, string> = { existante: "cerveauCouche.rattachee", nouvelle: "cerveauCouche.nouvelle", piste: "cerveauCouche.piste" };
export const etiquette = (o: OrigineVue) => CLES[o];

/** « 15 févr. » / « Feb 15 » : la date d'une vague, courte, sans l'année. */
export function vaguesLisibles(vagues: { date: string; nombre: number }[], langue: string): { date: string; nombre: number }[] {
  const loc = langue.startsWith("en") ? "en-US" : "fr-FR";
  return vagues.map((v) => ({
    date: new Date(v.date + "T12:00:00Z").toLocaleDateString(loc, { day: "numeric", month: "short", timeZone: "UTC" }),
    nombre: v.nombre,
  }));
}

export const lignesParDefaut = (c: CoucheVue) => new Set(c.campagnes.map((_, i) => i));

export function basculerLigne(lignes: Set<number>, i: number): Set<number> {
  const s = new Set(lignes);
  if (s.has(i)) s.delete(i); else s.add(i);
  return s;
}
