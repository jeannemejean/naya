import { describe, it, expect } from "vitest";
import { lirePage, typeImage } from "./page";

const P = "https://www.mag.fr/mode/dior-psg";
const long = "Un paragraphe assez long pour être gardé par la lecture des articles, et même un peu plus. ".repeat(5);
const page = (corps: string, tete = "") => `<html><head><title>Dior &amp; PSG | Mag</title>${tete}</head><body><nav><img src="/logo-nav.png"></nav><article><p>${long}</p>${corps}</article><footer><a href="https://www.instagram.com/mag_officiel/">Insta</a></footer></body></html>`;

describe("lirePage", () => {
  it("le titre et le texte", () => {
    const p = lirePage(page(""), P);
    expect(p.titre).toBe("Dior & PSG | Mag");
    expect(p.texte).toContain("assez long");
  });
  it("l'image de partage d'abord, puis celles de l'article, en adresse absolue", () => {
    const p = lirePage(page('<img src="/photos/une.jpg"><img src="https://cdn.mag.fr/deux.webp">', '<meta property="og:image" content="https://cdn.mag.fr/partage.jpg">'), P);
    expect(p.images).toEqual(["https://cdn.mag.fr/partage.jpg", "https://www.mag.fr/photos/une.jpg", "https://cdn.mag.fr/deux.webp"]);
  });
  it("les attributs de la balise og:image dans l'autre ordre", () => {
    expect(lirePage(page("", '<meta content="https://cdn.mag.fr/x.jpg" property="og:image"/>'), P).images).toEqual(["https://cdn.mag.fr/x.jpg"]);
  });
  it("la plus grande version, sans dépasser 2000 points ; les images chargées plus tard comptent", () => {
    const p = lirePage(page('<img src="data:image/gif;base64,R0" data-src="/a.jpg"><img src="/p.jpg" srcset="/p-400.jpg 400w, /p-1600.jpg 1600w, /p-4000.jpg 4000w">'), P);
    expect(p.images).toEqual(["https://www.mag.fr/a.jpg", "https://www.mag.fr/p-1600.jpg"]);
  });
  it("une adresse avec des virgules dans un srcset n'est pas coupée", () => {
    expect(lirePage(page('<img srcset="https://c.fr/w_400,q_80/a.jpg 400w, https://c.fr/w_1200,q_80/a.jpg 1200w">'), P).images).toEqual(["https://c.fr/w_1200,q_80/a.jpg"]);
  });
  it("les logos, icônes, pixels, svg et gif sont laissés", () => {
    expect(lirePage(page('<img src="/logo.png"><img src="/icons/x.png"><img src="/a.svg"><img src="/a.gif"><img src="/b.jpg" width="60"><img src="/avatar/moi.jpg"><img src="/vrai.jpg" width="900">'), P).images).toEqual(["https://www.mag.fr/vrai.jpg"]);
  });
  it("la même photo en deux tailles ne compte qu'une fois", () => {
    expect(lirePage(page('<img src="/w/dior-1-1024x683.jpg"><img src="/w/dior-1-300x200.jpg"><img src="/w/dior-1.jpg?w=300"><img src="/w/dior-2.jpg">'), P).images).toEqual(["https://www.mag.fr/w/dior-1-1024x683.jpg", "https://www.mag.fr/w/dior-2.jpg"]);
  });
  it("les comptes Instagram, sans les publications", () => {
    const p = lirePage(page('<a href="https://www.instagram.com/dior/">Dior</a><a href="https://instagram.com/p/ABC/">post</a><a href="https://www.instagram.com/reel/X/">r</a><a href="https://www.instagram.com/PSG?hl=fr">psg</a><a href="https://www.instagram.com/explore/tags/mode/">t</a>'), P);
    expect(p.comptes).toEqual(["dior", "psg", "mag_officiel"]);
  });
  it("les liens vers d'autres sites, une fois chacun", () => {
    expect(lirePage(page('<a href="https://www.dior.com/fr_fr/psg#x">a</a><a href="https://www.dior.com/fr_fr/psg">a</a><a href="/autre">b</a><a href="mailto:x@y.fr">c</a>'), P).liens).toEqual(["https://www.dior.com/fr_fr/psg"]);
  });
});

describe("typeImage", () => {
  it("reconnaît le format par les octets, pas par le nom", () => {
    expect(typeImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe("image/jpeg");
    expect(typeImage(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))).toBe("image/png");
    expect(typeImage(Buffer.from("RIFF0000WEBPVP8 "))).toBe("image/webp");
    expect(typeImage(Buffer.from("<html><body>interdit</body>"))).toBeNull();
    expect(typeImage(Buffer.alloc(0))).toBeNull();
  });
});
