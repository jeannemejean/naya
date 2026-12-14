import { describe, it, expect } from "vitest";
import { codeAccord, verifierAccord, DUREE_ACCORD_MS } from "./confirmation";

const T0 = new Date("2026-12-14T10:00:00Z");
const plus = (ms: number) => new Date(T0.getTime() + ms);

describe("accord en deux temps", () => {
  it("un code valide passe", () => {
    const c = codeAccord("s", "u1", "envoyer_reponse", { conversationId: 3, texte: "Bonjour" }, T0);
    expect(verifierAccord("s", "u1", "envoyer_reponse", { conversationId: 3, texte: "Bonjour" }, c, plus(1000))).toBe("ok");
  });
  it("code refusé si le texte change", () => {
    const c = codeAccord("s", "u1", "envoyer_reponse", { conversationId: 3, texte: "Bonjour" }, T0);
    expect(verifierAccord("s", "u1", "envoyer_reponse", { conversationId: 3, texte: "Bonjour !" }, c, plus(1000))).toBe("invalide");
  });
  it("refusé pour une autre utilisatrice ou une autre action", () => {
    const c = codeAccord("s", "u1", "valider", { prospectId: 1 }, T0);
    expect(verifierAccord("s", "u2", "valider", { prospectId: 1 }, c, plus(1))).toBe("invalide");
    expect(verifierAccord("s", "u1", "inscrire", { prospectId: 1 }, c, plus(1))).toBe("invalide");
    expect(verifierAccord("s", "u1", "valider", { prospectId: 1 }, "n'importe quoi", plus(1))).toBe("invalide");
  });
  it("expire après 10 minutes", () => {
    expect(DUREE_ACCORD_MS).toBe(600_000);
    const c = codeAccord("s", "u1", "valider", { prospectId: 1 }, T0);
    expect(verifierAccord("s", "u1", "valider", { prospectId: 1 }, c, plus(DUREE_ACCORD_MS + 1))).toBe("expire");
  });
  it("usage unique", () => {
    const c = codeAccord("s", "u1", "supprimer_prospects", { prospectIds: [4, 5] }, T0);
    expect(verifierAccord("s", "u1", "supprimer_prospects", { prospectIds: [4, 5] }, c, plus(1))).toBe("ok");
    expect(verifierAccord("s", "u1", "supprimer_prospects", { prospectIds: [4, 5] }, c, plus(2))).toBe("deja_utilise");
  });
  it("l'ordre des clés ne compte pas", () => {
    const c = codeAccord("s", "u1", "salve", { campagneId: 2, nombre: 10, parJour: 5 }, T0);
    expect(verifierAccord("s", "u1", "salve", { parJour: 5, nombre: 10, campagneId: 2 }, c, plus(1))).toBe("ok");
  });
});

describe("deux aperçus identiques", () => {
  it("donnent deux codes distincts, chacun utilisable une fois", () => {
    const a = codeAccord("s", "u1", "valider", { prospectId: 1 }, T0);
    const b = codeAccord("s", "u1", "valider", { prospectId: 1 }, T0);
    expect(a).not.toBe(b);
    expect(verifierAccord("s", "u1", "valider", { prospectId: 1 }, a, plus(1))).toBe("ok");
    expect(verifierAccord("s", "u1", "valider", { prospectId: 1 }, b, plus(1))).toBe("ok");
  });
});
