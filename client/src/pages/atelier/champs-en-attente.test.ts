import { describe, expect, it } from "vitest";
import { champsEnAttente, poserEnAttente, retirerEnAttente, type EnAttente } from "./champs-en-attente";

describe("réglages d'un post : affichés tout de suite, le serveur suit", () => {
  it("la valeur demandée s'affiche avant la réponse du serveur", () => {
    const e = poserEnAttente(null, 7, { finirSurTelephone: true });
    expect(champsEnAttente(e, 7)).toEqual({ finirSurTelephone: true });
  });

  it("un autre post ouvert entre-temps ne reprend pas la valeur", () => {
    const e = poserEnAttente(null, 7, { finirSurTelephone: true });
    expect(champsEnAttente(e, 8)).toEqual({});
    expect(champsEnAttente(poserEnAttente(e, 8, { linkedinDocument: true }), 7)).toEqual({});
  });

  it("enregistré : la main revient au serveur", () => {
    const e = poserEnAttente(null, 7, { finirSurTelephone: true });
    expect(retirerEnAttente(e, 7, { finirSurTelephone: true })).toBeNull();
  });

  it("deux bascules rapides : la fin de la première n'efface pas la seconde", () => {
    let e: EnAttente = poserEnAttente(null, 7, { finirSurTelephone: true });
    e = poserEnAttente(e, 7, { finirSurTelephone: false });
    e = retirerEnAttente(e, 7, { finirSurTelephone: true });
    expect(champsEnAttente(e, 7)).toEqual({ finirSurTelephone: false });
  });

  it("deux réglages différents restent chacun en attente du leur", () => {
    let e: EnAttente = poserEnAttente(null, 7, { finirSurTelephone: true });
    e = poserEnAttente(e, 7, { reelDansLeFil: null });
    e = retirerEnAttente(e, 7, { finirSurTelephone: true });
    expect(champsEnAttente(e, 7)).toEqual({ reelDansLeFil: null });
  });

  it("la réponse d'un post qu'on a quitté ne touche pas le post ouvert", () => {
    const e = poserEnAttente(null, 8, { linkedinDocument: true });
    expect(retirerEnAttente(e, 7, { linkedinDocument: true })).toBe(e);
  });
});
