import { describe, it, expect } from "vitest";
import { enrichmentText, noteUtilisatrice, parseJsonObject } from "./textes";
import { sanitizeEmailBody, sanitizeMessage } from "../prospection-audit";

describe("parseJsonObject", () => {
  it("lit un JSON aux sauts échappés", () => {
    expect(parseJsonObject('{"body":"Bonjour,\\n\\nSuite."}').body).toBe("Bonjour,\n\nSuite.");
  });
  it("tolère de vrais retours à la ligne dans une chaîne (email en paragraphes)", () => {
    const raw = 'Voici :\n{"subject":"Objet","body":"Bonjour,\n\nUn \\"mot\\".\n\nC\'est un sujet ?"}';
    const p = parseJsonObject(raw);
    expect(p.subject).toBe("Objet");
    expect(p.body).toBe('Bonjour,\n\nUn "mot".\n\nC\'est un sujet ?');
  });
  it("renvoie {} sur un texte illisible", () => {
    expect(parseJsonObject("désolé")).toEqual({});
  });
});

describe("sanitizeEmailBody", () => {
  it("garde les paragraphes et sauts simples, assainit chaque ligne", () => {
    expect(sanitizeEmailBody("Bonjour Claire,\r\n\r\n  Un mot — puis   un autre.\nSuite.\n \n\n\nC'est un sujet ?  "))
      .toBe("Bonjour Claire,\n\nUn mot, puis un autre.\nSuite.\n\nC'est un sujet ?");
  });
  it("un tiret en début de ligne ne laisse ni virgule en tête ni ligne de ponctuation", () => {
    expect(sanitizeEmailBody("Bonjour,\n\n— Premier point\n– Second point\n—\n\nC'est un sujet ?"))
      .toBe("Bonjour,\n\nPremier point\nSecond point\n\nC'est un sujet ?");
  });
  it("un texte sans saut de ligne ressort comme sanitizeMessage", () => {
    const t = "Bonjour, un mot — puis  un autre ?";
    expect(sanitizeEmailBody(t)).toBe(sanitizeMessage(t));
  });
});

// Le chercheur d'adresse écrit une ligne dans les notes du prospect ; la rédaction la prenait pour
// une note de l'utilisatrice, donc pour une raison d'écrire (« fait vérifié »).
describe("noteUtilisatrice", () => {
  it("retire les lignes du chercheur d'adresse, garde ce qu'elle a écrit", () => {
    expect(noteUtilisatrice("Vue au salon\nAucun e-mail trouvé par Icypeas le 11/12/2026 (recherche sur maison.com).")).toBe("Vue au salon");
    expect(noteUtilisatrice("E-mail trouvé par Icypeas le 11/12/2026 (vérifié).")).toBe("");
    expect(noteUtilisatrice(null)).toBe("");
  });
  it("enrichmentText ne transmet pas ces lignes à l'audit", () => {
    expect(enrichmentText({ role: "DA", notes: "E-mail trouvé par Icypeas le 11/12/2026 (vérifié)." }, {})).toBe("Rôle: DA");
  });
});
