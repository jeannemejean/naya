import { describe, expect, it } from "vitest";
import type { LignePost } from "@shared/salons";
import { construireSuite, type Compte, type PostExistant } from "./suite";

const semaine = (iso: string) => ![0, 6].includes(new Date(`${iso}T12:00:00Z`).getUTCDay());
const post = (id: number, projetId: number, reseau: string, jour: string, s: Partial<PostExistant> = {}): PostExistant =>
  ({ id, projetId, titre: `post ${id}`, reseau, format: reseau === "linkedin" ? "text" : "feed_image", jour, heure: "08:30", etat: "a_rediger", campagne: false, ...s });
const compte = (s: Partial<Compte> & { projetId: number }): Compte => ({
  nom: `Compte ${s.projetId}`, posts: [], taches: [], anglais: false,
  lecture: { posts: [], visites: [], messages: null, annonce: { titre: "On y sera", idee: "Dire le jour" }, apres: { titre: "Ce que j'en rapporte", idee: "Avec les notes" }, apresAnglais: { titre: "What we saw", idee: "With the notes" } },
  ...s,
});
const salon = { nom: "Who's Next", genre: "salon" as const, debut: "2027-01-16", fin: "2027-01-18", jours: ["2027-01-16"] };
const bati = (comptes: Compte[], s: Partial<Parameters<typeof construireSuite>[0]> = {}) => construireSuite({ salon, aujourdhui: "2026-12-28", comptes, estTravaille: semaine, ...s }).lignes;
const posts = (l: ReturnType<typeof bati>) => l.filter((x): x is LignePost => x.genre === "post");

describe("la suite d'un salon", () => {
  it("le cas Who's Next : tout ce qui est prévu est repris, il ne manque que les annonces et le post en anglais", () => {
    const l = bati([
      compte({
        projetId: 15, nom: "Agence", anglais: true,
        posts: [post(289, 15, "linkedin", "2027-01-21"), post(290, 15, "instagram", "2027-01-21", { heure: "19:00" })],
        taches: [{ id: 1347, titre: "Envoyer l'idée développée", jour: "2027-01-18", heure: "10:00", faite: false }],
        lecture: { ...compte({ projetId: 15 }).lecture, posts: [289, 290], messages: 1347 },
      }),
      compte({
        projetId: 16, nom: "Jeanne",
        posts: [post(332, 16, "instagram", "2027-01-16", { format: "story", heure: "12:30" }), post(333, 16, "instagram", "2027-01-19", { format: "reel" }), post(335, 16, "linkedin", "2027-01-20")],
        lecture: { ...compte({ projetId: 16 }).lecture, posts: [332, 333, 335] },
      }),
    ]);
    expect(l.map((x) => [x.genre, x.jour, x.genre === "post" ? `${x.projet} ${x.role} ${x.repris ? "repris" : "ajout"}${x.langue ?? ""}` : ""])).toEqual([
      ["post", "2027-01-12", "Agence annonce ajout"],
      ["post", "2027-01-14", "Jeanne annonce ajout"],
      ["jour", "2027-01-16", ""],
      ["post", "2027-01-16", "Jeanne jour repris"],
      ["messages", "2027-01-18", ""],
      ["post", "2027-01-19", "Jeanne apres repris"],
      ["post", "2027-01-20", "Jeanne apres repris"],
      ["post", "2027-01-21", "Agence apres repris"],
      ["post", "2027-01-21", "Agence apres repris"],
      ["post", "2027-01-22", "Agence apres ajouten"],
    ]);
    expect(l.find((x) => x.genre === "messages")).toMatchObject({ tacheId: 1347, repris: true });
    expect(new Set(l.map((x) => x.cle)).size).toBe(l.length);
  });
  it("rien de prévu : une annonce, un post d'après, le jour bloqué et le jour des messages", () => {
    const l = bati([compte({ projetId: 15 })]);
    expect(l.map((x) => `${x.genre} ${x.jour}`)).toEqual(["post 2027-01-12", "jour 2027-01-16", "messages 2027-01-18", "post 2027-01-20"]);
    expect(posts(l)[0]).toMatchObject({ reseau: "linkedin", format: "text", heure: "08:30", contentId: null, repris: false, remplace: null, titre: "On y sera" });
  });
  it("le rôle vient de la date, et un identifiant inconnu est ignoré", () => {
    const l = bati([compte({ projetId: 15, posts: [post(1, 15, "linkedin", "2027-01-20")], lecture: { ...compte({ projetId: 15 }).lecture, posts: [1, 999] } })]);
    expect(posts(l).filter((p) => p.repris)).toMatchObject([{ contentId: 1, role: "apres" }]);
  });
  it("une annonce déjà publiée compte : on n'en refait pas, et elle ne se revalide pas", () => {
    const l = bati([compte({ projetId: 15, posts: [post(1, 15, "linkedin", "2026-12-20", { etat: "publie" })], lecture: { ...compte({ projetId: 15 }).lecture, posts: [1] } })]);
    expect(posts(l).map((p) => p.role)).toEqual(["apres"]);
  });
  it("Naya n'a rien à dire du salon sur ce compte : aucun post ajouté", () => {
    expect(posts(bati([compte({ projetId: 17, lecture: { posts: [], visites: [], messages: null, annonce: null, apres: null, apresAnglais: null } })]))).toEqual([]);
  });
});

describe("les jours choisis", () => {
  it("salon demain, ou déjà commencé : pas d'annonce", () => {
    expect(posts(bati([compte({ projetId: 15 })], { aujourdhui: "2027-01-15" })).map((p) => p.role)).toEqual(["apres"]);
    expect(posts(bati([compte({ projetId: 15 })], { aujourdhui: "2027-01-16" })).map((p) => p.role)).toEqual(["apres"]);
  });
  it("jamais deux posts du même compte le même jour sur le même réseau", () => {
    const l = bati([compte({ projetId: 15, posts: [post(1, 15, "linkedin", "2027-01-12", { etat: "valide" })] })]);
    expect(posts(l).find((p) => p.role === "annonce")!.jour).toBe("2027-01-13");
  });
  it("une visite déjà posée ce jour-là suffit : la journée n'est pas bloquée", () => {
    const l = bati([compte({ projetId: 15, taches: [{ id: 1231, titre: "Visite", jour: "2027-01-15", heure: "14:00", faite: false }], lecture: { ...compte({ projetId: 15 }).lecture, visites: [1231] } })],
      { salon: { ...salon, nom: "Maison&Objet", debut: "2027-01-14", jours: ["2027-01-15"] } });
    expect(l.find((x) => x.genre === "jour")).toMatchObject({ jour: "2027-01-15", visite: { id: 1231, heure: "14:00" } });
  });
  it("une visite un autre jour ne compte pas", () => {
    const l = bati([compte({ projetId: 15, taches: [{ id: 5, titre: "Repérer les stands", jour: "2027-01-11", heure: null, faite: false }], lecture: { ...compte({ projetId: 15 }).lecture, visites: [5] } })]);
    expect(l.find((x) => x.genre === "jour")).toMatchObject({ visite: null });
  });
  it("l'heure et le réseau suivent les habitudes du compte", () => {
    const l = bati([compte({ projetId: 16, posts: [post(1, 16, "instagram", "2027-01-05", { heure: "19:00" }), post(2, 16, "instagram", "2027-01-07", { heure: "19:00", format: "carousel" })] })]);
    expect(posts(l)[0]).toMatchObject({ reseau: "instagram", heure: "19:00" });
  });
});

describe("une semaine déjà pleine", () => {
  const rythme = [post(1, 15, "linkedin", "2027-01-05"), post(2, 15, "linkedin", "2027-01-07"), post(5, 15, "linkedin", "2027-01-26"), post(6, 15, "linkedin", "2027-01-28")];
  it("l'annonce prend la place d'un sujet pas encore écrit, qui recule d'une semaine libre", () => {
    const l = bati([compte({ projetId: 15, posts: [...rythme, post(3, 15, "linkedin", "2027-01-12"), post(4, 15, "linkedin", "2027-01-14"), post(7, 15, "linkedin", "2027-01-19", { etat: "valide" })] })]);
    expect(posts(l).find((p) => p.role === "annonce")).toMatchObject({ jour: "2027-01-12", remplace: { id: 3, titre: "post 3", vers: "2027-02-02" } });
  });
  it("deux sujets qui laissent leur place ne reculent pas au même jour", () => {
    // Un post par semaine, l'annonce et le retour prennent chacun la place d'un sujet (le cas des posts 331 et 335).
    const l = bati([compte({ projetId: 16, posts: ["2027-01-06", "2027-01-13", "2027-01-20", "2027-01-27", "2027-02-03", "2027-02-10", "2027-02-17"].map((j, i) => post(i + 1, 16, "linkedin", j)) })]);
    expect(posts(l).flatMap((p) => (p.remplace ? [p.remplace.vers] : []))).toEqual(["2027-02-24", "2027-03-03"]);
  });
  it("jamais un post déjà écrit, validé, ou d'une campagne", () => {
    const l = bati([compte({ projetId: 15, posts: [...rythme, post(3, 15, "linkedin", "2027-01-12", { etat: "brouillon" }), post(4, 15, "linkedin", "2027-01-14", { campagne: true })] })]);
    expect(posts(l).find((p) => p.role === "annonce")).toMatchObject({ jour: "2027-01-13", remplace: null });
  });
  it("un même sujet ne cède pas sa place deux fois", () => {
    const l = bati([compte({ projetId: 15, anglais: true, posts: [...rythme, post(3, 15, "linkedin", "2027-01-20"), post(4, 15, "linkedin", "2027-01-21", { etat: "valide" })] })]);
    const cedes = posts(l).flatMap((p) => (p.remplace ? [p.remplace.id] : []));
    expect(new Set(cedes).size).toBe(cedes.length);
  });
});
