import { describe, it, expect, vi } from "vitest";
import { ajouterProspects, contexteProspection, creerCampagne, modifierCampagne, type DepsProspection, type EtapeVue, type ProspectVue } from "./prospection";

const ETAPES: EtapeVue[] = [
  { id: 101, ordre: 1, canal: "linkedin", role: "invitation", condition: "always", delaiJours: 0, intention: "invitation", objet: null },
  { id: 102, ordre: 2, canal: "email", role: "email_ouverture", condition: "if_invite_not_accepted", delaiJours: 7, intention: "e-mail", objet: "Votre prochaine saison" },
];

function fausses(o: { prospects?: ProspectVue[]; etapes?: EtapeVue[] } = {}) {
  const ecrits: any[] = [], crees: any[] = [], majs: any[] = [];
  const deps: DepsProspection = {
    projets: async () => [{ id: 7, nom: "Agence JMD" }],
    campagnes: async () => [{ id: 9, nom: "Offre JMD Angleterre", statut: "active", projectId: 7, canal: "both", audience: "froid", marche: "GB", langue: "en", offre: "IN SCENA", angle: null, consignes: null }],
    etapes: async () => o.etapes ?? ETAPES,
    prospects: async () => o.prospects ?? [],
    consignesGlobales: async () => "Jamais de tiret long.",
    creerCampagne: vi.fn(async () => ({ id: 12 })),
    ecrireEtapes: vi.fn(async () => {}),
    creerProspect: vi.fn(async (p) => { crees.push(p); return { id: 500 + crees.length }; }),
    majProspect: vi.fn(async (_u, id, p) => { majs.push({ id, ...p }); }),
    ecrireMessage: vi.fn(async (m) => { ecrits.push(m); }),
    nomStructure: async () => "Agence JMD",
    synchroValidation: vi.fn(async () => {}),
    majCampagne: vi.fn(async () => {}),
    remplacerEtapes: vi.fn(async () => {}),
    perimerMessages: vi.fn(async () => 3),
  };
  return { deps, ecrits, crees, majs };
}

const INVITATION = "Aspiga a ouvert sa boutique de Marylebone cet automne. Agence JMD conçoit des campagnes de saison pour des marques indépendantes, à Londres.";
const EMAIL = "Bonjour Lucy, Aspiga a ouvert sa boutique de Marylebone cet automne et la saison suivante se prépare déjà. Agence JMD conçoit le concept d'une saison et dirige sa campagne, du tournage aux formats sociaux, pour des marques indépendantes. Nous travaillons depuis Paris, Lyon, Marseille et Londres. Si le sujet de la prochaine campagne est ouvert chez vous, une demi-heure suffit pour voir si cela vous sert. Qui porte l'idée de la campagne chez Aspiga ?";

describe("contexteProspection", () => {
  it("liste projets, campagnes, consignes et règles contrôlées", async () => {
    const { deps } = fausses();
    const t = await contexteProspection(deps, "u", {});
    expect(t).toContain("7 · Agence JMD");
    expect(t).toContain("#9 · Offre JMD Angleterre");
    expect(t).toContain("Jamais de tiret long.");
    expect(t).toContain("300 caractères");
    expect(t).toContain("la langue du prospect, pas celle de la campagne");
  });
  it("détaille une campagne, ou dit qu'elle est introuvable", async () => {
    const { deps } = fausses({ prospects: [{ id: 1, nom: "Lucy M", entreprise: "Aspiga", linkedin: null, email: null, campagneId: 9, etape: "messages_ready", valide: true, enSequence: false }] });
    const t = await contexteProspection(deps, "u", { campagneId: 9 });
    expect(t).toContain("étape 2 · email · email_ouverture");
    expect(t).toContain("#1 Lucy M · Aspiga · validé");
    expect(await contexteProspection(deps, "u", { campagneId: 99 })).toContain("introuvable");
  });
});

describe("creerCampagne", () => {
  const base = { nom: "Nouvelle", projetId: 7, offre: "IN SITU", canal: "both" as const, marche: "gb", etapes: [
    { canal: "linkedin" as const, role: "invitation" as const, delaiJours: 0, intention: "se présenter" },
    { canal: "email" as const, role: "email_ouverture" as const, delaiJours: 7, condition: "if_invite_not_accepted" as const, intention: "relancer par e-mail", objet: "Votre saison" },
  ] };
  it("crée la campagne et sa séquence", async () => {
    const { deps } = fausses();
    const r = await creerCampagne(deps, "u", base);
    expect(r.ok).toBe(true);
    expect(r.message).toContain("#12");
    expect(deps.creerCampagne).toHaveBeenCalledWith("u", expect.objectContaining({ nom: "Nouvelle", projectId: 7, marche: "GB", audience: "froid" }));
    expect(deps.ecrireEtapes).toHaveBeenCalledWith(12, "u", [
      expect.objectContaining({ stepOrder: 1, channel: "linkedin", role: "invitation", condition: "always", subjectTemplate: null }),
      expect.objectContaining({ stepOrder: 2, channel: "email", delayDays: 7, subjectTemplate: "Votre saison" }),
    ]);
  });
  it("refuse sans rien créer : nom en double, projet inconnu, invitation par e-mail, canal hors campagne, marché invalide", async () => {
    for (const a of [
      { ...base, nom: "offre jmd angleterre" },
      { ...base, projetId: 3 },
      { ...base, etapes: [{ canal: "email" as const, role: "invitation" as const, delaiJours: 0, intention: "x" }] },
      { ...base, canal: "linkedin" as const },
      { ...base, marche: "GBR" },
      { ...base, etapes: [] },
    ]) {
      const { deps } = fausses();
      const r = await creerCampagne(deps, "u", a as any);
      expect(r.ok).toBe(false);
      expect(r.message).toContain("Rien n'a été créé");
      expect(deps.creerCampagne).not.toHaveBeenCalled();
    }
  });
});

describe("ajouterProspects", () => {
  // Textes de test en français : `langue` le dit, sinon Naya attendrait de l'anglais (pays GB).
  const lucy = { nom: "Lucy Macnamara", entreprise: "Aspiga", linkedin: "https://www.linkedin.com/in/lucy-m/", pays: "gb", langue: "fr" as const, sources: ["https://www.aspiga.com/blogs/news"], messages: [
    { etape: 1, texte: INVITATION }, { etape: 2, texte: EMAIL },
  ] };
  it("ajoute le prospect et range les messages contrôlés, sans le valider", async () => {
    const { deps, crees, ecrits } = fausses();
    const r = await ajouterProspects(deps, "u", { campagneId: 9, prospects: [lucy] });
    expect(r.ok).toBe(true);
    expect(crees[0]).toMatchObject({ campagneId: 9, projectId: 7, pays: "GB", complet: true, nom: "Lucy Macnamara" });
    expect(crees[0].notes).toContain("Sources : https://www.aspiga.com/blogs/news");
    expect(ecrits.map((m) => m.stepId)).toEqual([101, 102]);
    expect(ecrits[1].subject).toBe("Votre prochaine saison");
    expect(r.message).toContain("rien ne part avant");
    expect(deps.synchroValidation).toHaveBeenCalledWith("u", 9);
  });
  it("un message dans une autre langue que celle du prospect est refusé, et la langue est dite", async () => {
    const { deps, crees, ecrits } = fausses();
    const r = await ajouterProspects(deps, "u", { campagneId: 9, prospects: [{ ...lucy, langue: undefined }] });
    expect(ecrits).toHaveLength(0);
    expect(crees[0].langue).toBeNull();
    expect(r.message).toContain("entièrement en anglais");
    expect(r.message).toContain("on lui écrit en anglais (son pays : GB)");
  });
  it("la langue donnée par Claude est gardée ; à la mise à jour, celle déjà choisie tient", async () => {
    const f = fausses();
    const r = await ajouterProspects(f.deps, "u", { campagneId: 9, prospects: [lucy] });
    expect(f.crees[0].langue).toBe("fr");
    expect(r.message).toContain("on lui écrit en français (langue choisie)");
    const vu: ProspectVue = { id: 40, nom: "Lucy", entreprise: "Aspiga", linkedin: "https://linkedin.com/in/lucy-m", email: null, campagneId: 9, etape: "identified", valide: false, enSequence: false, profil: { langueMessages: "fr" } };
    const g = fausses({ prospects: [vu] });
    await ajouterProspects(g.deps, "u", { campagneId: 9, prospects: [{ ...lucy, langue: undefined }] });
    expect(g.ecrits).toHaveLength(2);
  });
  it("renvoie un message défectueux à corriger sans le ranger ; le reste est rangé", async () => {
    const { deps, crees, ecrits } = fausses();
    const long = { ...lucy, messages: [{ etape: 1, texte: `${INVITATION} ${"x".repeat(250)}` }, { etape: 2, texte: EMAIL }] };
    const r = await ajouterProspects(deps, "u", { campagneId: 9, prospects: [long] });
    expect(r.message).toContain("À CORRIGER");
    expect(r.message).toMatch(/caractères/);
    expect(ecrits.map((m) => m.stepId)).toEqual([102]);
    expect(crees[0].complet).toBe(false);
  });
  it("met à jour un prospect déjà ajouté à cette campagne ; ne touche jamais un validé ni un autre campagne", async () => {
    const vu = (o: Partial<ProspectVue>): ProspectVue => ({ id: 40, nom: "Lucy", entreprise: "Aspiga", linkedin: "https://linkedin.com/in/lucy-m", email: null, campagneId: 9, etape: "identified", valide: false, enSequence: false, ...o });
    let f = fausses({ prospects: [vu({})] });
    let r = await ajouterProspects(f.deps, "u", { campagneId: 9, prospects: [lucy] });
    expect(f.crees).toHaveLength(0);
    expect(f.majs[0].id).toBe(40);
    expect(f.ecrits).toHaveLength(2);
    expect(r.message).toContain("mis à jour");

    f = fausses({ prospects: [vu({ valide: true })] });
    r = await ajouterProspects(f.deps, "u", { campagneId: 9, prospects: [lucy] });
    expect(f.ecrits).toHaveLength(0);
    expect(r.message).toContain("déjà validé");

    f = fausses({ prospects: [vu({ campagneId: 3 })] });
    r = await ajouterProspects(f.deps, "u", { campagneId: 9, prospects: [lucy] });
    expect(f.crees).toHaveLength(0);
    expect(r.message).toContain("autre campagne");
  });
  it("ignore un prospect sans contact valide, un doublon dans le même appel, et refuse une campagne inconnue", async () => {
    const { deps, crees } = fausses();
    const r = await ajouterProspects(deps, "u", { campagneId: 9, prospects: [
      { nom: "Sans contact" }, { nom: "Mauvais lien", linkedin: "https://linkedin.com/company/aspiga" },
      { nom: "Ben", email: "ben@universalworks.com" }, { nom: "Ben bis", email: "BEN@universalworks.com" },
    ] });
    expect(crees.map((c) => c.nom)).toEqual(["Ben"]);
    expect(r.message).toContain("Sans contact : ignoré");
    expect(r.message).toContain("Mauvais lien : ignoré");
    expect((await ajouterProspects(deps, "u", { campagneId: 99, prospects: [lucy] })).ok).toBe(false);
  });
});

describe("modifierCampagne", () => {
  const SEQ = [
    { canal: "linkedin" as const, role: "invitation" as const, delaiJours: 0, intention: "invitation" },
    { canal: "email" as const, role: "email_ouverture" as const, delaiJours: 7, condition: "if_invite_not_accepted" as const, intention: "e-mail", objet: "Votre prochaine saison" },
  ];
  it("ne change que les champs fournis et réécrit les messages de Naya si les consignes changent", async () => {
    const { deps } = fausses();
    const r = await modifierCampagne(deps, "u", { campagneId: 9, offre: "IN LINEA", consignes: "Jamais le voyage.", statut: "paused" });
    expect(r.ok).toBe(true);
    expect(deps.majCampagne).toHaveBeenCalledWith("u", 9, { offre: "IN LINEA", consignes: "Jamais le voyage.", statut: "paused" });
    expect(deps.perimerMessages).toHaveBeenCalledWith(9, { garderEdites: true });
    expect(deps.remplacerEtapes).not.toHaveBeenCalled();
    expect(r.message).toContain("mise en pause");
  });
  it("rien à changer : aucune écriture", async () => {
    const { deps } = fausses();
    const r = await modifierCampagne(deps, "u", { campagneId: 9, offre: "IN SCENA", marche: "gb", etapes: SEQ });
    expect(r.message).toContain("rien à changer");
    expect(deps.majCampagne).not.toHaveBeenCalled();
    expect(deps.remplacerEtapes).not.toHaveBeenCalled();
  });
  it("remplace la séquence en gardant les messages des étapes inchangées", async () => {
    const { deps } = fausses();
    const r = await modifierCampagne(deps, "u", { campagneId: 9, etapes: [SEQ[0], { ...SEQ[1], intention: "autre angle" }, { canal: "linkedin", role: "relance", delaiJours: 5, intention: "relancer" }] });
    expect(r.ok).toBe(true);
    const [, , nouvelles, garder] = (deps.remplacerEtapes as any).mock.calls[0];
    expect(nouvelles).toHaveLength(3);
    expect(garder).toEqual([{ ancienId: 101, ordre: 1 }]);
    expect(deps.perimerMessages).not.toHaveBeenCalled();
  });
  it("refuse sans rien écrire : campagne inconnue, nom pris, offre vidée, canal incompatible, projet changé en pleine séquence", async () => {
    const enSeq: ProspectVue = { id: 1, nom: "Lucy", entreprise: null, linkedin: null, email: null, campagneId: 9, etape: null, valide: true, enSequence: true };
    for (const [a, o] of [
      [{ campagneId: 99, offre: "x" }, {}],
      [{ campagneId: 9, nom: "Offre JMD Angleterre ", offre: "x" }, { autre: true }],
      [{ campagneId: 9, offre: "  " }, {}],
      [{ campagneId: 9, canal: "email" }, {}],
      [{ campagneId: 9, projetId: null }, { prospects: [enSeq] }],
    ] as any[]) {
      const { deps } = fausses(o);
      if (o.autre) deps.campagnes = async () => [
        { id: 9, nom: "Autre", statut: "active", projectId: 7, canal: "both", audience: "froid", marche: "GB", langue: "en", offre: "IN SCENA", angle: null, consignes: null },
        { id: 10, nom: "Offre JMD Angleterre", statut: "active", projectId: 7, canal: "both", audience: "froid", marche: "GB", langue: "en", offre: "x", angle: null, consignes: null },
      ];
      const r = await modifierCampagne(deps, "u", a);
      expect(r.ok, JSON.stringify(a)).toBe(false);
      expect(r.message).toContain("Rien n'a été modifié");
      expect(deps.majCampagne).not.toHaveBeenCalled();
      expect(deps.remplacerEtapes).not.toHaveBeenCalled();
    }
  });
  it("changer de projet hors séquence périme tous les messages", async () => {
    const { deps } = fausses();
    const r = await modifierCampagne(deps, "u", { campagneId: 9, projetId: null });
    expect(r.ok).toBe(true);
    expect(deps.majCampagne).toHaveBeenCalledWith("u", 9, { projectId: null });
    expect(deps.perimerMessages).toHaveBeenCalledWith(9, { garderEdites: false });
  });
});
