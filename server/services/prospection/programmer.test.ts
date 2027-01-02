import { beforeEach, describe, expect, it, vi } from "vitest";
import { deprogrammer, programmer, type DepsProgrammer } from "./programmer";

// Samedi 2 janvier 2027, 12 h à Paris.
const MAINTENANT = new Date("2027-01-02T11:00:00Z");
const campagne = { id: 15, userId: "u1", projectId: 3, status: "active" };
const PREMIER = "2027-01-04T08:00:00.000Z", DEUXIEME = "2027-01-04T09:48:00.000Z";

let leads: Map<number, any>;
let etats: Map<number, any>;
let salves: { id: number; parJour: number }[];
let occupes: Date[];
let journal: string[];
let deps: DepsProgrammer;
let ancres: (Date | null)[];
const ETAPES = [
  { stepOrder: 1, channel: "email", delayDays: 0, condition: "always" },
  { stepOrder: 2, channel: "linkedin", delayDays: 1, condition: "always" },
  { stepOrder: 3, channel: "linkedin", delayDays: 3, condition: "if_invite_accepted" },
];

const fiche = (id: number, o: any = {}) => ({
  id, userId: "u1", prospectionCampaignId: 15, projectId: 3, name: `P${id}`, company: `Marque ${id}`, email: `p${id}@marque${id}.com`,
  linkedinUrl: "https://linkedin.com/in/p", stage: "messages_ready", validatedAt: null, archivedAt: null, tags: [], ...o,
});

beforeEach(() => {
  leads = new Map([1, 2, 3].map((id) => [id, fiche(id)]));
  etats = new Map();
  salves = [];
  occupes = [];
  journal = [];
  ancres = [];
  deps = {
    maintenant: () => MAINTENANT,
    horaires: async () => ({ nowMin: 720, jour: "sat", debutMin: 540, finMin: 1080, joursOuvres: new Set(["mon", "tue", "wed", "thu", "fri"]) }),
    depart: async () => ({ salves, occupes, etapes: ETAPES }),
    lead: async (_u, id) => leads.get(id),
    etat: async (id) => etats.get(id),
    desinscrit: async () => false,
    ontRepondu: async () => [],
    messagesARevoir: async () => [],
    accepterMessages: async (_u, l) => { journal.push(`accepte ${l.id}`); },
    valider: async (_u, id) => { leads.get(id).validatedAt = MAINTENANT; journal.push(`valide ${id}`); },
    devalider: async (_u, id) => { leads.get(id).validatedAt = null; journal.push(`dévalide ${id}`); },
    reprendre: async (_u, l) => { etats.get(l.id).status = "active"; journal.push(`reprend ${l.id}`); },
    creerSalve: async (_u, _c, parJour) => { const s = { id: salves.length + 100, parJour }; salves.push(s); return s; },
    supprimerSalve: async (_u, id) => { salves = salves.filter((s) => s.id !== id); },
    enroler: async (_u, _c, leadId, o) => { etats.set(leadId, { status: "active", nextRunAt: o.le, lastStepSentAt: null, currentStep: 0 }); occupes.push(o.le); ancres.push(o.ancre); return true; },
    dejaPartis: async () => new Set(),
    retirer: async (_u, id) => etats.delete(id),
    synchroniser: vi.fn(async () => {}),
  };
});
const lancer = (ids: number[], forcer = false) => programmer("u1", campagne, ids, { forcer }, deps);

describe("programmer", () => {
  it("valide et donne une date à chacun, dans l'ordre demandé", async () => {
    const r = await lancer([2, 1]);
    expect(r).toEqual({ ok: true, programmes: [{ leadId: 2, le: PREMIER }, { leadId: 1, le: DEUXIEME }], refus: [] });
    expect(leads.get(2).validatedAt).toBe(MAINTENANT);
    expect(deps.synchroniser).toHaveBeenCalledTimes(1);
  });
  it("garde le rythme en vigueur au lieu d'ouvrir une salve par clic", async () => {
    await lancer([1]); await lancer([2]);
    expect(salves).toEqual([{ id: 100, parJour: 5 }]);
  });
  it("double clic : une seule entrée en séquence, la même date", async () => {
    const [a, b] = await Promise.all([lancer([1]), lancer([1])]);
    expect(a).toEqual(b);
    expect(occupes).toHaveLength(1);
  });
  it("deux personnes programmées au même instant n'ont pas le même créneau", async () => {
    const [a, b]: any[] = await Promise.all([lancer([1]), lancer([2])]);
    expect([a.programmes[0].le, b.programmes[0].le]).toEqual([PREMIER, DEUXIEME]);
  });
  it("campagne en pause ou sans messages : rien n'est validé", async () => {
    expect(await programmer("u1", { ...campagne, status: "paused" }, [1], {}, deps)).toEqual({ ok: false, raison: "campagne_en_pause" });
    deps.depart = async () => ({ salves, occupes, etapes: [] });
    expect(await lancer([1])).toEqual({ ok: false, raison: "sans_sequence" });
    expect(journal).toEqual([]);
  });
  it("aucun jour travaillé : le dit, sans rien valider", async () => {
    deps.horaires = async () => ({ nowMin: 720, jour: "sat", debutMin: 540, finMin: 1080, joursOuvres: new Set() });
    expect(await lancer([1])).toEqual({ ok: false, raison: "sans_jour" });
    expect(journal).toEqual([]);
  });
  it("un message à revoir retient cette personne seule, avec sa raison ; « quand même » l'accepte", async () => {
    deps.messagesARevoir = async (_u, l) => (l.id === 1 ? [{ stepId: 9, canal: "email", defauts: [{ code: "tiret", raison: "Tiret long." }] }] : []);
    const r: any = await lancer([1, 2]);
    expect(r.refus).toEqual([{ leadId: 1, raison: "a_revoir", defauts: [{ code: "tiret", raison: "Tiret long." }] }]);
    expect(r.programmes).toEqual([{ leadId: 2, le: PREMIER }]);
    expect(leads.get(1).validatedAt).toBeNull();
    expect((await lancer([1], true) as any).programmes).toHaveLength(1);
    expect(journal).toContain("accepte 1");
  });
  it("refuse une fiche absente, d'une autre campagne, archivée, de test ou pas prête", async () => {
    leads.set(4, fiche(4, { prospectionCampaignId: 9 }));
    leads.set(5, fiche(5, { archivedAt: MAINTENANT }));
    leads.set(6, fiche(6, { tags: ["naya_test"] }));
    leads.set(7, fiche(7, { stage: "identified" }));
    const r: any = await lancer([99, 4, 5, 6, 7]);
    expect(r.refus.map((x: any) => x.raison)).toEqual(["introuvable", "introuvable", "introuvable", "introuvable", "pas_prete"]);
    expect(journal).toEqual([]);
    expect(salves).toEqual([]);
  });
  it("désinscrit, collègue ayant répondu, aucun canal", async () => {
    deps.desinscrit = async (_u, id) => id === 1;
    deps.ontRepondu = async () => [{ company: "Marque 2", email: null }];
    leads.set(3, fiche(3, { email: null, linkedinUrl: null }));
    const r: any = await lancer([1, 2, 3]);
    expect(r.refus.map((x: any) => x.raison)).toEqual(["desinscrit", "collegue_a_repondu", "sans_canal"]);
    expect((await lancer([2], true) as any).programmes).toHaveLength(1);
  });
  it("sans adresse, l'invitation part à la date annoncée, pas un jour plus tard", async () => {
    leads.set(2, fiche(2, { email: null }));
    await lancer([1, 2]);
    expect(ancres.map((d) => d?.toISOString())).toEqual([PREMIER, "2027-01-03T09:48:00.000Z"]);
  });
  it("une séquence tout en e-mail n'atteint pas quelqu'un sans adresse : on le dit", async () => {
    leads.set(1, fiche(1, { email: null }));
    deps.depart = async () => ({ salves, occupes, etapes: [ETAPES[0]] });
    expect((await lancer([1]) as any).refus).toEqual([{ leadId: 1, raison: "sans_canal" }]);
  });
  it("l'entrée en séquence échoue : la validation est retirée, rien n'est fait à moitié", async () => {
    deps.enroler = async () => false;
    expect(await lancer([1])).toEqual({ ok: true, programmes: [], refus: [{ leadId: 1, raison: "echec" }] });
    expect(leads.get(1).validatedAt).toBeNull();
    expect(salves).toEqual([]);
  });
  it("déjà validée au téléphone : il ne reste qu'à programmer", async () => {
    leads.get(1).validatedAt = MAINTENANT;
    expect((await lancer([1]) as any).programmes).toHaveLength(1);
    expect(journal).toEqual([]);
  });
  it("séquence en cours retenue faute de validation : elle repart où elle en était", async () => {
    leads.get(1).stage = "connection_sent";
    etats.set(1, { status: "paused", nextRunAt: null, lastStepSentAt: MAINTENANT, currentStep: 1 });
    const r: any = await lancer([1]);
    expect(journal).toEqual(["valide 1", "reprend 1"]);
    expect(r.programmes).toEqual([{ leadId: 1, le: MAINTENANT.toISOString() }]);
  });
  it("déjà en route : rien ne repart", async () => {
    leads.get(1).validatedAt = MAINTENANT;
    etats.set(1, { status: "active", nextRunAt: new Date(PREMIER), lastStepSentAt: MAINTENANT, currentStep: 1 });
    expect((await lancer([1]) as any).refus).toEqual([{ leadId: 1, raison: "deja_en_route" }]);
  });
});

describe("deprogrammer", () => {
  it("rend la personne à « À toi » tant que rien n'est parti", async () => {
    await lancer([1]);
    expect(await deprogrammer("u1", [1], deps)).toEqual({ retires: [1], partis: [] });
    expect(etats.has(1)).toBe(false);
    expect(leads.get(1).validatedAt).toBeNull();
  });
  it("déjà parti : rien n'est effacé, la validation revient", async () => {
    await lancer([1]);
    deps.retirer = async () => false;
    expect(await deprogrammer("u1", [1], deps)).toEqual({ retires: [], partis: [1] });
    expect(leads.get(1).validatedAt).toBe(MAINTENANT);
  });
  it("retire l'accord AVANT la séquence : le robot qui arrive entre les deux n'envoie pas", async () => {
    await lancer([1]); journal = [];
    deps.retirer = async () => { journal.push("retire"); return true; };
    await deprogrammer("u1", [1], deps);
    expect(journal).toEqual(["dévalide 1", "retire"]);
  });
  it("ignore une personne qui n'est pas à elle", async () => {
    expect(await deprogrammer("u1", [99], deps)).toEqual({ retires: [], partis: [] });
  });
});
