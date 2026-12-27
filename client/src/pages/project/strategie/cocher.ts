// PUR. Une tâche cochée se voit tout de suite : la page n'attend pas la relecture du serveur.
import type { VueStrategie } from "@shared/strategie/vue";

export function cocherDansLaVue(vue: VueStrategie, id: number): VueStrategie {
  const visee = vue.etapes.flatMap((e) => e.taches).find((t) => t.id === id);
  if (!visee) return vue;
  const faite = !visee.faite, pas = faite ? 1 : -1, m = vue.miseEnPlace;
  const derniere = m?.semaines.at(-1);
  return {
    ...vue,
    etapes: vue.etapes.map((e) => (!e.taches.includes(visee) ? e : {
      ...e, faites: e.faites + pas,
      taches: e.taches.map((t) => (t !== visee ? t : { id: t.id, titre: t.titre, cle: t.cle, faite, quand: faite ? { jour: vue.aujourdhui } : t.quand })),
    })),
    miseEnPlace: m && {
      ...m, faites: m.faites + pas, retard: Math.max(0, m.retard - (visee.retard && faite ? 1 : 0)),
      semaines: derniere ? [...m.semaines.slice(0, -1), { ...derniere, faites: derniere.faites + pas }] : m.semaines,
    },
  };
}
