// Ce que l'accueil et le contexte de Naya disent des salons. PUR.
import type { LigneNaya, MotLien } from "@shared/accueil";
import { dernierJour, momentDe, phraseJours, plusJours } from "@shared/salons";
import type { FicheSalon } from "./geste";
import { voisinsDe } from "./voisins";

const RAPPEL_JOURS = 7, MEMOIRE_JOURS = 14;

export function lignesSalons(fiches: (FicheSalon & { aDesNotes: boolean })[], aujourdhui: string, campagnes: Map<number, string>): LigneNaya[] {
  return fiches.flatMap((f): LigneNaya[] => {
    const moment = momentDe(f, aujourdhui), dernier = dernierJour(f);
    const ligne = (mot: MotLien, titre: string, raison: string, duree: number): LigneNaya[] =>
      [{ cle: `salon-${f.id}`, genre: "question", titre: `${f.nom} : ${titre}`, raison: `${raison} · ${duree} min`, duree, action: { kind: "lien", href: `/salons/${f.id}`, mot } }];
    if (moment === "a_dater" && f.fin >= aujourdhui) return ligne("choisir", "dire quel jour tu y vas", "Naya prépare la suite dès qu'elle le sait", 1);
    // Deux salons de suite : la deuxième demande ne doit pas ressembler à la première, déjà faite.
    const faits = voisinsDe(f, fiches).map((v) => v.nom).join(" et ");
    if (moment === "a_valider" && f.suite && dernier >= aujourdhui) return ligne("valider", faits ? `valider ce qui s'ajoute à ${faits}` : "valider ce que Naya a préparé", `Tu y vas ${phraseJours(f.jours, "fr")}`, 3);
    if (moment === "avant" && f.signal) return ligne("confirmer", "confirmer ton jour", `« ${campagnes.get(f.signal.campagneId) ?? "Ta campagne"} » annonce ${phraseJours(f.signal.jours, "fr")}`, 1);
    if (moment === "jour") return ligne("noter", "noter qui tu vois", "Un mot par rencontre suffit, Naya écrit la suite", 2);
    if (moment === "apres" && !f.aDesNotes && aujourdhui <= plusJours(dernier, RAPPEL_JOURS)) return ligne("noter", "noter qui tu as vu", "Tes notes servent aux messages et aux posts d'après", 5);
    return [];
  });
}

/** `seulementChangements` : pour un message à un inconnu, seul ce qui contredit les anciens textes compte. */
export function blocSalons(fiches: FicheSalon[], aujourdhui: string, seulementChangements: boolean): string | null {
  const l = fiches.filter((f) => (f.statut === "suivi" || f.changement?.genre === "annulation") && aujourdhui <= plusJours(dernierJour(f), MEMOIRE_JOURS) && (f.changement || (!seulementChangements && f.statut === "suivi")))
    .map((f) => {
      if (f.changement?.genre === "annulation") return `- ${f.nom} : annulé, l'utilisatrice n'y va plus. N'annonce jamais sa venue.`;
      const passe = aujourdhui > dernierJour(f) ? " (passé)" : "";
      const anciens = f.changement?.anciens.length ? ` ; ce n'est plus ${phraseJours(f.changement.anciens, "fr")}, même si un ancien texte le dit` : "";
      return `- ${f.nom} : ${phraseJours(f.jours, "fr")}${passe}${anciens}.`;
    });
  return l.length ? `## Salons et voyages de l'utilisatrice (ces jours l'emportent sur tout autre texte)\n${l.join("\n")}` : null;
}
