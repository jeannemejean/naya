// Envoi à Metricool (spec 2026-12-21-metricool-envoi § 5) : dans le tour de suivi, les posts que
// Naya a envoyés. PUR. Ils sont retirés de la lecture (jamais pris pour des posts écrits hors de
// Naya), leur état Metricool revient sur le post Naya (publié, en erreur, disparu), et leur
// référence suit l'id Metricool quand une modification l'a changé (l'uuid, lui, reste).
import type { PostPlanifieMc } from "../client";

export const MESSAGE_DISPARU = "Il n'est plus dans Metricool : il ne partira pas.";
/** Au-delà, des « disparitions » en un seul tour font douter de la lecture (liste tronquée ?). */
const DISPARUS_MAX_PAR_TOUR = 3;

export interface EnvoyeNaya {
  id: number;
  /** `<id Metricool>:<réseau>`. */
  metricoolRef: string;
  /** Sans le préfixe « mc: ». */
  uuid: string | null;
  scheduledFor: string | null;
  postStatus: string | null;
  envoyeLe: string | null;
}

export interface TriEnvoyes {
  /** La lecture sans les posts de Naya : ce que le suivi traite comme avant. */
  externes: PostPlanifieMc[];
  publies: Array<{ id: number; le: string }>;
  erreurs: Array<{ id: number; message: string }>;
  references: Array<{ id: number; ref: string }>;
  disparus: number[];
  disparusSuspendus: number;
}

const reseauDe = (ref: string) => ref.slice(ref.lastIndexOf(":") + 1);
const instant = (iso: string | null) => (iso ? new Date(iso).getTime() : NaN);

export function trierEnvoyes(lus: PostPlanifieMc[], envoyes: EnvoyeNaya[], fenetre: { debut: Date; fin: Date }, luLe: Date): TriEnvoyes {
  const t: TriEnvoyes = { externes: [], publies: [], erreurs: [], references: [], disparus: [], disparusSuspendus: 0 };
  const parRef = new Map(envoyes.map((e) => [e.metricoolRef, e]));
  const parUuid = new Map(envoyes.filter((e) => e.uuid).map((e) => [`${e.uuid}:${reseauDe(e.metricoolRef)}`, e]));
  const vus = new Set<number>();
  for (const p of lus) {
    const ref = `${p.id}:${p.reseau}`;
    const e = parRef.get(ref) ?? (p.uuid ? parUuid.get(`${p.uuid}:${p.reseau}`) : undefined);
    if (!e) { t.externes.push(p); continue; }
    vus.add(e.id);
    // En cours d'envoi ou de mise à jour : l'envoi pose lui-même la référence et l'état.
    if (e.postStatus === "uploading") continue;
    if (e.metricoolRef !== ref) t.references.push({ id: e.id, ref });
    if (p.statut === "PUBLISHED") t.publies.push({ id: e.id, le: p.prevuLe });
    else if (p.statut === "ERROR" && e.postStatus !== "failed") {
      t.erreurs.push({ id: e.id, message: `Metricool n'a pas pu le publier${p.detail ? ` : ${p.detail}` : "."}` });
    }
  }
  const disparus = envoyes.filter((e) => {
    if (vus.has(e.id) || e.postStatus !== "pending") return false;
    // Envoyé après la lecture : il ne pouvait pas y être.
    if (!(instant(e.envoyeLe) < luLe.getTime())) return false;
    const quand = instant(e.scheduledFor);
    return quand >= fenetre.debut.getTime() && quand <= fenetre.fin.getTime();
  }).map((e) => e.id);
  if (disparus.length > DISPARUS_MAX_PAR_TOUR) t.disparusSuspendus = disparus.length;
  else t.disparus = disparus;
  return t;
}
