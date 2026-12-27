import { describe, expect, it } from "vitest";
import type { VueStrategie } from "@shared/strategie/vue";
import { corpsCompleter, nombre, type FormeCompleter } from "./completer-logique";

const v = (o: Partial<VueStrategie> = {}) => ({ aujourdhui: "2027-01-22", strategie: { but: "Signer", echeance: "2027-03-08" }, aCompleter: { signesVus: 5 }, mesures: [{ mesure: "clients", unite: "", valeur: 5 }, { mesure: "abonnes:12", unite: "Instagram", valeur: 1240 }, { mesure: "main", unite: "", valeur: null }], ...o }) as unknown as VueStrategie;
const f = (o: Partial<FormeCompleter> = {}): FormeCompleter => ({ mesure: "clients", unite: "", depuis: "2", depart: "", cible: "3", arretDate: "2027-02-10", arretSeuil: "", ...o });

describe("corpsCompleter", () => {
  it("5 signés, 2 depuis la pose : il y en avait 3 avant", () => {
    expect(corpsCompleter(f(), v())).toEqual({ corps: { mesure: "clients", unite: "", depart: 3, cible: 3, arret: null } });
  });
  it("cible déjà atteinte, vide, sans mesure ou sans unité : dit ce qui manque", () => {
    expect(corpsCompleter(f({ depuis: "3" }), v())).toEqual({ erreur: "cible_atteinte" });
    expect(corpsCompleter(f({ cible: "" }), v())).toEqual({ erreur: "cible_manque" });
    expect(corpsCompleter(f({ mesure: null }), v())).toEqual({ erreur: "mesure_manque" });
    expect(corpsCompleter(f({ mesure: "main" }), v())).toEqual({ erreur: "unite_manque" });
  });
  it("abonnés : le départ est le chiffre relevé", () => {
    expect(corpsCompleter(f({ mesure: "abonnes:12", unite: "Instagram", cible: "2 000" }), v())).toEqual({ corps: { mesure: "abonnes:12", unite: "Instagram", depart: 1240, cible: 2000, arret: null } });
  });
  it("point d'arrêt : gardé avec un seuil, refusé après la fin", () => {
    expect(corpsCompleter(f({ arretSeuil: "1" }), v())).toMatchObject({ corps: { arret: { date: "2027-02-10", mesure: "clients", seuil: 1 } } });
    expect(corpsCompleter(f({ arretSeuil: "1", arretDate: "2027-04-01" }), v())).toEqual({ erreur: "arret_date" });
  });
  it("un nombre s'écrit comme on veut", () => { expect([nombre("1 240"), nombre("2,5"), nombre(""), nombre("abc")]).toEqual([1240, 2.5, null, null]); });
});
