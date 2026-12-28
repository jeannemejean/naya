// Juste avant un envoi : ce message annonce-t-il un salon où elle ne va plus, un ancien jour, ou un salon passé ?
// Nommer le salon ne suffit pas : il faut y annoncer sa venue. Dans le doute, on retient une fois, raison à
// l'écran ; si elle valide à nouveau, sa décision l'emporte (prospection-sender.ts). PUR.
import { dernierJour, joursEntre, motsAvecSalon, phraseJours, type ChangementSalon, type StatutSalon } from "@shared/salons";

export interface SalonDeRetenue { nom: string; statut: StatutSalon; jours: string[]; debut: string; fin: string; changement: ChangementSalon | null }

/** La fin commune des raisons : valider à nouveau relance la séquence (prospection-validation.ts). */
const POUR_REPRENDRE = "rien n'est envoyé. Corrige-le, puis valide-le à nouveau.";
export const estRaisonSalon = (raison: string | null | undefined): boolean => !!raison?.endsWith(POUR_REPRENDRE);

// ── Les dates ────────────────────────────────────────────────────────────────

const nu = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’`´]/g, "'").toLowerCase();
const nom = (iso: string, langue: string, quoi: "weekday" | "month", taille: "long" | "short") =>
  nu(new Date(`${iso}T12:00:00Z`).toLocaleDateString(langue, { [quoi]: taille, timeZone: "UTC" })).replace(/\.$/, "");
const noms = (iso: string, quoi: "weekday" | "month") => ["fr-FR", "en-GB"].flatMap((l) => [nom(iso, l, quoi, "long"), nom(iso, l, quoi, "short")]);
const MOIS = Array.from({ length: 12 }, (_, i) => noms(`2027-${String(i + 1).padStart(2, "0")}-01`, "month"));
const ORDINAL = "(?:er|st|nd|rd|th)?";
const LISTE = `\\d{1,2}${ORDINAL}(?:\\s*(?:,|et|and|&|-|–|—|au|to)\\s*(?:le\\s+)?\\d{1,2}${ORDINAL})+`;

/** « 15 et 17 », « 15-17 », « du 15 au 17 » : ce jour en fait-il partie ? */
function dansLaListe(liste: string, jour: number): boolean {
  const n = Array.from(liste.matchAll(/(\D*?)(\d{1,2})/g), (m) => ({ lien: m[1], v: Number(m[2]) }));
  return n.some((x, i) => x.v === jour || (i > 0 && /[-–—]|au|to/.test(x.lien) && n[i - 1].v < jour && jour < x.v));
}

/** Cette date, avec son numéro : « samedi 16 », « 16 janvier », « 16/01 », « January 16th », « les 15 et 16 », « 15-17 janvier ». */
export function ditLaDate(texte: string, iso: string): boolean {
  const t = nu(texte), jour = Number(iso.slice(8, 10)), m = iso.slice(5, 7);
  const j = `0?${jour}${ORDINAL}\\b`, k = `(?:${MOIS[Number(m) - 1].join("|")})\\b`, s = `\\b(?:${noms(iso, "weekday").join("|")})\\b\\.?,?\\s+(?:the\\s+|le\\s+)?`;
  // « le 16 février » n'est pas le 16 janvier.
  const ailleurs = `(?!\\.?\\s+(?:of\\s+)?(?:${MOIS.flatMap((l, i) => (i === Number(m) - 1 ? [] : l)).join("|")})\\b)`;
  return [`${s}${j}${ailleurs}`, `\\b${j}\\s+(?:of\\s+)?${k}`, `\\b${k}\\.?\\s+(?:the\\s+)?${j}`, `\\b0?${jour}(?:/0?${Number(m)}|[.-]${m})\\b`, `\\ble\\s+${j}${ailleurs}`, `\\bthe\\s+${jour}(?:st|nd|rd|th)\\b${ailleurs}`]
    .some((r) => new RegExp(r).test(t))
    || [`(${LISTE})\\s+(?:of\\s+)?${k}`, `\\b${k}\\.?\\s+(${LISTE})`, `\\b(?:les|du)\\s+(${LISTE})\\b${ailleurs}`]
      .some((r) => Array.from(t.matchAll(new RegExp(r, "g"))).some((x) => dansLaListe(x[1], jour)));
}

/** « samedi », sans numéro derrière. */
export function ditLeJourSeul(texte: string, iso: string): boolean {
  return new RegExp(`\\b(?:${nom(iso, "fr-FR", "weekday", "long")}|${nom(iso, "en-GB", "weekday", "long")})s?\\b(?!\\.?,?\\s+(?:the\\s+|le\\s+)?\\d)`).test(nu(texte));
}

// ── La venue ─────────────────────────────────────────────────────────────────
// Sur des mots nus : « j'y serai » se lit « jy serai », « I'll » se lit « ill », le nom du salon « § ».

const un = (...l: string[]) => new RegExp(l.map((x) => `(?:${x})`).join("|"));
const JE = "\\b(?:je|nous|on)", SERAI = "(?:serai|serons|sera)", LE = "(?:(?:le|la|les|du|de|salon|stand|the|paris) )*";
const ILL = "\\b(?:ill|i will|well|we will)", IM = "\\b(?:im|i am|we are|ill be|i will be|well be|we will be)";
/** Elle dit qu'elle y sera. */
const VIENT = un(
  `${JE} (?:aussi )?(?:${SERAI}|viens|venons|viendrai|viendrons|passe|passons|passerai|passerons|expose|exposerai)(?: \\S+){0,6} (?:a|au|aux|en|sur|dans) ${LE}§`,
  `${JE} ${SERAI}(?: \\S+){0,5} (?:a|en) \\S+(?: \\S+)? pour ${LE}§`, `${JE} (?:suis|sommes|vais|allons|pars|irai|irons) (?:a|au|aux|en|sur) ${LE}§`, `${JE} (?:visite|visiterai|visiterons|participe|participerai)(?: a| au)? ${LE}§`,
  `\\bjy (?:serai|vais|irai|viens|viendrai|passe|passerai)\\b`, `${JE} y (?:serai|serons|sera|allons|irons|passerons)\\b`, `\\bou ${JE} (?:aussi )?(?:${SERAI}|vais|irai|passe|passerai|expose)\\b`,
  `${JE} (?:${SERAI}|suis|sommes)(?: \\S+){0,3} (?:sur place|la bas|presente?s?)\\b`,
  `${ILL} be (?!in touch)(?:\\S+ ){0,6}?(?:at|in) ${LE}§`, `${IM} (?:also )?(?:going to|coming to|heading to|visiting|attending|exhibiting at|at|in) ${LE}§`, `${ILL} (?:visit|attend|come to|go to|stop by) ${LE}§`,
  `${ILL} be there\\b`, `\\b(?:im|i am|we are) (?:being )?there\\b`, `\\bwhere ${ILL} be\\b`,
);
const VOIR = "(?:voir|croiser|rencontrer|retrouver|voit|voyons|croise|croisons|retrouve|retrouvons|rencontre|rencontrons)";
/** Elle propose de s'y voir : au passé, c'est un souvenir. */
const INVITE = un(`${VOIR}(?: \\S+){0,4} (?:a|au|aux|sur|pendant|lors) ${LE}§`, `§.*\\b${VOIR}\\b`, `\\bs?y ${VOIR}\\b`, "\\bpasser(?:ai)?(?: \\S+){0,2} (?:voir|saluer|stand)\\b", "\\bpasse (?:vous|te) (?:voir|saluer)\\b",
  "\\b(?:see|meet|catch|find)(?: \\S+){0,4} (?:at|in|during) (?:\\S+ )?§", "\\bsee you there\\b", "\\b(?:stop|drop|swing) by\\b");
const PASSE = un("\\bjetais\\b", "\\betions\\b", "\\bsuis (?:passee?|venue?|allee?)\\b", "\\bjai (?!hate|envie|prevu|reserve|bloque|besoin|une?\\b|des\\b|l[ea]s?\\b|m[aeo][ns]?\\b)", "\\bsest\\b", "\\bsommes (?:vu|croise|rencontre|parle)", "\\bavons (?:echange|parle|discute)",
  "\\bavoir (?:vu|croise|rencontre|parle|decouvert)", "\\bvous ai\\b", "\\bderni[eè]re?s?\\b", "\\bmerci (?:pour|de|davoir)\\b", "\\bsuite a\\b", "\\b(?:notre|cette) (?:rencontre|echange|discussion)\\b",
  "\\b(?:was|came|saw|met|visited|stopped|spoke|chatted|discovered|loved|enjoyed|last)\\b", "\\bthanks? (?:you )?for\\b", "^(?:nice|lovely|great|good) (?:to )?(?:meet|meeting|see|seeing)\\b");
const NIE = un("\\b(?:ne|ny)(?: \\S+)? (?:serai|serons|sera|vais|irai|irons|viens|viendrai|pourrai|peux|passerai|passe)\\b", "\\b(?:serai|vais|irai|viens|viendrai)(?: \\S+)? (?:pas|plus)\\b",
  "\\b(?:wont|will not|cant|cannot|not be|no longer|unable)\\b", "\\b(?:annulee?|cancell?ed)\\b");

interface Phrase { texte: string; nomme: boolean; vient: boolean; passe: boolean }
/** Les phrases du message, sauf celles qui disent qu'elle n'y sera pas. */
function phrasesDe(texte: string, salon: string): Phrase[] {
  // Le point de « sam. 16 » ne finit pas la phrase.
  const sansAbrege = texte.replace(/\b(lun|mar|mer|jeu|ven|sam|dim|janv|févr|avr|juil|sept|oct|nov|déc|mon|tue|wed|thu|fri|sat|sun|jan|feb|apr|jun|jul|aug|sep|dec)\./gi, "$1");
  return sansAbrege.split(/[.!?…;:]+(?=\s|$)|\n+/).flatMap((p) => {
    const m = motsAvecSalon(p, salon);
    if (!m || NIE.test(m)) return [];
    const passe = PASSE.test(m);
    return [{ texte: p, nomme: m.includes("§"), vient: VIENT.test(m) || (!passe && INVITE.test(m)), passe }];
  });
}
const date = (jours: string[]) => (p: Phrase) => (p.vient || !p.passe) && jours.some((j) => ditLaDate(p.texte, j));
const semaine = (jours: string[]) => (p: Phrase) => (p.vient || (p.nomme && !p.passe)) && jours.some((j) => ditLeJourSeul(p.texte, j));
const memeSemaine = (a: string, b: string) => (Date.parse(a) - Date.parse(b)) % (7 * 86_400_000) === 0;

/** Pourquoi ce message ne doit pas partir, ou null. */
export function raisonSalon(texte: string, salons: SalonDeRetenue[], o: { aujourdhui: string }): string | null {
  const nommes = salons.filter((s) => (s.statut !== "ecarte" || s.changement?.genre === "annulation") && motsAvecSalon(texte, s.nom).includes("§"));
  const passes: SalonDeRetenue[] = [];
  for (const s of nommes) {
    const phrases = phrasesDe(texte, s.nom), anciens = s.changement?.anciens ?? [], siens = [...s.jours, ...anciens];
    const annonce = (jours: string[]) => phrases.some((p) => p.vient || date(jours)(p) || semaine(siens)(p));
    if (dernierJour(s) < o.aujourdhui) {
      if (annonce([...siens, ...joursEntre(s.debut, s.fin)])) passes.push(s);
      continue;
    }
    if (s.statut === "annule" || s.statut === "ecarte") {
      if (annonce(siens)) return `Tu ne vas plus à ${s.nom} et ce message l'annonce encore : ${POUR_REPRENDRE}`;
      continue;
    }
    const ancien = anciens.find((a) => phrases.some(date([a])) || (!s.jours.some((j) => memeSemaine(a, j)) && phrases.some(semaine([a]))));
    if (ancien) return `Ce message annonce encore ta venue à ${s.nom} le ${phraseJours([ancien], "fr")} : ${POUR_REPRENDRE}`;
  }
  // Une autre édition à venir du même salon : c'est d'elle que parle le message.
  if (passes.length && !nommes.some((s) => dernierJour(s) >= o.aujourdhui)) return `${passes[0].nom} est passé et ce message l'annonce encore : ${POUR_REPRENDRE}`;
  return null;
}
