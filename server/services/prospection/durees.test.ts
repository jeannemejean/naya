import { describe, expect, it } from "vitest";
import { corrigerDurees, dureeRelative } from "./durees";

// Les cinq phrases réelles relevées le 2 janv. 2027, écrites autour du 26 déc. 2026.
const ECRIT = new Date("2026-12-26T10:00:00Z");
const SALONS = [{ nom: "Who's Next", debut: "2027-01-16", jours: ["2027-01-16"] }, { nom: "Maison&Objet", debut: "2027-01-15", jours: [] as string[] }];
const en = (t: string, ecritLe = ECRIT) => corrigerDurees(t, { ecritLe, salons: SALONS, langue: "en" });
const fr = (t: string, ecritLe = ECRIT) => corrigerDurees(t, { ecritLe, salons: SALONS, langue: "fr" });

describe("corrigerDurees", () => {
  it("les phrases réelles", () => {
    expect(en("Who's Next is three weeks away. I'll stop by.")).toEqual({ texte: "Who's Next is on 16 January. I'll stop by.", avant: "three weeks away", apres: "on 16 January" });
    expect(en("Style Me Celeb is three weeks from Who's Next.")?.texte).toBe("Style Me Celeb is at Who's Next on 16 January.");
    expect(en("Style Me Celeb is three weeks away from Who’s Next, with a first stand.")?.texte).toBe("Style Me Celeb is at Who’s Next on 16 January, with a first stand.");
    expect(en("You are showing at Maison&Objet in three weeks.")?.texte).toBe("You are showing at Maison&Objet on 15 January.");
    expect(en("Viva La Gentil is at Who's Next in three weeks")?.texte).toBe("Viva La Gentil is at Who's Next on 16 January");
  });
  it("« Remettre » rend la phrase d'origine, quelle que soit la tournure", () => {
    const remettre = (c: { texte: string; avant: string; apres: string }) => c.texte.replace(c.apres, () => c.avant);
    const essais: [string, typeof en, Date?][] = [
      ["Who's Next is three weeks away. I'll stop by.", en], ["Style Me Celeb is three weeks away from Who’s Next, with a first stand.", en],
      ["In three weeks, you are showing at Who's Next.", en], ["You are showing at Maison&Objet in three weeks.", en],
      ["Dans trois semaines, vous exposez à Who's Next.", fr], ["La semaine prochaine, Who's Next ouvre.", fr, new Date("2027-01-08T10:00:00Z")],
      ["I read that doors open on 16 January. Who's Next is three weeks away.", en],
    ];
    for (const [phrase, corriger, le] of essais) {
      const c = corriger(phrase, le);
      expect(c, phrase).not.toBeNull();
      expect(c!.texte).not.toBe(phrase);
      expect(remettre(c!)).toBe(phrase);
    }
  });
  it("en tête de phrase, la date garde sa majuscule", () => {
    expect(en("In three weeks, you are showing at Who's Next.")?.texte).toBe("On 16 January, you are showing at Who's Next.");
    expect(fr("Dans trois semaines, vous exposez à Who's Next.")?.texte).toBe("Le 16 janvier, vous exposez à Who's Next.");
  });
  it("en français", () => {
    expect(fr("Vous exposez à Who's Next dans trois semaines.")?.texte).toBe("Vous exposez à Who's Next le 16 janvier.");
    expect(fr("Who's Next est la semaine prochaine.", new Date("2027-01-08T10:00:00Z"))?.texte).toBe("Who's Next est le 16 janvier.");
  });
  it("laisse une durée qui ne tombe pas sur le salon, ou qui parle d'autre chose", () => {
    expect(en("Who's Next is two months away.")).toBeNull();
    expect(en("I saw the launch. I can send an idea in three weeks.")).toBeNull();
    expect(en("Who's Next is on 16 January. I can send an idea in three weeks.")).toBeNull();
    expect(en("Our three-week campaign for Who's Next")).toBeNull();
  });
  it("laisse une tournure qu'il ne sait pas corriger sans risque", () => {
    expect(en("Three weeks from Who's Next, the stand is probably ready.")).toBeNull();
  });
  it("une date d'un autre salon n'est jamais collée au mauvais", () => {
    expect(en("After Maison&Objet, Who's Next is three weeks away")?.texte).toBe("After Maison&Objet, Who's Next is on 16 January");
  });
});

describe("dureeRelative : ce qui sera faux le jour de l'envoi", () => {
  it("repère", () => {
    for (const t of ["Who's Next is three weeks away", "the show is next week", "Le salon ouvre dans 10 jours", "le lancement de la semaine prochaine", "You open in 2 weeks"]) expect(dureeRelative(t)).toBeTruthy();
  });
  it("laisse ce qu'elle propose d'envoyer, et les durées qui ne comptent pas à partir d'aujourd'hui", () => {
    for (const t of ["I can send you an idea next week", "Je vous envoie une piste dans deux jours", "three weeks of content", "une campagne de trois semaines", "Who's Next is on 16 January"]) expect(dureeRelative(t)).toBeNull();
  });
});
