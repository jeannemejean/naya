/**
 * Génération bespoke du message d'une étape de séquence (lead × step) + cache.
 * Le prompt (buildStepPrompt) est pur et testé isolément (TDD). generateStepMessage
 * orchestre l'appel IA et réutilise/alimente le cache lead_step_messages (Task 1)
 * pour que l'aperçu ET l'envoi consomment exactement le même texte généré.
 *
 * Messages DISTINCTS : chaque étape LinkedIn reçoit un rôle (invitation, message après
 * acceptation, relance — voir sequence-distinct.ts) avec ses propres règles ; le prompt
 * voit les textes déjà rédigés/envoyés à ce prospect ; un texte trop proche d'un texte
 * antérieur est régénéré UNE fois, puis signalé `tropProche: true` (jamais mis en cache,
 * jamais envoyé par le moteur).
 */
import { bilanAccroches, blocCeQuiMarche } from "./prospection/ce-qui-marche";
import { storage } from "../storage";
import { corrigerDurees } from "./prospection/durees";
import { salonsDeRetenue } from "./salons/retenue-deps";
import { callClaudeWithContext, CLAUDE_MODELS } from "./claude";
import { sanitizeMessage, sanitizeEmailBody } from "./prospection-audit";
import { parseJsonObject, enrichmentText, noteUtilisatrice } from "./prospection/textes";
import { roleEtapeLinkedin, premierConflit, normaliserTexte, branchesExclusives } from "./sequence-distinct";
import { blocDoctrine, limitePour, type RoleTouche, type Canal } from "./prospection/doctrine";
import { controlerMessage, estBloquant, rejuger, resteARevoir, type Defaut } from "./prospection/qualite";
import { relire } from "./prospection/relecture";
import { articleDeStructure, completerNomStructure } from "./prospection/nom-structure";
import { lireBrief, briefActionnable, briefPerime, angleDeTouche, genererBrief, appliquerEditionBrief, type BriefProspect } from "./prospection/brief";
import { texteDePreuve, liensDePreuve } from "./prospection/preuves";
import { choisirExemples } from "./prospection/exemples";
import { porteeDe } from "./connexions/portee";
import { messageHorsLangue, raisonHorsLangue } from "@shared/language";
import { aReecrirePourLangue, langueDuProspect } from "@shared/langue-prospect";

/** Limite des autres messages LinkedIn (inchangée). */
export const LIMITE_MESSAGE_LINKEDIN = 200;

/** Ouvertures génériques interdites : elles rendent tous les messages identiques d'un prospect à l'autre. */
export const CLICHES_INTERDITS = [
  "Je me permets",
  "J'espère que vous allez bien",
  "J'espère que tu vas bien",
  "Votre parcours est inspirant",
  "J'ai vu votre profil",
  "Je suis tombé(e) sur votre profil",
  "Je serais ravi(e) d'échanger",
];

function tronquer(s: unknown, max: number): string {
  const t = typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "";
  return t.length > max ? `${t.slice(0, max).trim()}…` : t;
}

/**
 * Contexte SPÉCIFIQUE au prospect, tiré uniquement de ce qui existe sur la ligne lead et
 * dans son audit (aucune grille sectorielle codée en dur : Naya reste sur-mesure par
 * utilisatrice). Pure.
 */
export function contexteProspect(lead: any, audit: Record<string, any>): string {
  const lignes: string[] = [];
  const li = lead?.enrichedProfile?.linkedin;
  const ig = lead?.enrichedProfile?.instagram;
  const web = lead?.enrichedProfile?.web;
  if (lead?.sector) lignes.push(`Secteur : ${tronquer(lead.sector, 120)}`);
  if (li?.headline) lignes.push(`Titre LinkedIn : ${tronquer(li.headline, 200)}`);
  if (li?.location) lignes.push(`Localisation : ${tronquer(li.location, 120)}`);
  if (li?.about) lignes.push(`À propos : ${tronquer(li.about, 500)}`);
  const raw = li?.raw;
  const posts: any[] = [
    ...(Array.isArray(raw?.posts) ? raw.posts : []),
    ...(Array.isArray(raw?.activity) ? raw.activity : []),
  ];
  const titres = posts
    .map((p) => tronquer(typeof p === "string" ? p : p?.title || p?.text || p?.attribution, 160))
    .filter(Boolean)
    .slice(0, 3);
  if (titres.length) lignes.push(`Publications / activité récentes : ${titres.map((t) => `« ${t} »`).join(" ; ")}`);
  if (ig?.biography) lignes.push(`Bio Instagram : ${tronquer(ig.biography, 250)}`);
  if (web?.content) lignes.push(`Extrait du site : ${tronquer(web.content, 400)}`);
  const note = noteUtilisatrice(lead?.notes);
  if (note) lignes.push(`Notes de l'utilisatrice sur ce prospect : ${tronquer(note, 300)}`);
  const auditObj = audit && typeof audit === "object" && !Array.isArray(audit) ? audit : {};
  for (const [k, v] of Object.entries(auditObj)) {
    // Déjà en tête du prompt (lignes ANGLE / ENJEUX).
    if (k === "angle" || k === "enjeux" || (k === "observations" && !auditObj.enjeux)) continue;
    const t = tronquer(v, 400);
    if (t) lignes.push(`Audit · ${k} : ${t}`);
  }
  return lignes.join("\n");
}

/**
 * Rôle d'une touche : porté par l'étape (structures, depuis le 12/10/2026), sinon déduit pour
 * les séquences anciennes (première touche LinkedIn = invitation, première touche email =
 * ouverture, après acceptation = premier message, le reste = relance).
 */
export function roleDeTouche(steps: Array<{ channel: string; condition?: string | null; intention?: string | null; role?: string | null }>, index: number): RoleTouche {
  const step = steps[index];
  if (step?.role && ROLES.has(step.role)) return step.role as RoleTouche;
  if (step?.channel === "linkedin") {
    const r = roleEtapeLinkedin(steps as any, index);
    if (r === "invitation") return "invitation";
    if (r === "message_apres_acceptation") {
      const dejaPremier = steps.slice(0, index).some((s, i) => s.channel === "linkedin" && roleEtapeLinkedin(steps as any, i) === "message_apres_acceptation");
      return dejaPremier ? "relance" : "premier_message";
    }
    return "relance";
  }
  const emailAvant = steps.slice(0, index).some((s) => s.channel === "email");
  return emailAvant ? "relance" : "email_ouverture";
}

const ROLES = new Set<string>(["invitation", "premier_message", "email_ouverture", "relance", "cloture"]);

export class BriefIncompletError extends Error {
  constructor(public leadId: number) {
    super(`brief_incomplet: prospect ${leadId} sans déclencheur réel, aucun message rédigé`);
  }
}

/**
 * Comment nommer la structure dans une phrase. L'utilisatrice DIRIGE la sienne : « je travaille
 * pour l'Agence JMD » ressortait « I work for the Agence JMD » (22 déc. 2026). Projet client : le
 * nom seul, on ne sait pas quelle place y occupe la personne qui signe. Pure.
 */
function formuleStructure(nom: string, dirige: boolean, langue: string): string {
  const article = articleDeStructure(nom);
  if (!article) return "";
  if (langue === "en") return dirige ? `, sans article (« I run ${nom} », jamais « I work for »)` : "";
  return dirige ? `, avec l'article (« je dirige ${article}${nom} », jamais « je travaille pour »)` : `, avec l'article (« ${article}${nom} »)`;
}

export function buildStepPrompt(args: {
  founderName: string; projectName: string; channel: string; intention: string;
  lead: any; audit: Record<string, string>; instructions?: string;
  role: RoleTouche; brief: BriefProspect; angle: string;
  preuveTexte?: string | null; exemples?: string[];
  bodyTemplate?: string | null; previousTexts?: string[]; conflit?: string | null;
  defautsACorriger?: Defaut[];
  /** Version précédente trop longue : l'IA la raccourcit au lieu d'en écrire une autre. */
  aRaccourcir?: string | null;
  /** true = la structure est celle de l'expéditrice (projet de l'utilisatrice, pas d'un client). */
  dirige?: boolean;
  /** Date du jour (défaut : maintenant), donnée au modèle pour qu'il parle du présent. */
  aujourdhui?: Date;
}): string {
  const canal: Canal = args.channel === "linkedin" ? "linkedin" : "email";
  const b = args.brief;
  const contexte = contexteProspect(args.lead, args.audit);
  const instructionsBlock = args.instructions?.trim()
    ? `\nCONSIGNES DE RÉDACTION DE ${args.founderName.toUpperCase() || "L'UTILISATRICE"} (prioritaires sur la doctrine, sauf les règles de sécurité) :\n${args.instructions.trim()}\n`
    : "";
  const trame = !args.intention?.trim() && args.bodyTemplate?.trim()
    ? `TRAME INDICATIVE (à réécrire entièrement) : ${tronquer(args.bodyTemplate, 600)}\n`
    : "";
  const precedents = (args.previousTexts || []).map((t) => t?.trim()).filter(Boolean) as string[];
  const precedentsBlock = precedents.length
    ? `\nMESSAGES DÉJÀ RÉDIGÉS OU ENVOYÉS À CETTE PERSONNE (ne répète ni ne paraphrase : ni la même accroche, ni la même idée, ni la même tournure d'ouverture) :\n${precedents.map((t, i) => `${i + 1}. « ${t} »`).join("\n")}\n`
    : "";
  const conflitBlock = args.conflit?.trim()
    ? `\nATTENTION : ta proposition précédente était beaucoup trop proche de ce message déjà rédigé :\n« ${args.conflit.trim()} »\nÉcris un message RADICALEMENT différent : autre accroche, autre formulation.\n`
    : "";
  const exemplesBlock = args.exemples?.length
    ? `\nEXEMPLES DE LA FAÇON D'ÉCRIRE DE ${args.founderName.toUpperCase() || "L'UTILISATRICE"} (imite le ton, la longueur, la simplicité ; ne recopie jamais) :\n${args.exemples.map((e, i) => `${i + 1}. « ${tronquer(e, 700)} »`).join("\n")}\n`
    : "";
  const defautsBlock = args.defautsACorriger?.length
    ? `\nÀ CORRIGER : ta version précédente avait ces défauts. Réécris en les supprimant :\n${args.defautsACorriger.map((d) => `- ${d.raison}`).join("\n")}\n`
    : "";
  const limite = limitePour(args.role, canal).maxCaracteres;
  const raccourcirBlock = args.aRaccourcir?.trim() && limite
    ? `\nVERSION À RACCOURCIR (${args.aRaccourcir.trim().length} caractères, trop long) :\n« ${args.aRaccourcir.trim()} »\nGarde l'idée principale et la demande, retire le reste. Vise ${Math.round(limite * 0.85)} caractères, signature comprise, en phrases entières.\n`
    : "";
  const preuveBlock = args.preuveTexte?.trim()
    ? `PREUVE À UTILISER (réelle, validée ; n'en change aucun fait) :\n${args.preuveTexte.trim()}\n`
    : "PREUVE : aucune preuve pour ce prospect. N'évoque aucun client, chiffre, cas ou lien.\n";
  // Un angle peut annoncer « la grille de prix » sans qu'aucun prix ne soit donné : l'IA en inventait un.
  const chiffresBlock = "CHIFFRES : aucun prix, volume, délai ni résultat qui ne soit écrit dans l'intention, les consignes, la preuve ou ce qu'on sait de la personne. S'il manque, même si l'angle l'annonce, décris la proposition sans chiffre ou demande si un budget est prévu.\n";
  // Nom du projet réel uniquement : jamais le nom interne d'une campagne (« Test »).
  const projet = args.projectName?.trim() ? ` (${args.projectName.trim()})` : "";
  const jour = (args.aujourdhui ?? new Date()).toISOString().slice(0, 10);
  // Le nom de la structure s'écrit en entier : « l'Agence JMD », jamais « JMD ».
  const nomStructure = args.projectName?.trim()
    ? `NOM DE LA STRUCTURE : « ${args.projectName.trim()} ». Quand tu la nommes, écris ce nom en entier, exactement ainsi${formuleStructure(args.projectName.trim(), !!args.dirige, b.langue)}, jamais abrégé ni en minuscules.\n`
    : "";
  // LinkedIn : signé du prénom comme avant. Email : jamais signé par le modèle, le pied de
  // mail ajouté à l'envoi porte déjà le nom de l'expéditrice (sinon signature doublée).
  const forme = canal === "linkedin"
    ? `Signature : ${args.founderName}.`
    : `MISE EN FORME DE L'EMAIL :
- Un email court, en paragraphes séparés par une ligne vide.
- La salutation seule sur sa première ligne (« Bonjour, » ou « Bonjour Prénom, »), puis 2 à 4 paragraphes courts, la question seule dans le dernier paragraphe.
- AUCUNE signature : ni prénom, ni nom, ni formule de politesse finale. Le pied de mail ajouté à l'envoi signe déjà. Le message se termine sur la question.
- Dans le JSON, chaque retour à la ligne s'écrit "\\n" et chaque ligne vide "\\n\\n" à l'intérieur de la chaîne "body" (exemple : "Bonjour Claire,\\n\\nPremier paragraphe.\\n\\nC'est un sujet pour vous ?").`;

  return `AUJOURD'HUI : ${jour}. Parle du présent : tout ce que tu cites doit être d'actualité à cette date.
Ce message partira un autre jour : pour un événement, donne la date (« le 16 janvier »), jamais une durée (« dans trois semaines », « la semaine prochaine »).
Rédige ${canal === "linkedin" ? (args.role === "invitation" ? "la note d'invitation LinkedIn" : "le message LinkedIn") : "l'email"} de prospection de ${args.founderName || "l'expéditrice"}${projet} pour cette touche.

DESTINATAIRE : ${args.lead?.name || ""}, ${args.lead?.role || ""} chez ${args.lead?.company || ""}
${nomStructure}INTENTION DE LA TOUCHE : ${args.intention?.trim() || "voir la règle de la touche"}
${trame}
BRIEF
${b.declencheur?.source === "campagne"
    ? `Point de départ, la campagne : ${b.declencheur.fait}
AUCUN FAIT VÉRIFIÉ sur l'actualité de cette personne : n'affirme ni qu'elle expose, ni qu'elle lance, ni rien d'autre qui ne soit écrit ci-dessous. Si un angle le suppose, pose-le en question ou laisse-le.`
    : `Déclencheur réel : ${b.declencheur?.fait ?? ""}${b.declencheur?.date ? ` (${b.declencheur.date})` : ""}`}
Raison de contacter : ${b.raison}
Proposition : ${b.proposition.type} : ${b.proposition.contenu}
ANGLE DE CETTE TOUCHE : ${args.angle}
Registre : ${b.registre === "tu" ? "tutoiement" : "vouvoiement"} · Langue : ${b.langue}
${preuveBlock}${chiffresBlock}
${contexte ? `CE QU'ON SAIT DE LA PERSONNE :\n${contexte}\n` : ""}${instructionsBlock}${exemplesBlock}${precedentsBlock}${conflitBlock}${defautsBlock}${raccourcirBlock}
${blocDoctrine(args.role, canal)}

${forme}

Réponds UNIQUEMENT avec ce JSON :
{${canal === "linkedin" ? '"body":"..."' : '"subject":"...","body":"..."'}}`;
}

/**
 * Combine les consignes de rédaction GLOBALES (userPreferences.messageInstructions) et
 * PAR CAMPAGNE (prospectionCampaigns.messageInstructions) en un seul bloc de texte à
 * injecter dans le prompt. Pure, testée isolément.
 */
export function combineInstructions(global?: string | null, campaign?: string | null): string {
  return [global, campaign]
    .map((s) => (s ?? "").trim())
    .filter((s) => s.length > 0)
    .join("\n");
}

export interface StepForMessage {
  id: number;
  channel: string;
  intention: string | null;
  condition?: string | null;
  bodyTemplate?: string | null;
  role?: string | null;
}

export interface StepMessageResult {
  subject: string | null;
  body: string;
  /** true = ce texte vient d'être écrit : personne ne l'a encore vu. */
  redige?: boolean;
  /**
   * true = le texte reste trop proche d'un message antérieur à ce prospect, même après
   * une régénération. Il n'est PAS mis en cache ; le moteur d'envoi ne doit PAS l'envoyer ;
   * l'aperçu l'affiche avec ce drapeau.
   */
  tropProche?: boolean;
  /** true = le contrôle qualité a encore trouvé des défauts après une réécriture : jamais envoyé sans édition. */
  aRevoir?: boolean;
  defauts?: Defaut[];
}

function dedoublonner(textes: string[]): string[] {
  const vus = new Set<string>();
  const out: string[] = [];
  for (const t of textes) {
    const n = normaliserTexte(t || "");
    if (!n || vus.has(n)) continue;
    vus.add(n);
    out.push(t.trim());
  }
  return out;
}

/**
 * Textes déjà rédigés/envoyés à ce prospect AVANT l'étape courante :
 *  - lead_step_messages des étapes antérieures de la séquence (texte généré, celui que
 *    le moteur envoie) ;
 *  - outreach_messages réellement partis (sentAt non nul) de ce prospect, hors l'étape
 *    courante elle-même (messageType `step_N` / `step_N_…`).
 * Les étapes de la branche conditionnelle opposée sont exclues (`branchesExclusives`).
 * Une lecture ratée n'empêche pas la génération : on fait au mieux avec ce qui existe.
 */
async function chargerTextesAnterieurs(
  userId: string, leadId: number, steps: StepForMessage[] | undefined, index: number,
): Promise<string[]> {
  const textes: string[] = [];
  if (steps && index > 0) {
    for (let i = 0; i < index; i++) {
      // Branche opposée (ex. if_invite_accepted vs if_invite_not_accepted) : son texte ne
      // partira jamais avec celui-ci, inutile de s'en distinguer (faux positifs évités).
      if (branchesExclusives(steps[i].condition, steps[index].condition)) continue;
      try {
        const row = await storage.getLeadStepMessage(leadId, steps[i].id);
        if (row?.body) textes.push(row.body);
      } catch { /* lecture ratée : on continue */ }
    }
  }
  try {
    const envoyes = await storage.getOutreachMessages(userId, leadId);
    if (Array.isArray(envoyes)) {
      const courant = index >= 0 ? new RegExp(`^step_${index + 1}(_|$)`) : null;
      for (const m of envoyes) {
        if (!m?.sentAt || !m?.body) continue;
        if (courant && courant.test(String(m.messageType || ""))) continue;
        textes.push(m.body);
      }
    }
  } catch { /* lecture ratée : on continue */ }
  return textes;
}

/**
 * Noms propres communs à tous les messages pour ce prospect (nom, entreprise, ville,
 * expéditrice) : retirés avant la comparaison `tropProche`, sinon deux messages courts
 * différents se ressemblent par leurs seuls noms propres. Pure.
 */
export function neutresDuProspect(lead: any, expeditrice: Array<string | null | undefined> = []): string[] {
  const li = lead?.enrichedProfile?.linkedin;
  const ville = li?.raw?.city || li?.location;
  const out = [
    lead?.name, ...(String(lead?.name || "").split(/\s+/)),
    lead?.company, ville, ...(typeof ville === "string" ? ville.split(",") : []),
    ...expeditrice,
  ];
  return out.map((x) => (typeof x === "string" ? x.trim() : "")).filter((x) => x.length >= 2);
}

/** Nom du PROJET réel (jamais celui de la campagne, libellé interne : « Test »…), et si l'utilisatrice le dirige. */
async function structureDe(userId: string, campaign: any): Promise<{ nom: string; dirige: boolean }> {
  const nom: string = campaign?.projectName || "";
  if (campaign?.projectId == null) return { nom, dirige: false };
  try {
    const p: any = await storage.getProject(campaign.projectId, userId);
    return { nom: nom || p?.name || "", dirige: !!p && porteeDe(p) == null };
  } catch { return { nom, dirige: false }; } // projet illisible : rien n'est affirmé
}

export async function generateStepMessage(
  userId: string,
  opts: {
    lead: any; campaign: any; step: StepForMessage; useCache?: boolean; instructions?: string;
    /** Toutes les étapes de la séquence, dans l'ordre (rôle + textes antérieurs). */
    steps?: StepForMessage[];
    /** Textes antérieurs déjà connus de l'appelant (ex. générés plus haut dans le même aperçu). */
    previousTexts?: string[];
    /** Nom de famille de l'expéditrice (le prénom vient de founderName) — neutralisé pour la comparaison. */
    senderLastName?: string | null;
  },
): Promise<StepMessageResult> {
  const steps = opts.steps && opts.steps.length ? opts.steps : [opts.step];
  const index = Math.max(0, steps.findIndex((s) => s.id === opts.step.id));
  const role = roleDeTouche(steps, index);
  const anterieurs = dedoublonner([
    ...(await chargerTextesAnterieurs(userId, opts.lead.id, opts.steps, opts.steps ? index : -1)),
    ...(opts.previousTexts || []),
  ]);

  const founderName = opts.lead?.founderName || opts.campaign?.founderName || "";
  const ctx = { neutres: neutresDuProspect(opts.lead, [founderName, opts.senderLastName]) };

  let cached: any = opts.useCache !== false ? await storage.getLeadStepMessage(opts.lead.id, opts.step.id) : undefined;
  cached = rejuger(cached, { role, canal: opts.step.channel === "linkedin" ? "linkedin" : "email", entreprise: opts.lead?.company });
  // Un texte édité à la main est toujours respecté, brief ou pas : c'est l'utilisatrice qui l'a écrit.
  if (cached?.edited) return { subject: cached.subject ?? null, body: cached.body };

  // Aucun texte généré ne part sans brief actionnable (déclencheur réel). Un prospect antérieur
  // au brief en reçoit un ici ; ses textes en cache, écrits sans brief, sont alors réécrits.
  const { brief, cree } = await assurerBrief(userId, opts.lead, opts.campaign, steps.length);
  if (cree) cached = undefined;
  // Écrit dans une autre langue que la sienne (campagne en français, prospect britannique) : réécrit.
  // Retiré d'abord : si le nouveau texte n'est pas gardé (trop proche, IA en panne), l'ancien, que la
  // fiche ne montre plus, bloquerait la validation sans qu'on voie pourquoi.
  if (aReecrirePourLangue(cached, opts.lead, opts.campaign)) {
    await storage.deleteLeadStepMessage(opts.lead.id, opts.step.id);
    cached = undefined;
  }
  // Prospect déjà validé : un nouveau texte partirait sans avoir été lu. L'ancien est retenu, avec sa raison.
  const { langue } = langueDuProspect(opts.lead, opts.campaign);
  if (cached?.body && langue && cached.qualite !== "a_revoir" && messageHorsLangue(cached.body, langue)) {
    return { subject: cached.subject ?? null, body: cached.body, aRevoir: true, defauts: [{ code: "langue", raison: raisonHorsLangue(langue) }] };
  }

  // Un texte généré trop proche d'un message antérieur est régénéré. Un texte « à revoir » est
  // resservi avec son drapeau (aucun nouvel appel tant que l'utilisatrice n'a pas tranché).
  // Le projet n'est lu que si un texte gardé semble trop proche : l'aperçu reste rapide.
  const gardable = async () => !premierConflit(cached.body, anterieurs, ctx)
    || !premierConflit(cached.body, anterieurs, { ...ctx, structure: (await structureDe(userId, opts.campaign)).nom });
  if (cached && (await gardable())) {
    const aRevoir = resteARevoir(cached);
    return {
      subject: cached.subject ?? null, body: cached.body,
      ...(aRevoir ? { aRevoir: true, defauts: Array.isArray(cached.defauts) ? cached.defauts : [] } : {}),
    };
  }

  // Rang de la touche sur SA branche : sert l'angle prévu et la notion de premier contact.
  const rang = steps.slice(0, index).filter((s) => !branchesExclusives(s.condition, steps[index].condition)).length;
  const res = await redigerTouche(userId, {
    lead: opts.lead, campaign: opts.campaign, role, canal: opts.step.channel === "linkedin" ? "linkedin" : "email",
    brief, rang, intention: opts.step.intention || "", bodyTemplate: opts.step.bodyTemplate ?? null,
    previousTexts: anterieurs, instructions: opts.instructions ?? "", founderName, conflitCtx: ctx,
  });
  if (res.tropProche) {
    // Jamais en cache : le prochain passage régénérera au lieu de resservir un doublon.
    return { subject: res.subject, body: res.body, tropProche: true };
  }
  await storage.upsertLeadStepMessage({
    leadId: opts.lead.id, stepId: opts.step.id, subject: res.subject, body: res.body, edited: false,
    qualite: res.aRevoir ? "a_revoir" : "ok", defauts: res.defauts.length ? res.defauts : null,
  } as any);
  return {
    subject: res.subject, body: res.body, redige: true,
    ...(res.aRevoir ? { aRevoir: true, defauts: res.defauts } : {}),
  };
}

/**
 * Brief actionnable du prospect, ou BriefIncompletError.
 *  - Prospect antérieur au brief (`prospectBrief` nul) : le brief est généré une fois et
 *    enregistré, et ses textes non édités sont purgés (ils ont été écrits sans déclencheur).
 *  - Brief sans déclencheur mais note de l'utilisatrice sur la fiche : la note devient le
 *    déclencheur (« vu au salon X »), sans appel IA.
 */
async function assurerBrief(userId: string, lead: any, campaign: any, nbTouches: number): Promise<{ brief: BriefProspect; cree: boolean }> {
  let brief = lireBrief(lead?.prospectBrief);
  let cree = false;
  let modifie = false;
  // Un déclencheur qui a vieilli (ou qui n'a jamais été daté) n'est plus une raison d'écrire :
  // le brief est refait une fois, et ses textes en cache avec. Un brief corrigé à la main est
  // respecté : c'est l'utilisatrice qui a choisi ce fait.
  if (brief && !brief.edite && briefPerime(brief, new Date())) brief = null;
  if (!brief) {
    const projectId: number | null = campaign?.projectId ?? null;
    const preuves = projectId != null ? await storage.getProjectProofs(userId, projectId, "validated").catch(() => []) : [];
    brief = await genererBrief(userId, {
      lead, campaign, projectId, enrichText: enrichmentText(lead, lead?.enrichedProfile || {}),
      audit: safeAudit(lead?.auditNotes), preuves: preuves as any, nbTouches: Math.max(3, nbTouches),
    }).catch((e: any) => {
      console.error("[prospection] brief à la volée", lead?.id, e?.message || e);
      return null;
    });
    cree = modifie = !!brief;
  }
  const note = noteUtilisatrice(lead?.notes);
  if (!briefActionnable(brief) && note) {
    const r = appliquerEditionBrief(brief, { declencheur: { fait: note.slice(0, 400), source: "note" } }, []);
    const etaitEdite = (brief as BriefProspect | null)?.edite ?? false;
    if (r.ok) { brief = { ...r.brief, edite: etaitEdite }; modifie = true; }
  }
  if (modifie && brief) {
    await storage.updateLead(lead.id, userId, { prospectBrief: brief } as any).catch((e: any) =>
      console.error("[prospection] enregistrement du brief", lead?.id, e?.message));
    if (lead) lead.prospectBrief = brief;
  }
  if (cree) await storage.purgeUneditedLeadStepMessages(lead.id).catch(() => {});
  if (!briefActionnable(brief)) throw new BriefIncompletError(lead?.id);
  return { brief, cree };
}

/**
 * Rédige UNE touche à partir du brief, sans cache : génération, anti-doublon (une réécriture),
 * contrôle qualité couches 1 et 2 (une réécriture avec les raisons). Utilisée par
 * generateStepMessage (séquence) et par l'enrichissement (premières touches à valider).
 */
export async function redigerTouche(userId: string, a: {
  lead: any; campaign: any; role: RoleTouche; canal: Canal; brief: BriefProspect; rang: number;
  intention: string; bodyTemplate?: string | null; previousTexts: string[]; instructions: string;
  founderName: string; conflitCtx?: { neutres: string[] };
}): Promise<{ subject: string | null; body: string; defauts: Defaut[]; aRevoir: boolean; tropProche: boolean }> {
  const projectId: number | null = a.campaign?.projectId ?? null;
  // Langue du prospect (à défaut, celle de la campagne) : elle passe avant celle du brief (deviné par le modèle) et avant
  // la langue de travail du compte, qui ne vaut que pour ce que Naya écrit à l'utilisatrice.
  // Elle REMPLACE la langue de travail dans le contexte (`langueMessage`) : ajoutée en face d'elle,
  // elle ne l'emportait pas toujours (première touche d'Hamideh ressortie en français, 21 déc. 2026).
  const { langue } = langueDuProspect(a.lead, a.campaign);
  const brief: BriefProspect = langue ? { ...a.brief, langue } : a.brief;
  const langueMessage = langue ? { langueMessage: langue } : {};
  const { nom: projectName, dirige } = await structureDe(userId, a.campaign);
  const audit = safeAudit(a.lead?.auditNotes);

  // Preuve : uniquement une preuve VALIDÉE du même projet.
  let preuve: any = null;
  if (brief.preuveId != null) {
    const p: any = await storage.getProjectProof(brief.preuveId, userId).catch(() => undefined);
    if (p && p.status === "validated" && (projectId == null || p.projectId === projectId)) preuve = p;
  }
  // Apprentissage : exemples et règles acceptées du projet (jamais d'un autre).
  const [feedback, regles, envois] = await Promise.all([
    storage.getMessageFeedback(userId, projectId, { role: a.role, limit: 60 }).catch(() => []),
    projectId != null ? storage.getLearnedRules(userId, projectId, "acceptee").catch(() => []) : Promise.resolve([]),
    // Ce qui marche : les réponses des prospects de CE projet (jamais d'un autre).
    projectId != null ? storage.getEnvoisAccroches(userId, projectId).catch(() => []) : Promise.resolve([]),
  ]);
  // Un exemple dans une autre langue que celle du message tire la rédaction vers elle : il est écarté.
  const exemplesPossibles = langue ? (feedback as any[]).filter((f) => !messageHorsLangue(f?.final ?? "", langue)) : feedback;
  const exemples = choisirExemples(exemplesPossibles as any, a.role);
  const ceQuiMarche = blocCeQuiMarche(bilanAccroches(envois as any[]));
  const instructions = [a.instructions, ...(regles as any[]).map((r) => `- ${r.texte}`), ceQuiMarche].filter((x) => x && x.trim()).join("\n");
  const liensAutorises = [...liensDePreuve(preuve), ...((instructions.match(/https?:\/\/\S+/g)) || [])];
  // Ce que l'utilisatrice et les faits ont donné. Le brief est écrit par l'IA : seul son fait déclencheur
  // compte, sauf si elle l'a corrigé elle-même. Les messages d'exemple parlent d'autres offres.
  const sourcesChiffres = [
    a.campaign?.offer, a.campaign?.campaignBrief, a.instructions, ...(regles as any[]).map((r) => r.texte), a.intention, a.bodyTemplate,
    contexteProspect(a.lead, audit), brief.declencheur?.fait,
    ...(brief.edite ? [brief.raison, brief.proposition.contenu, ...brief.angles] : []),
    preuve ? texteDePreuve(preuve) : null,
  ].filter(Boolean).join("\n");
  const premiereTouche = a.rang === 0;
  // Un message attend des jours avant de partir : une durée y devient fausse. La date du salon la remplace.
  const salons = (await salonsDeRetenue(userId).catch(() => [])).filter((s) => s.statut !== "annule" && s.statut !== "ecarte");
  // Un message LinkedIn trop long n'est jamais coupé : le contrôle qualité le signale, l'IA le raccourcit.
  const tropLong = (d: Defaut[]) => a.canal === "linkedin" && d.some((x) => x.code === "trop_long");

  const ecrire = async (conflit: string | null, defauts: Defaut[], aRaccourcir: string | null = null) => {
    const prompt = buildStepPrompt({
      founderName: a.founderName, projectName, channel: a.canal, intention: a.intention,
      lead: a.lead, audit, instructions, role: a.role, brief, angle: angleDeTouche(brief, a.rang),
      preuveTexte: preuve ? texteDePreuve(preuve) : null, exemples, bodyTemplate: a.bodyTemplate ?? null,
      previousTexts: a.previousTexts, conflit, defautsACorriger: defauts,
      aRaccourcir, dirige,
    });
    const raw = await callClaudeWithContext({
      userId, projectId, userMessage: prompt, model: CLAUDE_MODELS.smart, max_tokens: 900, temperature: 0.6,
      destinataire: "tiers", ...langueMessage,
    });
    const p = parseJsonObject(raw);
    const brut = a.canal === "linkedin"
      ? sanitizeMessage(typeof p.body === "string" ? p.body : "")
      : sanitizeEmailBody(typeof p.body === "string" ? p.body : "");
    // « JMD » seul : le code complète le nom, une réécriture entière n'y ajoutait rien.
    const langueEcrite = langue ?? (messageHorsLangue(brut, "fr") ? "en" : "fr");
    const dater = (t: string) => corrigerDurees(t, { ecritLe: new Date(), salons, langue: langueEcrite })?.texte ?? t;
    const nommer = (t: string) => dater(completerNomStructure(t, projectName, langueEcrite));
    const body = nommer(brut);
    if (!body.trim()) {
      throw new Error(`redigerTouche: corps vide pour lead ${a.lead?.id} (réponse IA non parsable) — non mis en cache`);
    }
    const subject = a.canal === "email" && typeof p.subject === "string" ? nommer(sanitizeMessage(p.subject.trim())) || null : null;
    return { subject, body };
  };
  const controler = async (m: { subject: string | null; body: string }): Promise<Defaut[]> => {
    const code = controlerMessage({ role: a.role, canal: a.canal, body: m.body, subject: m.subject }, {
      entreprise: a.lead?.company ?? null, liensAutorises, premiereTouche, nomStructure: projectName || null, langue, sourcesChiffres,
    });
    if (code.length) return code;
    return relire({ userId, projectId, role: a.role, body: m.body, subject: m.subject, brief, premiereTouche, langue, intention: a.intention });
  };

  const ctx = { ...(a.conflitCtx ?? { neutres: [] }), structure: projectName };
  let m = await ecrire(null, []);
  let conflit = premierConflit(m.body, a.previousTexts, ctx);
  if (conflit) {
    m = await ecrire(conflit, []);
    if (premierConflit(m.body, a.previousTexts, ctx)) return { ...m, defauts: [], aRevoir: false, tropProche: true };
  }
  let defauts = await controler(m);
  // Dernière version sans vraie faute : elle reste si la réécriture demandée pour une réserve est pire.
  let secours: { subject: string | null; body: string; defauts: Defaut[] } | null = null;
  // Une réécriture avec les raisons ; une seconde seulement si le message LinkedIn reste trop long.
  for (let essai = 0; defauts.length && (essai === 0 || (essai === 1 && tropLong(defauts))); essai++) {
    if (!defauts.some(estBloquant)) secours = { ...m, defauts };
    m = await ecrire(null, defauts, tropLong(defauts) ? m.body : null);
    if (premierConflit(m.body, a.previousTexts, ctx)) {
      return secours ? { ...secours, aRevoir: false, tropProche: false } : { ...m, defauts: [], aRevoir: false, tropProche: true };
    }
    defauts = await controler(m);
  }
  const fautif = defauts.some(estBloquant);
  if (fautif && secours) return { ...secours, aRevoir: false, tropProche: false };
  return { ...m, defauts, aRevoir: fautif, tropProche: false };
}

function safeAudit(auditNotes: any): Record<string, string> {
  if (!auditNotes) return {};
  try { return typeof auditNotes === "string" ? JSON.parse(auditNotes) : auditNotes; } catch { return {}; }
}
