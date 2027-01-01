// La page d'un salon et son résumé, assemblés depuis ce qui est en base. PUR.
import { dernierJour, momentDe, nommeLeSalon, type ResumeSalon, type Suite, type VuePostSalon, type VueSalon } from "@shared/salons";
import { parisTodayString } from "../../utils/timezone";
import { rafraichir, type FicheSalon } from "./geste";
import { aEcrire, type Rencontre } from "./rencontres";
import { matiereDuSalon } from "./matiere";
import { raisonSalon } from "./retenue";
import { enOrdre } from "./suite";
import { partager, salonsAussi, type Voisinage } from "./voisins";

export interface FicheComplete extends FicheSalon { lieu: string | null; notes: string; photos: number[] }
export interface ProspectDuSalon { id: number; campagneId: number; nom: string; entreprise: string | null; valide: boolean; messages: string[] }
export interface DonneesVue {
  fiche: FicheComplete; aujourdhui: string; campagnes: Map<number, string>; enTrain: boolean;
  /** Prospects non archivés des campagnes liées, avec leurs premiers messages déjà écrits. */
  prospects: ProspectDuSalon[];
  /** Messages partis vers eux, tous sujets confondus. */
  envoyes: { leadId: number; texte: string; le: Date }[];
  rencontres: Rencontre[]; medias: Map<number, string>;
  /** Ses posts ; annulé, ceux qu'elle avait prévus elle-même et qui restent au calendrier. */
  posts: VuePostSalon[];
  /** Les salons voisins et leurs posts. `actuels` : proposé, où sont maintenant les posts déjà prévus. */
  voisinage?: Voisinage; actuels?: Map<number, { jour: string; heure: string }>;
  desinscrits?: Set<number>; tacheRestante?: VueSalon["tacheRestante"];
}

/** Annulé : Naya n'a rangé que ce qu'elle avait ajouté. */
export function quiReste(suite: Suite | null): { posts: number[]; tacheId: number | null } {
  const siennes = (suite?.lignes ?? []).flatMap((l) => (l.genre !== "jour" && l.repris ? [l] : []));
  return {
    posts: siennes.flatMap((l) => (l.genre === "post" && l.contentId !== null ? [l.contentId] : [])),
    tacheId: siennes.flatMap((l) => (l.genre === "messages" ? [l.tacheId] : []))[0] ?? null,
  };
}

/** La suite telle qu'elle se validerait maintenant : préparée il y a des jours, des posts ont bougé depuis. */
function suiteDuJour(o: DonneesVue, suite: Suite): Suite {
  const lignes = rafraichir(suite, o.fiche.jours, o.aujourdhui).lignes.map((l) => (l.genre === "post" && l.repris && l.contentId !== null ? { ...l, ...o.actuels?.get(l.contentId) } : l));
  return { lignes: enOrdre(partager({ lignes }, o.fiche, o.voisinage ?? { fiches: [], posts: [] }).lignes) };
}

/** Validé : les posts d'un salon voisin qui parlent aussi de celui-ci. */
function postsCommuns({ fiche: f, voisinage: v }: DonneesVue): VuePostSalon[] {
  return f.statut !== "suivi" || !v ? [] : v.posts.filter((p) => p.salonId !== f.id && salonsAussi(p, v.fiches, v.posts).some((s) => s.id === f.id))
    .map(({ id, role, titre, reseau, projet, jour, heure, etat, salonId }) => ({ id, role, titre, reseau, projet, jour, heure, etat, avec: v.fiches.find((s) => s.id === salonId)!.nom }));
}

const nomDe = (p: ProspectDuSalon) => p.entreprise?.trim() || p.nom;
const alpha = (a: { nom: string }, b: { nom: string }) => a.nom.localeCompare(b.nom, "fr", { sensitivity: "base" });

export function assemblerVue(o: DonneesVue): VueSalon {
  const { fiche: f, aujourdhui } = o;
  const photos = (ids: number[]) => ids.flatMap((id) => (o.medias.has(id) ? [{ id, url: o.medias.get(id)! }] : []));
  const contactes = new Set(o.envoyes.map((e) => e.leadId));
  const premiere = new Map<number, Date>();
  for (const e of o.envoyes) {
    if (!nommeLeSalon(e.texte, f.nom)) continue;
    const deja = premiere.get(e.leadId);
    if (!deja || e.le < deja) premiere.set(e.leadId, e.le);
  }
  // Elle a lu un jour qui n'est plus le bon, et rien sur ce salon depuis.
  const pourLesTextes = [aujourdhui, dernierJour(f)].sort()[0];
  const aPrevenir = (leadId: number) => {
    const c = f.changement;
    if (!c) return false;
    const siens = o.envoyes.filter((e) => e.leadId === leadId && nommeLeSalon(e.texte, f.nom));
    return !siens.some((e) => e.le.toISOString() >= c.le) && siens.some((e) => raisonSalon(e.texte, [f], { aujourdhui: pourLesTextes }));
  };
  const annonces = o.prospects.filter((p) => !contactes.has(p.id) && p.messages.some((m) => nommeLeSalon(m, f.nom)));
  const retenus = annonces.filter((p) => p.messages.some((m) => raisonSalon(m, [f], { aujourdhui })));

  // Prêts et justes, mais plus validés (après un retour en arrière) ou pas encore.
  const aValider = annonces.filter((p) => !p.valide && !retenus.includes(p));
  const lien = (p: ProspectDuSalon) => ({ leadId: p.id, campagneId: p.campagneId });

  const parLead = new Map(o.prospects.map((p) => [p.id, p]));
  const cochees = new Set(o.rencontres.flatMap((r) => (r.leadId != null ? [r.leadId] : [])));
  const personne = (p: ProspectDuSalon | undefined) => (p && p.entreprise?.trim() && p.entreprise.trim() !== p.nom ? p.nom : null);
  const rencontres = [
    ...o.rencontres.map((r) => ({
      id: r.id, leadId: r.leadId, campagneId: (r.leadId != null && parLead.get(r.leadId)?.campagneId) || null, nom: r.nom, personne: personne(r.leadId != null ? parLead.get(r.leadId) : undefined), vue: r.vue, notes: r.notes, photos: photos(r.photos),
      prevenue: r.leadId != null && premiere.has(r.leadId), message: r.message, canal: r.canal, envoyeLe: r.envoyeLe ? parisTodayString(r.envoyeLe) : null,
      desinscrit: r.leadId != null && !!o.desinscrits?.has(r.leadId),
    })),
    ...o.prospects.filter((p) => premiere.has(p.id) && !cochees.has(p.id)).map((p) => ({
      id: null, leadId: p.id, campagneId: p.campagneId, nom: nomDe(p), personne: personne(p), vue: false, notes: "", photos: [], prevenue: true, message: null, canal: null, envoyeLe: null, desinscrit: false,
    })),
  ].sort(alpha);

  const communs = postsCommuns(o).filter((p) => !o.posts.some((x) => x.id === p.id));
  // Un post commun s'écrit depuis la page de son salon : il n'est pas compté ici.
  const sansNotes = matiereDuSalon(f, o.rencontres, "apres").attend;
  const faire = aEcrire(f, aujourdhui, o.rencontres.filter((r) => r.leadId == null || !o.desinscrits?.has(r.leadId)), sansNotes ? [] : o.posts.filter((p) => p.etat === "a_rediger"));
  return {
    id: f.id, nom: f.nom, genre: f.genre, lieu: f.lieu, debut: f.debut, fin: f.fin, jours: [...f.jours].sort(), statut: f.statut, moment: momentDe(f, aujourdhui), notes: f.notes,
    campagnes: f.campagnes.flatMap((c) => (o.campagnes.has(c.id) ? [{ id: c.id, nom: o.campagnes.get(c.id)!, extrait: c.extrait }] : [])),
    suite: f.suite && f.statut === "propose" ? suiteDuJour(o, f.suite) : f.suite,
    signal: f.signal && { ...f.signal, campagne: o.campagnes.get(f.signal.campagneId) ?? "" }, changement: f.changement,
    prospection: {
      prevenues: o.prospects.filter((p) => premiere.has(p.id)).map((p) => {
        const le = premiere.get(p.id)!;
        return { leadId: p.id, campagneId: p.campagneId, nom: nomDe(p), le: parisTodayString(le), avant: aPrevenir(p.id) };
      }).sort(alpha),
      enAttente: annonces.length, retenus: retenus.map(lien), aValider: aValider.map(lien),
    },
    rencontres, photos: photos(f.photos), posts: communs.length ? [...o.posts, ...communs].sort((a, b) => ((a.jour ?? "") < (b.jour ?? "") ? -1 : 1)) : o.posts, aEcrire: faire.messages.length + faire.posts.length, enTrain: o.enTrain, tacheRestante: o.tacheRestante ?? null,
  };
}

export const resumer = (fiches: FicheSalon[], aujourdhui: string): ResumeSalon[] =>
  fiches.filter((f) => f.statut === "propose" || f.statut === "suivi")
    .map((f) => ({ id: f.id, nom: f.nom, genre: f.genre, jours: [...f.jours].sort(), statut: f.statut, moment: momentDe(f, aujourdhui), campagnes: f.campagnes.map((c) => c.id) }));
