import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { accorderAquarelle, aquarelleVisible, MEMOIRE_AQUARELLE, oublierAquarelle } from "./aquarelle";
import { lireActif } from "./accueil";

const base = { permis: true, connecte: true, telephone: false, chemin: "/projects" };
afterEach(() => vi.unstubAllGlobals());

const memoire = (v: Record<string, string>) => {
  vi.stubGlobal("localStorage", { getItem: (k: string) => v[k] ?? null, setItem: (k: string, x: string) => { v[k] = x; }, removeItem: (k: string) => { delete v[k]; } });
  return v;
};
const repond = (ok: boolean, corps: unknown) => vi.stubGlobal("fetch", async () => ({ ok, status: ok ? 200 : 502, json: async () => corps }));

describe("le style aquarelle : qui le voit, et où", () => {
  it("visible sur ordinateur, connectée, avec l'accès", () => expect(aquarelleVisible(base)).toBe(true));
  it.each([
    ["sans l'accès", { permis: false }], ["hors connexion", { connecte: false }], ["au téléphone", { telephone: true }],
    ["sur un rapport client", { chemin: "/rapport/abc" }], ["sur la validation client", { chemin: "/v/abc" }],
  ])("invisible %s", (_n, x) => expect(aquarelleVisible({ ...base, ...x })).toBe(false));
  it("/veille n'est pas pris pour un lien public", () => expect(aquarelleVisible({ ...base, chemin: "/veille" })).toBe(true));
});

describe("la mémoire du navigateur", () => {
  it("retient la réponse, dans les deux sens", async () => {
    const m = memoire({});
    repond(true, { actif: true, aquarelle: true }); await lireActif();
    expect(m[MEMOIRE_AQUARELLE]).toBe("1");
    repond(true, { actif: true, aquarelle: false }); await lireActif();
    expect(m[MEMOIRE_AQUARELLE]).toBe("0");
  });
  it("une panne ne change pas le style", async () => {
    const m = memoire({ [MEMOIRE_AQUARELLE]: "1" });
    repond(false, {}); await expect(lireActif()).rejects.toThrow();
    expect(m[MEMOIRE_AQUARELLE]).toBe("1");
  });
  it("la déconnexion l'efface", () => {
    const m = memoire({ [MEMOIRE_AQUARELLE]: "1" });
    oublierAquarelle();
    expect(m[MEMOIRE_AQUARELLE]).toBeUndefined();
  });
  it("sans stockage, rien ne casse", () => { vi.stubGlobal("localStorage", undefined); expect(() => oublierAquarelle()).not.toThrow(); });
});

describe("la session", () => {
  const jouer = (x: { enCours: boolean; connecte: boolean; visible: boolean }) => {
    const m = memoire({ [MEMOIRE_AQUARELLE]: "1" }); const poses: unknown[] = [];
    accorderAquarelle(x, { toggle: (c: string, v?: boolean) => { poses.push([c, v]); return !!v; } });
    return { poses, memoire: m[MEMOIRE_AQUARELLE] };
  };
  it("expirée : ni style, ni souvenir pour le compte suivant", () => expect(jouer({ enCours: false, connecte: false, visible: false })).toEqual({ poses: [["aquarelle", false]], memoire: undefined }));
  it("en cours de vérification : on ne touche à rien", () => expect(jouer({ enCours: true, connecte: false, visible: false })).toEqual({ poses: [], memoire: "1" }));
  it("ouverte : le style, et on s'en souvient", () => expect(jouer({ enCours: false, connecte: true, visible: true })).toEqual({ poses: [["aquarelle", true]], memoire: "1" }));
});

describe("avant le premier affichage (script d'index.html)", () => {
  const html = readFileSync("client/index.html", "utf8");
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1];
  const jouer = (valeur: string | null, large: boolean, chemin: string) => {
    const classes = new Set<string>();
    new Function("localStorage", "document", "location", "matchMedia", script)(
      { getItem: (k: string) => (k === MEMOIRE_AQUARELLE ? valeur : null), removeItem() {} },
      { documentElement: { classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) } } },
      { pathname: chemin }, () => ({ matches: large }));
    return classes.has("aquarelle");
  };
  it("pose la classe si elle est connue", () => expect(jouer("1", true, "/")).toBe(true));
  it.each([[null, true, "/"], ["0", true, "/"], ["1", false, "/"], ["1", true, "/v/abc"], ["1", true, "/rapport/abc"]])(
    "%s, large %s, %s : rien", (v, l, c) => expect(jouer(v, l, c)).toBe(false));
});
