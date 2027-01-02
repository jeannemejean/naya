import { describe, it, expect, vi } from "vitest";

// Stockage mocké : une ligne user_preferences en mémoire.
const etat = vi.hoisted(() => ({ ligne: null as { filConducteurDepuis: Date | null } | null }));
vi.mock("../../db", () => ({
  db: {
    select: () => ({ from: () => ({ where: () => Promise.resolve(etat.ligne ? [etat.ligne] : []) }) }),
    insert: () => ({
      values: () => ({
        onConflictDoNothing: () => { if (!etat.ligne) etat.ligne = { filConducteurDepuis: null }; return Promise.resolve(); },
      }),
    }),
    update: () => ({
      set: (v: any) => ({
        where: () => ({
          returning: () => {
            if (etat.ligne && !etat.ligne.filConducteurDepuis) {
              etat.ligne.filConducteurDepuis = v.filConducteurDepuis;
              return Promise.resolve([{ filConducteurDepuis: v.filConducteurDepuis }]);
            }
            return Promise.resolve([]);
          },
        }),
      }),
    }),
  },
}));

import { accueilV2ActifPour, aquarelleActivePour, atelierV2ActifPour, budgetProductionActifPour, filActifPour, mailsActifsPour, miseEnRoute, planReboursActifPour, reglesContenuActivesPour } from "./interrupteur";

describe("filActifPour", () => {
  it("reconnaît les ids de la liste, espaces tolérés", () => {
    const env = { FIL_CONDUCTEUR_USERS: " a, b " } as NodeJS.ProcessEnv;
    expect(filActifPour("a", env)).toBe(true);
    expect(filActifPour("b", env)).toBe(true);
    expect(filActifPour("c", env)).toBe(false);
  });
  it("faux quand la variable est vide ou absente", () => {
    expect(filActifPour("a", { FIL_CONDUCTEUR_USERS: "" } as NodeJS.ProcessEnv)).toBe(false);
    expect(filActifPour("a", {} as NodeJS.ProcessEnv)).toBe(false);
  });
});

// 19 nov. 2026 : Jeanne coupe les tâches « Répondre à » ; on les rallume par FIL_MAILS_USERS.
describe("mailsActifsPour", () => {
  it("faux par défaut, même pour une utilisatrice du fil", () => {
    expect(mailsActifsPour("a", { FIL_CONDUCTEUR_USERS: "a" } as NodeJS.ProcessEnv)).toBe(false);
  });
  it("vrai seulement si elle est aussi dans FIL_MAILS_USERS", () => {
    const env = { FIL_CONDUCTEUR_USERS: "a,b", FIL_MAILS_USERS: " a " } as NodeJS.ProcessEnv;
    expect(mailsActifsPour("a", env)).toBe(true);
    expect(mailsActifsPour("b", env)).toBe(false);
    expect(mailsActifsPour("c", { FIL_MAILS_USERS: "c" } as NodeJS.ProcessEnv)).toBe(false);
  });
});

describe("planReboursActifPour", () => {
  it("faux sans la variable, faux sans le fil, vrai avec les deux", () => {
    expect(planReboursActifPour("a", { FIL_CONDUCTEUR_USERS: "a" } as NodeJS.ProcessEnv)).toBe(false);
    expect(planReboursActifPour("a", { PLAN_REBOURS_USERS: "a" } as NodeJS.ProcessEnv)).toBe(false);
    expect(planReboursActifPour("a", { FIL_CONDUCTEUR_USERS: "a", PLAN_REBOURS_USERS: " b , a" } as NodeJS.ProcessEnv)).toBe(true);
  });
});

describe("budgetProductionActifPour", () => {
  it("faux sans la variable, faux sans le fil, vrai avec les deux", () => {
    expect(budgetProductionActifPour("a", { FIL_CONDUCTEUR_USERS: "a" } as NodeJS.ProcessEnv)).toBe(false);
    expect(budgetProductionActifPour("a", { CAMPAGNES_BUDGET_USERS: "a" } as NodeJS.ProcessEnv)).toBe(false);
    expect(budgetProductionActifPour("a", { FIL_CONDUCTEUR_USERS: "a", CAMPAGNES_BUDGET_USERS: " b , a" } as NodeJS.ProcessEnv)).toBe(true);
  });
});

describe("miseEnRoute", () => {
  it("pose la date au premier appel (nouveau) et la conserve ensuite", async () => {
    etat.ligne = null;
    const t1 = new Date("2026-11-12T08:00:00Z");
    const t2 = new Date("2026-11-13T08:00:00Z");
    const a = await miseEnRoute("u1", t1);
    expect(a).toEqual({ depuis: t1, nouveau: true });
    const b = await miseEnRoute("u1", t2);
    expect(b).toEqual({ depuis: t1, nouveau: false });
  });
});

describe("reglesContenuActivesPour", () => {
  it("exige le fil et REGLES_CONTENU_USERS", () => {
    expect(reglesContenuActivesPour("u", { FIL_CONDUCTEUR_USERS: "u", REGLES_CONTENU_USERS: "u" } as NodeJS.ProcessEnv)).toBe(true);
    expect(reglesContenuActivesPour("u", { REGLES_CONTENU_USERS: "u" } as NodeJS.ProcessEnv)).toBe(false);
    expect(reglesContenuActivesPour("u", { FIL_CONDUCTEUR_USERS: "u" } as NodeJS.ProcessEnv)).toBe(false);
  });
});

describe("accueilV2ActifPour", () => {
  it("exige le fil et ACCUEIL_V2_USERS", () => {
    expect(accueilV2ActifPour("u", { FIL_CONDUCTEUR_USERS: "u", ACCUEIL_V2_USERS: "u" } as NodeJS.ProcessEnv)).toBe(true);
    expect(accueilV2ActifPour("u", { ACCUEIL_V2_USERS: "u" } as NodeJS.ProcessEnv)).toBe(false);
    expect(accueilV2ActifPour("u", { FIL_CONDUCTEUR_USERS: "u" } as NodeJS.ProcessEnv)).toBe(false);
  });
});

describe("atelierV2ActifPour", () => {
  it("exige le fil et ATELIER_V2_USERS", () => {
    expect(atelierV2ActifPour("u", { FIL_CONDUCTEUR_USERS: "u", ATELIER_V2_USERS: " u " } as NodeJS.ProcessEnv)).toBe(true);
    expect(atelierV2ActifPour("u", { ATELIER_V2_USERS: "u" } as NodeJS.ProcessEnv)).toBe(false);
    expect(atelierV2ActifPour("v", { FIL_CONDUCTEUR_USERS: "v", ATELIER_V2_USERS: "u" } as NodeJS.ProcessEnv)).toBe(false);
  });
});

describe("lectureCampagnesActivePour", () => {
  it("demande le budget de production ET CAMPAGNES_LECTURE_USERS", async () => {
    const { lectureCampagnesActivePour } = await import("./interrupteur");
    const base = { FIL_CONDUCTEUR_USERS: "u", CAMPAGNES_BUDGET_USERS: "u" };
    expect(lectureCampagnesActivePour("u", { ...base, CAMPAGNES_LECTURE_USERS: " u " } as NodeJS.ProcessEnv)).toBe(true);
    expect(lectureCampagnesActivePour("u", base as NodeJS.ProcessEnv)).toBe(false);
    expect(lectureCampagnesActivePour("u", { FIL_CONDUCTEUR_USERS: "u", CAMPAGNES_LECTURE_USERS: "u" } as NodeJS.ProcessEnv)).toBe(false);
  });
});

describe("strategiesActivesPour", () => {
  it("exige le fil, le plan à rebours et STRATEGIES_USERS", async () => {
    const { strategiesActivesPour } = await import("./interrupteur");
    const tout = { FIL_CONDUCTEUR_USERS: "u", PLAN_REBOURS_USERS: "u", STRATEGIES_USERS: " u , v" };
    expect(strategiesActivesPour("u", tout as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(strategiesActivesPour("v", tout as unknown as NodeJS.ProcessEnv)).toBe(false);
    for (const manque of Object.keys(tout)) {
      expect(strategiesActivesPour("u", { ...tout, [manque]: "" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    }
  });
});

describe("aquarelleActivePour", () => {
  const env = (o: Record<string, string>) => ({ FIL_CONDUCTEUR_USERS: "u1", ACCUEIL_V2_USERS: "u1", ...o }) as unknown as NodeJS.ProcessEnv;
  it("vrai pour un compte listé", () => expect(aquarelleActivePour("u1", env({ AQUARELLE_USERS: " u2, u1 " }))).toBe(true));
  it("faux pour les autres, et sans la variable", () => {
    expect(aquarelleActivePour("u1", env({ AQUARELLE_USERS: "u2" }))).toBe(false);
    expect(aquarelleActivePour("u1", env({ AQUARELLE_USERS: "" }))).toBe(false);
    expect(aquarelleActivePour("u1", env({}))).toBe(false);
  });
  it("faux sans l'accueil v2, dont il dépend", () => expect(aquarelleActivePour("u1", env({ AQUARELLE_USERS: "u1", ACCUEIL_V2_USERS: "" }))).toBe(false));
});
