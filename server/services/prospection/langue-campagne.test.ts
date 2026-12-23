// La langue réglée sur une campagne de prospection pilote le brief et la relecture (21 déc. 2026 :
// une campagne en anglais pour des marques britanniques recevait des briefs « fr » et des messages
// en français). Claude, la recherche d'actualité et le journal d'usage sont mockés : aucun appel réel.
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../claude", async (io) => ({ ...(await io<any>()), callClaudeWithContext: vi.fn() }));
vi.mock("../serp", () => ({ serpConfigured: vi.fn(() => true), serpSearch: vi.fn(async () => []) }));
vi.mock("../prospection-access", () => ({ logProspectionUsage: vi.fn(async () => {}) }));

import * as claude from "../claude";
import * as serp from "../serp";
import { genererBrief } from "./brief";
import { relire } from "./relecture";
import { exceptionDeLangue } from "@shared/language";

const AUJ = new Date().toISOString().slice(0, 10);
const REPONSE_FR = JSON.stringify({
  declencheur: { fait: "Viva La Gentil expose à Who's Next en janvier", source: "actualite", date: AUJ },
  preuveId: null, raison: "Premier salon français.", proposition: { type: "idee", contenu: "une idée" },
  angles: ["le salon", "une idée", "clore"], langue: "fr", registre: "vous",
});
const LEAD = { id: 268, name: "Hamideh Amiri", role: "Founder", company: "Viva La Gentil" };
const args = (campaign: any) => ({ lead: LEAD, campaign, projectId: 15, enrichText: "", audit: {}, preuves: [], nbTouches: 3 });

describe("genererBrief — langue de la campagne", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (claude.callClaudeWithContext as any).mockResolvedValue(REPONSE_FR);
  });

  it("une campagne en anglais donne un brief en anglais, même si le modèle répond « fr »", async () => {
    const b = await genererBrief("u1", args({ id: 15, name: "January trade shows (UK brands)", langue: "en", marche: "GB" }));
    expect(b.langue).toBe("en");
    const prompt = (claude.callClaudeWithContext as any).mock.calls[0][0].userMessage as string;
    expect(prompt).not.toContain("Langue : celle du prospect");
  });

  it("l'actualité de l'entreprise est cherchée dans la langue et le pays de la campagne", async () => {
    await genererBrief("u1", args({ id: 15, name: "January trade shows (UK brands)", langue: "en", marche: "GB" }));
    expect(serp.serpSearch).toHaveBeenCalledWith('"Viva La Gentil"', "u1", expect.objectContaining({ langue: "en", pays: "gb" }));
  });

  it("la langue du prospect passe avant celle de la campagne", async () => {
    const a = args({ id: 14, name: "Nouveaux directeurs marketing", langue: "fr", marche: "FR" });
    const b = await genererBrief("u1", { ...a, lead: { ...LEAD, enrichedProfile: { linkedin: { raw: { country_code: "GB" } } } } });
    expect(b.langue).toBe("en");
    expect((claude.callClaudeWithContext as any).mock.calls[0][0].userMessage).toContain('Langue : "en"');
    // L'entreprise, elle, est sur le marché de la campagne : son actualité s'y cherche.
    expect(serp.serpSearch).toHaveBeenCalledWith('"Viva La Gentil"', "u1", expect.objectContaining({ langue: "fr", pays: "fr" }));
  });

  it("une campagne sans langue garde le choix du modèle et la recherche en français", async () => {
    const b = await genererBrief("u1", args({ id: 3, name: "Lyon" }));
    expect(b.langue).toBe("fr");
    expect(serp.serpSearch).toHaveBeenCalledWith('"Viva La Gentil"', "u1", expect.objectContaining({ langue: "fr" }));
  });
});

describe("relire — langue du message", () => {
  const BRIEF = { declencheur: { fait: "x", source: "note" }, preuveId: null, raison: "r", proposition: { type: "idee", contenu: "c" }, angles: ["a"], langue: "en", registre: "vous", genereLe: "", edite: false } as any;

  beforeEach(() => {
    vi.clearAllMocks();
    (claude.callClaudeWithContext as any).mockResolvedValue('{"ok":true,"defauts":[]}');
  });

  it("un message en anglais est relu comme un message en anglais", async () => {
    await relire({ userId: "u1", projectId: 15, role: "invitation", body: "Hello Joe", brief: BRIEF, premiereTouche: true, langue: "en" });
    expect((claude.callClaudeWithContext as any).mock.calls[0][0].additionalSystemContext).toBe(exceptionDeLangue("en"));
  });

  it("sans langue imposée, aucune exception", async () => {
    await relire({ userId: "u1", projectId: 15, role: "invitation", body: "Bonjour Joe", brief: BRIEF, premiereTouche: true });
    expect((claude.callClaudeWithContext as any).mock.calls[0][0].additionalSystemContext).toBeUndefined();
  });
});
