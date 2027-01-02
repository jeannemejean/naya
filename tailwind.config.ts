import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./client/index.html", "./client/src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        /* Petit Formal Script : logo et grands titres de page (26 px et plus) seulement.
           Cormorant italique : intertitres, chiffres mis en avant, titres de panneaux.
           Questrial partout ailleurs. */
        accueil:    ['var(--police-titre)'],
        intertitre: ['var(--police-accent)'],
        display: ['var(--police-texte)'],
        body:    ['var(--police-texte)'],
        sans:    ['var(--police-texte)'],
        inter:   ['var(--police-texte)'],
        mono:    ['var(--police-mono)'],
      },
      colors: {
        /* ── Palette Naya — namespace direct (brand kit) ── */
        naya: {
          cream:      "rgb(var(--fond-rgb) / <alpha-value>)",
          olive:      "rgb(var(--naya-olive-rgb) / <alpha-value>)",
          sulphur:    "rgb(var(--naya-sulphur-rgb) / <alpha-value>)",
          salvia:     "rgb(var(--naya-salvia-rgb) / <alpha-value>)",
          mauve:      "rgb(var(--naya-mauve-rgb) / <alpha-value>)",
          alerte:     "rgb(var(--naya-alerte-rgb) / <alpha-value>)",
          bon:        "rgb(var(--bon-rgb) / <alpha-value>)",
          "olive-90": "rgb(var(--naya-olive-rgb) / 0.90)",
          "olive-70": "rgb(var(--naya-olive-rgb) / 0.75)",
          "olive-55": "rgb(var(--naya-olive-rgb) / 0.75)", // texte secondaire : ≥ 4,5:1 sur carte et fond
          "olive-35": "var(--voile-35)",
          "olive-18": "var(--voile-18)",
          "olive-10": "var(--voile-10)",
          "olive-06": "var(--voile-06)",
        },

        /* ── Palette principale Naya (legacy) ── */
        cream: {
          DEFAULT: "rgb(var(--fond-rgb) / <alpha-value>)",
          dark:    "var(--creme-fonce)",
          light:   "var(--creme-clair)",
        },
        olive: {
          DEFAULT: "rgb(var(--naya-olive-rgb) / <alpha-value>)",
          light:   "var(--olive-clair)",
          muted:   "var(--olive-doux)",
          faint:   "rgb(var(--naya-olive-rgb) / 0.08)",
        },

        /* ── Accents Sanzo Wada ── */
        sulphur: {
          DEFAULT: "rgb(var(--naya-sulphur-rgb) / <alpha-value>)",
          subtle:  "rgb(var(--naya-sulphur-rgb) / 0.24)",
          text:    "var(--sulphur-texte)",
        },
        salvia: {
          DEFAULT: "rgb(var(--naya-salvia-rgb) / <alpha-value>)",
          subtle:  "rgb(var(--naya-salvia-rgb) / 0.12)",
          text:    "var(--salvia-texte)",
        },
        mauve: {
          DEFAULT: "rgb(var(--naya-mauve-rgb) / <alpha-value>)",
          subtle:  "rgb(var(--naya-mauve-rgb) / 0.12)",
          text:    "var(--mauve-texte)",
        },

        /* ── Variables shadcn/ui ── */
        background:  "var(--background)",
        foreground:  "var(--foreground)",
        card: {
          DEFAULT:    "var(--card)",
          foreground: "var(--card-foreground)",
        },
        popover: {
          DEFAULT:    "var(--popover)",
          foreground: "var(--popover-foreground)",
        },
        primary: {
          DEFAULT:    "var(--primary)",
          foreground: "var(--primary-foreground)",
        },
        secondary: {
          DEFAULT:    "var(--secondary)",
          foreground: "var(--secondary-foreground)",
        },
        muted: {
          DEFAULT:    "var(--muted)",
          foreground: "var(--muted-foreground)",
        },
        accent: {
          DEFAULT:    "var(--accent)",
          foreground: "var(--accent-foreground)",
        },
        destructive: {
          DEFAULT:    "var(--destructive)",
          foreground: "var(--destructive-foreground)",
        },
        border: "var(--border)",
        input:  "var(--input)",
        ring:   "var(--ring)",
        chart: {
          "1": "var(--chart-1)",
          "2": "var(--chart-2)",
          "3": "var(--chart-3)",
          "4": "var(--chart-4)",
          "5": "var(--chart-5)",
        },
        sidebar: {
          DEFAULT:              "var(--sidebar-background)",
          foreground:           "var(--sidebar-foreground)",
          primary:              "var(--sidebar-primary)",
          "primary-foreground": "var(--sidebar-primary-foreground)",
          accent:               "var(--sidebar-accent)",
          "accent-foreground":  "var(--sidebar-accent-foreground)",
          border:               "var(--sidebar-border)",
          ring:                 "var(--sidebar-ring)",
        },

        /* ── Tâches — tons sur fond crème ── */
        task: {
          sulphur: "var(--task-sulphur)",
          salvia:  "var(--task-salvia)",
          mauve:   "var(--task-mauve)",
          olive:   "var(--task-olive)",
        },
      },
      letterSpacing: {
        tight:  "-0.01em",
        normal: "0",
        // Discrètes : plus d'espacement large (spec cocon), noms conservés pour ne rien casser
        wide:    "0.02em",
        wider:   "0.02em",
        widest:  "0.02em",
        xwide:   "0.02em",
        xxwide:  "0.02em",
      },
      borderRadius: {
        none:    "0px",
        xs:      "2px",
        sm:      "4px",
        DEFAULT: "8px",
        md:      "8px",
        lg:      "14px",
        xl:      "22px",
        "2xl":   "28px",
        champ:   "12px",
        carte:   "var(--rayon-carte)",
        bloc:    "28px",
        "3xl":   "36px",
        full:    "9999px",
        pill:    "9999px",
      },
      borderWidth: {
        hair: "0.5px",
        thin: "1px",
        base: "1.5px",
      },
      boxShadow: {
        none:        "none",
        cocon:       "0 8px 24px rgba(90, 65, 30, 0.08)",
        rest:        "0 1px 0 rgb(47 42 34 / 0.06)",
        lift:        "0 8px 24px -16px rgb(47 42 34 / 0.25), 0 2px 6px -3px rgb(47 42 34 / 0.10)",
        panel:       "0 24px 60px -36px rgb(47 42 34 / 0.40)",
        sm:          "0 1px 2px rgba(43, 45, 28, 0.08)",
        DEFAULT:     "0 2px 6px rgba(43, 45, 28, 0.10)",
        md:          "0 4px 12px rgba(43, 45, 28, 0.10)",
        lg:          "0 8px 24px rgba(43, 45, 28, 0.12)",
        xl:          "0 16px 40px rgba(43, 45, 28, 0.14)",
        "2xl":       "0 24px 60px rgba(43, 45, 28, 0.16)",
        card:        "0 1px 3px rgba(43, 45, 28, 0.08)",
        "card-hover":"0 4px 16px rgba(43, 45, 28, 0.12)",
        float:       "0 8px 28px rgba(43, 45, 28, 0.16)",
        inner:       "inset 0 1px 0 rgba(255, 255, 255, 0.6)",
      },
      transitionTimingFunction: {
        quiet: "cubic-bezier(0.25, 0.1, 0.25, 1)",
        out:   "cubic-bezier(0.16, 1, 0.3, 1)",
      },
      transitionDuration: {
        fast: "140ms",
        base: "240ms",
        slow: "420ms",
      },
      backgroundImage: {
        "naya-paper":
          "radial-gradient(rgb(47 42 34 / 0.025) 1px, transparent 1px), radial-gradient(rgb(47 42 34 / 0.018) 1px, transparent 1px)",
      },
      backgroundSize: {
        "naya-paper": "3px 3px, 7px 7px",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to:   { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to:   { height: "0" },
        },
        "fade-up": {
          "0%":   { opacity: "0", transform: "translateY(4px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "fade-in": {
          from: { opacity: "0" },
          to:   { opacity: "1" },
        },
        "scale-in": {
          from: { opacity: "0", transform: "scale(0.97)" },
          to:   { opacity: "1", transform: "scale(1)" },
        },
        "slide-left": {
          from: { opacity: "0", transform: "translateX(-12px)" },
          to:   { opacity: "1", transform: "translateX(0)" },
        },
        "slide-up": {
          from: { opacity: "0", transform: "translateY(12px)" },
          to:   { opacity: "1", transform: "translateY(0)" },
        },
        "pulse-soft": {
          "0%, 100%": { opacity: "1" },
          "50%":      { opacity: "0.6" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up":   "accordion-up 0.2s ease-out",
        "fade-up":        "fade-up 240ms cubic-bezier(0.25, 0.1, 0.25, 1) both",
        "fade-in":        "fade-in 0.2s ease both",
        "scale-in":       "scale-in 0.2s cubic-bezier(0.22, 1, 0.36, 1) both",
        "slide-left":     "slide-left 0.25s cubic-bezier(0.22, 1, 0.36, 1) both",
        "slide-up":       "slide-up 0.3s cubic-bezier(0.22, 1, 0.36, 1) both",
        "pulse-soft":     "pulse-soft 2s ease-in-out infinite",
      },
    },
  },
  plugins: [require("tailwindcss-animate"), require("@tailwindcss/typography")],
} satisfies Config;
