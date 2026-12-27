// Les formes communes des écrans Projets et Stratégie : boutons, champs, cartes, liens.
const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";
const BASE = `inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 py-2 text-center text-[15px] font-semibold transition-colors duration-150 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;
export const BOUTON = `${BASE} border border-[var(--contour)] bg-card text-foreground hover:bg-accent`;
export const BOUTON_FORT = `${BASE} bg-primary text-primary-foreground hover:bg-[#2D4683]`;
export const LIEN = `inline-flex min-h-[44px] items-center rounded-sm text-left text-[15px] text-primary underline underline-offset-[3px] hover:text-[#2D4683] sm:min-h-[36px] ${FOCUS}`;
export const CHAMP = `block min-h-[46px] w-full rounded-champ border-[1.5px] border-[var(--contour)] bg-card px-3.5 py-2.5 text-[16px] text-foreground ${FOCUS}`;
export const CARTE = "rounded-carte border border-[rgba(34,39,58,0.14)] bg-card";
export const TITRE_PAGE = "font-accueil text-[27px] text-foreground sm:text-[32px]";
export const GRIS = "text-muted-foreground";
