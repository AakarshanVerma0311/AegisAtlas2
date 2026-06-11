/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        safequest: {
          bg: "#080b11",
          panel: "#0f172a",
          card: "rgba(15, 23, 42, 0.65)",
          blue: "#3b82f6",
          green: "#10b981",
          yellow: "#f59e0b",
          orange: "#ea580c",
          red: "#ef4444",
          border: "rgba(255, 255, 255, 0.06)",
        }
      },
      fontFamily: {
        sans: ["Inter", "sans-serif"],
        display: ["Outfit", "sans-serif"],
      },
      boxShadow: {
        glass: "0 8px 32px 0 rgba(0, 0, 0, 0.37)",
        "blue-glow": "0 0 15px rgba(59, 130, 246, 0.35)",
        "red-glow": "0 0 15px rgba(239, 68, 68, 0.35)",
        "yellow-glow": "0 0 15px rgba(245, 158, 11, 0.35)",
      }
    },
  },
  plugins: [],
}
