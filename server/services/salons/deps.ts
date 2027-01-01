// Le suivi des salons, branché : base, posts de l'atelier, planning, séquences, IA.
import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { content, leads, leadSequenceState, outreachMessages, projectLinks, prospectionCampaigns } from "@shared/schema";
import { etatPost, TYPE_ATELIER, TYPE_VALIDATION } from "@shared/atelier";
import { estExterne } from "@shared/posts-externes";
import { dernierJour, phraseJours, plusJours, premierJour, type VuePostSalon, type VueSalon } from "@shared/salons";
import type { LigneNaya } from "@shared/accueil";
import type { CanalSuite } from "@shared/suites";
import { salonDuJour, estJourDeVacances } from "@shared/vacances";
import { db } from "../../db";
import { storage } from "../../storage";
import { parisTodayString, parisWallClockToInstant } from "../../utils/timezone";
import { DAY_ABBRS, parseWorkDays, placerTachesProductionPosts } from "../campagne/placement";
import { passageUnique } from "../passage-unique";
import { gardeDepense } from "../routines/garde";
import { lireGarde } from "../sequence-distinct";
import { archiverTache, creerTache, modifierTache } from "../taches/ecrire-tache";
import { lignesSalons } from "./dire";
import { annuler, changerJours, joursTenus, type DepsGeste, type FicheSalon } from "./geste";
import { SCHEMA_LECTURE } from "./lecture";
import { matiereDuSalon } from "./matiere";
import type { DepsPassage } from "./passage";
import { choisirComptes, preparerSuite, SCHEMA_COMPTE, type CompteLu, type DepsPreparer } from "./preparer";
import { apresSalon, memeNom, type DepsRencontres, type Rencontre } from "./rencontres";
import { raisonSalon } from "./retenue";
import { creerFiche, ecrireRencontre, lireFiche, lireFiches, lireRencontres, ecrireSuite, majFiche, marquerEnvoyee, mediasDe, roleLu } from "./stockage";
import { assemblerVue, quiReste, type FicheComplete, type ProspectDuSalon } from "./vue";
import { salonsAussi, voisinsDe, type PostRelie } from "./voisins";

const aujourdhui = () => parisTodayString(new Date());
const nuit = (jour: string) => new Date(`${jour}T00:00:00Z`);
const jourHeure = async (d: Date | string) => (await import("../atelier/validation")).jourHeureParis(new Date(d));

async function estTravaille(userId: string): Promise<(iso: string) => boolean> {
  const [prefs, dispos] = await Promise.all([storage.getUserPreferences(userId), storage.getDayAvailabilityRange(userId, aujourdhui(), "9999-12-31")]);
  const jours = parseWorkDays((prefs as any)?.workDays);
  const fermes = new Set(dispos.filter((j) => j.dayType === "off").map((j) => j.date));
  return (iso) => jours.has(DAY_ABBRS[nuit(iso).getUTCDay()]) && !fermes.has(iso);
}

// ── Posts ────────────────────────────────────────────────────────────────────

/** Validé, il redevient « à relire » : la même fonction que l'atelier (tâche « Publier » et Metricool compris). */
async function devalider(userId: string, id: number): Promise<string | void> {
  const post = await storage.getContentById(id, userId);
  if (!post || etatPost(post as any) !== "valide") return;
  const [{ devaliderPost }, { depsValidation }, { journaliser }] = await Promise.all([import("../atelier/validation"), import("../atelier/deps"), import("../gestion-posts/historique")]);
  const r = await devaliderPost(depsValidation, userId, id);
  if (r.statut !== "brouillon") throw new Error(`dévalidation impossible (${r.statut})`);
  await journaliser(userId, id, "devalide", { par: "salon" });
  return r.message;
}
const majPost = (userId: string, id: number, patch: Partial<typeof content.$inferInsert>) =>
  db.update(content).set({ ...patch, updatedAt: new Date() }).where(and(eq(content.id, id), eq(content.userId, userId)));

export const depsGeste: DepsGeste = {
  maintenant: () => new Date(),
  aujourdhui,
  estTravaille,
  fiche: lireFiche,
  majFiche,
  async creerPost(userId, salonId, l) {
    const p = await storage.createContent({
      userId, projectId: l.projetId, campaignId: null, origine: "salon", salonId, salonRole: l.role, title: l.titre, body: l.idee, platform: l.reseau, postFormat: l.format,
      contentType: "post", pillar: "salon", goal: "visibility", contentStatus: "idea", status: "draft", autoPost: false, publishedAt: null,
      langue: l.langue, scheduledFor: parisWallClockToInstant(l.jour, l.heure),
    } as any);
    return p.id;
  },
  async lierPost(userId, id, salonId, role) {
    const p = await storage.getContentById(id, userId);
    if (!p) return false;
    // Un texte déjà là est le sien : marqué brouillon, Naya ne le réécrit jamais comme une idée.
    const sien = (p.body ?? "").trim() && etatPost(p as any) === "brouillon" && p.contentStatus !== "draft";
    await majPost(userId, id, { salonId, salonRole: role, ...(sien ? { contentStatus: "draft" } : {}) });
    return true;
  },
  async delierPost(userId, id) {
    const message = await devalider(userId, id);
    await majPost(userId, id, { salonId: null, salonRole: null });
    return message;
  },
  async etatPost(userId, id) {
    const p = await storage.getContentById(id, userId);
    if (!p || p.supprimeLe) return null;
    const etat = etatPost(p as any), enVol = ["posting", "uploading", "processing"].includes(p.postStatus ?? "");
    return { jour: p.scheduledFor ? (await jourHeure(p.scheduledFor)).jour : null, publie: etat === "publie" || enVol || estExterne(p), libre: etat !== "valide", lie: p.salonId != null };
  },
  async deplacerPost(userId, id, jour) {
    const message = await devalider(userId, id);
    const p = await storage.getContentById(id, userId);
    if (!p) return message;
    const heure = p.scheduledFor ? (await jourHeure(p.scheduledFor)).heure : "12:00";
    const { enregistrerPost } = await import("../atelier/enregistrer");
    if (!(await enregistrerPost(userId, p, { scheduledFor: parisWallClockToInstant(jour, heure) }))) throw new Error(`post ${id} validé entre-temps`);
    return message;
  },
  relirePost: devalider,
  async rangerPost(userId, id) {
    const message = await devalider(userId, id);
    if (!(await storage.mettreALaCorbeille(id, userId))) throw new Error(`post ${id} en cours de publication`);
    await (await import("../gestion-posts/historique")).journaliser(userId, id, "supprime", { par: "salon" });
    return message;
  },
  restaurerPost: (userId, id) => storage.restaurerContenu(id, userId),
  async placerAteliers(userId, ids) {
    const posts = (await Promise.all(ids.map((id) => storage.getContentById(id, userId)))).filter((p) => !!p);
    await placerTachesProductionPosts(storage as any, { userId, posts: posts as any, aujourdhui: aujourdhui() });
  },

  // ── Planning ──
  async fermerJours(userId, jours, salonId) {
    if (!jours.length) return;
    const { poserVacances } = await import("../vacances");
    const { depsVacances } = await import("../vacances/deps");
    const actuels = new Map((await storage.getDayAvailabilityRange(userId, jours[0], jours[jours.length - 1])).map((j) => [j.date, j]));
    for (const jour of jours) {
      // Déjà fermé (vacances, ou ce salon) : rien à changer.
      if (actuels.has(jour) && estJourDeVacances(actuels.get(jour)!)) continue;
      const r = await poserVacances(depsVacances, userId, { debut: jour, fin: jour }, new Date(), salonId);
      if (!r.ok) throw new Error(`jour ${jour} non fermé (${r.raison})`);
    }
  },
  async rendreJours(userId, jours, salonId) {
    if (!jours.length) return;
    const { rendreJour } = await import("../vacances");
    const { depsVacances } = await import("../vacances/deps");
    const actuels = new Map((await storage.getDayAvailabilityRange(userId, [...jours].sort()[0], [...jours].sort().at(-1)!)).map((j) => [j.date, j]));
    for (const jour of jours) {
      if (!actuels.has(jour) || salonDuJour(actuels.get(jour)!) !== salonId) continue;
      const r = await rendreJour(depsVacances, userId, jour, new Date());
      if (r && !r.ok) throw new Error(`jour ${jour} non rendu (${r.raison})`);
    }
    await refermerJours(userId, jours, salonId);
  },
  async creerTache(userId, f, l) {
    const r = await creerTache(userId, {
      title: l.titre, type: "outreach", category: "conversion", scheduledDate: l.jour, estimatedDuration: 45, projectId: await projetPrincipal(userId, f),
      source: "salon", actionData: { lien: `/salons/${f.id}` }, description: "Les messages sont prêts à relire sur la page du salon.",
    });
    return r.ok ? r.tache.id : null;
  },
  deplacerTache: async (userId, id, jour) => (await modifierTache(userId, id, { scheduledDate: jour })).ok,
  async rangerTache(userId, id, rangee) {
    if (rangee) { await archiverTache(userId, id); return; }
    const t = await storage.getTask(id);
    if (t?.userId === userId) await storage.updateTask(id, { archivedAt: null } as any);
  },

  // ── Prospection ──
  async postsQuiAnnoncent(userId, f) { return (await postsPerimes(userId, f)).map((p) => p.id); },
  async relireMessages(userId, f) {
    const { prospects, envoyes } = await prospectsDe(userId, f);
    const contactes = new Set(envoyes.map((e) => e.leadId));
    const faux = prospects.filter((p) => p.valide && !contactes.has(p.id))
      .flatMap((p) => { const raison = p.messages.map((m) => raisonSalon(m, [f], { aujourdhui: aujourdhui() })).find((x) => x); return raison ? [{ id: p.id, raison }] : []; });
    if (!faux.length) return 0;
    await db.update(leads).set({ validatedAt: null, updatedAt: new Date() }).where(and(eq(leads.userId, userId), inArray(leads.id, faux.map((x) => x.id))));
    // Déjà en séquence : la pause porte tout de suite la vraie raison, celle que sa fiche affiche.
    for (const x of faux) await storage.mettreEnPauseSiActive(x.id, x.raison);
    return faux.length;
  },
  voisinage: voisinageDe,
  async seul(userId, fn) {
    const r = await passageUnique(`salons:${userId}`, null, fn);
    return r.etat === "fait" ? { valeur: r.valeur } : null;
  },
};

/** Un jour rendu (un autre salon annulé, des vacances retirées) reste fermé si un salon suivi l'occupe. */
export async function refermerJours(userId: string, jours: string[], sauf?: number): Promise<void> {
  if (!jours.length) return;
  for (const t of joursTenus(await lireFiches(userId), jours, aujourdhui(), sauf)) await depsGeste.fermerJours(userId, t.jours, t.id);
}

/** Les posts à venir dont le texte annonce encore un ancien jour, ou une venue annulée. Le salon passé ne compte pas : on le raconte. */
async function postsPerimes(userId: string, f: FicheSalon) {
  if (!f.changement) return [];
  const jour = [aujourdhui(), dernierJour(f)].sort()[0];
  return (await storage.getPostsEntre(userId, new Date(), nuit(plusJours(aujourdhui(), 400))))
    .filter((p) => etatPost(p as any) !== "publie" && !estExterne(p) && !!raisonSalon(`${p.title ?? ""}\n${p.body ?? ""}`, [f], { aujourdhui: jour }));
}

async function projetPrincipal(userId: string, f: FicheSalon): Promise<number | null> {
  return (await campagnesDe(userId, f)).find((c) => c.projectId != null)?.projectId ?? null;
}
const campagnesDe = async (userId: string, f: FicheSalon) => {
  const ids = f.campagnes.map((c) => c.id);
  const l = ids.length ? await db.select().from(prospectionCampaigns).where(and(eq(prospectionCampaigns.userId, userId), inArray(prospectionCampaigns.id, ids))) : [];
  return l.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
};

async function prospectsDe(userId: string, f: FicheSalon): Promise<{ prospects: ProspectDuSalon[]; envoyes: { leadId: number; texte: string; le: Date }[] }> {
  const ids = f.campagnes.map((c) => c.id);
  if (!ids.length) return { prospects: [], envoyes: [] };
  const l = await db.select({ id: leads.id, campagneId: leads.prospectionCampaignId, nom: leads.name, entreprise: leads.company, linkedin: leads.linkedinMessage, email: leads.emailMessage, validatedAt: leads.validatedAt })
    .from(leads).where(and(eq(leads.userId, userId), inArray(leads.prospectionCampaignId, ids), isNull(leads.archivedAt)));
  const envoyes = l.length ? await db.select({ leadId: outreachMessages.leadId, sujet: outreachMessages.subject, corps: outreachMessages.body, le: outreachMessages.sentAt })
    .from(outreachMessages).where(and(eq(outreachMessages.userId, userId), isNotNull(outreachMessages.sentAt), inArray(outreachMessages.leadId, l.map((x) => x.id)))) : [];
  return {
    prospects: l.map((p) => ({ id: p.id, campagneId: p.campagneId!, nom: p.nom, entreprise: p.entreprise, messages: [p.linkedin, p.email].filter((m): m is string => !!m?.trim()), valide: !!p.validatedAt })),
    envoyes: envoyes.map((e) => ({ leadId: e.leadId, texte: `${e.sujet ?? ""}\n${e.corps}`, le: e.le! })),
  };
}

// ── Préparer ─────────────────────────────────────────────────────────────────

const structure = async (o: { userId: string; projetId: number | null; consignes: string; prompt: string; focus: string }) => {
  const [{ buildNayaContext }, { CLAUDE_MODELS, systemPromptPour }, { genererStructure }] = await Promise.all([import("../naya-context"), import("../claude"), import("../ai/structure")]);
  const system = systemPromptPour("utilisatrice", await buildNayaContext(o.userId, o.projetId, o.focus), o.consignes);
  return { system, model: CLAUDE_MODELS.smart, prompt: o.prompt, userId: o.userId, projectId: o.projetId, genererStructure };
};

/** Quatre semaines de posts disent le rythme habituel ; au-delà du salon, de quoi reculer un sujet. */
const FENETRE = { avant: 28, apres: 35 };

export const depsPreparer: DepsPreparer = {
  async comptes(userId, f, jour) {
    const de = plusJours([jour, premierJour(f)].sort()[0], -FENETRE.avant), a = plusJours(dernierJour(f), FENETRE.apres);
    const [campagnes, projets, liens, posts, taches] = await Promise.all([
      campagnesDe(userId, f), storage.getProjects(userId, 1000),
      db.select({ a: projectLinks.fromProjectId, b: projectLinks.toProjectId }).from(projectLinks).where(eq(projectLinks.userId, userId)),
      storage.getPostsEntre(userId, nuit(de), nuit(plusJours(a, 1))), storage.getTasksInRange(userId, plusJours(premierJour(f), -14), plusJours(dernierJour(f), 21)),
    ]);
    const choisis = choisirComptes({
      nom: f.nom, projets: projets.map((p) => ({ id: p.id, nom: p.name })), liens: liens.map((l) => [l.a, l.b]),
      campagnes: campagnes.map((c) => ({ projetId: c.projectId, langue: c.langue })), posts: posts.map((p) => ({ projetId: p.projectId, texte: `${p.title ?? ""}\n${p.body ?? ""}` })),
    });
    const { jourHeureParis } = await import("../atelier/validation");
    const premier = choisis[0]?.projetId;
    return choisis.map((c): CompteLu => ({
      ...c,
      posts: posts.filter((p) => p.projectId === c.projetId && p.scheduledFor).map((p) => ({
        ...jourHeureParis(new Date(p.scheduledFor!)), id: p.id, projetId: c.projetId, titre: p.title ?? "", idee: (p.body ?? p.consigne ?? "").slice(0, 240),
        reseau: p.platform, format: p.postFormat ?? "text", etat: estExterne(p) ? "publie" : etatPost(p as any), campagne: p.campaignId != null,
      })),
      // Une tâche sans projet est montrée au premier compte seulement.
      taches: taches.filter((t) => t.contentId == null && t.scheduledDate && ![TYPE_ATELIER, TYPE_VALIDATION].includes(t.taskType ?? "") && (t.projectId === c.projetId || (t.projectId == null && c.projetId === premier)))
        .map((t) => ({ id: t.id, titre: t.title, jour: t.scheduledDate!, heure: t.scheduledTime, faite: !!t.completed })),
    }));
  },
  async lireCompte(userId, projetId, consignes, prompt) {
    const { genererStructure, ...o } = await structure({ userId, projetId, consignes, prompt, focus: "un salon où l'utilisatrice sera présente" });
    return (await genererStructure({ ...o, schema: SCHEMA_COMPTE, maxTokens: 2500, taskKind: "strategic_reasoning", etape: "suite d'un salon" })).valeur;
  },
  estTravaille,
  ecrireSuite,
};

// ── Sur place et après ───────────────────────────────────────────────────────

const photosDe = async (userId: string, ids: number[]) => Array.from((await mediasDe(userId, ids)).keys());

/** Une marque croisée n'a pas de fiche prospect : la campagne du salon donne l'offre et la signature. */
async function redigerPour(userId: string, f: FicheSalon, r: Rencontre): Promise<{ canal: CanalSuite | null; message: Awaited<ReturnType<typeof import("../suites/brouillon").redigerSuite>> }> {
  const { redigerSuite, depsBrouillon } = await import("../suites/brouillon");
  const rencontre = { salon: f.nom, jour: phraseJours(f.jours, "fr"), note: r.notes };
  const lead = r.leadId != null ? await storage.getLead(r.leadId, userId) : undefined;
  if (lead) {
    const canal: CanalSuite = lead.email?.trim() ? "email" : lead.linkedinUrl?.trim() ? "linkedin" : lead.instagramUrl?.trim() ? "instagram" : "linkedin";
    return { canal, message: await redigerSuite(userId, lead.id, { type: "rencontre", canal, rencontre }) };
  }
  const c = (await campagnesDe(userId, f))[0];
  const fiche = { id: 0, name: r.nom, company: r.nom, role: null, projectId: c?.projectId ?? null, prospectionCampaignId: c?.id ?? null };
  const message = await redigerSuite(userId, 0, { type: "rencontre", canal: "linkedin", rencontre }, { ...depsBrouillon, lead: async () => fiche, desinscrit: async () => false, fil: async () => [] });
  return { canal: null, message };
}

export const depsRencontres: DepsRencontres = {
  aujourdhui,
  maintenant: () => new Date(),
  fiche: lireFiche,
  async prospect(userId, leadId) {
    const l = await storage.getLead(leadId, userId);
    return l ? { nom: l.company?.trim() || l.name } : undefined;
  },
  async prospectNomme(userId, f, nom) {
    const l = (await prospectsDe(userId, f)).prospects.filter((p) => (p.entreprise?.trim() ? memeNom(p.entreprise, nom) : memeNom(p.nom, nom)));
    return l.length === 1 ? l[0].id : null;
  },
  rencontres: (userId, id) => lireRencontres(userId, [id]),
  ecrire: ecrireRencontre,
  marquerEnvoyee,
  photosAElle: photosDe,
  suspendre: (_userId, leadId, raison) => storage.mettreEnPauseSiActive(leadId, raison),
  async reprendre(userId, leadId, raison) {
    const [lead, etat] = await Promise.all([storage.getLead(leadId, userId), storage.getLeadSequenceState(leadId)]);
    const garde = lead && lireGarde(lead);
    if (!lead || etat?.userId !== userId || etat.status !== "paused" || garde?.attention !== raison) return;
    await storage.updateLeadSequenceState(leadId, { status: "active", nextRunAt: new Date() } as any);
    await storage.setLeadSequenceGuard(leadId, { tropProcheConsecutifs: 0, stepId: null, attention: null });
  },
  noterFiche: majFiche,
  rediger: redigerPour,
  postsAEcrire: async (userId, id) => (await postsDe(userId, id)).filter((p) => p.etat === "a_rediger").map((p) => ({ id: p.id, role: p.role })),
  async redigerPost(userId, id) {
    const [{ redigerPost }, { depsRedaction }] = await Promise.all([import("../atelier/redaction"), import("../atelier/deps")]);
    await redigerPost(depsRedaction, userId, id);
  },
  async noterEnvoi(userId, r, m) {
    const { depsSequences } = await import("../suites/sequences-deps");
    await depsSequences.noterEnvoi(userId, { leadId: r.leadId!, canal: r.canal ?? "linkedin", sujet: m.sujet, texte: m.texte }, new Date());
  },
};

async function postsDe(userId: string, quels: number | number[]): Promise<VuePostSalon[]> {
  if (Array.isArray(quels) && !quels.length) return [];
  const [l, projets] = await Promise.all([
    db.select().from(content).where(and(eq(content.userId, userId), Array.isArray(quels) ? inArray(content.id, quels) : eq(content.salonId, quels), isNull(content.supprimeLe))).orderBy(content.scheduledFor),
    storage.getProjects(userId, 1000),
  ]);
  const noms = new Map(projets.map((p) => [p.id, p.name]));
  return Promise.all(l.map(async (p) => {
    const q = p.scheduledFor ? await jourHeure(p.scheduledFor) : null;
    return { id: p.id, role: roleLu(p.salonRole), titre: p.title ?? "", reseau: p.platform, projet: (p.projectId != null && noms.get(p.projectId)) || "", jour: q?.jour ?? null, heure: q?.heure ?? null, etat: etatPost(p as any) };
  }));
}

// ── Les salons voisins ──────────────────────────────────────────────────────

type PostDeSalon = Pick<typeof content.$inferSelect, "id" | "salonId" | "salonRole" | "projectId" | "langue" | "title" | "platform" | "postFormat" | "scheduledFor">;
async function enRelie(p: PostDeSalon & Record<string, unknown>, projet = ""): Promise<PostRelie> {
  const q = p.scheduledFor ? await jourHeure(p.scheduledFor) : null;
  return {
    id: p.id, salonId: p.salonId!, projetId: p.projectId, projet, role: roleLu(p.salonRole), anglais: p.langue === "en", titre: p.title ?? "",
    reseau: p.platform, format: p.postFormat ?? "text", jour: q?.jour ?? null, heure: q?.heure ?? null, etat: etatPost(p as any),
  };
}
async function voisinageDe(userId: string, f: FicheSalon): Promise<{ fiches: FicheComplete[]; posts: PostRelie[] }> {
  const fiches = await lireFiches(userId);
  const ids = [f.id, ...voisinsDe(f, fiches).map((v) => v.id)];
  if (ids.length === 1) return { fiches, posts: [] };
  const [l, projets] = await Promise.all([
    db.select().from(content).where(and(eq(content.userId, userId), inArray(content.salonId, ids), isNull(content.supprimeLe))).orderBy(content.scheduledFor),
    storage.getProjects(userId, 1000),
  ]);
  const noms = new Map(projets.map((p) => [p.id, p.name]));
  return { fiches, posts: await Promise.all(l.map((p) => enRelie(p, (p.projectId != null && noms.get(p.projectId)) || ""))) };
}

/** De quoi écrire les posts de ce salon : le sien, et les voisins dont chacun parle aussi. */
async function matieresDe(userId: string, f: FicheComplete, siens: PostDeSalon[]): Promise<Map<number, { attend: boolean; texte: string }>> {
  const { fiches, posts } = await voisinageDe(userId, f);
  const rencontres = await lireRencontres(userId, [f.id, ...voisinsDe(f, fiches).map((v) => v.id)]);
  const de = (id: number) => rencontres.filter((r) => r.salonId === id);
  return new Map(await Promise.all(siens.map(async (p): Promise<[number, { attend: boolean; texte: string }]> =>
    [p.id, matiereDuSalon(f, de(f.id), roleLu(p.salonRole), salonsAussi(await enRelie(p), fiches, posts).map((salon) => ({ salon, rencontres: de(salon.id) })))])));
}

/** L'atelier : de quoi écrire ce post, ou l'attente de ses notes. */
export async function matierePour(userId: string, post: { id: number; salonId?: number | null }): Promise<{ attend: boolean; texte: string } | null> {
  if (post.salonId == null) return null;
  const [f, p] = await Promise.all([lireFiche(userId, post.salonId), storage.getContentById(post.id, userId)]);
  return f && p ? (await matieresDe(userId, f, [p])).get(p.id)! : null;
}

/** Les posts de l'atelier qui attendent des notes : { id du post → salon }. */
export async function attentesDeNotes(userId: string, posts: PostDeSalon[]): Promise<Map<number, { id: number; nom: string }>> {
  const attendent = posts.filter((p) => p.salonId != null && roleLu(p.salonRole) !== "annonce");
  if (!attendent.length) return new Map();
  const fiches = (await lireFiches(userId)).filter((f) => attendent.some((p) => p.salonId === f.id));
  const l = await Promise.all(fiches.map(async (f) => {
    const matieres = await matieresDe(userId, f, attendent.filter((p) => p.salonId === f.id));
    return Array.from(matieres).flatMap(([id, m]): [number, { id: number; nom: string }][] => (m.attend ? [[id, { id: f.id, nom: f.nom }]] : []));
  }));
  return new Map(l.flat());
}

// ── Le travail de fond : préparer la suite, écrire après ─────────────────────

const enTrain = new Set<string>();
/** Prépare la suite d'une proposition, ou écrit ce que les notes permettent. Rend tout de suite ; la page se relit. */
export async function lancer(userId: string, id: number): Promise<boolean> {
  const cle = `${userId}|${id}`, f = await lireFiche(userId, id);
  if (!f) return false;
  if (enTrain.has(cle) || await gardeDepense(userId)) return true;
  enTrain.add(cle);
  const travail = f.statut === "propose" ? (f.suite ? Promise.resolve() : preparerSuite(depsPreparer, userId, f, aujourdhui())) : apresSalon(depsRencontres, userId, id);
  void Promise.resolve(travail).catch((e: any) => console.error(`[salons] préparation ${id} : ${String(e?.message ?? e).slice(0, 200)}`)).finally(() => enTrain.delete(cle));
  return true;
}

/** Un geste refusé (un autre est en cours) n'est pas fait : le passage le reprendra demain. */
const abouti = async (geste: Promise<{ ok: boolean; raison?: string }>) => { const r = await geste; if (!r.ok) throw new Error(`geste refusé (${r.raison})`); };

export const depsPassage: DepsPassage = {
  aujourdhui,
  garde: gardeDepense,
  campagnes: (userId) => db.select().from(prospectionCampaigns).where(and(eq(prospectionCampaigns.userId, userId), eq(prospectionCampaigns.status, "active"))),
  async lire(userId, projetId, consignes, prompt) {
    const { genererStructure, ...o } = await structure({ userId, projetId, consignes, prompt, focus: "un salon annoncé dans la prospection" });
    return (await genererStructure({ ...o, schema: SCHEMA_LECTURE, maxTokens: 1500, taskKind: "extraction", etape: "salons d'une campagne" })).valeur;
  },
  async marquerLue(userId, id, empreinte) {
    // `updatedAt` n'est pas touché : elle n'a rien changé à sa campagne.
    await db.update(prospectionCampaigns).set({ salonsLus: empreinte }).where(and(eq(prospectionCampaigns.id, id), eq(prospectionCampaigns.userId, userId)));
  },
  fiches: lireFiches,
  creer: creerFiche,
  majFiche,
  changerJours: (userId, id, jours) => abouti(changerJours(depsGeste, userId, id, jours)),
  annuler: (userId, id) => abouti(annuler(depsGeste, userId, id)),
  preparer: (userId, f) => preparerSuite(depsPreparer, userId, f, aujourdhui()),
  apres: (userId, f) => apresSalon(depsRencontres, userId, f.id),
};

export async function lignesAccueil(userId: string, jour: string): Promise<LigneNaya[]> {
  const fiches = await lireFiches(userId);
  const [rencontres, campagnes] = await Promise.all([
    lireRencontres(userId, fiches.filter((f) => f.statut === "suivi").map((f) => f.id)),
    fiches.some((f) => f.signal) ? storage.getProspectionCampaigns(userId) : [],
  ]);
  const notes = (f: { id: number; notes: string }) => !!f.notes.trim() || rencontres.some((r) => r.salonId === f.id && r.vue && r.notes.trim());
  return lignesSalons(fiches.map((f) => ({ ...f, aDesNotes: notes(f) })), jour, new Map(campagnes.map((c) => [c.id, c.name])));
}

export async function vueDe(userId: string, id: number): Promise<VueSalon | null> {
  const f = await lireFiche(userId, id);
  if (!f) return null;
  const reste = f.changement?.genre === "annulation" ? quiReste(f.statut === "annule" ? f.suite : null) : null;
  const faux = new Set((await postsPerimes(userId, f)).map((p) => p.id));
  const [campagnes, { prospects, envoyes }, rencontres, relies, autres, tache] = await Promise.all([
    campagnesDe(userId, f), prospectsDe(userId, f), lireRencontres(userId, [id]), postsDe(userId, reste ? reste.posts : id), postsDe(userId, Array.from(faux)), reste?.tacheId != null ? storage.getTask(reste.tacheId) : null,
  ]);
  // Un post hors de la suite qui annonce encore l'ancien jour se montre ici aussi.
  const posts = [...relies.filter((p) => !reste || p.etat !== "publie"), ...autres.filter((p) => !relies.some((x) => x.id === p.id))].map((p) => ({ ...p, faux: faux.has(p.id) }));
  const aEcrireA = rencontres.flatMap((r) => (r.leadId != null && r.vue && !r.message && !r.envoyeLe ? [r.leadId] : []));
  const desinscrits = new Set((await Promise.all(aEcrireA.map(async (l) => ((await storage.isLeadUnsubscribed(l, userId)) ? [l] : [])))).flat());
  const tacheRestante = tache && tache.userId === userId && !tache.completed && !tache.archivedAt && tache.scheduledDate ? { titre: tache.title, jour: tache.scheduledDate } : null;
  const propose = f.statut === "propose" && f.suite;
  const prevus = propose ? propose.lignes.flatMap((l) => (l.genre === "post" && l.repris && l.contentId !== null ? [l.contentId] : [])) : [];
  const [voisinage, actuels] = await Promise.all([propose || f.statut === "suivi" ? voisinageDe(userId, f) : undefined, postsDe(userId, prevus)]);
  const medias = await mediasDe(userId, Array.from(new Set([...f.photos, ...rencontres.flatMap((r) => r.photos)])));
  return assemblerVue({ fiche: f, aujourdhui: aujourdhui(), campagnes: new Map(campagnes.map((c) => [c.id, c.name])), enTrain: enTrain.has(`${userId}|${id}`), prospects, envoyes, rencontres, medias, posts, desinscrits, tacheRestante,
    voisinage, actuels: new Map(actuels.flatMap((p): [number, { jour: string; heure: string }][] => (p.jour && p.heure ? [[p.id, { jour: p.jour, heure: p.heure }]] : []))) });
}
