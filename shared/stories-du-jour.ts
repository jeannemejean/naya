// Les stories gardent leur journée : une story pas encore sortie reste « à sortir » jusqu'à
// 23 h 59, heure de Paris, le jour prévu, même si son heure est passée. Ni « pas sortie », ni
// « manquée » avant minuit ; et Naya peut encore la publier seule jusque-là. Après minuit, les
// règles de chaque écran reprennent. Tous réseaux, tous chemins. PUR : aucune base, aucune horloge.

const TZ = "Europe/Paris";
const fmtJour = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });
const fmtHeure = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const JOUR_MS = 86_400_000;

export const estStory = (format: string | null | undefined): boolean => format === "story";

/** Minuit à Paris au début du jour `jour` (YYYY-MM-DD). Paris est à UTC+1 ou UTC+2. */
function minuitParis(jour: string): Date {
  const utc = Date.parse(`${jour}T00:00:00Z`);
  for (const decalage of [1, 2]) {
    const d = new Date(utc - decalage * 3_600_000);
    if (fmtJour.format(d) === jour && fmtHeure.format(d) === "00:00") return d;
  }
  return new Date(utc - 3_600_000); // inatteignable : minuit n'est jamais sauté à Paris
}

const lendemain = (jour: string) => new Date(Date.parse(`${jour}T12:00:00Z`) + JOUR_MS).toISOString().slice(0, 10);

/** Minuit à Paris, le jour de `maintenant`. */
export function debutDuJourParis(maintenant: Date): Date {
  return minuitParis(fmtJour.format(maintenant));
}

/** Minuit à Paris à la fin du jour de `quand` : le premier instant du lendemain. */
export function finDuJourParis(quand: Date | string): Date {
  return minuitParis(lendemain(fmtJour.format(new Date(quand))));
}

/**
 * L'instant (ms) après lequel un post pas sorti est « en retard » pour de bon : son heure plus la
 * marge de l'écran ; pour une story, au plus tôt la fin de sa journée. null sans date.
 */
export function limiteDeRetard(p: { postFormat?: string | null; scheduledFor: Date | string | null | undefined }, margeMs: number): number | null {
  if (!p.scheduledFor) return null;
  const t = new Date(p.scheduledFor).getTime() + margeMs;
  return estStory(p.postFormat) ? Math.max(t, finDuJourParis(p.scheduledFor).getTime()) : t;
}

/**
 * Une story pas sortie, trop proche de son heure (ou passée) pour être programmée avec `margeMs`
 * d'avance, mais encore dans sa journée : elle se publie à la main (Metricool ne programme pas
 * une heure passée).
 */
export function storyTropTardPourProgrammer(p: {
  postFormat?: string | null; scheduledFor: Date | string | null | undefined;
  publishedAt?: Date | string | null; postStatus?: string | null;
}, maintenant: Date, margeMs: number): boolean {
  if (!estStory(p.postFormat) || !p.scheduledFor) return false;
  if (p.publishedAt || p.postStatus === "posted") return false;
  const t = new Date(p.scheduledFor).getTime();
  return t - maintenant.getTime() < margeMs && maintenant.getTime() < finDuJourParis(p.scheduledFor).getTime();
}

/** Une story pas sortie dont l'heure est passée, mais encore dans sa journée : « à sortir aujourd'hui ». */
export function storyDuJour(p: {
  postFormat?: string | null; scheduledFor: Date | string | null | undefined;
  publishedAt?: Date | string | null; postStatus?: string | null;
}, maintenant: Date): boolean {
  if (!estStory(p.postFormat) || !p.scheduledFor) return false;
  if (p.publishedAt || p.postStatus === "posted") return false;
  const t = new Date(p.scheduledFor).getTime();
  return t <= maintenant.getTime() && maintenant.getTime() < finDuJourParis(p.scheduledFor).getTime();
}
