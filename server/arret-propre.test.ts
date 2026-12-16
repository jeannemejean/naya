import { describe, it, expect, vi, beforeEach } from "vitest";
import { _reinitialiserArret, arreter, arretDemande, passage, suivreTravail } from "./arret-propre";

const serveur = () => ({ close: vi.fn((cb?: (e?: Error) => void) => { cb?.(); }) });
const pool = () => ({ end: vi.fn(async () => {}) });

describe("arrêt propre", () => {
  beforeEach(() => _reinitialiserArret());

  it("attend la fin du travail en cours avant de fermer la base", async () => {
    let finir!: () => void;
    void suivreTravail("salve", new Promise<void>((r) => { finir = r; }));
    const s = serveur(), p = pool();
    const fin = arreter({ serveur: s, pool: p, delaiMs: 5000 });
    await new Promise((r) => setTimeout(r, 10));
    expect(s.close).toHaveBeenCalledTimes(1);
    expect(p.end).not.toHaveBeenCalled();
    finir();
    expect(await fin).toEqual({ abandonnes: [] });
    expect(p.end).toHaveBeenCalledTimes(1);
  });

  it("un travail trop long est nommé, puis abandonné", async () => {
    void suivreTravail("analyse", new Promise<void>(() => {}));
    const p = pool();
    expect(await arreter({ serveur: serveur(), pool: p, delaiMs: 20 })).toEqual({ abandonnes: ["analyse"] });
    expect(p.end).toHaveBeenCalledTimes(1);
  });

  it("une requête encore ouverte est attendue aussi", async () => {
    let fermer!: () => void;
    const s = { close: vi.fn((cb?: (e?: Error) => void) => { fermer = () => cb?.(); }) };
    const p = pool();
    const fin = arreter({ serveur: s, pool: p, delaiMs: 5000 });
    await new Promise((r) => setTimeout(r, 10));
    expect(p.end).not.toHaveBeenCalled();
    fermer();
    expect(await fin).toEqual({ abandonnes: [] });
  });

  it("aucun nouveau passage ne démarre pendant l'arrêt", async () => {
    const fn = vi.fn(async () => {});
    await passage("envoi", fn)();
    expect(fn).toHaveBeenCalledTimes(1);
    await arreter({ serveur: serveur(), pool: pool(), delaiMs: 20 });
    expect(arretDemande()).toBe(true);
    await passage("envoi", fn)();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("un passage en erreur est journalisé, jamais levé, et n'est plus compté", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await passage("envoi", async () => { throw new Error("base lente"); })();
    expect(err).toHaveBeenCalledWith("[envoi] passage en erreur :", "base lente");
    err.mockRestore();
    expect(await arreter({ serveur: serveur(), pool: pool(), delaiMs: 20 })).toEqual({ abandonnes: [] });
  });

  it("un deuxième signal ne relance pas l'arrêt", async () => {
    const s = serveur(), p = pool();
    await Promise.all([arreter({ serveur: s, pool: p, delaiMs: 20 }), arreter({ serveur: s, pool: p, delaiMs: 20 })]);
    expect(s.close).toHaveBeenCalledTimes(1);
    expect(p.end).toHaveBeenCalledTimes(1);
  });
});
