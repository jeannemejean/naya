// Les gestes de Claude sur Naya (specs 2026-12-21-claude-modifie-tout-etape-1 et -2) : lire, créer,
// modifier, ranger, restaurer, pour tous les éléments du catalogue. Ici, l'ordre des choses :
// tout vérifier (champs, puis contrôles en base), seulement ensuite écrire, puis journaliser un
// seul changement annulable. Les écritures elles-mêmes sont dans les adaptateurs (deps.ts), qui
// appellent les fonctions de l'écran.
import type { LigneJournal } from "../agent/depot";
import { ELEMENTS, GESTES_MAX, elementDe, verifierChamps, verifierLot, type Element, type NomElement } from "./catalogue";

/** Une ligne lue, aux noms de champs du catalogue, avec son id. */
export type Lu = { id: number } & Record<string, unknown>;

export interface FiltreLecture {
  projet?: number;
  ids?: number[];
  recherche?: string;
  ranges?: boolean;
  depuis?: string;
  jusqua?: string;
  liste?: number;
  tache?: number;
  limite: number;
}

/** Ce qu'une écriture a fait : de quoi l'annuler, son nom à l'écran, une phrase pour Claude. */
export interface Fait { lignes: LigneJournal[]; libelle: string; phrase: string }

type Valeurs = Record<string, unknown>;

export interface Adaptateur {
  lire(userId: string, filtre: FiltreLecture, maintenant: Date): Promise<Lu[]>;
  /** Refus avant toute écriture (propriété, jalon verrouillé, jour non travaillé…). null : ça passe. */
  controlerCreation?(userId: string, valeurs: Valeurs, maintenant: Date): Promise<string | null>;
  creer?(userId: string, valeurs: Valeurs, maintenant: Date): Promise<Fait>;
  controlerModification?(userId: string, id: number, valeurs: Valeurs, maintenant: Date): Promise<string | null>;
  modifier?(userId: string, id: number, valeurs: Valeurs, maintenant: Date): Promise<Fait>;
  controlerRangement?(userId: string, id: number, geste: "ranger" | "restaurer"): Promise<string | null>;
  ranger?(userId: string, id: number, maintenant: Date): Promise<Fait>;
  restaurer?(userId: string, id: number, maintenant: Date): Promise<Fait>;
}

export interface DepsGestes {
  adaptateurs: Record<NomElement, Adaptateur>;
  /** Un seul changement, annulable 24 h depuis Naya. Rend son id. */
  journaliser(userId: string, outil: string, resume: string, lignes: LigneJournal[]): Promise<number>;
  /** Remet l'état d'avant de ces lignes : une écriture a échoué en route. */
  remettre(userId: string, lignes: LigneJournal[]): Promise<void>;
}

export type Resultat = { ok: boolean; message: string };

// [le X, Singulier, pluriel, Aucun(e)]
const NOMS: Record<NomElement, [string, string, string, string]> = {
  projet: ["le projet", "Projet", "projets", "Aucun projet"],
  objectif: ["l'objectif", "Objectif", "objectifs", "Aucun objectif"],
  jalon: ["le jalon", "Jalon", "jalons", "Aucun jalon"],
  tache: ["la tâche", "Tâche", "tâches", "Aucune tâche"],
  liste: ["la liste", "Liste", "listes", "Aucune liste"],
  element_liste: ["l'élément de liste", "Élément de liste", "éléments de liste", "Aucun élément de liste"],
  note: ["la note", "Note", "notes", "Aucune note"],
  contenu: ["le contenu", "Contenu", "contenus", "Aucun contenu"],
  campagne: ["la campagne", "Campagne", "campagnes", "Aucune campagne"],
  marque: ["la marque", "Marque", "marques", "Aucune marque"],
  offre: ["l'offre", "Offre", "offres", "Aucune offre"],
  persona: ["le persona", "Persona", "personas", "Aucun persona"],
  client: ["le client", "Client", "clients", "Aucun client"],
  livrable: ["le livrable", "Livrable", "livrables", "Aucun livrable"],
  portail: ["la validation client", "Validation client", "validations client", "Aucune validation client"],
};

const VERBES = { creer: "créé", modifier: "modifié", ranger: "rangé", restaurer: "restauré" } as const;
const RIEN = { creer: "Rien n'a été créé.", modifier: "Rien n'a été modifié.", ranger: "Rien n'a été rangé.", restaurer: "Rien n'a été restauré." } as const;
const FAIT = "Fait. C'est visible dans Naya (bloc « Claude a changé » de l'accueil), et elle peut l'annuler pendant 24 h.";

function element(nom: unknown): { ok: true; el: Element } | { ok: false; message: string } {
  const el = elementDe(nom);
  return el ? { ok: true, el } : { ok: false, message: `Élément inconnu. Éléments : ${ELEMENTS.join(", ")} (naya_catalogue pour le détail).` };
}

const idValide = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 200);

// Les champs tels qu'elle les lit dans « Claude a changé » (Claude, lui, garde les noms du catalogue).
const LIBELLES: Record<string, string> = {
  note_statut: "note de statut", priorite: "priorité", categorie: "catégorie", budget_heures_jour: "heures par jour",
  client_nom: "nom du client", client_contact: "contact client", client_brief: "brief client", icone: "icône",
  mode_reussite: "mode de réussite", periode: "période", echeance: "échéance", date_cible: "date cible",
  terminee: "terminée", duree: "durée", premier_commentaire: "premier commentaire",
  type_activite: "type d'activité", modele: "modèle", parcours_client: "parcours client", mots_voix: "mots de la voix",
  mots_interdits: "mots à éviter", identite_visuelle: "identité visuelle", marques_reference: "marques de référence",
  priorite_du_moment: "priorité du moment", urgence_revenu: "urgence de revenu", objectif_revenu: "objectif de revenu",
  objectif_principal: "objectif principal", reussite: "réussite", defis: "défis", equipe: "équipe", taille_entreprise: "taille d'entreprise",
  declencheurs: "déclencheurs", etape: "étape", forfait_mensuel: "forfait mensuel", existe: "déjà en place",
};

function resume(nom: NomElement, geste: keyof typeof VERBES, faits: Fait[], champs: string[] = []): string {
  const [le, , pluriel] = NOMS[nom];
  const quoi = faits.length === 1
    ? `${le} « ${faits[0].libelle} »`
    : `${faits.length} ${pluriel} : ${faits.slice(0, 3).map((f) => `« ${f.libelle} »`).join(", ")}${faits.length > 3 ? ` et ${faits.length - 3} autres` : ""}`;
  return `Claude a ${VERBES[geste]} ${quoi}${champs.length ? ` (${champs.map((c) => LIBELLES[c] ?? c).join(", ")})` : ""}`;
}

/** Écrit dans l'ordre ; à la première écriture ratée, remet les précédentes et rend l'erreur. */
async function ecrireTout(
  deps: DepsGestes, userId: string, nom: NomElement, geste: keyof typeof VERBES,
  etapes: Array<{ prefixe: string; ecrire: () => Promise<Fait> }>,
): Promise<{ ok: true; faits: Fait[] } | { ok: false; message: string }> {
  const faits: Fait[] = [];
  for (const e of etapes) {
    try {
      faits.push(await e.ecrire());
    } catch (err) {
      await deps.remettre(userId, faits.flatMap((f) => f.lignes)).catch((x) =>
        console.error(`[gestes] remise après échec (${nom}, ${geste}) :`, message(x)));
      return { ok: false, message: `${e.prefixe} : l'écriture a échoué (${message(err)}). ${RIEN[geste]}` };
    }
  }
  return { ok: true, faits };
}

async function terminer(deps: DepsGestes, userId: string, nom: NomElement, geste: keyof typeof VERBES, faits: Fait[], champs: string[] = []): Promise<Resultat> {
  await deps.journaliser(userId, `connecteur:${geste}`, resume(nom, geste, faits, champs), faits.flatMap((f) => f.lignes));
  return { ok: true, message: [FAIT, ...faits.map((f) => `- ${f.phrase}`)].join("\n") };
}

// ── Lire ───────────────────────────────────────────────────────────────────────────────

export interface ArgsLire {
  element: unknown; projet?: unknown; ids?: unknown; recherche?: unknown; ranges?: unknown;
  depuis?: unknown; jusqua?: unknown; liste?: unknown; tache?: unknown; limite?: unknown;
}

export async function lire(deps: DepsGestes, userId: string, a: ArgsLire, maintenant: Date): Promise<Resultat> {
  const e = element(a.element);
  if (!e.ok) return e;
  const nom = e.el.nom;
  if (a.ranges === true && e.el.gestes.ranger !== null) return { ok: false, message: `${NOMS[nom][1]} : ne se range pas, il n'y a rien de rangé à lire.` };
  const filtre: FiltreLecture = { limite: idValide(a.limite) ? Math.min(a.limite, GESTES_MAX) : GESTES_MAX };
  if (idValide(a.projet)) filtre.projet = a.projet;
  if (idValide(a.liste)) filtre.liste = a.liste;
  if (idValide(a.tache)) filtre.tache = a.tache;
  if (Array.isArray(a.ids)) filtre.ids = a.ids.filter(idValide).slice(0, GESTES_MAX);
  if (typeof a.recherche === "string" && a.recherche.trim()) filtre.recherche = a.recherche.trim().slice(0, 100);
  if (a.ranges === true) filtre.ranges = true;
  if (typeof a.depuis === "string") filtre.depuis = a.depuis;
  if (typeof a.jusqua === "string") filtre.jusqua = a.jusqua;
  const lus = await deps.adaptateurs[nom].lire(userId, filtre, maintenant);
  if (lus.length === 0) return { ok: true, message: `${NOMS[nom][3]} trouvé${NOMS[nom][3].startsWith("Aucune") ? "e" : ""}.` };
  const plus = lus.length >= filtre.limite ? `\n(Peut-être d'autres : affine avec projet, recherche, depuis/jusqua ou ids.)` : "";
  return { ok: true, message: `${lus.length} ${lus.length > 1 ? NOMS[nom][2] : NOMS[nom][1].toLowerCase()} :\n${lus.map((l) => JSON.stringify(l)).join("\n")}${plus}` };
}

// ── Créer ──────────────────────────────────────────────────────────────────────────────

export async function creer(deps: DepsGestes, userId: string, a: { element: unknown; elements: unknown }, maintenant: Date): Promise<Resultat> {
  const e = element(a.element);
  if (!e.ok) return e;
  const { el } = e;
  const [, Nom, pluriel] = NOMS[el.nom];
  const ad = deps.adaptateurs[el.nom];
  if (el.gestes.creer !== null || !ad.creer) return { ok: false, message: `${Nom} : la création est fermée. ${el.gestes.creer ?? ""}`.trim() };
  const lot = verifierLot(a.elements, pluriel.replace(/s$/, ""));
  if (lot) return { ok: false, message: `${lot} ${RIEN.creer}` };
  const liste = a.elements as unknown[];

  const valeurs: Valeurs[] = [];
  for (const [i, brut] of liste.entries()) {
    const v = verifierChamps(el, "creer", brut);
    if (!v.ok) return { ok: false, message: `${Nom} ${i + 1} : ${v.erreur} ${RIEN.creer}` };
    valeurs.push(v.valeurs);
  }
  for (const [i, v] of valeurs.entries()) {
    const refus = ad.controlerCreation ? await ad.controlerCreation(userId, v, maintenant) : null;
    if (refus) return { ok: false, message: `${Nom} ${i + 1} : ${refus} ${RIEN.creer}` };
  }
  const r = await ecrireTout(deps, userId, el.nom, "creer",
    valeurs.map((v, i) => ({ prefixe: `${Nom} ${i + 1}`, ecrire: () => ad.creer!(userId, v, maintenant) })));
  return r.ok ? terminer(deps, userId, el.nom, "creer", r.faits) : r;
}

// ── Modifier ───────────────────────────────────────────────────────────────────────────

/** Les ids d'un lot : entiers positifs, chacun une seule fois. Rend l'erreur, préfixée. */
function verifierIds(ids: unknown[], Nom: string, rien: string): string | null {
  const vus = new Set<number>();
  for (const [i, id] of ids.entries()) {
    if (!idValide(id)) return `${Nom} ${i + 1} : id manquant ou faux (un nombre lu par naya_lire). ${rien}`;
    if (vus.has(id)) return `${Nom} ${i + 1} : #${id} est déjà dans cet appel. ${rien}`;
    vus.add(id);
  }
  return null;
}

export async function modifier(deps: DepsGestes, userId: string, a: { element: unknown; modifications: unknown }, maintenant: Date): Promise<Resultat> {
  const e = element(a.element);
  if (!e.ok) return e;
  const { el } = e;
  const [, Nom, pluriel] = NOMS[el.nom];
  const ad = deps.adaptateurs[el.nom];
  if (el.gestes.modifier !== null || !ad.modifier) return { ok: false, message: `${Nom} : la modification est fermée. ${el.gestes.modifier ?? ""}`.trim() };
  const lot = verifierLot(a.modifications, pluriel.replace(/s$/, ""));
  if (lot) return { ok: false, message: `${lot} ${RIEN.modifier}` };
  const liste = (a.modifications as unknown[]).map((m) => (m && typeof m === "object" ? (m as { id?: unknown; champs?: unknown }) : {}));
  const ids = verifierIds(liste.map((m) => m.id), Nom, RIEN.modifier);
  if (ids) return { ok: false, message: ids };

  const voulus: Array<{ id: number; valeurs: Valeurs }> = [];
  for (const [i, m] of liste.entries()) {
    const v = verifierChamps(el, "modifier", m.champs);
    if (!v.ok) return { ok: false, message: `${Nom} ${i + 1} (#${m.id}) : ${v.erreur} ${RIEN.modifier}` };
    voulus.push({ id: m.id as number, valeurs: v.valeurs });
  }
  for (const [i, m] of voulus.entries()) {
    const refus = ad.controlerModification ? await ad.controlerModification(userId, m.id, m.valeurs, maintenant) : null;
    if (refus) return { ok: false, message: `${Nom} ${i + 1} (#${m.id}) : ${refus} ${RIEN.modifier}` };
  }
  const r = await ecrireTout(deps, userId, el.nom, "modifier",
    voulus.map((m, i) => ({ prefixe: `${Nom} ${i + 1} (#${m.id})`, ecrire: () => ad.modifier!(userId, m.id, m.valeurs, maintenant) })));
  if (!r.ok) return r;
  const champs = Array.from(new Set(voulus.flatMap((m) => Object.keys(m.valeurs))));
  return terminer(deps, userId, el.nom, "modifier", r.faits, champs);
}

// ── Ranger, restaurer ──────────────────────────────────────────────────────────────────

async function rangement(deps: DepsGestes, userId: string, geste: "ranger" | "restaurer", a: { element: unknown; ids: unknown }, maintenant: Date): Promise<Resultat> {
  const e = element(a.element);
  if (!e.ok) return e;
  const { el } = e;
  const [, Nom, pluriel] = NOMS[el.nom];
  const ad = deps.adaptateurs[el.nom];
  const ecrire = geste === "ranger" ? ad.ranger : ad.restaurer;
  if (el.gestes.ranger !== null || !ecrire) return { ok: false, message: `${Nom} : ne se range pas. ${el.gestes.ranger ?? ""}`.trim() };
  const lot = verifierLot(a.ids, pluriel.replace(/s$/, ""));
  if (lot) return { ok: false, message: `${lot} ${RIEN[geste]}` };
  const ids = a.ids as unknown[];
  const faux = verifierIds(ids, Nom, RIEN[geste]);
  if (faux) return { ok: false, message: faux };
  for (const [i, id] of (ids as number[]).entries()) {
    const refus = ad.controlerRangement ? await ad.controlerRangement(userId, id, geste) : null;
    if (refus) return { ok: false, message: `${Nom} ${i + 1} (#${id}) : ${refus} ${RIEN[geste]}` };
  }
  const r = await ecrireTout(deps, userId, el.nom, geste,
    (ids as number[]).map((id, i) => ({ prefixe: `${Nom} ${i + 1} (#${id})`, ecrire: () => ecrire(userId, id, maintenant) })));
  return r.ok ? terminer(deps, userId, el.nom, geste, r.faits) : r;
}

export const ranger = (deps: DepsGestes, userId: string, a: { element: unknown; ids: unknown }, maintenant: Date) =>
  rangement(deps, userId, "ranger", a, maintenant);
export const restaurer = (deps: DepsGestes, userId: string, a: { element: unknown; ids: unknown }, maintenant: Date) =>
  rangement(deps, userId, "restaurer", a, maintenant);
