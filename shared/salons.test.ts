import { describe, expect, it } from "vitest";
import { dernierJour, memeSalon, momentDe, nommeLeSalon, phraseJours, reunirNotes } from "./salons";

const whosNext = { statut: "suivi" as const, jours: ["2027-01-16"], debut: "2027-01-16", fin: "2027-01-18" };

describe("le moment d'un salon", () => {
  it("suit ses jours de présence, pas les dates du salon", () => {
    expect(momentDe(whosNext, "2027-01-15")).toBe("avant");
    expect(momentDe(whosNext, "2027-01-16")).toBe("jour");
    expect(momentDe(whosNext, "2027-01-17")).toBe("apres");
  });
  it("un jour creux entre deux jours de présence reste le salon", () => {
    expect(momentDe({ ...whosNext, jours: ["2027-01-16", "2027-01-18"] }, "2027-01-17")).toBe("jour");
  });
  it("demande le jour avant de demander un accord", () => {
    expect(momentDe({ ...whosNext, statut: "propose", jours: [] }, "2027-01-04")).toBe("a_dater");
    expect(momentDe({ ...whosNext, statut: "propose" }, "2027-01-04")).toBe("a_valider");
  });
  it("annulé ou écarté l'emporte sur les dates", () => {
    expect(momentDe({ ...whosNext, statut: "annule" }, "2027-01-16")).toBe("annule");
    expect(momentDe({ ...whosNext, statut: "ecarte", jours: [] }, "2027-01-16")).toBe("ecarte");
  });
  it("le dernier jour est celui de sa présence, à défaut celui du salon", () => {
    expect(dernierJour(whosNext)).toBe("2027-01-16");
    expect(dernierJour({ ...whosNext, jours: [] })).toBe("2027-01-18");
  });
});

describe("reconnaître un salon dans un texte", () => {
  it("malgré la casse, les accents, l'apostrophe et l'esperluette", () => {
    expect(nommeLeSalon("On se croise à WHO’S NEXT samedi ?", "Who's Next")).toBe(true);
    expect(nommeLeSalon("I'll be at Whos Next on Saturday", "Who's Next")).toBe(true);
    expect(nommeLeSalon("Je passe à Maison et Objet vendredi", "Maison&Objet")).toBe(true);
    expect(nommeLeSalon("Je passe à Maison & Objet vendredi", "Maison&Objet")).toBe(true);
  });
  it("jamais au milieu d'un autre mot, ni pour une phrase voisine", () => {
    expect(nommeLeSalon("Le sommif du matin", "MIF")).toBe(false);
    expect(nommeLeSalon("Who is next on the list?", "Who's Next")).toBe(false);
    expect(nommeLeSalon("", "Who's Next")).toBe(false);
    expect(nommeLeSalon("Bonjour", "")).toBe(false);
  });
  it("deux campagnes parlent du même salon, écrit autrement", () => {
    const a = { nom: "Who's Next", debut: "2027-01-16", fin: "2027-01-18" };
    expect(memeSalon(a, { nom: "WHO’S NEXT Paris 2027", debut: "2027-01-16", fin: "2027-01-16" })).toBe(true);
    expect(memeSalon(a, { nom: "Who's Next", debut: "2027-09-03", fin: "2027-09-05" })).toBe(false);
    expect(memeSalon(a, { nom: "Maison&Objet", debut: "2027-01-14", fin: "2027-01-18" })).toBe(false);
  });
});

describe("une note écrite à deux endroits", () => {
  it("rien n'a bougé ailleurs : son texte, tel quel", () => {
    expect(reunirNotes("Lin", "Lin, 3 photos", "Lin")).toBe("Lin, 3 photos");
    expect(reunirNotes("Lin", "", "Lin")).toBe("");
  });
  it("complétée ailleurs entre-temps : ce qui est ajouté ici va à la suite, rien ne se perd", () => {
    expect(reunirNotes("Lin", "Lin\nRappeler mardi", "Lin et coton")).toBe("Lin et coton\nRappeler mardi");
    expect(reunirNotes("", "Rappeler mardi", "Lin et coton")).toBe("Lin et coton\nRappeler mardi");
    expect(reunirNotes("Lin", "Lin, budget en mars", "Lin et coton")).toBe("Lin et coton\nbudget en mars");
  });
  it("déjà enregistrée, ou rien de neuf ici : pas de doublon", () => {
    expect(reunirNotes("Lin", "Lin et coton", "Lin et coton")).toBe("Lin et coton");
    expect(reunirNotes("Lin", "Lin", "Lin et coton")).toBe("Lin et coton");
    expect(reunirNotes("", "Rappeler mardi", "Lin\nRappeler mardi")).toBe("Lin\nRappeler mardi");
  });
});

describe("dire les jours", () => {
  it("en français", () => {
    expect(phraseJours(["2027-01-16"], "fr")).toBe("samedi 16 janvier");
    expect(phraseJours(["2027-01-16", "2027-01-15"], "fr")).toBe("vendredi 15 et samedi 16 janvier");
    expect(phraseJours(["2027-01-31", "2027-02-01"], "fr")).toBe("dimanche 31 janvier et lundi 1er février");
    expect(phraseJours(["2027-02-14", "2027-02-15", "2027-02-16"], "fr")).toBe("du dimanche 14 au mardi 16 février");
    expect(phraseJours(["2027-01-14", "2027-01-16", "2027-01-18"], "fr")).toBe("jeudi 14, samedi 16 et lundi 18 janvier");
  });
  it("en anglais, et rien sans jour", () => {
    expect(phraseJours(["2027-01-16"], "en")).toBe("Saturday 16 January");
    expect(phraseJours(["2027-02-14", "2027-02-15", "2027-02-16"], "en")).toBe("Sunday 14 to Tuesday 16 February");
    expect(phraseJours([], "fr")).toBe("");
  });
});
