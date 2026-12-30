// Les routes du week-end : connexion, interrupteur, corps vérifié, refus clairs, rien de privé dans le journal.
import express from "express";
import http from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

let connectee = true, actif = true;
vi.mock("./auth", () => ({ isAuthenticated: (req: any, res: any, next: any) => { if (!connectee) return res.status(401).json({}); req.userId = "user-1"; next(); } }));
vi.mock("./services/weekend/interrupteur", () => ({ weekendsActifsPour: () => actif }));
const suivis = vi.fn((_nom: string, p: Promise<unknown>) => p);
vi.mock("./arret-propre", () => ({ suivreTravail: (nom: string, p: Promise<unknown>) => suivis(nom, p) }));
const { registerWeekendRoutes } = await import("./routes-weekend");

const VUE = { carte: "question", weekend: null, joursLibres: ["2027-01-02"] };
const ok = async (): Promise<any> => ({ ok: true });
const ETAT = { proposer: true, taches: [{ id: 3, titre: "Monter" }], rituels: [] };
const s = {
  vue: vi.fn(async (): Promise<any> => VUE),
  idees: vi.fn(async (): Promise<any> => ({ idees: [], restantes: 2 })),
  decider: vi.fn(ok), geste: vi.fn(ok), repondre: vi.fn(ok), cocherCourse: vi.fn(ok),
  preparer: vi.fn(async (): Promise<void> => {}),
  creneau: vi.fn(async (): Promise<any> => null),
  projet: vi.fn(async (_u: string, id: number): Promise<any> => (id === 18 ? { seFaitLeWeekend: false } : undefined)),
  apercu: vi.fn(async (): Promise<any> => ETAT),
  allumer: vi.fn(ok), eteindre: vi.fn(ok), refuser: vi.fn(ok),
};
let server: http.Server; let base = "";
beforeAll(async () => {
  const app = express(); app.use(express.json());
  registerWeekendRoutes(app, s as any);
  server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(async () => { await new Promise<void>((r) => server.close(() => r())); });
beforeEach(() => { vi.clearAllMocks(); vi.restoreAllMocks(); connectee = true; actif = true; });
const appel = (m: string, p: string, corps?: unknown) => fetch(base + p, { method: m, ...(m === "GET" ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps ?? {}) }) });
const post = (p: string, corps?: unknown) => appel("POST", `/api/weekend${p}`, corps);
const DECIDER = { choix: "monde", jour: "2027-01-02", heure: "15:00", qui: "Léa" };

const TOUTES: [string, string, unknown?][] = [
  ["GET", "/api/weekend"], ["POST", "/api/weekend/idees", { autres: false }], ["POST", "/api/weekend/decider", DECIDER], ["POST", "/api/weekend/geste", { geste: "changer" }],
  ["POST", "/api/weekend/reponse", { reponse: "fait" }], ["POST", "/api/weekend/courses", { index: 0, coche: true }], ["GET", "/api/weekend/agenda.ics"],
  ["GET", "/api/weekend/projet/18"], ["POST", "/api/weekend/projet/18", { action: "allumer" }],
];
const aucunAppel = () => { for (const f of Object.values(s)) expect(f).not.toHaveBeenCalled(); };

describe("routes du week-end : qui a droit à quoi", () => {
  it("sans connexion : 401 partout, rien n'est appelé", async () => {
    connectee = false;
    for (const [m, p, c] of TOUTES) expect([p, (await appel(m, p, c)).status]).toEqual([p, 401]);
    aucunAppel();
  });
  it("option éteinte : {actif:false} sur la lecture, 404 ailleurs, aucun service appelé", async () => {
    actif = false;
    const r = await Promise.all(TOUTES.map(([m, p, c]) => appel(m, p, c)));
    expect(r.map((x) => x.status)).toEqual([200, ...Array(TOUTES.length - 1).fill(404)]);
    expect(await r[0].json()).toEqual({ actif: false });
    aucunAppel();
  });
  it("rien ne se met en cache", async () => {
    for (const [m, p, c] of TOUTES) expect([p, (await appel(m, p, c)).headers.get("cache-control")]).toEqual([p, "no-store"]);
    actif = false;
    expect((await appel("GET", "/api/weekend")).headers.get("cache-control")).toBe("no-store");
  });
  it("la lecture rend la vue", async () => {
    expect(await (await appel("GET", "/api/weekend")).json()).toEqual({ actif: true, ...VUE });
    expect(s.vue).toHaveBeenCalledWith("user-1");
  });
});

describe("les corps", () => {
  const MAUVAIS: [string, unknown][] = [
    ["/idees", {}], ["/idees", { autres: "oui" }], ["/idees", { autres: true, en: "trop" }],
    ["/decider", { ...DECIDER, choix: "dormir" }], ["/decider", { ...DECIDER, heure: "25:00" }], ["/decider", { ...DECIDER, heure: "24:00" }], ["/decider", { ...DECIDER, heure: "9:00" }],
    ["/decider", { ...DECIDER, jour: "2027-02-30" }], ["/decider", { ...DECIDER, jour: "demain" }], ["/decider", { ...DECIDER, qui: "a".repeat(200) }], ["/decider", { ...DECIDER, qui: "a".repeat(81) }],
    ["/decider", { choix: "autre", quoi: "a".repeat(201) }], ["/decider", { choix: "cuisiner", idee: { titre: "a".repeat(201) } }], ["/decider", { ...DECIDER, decision: "x" }],
    ["/geste", { geste: "danser" }], ["/geste", { geste: "annuler" }], ["/geste", { geste: "annuler", cible: "tout" }], ["/geste", { geste: "changer", cible: "statut" }],
    ["/reponse", { reponse: "peut-être" }], ["/reponse", { reponse: "pas_fait", raison: "flemme" }],
    ["/courses", { index: -1, coche: true }], ["/courses", { index: 1.5, coche: true }], ["/courses", { index: 0 }],
    ["/projet/18", { action: "effacer" }],
  ];
  it("tout corps hors bornes : 400, aucun service appelé", async () => {
    for (const [p, c] of MAUVAIS) {
      const r = await post(p, c);
      expect([p, c, r.status]).toEqual([p, c, 400]);
    }
    aucunAppel();
  });
  it("les bornes exactes passent", async () => {
    for (const heure of ["00:00", "23:59"]) expect((await post("/decider", { ...DECIDER, heure })).status).toBe(200);
    expect((await post("/decider", { choix: "monde", jour: "2028-02-29", heure: "10:00", qui: "a".repeat(80), quoi: "b".repeat(200) })).status).toBe(200);
  });
  it("chaque geste arrive au service tel quel", async () => {
    await post("/decider", { choix: "cuisiner", jour: "2027-01-02", heure: "11:00", idee: { titre: "Gyoza", dureeMin: 60, pourquoi: "frais" } });
    expect(s.decider).toHaveBeenCalledWith("user-1", { choix: "cuisiner", jour: "2027-01-02", heure: "11:00", idee: { titre: "Gyoza", dureeMin: 60, pourquoi: "frais" } });
    await post("/geste", { geste: "annuler", cible: "reponse" });
    expect(s.geste).toHaveBeenCalledWith("user-1", "annuler", "reponse");
    await post("/reponse", { reponse: "pas_fait", raison: "trop_gros" });
    expect(s.repondre).toHaveBeenCalledWith("user-1", "pas_fait", "trop_gros");
    await post("/reponse", { reponse: "fait" });
    expect(s.repondre).toHaveBeenCalledWith("user-1", "fait", null);
    await post("/courses", { index: 2, coche: false });
    expect(s.cocherCourse).toHaveBeenCalledWith("user-1", 2, false);
    const r = await post("/idees", { autres: true });
    expect(s.idees).toHaveBeenCalledWith("user-1", { autres: true });
    expect(await r.json()).toEqual({ idees: [], restantes: 2, vue: { actif: true, ...VUE } });
  });
});

describe("refus", () => {
  it("chaque refus a son code ; 200 et 409 portent la vue relue", async () => {
    const vue = { actif: true, ...VUE };
    expect(await (await post("/decider", DECIDER)).json()).toEqual({ vue });
    for (const erreur of ["prise", "passee"]) {
      const proposition = { jour: "2027-01-02", heure: "16:00" };
      s.decider.mockResolvedValueOnce({ ok: false, erreur, proposition });
      const r = await post("/decider", DECIDER);
      expect([r.status, await r.json()]).toEqual([409, { erreur, proposition, vue }]);
    }
    s.repondre.mockResolvedValueOnce({ ok: false, erreur: "trop_tard" });
    let r = await post("/reponse", { reponse: "fait" });
    expect([r.status, await r.json()]).toEqual([409, { erreur: "trop_tard", vue }]);
    for (const [erreur, code] of [["introuvable", 404], ["invalide", 400]] as const) {
      s.cocherCourse.mockResolvedValueOnce({ ok: false, erreur });
      r = await post("/courses", { index: 40, coche: true });
      expect([r.status, await r.json()]).toEqual([code, { erreur }]);
    }
  });
});

describe("la préparation en fond", () => {
  it("part après « C'est décidé », sans que la réponse l'attende", async () => {
    s.preparer.mockReturnValueOnce(new Promise<void>(() => {}));
    expect((await post("/decider", DECIDER)).status).toBe(200);
    expect(s.preparer).toHaveBeenCalledWith("user-1");
  });
  it("l'arrêt du serveur l'attend", async () => {
    const travail = new Promise<void>(() => {});
    s.preparer.mockReturnValueOnce(travail);
    await post("/decider", DECIDER);
    expect(suivis).toHaveBeenCalledWith("préparation du week-end", travail);
  });
  it("part après l'annulation d'un « Pas cette fois »", async () => {
    await post("/geste", { geste: "annuler", cible: "statut" });
    expect(s.preparer).toHaveBeenCalledWith("user-1");
  });
  it("ne part nulle part ailleurs, ni après un refus", async () => {
    s.decider.mockResolvedValueOnce({ ok: false, erreur: "trop_tard" });
    await post("/decider", DECIDER);
    s.geste.mockResolvedValueOnce({ ok: false, erreur: "trop_tard" });
    await post("/geste", { geste: "annuler", cible: "statut" });
    for (const c of [{ geste: "annuler", cible: "reponse" }, { geste: "annuler", cible: "flemme" }, { geste: "changer" }, { geste: "flemme" }, { geste: "pas_cette_fois" }, { geste: "pas_maintenant" }]) await post("/geste", c);
    await post("/reponse", { reponse: "fait" });
    await post("/courses", { index: 0, coche: true });
    await appel("GET", "/api/weekend");
    expect(s.preparer).not.toHaveBeenCalled();
  });
  it("part même si la relecture échoue ; son erreur est rattrapée et journalisée sans les valeurs", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    s.preparer.mockRejectedValueOnce(new Error("update weekends params: Léa"));
    s.vue.mockRejectedValueOnce(new Error("panne"));
    expect((await post("/decider", DECIDER)).status).toBe(500);
    expect(s.preparer).toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 10));
    expect(log.mock.calls.flat().join(" ")).toContain("update weekends");
    expect(log.mock.calls.flat().join(" ")).not.toContain("Léa");
  });
});

describe("une panne", () => {
  it("500 neutre, et rien après « params: » dans le journal", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    s.vue.mockRejectedValueOnce(new Error("Failed query: select x\nparams: Léa,secret"));
    const r = await appel("GET", "/api/weekend");
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ message: "weekend_indisponible" });
    const dit = log.mock.calls.flat().join(" ");
    expect(dit).toContain("[weekend] lecture");
    expect(dit).toContain("select x");
    expect(dit).not.toMatch(/Léa|secret/);
  });
});

describe("le fichier d'agenda", () => {
  const CRENEAU = { samedi: "2027-01-02", titre: "Voir du monde", jour: "2027-01-02", heure: "15:00", duree: 120 };
  const lire = async () => (await appel("GET", "/api/weekend/agenda.ics"));
  it("404 sans créneau décidé", async () => {
    expect((await lire()).status).toBe(404);
  });
  it("pièce jointe calendrier, à l'heure et au titre du créneau, sans rien d'autre", async () => {
    s.creneau.mockResolvedValueOnce(CRENEAU);
    const r = await lire(), texte = await r.text();
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(r.headers.get("content-disposition")).toBe('attachment; filename="week-end-2027-01-02.ics"');
    expect(texte).toContain("DTSTART:20270102T140000Z");
    expect(texte).toContain("DTEND:20270102T160000Z");
    expect(texte).toContain("SUMMARY:Voir du monde");
    expect(texte).toContain("UID:weekend-2027-01-02@hellonaya.app");
    expect(texte).not.toContain("user-1");
  });
  it("déplacé : même identifiant, révision plus haute", async () => {
    const horloge = vi.spyOn(Date, "now");
    const prendre = async (maintenant: string, heure: string) => {
      horloge.mockReturnValue(Date.parse(maintenant));
      s.creneau.mockResolvedValueOnce({ ...CRENEAU, heure });
      const t = await (await lire()).text();
      return { uid: t.match(/UID:(.*)/)![1], n: Number(t.match(/SEQUENCE:(\d+)/)![1]) };
    };
    const a = await prendre("2027-01-01T18:00:00Z", "15:00"), b = await prendre("2027-01-01T18:05:00Z", "17:00");
    expect(b.uid).toBe(a.uid);
    expect(b.n).toBeGreaterThan(a.n);
  });
});

describe("la page d'un projet", () => {
  it("lecture : l'aperçu et l'état du réglage", async () => {
    expect(await (await appel("GET", "/api/weekend/projet/18")).json()).toEqual({ seFaitLeWeekend: false, ...ETAT });
  });
  it("projet d'une autre ou absent : 404, en lecture comme en écriture", async () => {
    for (const p of ["99", "abc", "-1"]) {
      expect((await appel("GET", `/api/weekend/projet/${p}`)).status).toBe(404);
      expect((await post(`/projet/${p}`, { action: "allumer" })).status).toBe(404);
    }
    expect(s.apercu).not.toHaveBeenCalled();
    expect(s.allumer).not.toHaveBeenCalled();
  });
  it("chaque action appelle la sienne, puis rend l'état relu", async () => {
    for (const action of ["allumer", "eteindre", "refuser"] as const) {
      const r = await post("/projet/18", { action });
      expect([r.status, await r.json()]).toEqual([200, { seFaitLeWeekend: false, ...ETAT }]);
      expect(s[action]).toHaveBeenCalledWith("user-1", 18);
    }
  });
  it("disparu entre-temps : 404", async () => {
    s.allumer.mockResolvedValueOnce({ ok: false, erreur: "introuvable" });
    expect((await post("/projet/18", { action: "allumer" })).status).toBe(404);
  });
});
