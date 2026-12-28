import {
  argbFromHex,
  Hct,
  hexFromArgb,
  MaterialDynamicColors,
  SchemeContent,
  SchemeExpressive,
  SchemeFidelity,
  SchemeMonochrome,
  SchemeNeutral,
  SchemeTonalSpot,
  SchemeVibrant,
  type DynamicScheme,
} from '@material/material-color-utilities';

export type DynamicSchemeVariant =
  | 'tonal_spot'
  | 'expressive'
  | 'vibrant'
  | 'neutral'
  | 'monochrome'
  | 'fidelity'
  | 'content';

export type MotionPhysicsMode = 'expressive' | 'standard';

export interface OfficialM3Colors {
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  primaryFixed: string;
  primaryFixedDim: string;
  onPrimaryFixed: string;
  onPrimaryFixedVariant: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  onTertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  surface: string;
  surfaceDim: string;
  surfaceBright: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  onSurface: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  inverseSurface: string;
  inverseOnSurface: string;
  inversePrimary: string;
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  scrim: string;
}

export interface WallpaperTheme {
  id: string;
  name: string;
  seed: string;
  variant: DynamicSchemeVariant;
  wallpaper: string;
  alt: string;
}

export const WALLPAPER_THEMES: WallpaperTheme[] = [
  {
    id: 'iris',
    name: 'Iris translúcido',
    seed: '#4260A8',
    variant: 'expressive',
    wallpaper: '/src/assets/images/wallpaper_iris_sculpted_1798309919096.jpg',
    alt: 'Cintas de cristal esmerilado en tonos iris',
  },
  {
    id: 'salvia',
    name: 'Salvia mate',
    seed: '#3F6F58',
    variant: 'tonal_spot',
    wallpaper: '/src/assets/images/wallpaper_sage_botanical_1798309918704.jpg',
    alt: 'Eucalipto y vidrio marino mate en tono salvia',
  },
  {
    id: 'terracota',
    name: 'Arcilla solar',
    seed: '#A15A3E',
    variant: 'expressive',
    wallpaper: '/src/assets/images/wallpaper_terracotta_dune_1798309920154.jpg',
    alt: 'Arquitectura curva de arcilla cálida y travertino',
  },
];

export const SCHEME_VARIANT_META: Array<{
  id: DynamicSchemeVariant;
  label: string;
  desc: string;
}> = [
  { id: 'expressive', label: 'Expressive', desc: 'Matiz desacoplado, contraste alegre' },
  { id: 'tonal_spot', label: 'Tonal Spot', desc: 'Predeterminado equilibrado de Pixel' },
  { id: 'vibrant', label: 'Vibrant', desc: 'Croma máximo en acentos y contenedores' },
  { id: 'neutral', label: 'Neutral', desc: 'Superficies serenas de baja saturación' },
  { id: 'monochrome', label: 'Monochrome', desc: 'Escala de grises de alto rigor' },
  { id: 'fidelity', label: 'Fidelity', desc: 'Fiel al tono exacto del fondo' },
  { id: 'content', label: 'Content', desc: 'Adaptado a carátulas y medios' },
];

export const SEED_SWATCHES = [
  { name: 'Iris', hex: '#4260A8' },
  { name: 'Salvia', hex: '#3F6F58' },
  { name: 'Terracota', hex: '#A15A3E' },
  { name: 'Orquídea', hex: '#7D4E85' },
  { name: 'Cobalto', hex: '#1F6A80' },
  { name: 'Ámbar', hex: '#9A6E1B' },
];

const mdc = new MaterialDynamicColors();

/**
 * Generates an OFFICIAL Material 3 Expressive (2025 Spec) Dynamic Color Scheme
 * using Google's @material/material-color-utilities HCT engine.
 */
export function buildOfficialScheme(
  seedHex: string,
  isDark: boolean,
  variant: DynamicSchemeVariant,
  contrastLevel: number
): { colors: OfficialM3Colors; raw: DynamicScheme; seedHct: Hct } {
  const safeHex = /^#[0-9a-fA-F]{6}$/.test(seedHex) ? seedHex : '#4260A8';
  const seedHct = Hct.fromInt(argbFromHex(safeHex));
  const spec = '2025' as const;

  let raw: DynamicScheme;
  switch (variant) {
    case 'expressive':
      raw = new SchemeExpressive(seedHct, isDark, contrastLevel, spec);
      break;
    case 'vibrant':
      raw = new SchemeVibrant(seedHct, isDark, contrastLevel, spec);
      break;
    case 'neutral':
      raw = new SchemeNeutral(seedHct, isDark, contrastLevel, spec);
      break;
    case 'monochrome':
      raw = new SchemeMonochrome(seedHct, isDark, contrastLevel, spec);
      break;
    case 'fidelity':
      raw = new SchemeFidelity(seedHct, isDark, contrastLevel, spec);
      break;
    case 'content':
      raw = new SchemeContent(seedHct, isDark, contrastLevel, spec);
      break;
    case 'tonal_spot':
    default:
      raw = new SchemeTonalSpot(seedHct, isDark, contrastLevel, spec);
      break;
  }

  const pick = (dc: ReturnType<typeof mdc.primary>) => hexFromArgb(dc.getArgb(raw));

  const colors: OfficialM3Colors = {
    primary: pick(mdc.primary()),
    onPrimary: pick(mdc.onPrimary()),
    primaryContainer: pick(mdc.primaryContainer()),
    onPrimaryContainer: pick(mdc.onPrimaryContainer()),
    primaryFixed: pick(mdc.primaryFixed()),
    primaryFixedDim: pick(mdc.primaryFixedDim()),
    onPrimaryFixed: pick(mdc.onPrimaryFixed()),
    onPrimaryFixedVariant: pick(mdc.onPrimaryFixedVariant()),
    secondary: pick(mdc.secondary()),
    onSecondary: pick(mdc.onSecondary()),
    secondaryContainer: pick(mdc.secondaryContainer()),
    onSecondaryContainer: pick(mdc.onSecondaryContainer()),
    tertiary: pick(mdc.tertiary()),
    onTertiary: pick(mdc.onTertiary()),
    tertiaryContainer: pick(mdc.tertiaryContainer()),
    onTertiaryContainer: pick(mdc.onTertiaryContainer()),
    surface: pick(mdc.surface()),
    surfaceDim: pick(mdc.surfaceDim()),
    surfaceBright: pick(mdc.surfaceBright()),
    surfaceContainerLowest: pick(mdc.surfaceContainerLowest()),
    surfaceContainerLow: pick(mdc.surfaceContainerLow()),
    surfaceContainer: pick(mdc.surfaceContainer()),
    surfaceContainerHigh: pick(mdc.surfaceContainerHigh()),
    surfaceContainerHighest: pick(mdc.surfaceContainerHighest()),
    onSurface: pick(mdc.onSurface()),
    onSurfaceVariant: pick(mdc.onSurfaceVariant()),
    outline: pick(mdc.outline()),
    outlineVariant: pick(mdc.outlineVariant()),
    inverseSurface: pick(mdc.inverseSurface()),
    inverseOnSurface: pick(mdc.inverseOnSurface()),
    inversePrimary: pick(mdc.inversePrimary()),
    error: pick(mdc.error()),
    onError: pick(mdc.onError()),
    errorContainer: pick(mdc.errorContainer()),
    onErrorContainer: pick(mdc.onErrorContainer()),
    scrim: pick(mdc.scrim()),
  };

  return { colors, raw, seedHct };
}

export function applyOfficialTheme(
  colors: OfficialM3Colors,
  isDark: boolean,
  blurPx: number,
  motionMode: MotionPhysicsMode
): void {
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);

  const vars: Record<string, string> = {
    '--md-sys-color-primary': colors.primary,
    '--md-sys-color-on-primary': colors.onPrimary,
    '--md-sys-color-primary-container': colors.primaryContainer,
    '--md-sys-color-on-primary-container': colors.onPrimaryContainer,
    '--md-sys-color-primary-fixed': colors.primaryFixed,
    '--md-sys-color-primary-fixed-dim': colors.primaryFixedDim,
    '--md-sys-color-on-primary-fixed': colors.onPrimaryFixed,
    '--md-sys-color-on-primary-fixed-variant': colors.onPrimaryFixedVariant,
    '--md-sys-color-secondary': colors.secondary,
    '--md-sys-color-on-secondary': colors.onSecondary,
    '--md-sys-color-secondary-container': colors.secondaryContainer,
    '--md-sys-color-on-secondary-container': colors.onSecondaryContainer,
    '--md-sys-color-tertiary': colors.tertiary,
    '--md-sys-color-on-tertiary': colors.onTertiary,
    '--md-sys-color-tertiary-container': colors.tertiaryContainer,
    '--md-sys-color-on-tertiary-container': colors.onTertiaryContainer,
    '--md-sys-color-surface': colors.surface,
    '--md-sys-color-surface-dim': colors.surfaceDim,
    '--md-sys-color-surface-bright': colors.surfaceBright,
    '--md-sys-color-surface-container-lowest': colors.surfaceContainerLowest,
    '--md-sys-color-surface-container-low': colors.surfaceContainerLow,
    '--md-sys-color-surface-container': colors.surfaceContainer,
    '--md-sys-color-surface-container-high': colors.surfaceContainerHigh,
    '--md-sys-color-surface-container-highest': colors.surfaceContainerHighest,
    '--md-sys-color-on-surface': colors.onSurface,
    '--md-sys-color-on-surface-variant': colors.onSurfaceVariant,
    '--md-sys-color-outline': colors.outline,
    '--md-sys-color-outline-variant': colors.outlineVariant,
    '--md-sys-color-inverse-surface': colors.inverseSurface,
    '--md-sys-color-inverse-on-surface': colors.inverseOnSurface,
    '--md-sys-color-inverse-primary': colors.inversePrimary,
    '--md-sys-color-error': colors.error,
    '--md-sys-color-on-error': colors.onError,
    '--md-sys-color-error-container': colors.errorContainer,
    '--md-sys-color-on-error-container': colors.onErrorContainer,
    '--md-sys-color-scrim': colors.scrim,
    '--a17-blur-px': `${blurPx}px`,
  };

  Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));

  // Official Material 3 Expressive & Standard effects springs (critically damped ζ=1.0, never overshoot)
  root.style.setProperty('--md-sys-motion-spring-fast-effects', 'cubic-bezier(0.31, 0.94, 0.34, 1.0)');
  root.style.setProperty('--md-sys-motion-spring-default-effects', 'cubic-bezier(0.34, 0.80, 0.34, 1.0)');
  root.style.setProperty('--md-sys-motion-spring-slow-effects', 'cubic-bezier(0.34, 0.88, 0.34, 1.0)');
  root.style.setProperty('--md-sys-motion-dur-fast-effects', '150ms');
  root.style.setProperty('--md-sys-motion-dur-default-effects', '200ms');
  root.style.setProperty('--md-sys-motion-dur-slow-effects', '300ms');

  if (motionMode === 'expressive') {
    // Official M3 Expressive spatial springs: fast(ζ=0.6,k=800), default(ζ=0.8,k=380), slow(ζ=0.8,k=200)
    root.style.setProperty('--md-sys-motion-spring-fast-spatial', 'cubic-bezier(0.42, 1.67, 0.21, 0.90)');
    root.style.setProperty('--md-sys-motion-spring-default-spatial', 'cubic-bezier(0.38, 1.21, 0.22, 1.00)');
    root.style.setProperty('--md-sys-motion-spring-slow-spatial', 'cubic-bezier(0.39, 1.29, 0.35, 0.98)');
    root.style.setProperty('--md-sys-motion-dur-fast', '350ms');
    root.style.setProperty('--md-sys-motion-dur-default', '500ms');
    root.style.setProperty('--md-sys-motion-dur-slow', '650ms');
  } else {
    // Official M3 Standard spatial springs: minimal overshoot (ζ=0.9)
    root.style.setProperty('--md-sys-motion-spring-fast-spatial', 'cubic-bezier(0.27, 1.06, 0.18, 1.00)');
    root.style.setProperty('--md-sys-motion-spring-default-spatial', 'cubic-bezier(0.27, 1.06, 0.18, 1.00)');
    root.style.setProperty('--md-sys-motion-spring-slow-spatial', 'cubic-bezier(0.27, 1.06, 0.18, 1.00)');
    root.style.setProperty('--md-sys-motion-dur-fast', '350ms');
    root.style.setProperty('--md-sys-motion-dur-default', '500ms');
    root.style.setProperty('--md-sys-motion-dur-slow', '750ms');
  }
}

export { hexFromArgb };
