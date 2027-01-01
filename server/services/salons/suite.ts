// La suite d'un salon : annonces, jour bloqué, messages et posts d'après. PUR. L'IA dit quels posts et tâches
// existants parlent du salon et propose des idées ; les dates, les rôles et les remplacements se décident ici.
import { lundiDe, type EtatPost } from "@shared/atelier";
import { dernierJour, plusJours, premierJour, type GenreSalon, type LigneSuite, type LignePost, type RoleSalon, type Suite } from "@shared/salons";

export interface PostExistant { id: number; projetId: number; titre: string; reseau: string; format: string; jour: string; heure: string; etat: EtatPost; campagne: boolean }
export interface TacheExistante { id: number; titre: string; jour: string; heure: string | null; faite: boolean }
export interface Idee { titre: string; idee: string }
/** Ce que l'IA a reconnu sur un compte. */
export interface LectureCompte { posts: number[]; visites: number[]; messages: number | null; annonce: Idee | null; apres: Idee | null; apresAnglais: Idee | null }
export interface Compte { projetId: number; nom: string; posts: PostExistant[]; taches: TacheExistante[]; lecture: LectureCompte; anglais: boolean }
export interface SalonASuivre { nom: string; genre: GenreSalon; debut: string; fin: string; jours: string[] }

/** Quand poser l'annonce de chaque compte : pas toutes le même jour. */
const AVANT = [4, 2, 3], AVANT_MAX = 10;
const APRES = 4, APRES_ANGLAIS = 6, APRES_MAX = 12;

function plusFrequent<T extends string>(l: T[]): T | null {
  const n = new Map<T, number>();
  for (const x of l) n.set(x, (n.get(x) ?? 0) + 1);
  return Array.from(n).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
const mediane = (l: number[]) => { const t = [...l].sort((a, b) => a - b); return t.length ? t[Math.floor((t.length - 1) / 2)] : 0; };
const VIDEOS = ["story", "reel", "trial_reel", "short", "feed_video", "article"];

export const titreMessages = (s: Pick<SalonASuivre, "nom" | "genre">) =>
  s.genre === "voyage" ? `Écrire aux personnes rencontrées : ${s.nom}` : `Écrire aux marques rencontrées à ${s.nom}`;

/** Le premier jour travaillé après `jour`. */
export function jourTravailleApres(jour: string, estTravaille: (iso: string) => boolean): string {
  let d = plusJours(jour, 1);
  for (let i = 0; i < 60 && !estTravaille(d); i++) d = plusJours(d, 1);
  return d;
}

export function construireSuite(o: { salon: SalonASuivre; aujourdhui: string; comptes: Compte[]; estTravaille: (iso: string) => boolean }): Suite {
  const { salon, aujourdhui, comptes, estTravaille } = o;
  const premier = premierJour(salon), dernier = dernierJour(salon);
  const reprise = jourTravailleApres(dernier, estTravaille);
  const demain = plusJours(aujourdhui, 1);
  const role = (jour: string): RoleSalon => (jour < premier ? "annonce" : jour > dernier ? "apres" : "jour");
  const lignes: LigneSuite[] = [];
  const cedes = new Set<number>();

  comptes.forEach((c, rang) => {
    const dits = c.posts.filter((p) => c.lecture.posts.includes(p.id));
    const base = { projetId: c.projetId, projet: c.nom };
    for (const p of dits.filter((p) => p.etat !== "publie")) {
      lignes.push({
        cle: `post-${p.id}`, genre: "post", role: role(p.jour), ...base, reseau: p.reseau, format: p.format, jour: p.jour, heure: p.heure,
        titre: p.titre, idee: "", langue: null, contentId: p.id, repris: true, remplace: null,
      });
    }

    const reseau = c.posts.some((p) => p.reseau === "linkedin") ? "linkedin" : plusFrequent(c.posts.map((p) => p.reseau)) ?? "linkedin";
    const duReseau = c.posts.filter((p) => p.reseau === reseau);
    const format = plusFrequent(duReseau.map((p) => p.format).filter((f) => !VIDEOS.includes(f))) ?? (reseau === "linkedin" ? "text" : "feed_image");
    const heureUsuelle = plusFrequent(duReseau.map((p) => p.heure)) ?? (reseau === "linkedin" ? "08:30" : "19:00");
    const poses: string[] = [], recules: string[] = [];
    const occupe = (jour: string) => poses.includes(jour) || duReseau.some((p) => p.jour === jour && !cedes.has(p.id));

    const ajouter = (r: "annonce" | "apres", idee: Idee | null, voulu: string, de: string, a: string, langue: "en" | null) => {
      if (!idee || de > a) return;
      const place = trouverPlace(voulu, de, a);
      if (!place) return;
      poses.push(place.jour);
      lignes.push({
        cle: `${r}-${c.projetId}${langue ? `-${langue}` : ""}`, genre: "post", role: r, ...base, reseau, format, jour: place.jour, heure: place.heure,
        titre: idee.titre, idee: idee.idee, langue, contentId: null, repris: false, remplace: place.remplace,
      });
    };

    /** Semaine déjà pleine : la place d'un sujet pas encore écrit. Sinon le jour libre le plus proche de celui voulu. */
    const trouverPlace = (voulu: string, de: string, a: string): { jour: string; heure: string; remplace: LignePost["remplace"] } | null => {
      const parSemaine = new Map<string, number>();
      for (const p of duReseau) parSemaine.set(lundiDe(p.jour), (parSemaine.get(lundiDe(p.jour)) ?? 0) + 1);
      const cette = lundiDe(voulu);
      const habitude = mediane(Array.from(parSemaine).filter(([s]) => s !== cette).map(([, n]) => n));
      if (habitude > 0 && (parSemaine.get(cette) ?? 0) >= habitude) {
        const sujet = duReseau.filter((p) => p.etat === "a_rediger" && !p.campagne && !dits.includes(p) && !cedes.has(p.id) && lundiDe(p.jour) === cette && p.jour >= de && p.jour <= a)
          .sort((x, y) => ecart(x.jour, voulu) - ecart(y.jour, voulu))[0];
        if (sujet) {
          let vers = plusJours(sujet.jour, 7);
          for (let i = 0; i < 8 && (occupe(vers) || recules.includes(vers) || (vers >= premier && vers <= dernier)); i++) vers = plusJours(vers, 7);
          cedes.add(sujet.id); recules.push(vers);
          return { jour: sujet.jour, heure: sujet.heure, remplace: { id: sujet.id, titre: sujet.titre, vers } };
        }
      }
      const jours: string[] = [];
      for (let d = de; d <= a; d = plusJours(d, 1)) if (!occupe(d)) jours.push(d);
      const ouvres = jours.filter(estTravaille);
      const jour = (ouvres.length ? ouvres : jours).sort((x, y) => ecart(x, voulu) - ecart(y, voulu) || (x < y ? 1 : -1))[0];
      return jour ? { jour, heure: heureUsuelle, remplace: null } : null;
    };

    if (!dits.some((p) => role(p.jour) === "annonce")) {
      const de = [demain, plusJours(premier, -AVANT_MAX)].sort()[1];
      ajouter("annonce", c.lecture.annonce, plusJours(premier, -(AVANT[rang] ?? 3)), de, plusJours(premier, -1), null);
    }
    const de = [demain, plusJours(reprise, 1)].sort()[1], a = plusJours(dernier, APRES_MAX);
    if (!dits.some((p) => role(p.jour) === "apres")) ajouter("apres", c.lecture.apres, plusJours(dernier, APRES), de, a, null);
    if (c.anglais) ajouter("apres", c.lecture.apresAnglais, plusJours(dernier, APRES_ANGLAIS), de, a, "en");
  });

  const visites = comptes.flatMap((c) => c.taches.filter((t) => c.lecture.visites.includes(t.id) && !t.faite));
  for (const jour of Array.from(new Set(salon.jours)).sort()) {
    const v = visites.find((t) => t.jour === jour);
    lignes.push({ cle: `jour-${jour}`, genre: "jour", jour, visite: v ? { id: v.id, titre: v.titre, heure: v.heure } : null });
  }
  const prevue = comptes.flatMap((c) => c.taches.filter((t) => t.id === c.lecture.messages && !t.faite && t.jour > dernier)).sort((x, y) => (x.jour < y.jour ? -1 : 1))[0];
  lignes.push({ cle: "messages", genre: "messages", jour: prevue?.jour ?? reprise, tacheId: prevue?.id ?? null, repris: !!prevue, titre: prevue?.titre ?? titreMessages(salon) });

  return { lignes: enOrdre(lignes) };
}

/** Le jour d'abord, puis ses posts : l'ordre dans lequel elle le vivra. */
export function enOrdre(lignes: LigneSuite[]): LigneSuite[] {
  const ordre = (l: LigneSuite) => `${l.jour} ${l.genre === "post" ? l.heure : "00:00"} ${l.cle}`;
  return [...lignes].sort((x, y) => (ordre(x) < ordre(y) ? -1 : 1));
}

const ecart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b));
