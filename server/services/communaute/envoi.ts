// Communauté (chantier 4) : envoi des réponses en attente et actions sur une réponse. Un envoi passe
// TOUJOURS par un compare-and-set de statut (→ envoi_en_cours) avant l'appel : deux passages ne
// peuvent pas envoyer deux fois, et une erreur après le CAS laisse « à vérifier », jamais réessayé.
import type { MessageCommunaute } from "@shared/schema";
import { IgErreur, ecritureIg } from "./instagram";
import { estNuit, finFenetre } from "./pur";
import type { CompteCommunaute } from "./releve";

export interface DepsEnvoi {
  enAttente(userId: string, maintenant: Date): Promise<MessageCommunaute[]>;
  privesATraiter(userId: string): Promise<MessageCommunaute[]>;
  message(userId: string, id: number): Promise<MessageCommunaute | null>;
  compte(userId: string, socialAccountId: number): Promise<CompteCommunaute | null>;
  /** Applique `patch` seulement si le statut actuel est l'un des `attendus` ; vrai si appliqué. */
  majSiStatut(id: number, attendus: string[], patch: Partial<MessageCommunaute>): Promise<boolean>;
  majMessage(id: number, patch: Partial<MessageCommunaute>): Promise<void>;
  repondreCommentaire(commentId: string, texte: string, token: string): Promise<{ id: string }>;
  envoyerMessagePrive(compteIgId: string, destinataireId: string, texte: string, token: string): Promise<{ id: string }>;
  supprimerCommentaire(commentId: string, token: string): Promise<void>;
  masquerCommentaire(commentId: string, masquer: boolean, token: string): Promise<void>;
  prolongerRodage(compteId: number, maintenant: Date): Promise<void>;
  now(): Date;
}

type Resultat<E extends string> = { ok: true } | { ok: false; erreur: E };

const fenetreFermee = (m: MessageCommunaute, maintenant: Date) => m.type === "message_prive" && finFenetre(m.recuLe) <= maintenant;

/** L'appel d'écriture vers Instagram (sous COMMUNAUTE_ENVOI_ESSAI=1 : aucun appel, id « essai »). */
function envoyer(deps: DepsEnvoi, compte: CompteCommunaute, m: MessageCommunaute, texte: string): Promise<{ id: string }> {
  return ecritureIg(
    () => m.type === "message_prive"
      ? deps.envoyerMessagePrive(compte.accountId, m.auteurId, texte, compte.accessToken)
      : deps.repondreCommentaire(m.externalId, texte, compte.accessToken),
    { id: "essai" },
  );
}

export async function passerEnvois(deps: DepsEnvoi, userId: string): Promise<{ envoyes: number; abandons: number }> {
  const maintenant = deps.now();
  if (estNuit(maintenant)) return { envoyes: 0, abandons: 0 };
  let envoyes = 0;
  let abandons = 0;
  for (const m of await deps.enAttente(userId, maintenant)) {
    if (!m.envoyerApres || m.envoyerApres > maintenant || !m.brouillon) continue;
    if (fenetreFermee(m, maintenant)) {
      if (await deps.majSiStatut(m.id, ["reponse_en_attente"], { statut: "a_toi", updatedAt: maintenant })) abandons++;
      continue;
    }
    const compte = await deps.compte(userId, m.socialAccountId);
    if (!compte) continue;
    if (!(await deps.majSiStatut(m.id, ["reponse_en_attente"], { statut: "envoi_en_cours", updatedAt: maintenant }))) continue;
    try {
      const r = await envoyer(deps, compte, m, m.brouillon);
      await deps.majMessage(m.id, { statut: "repondu_naya", texteEnvoye: m.brouillon, reponseExternalId: r.id });
      envoyes++;
    } catch (e) {
      const fenetre = e instanceof IgErreur && e.kind === "fenetre";
      console.log(`[communaute] envoi ${fenetre ? "hors fenêtre" : "incertain"} (message ${m.id}) : ${(e as Error).message}`);
      await deps.majMessage(m.id, { statut: fenetre ? "a_toi" : "a_verifier" });
      abandons++;
    }
  }
  return { envoyes, abandons };
}

export async function envoyerReponseManuelle(
  deps: DepsEnvoi, userId: string, messageId: number, texte: string,
): Promise<Resultat<"introuvable" | "deja_traite" | "fenetre_fermee" | "envoi">> {
  const m = await deps.message(userId, messageId);
  if (!m) return { ok: false, erreur: "introuvable" };
  const maintenant = deps.now();
  if (!["a_toi", "a_verifier", "fenetre_fermee"].includes(m.statut)) return { ok: false, erreur: "deja_traite" };
  if (fenetreFermee(m, maintenant)) return { ok: false, erreur: "fenetre_fermee" };
  const compte = await deps.compte(userId, m.socialAccountId);
  if (!compte) return { ok: false, erreur: "introuvable" };
  if (!(await deps.majSiStatut(m.id, ["a_toi", "a_verifier", "fenetre_fermee"], { statut: "envoi_en_cours", updatedAt: maintenant }))) {
    return { ok: false, erreur: "deja_traite" };
  }
  try {
    const r = await envoyer(deps, compte, m, texte);
    await deps.majMessage(m.id, { statut: "repondu_toi", texteEnvoye: texte, reponseExternalId: r.id });
    return { ok: true };
  } catch (e) {
    const fenetre = e instanceof IgErreur && e.kind === "fenetre";
    await deps.majMessage(m.id, { statut: fenetre ? "fenetre_fermee" : "a_verifier" });
    return { ok: false, erreur: fenetre ? "fenetre_fermee" : "envoi" };
  }
}

export async function annulerReponse(deps: DepsEnvoi, userId: string, id: number): Promise<Resultat<"introuvable" | "deja_traite">> {
  const m = await deps.message(userId, id);
  if (!m) return { ok: false, erreur: "introuvable" };
  const maintenant = deps.now();
  if (!(await deps.majSiStatut(m.id, ["reponse_en_attente"], { statut: "annule", updatedAt: maintenant }))) return { ok: false, erreur: "deja_traite" };
  await deps.prolongerRodage(m.socialAccountId, maintenant);
  return { ok: true };
}

export async function supprimerReponse(deps: DepsEnvoi, userId: string, id: number): Promise<Resultat<"introuvable" | "deja_traite" | "envoi">> {
  const m = await deps.message(userId, id);
  if (!m) return { ok: false, erreur: "introuvable" };
  if (m.type === "message_prive" || m.statut !== "repondu_naya" || !m.reponseExternalId) return { ok: false, erreur: "deja_traite" };
  const compte = await deps.compte(userId, m.socialAccountId);
  if (!compte) return { ok: false, erreur: "introuvable" };
  try {
    await ecritureIg(() => deps.supprimerCommentaire(m.reponseExternalId!, compte.accessToken), undefined);
  } catch (e) {
    console.log(`[communaute] suppression impossible (message ${m.id}) : ${(e as Error).message}`);
    return { ok: false, erreur: "envoi" };
  }
  const maintenant = deps.now();
  await deps.majMessage(m.id, { statut: "annule", updatedAt: maintenant });
  await deps.prolongerRodage(m.socialAccountId, maintenant);
  return { ok: true };
}

export async function reafficher(deps: DepsEnvoi, userId: string, id: number): Promise<Resultat<"introuvable" | "deja_traite" | "envoi">> {
  const m = await deps.message(userId, id);
  if (!m) return { ok: false, erreur: "introuvable" };
  if (m.statut !== "masque") return { ok: false, erreur: "deja_traite" };
  if (m.type !== "message_prive") {
    const compte = await deps.compte(userId, m.socialAccountId);
    if (!compte) return { ok: false, erreur: "introuvable" };
    try {
      await ecritureIg(() => deps.masquerCommentaire(m.externalId, false, compte.accessToken), undefined);
    } catch (e) {
      console.log(`[communaute] ré-affichage impossible (message ${m.id}) : ${(e as Error).message}`);
      return { ok: false, erreur: "envoi" };
    }
  }
  await deps.majMessage(m.id, { statut: "rien", updatedAt: deps.now() });
  return { ok: true };
}

export async function ignorer(deps: DepsEnvoi, userId: string, id: number): Promise<Resultat<"introuvable" | "deja_traite">> {
  const m = await deps.message(userId, id);
  if (!m) return { ok: false, erreur: "introuvable" };
  const ok = await deps.majSiStatut(m.id, ["a_toi", "a_verifier", "fenetre_fermee"], { statut: "ignore", updatedAt: deps.now() });
  return ok ? { ok: true } : { ok: false, erreur: "deja_traite" };
}

/** Messages privés « à toi » dont la fenêtre de 24 h est passée : à faire depuis l'app Instagram. */
export async function passerFenetres(deps: DepsEnvoi, userId: string): Promise<number> {
  const maintenant = deps.now();
  let n = 0;
  for (const m of await deps.privesATraiter(userId)) {
    if (fenetreFermee(m, maintenant) && (await deps.majSiStatut(m.id, ["a_toi"], { statut: "fenetre_fermee", updatedAt: maintenant }))) n++;
  }
  return n;
}
