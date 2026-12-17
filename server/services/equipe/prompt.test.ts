// Le plan du jour de l'équipe : la consigne donnée au modèle, et ce qu'on garde de sa réponse. PUR.
import { describe, it, expect } from "vitest";
import { construirePromptEquipe, type EntreePrompt } from "./prompt";
import { donneesEquipe } from "./plan";
import { energieDuJour, refusRecents, reussitesRegulieres } from "./signaux";
import { blocDossier, blocTousLesProjets } from "./dossier";
import { regleUrgence, formatGoalsWithUrgency } from "../goal-urgency";

const base: EntreePrompt = {
  date: "2026-12-17", maxTasks: 4, debut: "09:00", fin: "18:00", pauses: [{ start: "12:00", end: "13:00" }], energie: "high", emotion: null,
  objectifs: [{ titre: "Signer 3 clients", type: "revenue", mode: "revenue", echeance: "2027-01-31", etapes: [{ titre: "Fixer l'offre", pourquoi: null }] }],
  dejaPrevues: ["Chiffrer le devis"], notes: "", refus: "", reussites: "", mode: "grow",
  manques: [{ cle: "tarifs", objectifId: null, objectif: null, chef: "finances", nom: "les prix", poids: 92, perimee: false }],
};

describe("construirePromptEquipe", () => {
  const p = construirePromptEquipe(base, "fr");
  it("un seul jour, dans la langue du compte, objectifs et étapes numérotés", () => {
    expect(p).toContain("jeudi 2026-12-17");
    expect(p).toContain("[0] « Signer 3 clients »");
    expect(p).toContain("étape en cours [0] « Fixer l'offre »");
    expect(p).toContain("4 tâches au plus");
  });
  it("dit ce que l'équipe ignore, et demande ce que chaque tâche rapporte", () => {
    expect(p).toContain("les prix [tarifs]");
    expect(p).toContain(`"resultat"`);
    expect(p).toContain(`"chef"`);
  });
  it("garde le périmètre (ni contenu ni prospection) et n'affiche pas de section vide", () => {
    expect(p).toContain("ne sont PAS ton rôle ici");
    expect(p).not.toContain("SES NOTES RÉCENTES");
    expect(p).not.toContain("REFUSÉ : n'y reviens pas");
  });
  it("place réservée : une seule tâche, pour l'objectif donné ; sinon la consigne n'y est pas", () => {
    expect(construirePromptEquipe({ ...base, maxTasks: 1, placeObjectif: true })).toContain("une place reste gardée pour l'objectif [0]");
    expect(p).not.toContain("LA PLACE DU JOUR");
  });
  it("à plat : une tâche facile au plus, jamais de travail de fond", () => expect(construirePromptEquipe({ ...base, energie: "depleted" })).toContain("Zéro travail de fond"));
});

describe("ce qu'on garde d'une tâche générée", () => {
  it("chef et résultat connus ; le reste est écarté", () => {
    expect(donneesEquipe({ chef: "offre", resultat: { question: "Quel prix as-tu retenu ?", cle: "tarifs" } })).toEqual({ actionData: { chef: "offre", resultat: { question: "Quel prix as-tu retenu ?", cle: "tarifs" } } });
    expect(donneesEquipe({ chef: "stagiaire", resultat: "?" })).toEqual({});
  });
});

describe("signaux partagés", () => {
  it("l'énergie d'un autre jour ne pèse plus", () => {
    expect(energieDuJour({ currentEnergyLevel: "depleted", energyUpdatedDate: "2026-12-02" }, "2026-12-17").niveau).toBe("high");
    expect(energieDuJour({ currentEnergyLevel: "low", energyUpdatedDate: "2026-12-17", currentEmotionalContext: "fatiguée" }, "2026-12-17")).toEqual({ niveau: "low", emotion: "fatiguée" });
  });
  it("refus : seuls les retours négatifs ; réussites : à partir de trois du même type", () => {
    expect(refusRecents([{ feedbackType: "completed", taskTitle: "Faite" }, { feedbackType: "refused", taskTitle: "Refaire le site" }])).toMatch(/^[^\n]*Refaire le site[^\n]*$/);
    const faite = { taskType: "admin", completionDelayDays: 0 };
    expect(reussitesRegulieres([faite, faite])).toBe("");
    expect(reussitesRegulieres([faite, faite, faite])).toBe("Elle termine régulièrement ses tâches administratives, à l'heure ou en avance.");
    const relance = { taskType: "outreach", completionDelayDays: 0 };
    expect(reussitesRegulieres([relance, relance, relance])).toBe("");
  });
});

describe("dossier et objectifs dans le contexte", () => {
  const vide = { faites: [], bloquees: [], refusees: [], campagnes: [], prospection: { enCours: 0, attendent: [] }, publications: { parues: 0, prevues: 0 }, reponses: [] };
  it("rien ne s'est passé : pas de bloc ; une tâche faite montre ce qu'elle a donné", () => {
    expect(blocDossier(vide)).toBe("");
    expect(blocDossier({ ...vide, faites: [{ titre: "Fixer le prix", le: "12 déc.", resultat: "900 €" }] })).toContain("Fixer le prix (12 déc.) → ce que ça a donné : 900 €");
    expect(blocTousLesProjets([])).toBe("");
  });
  it("plusieurs objectifs critiques : la règle des 50 % chacun ne s'applique plus", () => {
    const critique = { id: 1, title: "A", dueDate: new Date(), completedTasks: 0, totalTasks: 3 };
    expect(regleUrgence([critique])).toContain("50%");
    expect(regleUrgence([critique, { ...critique, id: 2 }])).not.toContain("50%");
    expect(formatGoalsWithUrgency([{ ...critique, targetValue: "3", currentValue: "1" }])).toContain("À atteindre: 3 (aujourd'hui: 1)");
  });
});
