import { describe, expect, it, vi } from "vitest";
import { etapesAvant, lireMesure, mesuresPossibles, type SourcesMesures } from "./mesures";
import { requeteMessagesPartis, requeteReponsesDuProjet, requeteSignes } from "./mesures-deps";
import type { Frise } from "../methodes/frise";

const MAINTENANT = new Date("2027-01-22T10:00:00Z");
const rien = (o: Partial<SourcesMesures> = {}): SourcesMesures => ({
  aDesProspects: async () => false, signes: async () => 0, reponses: async () => 0, messagesPartis: async () => 0, postsPublies: async () => 0,
  nomsProspects: async () => [], agenda: async () => null, releves: async () => [], comptes: async () => [], ...o,
});
const st = (o: Record<string, unknown> = {}) => ({ userId: "u", projectId: 1, mesure: "clients", depart: 3, poseeLe: "2026-12-14", releves: [], ...o }) as any;
const rdv = (titre: string, at: string) => ({ titre, at: new Date(at) });

describe("lireMesure", () => {
  it("clients : aujourd'hui moins le départ, jamais sous zéro", async () => {
    const s = rien({ signes: async () => 4 });
    expect(await lireMesure(st(), MAINTENANT, s)).toEqual({ valeur: 1, le: "2027-01-22", indisponible: null });
    expect((await lireMesure(st({ depart: 5 }), MAINTENANT, s)).valeur).toBe(0);
  });
  it("rendez-vous : ceux de l'agenda qui citent un prospect du projet, depuis la pose", async () => {
    const agenda = vi.fn(async () => [rdv("Café Maison Garance", "2027-01-10T09:00:00Z"), rdv("Dentiste", "2027-01-11T09:00:00Z"), rdv("Maison Garance", "2027-01-30T09:00:00Z")]);
    const s = rien({ agenda, nomsProspects: async () => ["Maison Garance"] });
    expect(await lireMesure(st({ mesure: "rendez_vous" }), MAINTENANT, s)).toEqual({ valeur: 1, le: "2027-01-22", indisponible: null });
    expect(agenda).toHaveBeenCalledWith("u", "2026-12-14", MAINTENANT);
  });
  it("agenda en panne ou pas relié : indisponible, jamais zéro, avec le dernier jour lisible", async () => {
    const panne = rien({ agenda: async () => { throw new Error("GCal timeout"); }, releves: async (_u, cle) => (cle === "prospection_rdv_4s" ? [{ jour: "2027-01-20", valeur: 2 }] : []) });
    expect(await lireMesure(st({ mesure: "rendez_vous" }), MAINTENANT, panne)).toEqual({ valeur: null, le: "2027-01-20", indisponible: "agenda" });
    expect(await lireMesure(st({ mesure: "rendez_vous" }), MAINTENANT, rien())).toEqual({ valeur: null, le: null, indisponible: "agenda_non_relie" });
  });
  it("abonnés : le dernier relevé lisible, avec sa date", async () => {
    const releves = vi.fn(async () => [{ jour: "2027-01-18", valeur: 1290 }, { jour: "2027-01-20", valeur: 1301 }]);
    expect(await lireMesure(st({ mesure: "abonnes:12" }), MAINTENANT, rien({ releves }))).toEqual({ valeur: 1301, le: "2027-01-20", indisponible: null });
    expect(releves).toHaveBeenCalledWith("u", "audience_abonnes_12", expect.any(String));
    expect(await lireMesure(st({ mesure: "abonnes:12" }), MAINTENANT, rien())).toEqual({ valeur: null, le: null, indisponible: "releve" });
  });
  it("abonnés : plus de relevé depuis trois jours, l'ancien chiffre ne passe pas pour celui du jour", async () => {
    const vieux = (jour: string) => rien({ releves: async () => [{ jour, valeur: 1240 }] });
    expect(await lireMesure(st({ mesure: "abonnes:12" }), MAINTENANT, vieux("2027-01-19"))).toEqual({ valeur: 1240, le: "2027-01-19", indisponible: null });
    expect(await lireMesure(st({ mesure: "abonnes:12" }), MAINTENANT, vieux("2027-01-18"))).toEqual({ valeur: null, le: "2027-01-18", indisponible: "releve" });
  });
  it("autre chose : le dernier chiffre donné, sinon le départ", async () => {
    expect(await lireMesure(st({ mesure: "main", depart: 0, releves: [{ jour: "2027-01-08", valeur: 2 }, { jour: "2027-01-15", valeur: 5 }] }), MAINTENANT, rien())).toEqual({ valeur: 5, le: "2027-01-15", indisponible: null });
    expect(await lireMesure(st({ mesure: "main", depart: 7 }), MAINTENANT, rien())).toEqual({ valeur: 7, le: "2026-12-14", indisponible: null });
  });
  it("une lecture qui échoue ne lève jamais ; pas de mesure : rien", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await lireMesure(st(), MAINTENANT, rien({ signes: async () => { throw new Error("base"); } }))).toEqual({ valeur: null, le: null, indisponible: "lecture" });
    expect(await lireMesure(st({ mesure: null }), MAINTENANT, rien())).toEqual({ valeur: null, le: null, indisponible: null });
  });
});

describe("mesuresPossibles", () => {
  it("compte vide : « autre chose » seulement", async () => {
    expect(await mesuresPossibles("u", 1, MAINTENANT, rien())).toEqual([{ mesure: "main", unite: "", valeur: null, parSemaine: null, conseillee: true }]);
  });
  it("prospects, agenda et compte relié : les rythmes connus seulement", async () => {
    const s = rien({
      aDesProspects: async () => true, signes: async () => 3, reponses: async () => 8, nomsProspects: async () => ["Garance"],
      agenda: async () => [rdv("Garance", "2027-01-12T09:00:00Z"), rdv("Garance", "2027-01-19T09:00:00Z")],
      comptes: async () => [{ id: 12, plateforme: "instagram", nom: "studio" }, { id: 13, plateforme: "linkedin_page_9", nom: "Studio" }],
      releves: async (_u, cle) => (cle.endsWith("_12") ? [{ jour: "2026-12-25", valeur: 1000 }, { jour: "2027-01-22", valeur: 1180 }] : [{ jour: "2027-01-20", valeur: 40 }, { jour: "2027-01-22", valeur: 41 }]),
    });
    expect(await mesuresPossibles("u", 1, MAINTENANT, s)).toEqual([
      { mesure: "clients", unite: "", valeur: 3, parSemaine: null, conseillee: true },
      { mesure: "rendez_vous", unite: "", valeur: 0, parSemaine: 0.5, conseillee: false },
      { mesure: "reponses", unite: "", valeur: 0, parSemaine: 2, conseillee: false },
      { mesure: "abonnes:12", unite: "Instagram", nom: "studio", valeur: 1180, parSemaine: 45, conseillee: false },
      { mesure: "abonnes:13", unite: "LinkedIn", nom: "Studio", valeur: 41, parSemaine: null, conseillee: false },
      { mesure: "main", unite: "", valeur: null, parSemaine: null, conseillee: false },
    ]);
  });
  it("sans agenda, ni compte jamais relevé : ni rendez-vous ni abonnés ; une panne n'empêche pas les autres", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const s = rien({ aDesProspects: async () => true, signes: async () => { throw new Error("base"); }, comptes: async () => [{ id: 12, plateforme: "instagram", nom: "studio" }] });
    expect((await mesuresPossibles("u", 1, MAINTENANT, s)).map((m) => m.mesure)).toEqual(["reponses", "main"]);
  });
});

describe("etapesAvant", () => {
  const levier = (id: string, min: number, module: string, phaseDebut = 1) => ({ id, nom: id, cadence: { min, max: min, par: "semaine", unite: "fois" }, module, phaseDebut });
  const frise = { phases: [
    { numero: 1, leviers: [levier("messages", 15, "prospection")] },
    { numero: 2, leviers: [levier("messages", 15, "prospection"), levier("posts", 2, "campagnes", 2)] },
  ] } as unknown as Frise;
  const s = rien({ messagesPartis: async () => 45, reponses: async () => 4, postsPublies: async () => 3, agenda: async () => { throw new Error("x"); } });

  it("45 messages partis sur 75 : 15 par semaine depuis l'ouverture de l'étape, il y a 5 semaines", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await etapesAvant(st(), frise, new Map([[1, "2026-12-18"]]), MAINTENANT, s)).toEqual([
      { cle: "messages", valeur: 45, attendu: 75 }, { cle: "reponses", valeur: 4, attendu: null }, { cle: "rendez_vous", valeur: null, attendu: null },
      { cle: "posts", valeur: 3, attendu: null },
    ]);
  });
  it("jamais la mesure du but elle-même ; sans prospection ni contenu dans le plan, rien", async () => {
    expect((await etapesAvant(st({ mesure: "reponses" }), frise, new Map(), MAINTENANT, s)).map((e) => e.cle)).toEqual(["messages", "posts"]);
    expect(await etapesAvant(st({ mesure: "abonnes:12" }), { phases: [{ numero: 1, leviers: [] }] } as any, new Map(), MAINTENANT, s)).toEqual([]);
  });
});

describe("requêtes : le projet, et les prospects sans projet pour le projet principal", () => {
  it("signés : rangés compris ; sans projet seulement pour le principal", () => {
    const seul = requeteSignes("u", 4, false).toSQL(), principal = requeteSignes("u", 4, true).toSQL();
    expect(seul.sql).not.toContain("archived_at");
    expect(seul.sql).not.toContain('"project_id" is null');
    expect(principal.sql).toContain('"project_id" is null');
    expect(seul.params).toEqual(expect.arrayContaining(["u", "signed", 4]));
  });
  it("réponses et messages : du projet, depuis la pose", () => {
    const r = requeteReponsesDuProjet("u", 4, false, "2026-12-14").toSQL();
    expect(r.sql).toContain('count(distinct "inbox_conversations"."lead_id")');
    expect(r.params).toEqual(expect.arrayContaining(["entrant", "reponse", 4]));
    expect(requeteMessagesPartis("u", 4, false, "2026-12-14").toSQL().sql).toContain('"sent_at" >=');
  });
});
