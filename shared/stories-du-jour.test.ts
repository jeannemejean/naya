import { describe, expect, it } from "vitest";
import { debutDuJourParis, estStory, finDuJourParis, limiteDeRetard, storyDuJour, storyTropTardPourProgrammer } from "./stories-du-jour";

// Lundi 21 décembre 2026 : Paris est à UTC+1. 9 h à Paris = 8 h UTC ; 14 h à Paris = 13 h UTC.
const NEUF_H = "2026-12-21T08:00:00Z";
const QUATORZE_H = new Date("2026-12-21T13:00:00Z");
const HEURE = 3_600_000;

describe("estStory", () => {
  it("le format story, quel que soit le réseau", () => {
    expect(estStory("story")).toBe(true);
    expect(estStory("reel")).toBe(false);
    expect(estStory(null)).toBe(false);
    expect(estStory(undefined)).toBe(false);
  });
});

describe("jour de Paris", () => {
  it("minuit à Paris, en hiver et en été", () => {
    expect(debutDuJourParis(QUATORZE_H).toISOString()).toBe("2026-12-20T23:00:00.000Z");
    expect(finDuJourParis(NEUF_H).toISOString()).toBe("2026-12-21T23:00:00.000Z");
    // Été : UTC+2.
    expect(finDuJourParis("2026-07-14T07:00:00Z").toISOString()).toBe("2026-07-14T22:00:00.000Z");
    expect(debutDuJourParis(new Date("2026-07-14T07:00:00Z")).toISOString()).toBe("2026-07-13T22:00:00.000Z");
  });

  it("une heure tardive à Paris est encore son jour, même si UTC a changé de date", () => {
    // 23 h 30 à Paris le 21 = 22 h 30 UTC le 21 ; 0 h 30 à Paris le 22 = 23 h 30 UTC le 21.
    expect(finDuJourParis("2026-12-21T22:30:00Z").toISOString()).toBe("2026-12-21T23:00:00.000Z");
    expect(finDuJourParis("2026-12-21T23:30:00Z").toISOString()).toBe("2026-12-22T23:00:00.000Z");
  });

  it("les jours du changement d'heure", () => {
    // Passage à l'heure d'été le 29 mars 2026, à l'heure d'hiver le 25 octobre 2026.
    expect(debutDuJourParis(new Date("2026-03-29T12:00:00Z")).toISOString()).toBe("2026-03-28T23:00:00.000Z");
    expect(finDuJourParis("2026-03-29T12:00:00Z").toISOString()).toBe("2026-03-29T22:00:00.000Z");
    expect(debutDuJourParis(new Date("2026-10-25T12:00:00Z")).toISOString()).toBe("2026-10-24T22:00:00.000Z");
    expect(finDuJourParis("2026-10-25T12:00:00Z").toISOString()).toBe("2026-10-25T23:00:00.000Z");
  });
});

describe("limiteDeRetard", () => {
  it("une story garde sa journée ; les autres formats gardent leur marge", () => {
    expect(new Date(limiteDeRetard({ postFormat: "story", scheduledFor: NEUF_H }, 2 * HEURE)).toISOString()).toBe("2026-12-21T23:00:00.000Z");
    expect(new Date(limiteDeRetard({ postFormat: "reel", scheduledFor: NEUF_H }, 2 * HEURE)).toISOString()).toBe("2026-12-21T10:00:00.000Z");
  });

  it("une marge plus longue que la journée reste la plus longue (après minuit, la règle d'avant)", () => {
    expect(new Date(limiteDeRetard({ postFormat: "story", scheduledFor: NEUF_H }, 24 * HEURE)).toISOString()).toBe("2026-12-22T08:00:00.000Z");
  });

  it("sans date : aucune limite", () => {
    expect(limiteDeRetard({ postFormat: "story", scheduledFor: null }, HEURE)).toBeNull();
  });
});

describe("storyDuJour", () => {
  const story = { postFormat: "story", scheduledFor: NEUF_H, publishedAt: null, postStatus: "pending" };

  it("une story de 9 h, vue à 14 h, pas sortie : encore du jour", () => {
    expect(storyDuJour(story, QUATORZE_H)).toBe(true);
    expect(storyDuJour(story, new Date("2026-12-21T22:59:00Z"))).toBe(true);
  });

  it("après minuit à Paris, elle ne l'est plus", () => {
    expect(storyDuJour(story, new Date("2026-12-21T23:00:00Z"))).toBe(false);
  });

  it("avant son heure, elle n'est pas « en retard » : rien à dire", () => {
    expect(storyDuJour(story, new Date("2026-12-21T07:00:00Z"))).toBe(false);
  });

  it("sortie, ou pas une story : non", () => {
    expect(storyDuJour({ ...story, publishedAt: "2026-12-21T09:00:00Z" }, QUATORZE_H)).toBe(false);
    expect(storyDuJour({ ...story, postStatus: "posted" }, QUATORZE_H)).toBe(false);
    expect(storyDuJour({ ...story, postFormat: "reel" }, QUATORZE_H)).toBe(false);
    expect(storyDuJour({ ...story, scheduledFor: null }, QUATORZE_H)).toBe(false);
  });
});

describe("storyTropTardPourProgrammer (Metricool demande quelques minutes d'avance)", () => {
  const CINQ_MIN = 5 * 60_000;
  const story = (quand: string, over: Record<string, unknown> = {}) => ({ postFormat: "story", scheduledFor: quand, ...over });
  it("une story passée ou à moins de la marge, encore dans sa journée : oui", () => {
    expect(storyTropTardPourProgrammer(story(NEUF_H), QUATORZE_H, CINQ_MIN)).toBe(true);
    expect(storyTropTardPourProgrammer(story("2026-12-21T13:03:00Z"), QUATORZE_H, CINQ_MIN)).toBe(true);
    expect(storyTropTardPourProgrammer(story(NEUF_H), new Date("2026-12-21T22:59:00Z"), CINQ_MIN)).toBe(true);
  });
  it("assez tôt, après minuit, publiée, ou un autre format : non", () => {
    expect(storyTropTardPourProgrammer(story("2026-12-21T13:10:00Z"), QUATORZE_H, CINQ_MIN)).toBe(false);
    expect(storyTropTardPourProgrammer(story(NEUF_H), new Date("2026-12-21T23:00:00Z"), CINQ_MIN)).toBe(false);
    expect(storyTropTardPourProgrammer(story(NEUF_H, { publishedAt: "2026-12-21T09:00:00Z" }), QUATORZE_H, CINQ_MIN)).toBe(false);
    expect(storyTropTardPourProgrammer(story(NEUF_H, { postFormat: "reel" }), QUATORZE_H, CINQ_MIN)).toBe(false);
    expect(storyTropTardPourProgrammer(story(NEUF_H, { scheduledFor: null }), QUATORZE_H, CINQ_MIN)).toBe(false);
  });
});
