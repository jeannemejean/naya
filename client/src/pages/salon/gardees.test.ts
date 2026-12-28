// Ce qui attend sur le téléphone : une coche ou une marque ajoutée sans réseau ne se perd pas.
import { describe, expect, it } from "vitest";
import type { VueRencontre } from "@shared/salons";
import { basculer, brouillonLu, cleMarque, cochesLues, demandeDe, fusionner, restantes, type Coche } from "./gardees";

const r = (x: Partial<VueRencontre>): VueRencontre => ({ id: null, leadId: null, campagneId: null, nom: "", personne: null, vue: false, notes: "", photos: [], prevenue: false, message: null, canal: null, envoyeLe: null, desinscrit: false, ...x });
const LEA = r({ leadId: 7, nom: "Maison Léa", prevenue: true }), MAIN = r({ id: 2, nom: "Petite Main", vue: true });

describe("cocher sans réseau", () => {
  it("la coche se voit tout de suite, et reste après avoir rouvert la page", () => {
    const attente = basculer([], LEA);
    expect(attente).toEqual([{ cle: "p7", vue: true, leadId: 7 }]);
    expect(fusionner([LEA, MAIN], attente).map((x) => x.vue)).toEqual([true, true]);
    expect(restantes([LEA, MAIN], JSON.parse(JSON.stringify(attente)))).toHaveLength(1);
  });
  it("changée d'avis avant l'envoi : seule la dernière compte", () => {
    const vue = basculer([], LEA), [affichee] = fusionner([LEA], vue);
    expect(basculer(vue, affichee)).toEqual([{ cle: "p7", vue: false, leadId: 7 }]);
    expect(restantes([LEA], basculer(vue, affichee))).toEqual([]); // comme au serveur : rien à envoyer
  });
  it("une marque ajoutée apparaît avec sa place pour la note ; retirée avant l'envoi, elle n'existe pas", () => {
    const attente: Coche[] = [{ cle: "nstudio lin", vue: true, nom: "Studio Lin" }];
    const l = fusionner([MAIN], attente);
    expect(l.map((x) => [x.nom, x.id, x.vue])).toEqual([["Petite Main", 2, true], ["Studio Lin", null, true]]);
    expect(basculer(attente, l[1])).toEqual([]);
    // Enregistrée : même clé, la note en cours ne saute pas.
    expect(cleMarque(r({ id: 9, nom: "studio  LIN" }))).toBe(cleMarque(l[1]));
  });
  it("envoyée, elle attend que la page relue la montre, puis disparaît", () => {
    const envoyee: Coche[] = [{ cle: "nstudio lin", vue: true, nom: "Studio Lin", envoyee: true, id: 9 }];
    expect(restantes([MAIN], envoyee)).toHaveLength(1);
    expect(fusionner([MAIN], envoyee)).toHaveLength(2);
    expect(restantes([MAIN, r({ id: 9, nom: "Studio Lin", vue: true })], envoyee)).toEqual([]);
    // Reconnue comme un prospect, sous un autre nom.
    expect(restantes([r({ id: 9, leadId: 12, nom: "Studio Lin Paris", vue: true })], envoyee)).toEqual([]);
  });
  it("la bonne demande pour chaque marque", () => {
    expect(demandeDe({ cle: "p7", vue: true, leadId: 7 })).toMatchObject({ chemin: "/rencontres", corps: { leadId: 7, vue: true } });
    expect(demandeDe(basculer([], MAIN)[0])).toMatchObject({ methode: "PATCH", chemin: "/rencontres/2", corps: { vue: false } });
    expect(demandeDe({ cle: "nx", vue: true, nom: "X" })).toMatchObject({ chemin: "/rencontres", corps: { nom: "X" } });
  });
});

describe("ce qui était gardé avant de fermer la page", () => {
  it("ce qui n'est pas parti repart ; ce qui est parti, ou illisible, s'oublie", () => {
    const attend = { cle: "p7", vue: true, leadId: 7 };
    expect(cochesLues(JSON.stringify([attend, { cle: "nx", vue: true, nom: "X", envoyee: true, id: 4 }, { cle: "p9" }, null]))).toEqual([attend]);
    for (const x of [null, "{", "3"]) expect(cochesLues(x)).toEqual([]);
  });
});

describe("une note gardée sur le téléphone", () => {
  it("garde son texte et d'où il partait ; illisible, elle ne casse rien", () => {
    expect(brouillonLu(JSON.stringify({ v: "Lin et coton", de: "Lin" }), "autre")).toEqual({ v: "Lin et coton", de: "Lin" });
    expect(brouillonLu("Lin", "ancien")).toEqual({ v: "Lin", de: "ancien" });
    expect(brouillonLu(null, "x")).toBeNull();
  });
});
