import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bordeaux: {
          DEFAULT: "var(--color-primary-bordeaux)",
          soft: "var(--color-primary-bordeaux-2)"
        },
        surface: {
          warm: "var(--color-surface-warm-beige)",
          cream: "var(--color-surface-cream)"
        },
        ink: {
          charcoal: "var(--color-ink-charcoal)"
        },
        accent: {
          gold: "var(--color-accent-soft-gold)"
        },
        border: {
          muted: "var(--color-border-muted)"
        },
        success: {
          deep: "var(--color-success-deep)"
        },
        danger: {
          wine: "var(--color-danger-wine)"
        }
      },
      fontFamily: {
        sans: ["var(--font-interface)", "Segoe UI", "sans-serif"],
        serif: ["var(--font-display)", "Georgia", "serif"]
      },
      boxShadow: {
        panel: "0 18px 48px rgba(43, 32, 30, 0.12)"
      }
    }
  },
  plugins: []
};

export default config;

