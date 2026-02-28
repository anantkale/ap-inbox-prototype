/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/app/**/*.{ts,tsx}',
    './src/components/**/*.{ts,tsx}',
    './src/lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        app: {
          bg: '#f5f6f8',
          card: '#ffffff',
          border: '#e7e8ec',
          sidebar: '#3f3a38',
          text: '#16181d',
          muted: '#6b7280',
          blue: '#2563eb',
        },
      },
      boxShadow: {
        soft: '0 1px 2px rgba(16,24,40,0.05), 0 0 0 1px rgba(16,24,40,0.04)',
      },
    },
  },
  plugins: [],
};
