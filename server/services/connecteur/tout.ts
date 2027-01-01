// Connecteur Naya, élargi (9 déc. 2026) : depuis Claude ou ChatGPT, tout ce que Naya sait faire.
// - demanderANaya : la demande passe par l'assistant de Naya (mêmes outils que l'app : tâches,
//   notes, rappels, rangement ; les gestes lourds restent des propositions à valider).
// - fichiers : un lien de dépôt (page Naya) pour qui n'a pas le fichier sous la main, ou un
//   envoi direct (URL présignée + jeton signé) pour Claude Code / Codex, puis confirmation.
import { createHmac } from "node:crypto";
import { limiteOctets, typeAccepte } from "@shared/livrables";
import { egal } from "./oauth";
import type { SourceEchange } from "./outils";

type Kind = "media" | "fichier";

export interface DepsTout {
  /** Un tour de l'assistant de Naya (même chemin que le chat de l'app). */
  /** `depuis` : l'IA d'où vient la demande (Claude, ChatGPT…), passée au contexte, pas au message. */
  demander(userId: string, message: string, depuis: string): Promise<{ statut: number; corps: any }>;
  projets(userId: string): Promise<{ id: number; nom: string }[]>;
  tache(userId: string, id: number): Promise<{ id: number; titre: string; projectId: number | null } | null>;
  preparerEnvoi(userId: string, kind: Kind, nom: string, type: string): Promise<{ uploadUrl: string; url: string }>;
  objetPresent(kind: Kind, url: string): Promise<boolean>;
  livrableExiste(userId: string, url: string): Promise<boolean>;
  creerLivrable(l: {
    userId: string; taskId: number | null; taskTitle: string | null; projectId: number | null; kind: Kind;
    content: string | null; url: string; fileName: string; mimeType: string; size: number;
  }): Promise<{ id: number }>;
  secret(): string;
  base(): string;
}

const LIBELLES: Record<SourceEchange, string> = { claude: "Claude", claude_code: "Claude Code", chatgpt: "ChatGPT", codex: "Codex", autre: "une autre IA" };
export const MESSAGE_MAX = 4000;
const DUREE_ENVOI_MS = 3600_000; // l'URL présignée vit 1 h

export async function demanderANaya(deps: DepsTout, userId: string, a: { message: string; source: SourceEchange }): Promise<string> {
  const message = (a.message ?? "").trim().slice(0, MESSAGE_MAX);
  if (!message) return "Demande vide : rien n'est transmis à Naya.";
  // Le message part tel quel : un préfixe empêchait de reconnaître un simple « oui » (validation).
  const r = await deps.demander(userId, message, LIBELLES[a.source] ?? LIBELLES.autre);
  if (r.statut === 429) return "Naya a atteint sa limite d'IA du mois : rien n'est fait.";
  if (r.statut !== 200 || !r.corps) return "Naya n'a pas pu traiter la demande : rien n'est fait. Réessaie, ou fais-le dans l'app.";
  const c = r.corps;
  const faites: string[] = (c.faites ?? []).map((f: any) => `- ${f.resume}`);
  const props: string[] = (c.propositions ?? []).map((p: any) => `- ${p.resume}`);
  return [
    `Réponse de Naya : ${c.message ?? ""}`.trim(),
    faites.length ? `Fait dans Naya (annulable 24 h depuis l'app) :\n${faites.join("\n")}` : null,
    props.length ? `En attente de son accord (bouton Valider dans Naya, ou si elle te dit oui, renvoie « oui » avec naya_demander) :\n${props.join("\n")}` : null,
  ].filter(Boolean).join("\n\n");
}

const sansAccents = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

type Cible = { taskId: number | null; taskTitle: string | null; projectId: number | null } | { erreur: string };

async function cible(deps: DepsTout, userId: string, a: { tacheId?: number; projet?: string }): Promise<Cible> {
  if (a.tacheId != null) {
    const t = await deps.tache(userId, a.tacheId);
    if (!t) return { erreur: `Tâche #${a.tacheId} introuvable : demande à Naya (naya_demander) de la retrouver.` };
    return { taskId: t.id, taskTitle: t.titre, projectId: t.projectId };
  }
  if (a.projet && a.projet.trim()) {
    const l = await deps.projets(userId);
    const q = sansAccents(a.projet);
    const p = l.find((x) => sansAccents(x.nom) === q) ?? l.find((x) => sansAccents(x.nom).includes(q) || q.includes(sansAccents(x.nom)));
    if (!p) return { erreur: `Projet « ${a.projet} » introuvable. Ses projets : ${l.map((x) => x.nom).join(", ")}.` };
    return { taskId: null, taskTitle: null, projectId: p.id };
  }
  return { taskId: null, taskTitle: null, projectId: null };
}

export async function lienDepot(deps: DepsTout, userId: string, a: { tacheId?: number; projet?: string; note?: string }): Promise<string> {
  const c = await cible(deps, userId, a);
  if ("erreur" in c) return c.erreur;
  const q = new URLSearchParams();
  if (c.taskId != null) q.set("tache", String(c.taskId));
  else if (c.projectId != null) q.set("projet", String(c.projectId));
  const note = (a.note ?? "").trim().slice(0, 300);
  if (note) q.set("note", note);
  return `Donne-lui ce lien : elle y dépose ses fichiers (vidéos, images, PDF…), connectée à Naya.\n${deps.base()}/deposer?${q.toString()}`;
}

// ── Envoi direct (Claude Code, Codex) ──────────────────────────────────────────────────
export interface Charge { u: string; k: Kind; url: string; n: string; m: string; s: number; t: number | null; tt: string | null; p: number | null; d: string | null; e: number }

const signer = (secret: string, corps: string) => createHmac("sha256", `connecteur-fichier:${secret}`).update(corps).digest("base64url");

export async function envoyerFichier(
  deps: DepsTout, userId: string,
  a: { nomFichier: string; typeMime: string; taille: number; tacheId?: number; projet?: string; note?: string },
  maintenant: Date,
): Promise<string> {
  const type = (a.typeMime ?? "").trim().toLowerCase();
  const kind: Kind | null = typeAccepte("media", type) ? "media" : typeAccepte("fichier", type) ? "fichier" : null;
  if (!kind) return `Type « ${type} » non accepté : images, vidéos, PDF, Word, Excel, PowerPoint, texte ou CSV.`;
  if (!(a.taille > 0) || a.taille > limiteOctets(kind, type)) {
    return `Fichier trop lourd : ${Math.round(limiteOctets(kind, type) / 1024 / 1024)} Mo au plus pour ce type.`;
  }
  const nom = (a.nomFichier ?? "").trim().slice(0, 200) || "fichier";
  const c = await cible(deps, userId, a);
  if ("erreur" in c) return c.erreur;
  const envoi = await deps.preparerEnvoi(userId, kind, nom, type);
  const charge: Charge = {
    u: userId, k: kind, url: envoi.url, n: nom, m: type, s: Math.round(a.taille),
    t: c.taskId, tt: c.taskTitle, p: c.projectId, d: (a.note ?? "").trim().slice(0, 2000) || null, e: maintenant.getTime() + DUREE_ENVOI_MS,
  };
  const corps = Buffer.from(JSON.stringify(charge)).toString("base64url");
  const jeton = `${corps}.${signer(deps.secret(), corps)}`;
  return [
    "1. Envoie le fichier (dans l'heure) :",
    `curl -sS -X PUT -H "Content-Type: ${type}" --upload-file "<chemin du fichier>" "${envoi.uploadUrl}"`,
    "2. Puis appelle naya_confirmer_fichier avec ce jeton.",
    `jeton : ${jeton}`,
  ].join("\n");
}

/** Le fichier que ce jeton désigne, ou pourquoi il ne vaut rien. */
export function lireJeton(secret: string, userId: string, jeton: string, maintenant: Date): Charge | { erreur: string } {
  const invalide = { erreur: "Jeton invalide : rien n'est rangé." };
  const [corps, sig] = String(jeton ?? "").trim().split(".");
  if (!corps || !sig || !egal(signer(secret, corps), sig)) return invalide;
  let c: Charge;
  try { c = JSON.parse(Buffer.from(corps, "base64url").toString("utf8")); } catch { return invalide; }
  if (c.u !== userId) return invalide;
  return maintenant.getTime() > c.e ? { erreur: "Jeton expiré : refais naya_envoyer_fichier." } : c;
}

export async function confirmerFichier(deps: DepsTout, userId: string, a: { jeton: string }, maintenant: Date): Promise<string> {
  const c = lireJeton(deps.secret(), userId, a.jeton, maintenant);
  if ("erreur" in c) return c.erreur;
  if (await deps.livrableExiste(userId, c.url)) return "Ce fichier est déjà rangé dans Naya.";
  if (!(await deps.objetPresent(c.k, c.url))) return "Fichier pas encore reçu : vérifie que l'envoi (curl) a réussi, puis réessaie.";
  await deps.creerLivrable({
    userId, taskId: c.t, taskTitle: c.tt, projectId: c.p, kind: c.k, content: c.d, url: c.url, fileName: c.n, mimeType: c.m, size: c.s,
  });
  const ou = c.tt ? `sur la tâche « ${c.tt} »` : c.p != null ? "dans son projet" : "dans ses livrables";
  return `« ${c.n} » est rangé dans Naya ${ou}${c.k === "media" ? " et dans sa médiathèque" : ""}.`;
}
