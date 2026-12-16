// Communauté (chantier 4) : relevé d'un compte Instagram. Lit d'abord tout (commentaires des posts
// des 30 derniers jours, messages privés si accordés), puis insère chaque message une seule fois,
// le trie (IA bornée par les règles pures) et lui donne un statut. Au premier relevé : 7 jours
// d'historique et AUCUNE réponse automatique ; le rodage commence.
import type { InsertMessageCommunaute, MessageCommunaute, ReglageCommunaute } from "@shared/schema";
import { messagesPriveesActifs } from "../social-oauth";
import {
  IgErreur, ecritureIg, type CommentaireIg, type MediaIg, type MessagePriveIg,
} from "./instagram";
import * as igReel from "./instagram";
import {
  RODAGE_JOURS, bornerCategorie, enRodage, envoyerApres, jourParis, peutRepondreSeule, reponseAutoSure,
} from "./pur";
import type { ContexteTri, ItemTri, SortieTri } from "./tri-ia";

export const PERM_COMMENTAIRES = "instagram_business_manage_comments";
export const PERM_MESSAGES = "instagram_business_manage_messages";
const J = 24 * 3600_000;
const H = 3600_000;
const USAGE_MAX = 80;
const JOURS_PREMIER_RELEVE = 7;
const JOURS_MEDIAS = 30;

export interface CompteCommunaute {
  id: number; userId: string; projectId: number | null; accountId: string; accountName: string; accessToken: string; permissions: string[];
  /** Noms sous lesquels le compte signe (page LinkedIn : son nom affiché) : jamais répondus. */
  nomsPropres?: string[];
}

export interface DepsReleve {
  ig: {
    mediasRecents(compteIgId: string, depuis: Date, token: string): Promise<MediaIg[]>;
    commentairesDe(mediaId: string, token: string): Promise<CommentaireIg[]>;
    conversationsDepuis(depuis: Date, token: string): Promise<{ id: string; misAJour: string }[]>;
    messagesDe(conversationId: string, token: string): Promise<MessagePriveIg[]>;
    masquerCommentaire(commentId: string, masquer: boolean, token: string): Promise<void>;
    usageRecent(): number;
    remettreUsage(): void;
  };
  trier(userId: string, projectId: number | null, contexte: ContexteTri, lot: ItemTri[]): Promise<Map<string, SortieTri>>;
  /** Le réglage du compte (créé avec le projet du compte s'il n'existe pas). */
  reglage(compte: CompteCommunaute): Promise<ReglageCommunaute>;
  majReglage(compteId: number, patch: Partial<ReglageCommunaute>): Promise<void>;
  /** Insère en ignorant les doublons (compte, externalId) ; rend seulement les lignes nouvelles. */
  inserer(lignes: InsertMessageCommunaute[]): Promise<MessageCommunaute[]>;
  majMessage(id: number, patch: Partial<MessageCommunaute>): Promise<void>;
  /** Réponses encore en attente pour ces messages (id externe) → « répondu par toi » : elle a répondu dans l'app. */
  marquerRepondus(compteId: number, externalIds: string[]): Promise<void>;
  /** Les messages encore à traiter (« à toi », « à vérifier », fenêtre fermée) auxquels elle a répondu dans l'app. */
  marquerTraites(compteId: number, externalIds: string[]): Promise<void>;
  /** Ce qui est parti depuis Naya pour ce compte : une réponse de Naya n'est pas une réponse dans l'app. */
  envoyesDepuisNaya(compteId: number): Promise<{ ids: Set<string>; textes: Set<string> }>;
  /** Messages restés « nouveau » (relevé interrompu après l'insertion) : triés de nouveau. */
  restesNouveaux(compteId: number): Promise<MessageCommunaute[]>;
  /** Un message de cet auteur existe déjà en base pour ce compte, hors `saufIds`. */
  auteurConnu(compteId: number, auteurId: string, saufIds: number[]): Promise<boolean>;
  /** Le texte d'un message déjà en base (contexte d'une réponse). */
  texteDe(compteId: number, externalId: string): Promise<string | null>;
  contexteTri(compte: CompteCommunaute, projectId: number | null): Promise<ContexteTri>;
  idsEtHandlesPropres(userId: string): Promise<{ ids: Set<string>; handles: Set<string> }>;
  handlesProspects(userId: string): Promise<Set<string>>;
  reponsesAutoDuJour(compteId: number, jour: string): Promise<number>;
  /** id du média Instagram publié → id du contenu Naya. */
  postsNaya(userId: string): Promise<Map<string, number>>;
  /** Source de lecture propre au compte (Metricool) ; null ou absent : lecture Instagram directe. */
  sourcePour?(compte: CompteCommunaute): Promise<SourceReleve | null>;
  now(): Date;
}

/** Une source qui lit à la place de l'API Instagram directe, avec ce qu'elle sait faire. */
export type SourceReleve = DepsReleve["ig"] & {
  capacites: { commentaires: boolean; messages: boolean; masquer: boolean };
  /** Identifiant du compte tel que la source le rend (page LinkedIn : urn:li:organization:…), connu après une lecture. */
  selfId?: () => string | null;
};

class Report extends Error {}

type Lu = {
  ligne: InsertMessageCommunaute;
  legende: string | null;
  /** Messages précédents du même fil (conversation privée ou commentaire parent). */
  fil: { auteurId: string; texte: string; recuLe: string; id: string }[];
};

/**
 * PURE. Les commentaires d'un fil auxquels une réponse du compte répond : ceux des personnes qu'elle
 * nomme ; sinon tout le fil s'il n'a qu'une interlocutrice ; sinon le commentaire de départ. Dans le
 * doute, une question reste à traiter.
 */
function commentairesVises(reponse: CommentaireIg, fil: CommentaireIg[]): string[] {
  const texte = reponse.texte.toLowerCase();
  // Un nom LinkedIn (« Prénom Nom ») se cite tel quel, un identifiant Instagram avec son @.
  const cite = (h: string) => !!h && texte.includes(/\s/.test(h) ? h.toLowerCase() : `@${h.toLowerCase()}`);
  const nommes = fil.filter((c) => cite(c.auteurHandle));
  const vises = nommes.length ? nommes
    : new Set(fil.map((c) => c.auteurId)).size === 1 ? fil
    : fil.filter((c) => c.id === reponse.parentId);
  return vises.map((c) => c.id);
}

export async function releverCompte(deps: DepsReleve, compte: CompteCommunaute): Promise<{ nouveaux: number; reportes: boolean }> {
  const source = deps.sourcePour ? await deps.sourcePour(compte) : null;
  const ig = source ?? deps.ig;
  const commentairesOk = source ? source.capacites.commentaires : compte.permissions.includes(PERM_COMMENTAIRES);
  const messagesOk = source ? source.capacites.messages : messagesPriveesActifs() && compte.permissions.includes(PERM_MESSAGES);
  const peutMasquer = source ? source.capacites.masquer : true;
  if (!commentairesOk && !messagesOk) return { nouveaux: 0, reportes: false };

  const maintenant = deps.now();
  const reglage = await deps.reglage(compte);
  const premierReleve = reglage.premierReleveLe == null;
  const projectId = reglage.projectId ?? compte.projectId ?? null;
  const depuisDe = (curseur: Date | null) =>
    premierReleve || !curseur ? new Date(maintenant.getTime() - JOURS_PREMIER_RELEVE * J) : new Date(curseur.getTime() - H);
  const propres = await deps.idsEtHandlesPropres(compte.userId);
  const nomsPropres = new Set((compte.nomsPropres ?? []).map((n) => n.toLowerCase()));
  const estPropre = (id: string, handle: string) =>
    id === compte.accountId || (source?.selfId?.() != null && (id === source.selfId() || handle === source.selfId())) || propres.ids.has(id) || propres.handles.has(handle.toLowerCase()) || nomsPropres.has(handle.toLowerCase());

  // 1. Lecture complète, avant toute écriture en base.
  const lus: Lu[] = [];
  // Réponses propres aux commentaires (« parentId@date ») et fils privés lus : pour « déjà répondu ».
  const repondus = new Set<string>();
  const conversations = new Map<string, MessagePriveIg[]>();
  const filsCommentaires: CommentaireIg[][] = [];
  const surveiller = () => { if (ig.usageRecent() >= USAGE_MAX) throw new Report("usage"); };
  ig.remettreUsage();
  try {
    if (commentairesOk) {
      const depuis = depuisDe(reglage.curseurCommentaires);
      const posts = await deps.postsNaya(compte.userId);
      const medias = await ig.mediasRecents(compte.accountId, new Date(maintenant.getTime() - JOURS_MEDIAS * J), compte.accessToken);
      surveiller();
      for (const media of medias) {
        const commentaires = await ig.commentairesDe(media.id, compte.accessToken);
        surveiller();
        filsCommentaires.push(commentaires);
        const parId = new Map(commentaires.map((c) => [c.id, c]));
        for (const c of commentaires) {
          if (new Date(c.recuLe) < depuis) continue;
          const parent = c.parentId ? parId.get(c.parentId) : undefined;
          const fil = parent
            ? [parent, ...commentaires.filter((r) => r.parentId === c.parentId && r.recuLe < c.recuLe)]
            : [];
          lus.push({
            legende: media.caption,
            fil: fil.map((x) => ({ auteurId: x.auteurId, texte: x.texte, recuLe: x.recuLe, id: x.id })),
            ligne: {
              userId: compte.userId, projectId, socialAccountId: compte.id,
              type: c.parentId ? "reponse_commentaire" : "commentaire",
              externalId: c.id, parentExternalId: c.parentId, mediaExternalId: media.id, contentId: posts.get(media.id) ?? null,
              auteurId: c.auteurId, auteurHandle: c.auteurHandle, texte: c.texte, recuLe: new Date(c.recuLe),
            },
          });
        }
        for (const c of commentaires) if (estPropre(c.auteurId, c.auteurHandle) && c.parentId) repondus.add(`${c.parentId}@${new Date(c.recuLe).toISOString()}`);
      }
    }
    if (messagesOk) {
      const depuis = depuisDe(reglage.curseurMessages);
      const convs = await ig.conversationsDepuis(depuis, compte.accessToken);
      surveiller();
      for (const conv of convs) {
        const messages = (await ig.messagesDe(conv.id, compte.accessToken)).sort((a, b) => a.recuLe.localeCompare(b.recuLe));
        surveiller();
        messages.forEach((m, i) => {
          if (new Date(m.recuLe) < depuis) return;
          lus.push({
            legende: null,
            fil: messages.slice(Math.max(0, i - 5), i).map((x) => ({ auteurId: x.auteurId, texte: x.texte, recuLe: x.recuLe, id: x.id })),
            ligne: {
              userId: compte.userId, projectId, socialAccountId: compte.id, type: "message_prive",
              externalId: m.id, conversationId: conv.id,
              auteurId: m.auteurId, auteurHandle: m.auteurHandle, auteurNom: m.auteurNom, texte: m.texte, recuLe: new Date(m.recuLe),
            },
          });
        });
        conversations.set(conv.id, messages);
      }
    }
  } catch (e) {
    if (e instanceof Report || (e instanceof IgErreur && e.kind === "limite")) {
      console.log(`[communaute] relevé reporté (${compte.accountName}) : limite Instagram`);
      return { nouveaux: 0, reportes: true };
    }
    if (e instanceof IgErreur && e.kind === "permission") {
      console.log(`[communaute] relevé arrêté (${compte.accountName}) : permission refusée — ${e.message}`);
      return { nouveaux: 0, reportes: false };
    }
    throw e;
  }

  // 2. Ce que le compte a déjà répondu dans l'app : les réponses de Naya encore en attente n'iront pas.
  const repondusDansLApp = new Set(Array.from(repondus).map((r) => r.split("@")[0]));
  for (const fil of Array.from(conversations.values())) {
    const dernierPropre = fil.map((x) => estPropre(x.auteurId, x.auteurHandle)).lastIndexOf(true);
    for (const x of fil.slice(0, Math.max(0, dernierPropre))) repondusDansLApp.add(x.id);
  }
  if (repondusDansLApp.size) await deps.marquerRepondus(compte.id, Array.from(repondusDansLApp));
  //    Et un message « à toi » auquel elle a répondu elle-même n'est plus à traiter (sinon sa tâche
  //    restait ouverte, et le brouillon prêt à partir une deuxième fois).
  if (repondusDansLApp.size) {
    const naya = await deps.envoyesDepuisNaya(compte.id);
    const deSaMain = (x: { id: string; auteurId: string; auteurHandle: string; texte: string }) =>
      estPropre(x.auteurId, x.auteurHandle) && !naya.ids.has(x.id) && !naya.textes.has(x.texte.trim());
    const traites = new Set<string>();
    for (const commentaires of filsCommentaires) {
      for (const r of commentaires.filter((c) => c.parentId && deSaMain(c))) {
        const fil = commentaires.filter((c) => (c.id === r.parentId || c.parentId === r.parentId)
          && c.recuLe < r.recuLe && !estPropre(c.auteurId, c.auteurHandle));
        commentairesVises(r, fil).forEach((id) => traites.add(id));
      }
    }
    for (const fil of Array.from(conversations.values())) {
      const dernier = fil.map(deSaMain).lastIndexOf(true);
      for (const x of fil.slice(0, Math.max(0, dernier))) traites.add(x.id);
    }
    if (traites.size) await deps.marquerTraites(compte.id, Array.from(traites));
  }

  // 3. Insertion (une fois par message) puis tri des nouveaux et de ceux qu'un relevé interrompu a laissés.
  const restes = await deps.restesNouveaux(compte.id);
  const inseres = await deps.inserer(lus.map((l) => l.ligne));
  const ids = new Set(inseres.map((m) => m.id));
  const nouveaux = [...inseres, ...restes.filter((m) => !ids.has(m.id))].sort((a, b) => a.recuLe.getTime() - b.recuLe.getTime());
  const luPar = new Map(lus.map((l) => [l.ligne.externalId, l]));
  const aTrier: MessageCommunaute[] = [];
  for (const m of nouveaux) {
    if (estPropre(m.auteurId, m.auteurHandle)) await deps.majMessage(m.id, { categorie: "rien", statut: "rien", updatedAt: maintenant });
    else aTrier.push(m);
  }

  if (aTrier.length) {
    const items: ItemTri[] = [];
    for (const m of aTrier) {
      const lu = luPar.get(m.externalId);
      let fil = (lu?.fil ?? []).map((x) => x.texte);
      if (!fil.length && m.parentExternalId) {
        const parent = await deps.texteDe(compte.id, m.parentExternalId);
        if (parent) fil = [parent];
      }
      items.push({ ref: String(m.id), type: m.type, texte: m.texte, auteurHandle: m.auteurHandle, legendePost: lu?.legende ?? null, filPrecedent: fil });
    }
    const contexte = await deps.contexteTri(compte, projectId);
    const tri = await deps.trier(compte.userId, projectId, contexte, items);
    const prospects = await deps.handlesProspects(compte.userId);
    const ctx = { idsPropres: new Set([...Array.from(propres.ids), compte.accountId, ...(source?.selfId?.() ? [source.selfId()!] : [])]), handlesPropres: new Set([...Array.from(propres.handles), ...Array.from(nomsPropres)]), handlesProspects: prospects };
    const jour = jourParis(maintenant);
    let autoDuJour = await deps.reponsesAutoDuJour(compte.id, jour);
    const rodage = enRodage(reglage.rodageJusqua, maintenant);
    const nouveauxIds = nouveaux.map((n) => n.id);

    for (const m of aTrier) {
      const ia = tri.get(String(m.id))!;
      let nouvelleConversation = false;
      let dejaRepondu = false;
      if (m.type === "message_prive") {
        const fil = conversations.get(m.conversationId ?? "") ?? [];
        const i = fil.findIndex((x) => x.id === m.externalId);
        const avant = i >= 0 ? fil.slice(0, i) : [];
        nouvelleConversation = !avant.some((x) => x.auteurId === m.auteurId) && !(await deps.auteurConnu(compte.id, m.auteurId, nouveauxIds));
        dejaRepondu = i >= 0 && fil.slice(i + 1).some((x) => estPropre(x.auteurId, x.auteurHandle));
      } else {
        const cle = m.type === "commentaire" ? m.externalId : m.parentExternalId;
        dejaRepondu = Array.from(repondus).some((r) => {
          const [parent, quand] = r.split("@");
          return parent === cle && quand > m.recuLe.toISOString();
        });
      }
      const borne = bornerCategorie(ia, { texte: m.texte, auteurId: m.auteurId, auteurHandle: m.auteurHandle, type: m.type, nouvelleConversation }, ctx);
      const base: Partial<MessageCommunaute> = {
        categorie: borne.categorie, motif: ia.motif, raison: ia.raison, prospect: borne.prospect, important: borne.important, updatedAt: maintenant,
      };
      const brouillon = ia.reponse || null;
      const ancienPremier = premierReleve && maintenant.getTime() - m.recuLe.getTime() > JOURS_PREMIER_RELEVE * J;

      if (borne.categorie === "spam") {
        if (!peutMasquer) {
          // Source sans masquage (Metricool) : le spam est seulement mis de côté (visible dans « Tout »).
          await deps.majMessage(m.id, { ...base, statut: "rien" });
        } else if (m.type === "message_prive") {
          await deps.majMessage(m.id, { ...base, statut: "masque" });
        } else {
          try {
            await ecritureIg(() => ig.masquerCommentaire(m.externalId, true, compte.accessToken), undefined);
            await deps.majMessage(m.id, { ...base, statut: "masque" });
          } catch (e) {
            console.log(`[communaute] masquage impossible (${m.externalId}) : ${(e as Error).message}`);
            await deps.majMessage(m.id, { ...base, statut: "a_toi", brouillon: null });
          }
        }
      } else if (borne.categorie === "rien") {
        await deps.majMessage(m.id, { ...base, statut: "rien" });
      } else if (dejaRepondu) {
        await deps.majMessage(m.id, { ...base, statut: "repondu_toi" });
      } else if (borne.categorie === "a_toi") {
        await deps.majMessage(m.id, { ...base, statut: ancienPremier ? "rien" : "a_toi", brouillon });
      } else {
        const verdict = peutRepondreSeule({
          recuLe: m.recuLe, maintenant,
          reglage: { repondSeule: reglage.repondSeule, pauseJusqua: reglage.pauseJusqua, projectId, premierReleve },
          reponsesAutoDuJour: autoDuJour, dejaRepondu,
        });
        if (verdict.ok && brouillon && reponseAutoSure(brouillon)) {
          autoDuJour++;
          await deps.majMessage(m.id, { ...base, statut: "reponse_en_attente", brouillon, envoyerApres: envoyerApres(maintenant, rodage) });
        } else if (!verdict.ok && ["ancien", "premier_releve", "deja"].includes(verdict.raison)) {
          await deps.majMessage(m.id, { ...base, statut: "rien", brouillon });
        } else {
          await deps.majMessage(m.id, { ...base, statut: "a_toi", brouillon });
        }
      }
    }
  }

  // 4. Curseurs avancés après succès ; au premier relevé, le rodage commence.
  const patch: Partial<ReglageCommunaute> = { updatedAt: maintenant };
  if (commentairesOk) patch.curseurCommentaires = maintenant;
  if (messagesOk) patch.curseurMessages = maintenant;
  if (premierReleve) {
    patch.premierReleveLe = maintenant;
    patch.rodageJusqua = new Date(maintenant.getTime() + RODAGE_JOURS * J);
  }
  await deps.majReglage(compte.id, patch);
  return { nouveaux: inseres.length, reportes: false };
}

/** Les fonctions Instagram réelles, branchées sur le jeton de chaque appel. */
export const igDuReleve: DepsReleve["ig"] = {
  mediasRecents: (id, depuis, token) => igReel.mediasRecents(id, depuis, token),
  commentairesDe: (id, token) => igReel.commentairesDe(id, token),
  conversationsDepuis: (depuis, token) => igReel.conversationsDepuis(depuis, token),
  messagesDe: (id, token) => igReel.messagesDe(id, token),
  masquerCommentaire: (id, masquer, token) => igReel.masquerCommentaire(id, masquer, token),
  usageRecent: igReel.usageRecent,
  remettreUsage: igReel.remettreUsage,
};
