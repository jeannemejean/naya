// Aujourd'hui avec et sans le style aquarelle : la disposition change, jamais ce qu'on peut y faire.
import { describe, expect, it } from "vitest";
import { cacheNeuf, rendre } from "@/test/rendu";
import { ProjectProvider } from "@/lib/project-context";
import type { Carte } from "@shared/accueil";
import type { TacheV2 } from "./journee";
import { AccueilV2 } from "./AccueilV2";
import QuickCapture from "@/components/quick-capture";

const tache = (id: number, o: Partial<TacheV2> = {}): TacheV2 =>
  ({ id, title: `Tâche ${id}`, completed: false, scheduledTime: null, priority: 2, estimatedDuration: 30, projectId: null, source: null, ...o }) as TacheV2;
const cartes: Carte[] = [
  { cle: "abonnes_gagnes", famille: "reseaux", libelle: "Abonnés gagnés · Instagram", valeur: "+38", evolution: "2 140 abonnés", teinte: "rose" },
  { cle: "taches_semaine", famille: "fonctionnement", libelle: "Tâches faites cette semaine", valeur: "3 / 5", evolution: null, teinte: "sauge", part: 0.6 },
];
const page = (aquarelle: boolean, o: { prenom?: string; cartes?: Carte[]; taches?: TacheV2[] } = {}) => {
  const cache = cacheNeuf();
  cache.setQueryData(["/api/auth/user"], { id: "1", firstName: "Essai" });
  cache.setQueryData(["/api/accueil/actif"], { actif: true, aquarelle });
  cache.setQueryData(["/api/agent/actions/connecteur"], [{ actionId: 1, resume: "x", le: "2027-01-02T08:00:00Z", annulableJusqua: "2099-01-01T00:00:00Z", annulee: false, par: "claude" }]);
  const taches = o.taches ?? [tache(1, { urgent: true, source: "accueil_urgence", scheduledTime: "10:00" }), tache(2, { scheduledTime: "14:00" })];
  return rendre(
    <ProjectProvider>
      <AccueilV2 donnees={{ actif: true, cartes: o.cartes ?? cartes, catalogue: [], favoris: [], choix: null, lignes: [], publications: [], repris: 2 }}
        taches={taches} today="2027-01-02" prenom={"prenom" in o ? o.prenom : "Essai"} enAttente={2} projets={[]}
        onCocher={() => {}} onOuvrir={() => {}} estOuvrable={() => false} panneau={null} />
    </ProjectProvider>, cache).replace(/&#x27;/g, "'");
};

describe("Aujourd'hui", () => {
  it("une note commencée tient dans la page, pas dans le champ : elle survit au changement de mise en page", () => {
    const cache = cacheNeuf();
    cache.setQueryData(["/api/auth/user"], { id: "1", firstName: "Essai" });
    expect(rendre(<ProjectProvider><QuickCapture variante="pilule" brouillon={["mon brouillon", () => {}]} /></ProjectProvider>, cache)).toContain("mon brouillon");
  });
  it.each([false, true])("rien ne manque (aquarelle : %s)", (aq) => {
    const h = page(aq);
    for (const x of ["Marquer « Tâche 1 » comme faite", "10:00", "14:00", "Valider", 'href="/semaine"', "Ce qui a changé (1)", 'href="/bilan"', "+38", "Une idée, une note pour Naya"]) expect(h).toContain(x);
  });
  it("le paysage et les deux temps de la journée, sous le style seulement", () => {
    expect(page(true)).toContain("paysage-grand");
    expect(page(true)).toMatch(/À faire en premier[\s\S]*Tâche 1[\s\S]*Ensuite[\s\S]*Tâche 2/);
    for (const x of ["paysage", "À faire en premier", "mot-accent"]) expect(page(false)).not.toContain(x);
  });
  it("sans urgence, pas de titre « À faire en premier »", () => expect(page(true, { taches: [tache(3)] })).not.toContain("À faire en premier"));
  it("sans prénom : Bonjour seul", () => {
    expect(page(true, { prenom: undefined })).toContain("Bonjour,");
    expect(page(true, { prenom: undefined })).not.toMatch(/undefined|Bonjour\s+,|\{\{/);
  });
  it("aucune carte de chiffres : la journée prend toute la largeur", () => {
    expect(page(true)).toContain("deux-colonnes");
    expect(page(true, { cartes: [] })).not.toContain("deux-colonnes");
  });
});
