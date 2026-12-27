// Une campagne de prospection validée ajoute ses tâches à la mise en place de la stratégie, une fois.
import type { Strategie } from "@shared/schema";
import type { Couche } from "../cerveau/couche";
import type { Frise } from "../methodes/frise";
import { aujourdhuiParis } from "../repack-from";
import { depsCampagneValidee } from "./campagne-validee-deps";
import type { ChampsStrategie } from "./depot";
import { photoDeLaCouche } from "./photo";

export interface DepsCampagneValidee {
  strategieDuPlan: (userId: string, planId: number) => Promise<Pick<Strategie, "id" | "reference" | "changements"> | null>;
  plan: (userId: string, planId: number) => Promise<{ frise: Pick<Frise, "phases"> } | null>;
  ouvre: (userId: string) => Promise<(iso: string) => boolean>;
  maj: (id: number, userId: string, champs: ChampsStrategie) => Promise<unknown>;
}

export async function noterCampagne(userId: string, planId: number, couche: Couche, maintenant: Date, deps: DepsCampagneValidee = depsCampagneValidee): Promise<void> {
  const st = await deps.strategieDuPlan(userId, planId);
  if (!st) return;
  const [plan, ouvre] = await Promise.all([deps.plan(userId, planId), deps.ouvre(userId)]);
  if (!plan) return;
  const aujourdhui = aujourdhuiParis(maintenant), neuves = photoDeLaCouche(couche, plan.frise.phases, aujourdhui, ouvre), cles = new Set(neuves.map((i) => i.cle));
  // Une campagne validée remplace la précédente : ses vagues à venir abandonnées ne sont plus attendues.
  const gardees = st.reference.map((i) => (i.noeud.startsWith("couche:") && !i.retiree && !cles.has(i.cle) && i.jour >= aujourdhui ? { ...i, retiree: true as const } : i));
  const connues = new Set(gardees.filter((i) => !i.retiree).map((i) => i.cle)), ajoutees = neuves.filter((i) => !connues.has(i.cle));
  if (!ajoutees.length && gardees.every((i, k) => i === st.reference[k])) return;
  const reprises = new Set(ajoutees.map((i) => i.cle));
  await deps.maj(st.id, userId, {
    reference: [...gardees.filter((i) => !reprises.has(i.cle)), ...ajoutees.map((i) => ({ ...i, ajoutee: true as const }))].sort((a, b) => a.jour.localeCompare(b.jour) || a.cle.localeCompare(b.cle)),
    changements: [...st.changements, { le: aujourdhui, genre: "campagne", avant: null, apres: couche.campagnes.map((c) => c.nom).join(", ") }],
    // Une campagne est créée, de vrais messages peuvent partir : le geste d'avant ne se défait plus d'un clic.
    annulation: null,
  });
}
