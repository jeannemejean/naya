import { describe, expect, it } from "vitest";
import { confirmerFichier, demanderANaya, envoyerFichier, lienDepot, type DepsTout } from "./tout";

const T0 = new Date("2026-12-09T12:00:00Z");

function faux(o: Partial<DepsTout> = {}) {
  const demandes: any[] = [], livrables: any[] = [], envois: any[] = [];
  const deps: DepsTout = {
    async demander(_u, message, depuis) {
      demandes.push({ message, depuis });
      return { statut: 200, corps: {
        message: "C'est noté.",
        faites: [{ actionId: 4, resume: "Tâche « Nouvelles vidéos de campagne » jeudi", annulableJusqua: "" }],
        propositions: [{ id: 12, resume: "Déplacer 2 tâches", changements: [], expireA: "" }],
        recherches: [],
      } };
    },
    async projets() { return [{ id: 16, nom: "Jeanne Méjean" }, { id: 4, nom: "Agence JMD" }]; },
    async tache(_u, id) { return id === 7 ? { id: 7, titre: "Monter les vidéos", projectId: 4 } : null; },
    async preparerEnvoi(_u, kind, nom, type) { envois.push({ kind, nom, type }); return { uploadUrl: "https://r2.example/put?sig=x", url: `https://media.example/uploads/u1/videos/abc.mp4` }; },
    async objetPresent() { return true; },
    async livrableExiste() { return false; },
    async creerLivrable(l) { livrables.push(l); return { id: 30 }; },
    secret: () => "s3cret",
    base: () => "https://www.hellonaya.app",
    ...o,
  };
  return { deps, demandes, livrables, envois };
}

describe("connecteur — demander à Naya", () => {
  it("transmet la demande à l'assistant de Naya et rend ce qui est fait et ce qui attend son accord", async () => {
    const f = faux();
    const t = await demanderANaya(f.deps, "u1", { message: "  Mets une tâche cette semaine pour de nouvelles vidéos de campagne ", source: "claude" });
    expect(f.demandes[0]).toEqual({ message: "Mets une tâche cette semaine pour de nouvelles vidéos de campagne", depuis: "Claude" });
  });

  it("« oui » part tel quel, sans préfixe : il vaut validation de la proposition en attente", async () => {
    const f = faux();
    await demanderANaya(f.deps, "u1", { message: "oui", source: "claude_code" });
    expect(f.demandes[0]).toEqual({ message: "oui", depuis: "Claude Code" });
  });

  it("(suite) rend ce qui est fait et ce qui attend son accord", async () => {
    const f = faux();
    const t = await demanderANaya(f.deps, "u1", { message: "Mets une tâche", source: "claude" });
    expect(t).toContain("C'est noté.");
    expect(t).toContain("Tâche « Nouvelles vidéos de campagne » jeudi");
    expect(t).toContain("Déplacer 2 tâches");
    expect(t).toMatch(/accord/);
  });

  it("message vide, limite IA atteinte, panne : le dit sans inventer", async () => {
    expect(await demanderANaya(faux().deps, "u1", { message: "  ", source: "claude" })).toMatch(/vide/);
    expect(await demanderANaya(faux({ async demander() { return { statut: 429, corps: {} }; } }).deps, "u1", { message: "x", source: "claude" })).toMatch(/limite/i);
    expect(await demanderANaya(faux({ async demander() { return { statut: 500, corps: {} }; } }).deps, "u1", { message: "x", source: "claude" })).toMatch(/pas pu/);
  });
});

describe("connecteur — fichiers", () => {
  it("le lien de dépôt pointe vers la page Naya, avec la tâche ou le projet et la note", async () => {
    const f = faux();
    const t = await lienDepot(f.deps, "u1", { projet: "agence", note: "Vidéos de campagne finies" });
    expect(t).toContain("https://www.hellonaya.app/deposer?");
    expect(t).toContain("projet=4");
    expect(t).toContain("note=Vid");
    expect(await lienDepot(f.deps, "u1", { tacheId: 7 })).toContain("tache=7");
    expect(await lienDepot(f.deps, "u1", { tacheId: 99 })).toMatch(/introuvable/);
    expect(await lienDepot(f.deps, "u1", { projet: "Garance" })).toMatch(/Agence JMD/);
  });

  it("envoyer puis confirmer : la vidéo est rangée dans le projet de la tâche, avec sa note", async () => {
    const f = faux();
    const t = await envoyerFichier(f.deps, "u1", { nomFichier: "campagne-1.mp4", typeMime: "video/mp4", taille: 50_000_000, tacheId: 7, note: "Version finale" }, T0);
    expect(f.envois[0]).toEqual({ kind: "media", nom: "campagne-1.mp4", type: "video/mp4" });
    expect(t).toContain("https://r2.example/put?sig=x");
    expect(t).toContain("Content-Type: video/mp4");
    const jeton = /jeton : (\S+)/.exec(t)![1];
    const r = await confirmerFichier(f.deps, "u1", { jeton }, new Date(T0.getTime() + 10 * 60_000));
    expect(r).toMatch(/rangé/i);
    expect(f.livrables[0]).toMatchObject({
      userId: "u1", taskId: 7, taskTitle: "Monter les vidéos", projectId: 4, kind: "media",
      url: "https://media.example/uploads/u1/videos/abc.mp4", fileName: "campagne-1.mp4", mimeType: "video/mp4", size: 50_000_000, content: "Version finale",
    });
  });

  it("un PDF est un fichier ; sans tâche ni projet, aucun projet imposé", async () => {
    const f = faux();
    const t = await envoyerFichier(f.deps, "u1", { nomFichier: "brief.pdf", typeMime: "application/pdf", taille: 1000 }, T0);
    expect(f.envois[0].kind).toBe("fichier");
    await confirmerFichier(f.deps, "u1", { jeton: /jeton : (\S+)/.exec(t)![1] }, T0);
    expect(f.livrables[0]).toMatchObject({ kind: "fichier", projectId: null, taskId: null });
  });

  it("refuse les types inconnus, les fichiers trop lourds, sans rien préparer", async () => {
    const f = faux();
    expect(await envoyerFichier(f.deps, "u1", { nomFichier: "a.exe", typeMime: "application/x-msdownload", taille: 10 }, T0)).toMatch(/accepté/);
    expect(await envoyerFichier(f.deps, "u1", { nomFichier: "a.mp4", typeMime: "video/mp4", taille: 300 * 1024 * 1024 }, T0)).toMatch(/lourd/);
    expect(f.envois).toHaveLength(0);
  });

  it("confirmer : jeton d'une autre, falsifié, expiré, fichier pas reçu, déjà rangé → rien n'est créé", async () => {
    const f = faux();
    const t = await envoyerFichier(f.deps, "u1", { nomFichier: "v.mp4", typeMime: "video/mp4", taille: 10 }, T0);
    const jeton = /jeton : (\S+)/.exec(t)![1];
    expect(await confirmerFichier(f.deps, "u2", { jeton }, T0)).toMatch(/invalide/);
    expect(await confirmerFichier(f.deps, "u1", { jeton: jeton.slice(0, -2) + "xx" }, T0)).toMatch(/invalide/);
    expect(await confirmerFichier(f.deps, "u1", { jeton }, new Date(T0.getTime() + 2 * 3600_000))).toMatch(/expiré/);
    expect(await confirmerFichier(faux({ async objetPresent() { return false; } }).deps, "u1", { jeton }, T0)).toMatch(/pas encore reçu/);
    expect(await confirmerFichier(faux({ async livrableExiste() { return true; } }).deps, "u1", { jeton }, T0)).toMatch(/déjà/);
    expect(f.livrables).toHaveLength(0);
  });
});
