import { describe, expect, it, vi } from "vitest";
import { chargerParcours, type CampagneLue, type DepsParcours } from "./charger";
import type { PostSource } from "@shared/parcours";

const AUJ = "2026-12-16", MAINTENANT = new Date("2026-12-16T11:00:00Z");
const SEMAINE = { du: "2026-12-14", au: "2026-12-20", projectId: null, campagneId: null };
const piece = (week: string, angle: string, x: any = {}) => ({ phase: 1, week, platform: "linkedin", format: "Post", angle, pillar: "p", goal: "g", copyDirections: "", ...x });
const campagne = (x: Partial<CampagneLue> = {}): CampagneLue => ({
  id: 3, nom: "Lancement", projectId: 7, statut: "active", debut: "2026-12-07", fin: "2027-02-28", channels: null, prospectionId: 9,
  contentPlan: [piece("Week 1", "Écrit", { materialisee: "2026-12-07" }), piece("Week 3", "Noël"), piece("Week 40", "Après la fin")], ...x,
});
const post = (id: number, scheduledFor: string, x: Partial<PostSource> = {}): PostSource => ({ id, title: `Post ${id}`, platform: "linkedin", scheduledFor, projectId: 7, campaignId: 3, contentStatus: "ready", ...x });

const deps = (x: Partial<DepsParcours> = {}): DepsParcours => ({
  projets: async () => [{ id: 7, nom: "JMD", budget: { habituel: 2, max: 3 } }, { id: 8, nom: "Perso", budget: null }],
  campagnes: async () => [campagne()],
  posts: async () => [post(1, "2026-12-14T10:00:00Z", { publishedAt: "2026-12-14T10:00:00Z" }), post(2, "2026-12-22T10:00:00Z")],
  postsDeCampagne: async () => [post(1, "2026-12-14T10:00:00Z", { publishedAt: "2026-12-14T10:00:00Z" }), post(2, "2026-12-22T10:00:00Z"), post(4, "2026-12-29T10:00:00Z", { contentStatus: "draft" })],
  prospection: async () => ({
    campagnes: [{ campagneId: 9, nom: "Angleterre", projectId: 7, active: true, aValider: 2, prets: 0, enCours: 3, ontRepondu: 1, envoiOuvert: true }],
    messages: [{ le: "2026-12-15T09:00:00Z", canal: "linkedin", envoye: true, campagneId: 9, projectId: 7 }, { le: "2026-12-18T09:00:00Z", canal: "linkedin", envoye: false, campagneId: 9, projectId: 7 }],
  }),
  etapes: async () => [{ id: 1, titre: "Offre prête", statut: "locked", jour: "2026-12-18", projectId: 7 }, { id: 2, titre: "Sautée", statut: "skipped", jour: "2026-12-18", projectId: 7 }],
  reactions: async () => [], reponses: async () => [], risques: async () => [],
  signes: async () => [], suites: async () => new Map(),
  personnes: async () => ({ suivi: true, personnes: 12, prospects: 2 }),
  budgetActif: () => true, ...x,
});

describe("chargerParcours", () => {
  it("la semaine : ce qui est sorti, ce qui part, la suite, et pourquoi il n'y a plus rien", async () => {
    const r = await chargerParcours("u", SEMAINE, AUJ, MAINTENANT, deps());
    expect(r.points.map((p) => [p.genre, p.etat, p.jour])).toEqual([["post", "fait", "2026-12-14"], ["message", "fait", "2026-12-15"], ["message", "prevu", "2026-12-18"]]);
    expect(r.ensuite.map((p) => p.cle)).toEqual(["post|2"]);
    expect(r.vides).toEqual([expect.objectContaining({ projectId: 7, dejaSortis: 1, code: "sans_sujet" })]);
  });

  it("les sujets du plan : à leur semaine, sans ceux déjà écrits ni ceux d'après la fin", async () => {
    const r = await chargerParcours("u", { ...SEMAINE, au: "2027-01-31" }, AUJ, MAINTENANT, deps());
    expect(r.sujets.map((s) => [s.titre, s.lundi])).toEqual([["Noël", "2026-12-21"]]);
    // Campagne lancée sans budget : ses posts existent, sans marque dans le plan.
    const sansBudget = await chargerParcours("u", { ...SEMAINE, au: "2027-01-31" }, AUJ, MAINTENANT, deps({ campagnes: async () => [campagne({ titresPrevus: new Set(["Noël"]) })] }));
    expect(sansBudget.sujets).toEqual([]);
  });

  it("un projet : ses étapes et les bornes de sa campagne ; une étape verrouillée est à venir, jamais à faire", async () => {
    const r = await chargerParcours("u", { ...SEMAINE, du: "2026-12-07", projectId: 7 }, AUJ, MAINTENANT, deps());
    expect(r.points.filter((p) => p.genre === "etape").map((p) => [p.titre, p.format, p.etat])).toEqual([["Lancement", "campagne_debut", "fait"], ["Offre prête", "jalon", "prevu"]]);
    const autre = await chargerParcours("u", { ...SEMAINE, projectId: 8 }, AUJ, MAINTENANT, deps({ etapes: async () => [] }));
    expect(autre.points).toEqual([]);
    expect(autre.vides.map((v) => v.code)).toEqual(["aucune_campagne"]);
    // Sur plusieurs semaines, la raison est celle de la semaine en cours : la campagne prête, pas lancée.
    const fil = await chargerParcours("u", { ...SEMAINE, du: "2026-11-30", au: "2027-01-31", projectId: 8 }, AUJ, MAINTENANT,
      deps({ etapes: async () => [], campagnes: async () => [campagne({ id: 5, projectId: 8, statut: "draft", contentPlan: [] })] }));
    expect(fil.vides.map((v) => [v.code, v.lien])).toEqual([["campagne_brouillon", "/campaigns?projet=8&campagne=5"]]);
  });

  it("une campagne : le parcours de la cible, avec la prospection qui lui est reliée", async () => {
    const r = await chargerParcours("u", { du: "2026-12-07", au: "2027-02-28", projectId: null, campagneId: 3 }, AUJ, MAINTENANT, deps());
    expect(r.temps).toEqual({
      campagne: { id: 3, nom: "Lancement", debut: "2026-12-07", fin: "2027-02-28", statut: "active" },
      decouvre: { sortis: 1, aVenir: 1, aFinir: 1, sujets: 1, prochain: expect.objectContaining({ cle: "post|2" }) },
      reagit: { suivi: true, personnes: 12, prospects: 2 },
      ecris: { prospectionId: 9, nom: "Angleterre", reliee: true, aValider: 2, prets: 0, enCours: 3, partis: 1, prochain: "2026-12-18T09:00:00.000Z" },
      repond: { repondu: 1, aTraiter: 0 },
    });
    expect(r.points.filter((p) => p.genre === "message")).toHaveLength(2);
    expect(r.vides).toEqual([]);
  });

  it("une campagne sans prospection reliée : celle du projet, dite comme telle ; aucune en cours, rien", async () => {
    const demande = { du: "2026-12-07", au: "2027-02-28", projectId: null, campagneId: 3 };
    const seule = deps({ campagnes: async () => [campagne({ prospectionId: null })] });
    expect((await chargerParcours("u", demande, AUJ, MAINTENANT, seule)).temps?.ecris).toMatchObject({ prospectionId: 9, reliee: false });
    const sans = deps({ campagnes: async () => [campagne({ prospectionId: null })], prospection: async () => ({ campagnes: [], messages: [] }) });
    expect((await chargerParcours("u", demande, AUJ, MAINTENANT, sans)).temps?.ecris).toBeNull();
  });

  it("une lecture en panne retire son morceau, jamais l'écran ; sans les posts, l'erreur remonte", async () => {
    const silence = vi.spyOn(console, "error").mockImplementation(() => {});
    const panne = async () => { throw new Error("panne"); };
    const r = await chargerParcours("u", { ...SEMAINE, projectId: 7 }, AUJ, MAINTENANT, deps({ prospection: panne, etapes: panne, reactions: panne, reponses: panne, risques: panne }));
    expect(r.points.filter((p) => p.genre === "post")).toHaveLength(1);
    await expect(chargerParcours("u", SEMAINE, AUJ, MAINTENANT, deps({ posts: panne }))).rejects.toThrow("panne");
    silence.mockRestore();
  });

  it("les suites à décider et les clients à accueillir arrivent dans « Naya voit venir »", async () => {
    const signe = { leadId: 12, nom: "Claire Martin", projectId: 7, campagneId: 9 };
    const r = await chargerParcours("u", SEMAINE, AUJ, MAINTENANT, deps({ signes: async () => [signe], suites: async () => new Map([[9, 4]]) }));
    expect(r.alertes.map((a) => [a.code, a.params.n])).toEqual(expect.arrayContaining([["signe_a_accueillir", undefined], ["sans_reponse", 4]]));
  });
  it("leur lecture en panne retire ces alertes, pas l'écran", async () => {
    const bruit = vi.spyOn(console, "error").mockImplementation(() => {});
    const panne = async () => { throw new Error("base"); };
    const r = await chargerParcours("u", SEMAINE, AUJ, MAINTENANT, deps({ signes: panne, suites: panne }));
    expect(r.alertes.map((a) => a.code)).toContain("messages_a_valider");
    bruit.mockRestore();
  });
});
