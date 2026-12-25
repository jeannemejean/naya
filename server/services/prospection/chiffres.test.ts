import { describe, it, expect } from "vitest";
import { chiffresSansSource } from "./chiffres";

// Offre réelle de la campagne « Directeurs marketing à temps partagé » : une grille de prix y est
// annoncée, mais aucun prix ni volume n'y figure. L'IA les inventait (23 déc. 2026).
const OFFRE = "Production pour leurs clients. Grille de prix courte d'un bloc mensuel de contenus. Un appel de 20 minutes. 5 contacts par semaine. Chiffre à 30 jours : 2 briefs reçus.";

describe("chiffresSansSource : ce que l'IA a inventé", () => {
  it.each([
    ["Le budget pour ce bloc tourne autour de 1 500 à 2 500 euros selon le volume.", "1 500 à 2 500 euros"],
    ["Le tarif de base est de 900 € par mois et par client.", "900 €"],
    ["Monthly rate starts at £800 per client block.", "£800"],
    ["Voici ce que je pourrais livrer chaque mois : quatre à six contenus LinkedIn.", "quatre à six contenus"],
    ["It typically covers: 8 to 12 pieces of content.", "8 to 12 pieces"],
    ["Un bloc, c'est 8 à 12 visuels adaptés aux formats.", "8 à 12 visuels"],
    ["Quatre nouveaux posts LinkedIn et une ligne éditoriale.", "Quatre nouveaux posts"],
    ["Je peux produire deux articles par mois pour vous.", "deux articles"],
    ["Délai : 10 jours ouvrés après validation.", "10 jours ouvrés"],
    ["Tout est livré sous 72 h.", "sous 72 h"],
    ["Les demandes ont augmenté de 40 % en un trimestre.", "40 %"],
    ["J'ai accompagné douze marques de mode.", "douze marques"],
  ])("%s", (texte, attendu) => {
    expect(chiffresSansSource(texte, OFFRE)).toEqual([attendu]);
  });

  it("les relève tous, une fois chacun", () => {
    expect(chiffresSansSource("Quatre à six contenus, pour 900 euros. Oui, 900 euros.", OFFRE)).toEqual(["900 euros", "Quatre à six contenus"]);
  });

  it("un même nombre donné pour autre chose ne suffit pas", () => {
    expect(chiffresSansSource("Je livre cinq contenus par mois.", OFFRE)).toEqual(["cinq contenus"]);
    expect(chiffresSansSource("Le bloc coûte 20 euros.", OFFRE)).toEqual(["20 euros"]);
  });
});

describe("chiffresSansSource : ce qui vient de la campagne passe", () => {
  it.each([
    ["Je tiens le poste trois mois à 2 300 € HT par mois.", "trois mois à 2 300 € HT par mois"],
    ["Je tiens le poste à 2300 euros par mois.", "trois mois à 2 300 € HT par mois"],
    ["Between £8,000 and £10,000 per season.", "8 000 à 10 000 £ par saison"],
    ["Comptez 10 k€ par saison.", "8 000 à 10 000 € par saison"],
    ["Une commission de dix pour cent.", "contre une commission de 10 % sur les 12 premiers mois"],
    ["Je vous l'envoie sous quarante-huit heures.", "Sous 48 h après la visite : l'idée développée."],
    ["Quatre à six posts par mois.", "Bloc mensuel : 4 à 6 contenus."],
  ])("%s", (texte, sources) => {
    expect(chiffresSansSource(texte, sources)).toEqual([]);
  });
});

describe("chiffresSansSource : les nombres sans enjeu ne sont jamais signalés", () => {
  it.each([
    "Le défilé SS27 à la Cité de l'Architecture ouvre une saison.",
    "Your SS27 campaign and the Spring 2027 campaigns set a clear marker.",
    "Ce qui se perd entre deux saisons, entre deux visuels, entre deux campagnes.",
    "J'ai une direction développée en deux ou trois angles visuels.",
    "Ce fil narratif se déploie en trois formats : une affiche, un film, une série.",
    "Est-ce utile d'en parler vingt minutes ?",
    "Viva La Gentil is at Who's Next in three weeks.",
    "Eight decades of movement is not a theme.",
    "Je serai à Maison&Objet le vendredi 15 janvier.",
    "Je vous communique une piste en deux lignes.",
    "« Paris, 7h du matin. Avant le bruit. »",
    "Un bloc mensuel de contenus, une direction éditoriale.",
  ])("%s", (texte) => {
    expect(chiffresSansSource(texte, "")).toEqual([]);
  });
});
