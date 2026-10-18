import type { Config } from 'tailwindcss';

export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: { 950: '#050816', 900: '#0a1030', 800: '#111a45', 700: '#1a2660', 600: '#253378' },
        gold: { 200: '#fff1c2', 300: '#ffe08a', 400: '#f8c94a', 500: '#e5ac1f', 600: '#b98510' },
        felt: { 900: '#03311f', 800: '#05472d', 700: '#086640', 600: '#0b8553', 500: '#10a566' },
        line: { 1: '#38bdf8', 2: '#c084fc', 3: '#fb923c' },
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'ui-rounded', 'system-ui', '-apple-system', '"Segoe UI"', 'Roboto', 'sans-serif'],
        display: ['var(--font-display)', 'Georgia', 'serif'],
      },
      boxShadow: {
        glow: '0 0 24px rgba(248, 201, 74, 0.55)',
        card: '0 2px 2px rgba(0,0,0,0.25), 0 6px 14px rgba(0,0,0,0.45)',
      },
    },
  },
  plugins: [],
} satisfies Config;
