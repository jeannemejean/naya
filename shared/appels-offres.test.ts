import { describe, it, expect } from "vitest";
import {
  joursAvant, lienSur, mapperLigneNotion, offresDepuisNotion, scoreDepuisNotion, statutDepuisNotion, instantDepuisNotion,
  filtrerEcartesParNaya, estEcarteParNaya,
} from "./appels-offres";

// Forme réelle d'une ligne exportée (requête SQL du data source Notion), données inventées.
const ligne = (over: Record<string, unknown> = {}) => ({
  id: "3f62272a-1ac0-8100-97c6-e8cc37aa62e6",
  url: "https://app.notion.com/3f62272a1ac0810097c6e8cc37aa62e6",
  createdTime: "2026-10-11 17:24:23Z",
  "date:Date limite:start": "2026-11-09 09:00:00Z",
  "date:Date limite:end": null,
  "date:Date limite:is_datetime": 1,
  "Lien DCE": "https://dce.example/1",
  "Critères et pondération": "Prix 40 %, valeur technique 60 %",
  "Référence": "BOAMP 26-00001",
  "Montant estimé HT": 60000,
  "Notes": "Accord-cadre 4 ans.",
  "Score adéquation": "🔥 Fort",
  "Bloquants": null,
  "Acheteur": "Ville d'Exemple",
  "date:Date repérage:start": "2026-10-11",
  "date:Date repérage:end": null,
  "date:Date repérage:is_datetime": 0,
  "Procédure": "Appel d'offres ouvert",
  "Département": "Rhône (69)",
  "Premier jet": "https://claude.ai/artifact/abc",
  "Statut": "📄 Premier jet prêt",
  "Lien avis": "https://avis.example/1",
  "Offre JMD": "[\"IN SCENA\",\"IN SITU\"]",
  "Pièces exigées": "DC1, DC2, mémoire technique",
  "Objet": "Communication des programmations 2027",
  ...over,
});

describe("mapperLigneNotion", () => {
  it("mappe une ligne complète", () => {
    const r = mapperLigneNotion(ligne())!;
    expect(r).toMatchObject({
      objet: "Communication des programmations 2027",
      acheteur: "Ville d'Exemple",
      reference: "BOAMP 26-00001",
      procedure: "Appel d'offres ouvert",
      dateReperage: "2026-10-11",
      departement: "Rhône (69)",
      montantEstimeHt: "60000.00",
      scoreAdequation: "fort",
      offresJmd: ["IN SITU", "IN SCENA"],
      statut: "premier_jet_pret",
      bloquants: null,
      premierJet: "https://claude.ai/artifact/abc",
      source: "notion_import",
      sourceId: "3f62272a1ac0810097c6e8cc37aa62e6",
    });
    expect(r.dateLimite!.toISOString()).toBe("2026-11-09T09:00:00.000Z");
  });

  it("ligne maigre : champs vides à null, statut par défaut", () => {
    const r = mapperLigneNotion(ligne({
      "Montant estimé HT": null, "Score adéquation": null, "Statut": null, "Offre JMD": null,
      "Référence": "", "Procédure": null, "date:Date limite:start": null,
    }))!;
    expect(r).toMatchObject({
      montantEstimeHt: null, scoreAdequation: null, statut: "repere", offresJmd: [],
      reference: null, procedure: null, dateLimite: null,
    });
  });

  it("sans objet ou sans id de page : ignorée", () => {
    expect(mapperLigneNotion(ligne({ Objet: "  " }))).toBeNull();
    expect(mapperLigneNotion(ligne({ id: null, url: null }))).toBeNull();
  });

  it("retrouve l'id depuis l'URL quand la colonne id manque", () => {
    expect(mapperLigneNotion(ligne({ id: undefined }))!.sourceId).toBe("3f62272a1ac0810097c6e8cc37aa62e6");
  });
});

describe("valeurs Notion", () => {
  it("statuts à emoji", () => {
    expect(statutDepuisNotion("🆕 Repéré")).toBe("repere");
    expect(statutDepuisNotion("✍️ En rédaction")).toBe("en_redaction");
    expect(statutDepuisNotion("📨 Déposé")).toBe("depose");
    expect(statutDepuisNotion("🏆 Gagné")).toBe("gagne");
    expect(statutDepuisNotion("❌ Perdu")).toBe("perdu");
    expect(statutDepuisNotion("⏭ Écarté")).toBe("ecarte");
    expect(statutDepuisNotion("inconnu")).toBe("repere");
  });
  it("scores", () => {
    expect(scoreDepuisNotion("🌡 Moyen")).toBe("moyen");
    expect(scoreDepuisNotion("❄️ Faible")).toBe("faible");
    expect(scoreDepuisNotion("Énorme")).toBeNull();
  });
  it("offres : JSON, liste, intrus ignorés", () => {
    expect(offresDepuisNotion('["IN LINEA","IN SCENA","IN SITU"]')).toEqual(["IN SITU", "IN LINEA", "IN SCENA"]);
    expect(offresDepuisNotion(["in scena", "AUTRE"])).toEqual(["IN SCENA"]);
    expect(offresDepuisNotion("pas du json")).toEqual([]);
  });
  it("date sans heure : 23 h 59 à Paris ce jour-là (été comme hiver)", () => {
    expect(instantDepuisNotion("2026-12-07", 0)!.toISOString()).toBe("2026-12-07T22:59:00.000Z"); // CET
    expect(instantDepuisNotion("2033-04-19", 0)!.toISOString()).toBe("2033-04-19T21:59:00.000Z"); // CEST
    expect(instantDepuisNotion("2026-10-25", 0)!.toISOString()).toBe("2026-10-25T22:59:00.000Z"); // jour du passage à l'heure d'hiver
    expect(joursAvant(instantDepuisNotion("2026-11-10", 0), new Date("2026-11-10T08:00:00Z"))).toBe(0);
    expect(instantDepuisNotion("n'importe quoi", 1)).toBeNull();
  });
});

describe("lienSur", () => {
  it("garde http(s), rejette le reste", () => {
    expect(lienSur("https://www.mpe76.fr/")).toBe("https://www.mpe76.fr/");
    expect(lienSur("  http://avis.example/1 ")).toBe("http://avis.example/1");
    expect(lienSur("javascript:alert(1)")).toBeNull();
    expect(lienSur("data:text/html,<script>")).toBeNull();
    expect(lienSur("www.sans-protocole.fr")).toBeNull();
    expect(lienSur("")).toBeNull();
    expect(lienSur(null)).toBeNull();
  });
  it("le mapping n'écrit que des liens sûrs", () => {
    const r = mapperLigneNotion(ligne({ "Lien avis": "javascript:alert(1)", "Lien DCE": "ftp://x", "Premier jet": "https://claude.ai/artifact/abc" }))!;
    expect(r).toMatchObject({ lienAvis: null, lienDce: null, premierJet: "https://claude.ai/artifact/abc" });
  });
});

describe("joursAvant", () => {
  const maintenant = new Date("2026-11-10T08:00:00Z");
  it("compte en jours calendaires à Paris", () => {
    expect(joursAvant("2026-11-10T22:30:00Z", maintenant)).toBe(0); // 23 h 30 à Paris, même jour
    expect(joursAvant("2026-11-10T23:30:00Z", maintenant)).toBe(1); // 0 h 30 le lendemain à Paris
    expect(joursAvant("2026-11-20T11:00:00Z", maintenant)).toBe(10);
    expect(joursAvant("2026-11-09T09:00:00Z", maintenant)).toBe(-1);
    expect(joursAvant(null, maintenant)).toBeNull();
  });
});

describe("avis écartés par Naya : cachés par défaut", () => {
  const l = (id: number, over: Record<string, unknown> = {}) =>
    ({ id, source: "boamp", statut: "repere", bloquants: null as string | null, ...over });
  const lignes = [
    l(1),
    l(2, { bloquants: "• À écarter, hors périmètre : location de tentes" }),
    l(3, { bloquants: "• Délai serré : 8 jours\n• À écarter, règle capacités financières : CA minimum" }),
    l(4, { bloquants: "• Capacités à vérifier dans le RC (écarter si CA minimum…)" }),
    l(5, { bloquants: "• À écarter, hors périmètre : x", statut: "en_redaction" }), // Jeanne l'a repris
    l(6, { bloquants: "• À écarter, hors périmètre : x", source: "notion_import" }), // jamais une ligne Notion
    l(7, { bloquants: "• À écarter, hors périmètre : x", statut: "ecarte", source: "ted" }),
  ];

  it("par défaut : les écartés disparaissent et sont comptés", () => {
    const r = filtrerEcartesParNaya(lignes, false);
    expect(r.visibles.map((x) => x.id)).toEqual([1, 4, 5, 6]);
    expect(r.ecartes).toBe(3);
  });

  it("à la demande : tout est visible", () => {
    const r = filtrerEcartesParNaya(lignes, true);
    expect(r.visibles).toHaveLength(7);
    expect(r.ecartes).toBe(3);
  });

  it("la marque doit être en tête d'un bloquant, pas citée au milieu", () => {
    expect(estEcarteParNaya(l(8, { bloquants: "• Lot 2 : À écarter, hors périmètre selon l'acheteur" }))).toBe(false);
  });
});

describe("modifications publiées (rectificatifs BOAMP)", () => {
  const m = (type: string, avisId = "26-1") => ({ avisId, type, publieLe: null, ancienneDateLimite: null, nouvelleDateLimite: null, resume: null, lien: null });
  it("modificationsDe : lecture tolérante", async () => {
    const { modificationsDe } = await import("./appels-offres");
    expect(modificationsDe(null)).toEqual([]);
    expect(modificationsDe([m("rectificatif"), { avisId: 3 }, m("autre"), "x"])).toEqual([m("rectificatif")]);
  });
  it("etatModifie : annulé > attribué > modifié", async () => {
    const { etatModifie } = await import("./appels-offres");
    expect(etatModifie([])).toBeNull();
    expect(etatModifie([m("rectificatif")])).toBe("rectificatif");
    expect(etatModifie([m("rectificatif"), m("attribution", "26-2")])).toBe("attribution");
    expect(etatModifie([m("attribution"), m("annulation", "26-2")])).toBe("annulation");
  });
  it("aoDemande : ?ao=12 seulement", async () => {
    const { aoDemande } = await import("./appels-offres");
    expect(aoDemande("?ao=12")).toBe(12);
    expect(aoDemande("?ao=0")).toBeNull();
    expect(aoDemande("?ao=12abc")).toBeNull();
    expect(aoDemande("")).toBeNull();
  });
});

describe("modificationsDe (champs mal formés)", () => {
  it("écarte une entrée dont publieLe, résumé ou lien n'est pas une chaîne", async () => {
    const { modificationsDe } = await import("./appels-offres");
    const ok = { avisId: "26-1", type: "rectificatif", publieLe: "2026-12-01", ancienneDateLimite: null, nouvelleDateLimite: null, resume: null, lien: null };
    expect(modificationsDe([ok, { ...ok, publieLe: 20261201 }, { ...ok, resume: {} }, { ...ok, nouvelleDateLimite: 3 }])).toEqual([ok]);
  });
});
