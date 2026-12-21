import { describe, expect, it } from "vitest";
import { lireTopInstagram, proposerMorceau } from "./musique";

// Deux mises en page de la page publique : les trois premiers en cartes, les suivants en lignes.
const CARTE = (rang: number, id: string, titre: string, artiste: string, explicite = false) =>
  `<a href="https://www.instagram.com/reels/audio/${id}/" target="_blank" rel="noopener nofollow" class="x"><div><div><img src="/covers/${id}_thumb.jpg" alt=""/><span class="r">${rang}</span></div><div><div><span>${titre}</span>${explicite ? `<span title="Explicit" aria-label="Explicit">E</span>` : ""}</div><div>${artiste}</div><div title="On the chart 40 of 89 days · peak #1"><svg width="1"><path d="M0"></path></svg><span>40<!-- -->d · peak #<!-- -->1</span></div></div><span title="No change" aria-label="No change">—</span></div></a>`;
const LIGNE = (rang: number, id: string, titre: string, artiste: string) =>
  `<a href="https://www.instagram.com/reels/audio/${id}/" target="_blank" rel="noopener nofollow" class="y"><span>${rang}</span><img src="/covers/${id}_thumb.jpg" alt=""/><span><span><span>${titre}</span></span><span>${artiste}<!-- --> · 5d</span></span><span title="On the chart 5 of 89 days"><svg></svg></span><span title="Up 10" aria-label="Up 10"><svg></svg>10</span></a>`;

const PAGE = `<html><body><header><span>Dec 21, 2026 04:00 UTC</span></header>
${CARTE(1, "980466651724974", "Nicole Kidman", "ADÉLA", true)}
${CARTE(2, "856647240351078", "Seduce", "d33p.", true)}
${CARTE(3, "2111814179306968", "silly cat", "Carpe, sakuracloud")}
${LIGNE(11, "676237678637790", "Diet Pepsi", "Addison Rae")}
${LIGNE(12, "680528738444185", "Little Fairy &amp; Co", "Fairygarden")}
</body></html>`;

describe("lireTopInstagram", () => {
  it("lit le rang, l'id Instagram, le titre, l'artiste et la mention explicite, dans les deux mises en page", () => {
    const top = lireTopInstagram(PAGE);
    expect(top.jour).toBe("2026-12-21");
    expect(top.morceaux).toEqual([
      { rang: 1, audioId: "980466651724974", titre: "Nicole Kidman", artiste: "ADÉLA", explicite: true },
      { rang: 2, audioId: "856647240351078", titre: "Seduce", artiste: "d33p.", explicite: true },
      { rang: 3, audioId: "2111814179306968", titre: "silly cat", artiste: "Carpe, sakuracloud", explicite: false },
      { rang: 11, audioId: "676237678637790", titre: "Diet Pepsi", artiste: "Addison Rae", explicite: false },
      { rang: 12, audioId: "680528738444185", titre: "Little Fairy & Co", artiste: "Fairygarden", explicite: false },
    ]);
  });

  it("une page changée ou vide rend un top vide, jamais une erreur", () => {
    expect(lireTopInstagram("<html>maintenance</html>")).toEqual({ jour: null, morceaux: [] });
    expect(lireTopInstagram("")).toEqual({ jour: null, morceaux: [] });
  });

  it("un même audio n'apparaît qu'une fois (premier rang gardé), 50 au plus", () => {
    const page = Array.from({ length: 60 }, (_, i) => LIGNE(i + 1, String(1000 + i), `T${i}`, `A${i}`)).join("") + LIGNE(61, "1000", "doublon", "x");
    const top = lireTopInstagram(page);
    expect(top.morceaux).toHaveLength(50);
    expect(top.morceaux.filter((m) => m.audioId === "1000")).toHaveLength(1);
  });
});

describe("proposerMorceau", () => {
  const top = lireTopInstagram(PAGE);
  it("propose le mieux classé que le projet n'a pas utilisé", () => {
    expect(proposerMorceau(top, new Set(["980466651724974"]))).toEqual({
      audioId: "856647240351078", titre: "Seduce", artiste: "d33p.", rang: 2, jour: "2026-12-21",
    });
  });
  it("aucune proposition si tout a servi ou si le top est vide", () => {
    expect(proposerMorceau(top, new Set(top.morceaux.map((m) => m.audioId)))).toBeNull();
    expect(proposerMorceau({ jour: null, morceaux: [] }, new Set())).toBeNull();
  });
});
