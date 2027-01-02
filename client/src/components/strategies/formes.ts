// Les formes communes des écrans Projets et Stratégie : boutons, champs, cartes, liens.
const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";
const BASE = `inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 py-2 text-center text-[15px] font-semibold transition-colors duration-150 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;
export const BOUTON = `${BASE} border border-[var(--contour)] bg-card text-foreground hover:bg-accent`;
export const BOUTON_FORT = `${BASE} bg-primary text-primary-foreground hover:bg-[var(--lien-survol)]`;
export const LIEN = `inline-flex min-h-[44px] items-center rounded-sm text-left text-[15px] text-primary underline underline-offset-[3px] hover:text-[color:var(--lien-survol)] sm:min-h-[36px] ${FOCUS}`;
export const CHAMP = `block min-h-[46px] w-full rounded-champ border-[1.5px] border-[var(--contour)] bg-card px-3.5 py-2.5 text-[16px] text-foreground ${FOCUS}`;
/** Une réponse à choisir, sur toute sa largeur. */
export const CHOIX = "flex min-h-[48px] cursor-pointer items-start gap-3 rounded-champ border-[1.5px] border-[var(--contour)] bg-card px-4 py-3 has-[:checked]:border-primary has-[:checked]:bg-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring";
export const RADIO = "mt-0.5 h-5 w-5 shrink-0 accent-[var(--primary)]";
export const CONSEIL = "ml-2 inline-block whitespace-nowrap rounded-full bg-accent px-2.5 py-0.5 text-[13px] font-semibold text-[color:var(--salvia-texte)] ring-1 ring-inset ring-[rgb(var(--naya-salvia-rgb)/0.25)]";
export const CARTE = "rounded-carte border border-[color:var(--trait-carte)] bg-card [box-shadow:var(--ombre-carte)]";
export const TITRE_PAGE = "font-accueil text-[27px] text-foreground sm:text-[32px]";
export const GRIS = "text-muted-foreground";
