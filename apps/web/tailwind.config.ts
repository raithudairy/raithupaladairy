import type { Config } from 'tailwindcss';
import forms from '@tailwindcss/forms';
import { tailwindPreset } from '@raithupaladairy/ui-tokens/tailwind-preset';

const config: Config = {
  presets: [tailwindPreset],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  plugins: [forms],
};

export default config;
