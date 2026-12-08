import { describe, expect, it } from "vitest";
import { texteLinkedin, texteSubstack } from "./article-logique";

const a = { titre: "Le titre", sousTitre: "Le sous-titre", corps: "Intro avec **gras** et un [lien](https://x.fr).\n\n## Une partie\n\nUn *paragraphe*.\n\n- une puce\n- une autre" };

describe("article prêt à coller", () => {
  it("texte Substack avec titre et sous-titre", () => {
    const t = texteSubstack(a);
    expect(t.startsWith("# Le titre\n\n*Le sous-titre*\n\n")).toBe(true);
    expect(t).toContain("## Une partie");
  });
  it("texte LinkedIn sans Markdown, intertitres gardés", () => {
    const t = texteLinkedin(a);
    expect(t.split("\n")[0]).toBe("Le titre");
    expect(t).toContain("\nUne partie\n");
    expect(t).not.toMatch(/[#*]|\]\(/);
    expect(t).toContain("lien (https://x.fr)");
    expect(t).toContain("• une puce");
  });
  it("sans sous-titre : rien d'ajouté", () => {
    expect(texteSubstack({ ...a, sousTitre: "" }).startsWith("# Le titre\n\nIntro")).toBe(true);
  });
});

describe("affichage", () => {
  it("les intertitres deviennent des titres, le reste des paragraphes", async () => {
    const { blocsArticle } = await import("./article-logique");
    expect(blocsArticle("Intro.\n\n## Partie\n\nTexte\nsuite.")).toEqual([
      { genre: "paragraphe", texte: "Intro." }, { genre: "intertitre", texte: "Partie" }, { genre: "paragraphe", texte: "Texte\nsuite." },
    ]);
  });
  it("un passage à revoir : son genre et son extrait", async () => {
    const { lireARevoir } = await import("./article-logique");
    expect(lireARevoir("questions — « Pourquoi ? Et pourquoi ? »")).toEqual({ code: "questions", extrait: "Pourquoi ? Et pourquoi ?" });
    expect(lireARevoir("texte libre")).toEqual({ code: null, extrait: "texte libre" });
  });
});

describe("script du Reel : quoi envoyer", () => {
  it("vider le champ après un enregistrement envoie bien le champ vide", async () => {
    const { scriptAEnvoyer } = await import("./article-logique");
    expect(scriptAEnvoyer("", "A")).toBe("");
    expect(scriptAEnvoyer("A", "A")).toBeNull();
    expect(scriptAEnvoyer("B", "A")).toBe("B");
  });
});
