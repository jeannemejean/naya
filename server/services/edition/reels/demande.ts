// Les Reels de L'édito : ce qu'une demande de changement touche, le texte ou la vidéo.
import { z } from "zod/v4";
import type { GenreDemande, TexteReel } from "@shared/edition";
import { echapper } from "../trier";

export const SCHEMA_DEMANDE = z.object({ genre: z.enum(["texte", "video", "les_deux"]) });

export function promptDemande(demande: string, t: TexteReel): string {
  return [
    "Un Reel muet montre des pages de magazine qui se tournent : une photo et quelques mots par page, puis une légende Instagram. Une personne écrit les mots, une autre choisit les photos et monte la vidéo.",
    "Voici un changement demandé. Qui doit le faire ?",
    "texte : les mots affichés, le titre, la fin ou la légende changent.",
    "video : seulement les photos, le cadrage, l'ordre des photos, le rythme, la durée d'une page, la taille ou la place du texte. Aucun mot ne change.",
    "les_deux : les mots et les images.",
    "Un doute entre texte et les deux : les_deux.",
    "", "LE TEXTE EN PLACE", `couverture : ${echapper(t.titre)} | ${echapper(t.sousTitre)}`, ...t.pages.map((p, i) => `page ${i + 1} : ${echapper(p)}`), `fin : ${echapper(t.fin.formule)}`,
    "", "LA DEMANDE", echapper(demande),
  ].join("\n");
}

export type ClasserDemande = (demande: string, texte: TexteReel) => Promise<GenreDemande>;
