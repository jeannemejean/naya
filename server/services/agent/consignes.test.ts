// Tests des consignes de l'agent (fonctions PURES). buildNayaContext est mocké : aucun accès
// à la base.
import { describe, it, expect, vi } from "vitest";

vi.mock("../naya-context", () => ({ buildNayaContext: vi.fn(async () => "") }));

const { REGLES_AGENT, blocSession, tachesDuJourPropres, evenementsPropres } = await import("./consignes");

const session = { maintenant: new Date("2026-11-02T10:00:00Z"), fuseau: "Europe/Paris", plateforme: "web" };

describe("REGLES_AGENT — marque-sujet", () => {
  it("ne demande jamais la marque pour son rythme, son énergie, ses habitudes, sa façon de travailler", () => {
    expect(REGLES_AGENT).toMatch(/rythme/);
    expect(REGLES_AGENT).toMatch(/énergie/);
    expect(REGLES_AGENT).toMatch(/habitudes/);
    expect(REGLES_AGENT).toMatch(/NE DEMANDE JAMAIS/);
  });
  it("garde la règle complète pour l'identité, le positionnement, l'offre, la voix", () => {
    for (const mot of ["IDENTITÉ", "POSITIONNEMENT", "OFFRE", "VOIX"]) expect(REGLES_AGENT).toContain(mot);
    expect(REGLES_AGENT).toMatch(/ne redemande pas/i);
    expect(REGLES_AGENT).toMatch(/Ne devine jamais/i);
  });
});

describe("REGLES_AGENT — pas de jargon interne", () => {
  it("interdit de parler d'outils, de fonctions, de codes d'erreur à l'utilisatrice", () => {
    expect(REGLES_AGENT).toMatch(/Jamais de jargon interne/);
    for (const mot of ["outils", "fonctions", "codes d'erreur", "mécanique interne"]) expect(REGLES_AGENT).toContain(mot);
    expect(REGLES_AGENT).toMatch(/mots simples/);
  });
});

describe("blocSession — gestes annulés", () => {
  it("liste les gestes annulés avec l'heure et la règle « annulé n'est pas un échec »", () => {
    const b = blocSession({ ...session, gestesAnnules: [{ resume: "Tâche « Rappeler Camille Fictive »", annuleeAt: new Date("2026-11-02T08:30:00Z") }] });
    expect(b).toContain("Gestes annulés récemment (24 h)");
    expect(b).toContain("Tâche « Rappeler Camille Fictive » (annulé par l'utilisatrice à 09:30)");
    expect(b).toMatch(/n'est pas un échec/);
  });
  it("pas de bloc quand rien n'est annulé", () => {
    expect(blocSession({ ...session, gestesAnnules: [] })).not.toContain("Gestes annulés");
  });
});

describe("listes envoyées par le client : formes vérifiées", () => {
  it("tachesDuJourPropres ne garde que des objets avec un titre texte", () => {
    const brut = [null, 3, "x", [], { title: 4 }, { title: "Appeler Léa", completed: true, scheduledTime: "09:00" }, { title: "B", completed: "oui", scheduledTime: 12 }];
    expect(tachesDuJourPropres(brut)).toEqual([
      { title: "Appeler Léa", completed: true, scheduledTime: "09:00" },
      { title: "B", completed: false, scheduledTime: null },
    ]);
    expect(tachesDuJourPropres({ title: "pas une liste" })).toBeUndefined();
    expect(tachesDuJourPropres(undefined)).toBeUndefined();
  });

  it("evenementsPropres exige titre et date en texte", () => {
    const brut = [null, { title: "RDV" }, { title: "Salon", date: "2026-11-04", time: "10:00" }, { title: "X", date: "2026-11-05", time: 9 }];
    expect(evenementsPropres(brut)).toEqual([
      { title: "Salon", date: "2026-11-04", time: "10:00" },
      { title: "X", date: "2026-11-05" },
    ]);
  });

  it("blocSession ne plante pas sur des éléments nuls", () => {
    const s = blocSession({ ...session, tachesDuJour: [null, { title: "A" }] as any, evenementsAVenir: [undefined, { title: "E", date: "2026-11-04" }] as any });
    expect(s).toContain("- [à faire] A");
    expect(s).toContain("- E le 2026-11-04");
  });
});

describe("REGLES_AGENT — contenu et campagnes", () => {
  it("raisonne en campagnes et nomme les trois propositions", () => {
    expect(REGLES_AGENT).toMatch(/raisonne d'abord en campagnes/);
    expect(REGLES_AGENT).toMatch(/au plus trois questions/);
    for (const o of ["supprimer_posts", "repenser_campagne", "retenir_rythme"]) expect(REGLES_AGENT).toContain(o);
  });
});

describe("blocSession — demande arrivée par le connecteur", () => {
  it("dit que c'est sa demande à elle, à traiter comme dans l'app", () => {
    const b = blocSession({ ...session, viaConnecteur: "Claude" });
    expect(b).toContain("depuis Claude, par le connecteur Naya qu'elle a branché elle-même");
    expect(b).toContain("naya_creer_campagne_prospection");
    expect(b).toMatch(/exactement comme un message écrit dans l'app/);
  });
  it("rien sans le connecteur", () => {
    expect(blocSession(session)).not.toContain("Canal :");
  });
});

describe("REGLES_AGENT — posts hors de Naya", () => {
  it("dit que les Reels d'essai de news ne comptent pas et que les posts de Jeanne comptent", () => {
    expect(REGLES_AGENT).toContain("Reels d'essai de news (#ReadingRoom) ne comptent pas");
    expect(REGLES_AGENT).toMatch(/qu'elle écrit elle-même et programme ailleurs comptent comme de vrais posts/);
  });
});

describe("blocSession — listes coupées", () => {
  const taches = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `T${i + 1}`, completed: false }));
  it("montre toute une journée ordinaire (avant : 5 tâches, sans dire qu'il y en avait d'autres)", () => {
    const b = blocSession({ ...session, tachesDuJour: taches(9) });
    expect(b).toContain("- [à faire] T9");
    expect(b).not.toMatch(/autre/);
  });
  it("au-delà, dit combien manquent et où les lire", () => {
    const b = blocSession({ ...session, tachesDuJour: taches(33) });
    expect(b).not.toContain("T31");
    expect(b).toContain("(et 3 autres, non listées ici : consulter_planning les donne)");
  });
  it("les tâches à venir aussi", () => {
    const b = blocSession({ ...session, tachesAVenir: Array.from({ length: 12 }, (_, i) => ({ title: `V${i}`, date: "2026-11-03", taskId: i + 1 })) });
    expect(b).toContain("(et 2 autres, non listées ici : consulter_planning les donne)");
  });
});
