// Veille AO : le passage quotidien, à 06:49 heure de Paris, pour les utilisatrices inscrites.
//
// Inscription : VEILLE_AO_USERS (voir etat.ts).
//
// Un tour toutes les 5 minutes ; le passage du jour part au premier tour après 06:49 (Paris),
// rattrapé jusqu'à midi si le serveur redémarrait pile à l'heure. Un seul tour à la fois ;
// les erreurs sont journalisées, jamais levées.
import { lancerVeilleAO, passageAbouti, type BilanVeilleAO, type DepsVeilleAO } from "./pipeline";
import { utilisatricesVeilleAO } from "./etat";
import { suivrePassage } from "../fil/etat-taches-fond";
import { passage } from "../../arret-propre";

export { utilisatricesVeilleAO };

export const HEURE_VEILLE_AO = { heure: 6, minute: 49 };
const FIN_RATTRAPAGE_MINUTES = 12 * 60;


export function heureParis(d: Date): { jour: string; minutes: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Paris", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return { jour: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

export function doitLancer(maintenant: Date, dernierJour: string | null): boolean {
  const { jour, minutes } = heureParis(maintenant);
  const debut = HEURE_VEILLE_AO.heure * 60 + HEURE_VEILLE_AO.minute;
  return jour !== dernierJour && minutes >= debut && minutes < FIN_RATTRAPAGE_MINUTES;
}

// Jour du dernier passage RÉELLEMENT parti et abouti, par utilisatrice. Un passage refusé (un
// passage manuel tournait déjà) ou qui a planté ne compte pas : il est retenté au tour suivant
// (dans la fenêtre 06:49 à midi).
const derniersJours = new Map<string, string>();
let tourEnCours = false;

/** Un passage est-il à lancer maintenant ? (aucun tour en cours, et au moins une utilisatrice sans passage du jour) */
export function passageDu(maintenant: Date, users: string[]): boolean {
  return !tourEnCours && usersDus(maintenant, users).length > 0;
}

/** Les utilisatrices dont le passage du jour reste à faire à cet instant. */
export function usersDus(maintenant: Date, users: string[]): string[] {
  return users.filter((u) => doitLancer(maintenant, derniersJours.get(u) ?? null));
}

export function _reinitialiserVeilleAO(): void { derniersJours.clear(); tourEnCours = false; }

/** Un tour du planificateur. Renvoie les bilans des passages tentés, sinon null. */
export async function tourVeilleAO(
  maintenant: Date, deps: DepsVeilleAO, users: string[],
  /** Après un passage abouti (premiers jets du jour). Ses erreurs ne touchent pas le passage. */
  apresPassage?: (userId: string, maintenant: Date) => Promise<unknown>,
): Promise<Record<string, BilanVeilleAO | null> | null> {
  if (tourEnCours) return null;
  const aLancer = users.filter((u) => doitLancer(maintenant, derniersJours.get(u) ?? null));
  if (aLancer.length === 0) return null;
  tourEnCours = true;
  const jour = heureParis(maintenant).jour;
  const bilans: Record<string, BilanVeilleAO | null> = {};
  try {
    for (const u of aLancer) {
      try {
        const b = await lancerVeilleAO(u, deps, { maintenant });
        bilans[u] = b;
        // Jour marqué fait seulement si le passage est parti ET allé au bout sans planter.
        if (passageAbouti(b)) {
          derniersJours.set(u, jour);
          if (apresPassage) {
            await apresPassage(u, maintenant).catch((e: any) => console.error(`[veille-ao] ${u} : premiers jets :`, e?.message ?? e));
          }
        } else if (b) console.error(`[veille-ao] ${u} : passage interrompu (${b.erreursSources.join(" ; ")}), retenté au prochain tour`);
        if (b) {
          console.log(`[veille-ao] ${u} : ${b.nouveaux} nouveaux, ${b.rafraichis} rafraîchis, ${b.modifies} modifiés, ${b.examines} examinés, ${b.coutEur.toFixed(3)} €${b.erreursSources.length ? ` (sources en erreur : ${b.erreursSources.join(" ; ")})` : ""}`);
        }
      } catch (e: any) {
        console.error(`[veille-ao] ${u} :`, e?.message ?? e);
      }
    }
  } finally {
    tourEnCours = false;
  }
  return bilans;
}

export function scheduleVeilleAO(): void {
  const users = utilisatricesVeilleAO();
  if (users.length === 0) {
    console.log("[veille-ao] désactivée (VEILLE_AO_USERS vide)");
    return;
  }
  const tick = passage("veille-ao", async () => {
    try {
      const { depsVeilleAO } = await import("./deps");
      const maintenant = new Date();
      const users = utilisatricesVeilleAO();
      const deps = depsVeilleAO;
      // Étape 5 de l'ancienne routine : au plus 2 premiers jets par jour, après le passage.
      const premiersJets = async (userId: string, m: Date) => {
        const [{ premiersJetsDuJour }, { depsPremierJet }] = await Promise.all([import("./premier-jet"), import("./premier-jet-deps")]);
        const b = await premiersJetsDuJour(userId, depsPremierJet, m);
        if (b.prepares.length || b.echecs.length) {
          console.log(`[veille-ao] ${userId} : premiers jets ${b.prepares.join(", ") || "aucun"}${b.echecs.length ? `, échecs ${b.echecs.join(", ")}` : ""}, ${b.coutEur.toFixed(3)} €`);
        }
      };
      // Seuls les tours qui lancent un passage sont suivis (la plupart n'ont rien à faire) ; un
      // passage non abouti (planté ou interrompu) reste « à lancer » et compte comme une erreur.
      if (!passageDu(maintenant, users)) {
        await tourVeilleAO(maintenant, deps, users, premiersJets);
        return;
      }
      // Jugé sur celles qui étaient dues AVANT le tour et à la même heure (pas de faux succès à midi).
      const dues = usersDus(maintenant, users);
      await suivrePassage("veille_ao", async () => {
        await tourVeilleAO(maintenant, deps, users, premiersJets);
        if (usersDus(maintenant, dues).length > 0) throw new Error("passage de la veille AO non abouti");
      });
    } catch (e: any) {
      console.error("[veille-ao] tour :", e?.message ?? e);
    }
  });
  setInterval(tick, 5 * 60_000);
  setTimeout(tick, 30_000);
  console.log(`[veille-ao] planifiée chaque jour à 06:49 (Paris) pour ${users.length} utilisatrice(s)`);
}
