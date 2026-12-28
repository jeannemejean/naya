import { describe, expect, it } from "vitest";
import { ditLaDate, ditLeJourSeul, estRaisonSalon, raisonSalon, type SalonDeRetenue } from "./retenue";

const LE = "2027-01-05T09:00:00Z";
const salon = (s: Partial<SalonDeRetenue> = {}): SalonDeRetenue => ({ nom: "Who's Next", statut: "suivi", jours: ["2027-01-16"], debut: "2027-01-16", fin: "2027-01-18", changement: null, ...s });
const deplace = salon({ jours: ["2027-01-17"], changement: { genre: "jour", le: LE, anciens: ["2027-01-16"] } });
const annule = salon({ statut: "annule", changement: { genre: "annulation", le: LE, anciens: ["2027-01-16"] } });
const o = { aujourdhui: "2027-01-06" }, apres = { aujourdhui: "2027-01-20" };
const TEXTE = "Bonjour Léa, je serai à Who's Next le samedi 16 janvier. On s'y croise ?";

describe("un texte dit-il cette date ?", () => {
  it("dans toutes les écritures courantes, en français et en anglais", () => {
    for (const t of ["samedi 16 janvier", "le 16 janvier", "samedi 16", "sam. 16", "le 16/01", "Saturday 16 January", "January 16th", "on the 16th", "Saturday the 16th", "Sat 16 Jan", "le 16", "16.01", "16-01", "les 16 et 17 janvier", "les 15 et 16", "(16-18 janvier)", "du 15 au 17 janvier", "January 15-17", "15, 16 and 17 January"]) expect([t, ditLaDate(`Je passe ${t}, à bientôt`, "2027-01-16")]).toEqual([t, true]);
  });
  it("pas une autre date, ni un nombre sans rapport", () => {
    for (const t of ["samedi", "dimanche 17 janvier", "le 6 janvier", "116 marques", "16 idées", "hall 16", "January 17th", "16 février", "le 16 février", "samedi 16 février", "16 minutes vendredi", "les 17 et 18 janvier", "du 17 au 19 janvier", "les 16 marques", "à 16h", "2016"]) expect([t, ditLaDate(`Je passe ${t}`, "2027-01-16")]).toEqual([t, false]);
  });
  it("le jour de la semaine seul se reconnaît à part", () => {
    expect(ditLeJourSeul("On se voit samedi ?", "2027-01-16")).toBe(true);
    expect(ditLeJourSeul("See you on Saturday!", "2027-01-16")).toBe(true);
    for (const t of ["On se voit samedi 23 ?", "On se voit dimanche ?"]) expect([t, ditLeJourSeul(t, "2027-01-16")]).toEqual([t, false]);
  });
});

describe("retenir un message juste avant l'envoi", () => {
  it("un salon suivi, à venir : le message part", () => {
    expect(raisonSalon(TEXTE, [salon()], o)).toBeNull();
  });

  it("elle n'y va plus : tout message qui annonce sa venue est retenu", () => {
    for (const t of [
      TEXTE,
      "Je serai ravie de vous croiser à Who's Next.",
      "Vous exposez à Who's Next ? J'y serai aussi.",
      "J'ai vu que vous exposez à Who's Next, où je serai samedi.",
      "J'ai hâte de vous voir à Who's Next !",
      "Who's Next, samedi 16 janvier : je passe sur votre stand ?",
      "Je vais à Who's Next avec plaisir, n'hésitez pas à passer me voir.",
      "I'll be at Who's Next on Saturday 16 January.",
      "I'm visiting Who's Next, will I see you there?",
      "Are you exhibiting at Who's Next? I'll be there too.",
      "Vous serez à Who's Next ? Ce serait un plaisir de vous y rencontrer.",
      "Objet : Who's Next\nBonjour Marie,\nJe serai sur place samedi 16.",
    ]) expect([t, raisonSalon(t, [annule], o)]).toEqual([t, expect.stringMatching(/Tu ne vas plus à Who's Next/)]);
  });
  it("nommer le salon sans annoncer sa venue ne retient rien", () => {
    for (const t of [
      "Bonjour Léa, une idée pour ta marque.",
      "J'ai vu que vous exposez à Who's Next et votre collection m'a plu.",
      "Je ne serai finalement pas à Who's Next, mais voici mon idée.",
      "Je n'y serai plus : Who's Next tombe mal cette année.",
      "I won't be at Who's Next after all, so here is my idea.",
      "Votre marque expose à Who's Next depuis trois saisons.",
      "Je vais vous envoyer une idée pour Who's Next.",
      "Je reviens vers vous après Who's Next.",
      "I'll be in touch after Who's Next.",
    ]) expect([t, raisonSalon(t, [annule], o)]).toEqual([t, null]);
  });
  it("un nom courant ne retient pas un texte sans rapport", () => {
    const passe = { jours: ["2027-01-16"], statut: "annule" as const, changement: annule.changement };
    expect(raisonSalon("Votre boutique de Londres m'a donné envie de vous écrire.", [salon({ ...passe, nom: "Londres" })], o)).toBeNull();
    expect(raisonSalon("Je serai ravie de partager une première vision de votre identité.", [salon({ ...passe, nom: "Première Vision" })], o)).toBeNull();
    expect(raisonSalon("Vos posts ont un impact réel.", [salon({ ...passe, nom: "Impact" })], o)).toBeNull();
  });

  it("le jour a changé : l'ancien jour est retenu, le nouveau part", () => {
    expect(raisonSalon(TEXTE, [deplace], o)).toMatch(/samedi 16 janvier/);
    for (const t of ["Je serai à Who's Next le dimanche 17 janvier.", "Je serai à Who's Next, on s'y voit ?", "Je t'appelle le samedi 16 janvier ?", "Je ne viens plus samedi 16 à Who's Next, mais dimanche 17."]) expect([t, raisonSalon(t, [deplace], o)]).toEqual([t, null]);
  });
  it("un ancien jour dit à côté d'un jour encore bon est retenu", () => {
    const reduit = salon({ jours: ["2027-01-16"], changement: { genre: "jour", le: LE, anciens: ["2027-01-15"] } });
    for (const t of ["Je serai à Who's Next vendredi 15 et samedi 16 janvier.", "I'll be at Who's Next on Friday 15 and Saturday 16 January.", "Je suis à Who's Next (15-16 janvier).", "Je passe à Who's Next vendredi, vous y serez ?"]) expect([t, raisonSalon(t, [reduit], o)]).toEqual([t, expect.stringMatching(/vendredi 15 janvier/)]);
    expect(raisonSalon("Vous exposez à Who's Next. Avez-vous 15 minutes vendredi pour un appel ?", [reduit], o)).toBeNull();
    expect(raisonSalon("J'ai aimé votre post du 15 janvier. Je serai à Who's Next samedi 16.", [reduit], o)).toBeNull();
  });
  it("même jour de la semaine : seul, il ne dit pas l'ancien", () => {
    const semaine = salon({ jours: ["2027-01-23"], changement: { genre: "jour", le: LE, anciens: ["2027-01-16"] } });
    expect(raisonSalon("Je serai à Who's Next samedi.", [semaine], o)).toBeNull();
    expect(raisonSalon(TEXTE, [semaine], o)).toMatch(/samedi 16 janvier/);
  });

  it("salon passé : un message qui l'annonce encore est retenu, relance comprise", () => {
    expect(raisonSalon(TEXTE, [salon()], { aujourdhui: "2027-01-17" })).toMatch(/est passé/);
    expect(raisonSalon(TEXTE, [salon()], { aujourdhui: "2027-01-16" })).toBeNull();
    expect(raisonSalon(TEXTE, [salon({ statut: "propose" })], apres)).toMatch(/est passé/);
  });
  it("salon passé : en parler au passé, ou en général, part", () => {
    for (const t of [
      "Je suis passée sur votre stand à Who's Next samedi, et votre collection m'est restée en tête.",
      "J'ai découvert votre collection à Who's Next en janvier.",
      "Ravie de vous avoir rencontrée à Who's Next le 16 janvier.",
      "Merci pour notre échange à Who's Next samedi 16 janvier.",
      "I came across your brand at Who's Next in January.",
      "It was lovely meeting you at Who's Next on Saturday.",
      "Votre marque expose à Who's Next depuis trois saisons.",
      "Serez-vous à Who's Next en septembre ?",
    ]) expect([t, raisonSalon(t, [salon()], apres)]).toEqual([t, null]);
  });

  it("une fiche écartée sans avoir dit « je n'y vais pas » ne retient rien", () => {
    expect(raisonSalon(TEXTE, [salon({ statut: "ecarte" })], apres)).toBeNull();
    expect(raisonSalon(TEXTE, [salon({ statut: "ecarte", changement: annule.changement })], o)).toMatch(/Tu ne vas plus/);
  });
  it("un autre salon, ou une autre édition à venir, ne retient rien", () => {
    expect(raisonSalon("Je serai à Maison&Objet", [annule], o)).toBeNull();
    const septembre = salon({ jours: ["2027-09-04"], debut: "2027-09-04", fin: "2027-09-06" });
    expect(raisonSalon("Je serai à Who's Next en septembre", [salon(), septembre], { aujourdhui: "2027-08-20" })).toBeNull();
  });
  it("le nom court et la ville en anglais comptent", () => {
    for (const nom of ["Who's Next Paris", "Salon Who's Next", "Who's Next 2027"]) expect([nom, raisonSalon(TEXTE, [{ ...annule, nom }], o)]).toEqual([nom, expect.any(String)]);
    expect(raisonSalon("I'll be in London on Saturday 16 January.", [{ ...annule, nom: "Londres" }], o)).toEqual(expect.any(String));
  });
});

describe("reprendre après correction", () => {
  it("reconnaît ses propres raisons, pas les autres", () => {
    expect(estRaisonSalon(raisonSalon(TEXTE, [deplace], o))).toBe(true);
    expect(estRaisonSalon("Ce prospect n'est plus validé : séquence en pause, rien n'est envoyé.")).toBe(false);
    expect(estRaisonSalon(null)).toBe(false);
  });
});
