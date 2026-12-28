// Le passage du matin : relire les campagnes qui ont changé, tenir une seule fiche par salon, préparer ce qui
// manque. Chaque étape échoue seule : le lendemain, elle reprend où elle en était.
import { dernierJour, plusJours } from "@shared/salons";
import type { FicheSalon } from "./geste";
import { empreinteTexte, promptLecture, rapprocher, retenirLus, SCHEMA_LECTURE, texteDeCampagne, type CampagneALire, type SalonLu } from "./lecture";
import type { z } from "zod/v4";

export interface CampagneSuivie extends CampagneALire { projectId: number | null; salonsLus: string | null }
export interface DepsPassage {
  aujourdhui(): string;
  /** null : la dépense est permise. */
  garde(userId: string): Promise<unknown | null>;
  campagnes(userId: string): Promise<CampagneSuivie[]>;
  lire(userId: string, projetId: number | null, consignes: string, prompt: string): Promise<z.infer<typeof SCHEMA_LECTURE>>;
  marquerLue(userId: string, campagneId: number, empreinte: string): Promise<unknown>;
  fiches(userId: string): Promise<FicheSalon[]>;
  creer(userId: string, salon: SalonLu, campagnes: FicheSalon["campagnes"]): Promise<unknown>;
  majFiche(userId: string, id: number, patch: Partial<FicheSalon>): Promise<unknown>;
  /** Les mêmes gestes qu'à l'écran (geste.ts) : l'ancien jour reste connu, les messages prêts sont relus. */
  changerJours(userId: string, id: number, jours: string[]): Promise<unknown>;
  annuler(userId: string, id: number): Promise<unknown>;
  preparer(userId: string, f: FicheSalon): Promise<unknown>;
  /** Messages et posts d'après, avec les notes déjà prises. */
  apres(userId: string, f: FicheSalon): Promise<unknown>;
}

/** Au-delà, un message « on s'est vus au salon » n'a plus de sens. */
export const JOURS_APRES = 14;
const dire = (quoi: string) => (e: any) => { console.error(`[salons] ${quoi} : ${String(e?.message ?? e).slice(0, 200)}`); };

export async function lireCampagnes(d: DepsPassage, userId: string): Promise<void> {
  const aujourdhui = d.aujourdhui();
  const lus: { campagneId: number; salon: SalonLu }[] = [], aMarquer: [number, string][] = [];
  for (const c of await d.campagnes(userId)) {
    const texte = texteDeCampagne(c), empreinte = empreinteTexte(texte);
    if (empreinte === c.salonsLus) continue;
    try {
      // Un salon retenu porte forcément une date : sans aucun chiffre, il n'y a rien à lire.
      if (/\d/.test(texte)) {
        const { consignes, prompt } = promptLecture(texte, aujourdhui);
        const r = await d.lire(userId, c.projectId, consignes, prompt);
        for (const salon of retenirLus(r.salons, texte, aujourdhui)) lus.push({ campagneId: c.id, salon });
      }
      aMarquer.push([c.id, empreinte]);
    } catch (e) { dire(`campagne ${c.id} illisible`)(e); }
  }
  if (lus.length) {
    for (const o of rapprocher(await d.fiches(userId), lus)) {
      if (o.op === "creer") await d.creer(userId, o.salon, o.campagnes);
      else if (o.op === "relier") await d.majFiche(userId, o.id, { campagnes: o.campagnes });
      else if (o.op === "corriger") {
        // Un jour déjà passé ne se choisit plus.
        const jours = o.jours.filter((j) => j >= aujourdhui);
        if (jours.length) await d.changerJours(userId, o.id, jours);
      }
      else await d.majFiche(userId, o.id, { signal: o.signal });
    }
  }
  // Marquées en dernier : une fiche pas écrite se relit demain.
  for (const [id, empreinte] of aMarquer) await d.marquerLue(userId, id, empreinte);
}

export async function passageSalons(d: DepsPassage, userId: string): Promise<void> {
  if (await d.garde(userId)) return;
  const aujourdhui = d.aujourdhui();
  await lireCampagnes(d, userId).catch(dire("lecture des campagnes"));
  for (const f of await d.fiches(userId)) {
    const dernier = dernierJour(f);
    if (f.changement?.enCours) { await d.annuler(userId, f.id).catch(dire(`annulation du salon ${f.id}`)); continue; }
    if (f.statut === "propose" && f.jours.length && !f.suite && dernier >= aujourdhui) await d.preparer(userId, f).catch(dire(`suite du salon ${f.id}`));
    if (f.statut === "suivi" && aujourdhui > dernier && aujourdhui <= plusJours(dernier, JOURS_APRES)) await d.apres(userId, f).catch(dire(`après le salon ${f.id}`));
  }
}
