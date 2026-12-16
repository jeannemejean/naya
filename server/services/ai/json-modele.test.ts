import { describe, it, expect } from "vitest";
import { isolerJson, objetsDe, listeComplete } from "./json-modele";

describe("isolerJson", () => {
  it("retire les balises de code et la prose autour", () => {
    expect(JSON.parse(isolerJson("```json\n{\"a\":1}\n```"))).toEqual({ a: 1 });
    expect(JSON.parse(isolerJson("Voici :\n{\"a\":1}\nBonne journée {Naya}"))).toEqual({ a: 1 });
    expect(JSON.parse(isolerJson("[{\"a\":1},{\"a\":2}] fin"))).toEqual([{ a: 1 }, { a: 2 }]);
    expect(isolerJson("")).toBe("{}");
    expect(isolerJson(null)).toBe("{}");
  });

  // Le comptage des accolades ignorait les chaînes : une accolade dans un titre coupait le JSON
  // au mauvais endroit, et toute la génération était perdue.
  it("une accolade ou une citation DANS un texte ne coupe pas le JSON", () => {
    const o = { tasks: [{ title: "Remplacer {{prénom}} et « } » par le nom", description: "dire \"oui\" }" }], focus: "x" };
    expect(JSON.parse(isolerJson(`Voici ${JSON.stringify(o)} voilà`))).toEqual(o);
    const p = { a: "ouvrante { seule", b: 2 };
    expect(JSON.parse(isolerJson(JSON.stringify(p) + "\nNote : {rien}"))).toEqual(p);
  });
});

describe("objetsDe", () => {
  const complet = { tasks: [{ title: "Un", description: "a } b" }, { title: "Deux" }] };
  it("lit la liste d'une réponse complète, objet ou tableau nu", () => {
    expect(objetsDe("```json\n" + JSON.stringify(complet) + "\n```", "tasks")).toEqual(complet.tasks);
    expect(objetsDe(JSON.stringify(complet.tasks))).toEqual(complet.tasks);
  });
  it("réponse coupée par la limite de longueur : les objets complets sont gardés, jamais le dernier à moitié écrit", () => {
    const coupe = JSON.stringify(complet).slice(0, -12);
    expect(objetsDe(coupe, "tasks")).toEqual([{ title: "Un", description: "a } b" }]);
    expect(objetsDe("[{\"content\":\"Offre à 2000 €\"},{\"content\":\"Ton dir")).toEqual([{ content: "Offre à 2000 €" }]);
  });
  it("rien de lisible : liste vide", () => {
    expect(objetsDe("ok merci", "tasks")).toEqual([]);
    expect(objetsDe("", "tasks")).toEqual([]);
    expect(objetsDe("{\"tasks\": \"non\"}", "tasks")).toEqual([]);
  });
});

describe("listeComplete", () => {
  it("tableau nu ou rangé sous la clé, avec ou sans balises de code", () => {
    expect(listeComplete('```json\n[{"title":"A"}]\n```', "tasks")).toEqual([{ title: "A" }]);
    expect(listeComplete('Voici :\n{"tasks":[{"title":"A"}]}', "tasks")).toEqual([{ title: "A" }]);
  });
  it("coupée ou illisible : null, jamais une liste partielle (elle remplacerait la vraie)", () => {
    expect(listeComplete('[{"title":"A"},{"title":"B', "tasks")).toBeNull();
    expect(listeComplete("Je ne peux pas.", "tasks")).toBeNull();
    expect(listeComplete('{"autre":1}', "tasks")).toBeNull();
  });
});
