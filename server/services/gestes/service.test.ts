import { describe, expect, it, vi } from "vitest";
import { ELEMENTS, type NomElement } from "./catalogue";
import { creer, lire, modifier, ranger, restaurer, type Adaptateur, type DepsGestes } from "./service";

const MAINTENANT = new Date("2026-12-21T09:00:00Z");

function faux(surcharges: Partial<Record<NomElement, Partial<Adaptateur>>> = {}) {
  const adaptateurs = Object.fromEntries(ELEMENTS.map((n) => {
    let suivant = 100;
    const a: Adaptateur = {
      lire: vi.fn(async () => [{ id: 1, titre: "Une" }, { id: 2, titre: "Deux" }]),
      controlerCreation: vi.fn(async () => null),
      creer: vi.fn(async (_u, v) => {
        const id = suivant++;
        return { libelle: String(v.titre ?? v.nom ?? v.texte ?? id), phrase: `#${id} créé`, lignes: [{ table: "tasks" as const, id, avant: null, apres: { title: v.titre } }] };
      }),
      controlerModification: vi.fn(async () => null),
      modifier: vi.fn(async (_u, id, v) => ({ libelle: `n°${id}`, phrase: `#${id} modifié`, lignes: [{ table: "tasks" as const, id, avant: { title: "x" }, apres: { title: v.titre } }] })),
      controlerRangement: vi.fn(async () => null),
      ranger: vi.fn(async (_u, id) => ({ libelle: `n°${id}`, phrase: `#${id} rangé`, lignes: [{ table: "tasks" as const, id, avant: { archivedAt: null }, apres: { archivedAt: "z" } }] })),
      restaurer: vi.fn(async (_u, id) => ({ libelle: `n°${id}`, phrase: `#${id} restauré`, lignes: [{ table: "tasks" as const, id, avant: { archivedAt: "z" }, apres: { archivedAt: null } }] })),
      ...surcharges[n],
    };
    return [n, a];
  })) as Record<NomElement, Adaptateur>;
  const deps: DepsGestes = {
    adaptateurs,
    journaliser: vi.fn(async () => 77),
    remettre: vi.fn(async () => {}),
  };
  return deps;
}

describe("lire", () => {
  it("rend une ligne JSON par élément, avec son id", async () => {
    const d = faux();
    const r = await lire(d, "u1", { element: "tache", projet: 3 }, MAINTENANT);
    expect(r.ok).toBe(true);
    expect(r.message).toContain('{"id":1,"titre":"Une"}');
    expect(d.adaptateurs.tache.lire).toHaveBeenCalledWith("u1", expect.objectContaining({ projet: 3, limite: 50 }), MAINTENANT);
  });

  it("refuse un élément inconnu en nommant ceux qui existent", async () => {
    const r = await lire(faux(), "u1", { element: "abonnement" }, MAINTENANT);
    expect(r).toEqual({ ok: false, message: expect.stringContaining("projet, objectif, jalon") });
  });

  it("ne cherche pas de rangés là où rien ne se range", async () => {
    const r = await lire(faux(), "u1", { element: "projet", ranges: true }, MAINTENANT);
    expect(r).toMatchObject({ ok: false, message: expect.stringContaining("ne se range pas") });
  });

  it("dit quand il n'y a rien", async () => {
    const r = await lire(faux({ note: { lire: vi.fn(async () => []) } }), "u1", { element: "note" }, MAINTENANT);
    expect(r).toEqual({ ok: true, message: expect.stringContaining("Aucune note") });
  });
});

describe("creer", () => {
  it("crée tout, dans l'ordre, et journalise un seul changement annulable", async () => {
    const d = faux();
    const r = await creer(d, "u1", { element: "tache", elements: [{ titre: "A" }, { titre: "B", jour: "2026-12-22" }] }, MAINTENANT);
    expect(r.ok).toBe(true);
    expect(d.adaptateurs.tache.creer).toHaveBeenCalledTimes(2);
    expect(d.journaliser).toHaveBeenCalledWith("u1", "connecteur:creer", "Claude a créé 2 tâches : « A », « B »", [
      expect.objectContaining({ id: 100, avant: null }), expect.objectContaining({ id: 101, avant: null }),
    ]);
    expect(r.message).toContain("#100 créé");
    expect(r.message).toContain("Claude a changé");
  });

  it("un champ faux : rien n'est contrôlé ni écrit, et la réponse dit lequel", async () => {
    const d = faux();
    const r = await creer(d, "u1", { element: "tache", elements: [{ titre: "A" }, { titre: "B", heure: "10:00" }] }, MAINTENANT);
    expect(r).toEqual({ ok: false, message: "Tâche 2 : une heure demande un jour. Rien n'a été créé." });
    expect(d.adaptateurs.tache.controlerCreation).not.toHaveBeenCalled();
    expect(d.adaptateurs.tache.creer).not.toHaveBeenCalled();
  });

  it("un refus de contrôle (jalon verrouillé) : rien n'est écrit", async () => {
    const d = faux({ tache: { controlerCreation: vi.fn(async (_u, v) => (v.jalon === 9 ? "le jalon « Lancement » est verrouillé." : null)) } });
    const r = await creer(d, "u1", { element: "tache", elements: [{ titre: "A", jalon: 8 }, { titre: "B", jalon: 9 }] }, MAINTENANT);
    expect(r).toEqual({ ok: false, message: "Tâche 2 : le jalon « Lancement » est verrouillé. Rien n'a été créé." });
    expect(d.adaptateurs.tache.creer).not.toHaveBeenCalled();
    expect(d.journaliser).not.toHaveBeenCalled();
  });

  it("une écriture qui échoue en route : les précédentes sont remises, rien n'est journalisé", async () => {
    const creerFn = vi.fn()
      .mockResolvedValueOnce({ libelle: "A", phrase: "#1", lignes: [{ table: "tasks", id: 1, avant: null, apres: {} }] })
      .mockRejectedValueOnce(new Error("base indisponible"));
    const d = faux({ tache: { creer: creerFn } });
    const r = await creer(d, "u1", { element: "tache", elements: [{ titre: "A" }, { titre: "B" }] }, MAINTENANT);
    expect(r).toEqual({ ok: false, message: "Tâche 2 : l'écriture a échoué (base indisponible). Rien n'a été créé." });
    expect(d.remettre).toHaveBeenCalledWith("u1", [{ table: "tasks", id: 1, avant: null, apres: {} }]);
    expect(d.journaliser).not.toHaveBeenCalled();
  });

  it("refuse la création là où elle est fermée, en disant par où passer", async () => {
    const r = await creer(faux(), "u1", { element: "contenu", elements: [{ titre: "x" }] }, MAINTENANT);
    expect(r).toMatchObject({ ok: false, message: expect.stringContaining("naya_ajouter_contenus") });
  });

  it("refuse plus de 50 éléments", async () => {
    const r = await creer(faux(), "u1", { element: "note", elements: Array.from({ length: 51 }, () => ({ texte: "x" })) }, MAINTENANT);
    expect(r).toMatchObject({ ok: false, message: expect.stringContaining("50") });
  });
});

describe("modifier", () => {
  it("modifie tout après avoir tout contrôlé, et journalise", async () => {
    const d = faux();
    const r = await modifier(d, "u1", { element: "projet", modifications: [{ id: 4, champs: { statut: "paused", note_statut: "En pause jusqu'en mars" } }] }, MAINTENANT);
    expect(r.ok).toBe(true);
    expect(d.adaptateurs.projet.controlerModification).toHaveBeenCalledWith("u1", 4, { statut: "paused", note_statut: "En pause jusqu'en mars" }, MAINTENANT);
    expect(d.journaliser).toHaveBeenCalledWith("u1", "connecteur:modifier", "Claude a modifié le projet « n°4 » (statut, note de statut)", expect.any(Array));
  });

  it("refuse un id absent, faux ou répété", async () => {
    const d = faux();
    expect(await modifier(d, "u1", { element: "note", modifications: [{ champs: { texte: "x" } }] }, MAINTENANT))
      .toMatchObject({ ok: false, message: expect.stringContaining("Note 1 : id") });
    expect(await modifier(d, "u1", { element: "note", modifications: [{ id: 3, champs: { texte: "x" } }, { id: 3, champs: { texte: "y" } }] }, MAINTENANT))
      .toMatchObject({ ok: false, message: expect.stringContaining("Note 2 : #3 est déjà dans cet appel") });
  });

  it("un refus de contrôle sur le 2e : le 1er n'est pas écrit", async () => {
    const d = faux({ contenu: { controlerModification: vi.fn(async (_u, id) => (id === 8 ? "publié : en lecture seule." : null)) } });
    const r = await modifier(d, "u1", { element: "contenu", modifications: [{ id: 7, champs: { texte: "a" } }, { id: 8, champs: { texte: "b" } }] }, MAINTENANT);
    expect(r).toEqual({ ok: false, message: "Contenu 2 (#8) : publié : en lecture seule. Rien n'a été modifié." });
    expect(d.adaptateurs.contenu.modifier).not.toHaveBeenCalled();
  });
});

describe("ranger et restaurer", () => {
  it("range une note et journalise", async () => {
    const d = faux();
    const r = await ranger(d, "u1", { element: "note", ids: [5] }, MAINTENANT);
    expect(r.ok).toBe(true);
    expect(d.journaliser).toHaveBeenCalledWith("u1", "connecteur:ranger", "Claude a rangé la note « n°5 »", expect.any(Array));
  });

  it("restaure, sous son propre nom d'outil", async () => {
    const d = faux();
    await restaurer(d, "u1", { element: "tache", ids: [5, 6] }, MAINTENANT);
    expect(d.journaliser).toHaveBeenCalledWith("u1", "connecteur:restaurer", "Claude a restauré 2 tâches : « n°5 », « n°6 »", expect.any(Array));
  });

  it("refuse de ranger ce qui n'a pas de corbeille", async () => {
    const d = faux();
    const r = await ranger(d, "u1", { element: "projet", ids: [1] }, MAINTENANT);
    expect(r).toMatchObject({ ok: false, message: expect.stringContaining("statut paused") });
    expect(d.adaptateurs.projet.ranger).not.toHaveBeenCalled();
  });
});

describe("étape 2", () => {
  it("le portail de validation est en lecture seule : aucun geste d'écriture ne passe", async () => {
    const d = faux();
    const m = await modifier(d, "u1", { element: "portail", modifications: [{ id: 4, champs: { actif: false } }] }, MAINTENANT);
    const c = await creer(d, "u1", { element: "portail", elements: [{ lien: "x" }] }, MAINTENANT);
    const r = await ranger(d, "u1", { element: "portail", ids: [4] }, MAINTENANT);
    for (const x of [m, c, r]) expect(x).toEqual({ ok: false, message: expect.stringContaining("Lecture seule pour toi") });
    expect(d.journaliser).not.toHaveBeenCalled();
  });

  it("le résumé dit les champs de la marque en mots", async () => {
    const d = faux();
    await modifier(d, "u1", { element: "marque", modifications: [{ id: 1, champs: { mots_voix: ["direct"], identite_visuelle: "or" } }] }, MAINTENANT);
    expect(d.journaliser).toHaveBeenCalledWith("u1", "connecteur:modifier", "Claude a modifié la marque « n°1 » (mots de la voix, identité visuelle)", expect.any(Array));
  });
});
