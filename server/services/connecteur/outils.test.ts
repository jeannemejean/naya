import { describe, expect, it } from "vitest";
import { ajouterContenus, ajouterReels, contexte, listerReels, proposerRegles, rangerReel, type DepsOutils, type ReelVue } from "./outils";

const T0 = new Date("2026-12-09T12:00:00Z");

function faux(reels: (ReelVue & { postFormat?: string })[] = []) {
  const ecrits: any[] = [], echanges: any[] = [], crees: any[] = [], proposees: any[] = [], lus: number[] = [], contenus: any[] = [];
  const deps: DepsOutils = {
    async projetPerso() { return { id: 7, nom: "Jeanne" }; },
    async projets() { return [{ id: 7, nom: "Jeanne" }, { id: 12, nom: "Agence JMD" }]; },
    async regles() { return [{ texte: "Jamais de ton corporate", sens: "eviter" }, { texte: "Des marques nommées", sens: "suivre" }]; },
    async reels(_u, projectId) { lus.push(projectId); return reels; },
    async reel(_u, id) { return reels.find((r) => r.id === id) ?? null; },
    async echangesRecents() { return [{ corrections: ["trop magazine", "plus de marques"], refus: ["l'accroche question"] }]; },
    async ecrireScript(_u, id, s) { ecrits.push({ id, s }); },
    async creerReel(_u, projectId, l) { crees.push({ projectId, ...l }); return { id: 99 + crees.length - 1 }; },
    async creerContenu(_u, projectId, c) { contenus.push({ projectId, ...c }); return { id: 99 + contenus.length - 1 }; },
    async ajouterEchange(l) { echanges.push(l); },
    async proposerRegle(_u, a) { proposees.push(a); return a.texte.includes("doublon") ? { erreur: "deja_retenue" } : { ok: true }; },
  };
  return { deps, ecrits, echanges, crees, proposees, lus, contenus };
}

const reel = (o: Partial<ReelVue & { postFormat: string }> = {}): ReelVue & { postFormat: string } => ({
  id: 1, titre: "Le luxe silencieux", jour: "2026-12-12", script: null, consigne: "Angle : la fin du logo", legende: "", publie: false, postFormat: "reel", ...o,
});

describe("connecteur — outils", () => {
  it("le contexte donne règles, corrections récentes, Reels à tourner et derniers scripts", async () => {
    const f = faux([reel(), reel({ id: 2, titre: "Ancien", jour: "2026-12-01", script: "Script validé de l'ancien", publie: true })]);
    const t = await contexte(f.deps, "u1", {}, T0);
    expect(t).toContain("Jamais de ton corporate");
    expect(t).toContain("à éviter");
    expect(t).toContain("trop magazine");
    expect(t).toContain("l'accroche question");
    expect(t).toMatch(/#1 .*Le luxe silencieux/);
    expect(t).toContain("Script validé de l'ancien");
  });

  it("le contexte d'un Reel précis montre sa carte, et un Reel inconnu le dit", async () => {
    const f = faux([reel({ script: "Mon script" })]);
    const t = await contexte(f.deps, "u1", { reelId: 1 }, T0);
    expect(t).toContain("Angle : la fin du logo");
    expect(t).toContain("Mon script");
    expect(await contexte(f.deps, "u1", { reelId: 5 }, T0)).toContain("introuvable");
  });

  it("la liste des Reels donne id, jour, titre et s'ils ont un script", async () => {
    const f = faux([reel(), reel({ id: 2, titre: "Deux", script: "x" })]);
    const t = await listerReels(f.deps, "u1", T0);
    expect(t).toContain("#1 · 2026-12-12 · Le luxe silencieux · sans script");
    expect(t).toContain("#2 · 2026-12-12 · Deux · script rangé");
  });

  it("ranger : écrit le script final et garde le déroulé", async () => {
    const f = faux([reel()]);
    const r = await rangerReel(f.deps, "u1", { reelId: 1, script: "  Script final  ", source: "claude", corrections: ["trop long", ""], refus: ["la chute"], demande: "Un Reel sur le luxe", genre: "reel" }, T0);
    expect(r.ok).toBe(true);
    expect(f.ecrits).toEqual([{ id: 1, s: "Script final" }]);
    expect(f.echanges[0]).toMatchObject({ userId: "u1", contentId: 1, source: "claude", script: "Script final", corrections: ["trop long"], refus: ["la chute"], demande: "Un Reel sur le luxe", genre: "reel" });
  });

  it("ranger : un script différent déjà présent n'est remplacé qu'avec remplacer", async () => {
    const f = faux([reel({ script: "Ancien script" })]);
    const r = await rangerReel(f.deps, "u1", { reelId: 1, script: "Nouveau", source: "chatgpt" }, T0);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("remplacer");
    expect(f.ecrits).toHaveLength(0);
    expect((await rangerReel(f.deps, "u1", { reelId: 1, script: "Nouveau", source: "chatgpt", remplacer: true }, T0)).ok).toBe(true);
    // Le même script : rien à confirmer.
    const g = faux([reel({ script: "Pareil" })]);
    expect((await rangerReel(g.deps, "u1", { reelId: 1, script: "Pareil", source: "codex" }, T0)).ok).toBe(true);
  });

  it("ranger : crée la carte quand il n'y en a pas, au jour donné", async () => {
    const f = faux();
    const r = await rangerReel(f.deps, "u1", { nouveauReel: { jour: "2026-12-15", titre: "News : la fusion" }, script: "S", source: "claude_code", genre: "news" }, T0);
    expect(r.ok).toBe(true);
    expect(f.crees[0]).toMatchObject({ projectId: 7, titre: "News : la fusion", jour: "2026-12-15", script: "S" });
    expect(f.echanges[0]).toMatchObject({ contentId: 99, genre: "news" });
  });

  it("ranger : refuse ce qui ne va pas, sans rien écrire", async () => {
    const f = faux([reel(), reel({ id: 3, postFormat: "carousel" })]);
    const cas = [
      { script: "S", source: "claude" },
      { reelId: 1, nouveauReel: { jour: "2026-12-15", titre: "x" }, script: "S", source: "claude" },
      { reelId: 1, script: "   ", source: "claude" },
      { reelId: 1, script: "x".repeat(20001), source: "claude" },
      { reelId: 8, script: "S", source: "claude" },
      { reelId: 3, script: "S", source: "claude" },
      { nouveauReel: { jour: "15/12", titre: "x" }, script: "S", source: "claude" },
      { nouveauReel: { jour: "2026-12-15", titre: " " }, script: "S", source: "claude" },
      { nouveauReel: { jour: "2026-02-31", titre: "x" }, script: "S", source: "claude" },
    ];
    for (const a of cas) expect((await rangerReel(f.deps, "u1", a as any, T0)).ok).toBe(false);
    expect(f.ecrits).toHaveLength(0);
    expect(f.crees).toHaveLength(0);
    expect(f.echanges).toHaveLength(0);
  });

  it("la liste des Reels d'un autre projet, nommé", async () => {
    const f = faux([reel()]);
    expect(await listerReels(f.deps, "u1", T0, "agence jmd")).toContain("#1 · 2026-12-12 · Le luxe silencieux");
    expect(f.lus).toEqual([12]);
    expect(await listerReels(f.deps, "u1", T0, "Boulangerie")).toContain("introuvable");
  });

  it("ajouter : crée les cartes Reel dans l'atelier du projet nommé, sans rien programmer", async () => {
    const f = faux();
    const r = await ajouterReels(f.deps, "u1", { projet: "Agence JMD", reels: [
      { titre: "Le luxe silencieux", jour: "2026-12-15" },
      { titre: "La fin du logo", jour: "2026-12-16", script: "Mon script" },
    ] }, T0);
    expect(r.ok).toBe(true);
    expect(f.crees).toEqual([
      { projectId: 12, titre: "Le luxe silencieux", jour: "2026-12-15", script: null },
      { projectId: 12, titre: "La fin du logo", jour: "2026-12-16", script: "Mon script" },
    ]);
    expect(r.message).toContain("2 Reels ajoutés à l'atelier du projet « Agence JMD »");
    expect(r.message).toContain("#99 · 2026-12-15 · Le luxe silencieux");
    expect(r.message).toContain("#100 · 2026-12-16 · La fin du logo");
    expect(r.message).toContain("Rien n'est programmé ni publié");
  });

  it("ajouter : un projet introuvable ou un Reel qui ne va pas, et rien n'est créé", async () => {
    const f = faux();
    const cas = [
      { projet: "Boulangerie", reels: [{ titre: "x", jour: "2026-12-15" }] },
      { projet: "Agence JMD", reels: [{ titre: "x", jour: "2026-12-15" }, { titre: "y", jour: "2026-12-01" }] },
      { projet: "Agence JMD", reels: [] },
    ];
    for (const a of cas) expect((await ajouterReels(f.deps, "u1", a as any, T0)).ok).toBe(false);
    expect(f.crees).toHaveLength(0);
  });

  it("ajouter des contenus : chaque format à son jour et son heure, texte en place, rien de programmé", async () => {
    const f = faux();
    const r = await ajouterContenus(f.deps, "u1", { projet: "Agence JMD", contenus: [
      { reseau: "instagram", format: "carousel", jour: "2026-12-15", titre: "5 erreurs", texte: "Légende" },
      { reseau: "linkedin", format: "text", jour: "2026-12-16", heure: "08:30", titre: "Bilan", texte: "Mon bilan" },
      { reseau: "instagram", format: "story", jour: "2026-12-17", titre: "Coulisses" },
    ] }, T0);
    expect(r.ok).toBe(true);
    expect(f.contenus.map((c) => [c.projectId, c.reseau, c.format, c.jour, c.heure, c.texte])).toEqual([
      [12, "instagram", "carousel", "2026-12-15", "10:00", "Légende"],
      [12, "linkedin", "text", "2026-12-16", "08:30", "Mon bilan"],
      [12, "instagram", "story", "2026-12-17", "10:00", null],
    ]);
    expect(r.message).toBe([
      "3 contenus ajoutés à l'atelier du projet « Agence JMD » :",
      "- #99 · 2026-12-15 10:00 · carrousel Instagram · 5 erreurs · texte en place",
      "- #100 · 2026-12-16 08:30 · post texte LinkedIn · Bilan · texte en place",
      "- #101 · 2026-12-17 10:00 · story Instagram · Coulisses · à écrire",
      "Rien n'est programmé ni publié : chaque carte attend qu'elle la valide dans l'atelier, où elle ajoute aussi les visuels.",
    ].join("\n"));
    expect(f.crees).toHaveLength(0);
  });

  it("ajouter des contenus : un seul qui ne va pas, ou un projet introuvable, et rien n'est créé", async () => {
    const f = faux();
    const bon = { reseau: "instagram", format: "feed_image", jour: "2026-12-15", titre: "Bon" };
    const story = { reseau: "linkedin", format: "story", jour: "2026-12-15", titre: "Story" };
    const r = await ajouterContenus(f.deps, "u1", { projet: "Agence JMD", contenus: [bon, story] }, T0);
    expect(r).toEqual({ ok: false, message: "Contenu 2 : pas de story sur linkedin. Formats possibles : text, feed_image, carousel, document, feed_video, poll. Rien n'a été ajouté." });
    expect((await ajouterContenus(f.deps, "u1", { projet: "Boulangerie", contenus: [bon] }, T0)).message)
      .toBe("Projet « Boulangerie » introuvable. Ses projets : Jeanne, Agence JMD. Rien n'a été ajouté.");
    expect((await ajouterContenus(f.deps, "u1", { projet: " ", contenus: [bon] }, T0)).message)
      .toBe("Dis dans quel projet ajouter les contenus. Ses projets : Jeanne, Agence JMD. Rien n'a été ajouté.");
    expect((await ajouterContenus(f.deps, "u1", { projet: "Agence JMD", contenus: [] }, T0)).ok).toBe(false);
    expect(f.contenus).toHaveLength(0);
  });

  it("ajouter des contenus : un seul se dit au singulier", async () => {
    const f = faux();
    const r = await ajouterContenus(f.deps, "u1", { projet: "Jeanne", contenus: [{ format: "article", jour: "2026-12-18", titre: "Essai", texte: "Corps" }] }, T0);
    expect(r.message).toContain("1 contenu ajouté à l'atelier du projet « Jeanne » :\n- #99 · 2026-12-18 10:00 · article Substack · Essai · texte en place");
  });

  it("proposer des règles : au plus 5, chacune en attente de l'accord de Jeanne dans Naya", async () => {
    const f = faux();
    const t = await proposerRegles(f.deps, "u1", { regles: [
      { texte: "Pas de question en accroche", sens: "eviter" },
      { texte: "doublon", sens: "suivre", toutesMarques: true },
    ] });
    expect(f.proposees).toEqual([
      { projetId: 7, texte: "Pas de question en accroche", sens: "eviter", source: "conversation" },
      { projetId: null, texte: "doublon", sens: "suivre", source: "conversation" },
    ]);
    expect(t).toContain("1 règle proposée");
    expect(t).toContain("Ce que Naya a retenu");
    expect(t).toContain("deja_retenue");
    const g = faux();
    await proposerRegles(g.deps, "u1", { regles: Array.from({ length: 8 }, (_, i) => ({ texte: `r${i}`, sens: "suivre" as const })) });
    expect(g.proposees).toHaveLength(5);
  });
});
