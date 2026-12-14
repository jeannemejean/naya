// Connecteur Naya : Claude (ou ChatGPT) construit une campagne de prospection dans Naya
// (demande de Jeanne, 14 déc. 2026). Pur derrière ses dépendances.
//
// Ce que l'IA peut faire : lire le contexte, créer une campagne et sa séquence, y ajouter des
// prospects avec leurs messages rédigés. Ce qu'elle ne peut PAS faire : valider un prospect,
// l'enrôler, lancer une salve. Valider reste la seule décision réservée à l'utilisatrice
// (prospection-validation.ts) : rien ne part sans son clic dans Naya.
import { controlerMessage, type Defaut } from "../prospection/qualite";
import { LIMITES, OBJET_MOTS, type Canal, type RoleTouche } from "../prospection/doctrine";

export const ROLES: readonly RoleTouche[] = ["invitation", "premier_message", "email_ouverture", "relance", "cloture"];
export const CONDITIONS = ["always", "if_opened", "if_not_opened", "if_clicked", "if_invite_accepted", "if_invite_not_accepted"] as const;
export type Condition = typeof CONDITIONS[number];
export const MAX_PROSPECTS_PAR_APPEL = 25;
export const MAX_ETAPES = 6;

export interface EtapeVue { id: number; ordre: number; canal: Canal; role: RoleTouche | null; condition: string; delaiJours: number; intention: string | null; objet: string | null }
export interface CampagneVue {
  id: number; nom: string; statut: string; projectId: number | null; canal: string | null; audience: string | null;
  marche: string | null; langue: string | null; offre: string | null; angle: string | null; consignes: string | null;
}
export interface ProspectVue {
  id: number; nom: string; entreprise: string | null; linkedin: string | null; email: string | null;
  campagneId: number | null; etape: string | null; valide: boolean; enSequence: boolean;
}
export interface NouvelleCampagne {
  nom: string; projectId: number | null; offre: string; cible: string | null; canal: "linkedin" | "email" | "both";
  audience: "froid" | "relations"; marche: string | null; langue: "fr" | "en" | null; angle: string | null;
  brief: string | null; consignes: string | null; signaux: string | null;
}
export interface NouveauProspect {
  userId: string; projectId: number | null; campagneId: number; nom: string; entreprise: string | null; poste: string | null;
  secteur: string | null; linkedin: string | null; email: string | null; pays: string | null; notes: string | null; complet: boolean;
}

export interface DepsProspection {
  projets(userId: string): Promise<{ id: number; nom: string }[]>;
  campagnes(userId: string): Promise<CampagneVue[]>;
  etapes(campagneId: number): Promise<EtapeVue[]>;
  prospects(userId: string): Promise<ProspectVue[]>;
  consignesGlobales(userId: string): Promise<string>;
  /** Crée la campagne comme l'écran Naya (rythme dérivé des objectifs, routine de sourcing). */
  creerCampagne(userId: string, c: NouvelleCampagne): Promise<{ id: number }>;
  ecrireEtapes(campagneId: number, userId: string, etapes: Array<{ stepOrder: number; channel: Canal; delayDays: number; role: RoleTouche; condition: Condition; intention: string; subjectTemplate: string | null }>): Promise<void>;
  creerProspect(p: NouveauProspect): Promise<{ id: number }>;
  majProspect(userId: string, id: number, p: Partial<NouveauProspect>): Promise<void>;
  ecrireMessage(m: { leadId: number; stepId: number; subject: string | null; body: string }): Promise<void>;
  nomStructure(userId: string, projectId: number | null): Promise<string | null>;
  synchroValidation(userId: string, campagneId: number): Promise<void>;
}

const coupe = (s: unknown, n: number): string | null => {
  const t = typeof s === "string" ? s.trim() : "";
  return t ? t.slice(0, n) : null;
};
const normUrl = (u: string | null): string | null =>
  u ? u.trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").replace(/\/+$/, "") : null;
const liens = (t: string) => Array.from(t.matchAll(/https?:\/\/[^\s)"'<>]+/g)).map((m) => m[0]);
const PAYS = /^[A-Z]{2}$/;

const REGLES_ECRITURE = [
  `- LinkedIn (invitation, premier message, relance, clôture) : ${LIMITES.invitation.maxCaracteres} caractères au plus.`,
  `- E-mail d'ouverture : ${LIMITES.email_ouverture.motsMin} à ${LIMITES.email_ouverture.motsMax} mots ; relance e-mail ${LIMITES.relance.motsMax} mots au plus ; clôture ${LIMITES.cloture.motsMax} mots au plus.`,
  `- Objet d'e-mail : ${OBJET_MOTS.min} à ${OBJET_MOTS.max} mots.`,
  "- La première touche nomme l'entreprise du prospect. Rien d'inventé : seulement des faits vérifiés, avec leur source dans les notes.",
  "- Aucun lien qui ne figure pas dans les sources ou les notes du prospect, aucun placeholder ({{…}}, [Prénom]), pas de tiret long.",
  "- Pas de formules de prospection de masse (« je me permets », « n'hésitez pas », « je reviens vers vous »…) ni de question qui demande une réflexion au lieu d'une réponse courte.",
  "Naya contrôle chaque message : un message avec un défaut n'est pas enregistré, le défaut t'est renvoyé pour que tu le corriges.",
].join("\n");

const DEROULE = "Déroulé : (1) naya_prospection_contexte ; (2) avec elle, définir l'offre, la cible et la séquence, puis naya_creer_campagne_prospection après son accord ; (3) chercher des prospects réels, vérifier un fait par marque, rédiger les messages avec elle, puis naya_ajouter_prospects. Elle valide ensuite chaque prospect dans Naya (onglet Prospection) et lance l'envoi par salve : toi, tu ne valides ni n'envoies rien.";

export async function contexteProspection(deps: DepsProspection, userId: string, a: { campagneId?: number }): Promise<string> {
  if (a.campagneId != null) {
    const c = (await deps.campagnes(userId)).find((x) => x.id === a.campagneId);
    if (!c) return `Campagne #${a.campagneId} introuvable. Appelle naya_prospection_contexte sans campagneId pour la liste.`;
    const [etapes, prospects] = await Promise.all([deps.etapes(c.id), deps.prospects(userId)]);
    const siens = prospects.filter((p) => p.campagneId === c.id);
    return [
      `# Campagne #${c.id} — ${c.nom} (${c.statut})`,
      `Canal : ${c.canal ?? "?"} · audience : ${c.audience ?? "?"} · marché : ${c.marche ?? "?"} · langue : ${c.langue ?? "?"}`,
      c.offre ? `## Offre\n${c.offre}` : null,
      c.angle ? `## Angle\n${c.angle}` : null,
      c.consignes ? `## Consignes de rédaction de la campagne\n${c.consignes}` : null,
      `## Séquence\n${etapes.length ? etapes.map((e) => `- étape ${e.ordre} · ${e.canal} · ${e.role ?? "?"} · ${e.condition} · J+${e.delaiJours}${e.objet ? ` · objet « ${e.objet} »` : ""}${e.intention ? ` — ${e.intention}` : ""}`).join("\n") : "(aucune étape)"}`,
      `## Prospects (${siens.length})\n${siens.length ? siens.map((p) => `- #${p.id} ${p.nom}${p.entreprise ? ` · ${p.entreprise}` : ""} · ${p.valide ? "validé" : "à valider"}${p.enSequence ? " · en séquence" : ""}`).join("\n") : "(aucun)"}`,
      `## Règles d'écriture contrôlées par Naya\n${REGLES_ECRITURE}`,
    ].filter(Boolean).join("\n\n");
  }
  const [projets, campagnes, consignes] = await Promise.all([deps.projets(userId), deps.campagnes(userId), deps.consignesGlobales(userId)]);
  return [
    "# Prospection dans Naya",
    DEROULE,
    `## Ses projets (projetId)\n${projets.length ? projets.map((p) => `- ${p.id} · ${p.nom}`).join("\n") : "(aucun)"}`,
    `## Ses campagnes\n${campagnes.length ? campagnes.map((c) => `- #${c.id} · ${c.nom} · ${c.statut} · ${c.canal ?? "?"}${c.marche ? ` · ${c.marche}` : ""}`).join("\n") : "(aucune)"}`,
    `## Ses consignes de rédaction (toutes campagnes)\n${consignes.trim() || "(aucune)"}`,
    `## Règles d'écriture contrôlées par Naya\n${REGLES_ECRITURE}`,
  ].join("\n\n");
}

export interface ArgsCampagne {
  nom: string; projetId?: number | null; offre: string; cible?: string; canal: "linkedin" | "email" | "both";
  audience?: "froid" | "relations"; marche?: string; langue?: "fr" | "en"; angle?: string; brief?: string; consignes?: string; signaux?: string;
  etapes: Array<{ canal: Canal; role: RoleTouche; delaiJours: number; condition?: Condition; intention: string; objet?: string }>;
}

export async function creerCampagne(deps: DepsProspection, userId: string, a: ArgsCampagne): Promise<{ ok: boolean; message: string }> {
  const non = (message: string) => ({ ok: false, message: `${message} Rien n'a été créé.` });
  const nom = coupe(a.nom, 120);
  const offre = coupe(a.offre, 4000);
  if (!nom) return non("Le nom de la campagne est vide.");
  if (!offre) return non("L'offre est vide : dis ce qui est proposé à ce segment.");
  if (!["linkedin", "email", "both"].includes(a.canal)) return non("canal doit être linkedin, email ou both.");
  const marche = a.marche ? a.marche.trim().toUpperCase() : null;
  if (marche && !PAYS.test(marche)) return non("marche doit être un code pays à 2 lettres (ex. GB, FR).");
  const projets = await deps.projets(userId);
  const projectId = a.projetId ?? null;
  if (projectId != null && !projets.some((p) => p.id === projectId)) return non(`Projet ${projectId} introuvable (voir naya_prospection_contexte).`);
  if ((await deps.campagnes(userId)).some((c) => c.nom.trim().toLowerCase() === nom.toLowerCase())) return non(`Une campagne « ${nom} » existe déjà.`);

  const etapes = (a.etapes ?? []).slice(0, MAX_ETAPES + 1);
  if (etapes.length === 0) return non("Il faut au moins une étape de séquence.");
  if (etapes.length > MAX_ETAPES) return non(`${MAX_ETAPES} étapes au plus.`);
  const propres: Parameters<DepsProspection["ecrireEtapes"]>[2] = [];
  for (const [i, e] of etapes.entries()) {
    const n = i + 1;
    if (e.canal !== "linkedin" && e.canal !== "email") return non(`Étape ${n} : canal linkedin ou email.`);
    if (a.canal !== "both" && e.canal !== a.canal) return non(`Étape ${n} : la campagne est en ${a.canal}, l'étape en ${e.canal}.`);
    if (!ROLES.includes(e.role)) return non(`Étape ${n} : role parmi ${ROLES.join(", ")}.`);
    if (e.role === "invitation" && e.canal !== "linkedin") return non(`Étape ${n} : une invitation est forcément LinkedIn.`);
    const condition = e.condition ?? "always";
    if (!(CONDITIONS as readonly string[]).includes(condition)) return non(`Étape ${n} : condition parmi ${CONDITIONS.join(", ")}.`);
    const intention = coupe(e.intention, 1000);
    if (!intention) return non(`Étape ${n} : l'intention est vide (ce que cette touche doit faire).`);
    const delai = Math.round(Number(e.delaiJours));
    if (!Number.isFinite(delai) || delai < 0 || delai > 90) return non(`Étape ${n} : delaiJours entre 0 et 90.`);
    propres.push({ stepOrder: n, channel: e.canal, delayDays: delai, role: e.role, condition: condition as Condition, intention, subjectTemplate: e.canal === "email" ? coupe(e.objet, 120) : null });
  }

  const { id } = await deps.creerCampagne(userId, {
    nom, projectId, offre, cible: coupe(a.cible, 500), canal: a.canal, audience: a.audience === "relations" ? "relations" : "froid",
    marche, langue: a.langue === "en" || a.langue === "fr" ? a.langue : null, angle: coupe(a.angle, 1000), brief: coupe(a.brief, 1000),
    consignes: coupe(a.consignes, 4000), signaux: coupe(a.signaux, 2000),
  });
  await deps.ecrireEtapes(id, userId, propres);
  return {
    ok: true,
    message: `Campagne #${id} « ${nom} » créée dans Naya avec ${propres.length} étape${propres.length > 1 ? "s" : ""}. Ajoute les prospects et leurs messages avec naya_ajouter_prospects (campagneId: ${id}). Rien ne part avant qu'elle valide chaque prospect et lance une salve dans Naya.`,
  };
}

export interface ArgsProspects {
  campagneId: number;
  prospects: Array<{
    nom: string; entreprise?: string; poste?: string; secteur?: string; linkedin?: string; email?: string; pays?: string;
    notes?: string; sources?: string[]; messages?: Array<{ etape: number; objet?: string; texte: string }>;
  }>;
}

export async function ajouterProspects(deps: DepsProspection, userId: string, a: ArgsProspects): Promise<{ ok: boolean; message: string }> {
  const c = (await deps.campagnes(userId)).find((x) => x.id === a.campagneId);
  if (!c) return { ok: false, message: `Campagne #${a.campagneId} introuvable : rien n'a été ajouté.` };
  const liste = a.prospects ?? [];
  if (liste.length === 0) return { ok: false, message: "Aucun prospect fourni." };
  if (liste.length > MAX_PROSPECTS_PAR_APPEL) return { ok: false, message: `${MAX_PROSPECTS_PAR_APPEL} prospects au plus par appel : rien n'a été ajouté.` };
  const [etapes, existants, nomStructure] = await Promise.all([deps.etapes(c.id), deps.prospects(userId), deps.nomStructure(userId, c.projectId)]);
  if (etapes.length === 0) return { ok: false, message: "La campagne n'a pas de séquence : rien n'a été ajouté." };
  const parLinkedin = new Map(existants.filter((p) => p.linkedin).map((p) => [normUrl(p.linkedin)!, p]));
  const parEmail = new Map(existants.filter((p) => p.email).map((p) => [p.email!.trim().toLowerCase(), p]));

  const lignes: string[] = [];
  let crees = 0, majs = 0, messagesOk = 0, messagesRefuses = 0;
  for (const brut of liste) {
    const nom = coupe(brut.nom, 200);
    if (!nom) { lignes.push("- ignoré : nom vide"); continue; }
    const linkedin = coupe(brut.linkedin, 500);
    const email = coupe(brut.email, 320)?.toLowerCase() ?? null;
    if (linkedin && !/^https?:\/\/([a-z]+\.)?linkedin\.com\/in\//i.test(linkedin)) { lignes.push(`- ${nom} : ignoré, l'adresse LinkedIn doit être un profil (linkedin.com/in/…)`); continue; }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { lignes.push(`- ${nom} : ignoré, e-mail invalide`); continue; }
    if (!linkedin && !email) { lignes.push(`- ${nom} : ignoré, il faut un profil LinkedIn ou un e-mail`); continue; }
    const pays = brut.pays ? brut.pays.trim().toUpperCase() : null;
    if (pays && !PAYS.test(pays)) { lignes.push(`- ${nom} : ignoré, pays en code à 2 lettres (ex. GB)`); continue; }
    const entreprise = coupe(brut.entreprise, 200);
    const sources = (Array.isArray(brut.sources) ? brut.sources : []).map((s) => coupe(s, 500)).filter((s): s is string => !!s).slice(0, 10);
    const notes = [coupe(brut.notes, 4000), sources.length ? `Sources : ${sources.join(" ; ")}` : null, "Ajouté depuis une conversation avec Claude."].filter(Boolean).join("\n");

    const deja = (linkedin && parLinkedin.get(normUrl(linkedin)!)) || (email && parEmail.get(email)) || null;
    let leadId: number;
    if (deja) {
      if (deja.campagneId !== c.id) { lignes.push(`- ${nom} : déjà dans Naya (#${deja.id}, autre campagne), pas ajouté`); continue; }
      if (deja.valide || deja.enSequence) { lignes.push(`- ${nom} : déjà ${deja.enSequence ? "en séquence" : "validé"} (#${deja.id}), messages inchangés`); continue; }
      leadId = deja.id;
    }

    // Messages : contrôlés avant tout enregistrement ; un défaut renvoie le texte à corriger.
    const aEcrire: Array<{ stepId: number; subject: string | null; body: string }> = [];
    const refus: string[] = [];
    for (const m of brut.messages ?? []) {
      const e = etapes.find((x) => x.ordre === m.etape);
      if (!e) { refus.push(`étape ${m.etape} inconnue`); continue; }
      const body = (m.texte ?? "").trim();
      const subject = e.canal === "email" ? coupe(m.objet, 200) ?? e.objet : null;
      const role: RoleTouche = e.role ?? (e.canal === "linkedin" ? "premier_message" : "relance");
      const defauts: Defaut[] = body ? controlerMessage({ role, canal: e.canal, body, subject }, {
        entreprise, liensAutorises: liens(`${notes}\n${sources.join(" ")}`), premiereTouche: e.ordre === Math.min(...etapes.map((x) => x.ordre)), nomStructure,
      }) : [{ code: "trop_court", raison: "Le message est vide." }];
      if (e.canal === "email" && !subject) defauts.push({ code: "objet", raison: "Il manque l'objet de l'e-mail." });
      if (defauts.length) { refus.push(`étape ${e.ordre} : ${defauts.map((d) => d.raison).join(" ")}`); continue; }
      aEcrire.push({ stepId: e.id, subject, body });
    }
    const complet = etapes.every((e) => aEcrire.some((m) => m.stepId === e.id));

    const fiche = { nom, entreprise, poste: coupe(brut.poste, 200), secteur: coupe(brut.secteur, 200), linkedin, email, pays, notes, complet };
    if (deja) { await deps.majProspect(userId, deja.id, fiche); majs++; leadId = deja.id; }
    else {
      leadId = (await deps.creerProspect({ userId, projectId: c.projectId, campagneId: c.id, ...fiche })).id;
      crees++;
      if (linkedin) parLinkedin.set(normUrl(linkedin)!, { id: leadId, nom, entreprise, linkedin, email, campagneId: c.id, etape: null, valide: false, enSequence: false });
      if (email) parEmail.set(email, { id: leadId, nom, entreprise, linkedin, email, campagneId: c.id, etape: null, valide: false, enSequence: false });
    }
    for (const m of aEcrire) await deps.ecrireMessage({ leadId, ...m });
    messagesOk += aEcrire.length; messagesRefuses += refus.length;
    lignes.push(`- #${leadId} ${nom}${entreprise ? ` · ${entreprise}` : ""} : ${deja ? "mis à jour" : "ajouté"}, ${aEcrire.length} message${aEcrire.length > 1 ? "s" : ""} rangé${aEcrire.length > 1 ? "s" : ""}${refus.length ? ` ; À CORRIGER → ${refus.join(" | ")}` : ""}${!complet && !refus.length ? " ; les étapes sans message seront rédigées par Naya" : ""}`);
  }
  await deps.synchroValidation(userId, c.id);
  return {
    ok: crees + majs > 0,
    message: [
      `${crees} prospect${crees > 1 ? "s" : ""} ajouté${crees > 1 ? "s" : ""}, ${majs} mis à jour, ${messagesOk} message${messagesOk > 1 ? "s" : ""} rangé${messagesOk > 1 ? "s" : ""}${messagesRefuses ? `, ${messagesRefuses} à corriger (rappelle naya_ajouter_prospects avec le même prospect et le texte corrigé)` : ""}.`,
      ...lignes,
      "Elle valide chaque prospect dans Naya (Prospection, campagne), puis lance une salve : rien ne part avant.",
    ].join("\n"),
  };
}
