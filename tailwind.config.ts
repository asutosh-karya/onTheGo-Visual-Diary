import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "-apple-system", "sans-serif"],
        serif: ["var(--font-serif)", "Georgia", "serif"],
      },
      colors: {
        paper: "#FAF8F5",
        ink: "#1C1917",
        muted: "#78716C",
      },
      boxShadow: {
        polaroid:
          "0 10px 30px -10px rgba(28, 25, 23, 0.14), 0 4px 12px -4px rgba(28, 25, 23, 0.08)",
        "polaroid-hover":
          "0 20px 40px -12px rgba(28, 25, 23, 0.22), 0 8px 16px -6px rgba(28, 25, 23, 0.12)",
      },
      animation: {
        "spin-slow": "spin 8s linear infinite",
        "ambient-drift": "ambientDrift 16s ease-in-out infinite alternate",
        "ambient-float": "ambientFloat 16s ease-in-out infinite",
      },
      keyframes: {
        ambientDrift: {
          "0%": { transform: "scale(1) translate(0%, 0%)" },
          "50%": { transform: "scale(1.12) translate(3%, -2%)" },
          "100%": { transform: "scale(1.06) translate(-2%, 3%)" },
        },
        ambientFloat: {
          "0%, 100%": { transform: "translate3d(0, 0, 0) scale(1)" },
          "50%": { transform: "translate3d(2%, -2%, 0) scale(1.06)" },
        },
      },
    },
  },
  plugins: [],
};

export default config;
