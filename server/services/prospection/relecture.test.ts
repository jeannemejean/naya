import { describe, it, expect } from "vitest";
import { parseRelecture, promptDeRelecture } from "./relecture";
import { blocDoctrine, regleDuRole, type RoleTouche } from "./doctrine";

describe("parseRelecture", () => {
  it("lit les défauts signalés par la relecture", () => {
    const d = parseRelecture(`{"ok":false,"defauts":[{"code":"declencheur_absent","raison":"Le lancement Daisy Wild n'est pas mentionné."}]}`);
    expect(d).toEqual([{ code: "relecture", raison: "Le lancement Daisy Wild n'est pas mentionné." }]);
  });
  it("ok:true → aucun défaut", () => {
    expect(parseRelecture(`{"ok":true,"defauts":[]}`)).toEqual([]);
  });
  it("une réponse illisible ne bloque jamais le message", () => {
    expect(parseRelecture("je ne sais pas")).toEqual([]);
    expect(parseRelecture(`{"ok":false}`)).toEqual([]);
  });
  it("borne le nombre de défauts et ignore les raisons vides", () => {
    const raw = JSON.stringify({ ok: false, defauts: [{ raison: "" }, ...Array.from({ length: 9 }, (_, i) => ({ raison: `raison numéro ${i}` }))] });
    expect(parseRelecture(raw)).toHaveLength(5);
  });
});

// 23 déc. 2026 : 21 messages mis « à revoir » par la relecture, souvent contre nos propres règles (une
// invitation sans offre, une clôture sans idée, une relance qui ne rappelle pas la précédente).
describe("promptDeRelecture : le message est jugé sur les règles de SA touche", () => {
  const brief: any = { declencheur: { fait: "expose à Who's Next" }, raison: "premier salon français", proposition: { contenu: "une idée de campagne" } };
  const prompt = (role: RoleTouche, premiereTouche = false) =>
    promptDeRelecture({ role, body: "Dear Hamideh, I will be at Who's Next.", brief, premiereTouche });
  const questions = (p: string) => p.slice(p.indexOf("QUESTIONS"), p.indexOf("NORMAL"));
  const normal = (p: string) => p.slice(p.indexOf("NORMAL"), p.indexOf("Réponds UNIQUEMENT"));

  it("donne la même règle à qui écrit et à qui relit", () => {
    for (const role of ["invitation", "premier_message", "email_ouverture", "relance", "cloture"] as RoleTouche[]) {
      expect(prompt(role)).toContain(regleDuRole(role));
      expect(blocDoctrine(role, "linkedin")).toContain(regleDuRole(role));
    }
  });

  it("écrit à partir de la campagne : on ne reproche pas l'absence de fait précis", () => {
    const sansFait = { ...brief, declencheur: { fait: "Who's Next", source: "campagne" } };
    const p = promptDeRelecture({ role: "invitation", body: "Dear Hamideh", brief: sansFait, premiereTouche: true });
    expect(questions(p)).not.toMatch(/déclencheur/);
    expect(questions(p)).toMatch(/affirme/);
    expect(questions(prompt("invitation", true))).toMatch(/déclencheur/);
  });

  it("une invitation n'a ni idée ni demande à présenter", () => {
    const p = prompt("invitation", true);
    expect(questions(p)).toContain("déclencheur");
    expect(questions(p)).not.toMatch(/proposition|demande/);
    expect(normal(p)).toMatch(/aucune offre/i);
  });

  it("une clôture ferme la porte : ni idée neuve, ni déclencheur, ni proposition exigés", () => {
    const p = prompt("cloture");
    expect(questions(p)).toContain("ferme");
    expect(questions(p)).not.toMatch(/déclencheur|neuf|proposition/);
  });

  it("une relance apporte du neuf, sans avoir à rappeler qui écrit ni le message précédent", () => {
    const p = prompt("relance");
    expect(questions(p)).toContain("neuf");
    expect(questions(p)).not.toContain("déclencheur");
    expect(normal(p)).toContain("message précédent");
  });

  it("le premier vrai message garde ses exigences : qui écrit, la proposition, une demande facile", () => {
    for (const role of ["premier_message", "email_ouverture"] as RoleTouche[]) {
      expect(questions(prompt(role))).toMatch(/qui écrit/);
      expect(questions(prompt(role))).toContain("proposition");
      expect(questions(prompt(role))).toContain("trois mots");
    }
  });

  it("annoncer une idée sans dire laquelle est un défaut (« Useful to share the idea? »)", () => {
    for (const role of ["premier_message", "email_ouverture"] as RoleTouche[]) expect(questions(prompt(role))).toContain("sans dire laquelle");
  });

  it("le déclencheur n'est exigé qu'au premier contact", () => {
    expect(questions(prompt("email_ouverture", true))).toContain("déclencheur");
    expect(questions(prompt("premier_message"))).not.toContain("déclencheur");
  });

  it("la langue et la longueur, déjà contrôlées par le code, ne sont pas à juger", () => {
    expect(normal(prompt("cloture"))).toMatch(/langue/);
    expect(normal(prompt("cloture"))).toMatch(/longueur/);
  });

  it("la consigne donnée à l'auteur pour cette étape l'emporte sur les questions", () => {
    const p = promptDeRelecture({ role: "premier_message", body: "Who should I speak to on the day?", brief, premiereTouche: false, intention: "Confirm the stand visit and ask who to speak to." });
    expect(p).toContain("Confirm the stand visit and ask who to speak to.");
    expect(normal(p)).toMatch(/consigne/i);
    expect(prompt("premier_message")).not.toMatch(/consigne de cette étape/i);
  });

  it("les raisons sont écrites en français, même pour un message en anglais", () => {
    expect(prompt("invitation")).toMatch(/raison[^\n]*en français/);
  });
});
