// Sur place : les marques vues, les notes, les photos. Après : un message par marque vue ET notée, à relire et
// à envoyer soi-même. Rien ne part d'ici.
import type { Brouillon, CanalSuite } from "@shared/suites";
import { dernierJour, momentDe, reunirNotes, type RoleSalon } from "@shared/salons";
import type { FicheSalon } from "./geste";

export interface Rencontre {
  id: number; leadId: number | null; nom: string; vue: boolean; notes: string; photos: number[];
  canal: CanalSuite | null; message: Brouillon | null; envoyeLe: Date | null;
}
export interface DepsRencontres {
  aujourdhui(): string;
  maintenant(): Date;
  fiche(userId: string, id: number): Promise<(FicheSalon & { notes?: string }) | undefined>;
  /** Le nom à afficher d'un prospect de l'utilisatrice, sinon undefined. */
  prospect(userId: string, leadId: number): Promise<{ nom: string } | undefined>;
  /** Le prospect des campagnes du salon qui porte ce nom, s'il y en a un seul (voir `memeNom`). */
  prospectNomme(userId: string, f: FicheSalon, nom: string): Promise<number | null>;
  rencontres(userId: string, salonId: number): Promise<Rencontre[]>;
  /** Par `id`, sinon par prospect (une seule rencontre par prospect et par salon), sinon nouvelle. */
  ecrire(userId: string, salonId: number, r: Partial<Rencontre>): Promise<number>;
  /** Faux : déjà notée envoyée (deux appuis). */
  marquerEnvoyee(userId: string, salonId: number, id: number, le: Date): Promise<boolean>;
  photosAElle(userId: string, ids: number[]): Promise<number[]>;
  /** Met sa séquence en pause si elle est en cours ; `reprendre` ne rend que cette pause-là. */
  suspendre(userId: string, leadId: number, raison: string): Promise<unknown>;
  reprendre(userId: string, leadId: number, raison: string): Promise<unknown>;
  noterFiche(userId: string, id: number, patch: { notes?: string; photos?: number[] }): Promise<unknown>;
  rediger(userId: string, f: FicheSalon, r: Rencontre): Promise<{ canal: CanalSuite | null; message: Brouillon }>;
  postsAEcrire(userId: string, salonId: number): Promise<{ id: number; role: RoleSalon }[]>;
  redigerPost(userId: string, id: number): Promise<unknown>;
  noterEnvoi(userId: string, r: Rencontre, m: Brouillon): Promise<unknown>;
}

type Refus = { ok: false; raison: "introuvable" | "invalide" };
const NOTES_MAX = 6000, PHOTOS_MAX = 30, MESSAGE_MAX = 8000;
export const raisonRencontre = (nom: string) => `Vous vous êtes vus à ${nom} : la séquence est en pause, la suite s'écrit avec ta note.`;

const texteCourt = (v: unknown, max: number) => (typeof v === "string" && v.length <= max ? v : null);
async function photosLues(d: DepsRencontres, userId: string, v: unknown): Promise<number[] | null> {
  if (!Array.isArray(v) || v.length > PHOTOS_MAX || !v.every((n) => Number.isInteger(n) && n > 0)) return null;
  const siennes = new Set(v.length ? await d.photosAElle(userId, v) : []);
  return Array.from(new Set(v as number[])).filter((id) => siennes.has(id));
}

const nomNu = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const memeNom = (a: string, b: string): boolean => !!nomNu(a) && nomNu(a) === nomNu(b);

/** Une marque vue (ou décochée). Un prospect par son id, une marque croisée par son nom. */
export async function voir(d: DepsRencontres, userId: string, salonId: number, o: { leadId?: unknown; nom?: unknown; vue?: unknown }): Promise<{ ok: true; id: number } | Refus> {
  const f = await d.fiche(userId, salonId);
  if (!f) return { ok: false, raison: "introuvable" };
  const vue = o.vue !== false;
  if (o.leadId == null) {
    const nom = texteCourt(o.nom, 200)?.trim();
    if (!nom) return { ok: false, raison: "invalide" };
    const connu = await d.prospectNomme(userId, f, nom);
    if (connu != null) return voir(d, userId, salonId, { leadId: connu, vue });
    const deja = (await d.rencontres(userId, salonId)).find((r) => memeNom(r.nom, nom));
    if (deja?.leadId != null) return voir(d, userId, salonId, { leadId: deja.leadId, vue });
    return { ok: true, id: await d.ecrire(userId, salonId, deja ? { id: deja.id, vue } : { nom, vue }) };
  }
  const leadId = Number(o.leadId);
  const p = Number.isInteger(leadId) && leadId > 0 ? await d.prospect(userId, leadId) : undefined;
  if (!p) return { ok: false, raison: "introuvable" };
  const id = await d.ecrire(userId, salonId, { leadId, nom: p.nom, vue });
  // Vous vous êtes parlé : une relance automatique « je ne vous ai pas eue » n'a plus de sens.
  if (vue) await d.suspendre(userId, leadId, raisonRencontre(f.nom)); else await d.reprendre(userId, leadId, raisonRencontre(f.nom));
  return { ok: true, id };
}

export async function modifierRencontre(d: DepsRencontres, userId: string, salonId: number, id: number, o: { vue?: unknown; notes?: unknown; de?: unknown; photos?: unknown; message?: unknown }): Promise<{ ok: true } | Refus> {
  const r = (await d.fiche(userId, salonId)) && (await d.rencontres(userId, salonId)).find((x) => x.id === id);
  if (!r) return { ok: false, raison: "introuvable" };
  const patch: Partial<Rencontre> = {};
  if (o.notes !== undefined) {
    const notes = texteCourt(o.notes, NOTES_MAX);
    if (notes === null) return { ok: false, raison: "invalide" };
    patch.notes = typeof o.de === "string" ? reunirNotes(o.de, notes, r.notes) : notes;
    // Le message déjà écrit ne disait pas ça : Naya le reprend, sauf s'il est corrigé de sa main ou parti.
    if (patch.notes.trim() !== r.notes.trim() && r.message && !r.message.main && !r.envoyeLe) patch.message = null;
  }
  if (o.photos !== undefined) {
    const photos = await photosLues(d, userId, o.photos);
    if (!photos) return { ok: false, raison: "invalide" };
    patch.photos = photos;
  }
  if (o.message !== undefined) {
    const m = o.message as any, texte = texteCourt(m?.texte, MESSAGE_MAX);
    if (!texte?.trim()) return { ok: false, raison: "invalide" };
    patch.message = { sujet: texteCourt(m.sujet, 300) || null, texte, main: true };
  }
  if (o.vue !== undefined) {
    if (typeof o.vue !== "boolean") return { ok: false, raison: "invalide" };
    if (r.leadId == null) patch.vue = o.vue;
    else { const v = await voir(d, userId, salonId, { leadId: r.leadId, vue: o.vue }); if (!v.ok) return v; }
  }
  if (Object.keys(patch).length) await d.ecrire(userId, salonId, { id, ...patch });
  return { ok: true };
}

export async function noterSalon(d: DepsRencontres, userId: string, salonId: number, o: { notes?: unknown; de?: unknown; photos?: unknown }): Promise<{ ok: true } | Refus> {
  const f = await d.fiche(userId, salonId);
  if (!f) return { ok: false, raison: "introuvable" };
  const patch: { notes?: string; photos?: number[] } = {};
  if (o.notes !== undefined) {
    const notes = texteCourt(o.notes, NOTES_MAX);
    if (notes === null) return { ok: false, raison: "invalide" };
    patch.notes = typeof o.de === "string" ? reunirNotes(o.de, notes, f.notes ?? "") : notes;
  }
  if (o.photos !== undefined) {
    const photos = await photosLues(d, userId, o.photos);
    if (!photos) return { ok: false, raison: "invalide" };
    patch.photos = photos;
  }
  if (Object.keys(patch).length) await d.noterFiche(userId, salonId, patch);
  return { ok: true };
}

const messageDu = (r: Rencontre) => r.vue && !!r.notes.trim() && !r.message && !r.envoyeLe;

/** Ce que Naya peut écrire maintenant : `messages` seulement une fois le salon fini. */
export function aEcrire(f: FicheSalon, aujourdhui: string, rencontres: Rencontre[], posts: { id: number; role: RoleSalon }[]): { messages: Rencontre[]; posts: number[] } {
  const moment = momentDe(f, aujourdhui);
  if (moment !== "jour" && moment !== "apres") return { messages: [], posts: [] };
  const fini = aujourdhui > dernierJour(f);
  return { messages: fini ? rencontres.filter(messageDu) : [], posts: posts.filter((p) => p.role === "jour" || (fini && p.role === "apres")).map((p) => p.id) };
}

const enCours = new Set<string>();
/** Écrit les messages puis les posts qui ont de quoi s'écrire. Un échec n'arrête pas les autres ; il se reprend au passage suivant. */
export async function apresSalon(d: DepsRencontres, userId: string, salonId: number): Promise<void> {
  const cle = `${userId}|${salonId}`;
  if (enCours.has(cle)) return;
  enCours.add(cle);
  try {
    const f = await d.fiche(userId, salonId);
    if (!f) return;
    const [rencontres, posts] = await Promise.all([d.rencontres(userId, salonId), d.postsAEcrire(userId, salonId)]);
    const a = aEcrire(f, d.aujourdhui(), rencontres, posts);
    for (const r of a.messages) {
      try {
        const m = await d.rediger(userId, f, r);
        // Corrigé ou écrit entre-temps : son texte gagne.
        const actuel = (await d.rencontres(userId, salonId)).find((x) => x.id === r.id);
        if (actuel && messageDu(actuel)) await d.ecrire(userId, salonId, { id: r.id, canal: m.canal, message: m.message });
      } catch (e: any) { console.error(`[salons] message de la rencontre ${r.id} : ${String(e?.message ?? e).slice(0, 160)}`); }
    }
    for (const id of a.posts) await d.redigerPost(userId, id).catch((e: any) => console.error(`[salons] post ${id} : ${String(e?.message ?? e).slice(0, 160)}`));
  } finally { enCours.delete(cle); }
}

/** « Je l'ai envoyé » : noté dans la discussion du prospect, une seule fois. */
export async function envoyee(d: DepsRencontres, userId: string, salonId: number, id: number): Promise<{ ok: true } | Refus> {
  const r = (await d.fiche(userId, salonId)) && (await d.rencontres(userId, salonId)).find((x) => x.id === id);
  if (!r) return { ok: false, raison: "introuvable" };
  if (r.envoyeLe) return { ok: true };
  if (!r.message) return { ok: false, raison: "invalide" };
  // Marqué d'abord : deux appuis à la fois ne laissent qu'une trace dans la discussion.
  if (!(await d.marquerEnvoyee(userId, salonId, id, d.maintenant()))) return { ok: true };
  try { if (r.leadId != null) await d.noterEnvoi(userId, r, r.message); }
  catch (e) { await d.ecrire(userId, salonId, { id, envoyeLe: null }); throw e; }
  return { ok: true };
}
