import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FicheSalon } from "./geste";
import { apresSalon, envoyee, memeNom, modifierRencontre, noterSalon, voir, type DepsRencontres, type Rencontre } from "./rencontres";

const FICHE: FicheSalon = { id: 1, nom: "Who's Next", genre: "salon", debut: "2027-01-16", fin: "2027-01-18", jours: ["2027-01-16"], statut: "suivi", campagnes: [], suite: null, changement: null, signal: null };
let fiche: FicheSalon, l: Rencontre[], d: DepsRencontres, pauses: string[], reprises: string[], envois: any[], rediges: number[], aujourdhui: string, posts: { id: number; role: "jour" | "apres" | "annonce" }[], notes: string;
beforeEach(() => {
  fiche = { ...FICHE }; l = []; pauses = []; reprises = []; envois = []; rediges = []; aujourdhui = "2027-01-18"; notes = "";
  posts = [{ id: 50, role: "annonce" }, { id: 51, role: "jour" }, { id: 52, role: "apres" }];
  d = {
    aujourdhui: () => aujourdhui, maintenant: () => new Date(`${aujourdhui}T09:00:00Z`),
    fiche: async (_u, id) => (id === 1 ? fiche : undefined),
    prospectNomme: async (_u, _f, nom) => (memeNom(nom, "maison lea") ? 7 : null),
    prospect: async (_u, id) => (id === 7 ? { nom: "Maison Léa" } : id === 8 ? { nom: "Atelier Sol" } : undefined),
    rencontres: async () => structuredClone(l),
    ecrire: async (_u, salonId, r) => {
      const deja = l.find((x) => (r.id != null ? x.id === r.id : r.leadId != null && x.leadId === r.leadId));
      if (deja) { Object.assign(deja, r); return deja.id; }
      const id = l.length + 1;
      l.push({ leadId: null, nom: "", vue: true, notes: "", photos: [], canal: null, message: null, envoyeLe: null, ...r, id });
      return id;
    },
    photosAElle: async (_u, ids) => ids.filter((i) => i < 100),
    suspendre: async (_u, id, raison) => { pauses.push(`${id} ${raison}`); }, reprendre: async (_u, id) => { reprises.push(String(id)); },
    noterFiche: async (_u, _id, p) => { if (p.notes !== undefined) notes = p.notes; },
    rediger: vi.fn(async (_u, _f, r) => ({ canal: r.leadId ? ("email" as const) : null, message: { sujet: "Suite", texte: `Bonjour ${r.nom}` } })),
    postsAEcrire: async () => posts, redigerPost: async (_u, id) => { rediges.push(id); },
    marquerEnvoyee: async (_u, _s, id, le) => { const r = l.find((x) => x.id === id)!; if (r.envoyeLe) return false; r.envoyeLe = le; return true; },
    noterEnvoi: async (_u, r, m) => { envois.push([r.leadId, m.texte]); },
  };
});

describe("les marques vues sur place", () => {
  it("cocher un prospect crée la rencontre et suspend sa séquence ; décocher la rend", async () => {
    expect(await voir(d, "u", 1, { leadId: 7, vue: true })).toEqual({ ok: true, id: 1 });
    expect(l[0]).toMatchObject({ leadId: 7, nom: "Maison Léa", vue: true });
    expect(pauses).toEqual(["7 Vous vous êtes vus à Who's Next : la séquence est en pause, la suite s'écrit avec ta note."]);
    await voir(d, "u", 1, { leadId: 7, vue: true });
    expect(l).toHaveLength(1);
    await voir(d, "u", 1, { leadId: 7, vue: false });
    expect(l[0].vue).toBe(false);
    expect(reprises).toEqual(["7"]);
  });
  it("une marque croisée par hasard s'ajoute par son nom ; vide ou inconnue, refusée", async () => {
    expect(await voir(d, "u", 1, { nom: "  Petite Main ", vue: true })).toEqual({ ok: true, id: 1 });
    expect(l[0]).toMatchObject({ leadId: null, nom: "Petite Main" });
    expect(await voir(d, "u", 1, { nom: " ", vue: true })).toEqual({ ok: false, raison: "invalide" });
    expect(await voir(d, "u", 1, { leadId: 99, vue: true })).toEqual({ ok: false, raison: "introuvable" });
    expect(await voir(d, "u", 2, { leadId: 7, vue: true })).toEqual({ ok: false, raison: "introuvable" });
    expect(pauses).toEqual([]);
  });
  it("la même marque ajoutée deux fois : une seule rencontre ; décochée par erreur, sa note reste", async () => {
    await voir(d, "u", 1, { nom: "Petite Main" }); await modifierRencontre(d, "u", 1, 1, { notes: "Lin" });
    expect(await modifierRencontre(d, "u", 1, 1, { vue: false })).toEqual({ ok: true });
    expect(l[0].vue).toBe(false);
    expect(await voir(d, "u", 1, { nom: "petite  main" })).toEqual({ ok: true, id: 1 });
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ nom: "Petite Main", vue: true, notes: "Lin" });
    expect(await modifierRencontre(d, "u", 1, 1, { vue: "oui" })).toEqual({ ok: false, raison: "invalide" });
  });
  it("un prospect tapé par son nom est reconnu : sa séquence s'arrête, son fil suit", async () => {
    expect(await voir(d, "u", 1, { nom: "MAISON LÉA" })).toEqual({ ok: true, id: 1 });
    expect(l[0]).toMatchObject({ leadId: 7, nom: "Maison Léa" });
    expect(pauses).toHaveLength(1);
    await modifierRencontre(d, "u", 1, 1, { vue: false });
    expect(reprises).toEqual(["7"]);
  });
  it("noter et joindre des photos : seulement les siennes, et le message corrigé est gardé", async () => {
    await voir(d, "u", 1, { leadId: 7, vue: true });
    expect(await modifierRencontre(d, "u", 1, 1, { notes: "Site lent", photos: [3, 300] })).toMatchObject({ ok: true });
    expect(l[0]).toMatchObject({ notes: "Site lent", photos: [3] });
    await modifierRencontre(d, "u", 1, 1, { message: { sujet: "S", texte: "Corrigé" } });
    expect(l[0].message).toEqual({ sujet: "S", texte: "Corrigé", main: true });
    expect(await modifierRencontre(d, "u", 1, 9, { notes: "x" })).toEqual({ ok: false, raison: "introuvable" });
    for (const mauvais of [{ notes: 3 }, { message: { texte: "" } }, { photos: "x" }]) expect(await modifierRencontre(d, "u", 1, 1, mauvais as any)).toEqual({ ok: false, raison: "invalide" });
  });
  it("la note a été complétée sur un autre appareil : les deux textes restent", async () => {
    await voir(d, "u", 1, { leadId: 7, vue: true }); await modifierRencontre(d, "u", 1, 1, { notes: "Lin et coton" });
    await modifierRencontre(d, "u", 1, 1, { notes: "Rappeler mardi", de: "" });
    expect(l[0].notes).toBe("Lin et coton\nRappeler mardi");
    fiche = { ...FICHE, notes: "Hall 2" } as any;
    await noterSalon(d, "u", 1, { notes: "Beaucoup de lin", de: "" });
    expect(notes).toBe("Hall 2\nBeaucoup de lin");
  });
  it("ses notes générales s'enregistrent", async () => {
    expect(await noterSalon(d, "u", 1, { notes: "Beaucoup de lin" })).toMatchObject({ ok: true });
    expect(notes).toBe("Beaucoup de lin");
  });
});

describe("après le salon", () => {
  beforeEach(async () => {
    await voir(d, "u", 1, { leadId: 7, vue: true }); await modifierRencontre(d, "u", 1, 1, { notes: "Site lent" });
    await voir(d, "u", 1, { leadId: 8, vue: true });
    await voir(d, "u", 1, { nom: "Petite Main", vue: true }); await modifierRencontre(d, "u", 1, 3, { notes: "Cherche un photographe" });
  });
  it("un message par marque vue et notée, jamais sans note ; les posts d'après et du jour s'écrivent", async () => {
    await apresSalon(d, "u", 1);
    expect(l.map((r) => r.message?.texte ?? null)).toEqual(["Bonjour Maison Léa", null, "Bonjour Petite Main"]);
    expect(l[0].canal).toBe("email");
    expect(rediges).toEqual([51, 52]);
  });
  it("un message déjà écrit ou corrigé n'est jamais réécrit", async () => {
    await modifierRencontre(d, "u", 1, 1, { message: { sujet: null, texte: "Mon texte" } });
    await apresSalon(d, "u", 1);
    expect(l[0].message!.texte).toBe("Mon texte");
  });
  it("note complétée après la rédaction : Naya réécrit le message, sauf s'il est corrigé ou envoyé", async () => {
    await apresSalon(d, "u", 1);
    await modifierRencontre(d, "u", 1, 1, { notes: "Site lent" });
    expect(l[0].message).not.toBeNull(); // rien de neuf
    await modifierRencontre(d, "u", 1, 1, { notes: "Site lent, budget en mars" });
    expect(l[0].message).toBeNull();
    await modifierRencontre(d, "u", 1, 1, { message: { sujet: null, texte: "Mon texte" } }); await modifierRencontre(d, "u", 1, 1, { notes: "Encore" });
    expect(l[0].message!.texte).toBe("Mon texte");
    await envoyee(d, "u", 1, 3); await modifierRencontre(d, "u", 1, 3, { notes: "Encore" });
    expect(l[2].message).not.toBeNull();
  });
  it("le jour même : le post du jour seulement, aucun message", async () => {
    aujourdhui = "2027-01-16";
    await apresSalon(d, "u", 1);
    expect(d.rediger).not.toHaveBeenCalled();
    expect(rediges).toEqual([51]);
  });
  it("une rédaction échoue : les autres se font", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    d.rediger = vi.fn(async (_u, _f, r) => { if (r.leadId === 7) throw new Error("ia"); return { canal: null, message: { sujet: null, texte: "ok" } }; });
    await apresSalon(d, "u", 1);
    expect(l.map((r) => r.message?.texte ?? null)).toEqual([null, null, "ok"]);
  });
  it("« Je l'ai envoyé » : noté une seule fois dans la discussion ; sans message, refusé", async () => {
    await apresSalon(d, "u", 1);
    expect(await envoyee(d, "u", 1, 1)).toMatchObject({ ok: true });
    await envoyee(d, "u", 1, 1);
    expect(envois).toEqual([[7, "Bonjour Maison Léa"]]);
    expect(l[0].envoyeLe).toBeInstanceOf(Date);
    expect(await envoyee(d, "u", 1, 3)).toMatchObject({ ok: true });
    expect(envois).toHaveLength(1); // pas une fiche prospect : rien à noter ailleurs
    expect(await envoyee(d, "u", 1, 2)).toEqual({ ok: false, raison: "invalide" });
  });
  it("« Je l'ai envoyé », deux appuis à la fois : une seule trace ; une panne se retente", async () => {
    await apresSalon(d, "u", 1);
    const noter = d.noterEnvoi;
    d.noterEnvoi = async () => { throw new Error("base"); };
    await expect(envoyee(d, "u", 1, 1)).rejects.toThrow("base");
    expect(l[0].envoyeLe).toBeNull();
    d.noterEnvoi = noter;
    await Promise.all([envoyee(d, "u", 1, 1), envoyee(d, "u", 1, 1)]);
    expect(envois).toHaveLength(1);
  });
  it("un salon annulé n'écrit rien", async () => {
    fiche = { ...FICHE, statut: "annule" };
    await apresSalon(d, "u", 1);
    expect(d.rediger).not.toHaveBeenCalled();
    expect(rediges).toEqual([]);
  });
});
