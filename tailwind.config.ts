import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#0B0C0E',
        panel: '#121418',
        control: {
          DEFAULT: '#1A1D24',
          hover: '#222630',
        },
        hairline: 'rgba(255, 255, 255, 0.07)',
        'border-active': 'rgba(255, 255, 255, 0.16)',
        text: {
          primary: '#F3F4F6',
          secondary: '#8B92A0',
          muted: '#525866',
        },
        accent: {
          DEFAULT: '#F59E0B',
          hover: '#D97706',
        },
        status: {
          ready: '#10B981',
          danger: '#EF4444',
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['JetBrains Mono', 'Cascadia Code', 'monospace'],
      },
      borderRadius: {
        control: '4px',
        card: '6px',
      },
      transitionDuration: {
        studio: '100ms',
      },
    },
  },
  plugins: [],
};

export default config;
