import { describe, it, expect } from "vitest";
import { repackDay, repackDayAvecEcheances, repackDayParRang, tachesARebalancer, type RepackTask } from "./schedule-repack";

const opts = {
  dayStartMin: 9 * 60,    // 09:00
  dayEndMin: 18 * 60,     // 18:00
  lunchStartMin: 12 * 60, // 12:00
  lunchEndMin: 13 * 60,   // 13:00
  lunchEnabled: true,
};

function assertNoOverlap(scheduled: { startMin: number; durationMin: number }[]) {
  const sorted = [...scheduled].sort((a, b) => a.startMin - b.startMin);
  for (let i = 1; i < sorted.length; i++) {
    const prevEnd = sorted[i - 1].startMin + sorted[i - 1].durationMin;
    expect(sorted[i].startMin).toBeGreaterThanOrEqual(prevEnd);
  }
}

function apply(tasks: RepackTask[], moves: { id: number; newStartMin: number }[], overflow: number[] = []) {
  const m = new Map(moves.map((x) => [x.id, x.newStartMin]));
  return tasks
    .filter((t) => !overflow.includes(t.id))
    .map((t) => ({ startMin: m.has(t.id) ? m.get(t.id)! : t.startMin, durationMin: t.durationMin }));
}

describe("repackDay", () => {
  it("résout le chevauchement réel #177(16:25,45) / #176(16:30,40)", () => {
    const tasks: RepackTask[] = [
      { id: 177, startMin: 985, durationMin: 45 }, // 16:25–17:10
      { id: 176, startMin: 990, durationMin: 40 }, // 16:30–17:10  (overlap)
    ];
    const { moves, overflow } = repackDay(tasks, opts);
    expect(moves.find((m) => m.id === 177)).toBeUndefined();
    expect(moves.find((m) => m.id === 176)?.newStartMin).toBe(1030); // 17:10
    assertNoOverlap(apply(tasks, moves, overflow));
  });

  it("ne touche pas une journée déjà sans chevauchement (bout-à-bout)", () => {
    const tasks: RepackTask[] = [
      { id: 1, startMin: 840, durationMin: 40 }, // 14:00–14:40
      { id: 2, startMin: 880, durationMin: 45 }, // 14:40–15:25
    ];
    const r = repackDay(tasks, opts);
    expect(r.moves).toEqual([]);
    expect(r.overflow).toEqual([]);
  });

  it("ne déplace jamais une tâche avant 'floorMin'", () => {
    const tasks: RepackTask[] = [
      { id: 10, startMin: 985, durationMin: 45 },
      { id: 11, startMin: 990, durationMin: 40 },
    ];
    const { moves, overflow } = repackDay(tasks, { ...opts, floorMin: 1000 });
    const final = apply(tasks, moves, overflow);
    for (const t of final) expect(t.startMin).toBeGreaterThanOrEqual(1000);
    assertNoOverlap(final);
  });

  it("ne pose pas une tâche à cheval sur la pause déjeuner", () => {
    const tasks: RepackTask[] = [{ id: 20, startMin: 690, durationMin: 40 }];
    expect(repackDay(tasks, opts).moves.find((m) => m.id === 20)?.newStartMin).toBe(780); // 13:00
  });

  it("garantit zéro chevauchement sur une cascade", () => {
    const tasks: RepackTask[] = [
      { id: 1, startMin: 600, durationMin: 60 },
      { id: 2, startMin: 610, durationMin: 30 },
      { id: 3, startMin: 615, durationMin: 30 },
    ];
    const { moves, overflow } = repackDay(tasks, opts);
    assertNoOverlap(apply(tasks, moves, overflow));
  });

  it("déplanifie (overflow) une tâche qui finirait après la fin de journée (18:00)", () => {
    const tasks: RepackTask[] = [
      { id: 1, startMin: 17 * 60, durationMin: 45 },  // 17:00–17:45 → OK
      { id: 2, startMin: 17 * 60 + 30, durationMin: 60 }, // poussée à 17:45, finirait 18:45 → overflow
    ];
    const { moves, overflow } = repackDay(tasks, opts);
    expect(overflow).toContain(2);
    expect(overflow).not.toContain(1);
    assertNoOverlap(apply(tasks, moves, overflow));
  });

  it("une tâche pile jusqu'à 18:00 reste planifiée (pas d'overflow)", () => {
    const tasks: RepackTask[] = [{ id: 1, startMin: 17 * 60, durationMin: 60 }]; // 17:00–18:00
    expect(repackDay(tasks, opts).overflow).toEqual([]);
  });
});

/**
 * Plages occupées par des éléments que le re-tassage ne possède pas et ne peut pas
 * déplacer : rendez-vous Google Agenda et tâches DÉJÀ TERMINÉES (leur créneau est de
 * l'histoire, on ne le réattribue pas). Avant, `repackDay` ne connaissait que la pause
 * déjeuner et les rituels ancrés : il re-tassait par-dessus ces plages-là.
 */
describe("repackDay — plages bloquées externes (rendez-vous, tâches terminées)", () => {
  it("ne pose pas une tâche sur une plage bloquée", () => {
    const tasks: RepackTask[] = [{ id: 1, startMin: 600, durationMin: 30 }]; // 10:00–10:30
    const { moves, overflow } = repackDay(tasks, {
      ...opts,
      blockedRanges: [{ start: 615, end: 690 }], // 10:15–11:30
    });
    expect(overflow).toEqual([]);
    expect(moves.find((m) => m.id === 1)?.newStartMin).toBe(690); // poussée à 11:30
  });

  it("laisse intacte une tâche qui ne touche aucune plage bloquée", () => {
    const tasks: RepackTask[] = [{ id: 1, startMin: 540, durationMin: 30 }]; // 09:00–09:30
    const r = repackDay(tasks, { ...opts, blockedRanges: [{ start: 630, end: 690 }] });
    expect(r.moves).toEqual([]);
    expect(r.overflow).toEqual([]);
  });

  it("enchaîne autour de plusieurs plages bloquées sans jamais les chevaucher", () => {
    const blockedRanges = [
      { start: 600, end: 660 }, // 10:00–11:00
      { start: 690, end: 720 }, // 11:30–12:00
    ];
    const tasks: RepackTask[] = [
      { id: 1, startMin: 570, durationMin: 60 }, // 09:30, déborderait sur le 1er bloc
      { id: 2, startMin: 600, durationMin: 30 },
    ];
    const { moves, overflow } = repackDay(tasks, { ...opts, blockedRanges });
    expect(overflow).toEqual([]);

    const final = apply(tasks, moves, overflow);
    assertNoOverlap(final);
    for (const t of final) {
      for (const b of blockedRanges) {
        expect(t.startMin < b.end && t.startMin + t.durationMin > b.start).toBe(false);
      }
    }
  });

  it("ne renvoie jamais une plage bloquée dans les moves (elle n'appartient pas au re-tassage)", () => {
    const tasks: RepackTask[] = [{ id: 1, startMin: 600, durationMin: 30 }];
    const { moves } = repackDay(tasks, { ...opts, blockedRanges: [{ start: 600, end: 660 }] });
    expect(moves.every((m) => m.id === 1)).toBe(true);
  });
});

describe("repackDay — tâches sans créneau (exigence : rien de « non planifié »)", () => {
  const OPTS = {
    dayStartMin: 9 * 60, dayEndMin: 18 * 60,
    lunchStartMin: 12 * 60, lunchEndMin: 14 * 60, lunchEnabled: true,
  };

  it("place une tâche sans créneau après les tâches déjà horodatées", () => {
    const { moves, overflow } = repackDay([
      { id: 2, startMin: 0, durationMin: 30, unplaced: true },
      { id: 1, startMin: 9 * 60, durationMin: 60 },
    ], OPTS);

    expect(overflow).toEqual([]);
    // La tâche 1 garde 09:00, la tâche 2 se range juste derrière à 10:00.
    expect(moves).toEqual([{ id: 2, newStartMin: 10 * 60, newEndMin: 10 * 60 + 30 }]);
  });

  it("produit toujours un move pour une tâche sans créneau, même si l'heure coïncide", () => {
    const { moves } = repackDay(
      [{ id: 1, startMin: 9 * 60, durationMin: 30, unplaced: true }],
      OPTS,
    );
    // startMin vaudrait 09:00 par coïncidence : sans ce cas, la tâche resterait sans heure.
    expect(moves).toEqual([{ id: 1, newStartMin: 9 * 60, newEndMin: 9 * 60 + 30 }]);
  });

  it("reporte en overflow ce qui ne tient plus dans la journée", () => {
    const { moves, overflow } = repackDay([
      { id: 1, startMin: 17 * 60, durationMin: 60 },        // 17:00 → 18:00, tient
      { id: 2, startMin: 0, durationMin: 60, unplaced: true }, // ne tient plus
    ], OPTS);

    expect(moves).toEqual([]);
    expect(overflow).toEqual([2]);
  });

  it("respecte « maintenant » : l'après-midi, rien n'est placé le matin", () => {
    const { moves, overflow } = repackDay(
      [{ id: 1, startMin: 0, durationMin: 60, unplaced: true }],
      { ...OPTS, floorMin: 15 * 60 }, // il est 15h
    );

    expect(overflow).toEqual([]);
    expect(moves).toEqual([{ id: 1, newStartMin: 15 * 60, newEndMin: 16 * 60 }]);
  });

  it("saute la pause déjeuner pour une tâche sans créneau", () => {
    const { moves } = repackDay(
      [{ id: 1, startMin: 0, durationMin: 60, unplaced: true }],
      { ...OPTS, floorMin: 11 * 60 + 30 }, // 11:30, chevaucherait 12:00-14:00
    );

    expect(moves).toEqual([{ id: 1, newStartMin: 14 * 60, newEndMin: 15 * 60 }]);
  });
});

describe("repackDay — créneau régulier choisi par l'utilisatrice (2 déc. 2026)", () => {
  // Un créneau du soir ou qui en chevauche un autre partait au jour suivant, puis la
  // matérialisation recréait l'occurrence à sa vraie date : doublons sur toute la semaine.
  it("hors des heures de travail : il reste à son heure, jamais renvoyé à un autre jour", () => {
    const { moves, overflow } = repackDay([{ id: 5, startMin: 18 * 60, durationMin: 60, anchored: true, rituel: true }], opts);
    expect(overflow).toEqual([]);
    expect(moves).toEqual([]);
  });
  it("sur un rendez-vous de l'agenda : il glisse au créneau libre le plus proche du même jour (3 déc. 2026)", () => {
    // Tournage 14:00–15:30 sur « Bilan annuel » 14:30–15:30 ; séance photo et 2e tournage ensuite.
    const { moves, overflow } = repackDay([
      { id: 1072, startMin: 14 * 60, durationMin: 90, anchored: true, rituel: true },
      { id: 1088, startMin: 15 * 60 + 45, durationMin: 60, anchored: true, rituel: true },
      { id: 1070, startMin: 16 * 60 + 45, durationMin: 90, anchored: true, rituel: true },
    ], { ...opts, floorMin: 10 * 60 + 55, blockedRanges: [{ start: 14 * 60 + 30, end: 15 * 60 + 30 }] });
    expect(overflow).toEqual([]);
    expect(moves).toEqual([{ id: 1072, newStartMin: 13 * 60, newEndMin: 14 * 60 + 30 }]);
  });
  it("sur un rendez-vous, sans aucune place ce jour-là : il reste à son heure", () => {
    const { moves, overflow } = repackDay([{ id: 1, startMin: 14 * 60, durationMin: 90, anchored: true, rituel: true }],
      { ...opts, blockedRanges: [{ start: 9 * 60, end: 12 * 60 }, { start: 13 * 60, end: 18 * 60 }] });
    expect(overflow).toEqual([]);
    expect(moves).toEqual([]);
  });
  it("deux créneaux réguliers qui se chevauchent : aucun ne part au jour suivant", () => {
    const { overflow } = repackDay([
      { id: 3, startMin: 14 * 60, durationMin: 90, anchored: true, rituel: true },
      { id: 7, startMin: 14 * 60 + 30, durationMin: 60, anchored: true, rituel: true },
    ], opts);
    expect(overflow).toEqual([]);
  });
});

describe("repackDay — tâches ancrées (rituels schedulingMode='fixed')", () => {
  // Une tâche ancrée garde IMPÉRATIVEMENT son créneau : le repack ne doit jamais
  // la déplacer (promesse UI « rien ne sera planifié par-dessus »). Les tâches
  // flexibles doivent se ranger autour d'elle, y compris quand le curseur du
  // matin déborderait naturellement sur son créneau.

  it("un rituel à 14:00 reste à 14:00 même si le matin déborde ; la flexible qui le chevaucherait passe après", () => {
    const tasks: RepackTask[] = [
      { id: 1, startMin: 9 * 60, durationMin: 180 },        // 09:00–12:00, flexible, tient tel quel
      { id: 2, startMin: 12 * 60, durationMin: 90 },        // voudrait 12:00, poussée par la pause déj. puis par l'ancre
      { id: 100, startMin: 14 * 60, durationMin: 30, anchored: true }, // rituel 14:00–14:30
    ];
    const { moves, overflow } = repackDay(tasks, opts);

    expect(overflow).toEqual([]);
    // L'ancre ne bouge JAMAIS.
    expect(moves.find((m) => m.id === 100)).toBeUndefined();
    // La flexible #1 tient avant l'ancre : pas de move.
    expect(moves.find((m) => m.id === 1)).toBeUndefined();
    // La flexible #2 est repoussée après la fin de l'ancre (14:30), pas avant.
    const move2 = moves.find((m) => m.id === 2);
    expect(move2?.newStartMin).toBe(14 * 60 + 30);

    const final = apply(tasks, moves, overflow);
    assertNoOverlap(final);
    // Vérifie explicitement que rien ne chevauche le créneau de l'ancre.
    const anchorFinal = { startMin: 14 * 60, durationMin: 30 };
    for (const t of final) {
      if (t.startMin === anchorFinal.startMin) continue; // c'est l'ancre elle-même
      const noOverlap = t.startMin >= anchorFinal.startMin + anchorFinal.durationMin
        || t.startMin + t.durationMin <= anchorFinal.startMin;
      expect(noOverlap).toBe(true);
    }
  });

  it("un rituel à 09:00 (début de journée) reste à 09:00 ; une flexible qui voulait 09:00 passe après", () => {
    const tasks: RepackTask[] = [
      { id: 200, startMin: 9 * 60, durationMin: 60, anchored: true }, // rituel 09:00–10:00
      { id: 201, startMin: 9 * 60, durationMin: 30 },                  // flexible voulant aussi 09:00
    ];
    const { moves, overflow } = repackDay(tasks, opts);

    expect(overflow).toEqual([]);
    expect(moves.find((m) => m.id === 200)).toBeUndefined();
    expect(moves.find((m) => m.id === 201)?.newStartMin).toBe(10 * 60);
  });

  it("sans aucune tâche ancrée, comportement identique à avant (non-régression, cascade)", () => {
    const tasks: RepackTask[] = [
      { id: 1, startMin: 600, durationMin: 60 },
      { id: 2, startMin: 610, durationMin: 30 },
      { id: 3, startMin: 615, durationMin: 30 },
    ];
    const { moves, overflow } = repackDay(tasks, opts);
    assertNoOverlap(apply(tasks, moves, overflow));
  });

  it("une flexible qui rentre avant l'ancre reste avant ; l'ordre relatif des flexibles est préservé", () => {
    const tasks: RepackTask[] = [
      { id: 1, startMin: 9 * 60, durationMin: 60 },        // 09:00–10:00, tient avant l'ancre
      { id: 2, startMin: 10 * 60, durationMin: 60 },       // 10:00–11:00, tient avant l'ancre
      { id: 100, startMin: 14 * 60, durationMin: 30, anchored: true }, // rituel 14:00–14:30
    ];
    const { moves, overflow } = repackDay(tasks, opts);

    expect(overflow).toEqual([]);
    // Aucune des deux flexibles n'a besoin de bouger : elles tiennent avant l'ancre.
    expect(moves.find((m) => m.id === 1)).toBeUndefined();
    expect(moves.find((m) => m.id === 2)).toBeUndefined();
    expect(moves.find((m) => m.id === 100)).toBeUndefined();
  });
});

describe("repackDay — respiration entre les tâches", () => {
  it("insère le tampon entre deux tâches consécutives", () => {
    const tasks: RepackTask[] = [
      { id: 1, startMin: 540, durationMin: 30 }, // 09:00–09:30
      { id: 2, startMin: 570, durationMin: 30 }, // 09:30 → doit passer à 09:40
    ];
    const { moves } = repackDay(tasks, { ...opts, bufferMin: 10 });
    expect(moves.find((m) => m.id === 2)?.newStartMin).toBe(580);
  });

  it("n'insère pas de tampon avant la première tâche de la journée", () => {
    const tasks: RepackTask[] = [{ id: 1, startMin: 540, durationMin: 30 }];
    const r = repackDay(tasks, { ...opts, bufferMin: 10 });
    expect(r.moves).toEqual([]);
  });

  it("une flexible qui suit une ancre démarre pile à sa fin, sans tampon ajouté après elle", () => {
    // Sans ce test, un bug qui ajouterait bufferMin après skipAnchors() passerait
    // inaperçu : la tâche 2 chevauche l'ancre et DOIT être repoussée exactement à
    // sa fin (09:30), jamais à 09:30+10 — le tampon ne s'insère qu'entre deux
    // tâches flexibles, jamais après une ancre.
    const tasks: RepackTask[] = [
      { id: 100, startMin: 9 * 60, durationMin: 30, anchored: true }, // rituel 09:00–09:30
      { id: 2, startMin: 9 * 60, durationMin: 30 },                    // flexible, chevauche l'ancre
    ];
    const { moves } = repackDay(tasks, { ...opts, bufferMin: 10 });
    expect(moves.find((m) => m.id === 2)?.newStartMin).toBe(9 * 60 + 30);
  });

  it("ne fait pas déborder une tâche qui finit pile à la fin de journée", () => {
    const tasks: RepackTask[] = [{ id: 1, startMin: 17 * 60, durationMin: 60 }]; // 17:00–18:00
    expect(repackDay(tasks, { ...opts, bufferMin: 15 }).overflow).toEqual([]);
  });

  it("tampon absent ou nul = comportement inchangé", () => {
    const tasks: RepackTask[] = [
      { id: 1, startMin: 540, durationMin: 30 },
      { id: 2, startMin: 570, durationMin: 30 },
    ];
    expect(repackDay(tasks, { ...opts, bufferMin: 0 }).moves).toEqual([]);
    expect(repackDay(tasks, opts).moves).toEqual([]);
  });

  it("le tampon avance le curseur DANS une plage bloquée : la tâche suivante démarre à la fin de la plage", () => {
    // Tâche A 09:00–09:30 + tampon 10 → curseur à 09:40. Une plage bloquée
    // 09:35–10:30 (rendez-vous) chevauche ce curseur : la tâche suivante doit
    // être repoussée à la fin de la plage (10:30), pas à 09:40. Ce cas combine
    // bufferMin et blockedRanges — absent avant cette revue malgré le fait que
    // la respiration est posée directement sur la feature blockedRanges.
    const tasks: RepackTask[] = [
      { id: 1, startMin: 9 * 60, durationMin: 30 },       // 09:00–09:30
      { id: 2, startMin: 9 * 60 + 40, durationMin: 30 },  // voudrait 09:40, juste après le tampon
    ];
    const { moves, overflow } = repackDay(tasks, {
      ...opts,
      bufferMin: 10,
      blockedRanges: [{ start: 9 * 60 + 35, end: 10 * 60 + 30 }], // 09:35–10:30
    });
    expect(overflow).toEqual([]);
    expect(moves.find((m) => m.id === 1)).toBeUndefined(); // tâche 1 ne bouge pas
    expect(moves.find((m) => m.id === 2)?.newStartMin).toBe(10 * 60 + 30); // poussée à la fin de la plage
  });
});

describe("repackDayAvecEcheances", () => {
  // Journée pleine : 9h-18h moins 1h de déjeuner = 480 min.
  const plein = (n: number, base = 0): RepackTask[] =>
    Array.from({ length: n }, (_, i) => ({ id: base + i + 1, startMin: 9 * 60 + i * 60, durationMin: 60 }));

  it("sans échéance, se comporte comme repackDay", () => {
    const tasks = plein(9);
    expect(repackDayAvecEcheances(tasks, opts, "2026-10-16")).toEqual({ ...repackDay(tasks, opts), forcees: [] });
  });

  it("une tâche dont l'échéance tombe avant le jour suivant ne déborde pas : une autre part à sa place", () => {
    // 8 tâches d'1h tiennent ; la 9e (préparation d'un post publié le 16) déborderait.
    const tasks = [...plein(8), { id: 99, startMin: 17 * 60 + 30, durationMin: 60, echeance: "2026-10-16" }];
    const r = repackDayAvecEcheances(tasks, opts, "2026-10-16", "2026-10-19");
    expect(r.overflow).not.toContain(99);
    expect(r.overflow).toHaveLength(1);
    expect(r.forcees).toEqual([]);
    assertNoOverlap(apply(tasks, r.moves, r.overflow));
  });

  it("une échéance postérieure au jour suivant peut déborder normalement", () => {
    const tasks = [...plein(8), { id: 99, startMin: 17 * 60 + 30, durationMin: 60, echeance: "2026-10-20" }];
    const r = repackDayAvecEcheances(tasks, opts, "2026-10-16", "2026-10-19");
    expect(r.overflow).toContain(99);
  });

  it("si même les tâches à échéance ne tiennent pas, elles restent sur le jour (forcées), jamais reportées après le post", () => {
    const tasks = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, startMin: 9 * 60, durationMin: 60, echeance: "2026-10-16" }));
    const r = repackDayAvecEcheances(tasks, opts, "2026-10-16", "2026-10-19");
    expect(r.overflow).toEqual([]);
    expect(r.forcees).toHaveLength(2);
  });
});

describe("tachesARebalancer", () => {
  it("laisse les tâches perso à leur place", () => {
    expect(tachesARebalancer([{ id: 1, completed: false, source: "vie_perso" }, { id: 2, completed: false, source: "manual" }]).map((t) => t.id)).toEqual([2]);
  });

  it("écarte les tâches faites et celles liées à un post (tenues par sa date de publication)", () => {
    const r = tachesARebalancer([
      { id: 1, completed: false, contentId: null },
      { id: 2, completed: true, contentId: null },
      { id: 3, completed: false, contentId: 216 },
      { id: 4, completed: false },
    ]);
    expect(r.map((t) => t.id)).toEqual([1, 4]);
  });
});

describe("tachesARebalancer — relance de prospect", () => {
  it("« Relancer X » garde la date demandée par le prospect : jamais déplacée", () => {
    const taches = [
      { id: 1, completed: false, contentId: null, source: "relance_prospect" },
      { id: 2, completed: false, contentId: null, source: "manual" },
    ];
    expect(tachesARebalancer(taches).map((t) => t.id)).toEqual([2]);
  });
});

describe("tachesARebalancer — atelier de contenu", () => {
  it("une tâche d'atelier a une échéance : le rééquilibrage ne la déplace pas", () => {
    const taches = [
      { id: 1, completed: false, contentId: null, taskType: "atelier_contenu", actionData: { echeance: "2026-10-21" } },
      { id: 2, completed: false, contentId: null, taskType: "atelier_validation", actionData: { echeance: "2026-10-21" } },
      { id: 3, completed: false, contentId: null, taskType: "generic", actionData: null },
    ];
    expect(tachesARebalancer(taches).map((t) => t.id)).toEqual([3]);
  });
});

// Chef d'orchestre (spec 2026-11-19, §2) : qui déborde se choisit au rang, pas à l'heure.
describe("repackDayParRang", () => {
  // Journée 09:00–18:00, pause 12–13 : 480 min de travail.
  it("sans débordement : identique à repackDayAvecEcheances", () => {
    const tasks = [
      { id: 1, startMin: 9 * 60, durationMin: 60, rang: 1 },
      { id: 2, startMin: 10 * 60, durationMin: 60, rang: 0 },
    ];
    expect(repackDayParRang(tasks, opts, "2026-11-19", "2026-11-20")).toEqual(repackDayAvecEcheances(tasks, opts, "2026-11-19", "2026-11-20"));
  });
  it("journée trop pleine : c'est le moins bien classé qui part, même s'il est tôt", () => {
    const tasks = [
      { id: 10, startMin: 9 * 60, durationMin: 240, rang: 2 },   // vieille tâche le matin
      { id: 11, startMin: 13 * 60, durationMin: 240, rang: 1 },
      { id: 12, startMin: 17 * 60, durationMin: 60, rang: 0, unplaced: true as const }, // urgente arrivée en fin
    ];
    const r = repackDayParRang(tasks, opts, "2026-11-19", "2026-11-20");
    expect(r.overflow).toEqual([10]);
    expect(r.forcees).toEqual([]);
    const placees = tasks.filter((t) => !r.overflow.includes(t.id)).map((t) => ({ ...t, startMin: r.moves.find((m) => m.id === t.id)?.newStartMin ?? t.startMin }));
    assertNoOverlap(placees);
    for (const t of placees) expect(t.startMin + t.durationMin).toBeLessThanOrEqual(18 * 60);
  });
  it("les tâches qui restent gardent l'ordre de la journée", () => {
    const tasks = [
      { id: 20, startMin: 9 * 60, durationMin: 120, rang: 1 },
      { id: 21, startMin: 11 * 60, durationMin: 60, rang: 3 },
      { id: 22, startMin: 13 * 60, durationMin: 240, rang: 0 },
      { id: 23, startMin: 17 * 60, durationMin: 120, rang: 2 },
    ];
    const r = repackDayParRang(tasks, opts, "2026-11-19", "2026-11-20");
    // 23 (rang 2) part ; 21 (rang 3, 1 h) se glisse dans la matinée qui reste libre.
    expect(r.overflow).toEqual([23]);
    const debut = (id: number) => r.moves.find((m) => m.id === id)?.newStartMin ?? tasks.find((t) => t.id === id)!.startMin;
    expect(debut(20)).toBeLessThan(debut(21));
    expect(debut(21)).toBeLessThan(debut(22));
  });
  it("une échéance dure qui ne tient pas est forcée, pas reportée", () => {
    const tasks = [
      { id: 30, startMin: 13 * 60, durationMin: 300, rang: 0, echeance: "2026-11-19" },
      { id: 31, startMin: 9 * 60, durationMin: 240, rang: 1, echeance: "2026-11-19" },
    ];
    const r = repackDayParRang(tasks, opts, "2026-11-19", "2026-11-20");
    expect(r.overflow).toEqual([]);
    expect(r.forcees).toEqual([31]);
  });
  it("une ancre ne bouge jamais et ne part pas pour un rang", () => {
    const tasks = [
      { id: 40, startMin: 10 * 60, durationMin: 60, rang: 9, anchored: true as const },
      { id: 41, startMin: 9 * 60, durationMin: 420, rang: 0 },
      { id: 42, startMin: 9 * 60, durationMin: 60, rang: 1 },
    ];
    const r = repackDayParRang(tasks, opts, "2026-11-19", "2026-11-20");
    expect(r.overflow).not.toContain(40);
    expect(r.moves.find((m) => m.id === 40)).toBeUndefined();
  });
  it("une échéance dure du jour passe devant une échéance souple déjà dépassée (mieux classée)", () => {
    const tasks = [
      { id: 1, startMin: 9 * 60, durationMin: 180, rang: 0 },                           // souple d'hier
      { id: 2, startMin: 13 * 60, durationMin: 300, rang: 1 },
      { id: 3, startMin: 9 * 60, durationMin: 180, rang: 2, echeance: "2026-11-19" },   // dure du jour
    ];
    const r = repackDayParRang(tasks, opts, "2026-11-19", "2026-11-20");
    // Avant la correction : 1 et 2 remplissaient la journée, 3 (dure) était forcée en chevauchement.
    expect(r.forcees).toEqual([]);
    expect(r.overflow).toEqual([2]);
  });
  it("une tâche forcée sans créneau reçoit une heure (en fin de journée), jamais aucune", () => {
    const tasks = [
      { id: 60, startMin: 9 * 60, durationMin: 180, rang: 0, echeance: "2026-11-19" },
      { id: 61, startMin: 13 * 60, durationMin: 300, rang: 1, echeance: "2026-11-19" },
      { id: 62, startMin: 0, durationMin: 30, rang: 2, echeance: "2026-11-19", unplaced: true as const },
    ];
    const r = repackDayParRang(tasks, opts, "2026-11-19", "2026-11-20");
    expect(r.forcees).toEqual([62]);
    const mv = r.moves.find((m) => m.id === 62);
    expect(mv).toBeDefined();
    expect(mv!.newStartMin).toBeGreaterThanOrEqual(17 * 60);
    expect(mv!.newEndMin).toBeLessThanOrEqual(24 * 60);
  });
});

// 14 et 15 déc. 2026 : « Valider la semaine » (échéance dure du jour) gardait 14:00 pendant que les
// autres tâches étaient coulées par-dessus (1172×1199, 1172×1200, 1173×1147…).
describe("repackDayParRang : une tâche forcée ne laisse jamais de chevauchement", () => {
  const J = "2026-12-14", D = "2026-12-15";
  const finales = (tasks: RepackTask[], r: { moves: { id: number; newStartMin: number }[]; overflow: number[] }) => apply(tasks, r.moves, r.overflow);

  it("forcée sur un créneau repris par d'autres : elle va au premier trou, sinon en fin de journée", () => {
    const tasks = [
      { id: 1, startMin: 9 * 60, durationMin: 180, rang: 0, echeance: J },
      { id: 2, startMin: 13 * 60, durationMin: 290, rang: 1, echeance: J },
      { id: 3, startMin: 13 * 60, durationMin: 30, rang: 2, echeance: J },
    ];
    const r = repackDayParRang(tasks, opts, J, D);
    expect(r.forcees).toEqual([3]);
    assertNoOverlap(finales(tasks, r));
  });

  it("deux forcées à la même heure se suivent", () => {
    const tasks = [
      { id: 1, startMin: 9 * 60, durationMin: 30, rang: 0, echeance: J },
      { id: 2, startMin: 17 * 60, durationMin: 45, rang: 1, echeance: J },
      { id: 3, startMin: 17 * 60, durationMin: 45, rang: 2, echeance: J },
    ];
    const r = repackDayParRang(tasks, { ...opts, floorMin: 17 * 60 + 30 }, J, D);
    expect(r.forcees.length).toBeGreaterThan(1);
    assertNoOverlap(finales(tasks, r));
  });

  it("forcée sans conflit : elle garde son heure", () => {
    const tasks = [{ id: 1, startMin: 17 * 60, durationMin: 45, rang: 0, echeance: J }];
    const r = repackDayParRang(tasks, { ...opts, floorMin: 17 * 60 + 40 }, J, D);
    expect(r).toEqual({ moves: [], overflow: [], forcees: [1] });
  });

  it("une place en fin de journée ne tombe pas sur une plage bloquée (dîner, rendez-vous)", () => {
    const tasks = [
      { id: 1, startMin: 9 * 60, durationMin: 180, rang: 0, echeance: J },
      { id: 2, startMin: 13 * 60, durationMin: 300, rang: 1, echeance: J },
      { id: 3, startMin: 0, durationMin: 30, rang: 2, echeance: J, unplaced: true as const },
    ];
    const r = repackDayParRang(tasks, { ...opts, blockedRanges: [{ start: 18 * 60, end: 19 * 60 }] }, J, D);
    expect(r.moves.find((m) => m.id === 3)?.newStartMin).toBe(19 * 60);
  });
});
