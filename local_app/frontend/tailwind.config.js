/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,jsx}"
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        brand: {
          50: "#eefbfb",
          100: "#d4f4f6",
          200: "#ade9ee",
          300: "#73d7e0",
          400: "#32bcca",
          500: "#0ea5b0",
          600: "#0d949e",
          700: "#0e7780",
          800: "#115e67",
          900: "#134e56",
        },
        navy: {
          800: "#0f2c3a",
          900: "#0b222d",
          950: "#071922",
        },
      },
      boxShadow: {
        soft: "0 12px 36px -10px rgba(13, 148, 158, 0.14)",
        card: "0 6px 24px -6px rgba(15, 23, 42, 0.06)",
        glow: "0 10px 28px -6px rgba(13, 148, 158, 0.35)",
      },
    },
  },
  plugins: [],
};
