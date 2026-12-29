import { describe, it, expect } from "vitest";
import { apprentissage, carteDuMoment, samediDe, type Instant, type Weekend } from "./weekend";

const VEN = "2027-01-08", SAM = "2027-01-09", DIM = "2027-01-10", LUN = "2027-01-11";
const a = (jour: string, h: number, m = 0): Instant => ({ jour, min: h * 60 + m });
const LIBRES = [SAM, DIM];
const we = (o: Partial<Weekend> = {}): Weekend => ({
  samedi: SAM, statut: "ouvert", choix: null, jour: null, heure: null, dureeMin: null, detail: {}, reponse: null, raison: null, ...o,
});
const decide = (o: Partial<Weekend> = {}) =>
  we({ statut: "decide", choix: "cuisiner", jour: SAM, heure: "11:00", dureeMin: 105, ...o });
const carte = (w: Weekend | null, i: Instant) => carteDuMoment(w, i, LIBRES);

describe("samediDe", () => {
  it("vendredi à dimanche : ce week-end", () => {
    for (const j of [VEN, SAM, DIM]) expect(samediDe(a(j, 10))).toBe(SAM);
  });
  it("lundi : le samedi d'avant", () => expect(samediDe(a(LUN, 10))).toBe(SAM));
  it("mardi à jeudi : le prochain", () => {
    for (const j of ["2027-01-05", "2027-01-06", "2027-01-07"]) expect(samediDe(a(j, 10))).toBe(SAM);
  });
});

describe("carteDuMoment : la question", () => {
  it("va du vendredi 16 h au samedi midi", () => {
    expect(carte(null, a(VEN, 15, 59))).toBeNull();
    expect(carte(null, a(VEN, 16))).toBe("question");
    expect(carte(we(), a(SAM, 11, 59))).toBe("question");
    expect(carte(null, a(SAM, 12))).toBeNull();
    expect(carte(null, a(DIM, 10))).toBeNull();
  });
  it("demande un jour libre", () => {
    expect(carteDuMoment(null, a(VEN, 17), [])).toBeNull();
    expect(carteDuMoment(null, a(VEN, 17), [DIM])).toBe("question");
  });
  it("ne revient pas après un refus", () => {
    for (const statut of ["pas_maintenant", "pas_cette_fois"] as const)
      for (const i of [a(VEN, 17), a(SAM, 9), a(DIM, 19), a(LUN, 9)]) expect(carte(we({ statut }), i)).toBeNull();
  });
});

describe("carteDuMoment : rouvert après « changer »", () => {
  const rouvert = we({ detail: { rouvert: true } });
  it("la question reste jusqu'au dimanche 17 h 59", () => {
    for (const i of [a(VEN, 10), a(VEN, 17), a(SAM, 12), a(SAM, 23), a(DIM, 17, 59)]) expect(carte(rouvert, i)).toBe("question");
    for (const i of [a(DIM, 18), a(LUN, 9)]) expect(carte(rouvert, i)).toBeNull();
  });
  it("demande toujours un jour libre, et ne vaut que pour une ligne ouverte", () => {
    expect(carteDuMoment(rouvert, a(DIM, 10), [])).toBeNull();
    expect(carte(we({ statut: "pas_maintenant", detail: { rouvert: true } }), a(SAM, 14))).toBeNull();
  });
});

describe("carteDuMoment : une fois décidé", () => {
  it("annonce avant le jour, puis montre le jour même", () => {
    expect(carte(decide(), a(VEN, 17))).toBe("decide");
    expect(carte(decide(), a(SAM, 9))).toBe("jour");
    expect(carte(decide({ jour: DIM }), a(SAM, 9))).toBe("decide");
  });
  it("fait le bilan du dimanche 18 h au lundi 20 h", () => {
    expect(carte(decide(), a(DIM, 17, 59))).toBe("jour");
    expect(carte(decide(), a(DIM, 18))).toBe("bilan");
    expect(carte(decide(), a(LUN, 19, 59))).toBe("bilan");
    expect(carte(decide(), a(LUN, 20))).toBeNull();
  });
  it("attend la fin d'une activité encore en cours dimanche à 18 h", () => {
    const tard = decide({ jour: DIM, heure: "17:30", dureeMin: 105 });
    expect(carte(tard, a(DIM, 18))).toBe("jour");
    expect(carte(tard, a(DIM, 19, 14))).toBe("jour");
    expect(carte(tard, a(DIM, 19, 15))).toBe("bilan");
  });
  it("« rien » reste du vendredi au dimanche, sans bilan", () => {
    const rien = we({ statut: "decide", choix: "rien" });
    for (const i of [a(VEN, 17), a(SAM, 9), a(DIM, 19)]) expect(carte(rien, i)).toBe("rien");
    expect(carte(rien, a(LUN, 9))).toBeNull();
  });
  it("disparaît dès qu'une réponse est posée", () => {
    for (const i of [a(SAM, 15), a(DIM, 19), a(LUN, 9)]) expect(carte(decide({ reponse: "fait" }), i)).toBeNull();
  });
});

describe("apprentissage (du plus récent au plus ancien)", () => {
  const passe = (o: Partial<Weekend>) => decide({ detail: { idee: { titre: "Panna cotta", dureeMin: 25, pourquoi: "" } }, ...o });
  const rate = passe({ reponse: "pas_fait" });
  const fait = passe({ reponse: "fait" });
  const tropGros = passe({ reponse: "pas_fait", raison: "trop_gros" });

  it("sans passé, rien à retenir", () => {
    expect(apprentissage([])).toEqual({ dureeMax: null, flemmeDabord: [], rappel: null });
  });
  it("« trop gros » ne borne à 30 min que s'il vient du dernier week-end", () => {
    expect(apprentissage([tropGros]).dureeMax).toBe(30);
    expect(apprentissage([we({ statut: "pas_maintenant" }), tropGros]).dureeMax).toBeNull();
    expect(apprentissage([rate, tropGros]).dureeMax).toBeNull();
    expect(apprentissage([fait, tropGros]).dureeMax).toBeNull();
  });
  it("propose la version flemme d'abord après deux « pas fait » de suite pour un même choix", () => {
    const monde = passe({ choix: "monde", reponse: "fait" });
    expect(apprentissage([rate]).flemmeDabord).toEqual([]);
    expect(apprentissage([rate, rate]).flemmeDabord).toEqual(["cuisiner"]);
    expect(apprentissage([rate, monde, rate]).flemmeDabord).toEqual(["cuisiner"]);
    expect(apprentissage([rate, fait, rate]).flemmeDabord).toEqual([]);
    expect(apprentissage([rate, passe({ choix: "bouger", reponse: "pas_fait" })]).flemmeDabord).toEqual([]);
  });
  it("ne rappelle que ce qui vient d'être fait", () => {
    expect(apprentissage([fait]).rappel).toEqual({ titre: "Panna cotta", reponse: "fait" });
    expect(apprentissage([passe({ reponse: "flemme" })]).rappel).toEqual({ titre: "Panna cotta", reponse: "flemme" });
    expect(apprentissage([passe({ choix: "bouger", reponse: "fait", detail: { quoi: "Piscine" } })]).rappel).toEqual({ titre: "Piscine", reponse: "fait" });
    expect(apprentissage([rate, fait]).rappel).toBeNull();
    expect(apprentissage([passe({ reponse: null }), fait]).rappel).toBeNull();
    expect(apprentissage([passe({ choix: "monde", reponse: "fait", detail: { qui: "Alex" } })]).rappel).toBeNull();
  });
});
