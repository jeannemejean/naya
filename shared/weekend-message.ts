// « Voir du monde » : à qui, quand, et le message sans IA. Partagé : le serveur l'écrit au moment du
// choix, l'écran le réécrit si le créneau a bougé depuis. Module pur.
import type { Language } from "./language";
import type { Weekend } from "./weekend";

export const uneLigne = (s: string) => s.replace(/\s+/g, " ").trim();
/** Par caractères entiers : un émoji coupé en deux ne s'écrit pas en base. */
export const couper = (s: string, n: number) => Array.from(s).slice(0, n).join("");

// ─── À qui ───────────────────────────────────────────────────────────────────────────────

const NOM_MAX = 60;
const SEPARATEURS = /\s*(?:,|&|\+|\s(?:et|and)\s)\s*/i;
const NOM = /^\p{Lu}[\p{L}\p{M}'’.-]*(?: \p{Lu}[\p{L}\p{M}'’.-]*){0,2}$/u;
/** Le téléphone met une majuscule au premier mot : « Mes parents », « Copines » ne sont pas des prénoms. */
const PAS_UN_NOM = new Set(("ma mon mes ta ton tes sa son ses notre nos la le les l un une des my our the a an some "
  + "parents ami amie amis amies copain copine copains copines famille voisin voisine voisins voisines collègue collègues "
  + "quelqu'un personne friend friends family neighbour neighbours neighbor neighbors colleague colleagues someone anyone").split(" "));
export const motCommun = (mot: string) => PAS_UN_NOM.has(mot.toLowerCase().replace(/’/g, "'"));

/** `qui` sur une ligne, ses morceaux, et `nom` seulement si ce sont un ou des prénoms. */
export function lireQui(qui: string | null | undefined): { dit: string; parts: string[]; nom: string | null } {
  const dit = uneLigne(qui ?? "");
  const parts = dit.split(SEPARATEURS).filter(Boolean);
  const estNom = parts.length > 0 && Array.from(dit).length <= NOM_MAX
    && parts.every((p) => NOM.test(p) && !p.split(" ").some(motCommun));
  return { dit, parts, nom: estNom ? dit : null };
}

// ─── Quand ───────────────────────────────────────────────────────────────────────────────

/** « samedi », ou « aujourd'hui » quand c'est le cas. Jours AAAA-MM-JJ. */
export function nomDuJour(jour: string, aujourdhui: string, langue: Language): string {
  if (jour === aujourdhui) return langue === "en" ? "today" : "aujourd'hui";
  return new Intl.DateTimeFormat(langue === "en" ? "en-GB" : "fr-FR", { weekday: "long", timeZone: "UTC" }).format(new Date(`${jour}T12:00:00Z`));
}

/** « 15 h 30 », « 3:30 pm ». */
export function heureDite(heure: string, langue: Language): string {
  const [h, m] = heure.split(":").map(Number);
  const mm = String(m).padStart(2, "0");
  if (langue === "en") return `${h % 12 || 12}${m ? `:${mm}` : ""} ${h < 12 ? "am" : "pm"}`;
  return `${h} h${m ? ` ${mm}` : ""}`;
}

/** Le moment dont parle un message (`detail.messagePour`). */
export const momentEcrit = (jour: string, heure: string) => `${jour} ${heure}`;

// ─── Le message ──────────────────────────────────────────────────────────────────────────

/** `jour` tel qu'il se dit (voir `nomDuJour`), `heure` HH:MM, `nom` tel que `lireQui` le rend. */
export function messageType({ nom, quoi, jour, heure, langue }: { nom?: string | null; quoi: string | null; jour: string; heure: string; langue: Language }): string {
  const idee = quoi && couper(uneLigne(quoi), 100), a = nom ? ` ${nom}` : "";
  if (langue === "en") {
    return `Hey${a}, what are you up to ${jour === "today" ? jour : `on ${jour}`} around ${heureDite(heure, langue)}? I'd love to see you.${idee ? ` My idea: ${idee}.` : ""}`;
  }
  return `Coucou${a}, tu fais quoi ${jour} vers ${heureDite(heure, langue)} ? J'ai très envie de te voir.${idee ? ` Mon idée : ${idee}.` : ""}`;
}

/** Le message à copier : celui déjà écrit s'il parle bien du créneau tel qu'il est maintenant, sinon le message type. */
export function messageDuMoment(w: Weekend, aujourdhui: string, langue: Language): string {
  const { message, messagePour, qui, quoi } = w.detail;
  const jour = w.jour ?? w.samedi, heure = w.heure ?? "15:00";
  if (message?.trim() && messagePour === momentEcrit(jour, heure)) return message.trim();
  return messageType({ nom: lireQui(qui).nom, quoi: quoi ?? null, jour: nomDuJour(jour, aujourdhui, langue), heure, langue });
}
