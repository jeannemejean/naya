/**
 * Cerveau, lot 2 (spec 2026-12-08) : la « couche prospection » qu'un objectif propose par-dessus
 * son plan validé — campagnes (rattachées, nouvelles, pistes) et dates de leurs vagues. PUR.
 */
import { raisonCourte } from "../campagne/budget/pieces";
import { normaliserLangue, normaliserMarche } from "./prospection-contenu";

export const PREPARATION_JOURS = 7;
export const VALIDATION_JOURS = 2;
export const VOLUME_DEFAUT = 15;

export type VaguePrevue = { date: string; nombre: number };
export type OrigineCouche = "existante" | "nouvelle" | "piste";
export type CampagneCouche = {
  cle: string;
  origine: OrigineCouche;
  prospectionCampaignId: number | null;
  nom: string; cible: string | null; offre: string | null; angle: string | null;
  marche: string | null; langue: "fr" | "en" | null;
  raison: string;
  vagues: VaguePrevue[];
};
export type Couche = { proposeeLe: string; campagnes: CampagneCouche[] };

const JOUR = 86400000;
export const plusJours = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * JOUR).toISOString().slice(0, 10);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const texte = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const ouNull = (v: unknown) => texte(v) || null;
const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Lundi de la semaine ISO d'une date (clé « une vague par semaine »). */
export function lundiIso(iso: string): string {
  const j = (new Date(iso + "T12:00:00Z").getUTCDay() + 6) % 7;
  return plusJours(iso, -j);
}

/** Premier jour travaillé ≥ iso (au plus 14 jours plus loin), sinon null. */
export function jourTravailleSuivant(iso: string, ouvre: (iso: string) => boolean): string | null {
  for (let i = 0; i < 14; i++) { const d = plusJours(iso, i); if (ouvre(d)) return d; }
  return null;
}

export function normaliserCouche(brut: unknown, ctx: {
  aujourdhui: string; echeance: string; joursTravailles: (iso: string) => boolean;
  campagnesExistantes: { id: number; nom: string }[]; volume: { min: number; max: number } | null;
}): Couche {
  const liste: unknown[] = brut && typeof brut === "object" && Array.isArray((brut as any).campagnes) ? (brut as any).campagnes : [];
  const existantes = new Set(ctx.campagnesExistantes.map((c) => c.id));
  const premier = plusJours(ctx.aujourdhui, PREPARATION_JOURS);
  const vues = new Set<string>();
  const campagnes: CampagneCouche[] = [];
  for (const b of liste) {
    if (!b || typeof b !== "object") continue;
    const o = b as Record<string, unknown>;
    const origine = (["existante", "nouvelle", "piste"] as const).find((x) => x === o.origine);
    const nom = texte(o.nom);
    const raison = raisonCourte(o.raison);
    if (!origine || !nom || !raison) continue;
    let id: number | null = null;
    if (origine === "existante") {
      id = Number(o.prospectionCampaignId);
      if (!Number.isInteger(id) || !existantes.has(id)) continue;
    }
    const cle = origine === "existante" ? `c${id}` : slug(texte(o.cle)) || slug(nom);
    if (!cle || vues.has(cle)) continue;
    vues.add(cle);
    const semaines = new Set<string>();
    const vagues: VaguePrevue[] = [];
    if (origine !== "piste" && Array.isArray(o.vagues)) {
      for (const v of o.vagues as any[]) {
        const brute = texte(v?.date);
        if (!ISO.test(brute) || brute < premier) continue;
        const date = jourTravailleSuivant(brute, ctx.joursTravailles);
        if (!date || date > ctx.echeance) continue;
        const semaine = lundiIso(date);
        if (semaines.has(semaine)) continue;
        semaines.add(semaine);
        const n = Math.round(Number(v?.nombre));
        const nombre = ctx.volume
          ? Math.min(ctx.volume.max, Math.max(ctx.volume.min, Number.isFinite(n) ? n : ctx.volume.min))
          : VOLUME_DEFAUT;
        vagues.push({ date, nombre });
      }
      vagues.sort((a, b) => a.date.localeCompare(b.date));
    }
    campagnes.push({
      cle, origine, prospectionCampaignId: id, nom,
      cible: ouNull(o.cible), offre: ouNull(o.offre), angle: ouNull(o.angle),
      marche: normaliserMarche(o.marche), langue: normaliserLangue(o.langue), raison, vagues,
    });
  }
  return { proposeeLe: ctx.aujourdhui, campagnes };
}
