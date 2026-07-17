import type { Config } from 'tailwindcss';

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        neutral: {
          50: '#F7F8FA',
          100: '#EEF0F3',
          200: '#DEE2E7',
          300: '#C4CAD2',
          400: '#99A2AE',
          500: '#6B7685',
          600: '#47515F',
          700: '#2B3340',
          800: '#1B212C',
          900: '#12161F',
          950: '#0A0E14',
        },
        primary: {
          100: '#E4EEF2',
          500: '#2B7391',
          600: '#1C5573',
          700: '#133A52',
        },
        accent: {
          DEFAULT: '#C1622D',
        },
        success: { DEFAULT: '#15803D', bg: '#DCFCE7' },
        warning: { DEFAULT: '#B45309', bg: '#FEF3C7' },
        info: { DEFAULT: '#1D4ED8', bg: '#DBEAFE' },
        danger: { DEFAULT: '#B91C1C', bg: '#FEE2E2' },
        question: { DEFAULT: '#6D28D9', bg: '#EDE9FE' },
        'neutral-status': { DEFAULT: '#475569', bg: '#E2E8F0' },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['"Space Grotesk"', '"Inter"', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        sm: '6px',
        md: '8px',
      },
    },
  },
  plugins: [],
} satisfies Config;
