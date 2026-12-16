import { describe, expect, it } from "vitest";
import i18next from "i18next";
import fr from "@/locales/fr";
import en from "@/locales/en";
import { RegistreSauvegardes, basculer, phrasesDuBilan, nouvellesCoches, etatInitial, libelleBouton, libelleOrigine, type LigneRevue } from "./revue-logique";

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

describe("après la validation : dire vrai", () => {
  const langues = { fr, en } as const;
  const rendre = async (lng: "fr" | "en") => {
    const i = i18next.createInstance();
    await i.init({ lng, resources: { fr: { translation: fr }, en: { translation: en } }, fallbackLng: false, interpolation: { escapeValue: false } });
    return (k: string, o?: any) => i.t(k, o) as string;
  };
  const bilan = (x = {}) => ({ retenus: 0, ecartes: 0, aRelire: 0, campagnes: [], ...x });

  it("des personnes retenues : rien n'est parti, l'envoi reste à lancer", async () => {
    const tr = await rendre("fr");
    expect(phrasesDuBilan(bilan({ retenus: 3, ecartes: 2 }), tr)).toEqual([
      "3 personnes retenues, 2 écartées.", "Rien n'est parti : il te reste à lancer l'envoi (la salve) dans leur campagne.",
    ]);
    expect(phrasesDuBilan(bilan({ retenus: 1 }), tr)[0]).toBe("1 personne retenue.");
  });
  it("personne de retenu : aucun envoi à lancer", async () => {
    const tr = await rendre("fr");
    expect(phrasesDuBilan(bilan({ ecartes: 1 }), tr)).toEqual(["1 écartée."]);
    expect(phrasesDuBilan(bilan(), tr)).toEqual(["C'est noté."]);
  });
  it("une personne qui change de campagne reste à relire", async () => {
    const tr = await rendre("fr");
    const p = phrasesDuBilan(bilan({ aRelire: 1 }), tr);
    expect(p).toHaveLength(1);
    expect(p[0]).toContain("relis-les avant de valider");
  });
  it.each(["fr", "en"] as const)("aucun texte ne promet un départ (%s)", async (lng) => {
    const { origine, ...textes } = langues[lng].engagement as any;
    expect(JSON.stringify(textes)).not.toMatch(/part(ent)? en campagne|faire partir|go into a campaign|into the campaign/i);
    const tr = await rendre(lng);
    for (const x of [bilan({ retenus: 2, ecartes: 1, aRelire: 1 }), bilan({ retenus: 1 }), bilan()]) {
      for (const phrase of phrasesDuBilan(x, tr)) expect(phrase).not.toMatch(/engagement\.|\{\{/);
    }
  });
});
