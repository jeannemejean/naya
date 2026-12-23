import { describe, it, expect } from "vitest";
import { lireDate, lireFlux, lireTexte, lireUne } from "./flux";
import { decodeEntites } from "./entites";
import { sain } from "./texte-sain";

const T = new Date("2026-12-23T07:00:00Z");

describe("lireFlux", () => {
  it("RSS : CDATA, entités doubles, balises dans le résumé", () => {
    const xml = `<rss><channel><title>Mag</title><item><title><![CDATA[Mixa &amp; Anna&nbsp;RVR]]></title><link>https://m.fr/a?utm=1#x</link>
      <description>&lt;p&gt;Un &lt;b&gt;pot&lt;/b&gt; &amp;eacute;clair&eacute;&lt;/p&gt;</description><pubDate>Tue, 22 Dec 2026 10:00:00 +0100</pubDate></item></channel></rss>`;
    expect(lireFlux(xml, "Mag", T)).toEqual([{ titre: "Mixa & Anna RVR", url: "https://m.fr/a?utm=1", resume: "Un pot éclairé", magazine: "Mag", date: "2026-12-22T09:00:00.000Z" }]);
  });
  it("Atom : le lien alternatif, pas celui des commentaires", () => {
    const xml = `<feed><entry><title type="html">COS de dos</title><link rel="replies" href="https://m.fr/c"/><link rel="alternate" type="text/html" href="https://m.fr/cos"/><updated>2026-12-22T08:00:00Z</updated><summary>…</summary></entry></feed>`;
    expect(lireFlux(xml, "M", T)[0]).toMatchObject({ url: "https://m.fr/cos", date: "2026-12-22T08:00:00.000Z" });
  });
  it("RDF : <items> n'est pas un article, dc:date est lue", () => {
    const xml = `<rdf:RDF><channel><items><rdf:Seq/></items></channel><item rdf:about="https://p.jp/1"><title>発表</title><link>https://p.jp/1</link><dc:date>2026-12-23T09:00:00+09:00</dc:date></item></rdf:RDF>`;
    expect(lireFlux(xml, "PR", T)).toEqual([{ titre: "発表", url: "https://p.jp/1", resume: "", magazine: "PR", date: "2026-12-23T00:00:00.000Z" }]);
  });
  it.each(["<html><body><h1>403 Forbidden</h1></body></html>", "", "<rss><channel></channel></rss>", "<rss><item><title>coupé"])("page d'erreur ou vide : rien", (x) => {
    expect(lireFlux(x, "M", T)).toEqual([]);
  });
  it("un lien qui n'est pas http est écarté", () => {
    expect(lireFlux(`<item><title>x</title><link>javascript:alert(1)</link></item><item><title>y</title><guid isPermaLink="false">42</guid></item>`, "M", T)).toEqual([]);
  });
});

describe("lireDate", () => {
  it.each([["n'importe quoi", null], ["", null], ["2027-06-01T00:00:00Z", null], ["1970-01-01T00:00:00Z", null], ["2026-12-23T20:00:00Z", "2026-12-23T20:00:00.000Z"]])("%s", (d, r) =>
    expect(lireDate(d, T)).toBe(r));
});

describe("lireUne", () => {
  const html = `<nav><a href="/business">Vogue Business in your inbox every day</a></nav>
    <h2><a href="/article/lacoste">Lacoste met son crocodile au tribunal</a></h2><a href="/article/lacoste"><img/></a>
    <a href="/article/cos"><span>À la une</span><h3>COS montre Cai Xukun de dos, trois fois</h3><p>Un chapeau</p></a>
    <a href="https://pub.com/x">Une publicité avec un titre très long</a><a href="/a">Court</a><a href="mailto:x@y.fr">Écris-nous pour nous proposer un sujet</a>
    <script>var x='<a href="/s">Un faux lien dans un script du site</a>'</script>`;
  it("garde les titres du même site, une fois, sans date", () => {
    expect(lireUne(html, "https://www.vogue.com/business", "VB")).toEqual([
      { titre: "Lacoste met son crocodile au tribunal", url: "https://www.vogue.com/article/lacoste", resume: "", magazine: "VB", date: null },
      { titre: "COS montre Cai Xukun de dos, trois fois", url: "https://www.vogue.com/article/cos", resume: "", magazine: "VB", date: null },
    ]);
  });
  it("une page d'erreur ne rend rien", () => expect(lireUne("<h1>Access denied</h1>", "https://a.fr/", "A")).toEqual([]));
});

describe("pages piégées ou mal formées", () => {
  const Mo4 = (motif: string) => motif.repeat(Math.ceil(4_000_000 / motif.length));
  it.each(["<!--", "<a ", '<a href="/x', "<p>", "<h2>", "<item>", "<title>", "<article><p>", "<script>", "<", "</p ", "<link ", '<a href="/x">', "&lt;"])("4 Mo de %s : lu en moins de trois secondes", (motif) => {
    const t = Mo4(motif), debut = performance.now();
    lireTexte(t, 12_000);
    lireUne(t, "https://a.fr/", "A");
    lireFlux(`<item><title>${t}</title><link>https://a.fr/1</link>${t}</item>`, "A", T);
    expect(performance.now() - debut).toBeLessThan(3000);
  });
  it("une balise jamais fermée ne cache pas les suivantes", () => {
    expect(lireUne('<h2>Perdu <a href="/a">Un premier titre assez long pour compter</a><p>', "https://a.fr/", "A").map((x) => x.url)).toEqual(["https://a.fr/a"]);
  });
  it("un titre coupé au milieu d'un emoji ne garde pas la moitié", () => {
    const [a] = lireFlux(`<item><title>${"a".repeat(219)}🎄 fin</title><link>https://a.fr/1</link></item>`, "A", T);
    expect(a.titre).toBe("a".repeat(219));
  });
  it("un lien avec une apostrophe", () => {
    expect(lireUne(`<a href="/l'edito">Un titre assez long pour être gardé</a>`, "https://a.fr/", "A")[0].url).toBe("https://a.fr/l'edito");
  });
});

it("sain : ce que PostgreSQL refuserait disparaît, le reste ne bouge pas", () => {
  expect(sain({ a: "x\u0000y\ud83c", b: ["🎄 Noël", 3, null], c: true })).toEqual({ a: "xy", b: ["🎄 Noël", 3, null], c: true });
});

it("decodeEntites : numériques, nommées, inconnues laissées", () => {
  expect(decodeEntites("&#8217;&#x2019;&ccedil;&Eacute;&foo;&#0;&#xD800;")).toBe("’’çÉ&foo;");
});

describe("lireTexte", () => {
  const long = "Une phrase d'article assez longue pour compter, avec un détail vérifié. ".repeat(7).trim();
  it("prend l'article, sans menus, scripts ni doublons", () => {
    const html = `<header><p>${"menu ".repeat(30)}</p></header><article><script>var x="<p>faux</p>"</script><h1>Un titre qui dépasse quarante caractères, vraiment</h1><p>${long}</p><p>${long}</p><p>court</p></article><aside><p>${"pub ".repeat(30)}</p></aside>`;
    expect(lireTexte(html, 5000)).toBe(`Un titre qui dépasse quarante caractères, vraiment\n${long}`);
  });
  it("sans balise article, prend la page ; coupe à la longueur demandée ; rien si la page est vide", () => {
    expect(lireTexte(`<div><p>${long}</p></div>`, 50)).toBe(long.slice(0, 50));
    expect(lireTexte('<div id="root"></div>', 5000)).toBe("");
  });
});
