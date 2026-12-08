import { describe, expect, it } from "vitest";
import { RegistreSauvegardes, basculer, nouvellesCoches, etatInitial, libelleBouton, libelleOrigine, type LigneRevue } from "./revue-logique";

const t = (k: string, o?: any) => (o ? `${k}:${JSON.stringify(o)}` : k);
const l = (x: Partial<LigneRevue> = {}): LigneRevue => ({
  id: 1, nom: "Ana", titre: "CEO", profilUrl: null, reseau: "linkedin", compte: "perso", reaction: "like", postExtrait: null, postForme: null,
  raison: null, campagneId: 6, leadId: 11, messages: [], dejaValide: false, ...x,
});

describe("revue — logique", () => {
  it("le compteur ne compte que les nouvelles coches", () => {
    expect(nouvellesCoches(new Set([1, 2]), [l({ id: 1 }), l({ id: 2, dejaValide: true })])).toBe(1);
  });
  it("personne n'est cochée au départ, sauf ce qui est déjà validé ailleurs", () => {
    expect([...etatInitial([l({ id: 1 }), l({ id: 2, dejaValide: true })])]).toEqual([2]);
  });
  it("basculer coche puis décoche", () => {
    const a = basculer(new Set(), 3);
    expect([...a]).toEqual([3]);
    expect([...basculer(a, 3)]).toEqual([]);
  });
  it("l'origine dit la réaction et le compte", () => {
    expect(libelleOrigine(l({ reaction: "like", compte: "perso" }), t)).toBe("engagement.origine.like.perso");
    expect(libelleOrigine(l({ reaction: "commentaire", compte: "instagram" }), t)).toBe("engagement.origine.commentaire.instagram");
    expect(libelleOrigine(l({ reaction: "abonne", compte: "perso" }), t)).toBe("engagement.origine.abonne.perso");
    expect(libelleOrigine(l({ reaction: "like", compte: "page" }), t)).toBe("engagement.origine.like.page");
  });
  it("le bouton : écarter tout le monde quand rien n'est coché", () => {
    expect(libelleBouton(0, t)).toBe("engagement.ecarterTout");
    expect(libelleBouton(2, t)).toBe(`engagement.valider:{"n":2}`);
  });
});

describe("sauvegardes en cours", () => {
  it("valider attend la fin des enregistrements de messages", async () => {
    const reg = new RegistreSauvegardes();
    let fini = false;
    reg.ajouter(new Promise<void>((r) => setTimeout(() => { fini = true; r(); }, 20)));
    await reg.attendre();
    expect(fini).toBe(true);
  });
  it("une sauvegarde en échec n'empêche pas d'attendre les autres", async () => {
    const reg = new RegistreSauvegardes();
    reg.ajouter(Promise.reject(new Error("x")));
    await expect(reg.attendre()).resolves.toBeUndefined();
  });
});
