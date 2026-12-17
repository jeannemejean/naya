// La consigne du plan du jour quand l'équipe pilote (fil conducteur actif). PUR.
// Même sortie JSON que `construirePromptJournee` (openai.ts), plus `chef` et `resultat`. Le contexte
// complet du projet est dans les consignes système (buildNayaContext) : ici, seulement la décision.
import type { Language } from "@shared/language";
import { consignesGenerateur, exemplesTitres } from "../consignes-generateur";
import { consigneManques, consigneResultat, type Manque } from "./informations";
import { consigneEquipe } from "./roles";

export interface EntreePrompt {
  date: string;
  maxTasks: number;
  debut: string; fin: string;
  pauses: { start: string; end: string; label?: string }[];
  energie: string; emotion: string | null;
  objectifs: { titre: string; type: string; mode: string; echeance: string | null; etapes: { titre: string; pourquoi: string | null }[] }[];
  dejaPrevues: string[];
  notes: string; refus: string; reussites: string;
  mode: string | null;
  manques: Manque[];
  /** La place du jour réservée au premier objectif (place-objectif.ts). */
  placeObjectif?: boolean;
}

const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

const MODES: Record<string, string> = {
  create: "Le projet est en création : construire et décider de l'offre passe avant l'administratif.",
  build: "Le projet est en construction : livrer des choses finies passe avant en imaginer d'autres.",
  grow: "Le projet est en croissance : affûter ce qui vend et soigner les clients passe avant la nouveauté.",
  explore: "Le projet est en exploration : apprendre vite et à petite échelle, sans engager de gros chantier.",
  maintain: "Le projet est en entretien : les clients et le bon fonctionnement, pas de nouveau chantier.",
};

function blocEnergie(niveau: string, emotion: string | null): string {
  const note = emotion ? ` Ce qu'elle a dit de son état : « ${emotion} ».` : "";
  if (niveau === "depleted") return `Énergie aujourd'hui : à plat.${note} Une tâche courte et facile au plus par projet, formulée comme une permission, pas comme une exigence. Zéro travail de fond.`;
  if (niveau === "low") return `Énergie aujourd'hui : basse.${note} Des tâches courtes, faciles à commencer. Pas de travail de fond, sauf échéance immédiate.`;
  if (niveau === "medium") return `Énergie aujourd'hui : moyenne.${note} Un seul travail de fond, le matin.`;
  return "";
}

export function construirePromptEquipe(e: EntreePrompt, langue: Language = "fr"): string {
  const jour = `${JOURS[new Date(`${e.date}T12:00:00Z`).getUTCDay()]} ${e.date}`;
  const objectifs = e.objectifs.length
    ? e.objectifs.map((o, i) => [
        `[${i}] « ${o.titre} » (${[o.type, o.mode].filter(Boolean).join(", ")}${o.echeance ? `, pour le ${o.echeance}` : ", sans date"})`,
        ...(o.etapes.length
          ? o.etapes.map((s, j) => `    étape en cours [${j}] « ${s.titre} »${s.pourquoi ? ` : ${s.pourquoi}` : ""}`)
          : ["    aucune étape en cours : omets etapeIndex"]),
      ].join("\n")).join("\n")
    : "Aucun objectif posé : omets goalIndex et etapeIndex, et appuie-toi sur la situation du projet.";
  const section = (titre: string, corps: string) => (corps.trim() ? `═══ ${titre} ═══\n${corps.trim()}` : "");

  return [
    `Décide ce qu'elle doit faire sur ce projet ${jour}. Ce jour-là seulement, pas la semaine.`,
    consigneEquipe(e.maxTasks),
    consigneManques(e.manques),
    section("SES OBJECTIFS (avec leur numéro)", objectifs),
    e.placeObjectif ? section("LA PLACE DU JOUR", `Sa journée est déjà occupée par le courant ; une place reste gardée pour l'objectif [0], et pour lui seul.
Une seule tâche, de 20 à 60 minutes : celle qui rapproche le plus cet objectif, en levant ce qui bloque son étape en cours. Du concret qui produit une décision, un document ou une réponse ; ni rangement, ni tri, ni relecture.`) : "",
    section("DÉJÀ PRÉVU CETTE SEMAINE : ni répéter, ni reformuler", e.dejaPrevues.map((t) => `- ${t}`).join("\n")),
    section("REFUSÉ : n'y reviens pas, sous aucune forme", e.refus),
    section("SES NOTES RÉCENTES", e.notes),
    section("CE QU'ELLE MÈNE AU BOUT FACILEMENT", e.reussites),
    section("SA JOURNÉE", [
      `De ${e.debut} à ${e.fin}${e.pauses.length ? `, pauses : ${e.pauses.map((p) => `${p.start}–${p.end}${p.label ? ` (${p.label})` : ""}`).join(", ")}` : ""}.`,
      blocEnergie(e.energie, e.emotion),
      MODES[(e.mode ?? "").toLowerCase()] ?? "",
    ].filter(Boolean).join("\n")),

    section("CE QU'EST UNE BONNE TÂCHE", `Elle exécute, l'équipe prépare. Une tâche arrive donc mâchée :
- Le titre dit le geste et son objet précis (quelle offre, quel client, quelle décision). Si elle pouvait valoir pour une autre entreprise, elle est mauvaise.
- La description contient le travail déjà fait par l'équipe : un point de départ à corriger plutôt qu'une page blanche (trois options chiffrées, une trame de questions, un brouillon de message, un critère pour trancher), tiré de ce que tu sais d'elle. Puis les gestes, dans l'ordre. Puis à quoi on voit que c'est fini. 120 mots au plus, lisible seule, sans renvoi à une autre tâche par un numéro.
- Elle tient en une fois : 15 à 90 minutes. Plus gros : découpe, et donne aujourd'hui le premier morceau utile.
- N'annonce jamais comme vrai un chiffre, un client ou un résultat que tu n'as pas lu plus haut.

${exemplesTitres(langue)}`),
    consigneResultat(),

    section("SORTIE : du JSON seulement, sans balises", `{
  "focus": "en une phrase, le mouvement du jour et l'objectif qu'il sert",
  "reasoning": "deux phrases : le verrou identifié, et pourquoi ces tâches plutôt que d'autres",
  "tasks": [
    {
      "chef": "strategie",
      "goalIndex": 0,
      "etapeIndex": 0,
      "pourquoi": "une phrase qui nomme l'étape ou l'objectif et dit ce que cette tâche débloque, jamais une formule vide comme « pour avancer ton objectif »",
      "title": "le geste, précis",
      "description": "la préparation de l'équipe, les gestes, le critère de fin",
      "resultat": { "question": "…", "cle": null },
      "type": "admin|planning|execution",
      "category": "trust|conversion|engagement|planning|visibility",
      "priority": 1,
      "estimatedDuration": 45,
      "taskEnergyType": "deep_work|creative|admin|social|logistics|execution",
      "setupCost": "low|medium|high",
      "canBeFragmented": false,
      "recommendedTimeOfDay": "morning|afternoon|evening|flexible",
      "scheduledTime": "09:00",
      "workflowGroup": "strategy|product|client|admin|general",
      "activationPrompt": "le tout premier geste, faisable en 30 secondes"
    }
  ],
  "dependencies": [{ "taskIndex": 1, "dependsOnIndex": 0, "relationType": "blocked_by" }],
  "workflowSuggestions": []
}
- "goalIndex" et "etapeIndex" sont les numéros ci-dessus. Omets-les quand la tâche ne sert aucun objectif listé ou que l'objectif n'a pas d'étape en cours ; ne mets jamais 0 par défaut.
- "priority" : 1 pour la tâche qui lève le verrou (une seule), puis 2, 3…
- "dependencies" : chaque fois qu'une tâche utilise ce qu'une autre produit. Les deux nombres sont des positions dans "tasks", en partant de 0 ; celle qu'on attend passe plus tôt dans la journée.
- Les horaires tiennent dans sa journée, sans chevauchement ; le travail de fond le matin.
- ${e.maxTasks} tâches au plus. Moins, c'est très bien. Aucune tâche de remplissage.`),
    consignesGenerateur(langue),
  ].filter(Boolean).join("\n\n");
}

/** Ce que l'équipe ajoute aux consignes système du plan du jour. */
export const SYSTEME_EQUIPE = `Tu diriges l'équipe de chefs de projet de cette entrepreneure. Tu connais son affaire aussi bien qu'elle, tu ne donnes jamais de conseil général, et tu prends les décisions de méthode à sa place pour qu'elle n'ait qu'à faire.
Les textes des tâches s'adressent à elle, en la tutoyant : directs, chaleureux, sans mot de trop. Ils ne parlent jamais de l'équipe, des chefs de projet ni d'une IA.
Réponds uniquement par un JSON valide.`;
