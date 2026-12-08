import { describe, it, expect } from "vitest";
import { lirePostsPublies } from "./metricool";

describe("lirePostsPublies", () => {
  const corps = { data: [
    { id: 11, text: "Le concept de saison", publicationDate: { dateTime: "2026-12-07T10:00:00", timezone: "Europe/Paris" }, media: ["https://cdn/a.jpg"],
      providers: [
        { network: "linkedin", status: "PUBLISHED", id: "urn:li:ugcPost:123", publicUrl: "https://linkedin.com/feed/update/urn:li:ugcPost:123" },
        { network: "instagram", status: "PUBLISHED", id: "x", publicUrl: "https://www.instagram.com/p/AbC/" },
      ] },
    { id: 12, text: "Prévu", publicationDate: { dateTime: "2026-12-20T10:00:00", timezone: "Europe/Paris" }, providers: [{ network: "linkedin", status: "PENDING" }] },
    { id: 13, text: "Insta seul", publicationDate: { dateTime: "2026-12-08T09:00:00", timezone: "Europe/Paris" }, media: [{ url: "https://cdn/b.jpg" }],
      providers: [{ network: "instagram", status: "PUBLISHED", publicUrl: "https://www.instagram.com/p/Zz/" }] },
  ] };
  it("garde les posts publiés, avec URN LinkedIn, adresse Instagram et premier visuel", () => {
    const r = lirePostsPublies(corps);
    expect(r.map((p) => p.cle)).toEqual(["mc:11", "mc:13"]);
    expect(r[0]).toMatchObject({ linkedinUrn: "urn:li:ugcPost:123", instagramUrl: "https://www.instagram.com/p/AbC/", media: "https://cdn/a.jpg", texte: "Le concept de saison" });
    expect(r[1]).toMatchObject({ linkedinUrn: null, media: "https://cdn/b.jpg" });
    expect(r[0].publieLe).toBe(new Date("2026-12-07T09:00:00Z").toISOString());
  });
  it("corps illisible : []", () => expect(lirePostsPublies(null)).toEqual([]));
});
