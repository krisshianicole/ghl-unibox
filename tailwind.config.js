/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ccm: {
          bg:      '#060609',
          card:    '#0f0f1a',
          muted:   '#1a1a2e',
          primary: '#205cff',
          'primary-hover': '#1a4ed8',
        },
      },
      fontFamily: {
        sans: ['Space Grotesk', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
