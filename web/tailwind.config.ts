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
          50: '#EEF0FF',
          100: '#E1E4FF',
          500: '#6366F1',
          600: '#4F46E5',
          700: '#4338CA',
        },
        accent: {
          DEFAULT: '#7C3AED',
        },
        success: { DEFAULT: '#16A34A', bg: '#DCFCE7' },
        warning: { DEFAULT: '#D97706', bg: '#FEF3C7' },
        info: { DEFAULT: '#2563EB', bg: '#DBEAFE' },
        danger: { DEFAULT: '#DC2626', bg: '#FEE2E2' },
        question: { DEFAULT: '#7C3AED', bg: '#EDE9FE' },
        'neutral-status': { DEFAULT: '#64748B', bg: '#E2E8F0' },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        sm: '6px',
        md: '8px',
        lg: '12px',
        xl: '16px',
        '2xl': '20px',
        '3xl': '28px',
      },
      boxShadow: {
        card: '0 1px 2px rgba(16,24,40,0.04), 0 1px 3px rgba(16,24,40,0.06)',
        soft: '0 8px 24px -8px rgba(16,24,40,0.14)',
        floating: '0 24px 64px -24px rgba(10,14,20,0.35)',
      },
    },
  },
  plugins: [],
} satisfies Config;
