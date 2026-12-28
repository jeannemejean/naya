import { describe, it, expect } from "vitest";
import { deciderJoursPosts, estPostManque, promptPosts, type PostManque } from "./posts";

const jourDe = (p: PostManque) => new Date(p.scheduledFor).toISOString().slice(0, 10);
const P = (id: number, jour: string, platform = "instagram"): PostManque => ({ id, title: `Post ${id}`, platform, scheduledFor: `${jour}T09:00:00Z`, campaignId: 7 });

describe("estPostManque", () => {
  it("un brouillon ou un post validé dont le jour est passé, jamais parti", () => {
    expect(estPostManque({ scheduledFor: "2026-10-14T09:00:00Z", contentStatus: "ready" }, "2026-10-14", "2026-10-25")).toBe(true);
    expect(estPostManque({ scheduledFor: "2026-10-22T09:00:00Z", contentStatus: "draft" }, "2026-10-22", "2026-10-25")).toBe(true);
  });
  it("publié, en cours de publication, ou pas encore passé : non", () => {
    expect(estPostManque({ scheduledFor: "2026-10-14T09:00:00Z", publishedAt: new Date() }, "2026-10-14", "2026-10-25")).toBe(false);
    expect(estPostManque({ scheduledFor: "2026-10-14T09:00:00Z", postStatus: "posted" }, "2026-10-14", "2026-10-25")).toBe(false);
    expect(estPostManque({ scheduledFor: "2026-10-14T09:00:00Z", contentStatus: "published" }, "2026-10-14", "2026-10-25")).toBe(false);
    expect(estPostManque({ scheduledFor: "2026-10-27T09:00:00Z" }, "2026-10-27", "2026-10-25")).toBe(false);
  });
});

describe("estPostManque — les posts qui sortent par Metricool", () => {
  // 20 et 27 déc. 2026 : deux carrousels sortis à 20 h, retirés du calendrier à minuit, avant le
  // tour de suivi de 8 h qui les aurait notés publiés.
  it("un post programmé dans Metricool n'est jamais « manqué » : son sort se lit là-bas", () => {
    const p = { scheduledFor: "2026-12-27T19:00:00Z", postStatus: "pending", contentStatus: "ready", origine: "metricool", metricoolRef: "487956139:instagram" };
    expect(estPostManque(p, "2026-12-27", "2026-12-27")).toBe(false);
    expect(estPostManque(p, "2026-12-20", "2026-12-27")).toBe(false);
  });

  it("un post que Naya a confié à Metricool attend une journée de suivi avant d'être jugé", () => {
    const p = { scheduledFor: "2026-12-27T19:00:00Z", postStatus: "pending", contentStatus: "ready", origine: null, metricoolRef: "9:linkedin" };
    expect(estPostManque(p, "2026-12-27", "2026-12-27")).toBe(false);
    expect(estPostManque(p, "2026-12-26", "2026-12-27")).toBe(true); // trois tours sont passés : il n'est pas sorti
  });

  it("refusé par Metricool : manqué tout de suite", () => {
    expect(estPostManque({ scheduledFor: "2026-12-27T19:00:00Z", postStatus: "failed", metricoolRef: "9:linkedin" }, "2026-12-27", "2026-12-27")).toBe(true);
  });
});

describe("deciderJoursPosts — les posts d'un salon", () => {
  const ouvre = (d: string) => { const j = new Date(`${d}T12:00:00Z`).getUTCDay(); return j >= 1 && j <= 5; };
  const o = { cible: "2027-01-14", fin: "2027-01-27", dejaPrevus: [], jourDe, estTravaille: ouvre };
  const annonce = (auPlusTard: string): PostManque => ({ ...P(1, "2027-01-13"), salon: { role: "annonce", auPlusTard } });
  it("une annonce en retard sort avant le salon, jamais après, même si Naya l'a mise plus tard", () => {
    const avis = { posts: [{ id: 1, action: "reprogrammer" as const, jour: "2027-01-18", raison: "Toujours utile." }] };
    for (const sortie of [null, avis]) expect(deciderJoursPosts({ ...o, posts: [annonce("2027-01-15")], sortie })[0]).toMatchObject({ action: "reprogrammer", jour: "2027-01-15" });
    // Un samedi de salon qui commence le dimanche : mieux vaut un samedi que jamais.
    expect(deciderJoursPosts({ ...o, cible: "2027-01-16", posts: [annonce("2027-01-16")], sortie: null })[0]).toMatchObject({ action: "reprogrammer", jour: "2027-01-16" });
  });
  it("le salon est là : l'annonce est retirée, avec sa raison", () => {
    expect(deciderJoursPosts({ ...o, cible: "2027-01-16", posts: [annonce("2027-01-15")], sortie: null })[0]).toEqual({ id: 1, action: "retirer", jour: null, raison: "Le salon commence : l'annonce n'a plus de sens." });
  });
  it("le post du jour ou d'après attend ses notes : il change de jour, il n'est jamais retiré", () => {
    const r = deciderJoursPosts({ ...o, cible: "2027-01-18", posts: [{ ...P(2, "2027-01-16"), salon: { role: "jour", auPlusTard: null } }], sortie: { posts: [{ id: 2, action: "retirer", jour: null, raison: "Son moment est passé." }] } });
    expect(r[0]).toMatchObject({ action: "reprogrammer", jour: "2027-01-20", raison: "" });
  });
});

describe("deciderJoursPosts", () => {
  const base = { cible: "2026-10-27", fin: "2026-11-09", dejaPrevus: [], jourDe };

  it("sans avis de Naya, tout est reprogrammé dans l'ordre, un post par plateforme et par jour, en semaine", () => {
    const ouvre = (d: string) => { const j = new Date(`${d}T12:00:00Z`).getUTCDay(); return j >= 1 && j <= 5; };
    const r = deciderJoursPosts({ ...base, estTravaille: ouvre, posts: [P(2, "2026-10-16"), P(1, "2026-10-14"), P(4, "2026-10-17"), P(3, "2026-10-16", "tiktok")], sortie: null });
    expect(r.map((d) => [d.id, d.action, d.jour])).toEqual([
      [1, "reprogrammer", "2026-10-29"], // brouillon : deux jours pour l'écrire (cible mardi 27)
      [2, "reprogrammer", "2026-10-30"],
      [3, "reprogrammer", "2026-10-29"], // une autre plateforme peut partager le jour
      [4, "reprogrammer", "2026-11-02"], // pas le week-end
    ]);
  });

  it("un post déjà validé peut sortir dès le lendemain", () => {
    const r = deciderJoursPosts({ ...base, posts: [{ ...P(216, "2026-10-14"), contentStatus: "ready" }], sortie: null });
    expect(r[0].jour).toBe("2026-10-28");
  });

  it("le jour choisi par Naya est tenu ; s'il est pris sur la même plateforme, le post glisse", () => {
    const r = deciderJoursPosts({
      ...base, dejaPrevus: [{ platform: "Instagram", jour: "2026-10-29" }],
      posts: [P(1, "2026-10-14")],
      sortie: { posts: [{ id: 1, action: "reprogrammer", jour: "2026-10-29", raison: "Utile." }] },
    });
    expect(r[0]).toMatchObject({ action: "reprogrammer", jour: "2026-10-30", raison: "Utile." });
  });

  it("un jour hors fenêtre ou illisible est remplacé ; « retirer » est tenu", () => {
    const r = deciderJoursPosts({
      ...base, posts: [P(1, "2026-10-14"), P(2, "2026-10-15")],
      sortie: { posts: [
        { id: 1, action: "reprogrammer", jour: "2026-10-20", raison: "" },
        { id: 2, action: "retirer", jour: null, raison: "Halloween est passé." },
      ] },
    });
    expect(r).toEqual([
      { id: 1, action: "reprogrammer", jour: "2026-10-29", raison: "" },
      { id: 2, action: "retirer", jour: null, raison: "Halloween est passé." },
    ]);
  });
});

describe("promptPosts", () => {
  it("donne au modèle la campagne, sa fin, le statut et ce qui est déjà prévu", () => {
    const p = promptPosts({
      aujourdhui: "2026-10-26", cible: "2026-10-27", fin: "2026-11-09", jourDe,
      posts: [{ ...P(216, "2026-10-14"), contentStatus: "ready" }],
      campagnes: new Map([[7, { name: "Saisons, regards, désirs", endDate: "2026-10-30" }]]),
      dejaPrevus: [{ title: "Board Automne", platform: "Pinterest", jour: "2026-10-27" }],
    });
    expect(p).toContain("#216 Post 216 — instagram, prévu le 2026-10-14, campagne « Saisons, regards, désirs » (jusqu'au 2026-10-30), validé");
    expect(p).toContain("- 2026-10-27 · Pinterest · Board Automne");
  });
});
