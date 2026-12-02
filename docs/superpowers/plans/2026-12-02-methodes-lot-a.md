# Bibliothèque de méthodes (lot a) : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** construire une bibliothèque de méthodes typée et vérifiée, y placer la première méthode (« premier client, agence créative »), et fournir le choix d'une méthode pour un objectif ainsi que son adaptation au point de départ de l'utilisateur.

**Architecture :**
- Les méthodes sont des fichiers TypeScript versionnés dans `server/services/methodes/bibliotheque/`. Leur forme est fixée par un schéma zod, et un validateur pur vérifie leur cohérence (sources, dépendances, cycles).
- Trois briques s'appuient dessus :
  - l'adaptation au point de départ, une fonction pure ;
  - la reconnaissance de la famille d'un objectif, par l'IA rapide avec une lecture stricte de sa réponse ;
  - le choix de la méthode.
- Le lot (a) n'a ni interface, ni migration, ni effet sur les utilisateurs. Les lots (b) à (e) s'appuieront dessus.

**Tech Stack :** TypeScript, zod 3, vitest 4.

**Spec :** `docs/superpowers/specs/2026-12-02-intelligence-taches-design.md`. La section 1 et l'annexe portent ce lot, les décisions 3 et 7 le précisent.

## Contraintes globales
- Une méthode cite toujours ses sources, et toute valeur non sourcée y est marquée comme telle (spec §1).
- Rien n'est codé en dur pour l'agence. Un levier qui ne convient pas à un point de départ est écarté par une condition, pas par un test sur l'utilisateur (spec, Intention).
- Les récits n° 23, 26 et 28 sont écartés et ne doivent pas apparaître dans les sources.
- La bibliothèque est partagée par tous. L'adaptation à un utilisateur n'est jamais enregistrée dans la méthode elle-même (décision 7).
- Si l'IA est indisponible, ou si sa réponse est illisible, on rend `null` : on ne devine jamais (même règle que `lireTonalite`).
- Les tests ne font aucun appel réseau : l'IA est injectée.

## Points à surveiller en relecture
1. Une méthode dont les dépendances forment une boucle doit être refusée par le validateur. Sinon le plan à rebours du lot (b) bouclerait. → test dans la tâche 1.
2. Une valeur sans source qui n'est pas marquée « non sourcé » doit être refusée. → test dans la tâche 1.
3. Un levier écarté dont d'autres dépendent : ceux qui en dépendent perdent ce lien et un avertissement est émis. Ils ne doivent ni casser ni disparaître. → test dans la tâche 3.
4. L'IA renvoie une famille inconnue, ou du texte : on rend `null`, sans prendre la famille la plus proche. → test dans la tâche 4.
5. Le budget IA est épuisé : on ne fait aucun appel et on rend `null`. → test dans la tâche 4.

---

### Tâche 1 : types, schéma et validateur

**Fichiers :**
- Créer : `server/services/methodes/types.ts`
- Créer : `server/services/methodes/valider.ts`
- Test : `server/services/methodes/valider.test.ts`

**Interfaces :**
- Produit (dans `types.ts`) :
  - `FAMILLES = ["premier_client", "lancer_newsletter", "audience", "lancer_produit"] as const`
  - `type Famille = typeof FAMILLES[number]`
  - `CONDITIONS = ["reseau", "preuves", "invitations_evenements"] as const`
  - `type Condition = typeof CONDITIONS[number]`
  - `type PointDeDepart = Partial<Record<Condition, boolean>>`
  - `schemaMethode`, un `z.object`, avec `type Methode = z.infer<typeof schemaMethode>` :
    - `Source` : `{ id: string; titre: string; url: string }` ;
    - `Sourcage` : `{ sources: string[]; nonSource?: boolean }` ;
    - `Etape` : `{ id: string; titre: string; phase: number; dureeSemaines: { min: number; max: number }; dependDe: string[]; critique: boolean } & Sourcage` ;
    - `Levier` : `{ id: string; nom: string; cadence: { min: number; max: number; par: "jour" | "semaine" | "deux_semaines" | "mois"; unite: string } | null; dependDe: string[]; declenche: { cible: string; delaisJours?: number[] }[]; critique: boolean; requiert?: Condition[]; sousObjectif?: Famille } & Sourcage` ;
    - `Constat` : `{ texte: string } & Sourcage` ;
    - `Methode` : `{ id: string; version: number; famille: Famille; titre: string; etapes: Etape[]; leviers: Levier[]; debloque: Constat[]; echoue: Constat[]; delais: Constat[]; sources: Source[] }`.
- Produit (dans `valider.ts`) : `validerMethode(m: unknown): { ok: true; methode: Methode } | { ok: false; erreurs: string[] }`.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
// valider.test.ts. `base()` construit une méthode minimale valide :
// 1 source « s1 », 2 étapes (e1 ; e2 dépend de e1), 1 levier l1 qui dépend de e2 et déclenche l2,
// 1 levier l2 marqué nonSource: true.
it("accepte une méthode cohérente", () => expect(validerMethode(base()).ok).toBe(true));
it("refuse une source citée mais absente", () => {
  const m = base(); m.etapes[0].sources = ["inconnue"];
  expect(validerMethode(m)).toMatchObject({ ok: false, erreurs: [expect.stringMatching(/source inconnue.*e1/)] });
});
it("refuse une valeur sans source qui n'est pas marquée non sourcée", () => {
  const m = base(); m.leviers[1].nonSource = undefined;
  expect(validerMethode(m)).toMatchObject({ ok: false, erreurs: [expect.stringMatching(/non sourcé.*l2/)] });
});
it("refuse une dépendance ou un déclencheur vers un id inconnu", () => {
  const m = base(); m.leviers[0].declenche = [{ cible: "fantome" }];
  expect(validerMethode(m).ok).toBe(false);
});
it("refuse une boucle de dépendances", () => {
  const m = base(); m.etapes[0].dependDe = ["l1"]; // e1 → l1 → e2 → e1
  expect(validerMethode(m)).toMatchObject({ ok: false, erreurs: [expect.stringMatching(/boucle/)] });
});
it("refuse des ids en double", () => {
  const m = base(); m.leviers[1].id = "e1";
  expect(validerMethode(m).ok).toBe(false);
});
it("refuse une forme invalide (zod)", () => expect(validerMethode({ id: 1 }).ok).toBe(false));
```

- [ ] **Étape 2 : lancer les tests pour vérifier qu'ils échouent**
  - Commande : `npx vitest run server/services/methodes/valider.test.ts`
  - Résultat attendu : FAIL, le module est introuvable.

- [ ] **Étape 3 : écrire `types.ts` et `validerMethode` dans `valider.ts`**
  - Les étapes et les leviers partagent un seul espace d'ids.
  - Pour détecter les boucles, faire un parcours en profondeur sur les arêtes `dependDe`. Les `declenche` ne comptent pas, ce sont des liens vers une tâche future.
  - Les erreurs sont en français et nomment l'id fautif.

- [ ] **Étape 4 : lancer les tests pour vérifier qu'ils passent**
  - Commande : `npx vitest run server/services/methodes/valider.test.ts`
  - Résultat attendu : PASS, 7 tests sur 7.

- [ ] **Étape 5 : commit**
  - `git add server/services/methodes && git commit -m "feat(methodes): forme d'une méthode et validateur"`

---

### Tâche 2 : première méthode et index de la bibliothèque

**Fichiers :**
- Créer : `server/services/methodes/bibliotheque/premier-client-agence-creative.ts`
- Créer : `server/services/methodes/bibliotheque/index.ts`
- Test : `server/services/methodes/bibliotheque/bibliotheque.test.ts`

**Interfaces :**
- Consomme : `Methode`, `validerMethode` (tâche 1).
- Produit :
  - `BIBLIOTHEQUE: readonly Methode[]` ;
  - `methodesDeLaFamille(f: Famille): Methode[]`.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
it("chaque méthode de la bibliothèque est valide", () => {
  for (const m of BIBLIOTHEQUE) expect(validerMethode(m)).toMatchObject({ ok: true });
});
it("ids de méthodes uniques", () => expect(new Set(BIBLIOTHEQUE.map((m) => m.id)).size).toBe(BIBLIOTHEQUE.length));
describe("premier client, agence créative", () => {
  const m = BIBLIOTHEQUE.find((x) => x.id === "premier-client-agence-creative")!;
  it("famille premier_client", () => expect(m.famille).toBe("premier_client"));
  it("les fondations sont critiques et en phase 1", () => {
    for (const id of ["liste-cibles", "offre-entree", "vitrine-preuves"]) {
      expect(m.etapes.find((e) => e.id === id)).toMatchObject({ phase: 1, critique: true });
    }
  });
  it("cadences de l'annexe", () => {
    expect(m.leviers.find((l) => l.id === "prospection-froid")?.cadence).toMatchObject({ min: 15, max: 20, par: "semaine" });
    expect(m.leviers.find((l) => l.id === "propositions-ciblees")?.cadence).toMatchObject({ min: 1, max: 2, par: "semaine" });
    expect(m.leviers.find((l) => l.id === "contenu-agence")?.cadence).toMatchObject({ min: 3, max: 5, par: "semaine" });
  });
  it("relances déclenchées par l'envoi à J+5 et J+12, marquées non sourcées", () => {
    expect(m.leviers.find((l) => l.id === "prospection-froid")?.declenche).toContainEqual({ cible: "relances", delaisJours: [5, 12] });
    expect(m.leviers.find((l) => l.id === "relances")?.nonSource).toBe(true);
  });
  it("le réseau existant exige un réseau", () =>
    expect(m.leviers.find((l) => l.id === "reseau-existant")?.requiert).toEqual(["reseau"]));
  it("les récits écartés (23, 26, 28) n'apparaissent pas", () => {
    expect(m.sources.some((s) => /s(23|26|28)$/.test(s.id))).toBe(false);
  });
});
```

- [ ] **Étape 2 : lancer les tests pour vérifier qu'ils échouent**
  - Commande : `npx vitest run server/services/methodes/bibliotheque`
  - Résultat attendu : FAIL, le module est introuvable.

- [ ] **Étape 3 : écrire la méthode, en transcrivant l'annexe de la spec**
  - **Sources** : `s1` à `s27`, sans 23, 26 ni 28. Pour les URL, prendre la liste complète des 28 récits envoyée à Jeanne le 2 déc., au début de cette conversation ; elle est reprise dans la spec, en annexe.
  - **Étapes :**
    - phase 1 : `liste-cibles`, `offre-entree` [s11, s12, s18, s21], `vitrine-preuves` [s20, s22], toutes critiques ;
    - phase 2 : `rythme-prospection` ;
    - phase 3 : `contacts-chauds`, `rendez-vous`, `premier-devis` ;
    - phase 4 : `premier-client`.
  - **Leviers** : ce sont les lignes du tableau de l'annexe, auxquelles on ajoute deux leviers que le tableau ne contient pas :
    - `prise-de-parole` [s1, s2, s5] ;
    - `reseau-existant` [s3, s14, s24], `requiert: ["reseau"]`.
  - **Leviers sans source :** `relances`, `engagement-marques` et `presse` n'ont pas de source dans l'annexe. Ils sont marqués `nonSource: true`.
  - **Constats** `debloque`, `echoue` et `delais` : ce sont les constats de l'annexe et de la synthèse validée. Ils ne sont **pas** recopiés ici : on les transcrit, chacun avec ses sources.
  - **Index :** `index.ts` exporte `BIBLIOTHEQUE`. Au chargement du module, il lève une erreur si une méthode est invalide, en appelant `validerMethode`.

- [ ] **Étape 4 : lancer les tests pour vérifier qu'ils passent**
  - Commande : `npx vitest run server/services/methodes/bibliotheque`
  - Résultat attendu : PASS.

- [ ] **Étape 5 : commit**
  - `git commit -m "feat(methodes): première méthode, premier client agence créative"`

---

### Tâche 3 : adaptation au point de départ

**Fichiers :**
- Créer : `server/services/methodes/adapter.ts`
- Test : `server/services/methodes/adapter.test.ts`

**Interfaces :**
- Consomme : `Methode`, `Levier`, `PointDeDepart` (tâche 1).
- Produit :
  - `adapterAuPointDeDepart(m: Methode, depart: PointDeDepart, ajouts?: Levier[]): MethodeAdaptee` ;
  - `MethodeAdaptee = { methodeId: string; version: number; etapes: Etape[]; leviers: Levier[]; ecartes: { id: string; raison: string }[]; avertissements: string[] }`.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
const m = BIBLIOTHEQUE.find((x) => x.id === "premier-client-agence-creative")!;
it("sans réseau, le levier réseau existant est écarté avec sa raison", () => {
  const a = adapterAuPointDeDepart(m, { reseau: false });
  expect(a.leviers.some((l) => l.id === "reseau-existant")).toBe(false);
  expect(a.ecartes).toContainEqual({ id: "reseau-existant", raison: expect.stringMatching(/réseau/) });
});
it("condition inconnue (absente du point de départ) : levier gardé", () =>
  expect(adapterAuPointDeDepart(m, {}).leviers.some((l) => l.id === "reseau-existant")).toBe(true));
it("les ajouts de l'utilisateur sont intégrés", () => {
  const reels = { id: "reels", nom: "Réels", cadence: { min: 1, max: 1, par: "semaine", unite: "réel" }, dependDe: [], declenche: [], critique: true, sources: [], nonSource: true } as const;
  expect(adapterAuPointDeDepart(m, {}, [reels as any]).leviers.map((l) => l.id)).toContain("reels");
});
it("un écarté dont d'autres dépendent : le lien est retiré et un avertissement est émis", () => {
  const mm = structuredClone(m); mm.leviers.find((l) => l.id === "presse")!.dependDe.push("reseau-existant");
  const a = adapterAuPointDeDepart(mm, { reseau: false });
  expect(a.leviers.find((l) => l.id === "presse")?.dependDe).not.toContain("reseau-existant");
  expect(a.avertissements.join(" ")).toMatch(/presse/);
});
it("ne modifie jamais la méthode de la bibliothèque", () => {
  const avant = JSON.stringify(m); adapterAuPointDeDepart(m, { reseau: false }); expect(JSON.stringify(m)).toBe(avant);
});
```

- [ ] **Étape 2 : lancer les tests pour vérifier qu'ils échouent**
  - Commande : `npx vitest run server/services/methodes/adapter.test.ts`
  - Résultat attendu : FAIL.

- [ ] **Étape 3 : écrire `adapterAuPointDeDepart`**
  - Un levier est écarté seulement si l'une de ses conditions `requiert` vaut explicitement `false` dans le point de départ.
  - Un ajout qui porte le même id qu'un levier existant le remplace.
  - La fonction travaille sur une copie profonde de la méthode.

- [ ] **Étape 4 : lancer les tests pour vérifier qu'ils passent**
  - Commande : `npx vitest run server/services/methodes/adapter.test.ts`
  - Résultat attendu : PASS, 5 tests sur 5.

- [ ] **Étape 5 : commit**
  - `git commit -m "feat(methodes): adaptation d'une méthode au point de départ"`

---

### Tâche 4 : famille d'un objectif et choix de la méthode

**Fichiers :**
- Créer : `server/services/methodes/choisir.ts`
- Test : `server/services/methodes/choisir.test.ts`

**Interfaces :**
- Consomme : `FAMILLES`, `Famille` (tâche 1) ; `methodesDeLaFamille` (tâche 2).
- Produit :
  - `lireFamille(raw: string | null | undefined): Famille | null`, fonction pure ;
  - `DepsChoix = { iaBloquee: (userId: string) => Promise<boolean>; demanderIA: (a: { userId: string; projectId: number | null; consigne: string }) => Promise<string> }` ;
  - `familleDeLObjectif(o: { userId: string; projectId: number | null; titre: string; description?: string | null }, deps: DepsChoix): Promise<Famille | null>` ;
  - `choisirMethode(o: { …mêmes champs… }, deps: DepsChoix): Promise<{ famille: Famille; methode: Methode | null } | null>` ;
  - `depsChoix: DepsChoix`, les dépendances réelles. Elles appellent `isAiBlocked` et `callClaudeWithContext` avec `CLAUDE_MODELS.fast`, `max_tokens: 10` et `temperature: 0`.
- Ce que le lot (b) en fera : `methode: null` avec une famille connue mène à la méthode provisoire (décision 3), et un retour `null` mène à la génération actuelle.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
it("lit une famille connue, même entourée de texte", () => {
  expect(lireFamille("premier_client")).toBe("premier_client");
  expect(lireFamille("Famille : lancer_newsletter.")).toBe("lancer_newsletter");
});
it("famille inconnue ou texte : null", () => {
  expect(lireFamille("premier_contrat")).toBeNull();
  expect(lireFamille("je ne sais pas")).toBeNull();
  expect(lireFamille("aucune")).toBeNull();
});
const deps = (rep: string, bloquee = false) => ({ iaBloquee: vi.fn(async () => bloquee), demanderIA: vi.fn(async () => rep) });
const objectif = { userId: "u", projectId: 15, titre: "Décrocher un premier client dans la mode" };
it("objectif premier client : méthode trouvée", async () => {
  const r = await choisirMethode(objectif, deps("premier_client"));
  expect(r).toMatchObject({ famille: "premier_client", methode: { id: "premier-client-agence-creative" } });
});
it("famille connue sans méthode : methode null (le lot b fera une méthode provisoire)", async () =>
  expect(await choisirMethode(objectif, deps("lancer_newsletter"))).toEqual({ famille: "lancer_newsletter", methode: null }));
it("réponse illisible : null", async () => expect(await choisirMethode(objectif, deps("???"))).toBeNull());
it("budget IA épuisé : aucun appel, null", async () => {
  const d = deps("premier_client", true);
  expect(await choisirMethode(objectif, d)).toBeNull();
  expect(d.demanderIA).not.toHaveBeenCalled();
});
it("erreur de l'IA : null, sans lever", async () => {
  const d = { iaBloquee: async () => false, demanderIA: async () => { throw new Error("down"); } };
  expect(await choisirMethode(objectif, d)).toBeNull();
});
```

- [ ] **Étape 2 : lancer les tests pour vérifier qu'ils échouent**
  - Commande : `npx vitest run server/services/methodes/choisir.test.ts`
  - Résultat attendu : FAIL.

- [ ] **Étape 3 : écrire le module**
  - La consigne liste `FAMILLES` avec une ligne de définition chacune, plus la réponse `aucune`, et demande un seul mot en retour.
  - `lireFamille` reconnaît le premier id de `FAMILLES` présent comme mot entier. Les ids contiennent un `_` : utiliser une regex `(^|[^a-z_])id([^a-z_]|$)`.
  - Si une famille a plusieurs méthodes, on prend la première. Le lot (b) affinera le choix selon le point de départ.

- [ ] **Étape 4 : lancer tout le dossier, puis toute la suite**
  - Commande : `npx vitest run server/services/methodes && npx vitest run`
  - Résultat attendu : PASS, toute la suite verte.

- [ ] **Étape 5 : commit**
  - `git commit -m "feat(methodes): famille d'un objectif et choix de la méthode"`

---

## Lots suivants (un plan chacun, écrit après la livraison du lot précédent)
- **(b)** Plan à rebours et frise, sur `project_milestones` : remplace la proposition d'étapes du fil, méthode provisoire, échéance proposée, fenêtre de 2 semaines.
- **(c)** Déclencheurs (fin de tâche, réponse positive, réel au moins 2 fois la médiane) et rattrapage.
- **(d)** Placement : criticité dans le chef d'orchestre, profil de journée, regroupement, équilibre des leviers.
- **(e)** Apprentissage : heures réelles, résultats, propositions de mise à jour des méthodes.
