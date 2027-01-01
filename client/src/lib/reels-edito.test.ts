import { describe, expect, it } from "vitest";
import i18next from "i18next";
import { AFFICHAGES_REEL, type AffichageReel, type EditionVue, type ReelVue, type SujetVue } from "@shared/edition";
import fr from "@/locales/fr";
import en from "@/locales/en";
import { rythme } from "./edition";
import { cartesEdito, erreurReel, momentDit, phraseReel, pourChamp, resumeReels, titreReel, gardeLegende } from "./reels-edito";

const init = async (lng: "fr" | "en", dict: unknown) => { const i = i18next.createInstance(); await i.init({ lng, resources: { [lng]: { translation: dict as any } }, interpolation: { escapeValue: false } }); return i.t; };
const t = await init("fr", fr), tEn = await init("en", en);
const le = (j: number, h: number, m = 0) => new Date(2027, 0, j, h, m).toISOString();
const MAINTENANT = new Date(2027, 0, 5, 8, 10);
const reel = (o: Partial<ReelVue> = {}): ReelVue => ({ id: 1, affichage: "a_regarder", raison: null, texte: null, legende: "", video: null, images: [], identifications: [], aVerifier: [], depart: { le: le(5, 17), choisi: false }, publieLe: null, demande: null, ...o });
const s = (id: number, affichage: AffichageReel | null, o: any = {}): SujetVue => ({ id, rang: id, etat: "a_relire", jour: "2027-01-05", reel: affichage && reel({ affichage, ...o.reel }), ...o, ...(o.reel ? { reel: reel({ affichage: affichage!, ...o.reel }) } : {}) }) as any;
const vue = (sujets: SujetVue[], o: any = {}): EditionVue => ({ jour: "2027-01-05", statut: "prete", sujets, ecartes: [], remplacants: [], reels: { avant: [], cedes: [], pasCommence: false, prochainPassage: le(5, 9, 15), direct: true }, ...o }) as any;

describe("les moments", () => {
  it.each([[le(5, 17), "aujourd'hui à 17 h"], [le(6, 12), "demain à 12 h"], [le(4, 21), "hier à 21 h"], [le(8, 9, 15), "vendredi à 9 h 15"]])("%s → %s", (x, dit) => expect(momentDit(x, t, "fr", MAINTENANT)).toBe(dit));
  it("en anglais, et aller-retour du champ", () => {
    expect(momentDit(le(5, 17), tEn, "en", MAINTENANT)).toBe("today at 17:00");
    expect(new Date(pourChamp(le(5, 17, 30))).toISOString()).toBe(le(5, 17, 30));
  });
});

describe("la page", () => {
  it("à regarder, en cours, validés, puis écartés ; les jours d'avant d'abord dans chaque groupe", () => {
    const e = vue([s(1, "programme"), s(2, "montage"), s(3, "a_regarder")], { ecartes: [s(4, "a_regarder", { etat: "ecarte" })] });
    e.reels!.avant = [s(9, "a_regarder", { jour: "2027-01-04" }), s(8, "programme", { jour: "2027-01-04" })];
    expect(cartesEdito(e).map((x) => x.id)).toEqual([9, 3, 2, 8, 1, 4]);
  });
  it("le résumé en une ligne", () => {
    const dit = (l: SujetVue[], langue = "fr") => resumeReels(vue(l), langue === "fr" ? t : tEn, langue, MAINTENANT);
    expect(dit([s(1, "a_regarder"), s(2, "montage"), s(3, "programme")])).toBe("1 Reel à regarder, 1 en cours, 1 qui part aujourd'hui à 17 h.");
    expect(dit([s(1, "en_brouillon"), s(2, "programme"), s(3, "publie")])).toBe("Aucun Reel à regarder pour l'instant, 2 validés, 1 en ligne.");
    expect(dit([s(1, null)])).toBeNull();
    expect(dit([s(1, "a_regarder"), s(2, "a_regarder")], "en")).toBe("2 Reels to watch.");
  });
  it("se relit souvent tant qu'un Reel avance", () => {
    expect(rythme(vue([s(1, "montage")]))).toBe(30_000);
    expect(rythme(vue([s(1, "montage")]), "2027-01-05")).toBe(30_000);
    expect(rythme(vue([s(1, "a_regarder"), s(2, "programme")]))).toBe(300_000);
  });
});

describe("les phrases", () => {
  it("chaque état dit quelque chose, dans les deux langues, sans rien d'oublié", () => {
    for (const affichage of AFFICHAGES_REEL) {
      for (const [f, langue] of [[t, "fr"], [tEn, "en"]] as const) {
        const p = phraseReel(reel({ affichage, raison: "Une raison.", publieLe: le(5, 17) }), le(5, 9, 15), f, langue, MAINTENANT);
        expect(p.length, affichage).toBeGreaterThan(5);
        expect(p, affichage).not.toMatch(/edito\.|\{\{|undefined|Invalid/);
      }
    }
    expect(phraseReel(reel({ affichage: "refaire" }), le(6, 7, 15), t, "fr", MAINTENANT)).toBe("C'est noté. Claude refait la vidéo demain à 7 h 15");
    expect(phraseReel(reel({ affichage: "rate", raison: "Vidéo trop lourde." }), "", t, "fr", MAINTENANT)).toBe("Il n'est pas parti. Vidéo trop lourde.");
  });
  it("le titre se lit comme dans la légende", () => {
    const texte = { titre: "PAS ENVIE.", sousTitre: "", pages: [], fin: { formule: "", lignes: [] } };
    expect(titreReel({ mecanisme: "x" }, { texte, legende: "Pas envie.\n\nSuite" })).toBe("Pas envie.");
    expect(titreReel({ mecanisme: "x" }, { texte, legende: "Autre début." })).toBe("PAS ENVIE.");
    expect(titreReel({ mecanisme: "x" }, { texte: null, legende: "" })).toBe("x");
  });
  it("un refus se lit : le message de Metricool, sinon la phrase de ce refus", () => {
    expect(erreurReel(new Error('502: {"ok":false,"etat":"echec","message":"Metricool n\'a pas répondu."}'), t)).toBe("Metricool n'a pas répondu.");
    expect(erreurReel(new Error('409: {"ok":false,"erreur":"change"}'), t)).toContain("vient de changer");
    expect(erreurReel(new Error("500: <html>"), t)).toBe("Ça n'a pas marché. Réessaie.");
  });
});

describe("la légende en cours de frappe", () => {
  const differe = () => { let finir!: (ok: boolean) => void; const p = new Promise<boolean>((r) => { finir = r; }); return { p, finir }; };
  it("refusée puis remise comme avant : plus rien ne bloque la validation", async () => {
    const g = gardeLegende("Pas envie."), envois: string[] = [];
    expect(await g.enregistrer("", async (t) => { envois.push(t); return false; })).toBe(false);
    expect(await g.enregistrer("Pas envie.", async (t) => { envois.push(t); return true; })).toBe(true);
    expect(envois).toEqual([""]);
  });
  it("sortir du champ puis valider : un seul envoi, et valider attend sa réponse", async () => {
    const g = gardeLegende("A"), d = differe();
    let envois = 0;
    const un = g.enregistrer("B", () => { envois++; return d.p; }), deux = g.enregistrer("B", async () => { envois++; return true; });
    d.finir(true);
    expect([await un, await deux, envois]).toEqual([true, true, 1]);
    expect(await g.enregistrer("B", async () => { envois++; return true; })).toBe(true);
    expect(envois).toBe(1);
  });
  it("retouchée pendant l'envoi : la dernière part après, jamais en même temps", async () => {
    const g = gardeLegende("A"), d = differe(), ordre: string[] = [];
    const un = g.enregistrer("B", async () => { ordre.push("B part"); const ok = await d.p; ordre.push("B arrive"); return ok; });
    const deux = g.enregistrer("C", async () => { ordre.push("C part"); return true; });
    d.finir(true);
    expect([await un, await deux]).toEqual([true, true]);
    expect(ordre).toEqual(["B part", "B arrive", "C part"]);
  });
  it("la page relue remplace ce qui est enregistré, jamais ce qu'elle est en train d'écrire", async () => {
    const g = gardeLegende("A");
    expect(g.relue("A corrigée par Naya")("A")).toBe("A corrigée par Naya");
    expect(g.relue("Autre")("Je suis en train d'éc")).toBe("Je suis en train d'éc");
    void g.enregistrer("  Espaces  ", async () => true);
    expect(g.relue("Espaces")("  Espaces  ")).toBe("Espaces");
  });
});
