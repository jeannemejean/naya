/**
 * Chantier C (spec 2026-12-08-engagement-prospection) : chaque jour, Naya relève qui a réagi
 * (like, commentaire, abonnement) sur le LinkedIn de l'utilisatrice, sur la page LinkedIn de
 * l'entreprise liée et sur son Instagram (commentaires), garde les personnes de la cible, prépare
 * leurs messages, et pose une fois par semaine la revue où l'utilisatrice choisit qui part.
 * Rien n'est envoyé ici : un prospect préparé reste non validé jusqu'à la revue.
 */
import type { PostSource } from "../relais/metricool";
import { isLinkedInRestrictionSignal } from "../prospection-linkedin-guard";
import { lundiIso } from "../cerveau/couche";
import { lireFormesEtIdees, lireTri, promptFormes, promptTri, type Forme } from "./ia";
import type { IdentiteIg } from "./instagram";
import {
  AUDITS_MAX_SEMAINE, FENETRE_JOURS, aExpirer, ajouterLead, campagnesPermises, cleDePersonne, cleReaction, cleUrl, exclusion, leadConnu, lienAPoser,
  normaliserNom, parleDuPost, reactionNeuve, revueDue, surUnPost,
  type Contexte,
} from "./regles";
import { BudgetEpuise, ErreurUnipile, SIGNAL_RESTRICTION, type PersonneLi, type PostLi } from "./unipile";

const JOUR = 86400000;

export interface LecteurLi {
  lectures: number;
  moi(): Promise<string>;
  posts(providerId: string, depuis: Date): Promise<PostLi[]>;
  socialIdDe(urn: string): Promise<string | null>;
  reactions(socialId: string): Promise<PersonneLi[]>;
  commentaires(socialId: string): Promise<PersonneLi[]>;
  abonnes(): Promise<PersonneLi[]>;
}

export type CampagneTri = { id: number; nom: string; cible: string; audience: string | null };
export type PostConnu = { forme: Forme; idee: string };
export type CommentaireIg = { handle: string; postCle: string; texteDuPost: string };

/** Une personne relevée, telle qu'elle est notée dans engagement_personnes. */
export interface Personne {
  cle: string; nom: string; titre: string | null; profilUrl: string | null;
  linkedinProviderId: string | null; instagramHandle: string | null;
  reseau: "linkedin" | "instagram"; compte: "perso" | "page" | "instagram"; reaction: "like" | "commentaire" | "abonne";
  postCle: string | null; postForme: string | null; postIdee: string | null;
  relationDirecte: boolean; entreprise: boolean; marque?: string | null;
  /** Instagram : la recherche « qui est derrière » a déjà compté dans le plafond de la semaine. */
  identifie?: boolean;
}
export type Note = Partial<Personne> & { cle: string; statut: string; raison?: string | null; campagneId?: number | null; leadId?: number | null; enrichiLe?: Date | null;
  /** Même réaction que celle déjà notée : la date du signal (updatedAt) ne bouge pas. */
  memeReaction?: boolean };

export interface DepsEngagement {
  actif(userId: string): boolean;
  aujourdhui(maintenant: Date): string;
  ouvre(userId: string): Promise<(iso: string) => boolean>;
  paires(userId: string): Promise<{ personnel: number; entreprise: number }[]>;
  /** null : pas de compte LinkedIn branché, ou compte en pause pour restriction. */
  lecteur(userId: string): Promise<LecteurLi | null>;
  postsEntreprise(userId: string, entreprise: number, depuis: Date, maintenant: Date): Promise<PostSource[]>;
  commentairesIg(userId: string, entreprise: number, depuis: Date): Promise<CommentaireIg[]>;
  postsConnus(userId: string, cles: string[]): Promise<Map<string, PostConnu>>;
  classer(userId: string, projectId: number, prompt: string): Promise<string>;
  enregistrerPosts(userId: string, posts: { cle: string; compte: string; socialId: string | null; texte: string; forme: Forme; idee: string; publieLe: string | null }[]): Promise<void>;
  abonnesConnus(userId: string): Promise<Set<string>>;
  ajouterAbonnes(userId: string, providerIds: string[]): Promise<void>;
  contexte(userId: string): Promise<Omit<Contexte, "monProviderId">>;
  campagnes(userId: string, entreprise: number): Promise<CampagneTri[]>;
  trier(userId: string, entreprise: number, prompt: string): Promise<string>;
  identifierIg(userId: string, handle: string): Promise<IdentiteIg | null>;
  noter(userId: string, projectId: number, note: Note): Promise<void>;
  /** Rattache une ligne à la fiche de son prospect, sans toucher à sa date. */
  lier?(userId: string, cle: string, patch: { leadId: number; statut?: string; raison?: string }): Promise<void>;
  /** Retient des réactions de prospects connus (cleReaction) : demain, elles ne seront plus neuves. */
  retenirReactions?(userId: string, cles: string[]): Promise<void>;
  enrichisDepuis(userId: string, lundi: string): Promise<number>;
  creerLead(userId: string, data: Record<string, unknown>): Promise<{ id: number }>;
  /** Analyse complète et messages ; false si le prospect n'est pas gardé (écarté, sans message). */
  enrichir(userId: string, campagneId: number, leadId: number, idee: string | null): Promise<boolean>;
  /** valide : validé ailleurs (page de campagne) ; vivant : le prospect existe et n'est pas archivé. */
  enAttente(userId: string): Promise<{ cle: string; leadId: number | null; createdAt: string; valide: boolean; vivant: boolean }[]>;
  marquer(userId: string, cle: string, statut: string): Promise<void>;
  /** Vie privée : efface nom, titre et lien des personnes non retenues notées avant `avant`. */
  purgerNoms?(userId: string, avant: Date): Promise<number>;
  archiverLead(userId: string, leadId: number): Promise<void>;
  revueCetteSemaine(userId: string, lundi: string): Promise<boolean>;
  /**
   * Réserve le passage du jour, une fois pour toutes (atomique : deux déclenchements le même jour
   * n'en font qu'un). « deja » : déjà passé ; « premier » : jamais passé ; « suite » sinon.
   */
  reserverJour(userId: string, aujourdhui: string): Promise<"deja" | "premier" | "suite">;
  creerRevue(userId: string, aujourdhui: string, lundi: string, n: number): Promise<void>;
  restriction(userId: string, erreur: string): Promise<void>;
}

export type Bilan = { vues: number; retenues: number; enrichies: number; expirees: number; revue: boolean };

const RANG_REACTION: Record<Personne["reaction"], number> = { commentaire: 0, like: 1, abonne: 2 };

/** Une seule fiche par personne : on garde la réaction sur un post qui fait parler, puis la plus engagée. */
function fusionner(liste: Personne[]): Personne[] {
  const parCle = new Map<string, Personne>();
  const meilleure = (a: Personne, b: Personne) => {
    const pa = parleDuPost(a.postForme) ? 0 : 1, pb = parleDuPost(b.postForme) ? 0 : 1;
    if (pa !== pb) return pa < pb ? a : b;
    return RANG_REACTION[a.reaction] <= RANG_REACTION[b.reaction] ? a : b;
  };
  for (const p of liste) {
    const deja = parCle.get(p.cle);
    parCle.set(p.cle, deja ? meilleure(deja, p) : p);
  }
  return [...parCle.values()];
}

const deLinkedIn = (p: PersonneLi, compte: "perso" | "page", reaction: Personne["reaction"], post: { cle: string; forme: string | null; idee: string | null } | null): Personne => ({
  cle: cleDePersonne({ linkedinProviderId: p.providerId })!, nom: p.nom, titre: p.titre, profilUrl: p.profilUrl,
  linkedinProviderId: p.providerId, instagramHandle: null, reseau: "linkedin", compte, reaction,
  postCle: post?.cle ?? null, postForme: post?.forme ?? null, postIdee: post?.idee ?? null,
  relationDirecte: p.relationDirecte, entreprise: p.entreprise,
});

export const CONSERVATION_NOMS_JOURS = 90;

export async function engagementDuJour(userId: string, maintenant: Date, deps: DepsEngagement): Promise<Bilan> {
  const bilan: Bilan = { vues: 0, retenues: 0, enrichies: 0, expirees: 0, revue: false };
  if (!deps.actif(userId)) return bilan;
  const aujourdhui = deps.aujourdhui(maintenant);
  const jour = await deps.reserverJour(userId, aujourdhui);
  if (jour === "deja") return bilan;
  const lundi = lundiIso(aujourdhui);
  const depuis = new Date(maintenant.getTime() - FENETRE_JOURS * JOUR);
  // 0. Vie privée : les personnes non retenues ne gardent pas leur nom au-delà de 90 jours (la clé reste, pour ne pas les revoir).
  if (deps.purgerNoms) await deps.purgerNoms(userId, new Date(maintenant.getTime() - CONSERVATION_NOMS_JOURS * JOUR)).catch(() => 0);

  // 1. Expiration : 21 jours dans la liste sans réponse, retirée sans bruit.
  for (const e of await deps.enAttente(userId)) {
    if (!aExpirer(e.createdAt, aujourdhui)) continue;
    // Validée depuis la page de la campagne : elle est partie, on ne la cache surtout pas.
    if (e.valide) { await deps.marquer(userId, e.cle, "retenu"); continue; }
    await deps.marquer(userId, e.cle, "expire");
    if (e.leadId != null && e.vivant) await deps.archiverLead(userId, e.leadId);
    bilan.expirees++;
  }

  const paires = await deps.paires(userId);
  const lecteur = paires.length ? await deps.lecteur(userId) : null;
  let lectureOuverte = lecteur !== null;
  let monProviderId: string | null = null;
  const abonnesConnus = await deps.abonnesConnus(userId);
  const premierPassage = jour === "premier";
  let enrichis = await deps.enrichisDepuis(userId, lundi);

  /**
   * Une lecture LinkedIn. Un vrai signal de restriction (ou un refus sur une lecture du compte
   * lui-même) met le compte en pause et ferme le relevé ; un refus sur UN post (post retiré,
   * invisible pour ce compte) saute ce post ; une requête refusée (400) saute cette lecture-là, les
   * autres n'ont rien à voir avec elle ; un 429, un budget épuisé ou une panne ferment le
   * relevé du jour sans rien mettre en pause.
   */
  const lire = async <T>(quoi: string, f: () => Promise<T>, duCompte = false): Promise<T | null> => {
    if (!lectureOuverte || !lecteur) return null;
    try {
      return await f();
    } catch (e) {
      if (e instanceof BudgetEpuise) { lectureOuverte = false; return null; }
      const corps = e instanceof ErreurUnipile ? JSON.stringify(e.body ?? "") : String((e as any)?.message ?? e);
      const statut = e instanceof ErreurUnipile ? e.status : 0;
      if (SIGNAL_RESTRICTION.test(corps) || (duCompte && (statut === 401 || statut === 403) && isLinkedInRestrictionSignal(`${statut}`))) {
        lectureOuverte = false;
        await deps.restriction(userId, `${statut} ${corps}`.slice(0, 300)).catch(() => {});
        return null;
      }
      if (!duCompte && (statut === 403 || statut === 404)) {
        console.error("[engagement] post illisible, ignoré", userId, statut);
        return null;
      }
      if (statut === 400) {
        console.error(`[engagement] lecture « ${quoi} » refusée, ignorée`, userId, corps.slice(0, 300));
        return null;
      }
      lectureOuverte = false;
      console.error(`[engagement] lecture LinkedIn arrêtée (${quoi})`, userId, statut || corps.slice(0, 120));
      return null;
    }
  };

  let abonnesLus = false;
  for (const [i, { personnel, entreprise }] of paires.entries()) {
    const releve: Personne[] = [];

    // 2. Les posts récents : les siens (Unipile) et ceux de l'entreprise (Metricool → URN).
    if (i === 0) {
      monProviderId = await lire("identité", () => lecteur!.moi(), true);
      // Sans savoir qui elle est, Naya pourrait la proposer elle-même : on ne lit rien d'autre.
      if (!monProviderId) lectureOuverte = false;
    }
    const mesPosts = monProviderId ? (await lire("posts", () => lecteur!.posts(monProviderId!, depuis))) ?? [] : [];
    const postsEnt = (await deps.postsEntreprise(userId, entreprise, depuis, maintenant).catch(() => [] as PostSource[])).filter((p) => p.linkedinUrn);
    const commentairesIg = await deps.commentairesIg(userId, entreprise, depuis).catch(() => [] as CommentaireIg[]);

    const aClasser = [
      ...mesPosts.map((p) => ({ cle: `li:${p.socialId}`, compte: "perso", socialId: p.socialId, texte: p.texte, publieLe: p.publieLe })),
      // Une URN ugcPost est déjà le social_id qu'attend Unipile (vérifié le 8 déc.).
      ...postsEnt.map((p) => ({ cle: p.cle, compte: "page", socialId: p.linkedinUrn as string, texte: p.texte, publieLe: p.publieLe })),
      ...commentairesIg.map((c) => ({ cle: c.postCle, compte: "instagram", socialId: null, texte: c.texteDuPost, publieLe: null })),
    ];
    const connus = await deps.postsConnus(userId, aClasser.map((p) => p.cle));
    const nouveaux = aClasser.filter((p, k) => !connus.has(p.cle) && aClasser.findIndex((x) => x.cle === p.cle) === k);
    if (nouveaux.length) {
      const lus = lireFormesEtIdees(await deps.classer(userId, entreprise, promptFormes(nouveaux)).catch(() => ""));
      const parCle = new Map(lus.map((x) => [x.cle, x]));
      const aEnregistrer = nouveaux.map((p) => ({ ...p, forme: parCle.get(p.cle)?.forme ?? ("autre" as Forme), idee: parCle.get(p.cle)?.idee ?? "" }));
      for (const p of aEnregistrer) connus.set(p.cle, { forme: p.forme, idee: p.idee });
      await deps.enregistrerPosts(userId, aEnregistrer);
    }
    const infoPost = (cle: string) => ({ cle, forme: connus.get(cle)?.forme ?? null, idee: connus.get(cle)?.idee || null });

    // 3. Abonnés (une fois par jour, compte de l'utilisatrice), puis réactions et commentaires.
    if (!abonnesLus) {
      abonnesLus = true;
      const abonnes = await lire("abonnés", () => lecteur!.abonnes(), true);
      if (abonnes) {
        const neufs = abonnes.filter((a) => !abonnesConnus.has(a.providerId));
        if (neufs.length) await deps.ajouterAbonnes(userId, neufs.map((a) => a.providerId));
        // Aucun abonné encore connu : c'est la première liste lue, une photo, pas des nouveaux venus.
        if (abonnesConnus.size > 0 || premierPassage) for (const a of neufs) releve.push(deLinkedIn(a, "perso", "abonne", null));
      }
    }
    const postsLi = [
      ...mesPosts.map((p) => ({ cle: `li:${p.socialId}`, socialId: p.socialId, compte: "perso" as const })),
      ...postsEnt.map((p) => ({ cle: p.cle, socialId: p.linkedinUrn as string, compte: "page" as const })),
    ];
    for (const p of postsLi) {
      const reactions = await lire("réactions", () => lecteur!.reactions(p.socialId));
      for (const r of reactions ?? []) releve.push(deLinkedIn(r, p.compte, "like", infoPost(p.cle)));
      const coms = await lire("commentaires", () => lecteur!.commentaires(p.socialId));
      for (const c of coms ?? []) releve.push(deLinkedIn(c, p.compte, "commentaire", infoPost(p.cle)));
    }
    for (const c of commentairesIg) {
      const post = infoPost(c.postCle);
      const cle = cleDePersonne({ instagramHandle: c.handle });
      if (!cle) continue;
      releve.push({
        cle, nom: `@${c.handle.replace(/^@/, "")}`, titre: null, profilUrl: null, linkedinProviderId: null, instagramHandle: c.handle.replace(/^@/, ""),
        reseau: "instagram", compte: "instagram", reaction: "commentaire", postCle: post.cle, postForme: post.forme, postIdee: post.idee,
        relationDirecte: false, entreprise: false,
      });
    }

    const personnes = fusionner(releve);
    bilan.vues += personnes.length;
    const ctx: Contexte = { ...(await deps.contexte(userId)), monProviderId };
    const reactionsVues = ctx.reactionsVues ?? new Set<string>();
    const toutesDe = (cle: string) => releve.filter((r) => r.cle === cle);
    const noter = (note: Note) => {
      const avant = ctx.vues?.get(note.cle);
      const memeReaction = !!avant && avant.reaction === note.reaction && avant.postCle === note.postCle;
      return deps.noter(userId, entreprise, { ...note, memeReaction });
    };
    const retenir = async (cle: string) => {
      const neuves = surUnPost(toutesDe(cle)).map((r) => cleReaction(cle, r)).filter((c) => !reactionsVues.has(c));
      if (neuves.length) await deps.retenirReactions?.(userId, [...new Set(neuves)]);
    };
    const enRevue = new Set([...(ctx.vues?.values() ?? [])].filter((v) => v.statut === "en_attente").map((v) => v.leadId));
    /**
     * Un prospect connu a réagi : sa ligne porte l'id de sa fiche, et ne change que pour une réaction
     * jamais vue. Ni tri, ni analyse, ni nouveau prospect. En attente de revue, rien ne bouge (son
     * message parle du post noté) : ce qu'il fait entre-temps remontera après la revue.
     */
    const suivreProspect = async (p: Personne, leadId: number, plus: Partial<Note> = {}) => {
      const avant = ctx.vues?.get(p.cle);
      const aRevoir = enRevue.has(leadId) || avant?.statut === "en_attente";
      const neuve = aRevoir ? null : reactionNeuve(p.cle, toutesDe(p.cle), avant, reactionsVues);
      const lien = { raison: "deja_prospect", leadId, ...plus };
      const identite = !avant || p.identifie; // sinon la ligne garde le nom déjà retrouvé
      if (neuve) {
        const { reaction, compte, postCle, postForme, postIdee } = neuve;
        await noter({ ...(identite ? p : { cle: p.cle }), reaction, compte, postCle, postForme, postIdee, statut: "prospect", ...lien });
      } else if (identite) {
        await noter({ ...p, statut: aRevoir || p.reaction === "abonne" ? "hors_cible" : "prospect", ...lien });
      } else if (!aRevoir) {
        const patch = lienAPoser(avant, leadId);
        if (patch) await deps.lier?.(userId, p.cle, patch);
      }
      if (!aRevoir) await retenir(p.cle);
    };

    // 4. Premier passage : on prend la photo, personne n'est proposé.
    if (premierPassage) {
      for (const p of personnes) {
        if (ctx.dejaVues.has(p.cle)) continue;
        const leadId = leadConnu(p, ctx);
        await noter({ ...p, statut: "ancien", leadId });
        if (leadId != null) await retenir(p.cle);
      }
      continue;
    }

    // 5. Prospects connus, puis exclusions.
    const restants: Personne[] = [];
    for (const p of personnes) {
      const connu = leadConnu(p, ctx);
      if (connu != null) { await suivreProspect(p, connu); continue; }
      const ex = exclusion(p, ctx);
      if (ex === "deja_vue" || ex === "ecartee") continue;
      if (ex) { await noter({ ...p, statut: "hors_cible", raison: ex }); continue; }
      restants.push(p);
    }

    // 6. Instagram : qui est derrière, dans la limite de la semaine (appels payants). Sans campagne
    //    pour les relations non directes, personne d'Instagram ne peut partir : aucun appel payé.
    const campagnes = await deps.campagnes(userId, entreprise);
    const igUtile = campagnesPermises(false, campagnes).length > 0;
    const prets: Personne[] = [];
    let identifiables = Math.max(0, AUDITS_MAX_SEMAINE - enrichis);
    for (const p of restants) {
      if (p.reseau !== "instagram") { prets.push(p); continue; }
      if (!igUtile) continue; // pas notée : reconsidérée quand une campagne existera
      if (identifiables <= 0 || enrichis >= AUDITS_MAX_SEMAINE) { await noter({ ...p, statut: "vu" }); continue; }
      identifiables--;
      enrichis++; // recherche payante : elle compte dans les 20 de la semaine (enrichiLe)
      const id = await deps.identifierIg(userId, p.instagramHandle ?? "").catch(() => null);
      if (!id) { await noter({ ...p, statut: "introuvable", enrichiLe: maintenant }); continue; }
      const ident: Personne = { ...p, nom: id.nom, titre: id.titre, profilUrl: id.linkedinUrl, marque: id.marque, identifie: true };
      const connu = leadConnu(ident, ctx);
      if (connu != null) { await suivreProspect(ident, connu, { enrichiLe: maintenant }); continue; }
      const ex = exclusion(ident, ctx);
      if (ex && ex !== "deja_vue") { await noter({ ...ident, statut: "hors_cible", raison: ex, enrichiLe: maintenant }); continue; }
      prets.push(ident);
    }

    // 7. Premier tri, par audience : relations directes d'un côté, les autres de l'autre.
    const retenus: { p: Personne; campagneId: number; rang: number; raison: string }[] = [];
    for (const directes of [false, true]) {
      const groupe = prets.filter((p) => p.relationDirecte === directes);
      if (!groupe.length) continue;
      const permises = campagnesPermises(directes, campagnes);
      if (!permises.length) {
        // Pas notée : sans campagne pour son audience aujourd'hui, elle sera reconsidérée quand il y en aura une.
        continue;
      }
      const brut = await deps.trier(userId, entreprise, promptTri(
        groupe.map((p) => ({ cle: p.cle, nom: p.nom, titre: p.titre, entreprise: p.marque ?? null })),
        permises.map((c) => ({ id: c.id, nom: c.nom, cible: c.cible })),
      )).catch(() => "");
      const verdicts = new Map(lireTri(brut, new Set(groupe.map((p) => p.cle)), new Set(permises.map((c) => c.id))).map((v) => [v.cle, v]));
      if (verdicts.size === 0) continue; // tri indisponible : on réessaiera demain, rien n'est noté
      for (const p of groupe) {
        const v = verdicts.get(p.cle);
        if (!v || !v.dedans || v.campagneId == null) { await noter({ ...p, statut: "hors_cible", raison: v?.raison || "hors_cible" }); continue; }
        retenus.push({ p, campagneId: v.campagneId, rang: v.rang, raison: v.raison });
      }
    }

    // 8. Analyse complète et messages, dans le plafond de la semaine.
    retenus.sort((a, b) => a.rang - b.rang);
    bilan.retenues += retenus.length;
    for (const r of retenus) {
      const { p } = r;
      // La même personne vue sur deux réseaux (Instagram identifiée, puis LinkedIn) : un seul prospect.
      if (exclusion({ ...p, cle: `${p.cle}#neuf` }, ctx) === "deja_prospect") {
        await noter({ ...p, statut: "hors_cible", raison: "deja_prospect", leadId: leadConnu(p, ctx) });
        continue;
      }
      if (!p.identifie && enrichis >= AUDITS_MAX_SEMAINE) { await noter({ ...p, statut: "vu", raison: r.raison }); continue; }
      const identite = {
        name: p.nom, linkedinUrl: p.profilUrl, linkedinProviderId: p.linkedinProviderId,
        instagramUrl: p.instagramHandle ? `https://instagram.com/${p.instagramHandle}` : null, profileUrl: p.profilUrl,
      };
      const lead = await deps.creerLead(userId, {
        userId, projectId: entreprise, prospectionCampaignId: r.campagneId,
        ...identite, role: p.titre, company: p.marque ?? null,
        platform: p.reseau, status: "discovered", stage: "identified", tags: ["engagement"],
      });
      for (const k of [`li:${p.linkedinProviderId}`, cleUrl(p.profilUrl), normaliserNom(p.nom).includes(" ") ? `nom:${normaliserNom(p.nom)}` : null]) {
        if (k && !k.endsWith(":null")) ctx.clesLeads.add(k);
      }
      if (!p.identifie) enrichis++;
      bilan.enrichies++;
      const idee = parleDuPost(p.postForme) && p.postIdee ? p.postIdee : null;
      let garde = false;
      try {
        garde = await deps.enrichir(userId, r.campagneId, lead.id, idee);
      } catch (e: any) {
        console.error("[engagement] enrichissement", userId, lead.id, e?.message || e);
        await deps.archiverLead(userId, lead.id);
        await noter({ ...p, statut: "vu", raison: r.raison });
        enrichis = AUDITS_MAX_SEMAINE; // quota ou panne : plus d'enrichissement aujourd'hui
        continue;
      }
      if (!garde) {
        await deps.archiverLead(userId, lead.id);
        await noter({ ...p, statut: "hors_cible", raison: "analyse_complete", leadId: lead.id, campagneId: r.campagneId, enrichiLe: maintenant });
        continue;
      }
      await noter({ ...p, statut: "en_attente", raison: r.raison, leadId: lead.id, campagneId: r.campagneId, enrichiLe: maintenant });
      await retenir(p.cle);
      if (ctx.leads) ajouterLead(ctx.leads, { id: lead.id, ...identite, archivedAt: null, tags: null });
    }
  }

  // 9. La revue de la semaine.
  const attente = (await deps.enAttente(userId)).filter((e) => e.vivant && !e.valide).length;
  const ouvre = await deps.ouvre(userId);
  if (revueDue(aujourdhui, ouvre, await deps.revueCetteSemaine(userId, lundi), attente)) {
    await deps.creerRevue(userId, aujourdhui, lundi, attente);
    bilan.revue = true;
  }
  return bilan;
}
