import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        term: {
          bg: "#0a0d10",
          panel: "#0e1318",
          panel2: "#11171d",
          border: "#1c242c",
          border2: "#242e37",
          text: "#c9d1d9",
          dim: "#6b7684",
          up: "#1fbf75",
          updim: "#12331f",
          down: "#e5484d",
          downdim: "#3a1518",
          amber: "#e0a72c",
          accent: "#2f81f7",
        },
      },
      fontFamily: {
        mono: [
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Consolas",
          "monospace",
        ],
      },
      fontSize: {
        xxs: ["0.6875rem", { lineHeight: "0.875rem" }],
      },
      keyframes: {
        "flash-up": {
          "0%": { backgroundColor: "rgba(31,191,117,0.55)" },
          "100%": { backgroundColor: "transparent" },
        },
        "flash-down": {
          "0%": { backgroundColor: "rgba(229,72,77,0.55)" },
          "100%": { backgroundColor: "transparent" },
        },
      },
      animation: {
        "flash-up": "flash-up 420ms ease-out",
        "flash-down": "flash-down 420ms ease-out",
      },
    },
  },
  plugins: [],
};

export default config;
