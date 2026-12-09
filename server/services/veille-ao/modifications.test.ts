import { describe, expect, it } from "vitest";
import {
  PAQUET_SUIVI, clauseSuivi, dejaConnu, miseAJourModification, modificationDepuisBoamp, rattacher, suivisDe, versModificationAO, type LigneSuivie,
} from "./modifications";

const rectifFNSimple = {
  idweb: "26-117821", nature: "RECTIFICATIF", etat: "RECTIFICATIF", dateparution: "2026-12-04", datelimitereponse: null,
  annonce_lie: ["26-114282"], contractfolderid: null, url_avis: "https://www.boamp.fr/pages/avis/?q=idweb:26-117821",
  donnees: JSON.stringify({ FNSimple: { rectificatif: { avisInitial: { idWeb: "26-114282" }, infosRectif: "Critères : prix 60 %.\nLa date limite reste fixée au 14/01/2027." } } }),
};
const rectifEforms = {
  idweb: "26-115148", nature: "APPEL_OFFRE", etat: "RECTIFICATIF", dateparution: "2026-11-29", datelimitereponse: "2026-12-18T11:00:00+00:00",
  annonce_lie: ["26-108811"], contractfolderid: "698f10cf-e76c-4a30-aff2-1187428a0eec",
  donnees: JSON.stringify({ ContractNotice: { "efac:Changes": { "efac:Change": [{ "efbc:ChangeDescription": { "@languageID": "FRA", "#text": "Report de la date limite." } }] } } }),
};
const annulation = {
  idweb: "26-118782", nature: "ANNULATION", etat: "INITIAL", dateparution: "2026-12-08", datelimitereponse: null, annonce_lie: ["26-95135"],
  donnees: JSON.stringify({ MAPA: { annulation: { infosAnnulation: "Procédure déclarée sans suite." } } }),
};

describe("modificationDepuisBoamp", () => {
  it("rectificatif FNSimple : type, lien, résumé tiré de infosRectif, pas de date", () => {
    expect(modificationDepuisBoamp(rectifFNSimple)).toEqual({
      avisId: "26-117821", type: "rectificatif", publieLe: "2026-12-04", dateLimite: null,
      resume: "Critères : prix 60 %. La date limite reste fixée au 14/01/2027.", liees: ["26-114282"], dossier: null,
      lien: "https://www.boamp.fr/pages/avis/?q=idweb:26-117821", signal: true,
    });
  });
  it("rectificatif eForms : nouvelle date limite, dossier, ChangeDescription", () => {
    const m = modificationDepuisBoamp(rectifEforms)!;
    expect(m.type).toBe("rectificatif");
    expect(m.dateLimite?.toISOString()).toBe("2026-12-18T11:00:00.000Z");
    expect(m.dossier).toBe("698f10cf-e76c-4a30-aff2-1187428a0eec");
    expect(m.resume).toBe("Report de la date limite.");
    expect(m.lien).toContain("26-115148");
  });
  it("annulation et attribution", () => {
    expect(modificationDepuisBoamp(annulation)).toMatchObject({ type: "annulation", resume: "Procédure déclarée sans suite." });
    expect(modificationDepuisBoamp({ ...annulation, idweb: "26-1", nature: "ATTRIBUTION" })?.type).toBe("attribution");
  });
  it("résumé borné à 600 caractères ; enregistrement sans idweb : null", () => {
    const long = { ...rectifFNSimple, donnees: JSON.stringify({ x: { infosRectif: "a".repeat(2000) } }) };
    expect(modificationDepuisBoamp(long)!.resume!.length).toBe(600);
    expect(modificationDepuisBoamp({ nature: "RECTIFICATIF" })).toBeNull();
  });
});

const ligne = (o: Partial<LigneSuivie> = {}): LigneSuivie => ({
  id: 1, source: "boamp", sourceId: "26-108811", reference: "BOAMP 26-108811", lienAvis: null, avisLies: [], dossier: null,
  dateLimite: new Date("2026-12-04T11:00:00Z"), statut: "repere", ...o,
});

describe("rattacher", () => {
  const m = modificationDepuisBoamp(rectifEforms)!;
  it("par annonce_lie qui cite le n° de la ligne", () => {
    expect(rattacher(m, [ligne({ id: 2, sourceId: "26-1" }), ligne()])?.id).toBe(1);
  });
  it("par un n° déjà rattaché à la ligne (chaîne de rectificatifs)", () => {
    const m2 = { ...m, avisId: "26-120000", liees: ["26-115148"], dossier: null };
    expect(rattacher(m2, [ligne({ avisLies: ["26-115148"] })])?.id).toBe(1);
  });
  it("par dossier eForms commun, même sans lien", () => {
    expect(rattacher({ ...m, liees: [] }, [ligne({ sourceId: "26-9", dossier: m.dossier })])?.id).toBe(1);
  });
  it("ligne importée de Notion dont la référence cite le n°", () => {
    expect(rattacher(m, [ligne({ source: "notion_import", sourceId: "page-abc", reference: "BOAMP 26-108811" })])?.id).toBe(1);
  });
  it("déjà vu (n° dans avis_lies) ou l'avis est lui-même une ligne : null", () => {
    expect(rattacher(m, [ligne({ avisLies: ["26-115148"] })])).toBeNull();
    expect(rattacher(m, [ligne(), ligne({ id: 9, sourceId: "26-115148" })])).toBeNull();
  });
  it("même intitulé sans lien ni dossier : rien", () => {
    expect(rattacher({ ...m, liees: ["26-777"], dossier: "autre" }, [ligne()])).toBeNull();
  });
  it("TED ne rattache jamais par numéro BOAMP", () => {
    expect(rattacher(m, [ligne({ source: "ted", sourceId: "26-108811" })])).toBeNull();
  });
});

describe("suivisDe", () => {
  const maintenant = new Date("2026-12-09T06:00:00Z");
  it("garde les lignes utiles : date à venir (ou passée depuis moins d'un jour) ou inconnue, statut vivant", () => {
    const s = suivisDe([
      ligne({ id: 1, sourceId: "26-1", dateLimite: new Date("2026-12-20") }),
      ligne({ id: 2, sourceId: "26-2", dateLimite: new Date("2026-12-08T12:00:00Z") }),
      ligne({ id: 3, sourceId: "26-3", dateLimite: new Date("2026-12-01") }),
      ligne({ id: 4, sourceId: "26-4", dateLimite: null }),
      ligne({ id: 5, sourceId: "26-5", statut: "ecarte" }),
      ligne({ id: 6, source: "ted", sourceId: "123-2026" }),
      ligne({ id: 7, source: "notion_import", sourceId: "p", reference: "BOAMP 26-70000, rectificatif 26-80000", dateLimite: null, dossier: "d7", avisLies: ["26-9"] }),
    ], maintenant);
    expect(s.numeros.sort()).toEqual(["26-1", "26-2", "26-4", "26-70000", "26-80000", "26-9"]);
    expect(s.dossiers).toEqual(["d7"]);
  });
});

describe("clauseSuivi", () => {
  it("liens OU dossiers, depuis une date de parution", () => {
    expect(clauseSuivi(["26-1", "26-2"], ["dos1"], "2026-12-02"))
      .toBe(`dateparution>=date'2026-12-02' AND (annonce_lie in ("26-1","26-2") OR contractfolderid in ("dos1"))`);
    expect(clauseSuivi(["26-1"], [], "2026-12-02")).toBe(`dateparution>=date'2026-12-02' AND (annonce_lie in ("26-1"))`);
  });
  it("n'accepte que des identifiants sûrs", () => {
    expect(clauseSuivi(['26-1") OR (1=1'], ["d\"x"], "2026-12-02")).toBeNull();
  });
  it("paquets de 40 au plus", () => { expect(PAQUET_SUIVI).toBe(40); });
});

describe("versModificationAO", () => {
  it("ce qui est gardé sur la ligne : dates en ISO, ancienne date limite", () => {
    const m = modificationDepuisBoamp(rectifEforms)!;
    expect(versModificationAO(m, new Date("2026-12-04T11:00:00Z"))).toEqual({
      avisId: "26-115148", type: "rectificatif", publieLe: "2026-11-29",
      ancienneDateLimite: "2026-12-04T11:00:00.000Z", nouvelleDateLimite: "2026-12-18T11:00:00.000Z",
      resume: "Report de la date limite.", lien: m.lien,
    });
  });
  it("date inchangée : pas de nouvelle date", () => {
    const m = modificationDepuisBoamp(rectifEforms)!;
    expect(versModificationAO(m, new Date("2026-12-18T11:00:00Z")).nouvelleDateLimite).toBeNull();
  });
});

describe("miseAJourModification", () => {
  const m = modificationDepuisBoamp(rectifEforms)!;
  const avant = { sourceId: "26-108811", avisLies: [] as string[], dateLimite: new Date("2026-12-04T11:00:00Z"), modifications: [] as unknown, dossier: null as string | null };
  it("ajoute l'historique et le n°, prend la nouvelle date et le dossier", () => {
    const r = miseAJourModification(avant, m)!;
    expect(r.avisLies).toEqual(["26-115148"]);
    expect(r.dateLimite?.toISOString()).toBe("2026-12-18T11:00:00.000Z");
    expect(r.dossier).toBe(m.dossier);
    expect(r.modifications).toHaveLength(1);
    expect(r.modif.ancienneDateLimite).toBe("2026-12-04T11:00:00.000Z");
  });
  it("garde l'historique existant (lecture tolérante) et le dossier déjà connu", () => {
    const r = miseAJourModification({ ...avant, modifications: [{ avisId: "26-1", type: "annulation" }, "bruit"], dossier: "dos-x" }, m)!;
    expect(r.modifications.map((x) => x.avisId)).toEqual(["26-1", "26-115148"]);
    expect(r.dossier).toBe("dos-x");
  });
  it("sans date dans l'avis : la date limite reste", () => {
    const r = miseAJourModification(avant, { ...m, dateLimite: null })!;
    expect(r.dateLimite?.toISOString()).toBe("2026-12-04T11:00:00.000Z");
  });
  it("déjà appliquée ou avis de la ligne elle-même : null", () => {
    expect(miseAJourModification({ ...avant, avisLies: ["26-115148"] }, m)).toBeNull();
    expect(miseAJourModification({ ...avant, sourceId: "26-115148" }, m)).toBeNull();
  });
});

describe("corrections de la relecture", () => {
  it("dejaConnu : l'avis est une ligne, ou déjà rattaché à une ligne", () => {
    const m = modificationDepuisBoamp(rectifEforms)!;
    expect(dejaConnu(m, [ligne({ avisLies: ["26-115148"] })])).toBe(true);
    expect(dejaConnu(m, [ligne({ sourceId: "26-115148" })])).toBe(true);
    expect(dejaConnu(m, [ligne()])).toBe(false);
  });
  it("un avis initial qui cite une autre procédure (dossier différent) n'est pas une modification", () => {
    const relance = modificationDepuisBoamp({ ...rectifEforms, idweb: "26-130000", etat: "INITIAL", contractfolderid: "autre-dossier-123" })!;
    expect(relance.signal).toBe(false);
    expect(rattacher(relance, [ligne()])).toBeNull();
    // Même dossier : même procédure, rattaché quel que soit l'état.
    expect(rattacher({ ...relance, dossier: "dos-1" }, [ligne({ dossier: "dos-1" })])?.id).toBe(1);
  });
  it("état ANNULATION (eForms) : annulation", () => {
    expect(modificationDepuisBoamp({ ...rectifEforms, etat: "ANNULATION" })?.type).toBe("annulation");
  });
  it("préfère la ligne d'origine à une ligne rectificative gardée", () => {
    const m2 = { ...modificationDepuisBoamp(rectifEforms)!, avisId: "26-120000", liees: ["26-108811", "26-115148"] };
    const gardee = ligne({ id: 5, sourceId: "26-115148", dossier: "698f10cf-e76c-4a30-aff2-1187428a0eec" });
    const origine = ligne({ id: 1, avisLies: ["26-115148"], dossier: "698f10cf-e76c-4a30-aff2-1187428a0eec" });
    expect(rattacher(m2, [gardee, origine])?.id).toBe(1);
  });
  it("un avis plus ancien que la dernière modification connue ne change pas la date limite", () => {
    const m = modificationDepuisBoamp(rectifEforms)!; // publié le 29 nov., date 18 déc.
    const r = miseAJourModification({
      sourceId: "26-108811", avisLies: ["26-120000"], dateLimite: new Date("2027-01-08T11:00:00Z"), dossier: null,
      modifications: [{ avisId: "26-120000", type: "rectificatif", publieLe: "2026-12-05", ancienneDateLimite: null, nouvelleDateLimite: "2027-01-08T11:00:00.000Z", resume: null, lien: null }],
    }, m)!;
    expect(r.dateLimite?.toISOString()).toBe("2027-01-08T11:00:00.000Z");
    expect(r.modif.nouvelleDateLimite).toBeNull();
    expect(r.modifications).toHaveLength(2);
  });
});
