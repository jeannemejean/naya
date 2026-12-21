import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { Router } from "wouter";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import fr from "@/locales/fr";
import en from "@/locales/en";
import { CODES_ALERTES, CODES_VIDES, type Alerte, type PointParcours, type ReponseParcours } from "@shared/parcours";
import { SemaineEnUnCoupDOeil } from "@/pages/atelier/v2/SemaineEnUnCoupDOeil";
import { FilDuProjet, semainesDuFil } from "./CommentCaSePasse";
import { alertesAMontrer } from "./NayaVoitVenir";
import { TempsCampagneVue } from "./TempsCampagne";
import { lireMasquees, masquer } from "./masquees";
import { phraseDeLAlerte, phraseDuVide, resumeDesPosts, type T } from "./textes";

const i18n = i18next.createInstance();
await i18n.use(initReactI18next).init({ lng: "fr", resources: { fr: { translation: fr }, en: { translation: en } }, fallbackLng: false, interpolation: { escapeValue: false } });

const point = (x: Partial<PointParcours> = {}): PointParcours => ({
  cle: "post|1", jour: "2026-12-17", heure: "10:00", genre: "post", etat: "prevu", titre: "Un titre", reseau: "linkedin", format: "text",
  nombre: 1, projectId: 15, projet: "Agence", campagneId: 6, reste: null, externe: false, decline: false, lien: "/atelier", ...x,
});
const reponse = (x: Partial<ReponseParcours> = {}): ReponseParcours => ({
  actif: true, aujourdhui: "2026-12-16", du: "2026-12-14", au: "2026-12-20", points: [], ensuite: [], sujets: [], vides: [], alertes: [], ...x,
});
const html = (x: ReactElement) => renderToStaticMarkup(<I18nextProvider i18n={i18n}><Router ssrPath="/">{x}</Router></I18nextProvider>);
const rendre = (p: ReponseParcours, filtre: number | "tout" = "tout") => html(<SemaineEnUnCoupDOeil parcours={p} filtre={filtre} onOuvrir={() => {}} />);

describe.each(["fr", "en"])("les phrases en %s", (langue) => {
  const t = i18n.getFixedT(langue) as unknown as T;
  const params = { campagne: "X", campagneId: 1, jour: "2026-12-18", n: 2, rythme: 2, nom: "Camille", titre: "T", reste: "relire", semaine: "2026-12-21", echeance: "2026-12-17", trop: 90, reaction: "like", idee: "" };
  it("chaque raison et chaque alerte a sa phrase, sans trou ni clé brute", () => {
    for (const code of CODES_VIDES) {
      const v = phraseDuVide(t, { projectId: 1, projet: "P", dejaSortis: 0, prochain: null, code, params, lien: "/x" }, langue);
      expect(`${v.titre} ${v.phrase} ${v.action?.texte ?? ""}`, code).not.toMatch(/parcours\.|\{\{|undefined/);
    }
    for (const code of CODES_ALERTES) {
      const a = phraseDeLAlerte(t, { cle: "a", code, params, lien: "/x", projectId: 1, campagneId: 1 } as Alerte, langue);
      expect(`${a.phrase} ${a.action?.texte}`, code).not.toMatch(/parcours\.|\{\{|undefined/);
    }
  });
});

describe("une story du jour dans la semaine", () => {
  it("son heure passée, elle dit « à sortir aujourd'hui, quand tu veux », sans heure ni alarme", () => {
    const rendu = rendre(reponse({ points: [point({ cle: "post|9", format: "story", reseau: "instagram", etat: "prevu", heure: "09:00", duJour: true })] }));
    expect(rendu).toContain("à sortir aujourd&#x27;hui, quand tu veux");
    expect(rendu).not.toContain("09:00");
    expect(rendu).not.toContain("pas sorti");
  });
  it("encore à finir, elle dit ce qui reste et qu'elle sort aujourd'hui", () => {
    const rendu = rendre(reponse({ points: [point({ cle: "post|9", format: "story", etat: "a_toi", reste: "relire", duJour: true })] }));
    expect(rendu).toContain("à relire, à sortir aujourd&#x27;hui");
  });
});

describe("la semaine en un coup d'œil", () => {
  it("montre ce qui est sorti, ce qui va sortir et ce qui est à finir", () => {
    const points = [point({ cle: "post|1", etat: "fait", jour: "2026-12-14" }), point({ cle: "post|2" }), point({ cle: "post|3", etat: "a_toi", reste: "relire" })];
    expect(resumeDesPosts(i18n.t as unknown as T, points)).toBe("1 sorti · 1 va sortir · 1 à finir");
    const rendu = rendre(reponse({ points }));
    expect(rendu).toContain("sorti");
    expect(rendu).toContain("à relire");
  });
  it("le filtre d'un projet retire les autres, vides compris", () => {
    const vide = { projectId: 16, projet: "Perso", dejaSortis: 0, prochain: null, code: "aucune_campagne" as const, params: {}, lien: "/campaigns?projet=16" };
    expect(rendre(reponse({ points: [point()], vides: [vide] }), 15)).not.toContain("Perso");
    expect(rendre(reponse({ vides: [vide] }), 16)).toContain("/campaigns?projet=16");
  });
  it("un post venu de Metricool se lit sans s'ouvrir", () => {
    const rendu = rendre(reponse({ points: [point({ externe: true })] }));
    expect(rendu).toContain("Un titre");
    expect(rendu).not.toContain("<button");
  });
});

describe("les alertes masquées", () => {
  const a = (cle: string, code: Alerte["code"] = "reponse"): Alerte => ({ cle, code, params: {}, lien: "/x", projectId: null, campagneId: null });
  it("trois au plus, sans les masquées ni les codes non demandés", () => {
    expect(alertesAMontrer([a("1"), a("2"), a("3"), a("4"), a("5")], ["2"]).map((x) => x.cle)).toEqual(["1", "3", "4"]);
    expect(alertesAMontrer([a("1"), a("2", "post_passe")], [], ["post_passe"]).map((x) => x.cle)).toEqual(["2"]);
  });
  it("un stockage absent ou abîmé ne casse rien", () => {
    expect(lireMasquees(null)).toEqual([]);
    expect(lireMasquees({ getItem: () => "{" })).toEqual([]);
    expect(masquer("x", { getItem: () => null, setItem: () => { throw new Error("plein"); } })).toEqual(["x"]);
  });
});

describe("le fil d'un projet", () => {
  it("un trou au milieu se voit, les semaines vides du début et de la fin se taisent", () => {
    const p = reponse({ du: "2026-11-30", au: "2027-01-31", points: [point({ jour: "2026-12-09", etat: "fait" }), point({ cle: "post|2", jour: "2026-12-29" })] });
    expect(semainesDuFil(p).map((s) => [s.lundi, s.points.length, s.moment])).toEqual([
      ["2026-12-07", 1, "passe"], ["2026-12-14", 0, "courante"], ["2026-12-21", 0, "avenir"], ["2026-12-28", 1, "avenir"],
    ]);
  });
});

it("le fil vide d'un projet dit la vraie cause et mène au bon endroit", () => {
  const vides = [{ projectId: 17, projet: "P", dejaSortis: 0, prochain: null, code: "campagne_brouillon" as const, params: { campagne: "Précommandes" }, lien: "/campaigns?projet=17&campagne=11" }];
  const rendu = html(<FilDuProjet parcours={reponse({ vides })} />);
  expect(rendu).toContain("Précommandes");
  expect(rendu).toContain("/campaigns?projet=17&amp;campagne=11");
  expect(html(<FilDuProjet parcours={reponse()} />)).toContain('href="/campaigns"');
});

describe("le parcours de la cible", () => {
  const temps = {
    campagne: { id: 6, nom: "C", debut: null, fin: null, statut: "active" }, decouvre: { sortis: 1, aVenir: 2, aFinir: 0, sujets: 3, prochain: null },
    reagit: { suivi: true, personnes: 4, prospects: 1 }, ecris: null, repond: { repondu: 0, aTraiter: 0 },
  };
  it("dit les quatre temps, et qu'aucun message ne suit les réactions quand aucune prospection ne tourne", () => {
    const rendu = html(<TempsCampagneVue parcours={reponse({ temps })} />);
    for (const mot of ["Elle te découvre", "Elle réagit", "Tu lui écris", "Elle répond", "3 sujets du plan restent à écrire", "ne reçoivent rien"]) expect(rendu).toContain(mot);
  });
});
