/**
 * Script de pre-build pour copier les assets du brand sélectionné
 * Usage: VITE_BRAND=rdv node scripts/copy-brand-assets.js
 */

import { existsSync, mkdirSync, cpSync, rmSync, readFileSync, writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const brand = process.env.VITE_BRAND || 'default';
const projectRoot = resolve(__dirname, '..');
const sourceDir = resolve(projectRoot, 'brand-assets', brand);
const targetDir = resolve(projectRoot, 'public', 'brand');

console.log(`📦 Copie des assets pour le brand: ${brand}`);

// Vérifier que le dossier source existe
if (!existsSync(sourceDir)) {
  console.error(`❌ Erreur: Le dossier brand-assets/${brand}/ n'existe pas.`);
  console.log(`   Brands disponibles: vérifiez le dossier brand-assets/`);
  process.exit(1);
}

// Nettoyer le dossier cible s'il existe
if (existsSync(targetDir)) {
  rmSync(targetDir, { recursive: true });
  console.log(`🧹 Dossier public/brand/ nettoyé`);
}

// Créer le dossier cible
mkdirSync(targetDir, { recursive: true });

// Copier les assets
cpSync(sourceDir, targetDir, { recursive: true });

console.log(`✅ Assets copiés de brand-assets/${brand}/ vers public/brand/`);

// Les couleurs du brand sont figées au build.
// `accent` et `accentGradient` servent au mode clair, `accentDark` et `highlightDark` au mode sombre.
const DEFAULT_COLORS = { accent: '#007bff', accentGradient: '#40c9ff', accentDark: '#2563eb', highlightDark: '#60a5fa' };

const brandFile = resolve(projectRoot, 'src', 'brands', `${brand}.json`);
const configFile = existsSync(brandFile) ? brandFile : resolve(projectRoot, 'src', 'brands', 'default.json');
const colors: typeof DEFAULT_COLORS = { ...DEFAULT_COLORS, ...JSON.parse(readFileSync(configFile, 'utf8')).colors };

const toRgb = (name: string, hex: string) => {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) {
    console.error(`❌ Erreur: colors.${name} doit être au format #rrggbb (reçu : ${hex})`);
    process.exit(1);
  }
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
};
const toHex = (rgb: number[]) => `#${rgb.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`;

// Le texte des boutons est blanc
for (const name of ['accent', 'accentDark'] as const) {
  const luminance = toRgb(name, colors[name])
    .map((value) => value / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
    .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
  if (1.05 / (luminance + 0.05) < 3) {
    console.warn(`⚠️ colors.${name} (${colors[name]}) est trop clair : le texte blanc des boutons sera peu lisible`);
  }
}

const variables = (fill: 'accent' | 'accentDark', light: 'accentGradient' | 'highlightDark') => `  --brand: ${colors[fill]};
  --brand-strong: ${toHex(toRgb(fill, colors[fill]).map((value) => value * 0.8))};
  --brand-rgb: ${toRgb(fill, colors[fill]).join(' ')};
  --brand-neon: ${colors[light]};
  --brand-neon-rgb: ${toRgb(light, colors[light]).join(' ')};`;
toRgb('highlightDark', colors.highlightDark);

writeFileSync(resolve(projectRoot, 'src', 'styles', 'brand-colors.css'), `/* Généré par scripts/copy-brand-assets.ts depuis src/brands/ : ne pas modifier */
/* Tailwind rendrait \`bg-brand/10\` en aplat opaque avant Safari 16.2 : écrire rgb(var(--brand-rgb)/0.1) */
@theme inline {
  --color-brand: var(--brand);
  --color-brand-strong: var(--brand-strong);
  --color-brand-neon: ${colors.highlightDark};
}

:root {
${variables('accent', 'accentGradient')}
}

body.dark-mode {
${variables('accentDark', 'highlightDark')}
}

/* L'écran spectateur garde les mêmes couleurs dans les deux modes */
body .spectator-view {
${variables('accent', 'accentGradient')}
}
`);

console.log(`🎨 Couleurs : ${colors.accent} (clair), ${colors.accentDark} (sombre)`);
