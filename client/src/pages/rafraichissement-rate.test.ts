import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { cacheNeuf, rafraichissementRate, rendre } from "@/test/rendu";
import { cleLivrablesProjet } from "@/lib/livrables-api";
import { formatLocalDate } from "@/lib/dateUtils";
import { cleCeQuiMarche } from "@/lib/atelier-v2";
import LivrablesPanel from "./project/LivrablesPanel";
import { CeQuiMarche } from "./atelier/v2/CeQuiMarche";
import ReelsATourner from "@/components/tournage/ReelsATourner";
import Aujourdhui from "./aujourdhui";

// Vécu : « les informations disparaissent ». L'accueil relit ses tâches toutes les 2 min ; une seule
// relecture ratée remplaçait la journée par un message d'erreur, alors qu'elle était déjà chargée.
describe("une relecture ratée garde à l'écran ce qui était déjà chargé", () => {
  beforeAll(() => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    vi.stubGlobal("window", { location: { pathname: "/", search: "", href: "" }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), addEventListener() {}, removeEventListener() {}, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } });
  });
  afterAll(() => vi.unstubAllGlobals());

  it("accueil : la journée reste affichée", () => {
    const cache = cacheNeuf();
    const jour = formatLocalDate(new Date());
    cache.setQueryData(["/api/accueil/actif"], { actif: false });
    rafraichissementRate(cache, ["/api/tasks/range", { start: jour, end: jour }],
      [{ id: 1, title: "Préparer la recommandation", scheduledDate: jour, scheduledTime: "10:00", completed: false, status: "pending" }]);
    const html = rendre(createElement(Aujourdhui, {} as any), cache);
    expect(html).toContain("Préparer la recommandation");
  });

  it("livrables d'un projet", () => {
    const cache = cacheNeuf();
    rafraichissementRate(cache, cleLivrablesProjet(3), [{ id: 1, kind: "texte", content: "Ma note de cadrage" }]);
    expect(rendre(createElement(LivrablesPanel, { projectId: 3 }), cache)).toContain("Ma note de cadrage");
  });

  it("réels à tourner", () => {
    const cache = cacheNeuf();
    rafraichissementRate(cache, ["/api/tournage/reels", 7], { reels: [{ id: 2, titre: "Le réel du mardi" }] });
    expect(rendre(createElement(ReelsATourner, { tacheId: 7 }), cache)).toContain("Le réel du mardi");
  });

  it("ce qui marche", () => {
    const cache = cacheNeuf();
    rafraichissementRate(cache, cleCeQuiMarche("tout"), { blocs: [{ projectId: 1, nom: "Marque", etat: { statut: "pas_assez", mesures: 3 } }] });
    expect(rendre(createElement(CeQuiMarche, { projet: "tout" }), cache)).toContain("3 sur 30 jours");
  });
});
