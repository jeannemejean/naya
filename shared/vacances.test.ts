import { describe, expect, it } from "vitest";
import { controlerVacances, estJourOuvre, jourDeRetour, jourEnVacances, jourHorsVacances, jourRendu, salonDuJour, joursEntre, joursVacancesDe, periodesVacances, premierJourTravaille, phraseVacances, vacancesEnCours, NOTE_VACANCES } from "./vacances";

const jour = (date: string, notes: string | null = NOTE_VACANCES, dayType = "off") => ({ date, dayType, notes });

it("estJourOuvre : les jours travaillés des réglages, lundi à vendredi par défaut", () => {
  expect(estJourOuvre("2027-01-01", null)).toBe(true); // vendredi
  expect(estJourOuvre("2027-01-02", "")).toBe(false); // samedi
  expect(estJourOuvre("2027-01-02", "mon, Sat")).toBe(true);
  expect(estJourOuvre("2027-01-01", "mon, Sat")).toBe(false);
});

describe("periodesVacances", () => {
  it("regroupe les jours qui se suivent, week-end compris, dans l'ordre", () => {
    expect(periodesVacances([jour("2027-01-02"), jour("2026-12-31"), jour("2027-01-01"), jour("2027-02-10")])).toEqual([
      { debut: "2026-12-31", fin: "2027-01-02" }, { debut: "2027-02-10", fin: "2027-02-10" },
    ]);
  });
  it("un jour off posé pour autre chose n'est pas une période de vacances", () => {
    expect(periodesVacances([jour("2026-12-31", null), jour("2027-01-01", NOTE_VACANCES, "full")])).toEqual([]);
  });
});

describe("joursEntre", () => {
  it("rend chaque jour, bornes comprises, à travers le changement d'heure", () => {
    expect(joursEntre({ debut: "2027-03-27", fin: "2027-03-29" })).toEqual(["2027-03-27", "2027-03-28", "2027-03-29"]);
  });
});

describe("controlerVacances", () => {
  const o = { aujourdhui: "2026-12-24" };
  it("accepte une période à venir, et une période commencée ramenée à aujourd'hui", () => {
    expect(controlerVacances({ debut: "2026-12-26", fin: "2027-01-03" }, o)).toEqual({ ok: true, periode: { debut: "2026-12-26", fin: "2027-01-03" } });
    expect(controlerVacances({ debut: "2026-12-20", fin: "2027-01-03" }, o)).toEqual({ ok: true, periode: { debut: "2026-12-24", fin: "2027-01-03" } });
  });
  it("refuse une date absente ou impossible, à l'envers, passée, ou plus de 60 jours", () => {
    const raison = (p: unknown) => { const r = controlerVacances(p, o); return r.ok ? "ok" : r.raison; };
    expect(raison({})).toBe("dates");
    expect(raison({ debut: "2027-02-30", fin: "2027-03-02" })).toBe("dates");
    expect(raison({ debut: "2027-01-03", fin: "2027-01-01" })).toBe("ordre");
    expect(raison({ debut: "2026-12-01", fin: "2026-12-10" })).toBe("passee");
    expect(raison({ debut: "2027-01-01", fin: "2027-06-01" })).toBe("trop_long");
  });
});

describe("vacancesEnCours et phraseVacances", () => {
  const p = [{ debut: "2026-12-26", fin: "2027-01-03" }];
  it("dit seulement les vacances du jour", () => {
    expect(vacancesEnCours(p, "2026-12-25")).toBeNull();
    expect(vacancesEnCours(p, "2026-12-26")).toEqual(p[0]);
    expect(vacancesEnCours(p, "2027-01-04")).toBeNull();
  });
  it("écrit la période en français, l'année seulement si elle change", () => {
    expect(phraseVacances(p[0], "fr")).toBe("du 26 décembre 2026 au 3 janvier 2027");
    expect(phraseVacances({ debut: "2027-02-08", fin: "2027-02-12" }, "fr")).toBe("du 8 février au 12 février");
    expect(phraseVacances({ debut: "2027-02-01", fin: "2027-02-01" }, "fr")).toBe("le 1er février");
  });
});

describe("où va une tâche posée pendant des vacances", () => {
  const off = joursVacancesDe([...["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"].map((d) => jour(d)), jour("2026-12-24", null), jour("2026-12-23", null, "half-am"), jour("2027-01-15", "vacances|half-am")]);
  const estTravaille = (iso: string) => ![0, 6].includes(new Date(`${iso}T12:00:00Z`).getUTCDay()) && !off.has(iso);
  const suivant = (iso: string) => { let d = iso; do d = new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10); while (!estTravaille(d)); return d; };
  const ou = (echeance: string | null, plancher = "2026-12-21") => jourHorsVacances({ date: "2026-12-29", echeance, plancher, estTravaille, suivant });

  it("seules les vacances comptent : ni un jour off posé à la main, ni une demi-journée", () =>
    expect(["2026-12-24", "2026-12-23", "2027-01-15"].map((d) => off.has(d))).toEqual([false, false, true]));
  it("au retour", () => expect([ou(null), ou("2027-01-04"), ou("2027-01-20")]).toEqual(["2027-01-04", "2027-01-04", "2027-01-04"]));
  it("échéance avant le retour : le dernier jour travaillé avant le départ", () => expect(ou("2026-12-30")).toBe("2026-12-25"));
  it("plus aucun jour travaillé avant le départ : au retour, jamais dans le passé", () => expect(ou("2026-12-30", "2026-12-28")).toBe("2027-01-04"));
});

describe("jourDeRetour", () => {
  it("le premier jour travaillé après les vacances", () => {
    expect(jourDeRetour({ debut: "2026-12-28", fin: "2027-01-01" }, "mon,tue,wed,thu,fri")).toBe("2027-01-04"); // un vendredi → lundi
    expect(jourDeRetour({ debut: "2026-12-28", fin: "2026-12-29" }, null)).toBe("2026-12-30");
    expect(jourDeRetour({ debut: "2026-12-28", fin: "2026-12-29" }, "Mon, Thu")).toBe("2026-12-31");
  });
  it("d'autres vacances juste après le week-end : le retour est après elles", () => {
    const suite = { debut: "2026-12-28", fin: "2027-01-01" };
    expect(jourDeRetour({ debut: "2026-12-21", fin: "2026-12-25" }, null, [suite])).toBe("2027-01-04");
    expect(premierJourTravaille("2026-12-26", null, [])).toBe("2026-12-28");
  });
});

describe("le réglage d'avant d'une journée", () => {
  it("est gardé pendant les vacances et rendu après", () => {
    const demi = { date: "2026-12-24", dayType: "half-am", notes: null };
    const enVacances = jourEnVacances("2026-12-24", demi);
    expect(periodesVacances([enVacances])).toHaveLength(1);
    expect(jourEnVacances("2026-12-24", enVacances)).toBe(enVacances); // prolongées : le premier réglage reste
    expect(jourRendu(enVacances)).toEqual(demi);
    expect(jourRendu(jourEnVacances("2026-12-24"))).toBeNull();
  });
  it("un jour de salon se ferme pareil, porte sa fiche et rend le même réglage", () => {
    const salon = jourEnVacances("2027-01-15", { date: "2027-01-15", dayType: "half-am", notes: null }, 12);
    expect(salon).toEqual({ date: "2027-01-15", dayType: "off", notes: "vacances|half-am|salon:12" });
    expect(salonDuJour(salon)).toBe(12);
    expect(jourRendu(salon)).toEqual({ date: "2027-01-15", dayType: "half-am", notes: null });
    const samedi = jourEnVacances("2027-01-16", undefined, 12);
    expect(salonDuJour(samedi)).toBe(12);
    expect(jourRendu(samedi)).toBeNull();
    expect(salonDuJour(jourEnVacances("2027-01-16"))).toBeNull();
  });
});
