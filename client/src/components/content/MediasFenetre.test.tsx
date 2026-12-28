import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { rendre } from "@/test/rendu";
import { BoutonFichiers } from "@/components/BoutonFichiers";
import MediasFenetre from "./MediasFenetre";

const image = (id: number) => ({ id, url: `https://media.test/${id}.png`, mimeType: "image/png" });
const fenetre = (o: Partial<Parameters<typeof MediasFenetre>[0]> = {}) =>
  rendre(createElement(MediasFenetre, { postId: 283, medias: [], reseau: "linkedin", format: "document", modifiable: true, valide: false, onChange: () => {}, ...o }));

describe("les visuels dans la fenêtre du calendrier", () => {
  it("sans visuel : une zone de dépôt en français, qui ouvre le choix de fichiers", () => {
    const html = fenetre();
    expect(html).toContain("Glisse tes images ici, 20 au plus");
    expect(html).toContain("Choisir un fichier");
    expect(html).toMatch(/<input type="file"[^>]*accept="image\/\*"[^>]*multiple/);
    expect(html).not.toMatch(/Drop|browse/);
  });
  it("un nouveau post prend des images et des vidéos", () => {
    expect(fenetre({ postId: null, format: null })).toMatch(/accept="image\/\*,video\/\*"/);
  });
  it("plusieurs visuels : dans l'ordre, retirables, et on peut en ajouter", () => {
    const html = fenetre({ medias: [image(1), image(2), image(3)] });
    expect(html).toContain("Visuels du post (3)");
    expect(html).toContain('aria-label="Retirer le visuel 2"');
    expect(html).toContain('data-testid="zone-depot"');
  });
  it("validé ou en cours d'envoi : jamais dit « publié »", () => {
    const html = fenetre({ medias: [image(1), image(2)], modifiable: false, valide: true });
    expect(html).toContain("Ce post est validé : clique sur « Modifier », ici ou dans l&#x27;atelier, pour changer ses visuels.");
    expect(html).not.toContain("Post publié");
    expect(fenetre({ medias: [image(1), image(2)], modifiable: false })).toContain("Post publié");
  });
  it("au maximum du format, plus rien à ajouter", () => {
    expect(fenetre({ medias: Array.from({ length: 20 }, (_, i) => image(i + 1)) })).not.toContain('data-testid="zone-depot"');
  });
  it("un post validé dit où le rouvrir, sans zone de dépôt", () => {
    const html = fenetre({ modifiable: false, valide: true });
    expect(html).toContain("Ce post est validé : clique sur « Modifier », ici ou dans l&#x27;atelier, pour changer ses visuels.");
    expect(html).not.toContain("Choisir un fichier");
  });
  it("un post publié sans visuel n'affiche rien à déposer", () => {
    expect(fenetre({ modifiable: false, valide: false })).not.toContain('type="file"');
  });
});

describe("le bouton d'ajout de fichiers", () => {
  it("n'envoie jamais le formulaire, et attend pendant l'envoi", () => {
    const html = rendre(createElement(BoutonFichiers, { onFichiers: () => {}, envoi: { fait: 1, total: 3 }, children: "Ajouter" }));
    expect(html).toMatch(/<button[^>]*type="button"/);
    expect(html).toMatch(/<button[^>]*disabled=""/);
    expect(html).toContain("Envoi en cours, 2 sur 3…");
  });
});
