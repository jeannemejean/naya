// « Who's Next is three weeks away » (2 janv. 2027) : écrit le 26 décembre, lu le 4 janvier, c'est faux.
// Un message est préparé des jours avant son départ : il donne la date, jamais une durée comptée
// depuis le jour où il est écrit. PUR.

const JOUR_MS = 86_400_000;
const NOMBRES: Record<string, number> = {
  a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12,
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, sept: 7, huit: 8, neuf: 9, dix: 10, quinze: 15,
};
const UNITES: Record<string, number> = { day: 1, week: 7, month: 30, jour: 1, semaine: 7, mois: 30 };
const N = `(\\d{1,2}|${Object.keys(NOMBRES).sort((a, b) => b.length - a.length).join("|")})`;
const EN = `${N}\\s+(day|week|month)s?`;
const FR = `${N}\\s+(jour|semaine|mois)s?`;
const PROCHAIN = "(?:next\\s+week|la\\s+semaine\\s+prochaine)";

/** Les durées comptées à partir d'aujourd'hui, dans l'ordre où on les essaie. */
const DUREES = [
  new RegExp(`\\b${EN}\\s+(?:away(?:\\s+from)?|from\\s+now)\\b`, "i"),
  new RegExp(`\\bin\\s+${EN}(?:['’]s?\\s+time)?\\b`, "i"),
  new RegExp(`\\bdans\\s+${FR}\\b`, "i"),
  new RegExp(`\\b${PROCHAIN}\\b`, "i"),
];
/** Elle parle de ce qu'elle fera : le lecteur compte à partir du jour où il lit, c'est juste. */
const PROMESSE = /\b(?:send|share|prepare|write|come back|get back|envoie|envoyer|envoyons|pr[ée]pare|partage|reviens|recontacte)\b/i;

const phrases = (t: string) => t.split(/(?<=[.!?…])\s+|\n+/);
const enJours = (n: string, unite: string) => (NOMBRES[n.toLowerCase()] ?? Number(n)) * UNITES[unite.toLowerCase()];

/** La première durée du texte qui sera fausse le jour de l'envoi, ou null. */
export function dureeRelative(texte: string): string | null {
  for (const p of phrases(texte)) {
    if (PROMESSE.test(p)) continue;
    for (const r of DUREES) {
      const m = r.exec(p);
      if (m) return m[0];
    }
  }
  return null;
}

/** La durée écrite ce jour-là tombait-elle sur le salon ? Une semaine se compte à quatre jours près. */
function tombeSur(jours: number | null, ecritLe: Date, salon: string): boolean {
  const ecart = Math.round((Date.parse(`${salon}T12:00:00Z`) - ecritLe.getTime()) / JOUR_MS);
  if (jours === null) return ecart >= 2 && ecart <= 13;
  return Math.abs(ecart - jours) <= (jours < 7 ? 1 : jours < 30 ? 4 : 10);
}

const nomEnMotif = (nom: string) => nom.trim().split(/\s+/)
  .map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['’]/g, "['’]").replace(/&/g, "\\s*(?:&|and|et)\\s*")).join("\\s+");

export interface SalonDate { nom: string; debut: string; jours: string[] }
export interface Correction { texte: string; avant: string; apres: string }

const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Ce qui change entre les deux, mot à mot, sans ce qu'ils ont en commun au début. */
function difference(avant: string, apres: string): { avant: string; apres: string; commun: number } {
  let commun = 0;
  for (let i = 0; i < Math.min(avant.length, apres.length) && avant[i] === apres[i]; i++) if (/\s/.test(avant[i])) commun = i + 1;
  return { avant: avant.slice(commun), apres: apres.slice(commun), commun };
}

/** Remplace la durée par la date du salon que la phrase nomme. Null s'il n'y a rien de sûr à corriger. */
export function corrigerDurees(texte: string, o: { ecritLe: Date; salons: SalonDate[]; langue: "fr" | "en" }): Correction | null {
  for (const p of phrases(texte)) {
    for (const s of o.salons) {
      const nom = nomEnMotif(s.nom);
      if (!new RegExp(nom, "i").test(p)) continue;
      const jour = [...s.jours].sort()[0] ?? s.debut;
      const [, mois, j] = jour.split("-").map(Number);
      const nomMois = new Date(Date.UTC(2027, mois - 1, 1)).toLocaleDateString(o.langue === "en" ? "en-GB" : "fr-FR", { month: "long", timeZone: "UTC" });
      const date = o.langue === "en" ? `on ${j} ${nomMois}` : `le ${j === 1 ? "1er" : j} ${nomMois}`;
      const essais: { motif: RegExp; par: (m: RegExpExecArray) => string; jours: (m: RegExpExecArray) => number | null }[] = [
        // « Who's Next is three weeks away » : le salon est le sujet.
        { motif: new RegExp(`(${nom}(?:\\s+is|['’]s)\\s+)(${EN}\\s+away)(?!\\s+from)`, "i"), par: (m) => m[1] + date, jours: (m) => enJours(m[3], m[4]) },
        // « Style Me Celeb is three weeks (away) from Who's Next » : la marque est le sujet.
        { motif: new RegExp(`\\b((?:is|are)\\s+)(${EN}\\s+(?:away\\s+)?from)\\s+(${nom})`, "i"), par: (m) => `${m[1]}at ${m[5]} ${date}`, jours: (m) => enJours(m[3], m[4]) },
        { motif: new RegExp(`\\b(in\\s+${EN}(?:['’]s?\\s+time)?)\\b`, "i"), par: () => date, jours: (m) => enJours(m[2], m[3]) },
        { motif: new RegExp(`\\b(dans\\s+${FR})\\b`, "i"), par: () => date, jours: (m) => enJours(m[2], m[3]) },
        { motif: new RegExp(`\\b(${PROCHAIN})\\b`, "i"), par: () => date, jours: () => null },
      ];
      if (PROMESSE.test(p)) continue;
      for (const e of essais) {
        const m = e.motif.exec(p);
        if (!m || !tombeSur(e.jours(m), o.ecritLe, jour)) continue;
        const mis = /^\p{Lu}/u.test(m[0]) ? majuscule(e.par(m)) : e.par(m);
        const debut = texte.indexOf(p) + m.index;
        const corrige = texte.slice(0, debut) + mis + texte.slice(debut + m[0].length);
        // « Remettre » remplace `apres` par `avant` : les deux morceaux doivent se correspondre, et
        // `apres` n'être nulle part avant.
        const c = difference(m[0], mis);
        const unique = corrige.indexOf(c.apres) === debut + c.commun;
        return { texte: corrige, avant: unique ? c.avant : m[0], apres: unique ? c.apres : mis };
      }
    }
  }
  return null;
}
