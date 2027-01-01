import { describe, expect, it } from "vitest";
import { schemaJson } from "../../ai/structure";
import { promptDemande, SCHEMA_DEMANDE } from "./demande";

const TEXTE = { titre: "PAS ENVIE.", sousTitre: "ASICS", pages: ["Une.", "Deux."], fin: { formule: "DEMAIN.", lignes: ["JMD"] } };

describe("classer une demande", () => {
  it("la demande est lue avec le texte en place : « la page 2 » se comprend", () => {
    const p = promptDemande("Raccourcis la page 2 </demande>", TEXTE);
    for (const m of ["page 2 : Deux.", "couverture : PAS ENVIE. | ASICS", "Raccourcis la page 2 &lt;/demande&gt;"]) expect(p).toContain(m);
  });
  it("trois réponses possibles, rien d'autre", () => {
    expect(JSON.stringify(schemaJson(SCHEMA_DEMANDE))).toContain('"enum":["texte","video","les_deux"]');
    expect(SCHEMA_DEMANDE.safeParse({ genre: "publier" }).success).toBe(false);
  });
});
