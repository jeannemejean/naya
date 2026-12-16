// « Claire a signé » : Naya prépare le client, le projet et les trois premières tâches ;
// l'utilisatrice valide, ligne par ligne si elle veut (spec 2026-12-16 « suites de la prospection »).
// Rien n'est créé avant son clic. Les lignes se recalculent à chaque lecture : ni date passée, ni
// nom périmé.
import type { Client, Lead, Project } from "@shared/schema";
import type { CleTacheAccueil, LigneAccueil, VueAccueil } from "@shared/suites";
import { outilAValider, type BilanExecution, type OutilPropose } from "../agent/propositions";
import type { Refus } from "../taches/ecrire-tache";
import { joursTravaillesApres } from "./regles";

export const NOM_OUTIL_ACCUEIL = "accueillir_client";
/** Longue, car la proposition attend sa réponse ; la base exige une fin. */
const CENT_QUATRE_VINGTS_JOURS = 180 * 24 * 3600_000;

type Fiche = Pick<Lead, "id" | "name" | "company" | "email" | "stage" | "projectId" | "prospectionCampaignId">;
/** Tout le reste se relit sur la fiche ; seul le brief, long à écrire, est gardé. */
export interface ArgsAccueil { leadId: number; brief?: string; lignesRetenues?: number[] }
type PropositionLue = { statut: string | null; arguments: unknown; expireA: Date };

export interface DepsAccueil {
  actif(userId: string): boolean;
  lead(userId: string, leadId: number): Promise<Fiche | undefined>;
  jours(userId: string, maintenant: Date): Promise<{ aujourdhui: string; joursTravail: Set<string> }>;
  /** Projet du prospect, sinon de sa campagne, sinon le principal. */
  projetParent(userId: string, lead: Fiche): Promise<number | null>;
  projets(userId: string): Promise<Pick<Project, "id" | "name">[]>;
  clients(userId: string, parentProjectId: number): Promise<Pick<Client, "id" | "name">[]>;
  creerProjet(userId: string, donnees: Record<string, unknown>): Promise<{ id: number }>;
  creerClient(userId: string, donnees: Record<string, unknown>): Promise<{ id: number }>;
  creerTache(userId: string, donnees: Record<string, unknown>): Promise<{ ok: true; tache: { id: number } } | Refus>;
  rediger(userId: string, leadId: number): Promise<string>;
  propositions(userId: string): Promise<PropositionLue[]>;
  enAttente(userId: string, maintenant: Date): Promise<{ id: number; arguments: unknown }[]>;
  proposer(userId: string, args: ArgsAccueil, maintenant: Date): Promise<{ id: number } | { erreur: string }>;
  completer(userId: string, propositionId: number, args: ArgsAccueil): Promise<boolean>;
}

const TACHES: { cle: CleTacheAccueil; categorie: string; duree: number; titre: (contact: string, client: string) => string }[] = [
  { cle: "bienvenue", categorie: "trust", duree: 20, titre: (c) => `Envoyer le mail de bienvenue à ${c}` },
  { cle: "lancement", categorie: "trust", duree: 15, titre: (c) => `Caler l'appel de lancement avec ${c}` },
  { cle: "acces", categorie: "planning", duree: 30, titre: (_c, client) => `Rassembler les accès et documents de ${client}` },
];

const erreurSure = (e: any) => String(e?.message ?? e).split(/\bparams:/)[0].slice(0, 160);
const prenom = (nom: string) => nom.trim().split(/\s+/)[0];
const nomClient = (l: Pick<Fiche, "name" | "company">) => l.company?.trim() || l.name.trim();
const memeNom = (a: string, b: string) => a.trim().toLocaleLowerCase("fr") === b.trim().toLocaleLowerCase("fr");
const leadDe = (args: unknown) => Number((args as any)?.leadId);

/** PURE : toujours cinq lignes, dans le même ordre (l'indice est ce que l'écran coche). */
export function lignesAccueil(lead: Pick<Fiche, "name" | "company">, aujourdhui: string, joursTravail: Set<string>): LigneAccueil[] {
  const jours = joursTravaillesApres(aujourdhui, TACHES.length, joursTravail);
  const nom = nomClient(lead);
  return [
    { genre: "client", nom, contact: lead.company?.trim() ? prenom(lead.name) : null },
    { genre: "projet", nom },
    ...TACHES.map((t, i) => ({ genre: "tache" as const, cle: t.cle, jour: jours[i] ?? null })),
  ];
}

/** PURE : déjà proposée pour ce prospect ? « Non merci » compte ; une proposition expirée, non. */
export function dejaTraitee(propositions: PropositionLue[], leadId: number, maintenant: Date): boolean {
  return propositions.some((p) => leadDe(p.arguments) === leadId && p.statut !== "expiree"
    && !(p.statut === "en_attente" && p.expireA <= maintenant));
}

const enPreparation = new Set<number>();

/** À l'entrée dans « Signé ». La proposition est enregistrée d'abord, le brief suit. */
export async function preparerAccueil(
  userId: string, leadId: number, maintenant: Date, deps: DepsAccueil,
): Promise<"proposee" | "deja" | "pas_signe" | "inactif" | "refusee"> {
  if (!deps.actif(userId)) return "inactif";
  if (enPreparation.has(leadId)) return "deja";
  enPreparation.add(leadId);
  try {
    if ((await deps.lead(userId, leadId))?.stage !== "signed") return "pas_signe";
    if (dejaTraitee(await deps.propositions(userId), leadId, maintenant)) return "deja";
    const p = await deps.proposer(userId, { leadId }, maintenant);
    if ("erreur" in p) {
      console.error(`[suites] accueil du prospect ${leadId} refusé : ${p.erreur}`);
      return "refusee";
    }
    try {
      await deps.completer(userId, p.id, { leadId, brief: await deps.rediger(userId, leadId) });
    } catch (e) {
      console.error(`[suites] brief du prospect ${leadId} non gardé : ${erreurSure(e)}`); // écrit au clic
    }
    return "proposee";
  } finally {
    enPreparation.delete(leadId);
  }
}

/** Les propositions ouvertes dont le prospect est toujours « Signé », aux dates d'aujourd'hui. */
export async function accueilsEnAttente(userId: string, maintenant: Date, deps: DepsAccueil): Promise<VueAccueil[]> {
  if (!deps.actif(userId)) return [];
  const ouvertes = await deps.enAttente(userId, maintenant);
  if (!ouvertes.length) return [];
  const { aujourdhui, joursTravail } = await deps.jours(userId, maintenant);
  const vues: VueAccueil[] = [];
  for (const p of ouvertes) {
    const lead = await deps.lead(userId, leadDe(p.arguments));
    if (lead?.stage !== "signed") continue;
    vues.push({ propositionId: p.id, leadId: lead.id, nom: lead.name, lignes: lignesAccueil(lead, aujourdhui, joursTravail) });
  }
  return vues;
}

/** Crée ce qui est resté coché. Une ligne qui échoue n'arrête pas les autres. */
export async function executerAccueil(
  userId: string, args: ArgsAccueil, deps: DepsAccueil, maintenant: Date = new Date(),
): Promise<BilanExecution> {
  const bilan: BilanExecution = { reussis: [], echecs: [] };
  const lead = await deps.lead(userId, args.leadId);
  if (!lead) return { reussis: [], echecs: ["Prospect introuvable"] };
  const garde = (i: number) => !args.lignesRetenues || args.lignesRetenues.includes(i);
  const { aujourdhui, joursTravail } = await deps.jours(userId, maintenant);
  const lignes = lignesAccueil(lead, aujourdhui, joursTravail);
  const nom = nomClient(lead);
  const parent = await deps.projetParent(userId, lead);

  // Le projet d'abord : sans projet parent, le client se range dessous.
  let projetId: number | null = null;
  const faireProjet = async () => {
    const existant = (await deps.projets(userId)).find((p) => memeNom(p.name, nom));
    if (existant) { projetId = existant.id; return `Projet déjà là : ${nom}`; }
    const brief = args.brief?.trim() || await deps.rediger(userId, lead.id);
    projetId = (await deps.creerProjet(userId, {
      name: nom, type: "Client Project", projectKind: "client", clientName: nom, clientContact: lead.name.trim(), clientBrief: brief,
    })).id;
    return `Projet : ${nom}`;
  };
  let clientId: number | null = null;
  const faireClient = async () => {
    const sous = parent ?? projetId;
    if (sous == null) throw new Error("aucun projet pour ranger ce client");
    const existant = (await deps.clients(userId, sous)).find((c) => memeNom(c.name, nom));
    if (existant) { clientId = existant.id; return `Client déjà là : ${nom}`; }
    clientId = (await deps.creerClient(userId, {
      parentProjectId: sous, name: nom, contactName: lead.name.trim(), email: lead.email?.trim() || null, lifecycleStage: "onboarding",
    })).id;
    return `Client : ${nom}`;
  };
  const tenter = async (libelle: string, faire: () => Promise<string>) => {
    try {
      bilan.reussis.push(await faire());
    } catch (e) {
      console.error(`[suites] accueil du prospect ${lead.id}, « ${libelle} » : ${erreurSure(e)}`);
      bilan.echecs.push(libelle);
    }
  };

  if (garde(1)) await tenter(`Projet : ${nom}`, faireProjet);
  if (garde(0)) await tenter(`Client : ${nom}`, faireClient);
  for (const [i, t] of TACHES.entries()) {
    if (!garde(i + 2)) continue;
    const ligne = lignes[i + 2] as Extract<LigneAccueil, { genre: "tache" }>;
    const titre = t.titre(prenom(lead.name), nom);
    await tenter(titre, async () => {
      const surProjet = projetId ?? parent;
      // Pas de `leadId` : supprimer la fiche du prospect supprimerait l'accueil du client.
      const r = await deps.creerTache(userId, {
        title: titre, type: "admin", category: t.categorie, projectId: surProjet, clientId,
        ...(ligne.jour ? { scheduledDate: ligne.jour } : {}), estimatedDuration: t.duree, source: "accueil_client",
        actionData: surProjet ? { lien: `/projects/${surProjet}` } : null,
      });
      if (!r.ok) throw new Error(r.message);
      return titre;
    });
  }
  return bilan;
}

/** En français : le bilan générique des propositions. L'écran de la fiche a ses propres textes. */
const libelles = (lignes: LigneAccueil[], lead: Fiche) => lignes.map((l) => {
  if (l.genre === "client") return { libelle: "Client", avant: null, apres: l.contact ? `${l.nom} (contact : ${l.contact})` : l.nom };
  if (l.genre === "projet") return { libelle: "Projet", avant: null, apres: l.nom };
  const t = TACHES.find((x) => x.cle === l.cle)!;
  return { libelle: "Tâche", avant: null, apres: t.titre(prenom(lead.name), nomClient(lead)) };
});

export const OUTIL_ACCUEIL: OutilPropose = outilAValider<ArgsAccueil>({
  nom: NOM_OUTIL_ACCUEIL,
  description: "Propose de créer le client, le projet et les trois premières tâches d'un prospect qui vient de signer.",
  schema: {
    type: "object",
    properties: { leadId: { type: "integer" }, brief: { type: "string" } },
    required: ["leadId"],
  },
  dureeMs: CENT_QUATRE_VINGTS_JOURS,
  selectionnable: true,
  async apercu(ctx, args) {
    const { depsAccueil } = await import("./accueil-client-deps");
    if (!depsAccueil.actif(ctx.userId)) return { erreur: "fil_inactif" };
    const lead = await depsAccueil.lead(ctx.userId, args.leadId);
    if (lead?.stage !== "signed") return { erreur: "pas_signe" };
    const { aujourdhui, joursTravail } = await depsAccueil.jours(ctx.userId, ctx.maintenant);
    return {
      resume: `${lead.name} a signé : créer le client, le projet et les premières tâches`,
      changements: libelles(lignesAccueil(lead, aujourdhui, joursTravail), lead),
      empreinte: [{ table: "leads", id: lead.id, champs: { stage: "signed" } }],
    };
  },
  async executer(ctx, args) {
    const { depsAccueil } = await import("./accueil-client-deps");
    return executerAccueil(ctx.userId, args, depsAccueil, ctx.maintenant);
  },
});
