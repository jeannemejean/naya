import { describe, expect, it, vi } from "vitest";
vi.mock("./campagne-validee-deps", () => ({ depsCampagneValidee: {} }));
import type { Couche } from "../cerveau/couche";
import { noterCampagne, type DepsCampagneValidee } from "./campagne-validee";
import { MAINTENANT, PHOTO } from "./monde-pose";

const couche = (...dates: string[]): Couche => ({ proposeeLe: "2027-01-22", campagnes: [{ cle: "c6", origine: "existante", prospectionCampaignId: 6, nom: "Saisons", cible: null, offre: null, angle: null, marche: null, langue: null, raison: "", vagues: dates.map((date) => ({ date, nombre: 15 })) }] });
const phases = [{ numero: 1, debut: "2027-01-22", fin: "2027-02-14" }, { numero: 2, debut: "2027-02-15", fin: "2027-04-30" }];
const monde = (st: any = { id: 7, reference: PHOTO, changements: [], annulation: { geste: "pose" } }) => ({
  st, deps: { strategieDuPlan: async () => st, plan: async () => ({ frise: { phases } }) as any, ouvre: async () => () => true, maj: vi.fn(async (_i: number, _u: string, c: any) => Object.assign(st, c)) } as DepsCampagneValidee & { maj: any },
});

describe("noterCampagne", () => {
  it("ses tâches entrent dans la mise en place, et la page dit ce qui a changé", async () => {
    const { st, deps } = monde(); await noterCampagne("u", 9, couche("2027-02-08"), MAINTENANT, deps);
    const neuves = st.reference.filter((i: any) => i.ajoutee);
    expect(neuves.map((i: any) => i.cle)).toEqual(["couche|c6|2027-02-08|valider", "couche|c6|2027-02-08|lancer"]);
    expect(neuves.every((i: any) => i.etape === 1)).toBe(true); expect(st.reference).toHaveLength(PHOTO.length + 2);
    expect(st.changements).toEqual([{ le: "2027-01-22", genre: "campagne", avant: null, apres: "Saisons" }]);
    // De vrais messages peuvent partir : la pose ne s'annule plus d'un clic.
    expect(st.annulation).toBeNull();
  });
  it("validée deux fois : rien en double", async () => {
    const { st, deps } = monde(); await noterCampagne("u", 9, couche("2027-02-08"), MAINTENANT, deps); await noterCampagne("u", 9, couche("2027-02-08"), MAINTENANT, deps);
    expect(st.reference).toHaveLength(PHOTO.length + 2); expect(st.changements).toHaveLength(1);
  });
  it("remplacée par d'autres dates : les vagues abandonnées sortent du compte, les passées restent", async () => {
    const { st, deps } = monde(); await noterCampagne("u", 9, couche("2027-01-25", "2027-02-08"), MAINTENANT, deps);
    await noterCampagne("u", 9, couche("2027-03-01"), new Date("2027-02-01T09:00:00Z"), deps);
    const vues = Object.fromEntries(st.reference.map((i: any) => [i.cle, !!i.retiree]));
    expect(vues["couche|c6|2027-01-25|lancer"]).toBe(false); expect(vues["couche|c6|2027-02-08|lancer"]).toBe(true); expect(vues["couche|c6|2027-03-01|lancer"]).toBe(false);
  });
  it("sans stratégie sur ce plan : rien", async () => {
    const { deps } = monde(null); await noterCampagne("u", 9, couche("2027-02-08"), MAINTENANT, deps); expect(deps.maj).not.toHaveBeenCalled();
  });
});
