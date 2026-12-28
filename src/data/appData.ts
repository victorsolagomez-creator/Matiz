export type AppSection = 'inicio' | 'componentes' | 'formas' | 'tipografia';
export type HandoffDevice = 'movil' | 'plegable' | 'tablet';

export interface WorkspaceTask {
  id: string;
  title: string;
  due: string;
  area: string;
  done: boolean;
}

export interface WorkspaceNote {
  id: string;
  title: string;
  body: string;
  updatedAt: string;
  locked: boolean;
}

export interface MediaLyricLine {
  atPct: number;
  text: string;
  timeSec?: number;
}

export interface MediaTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  cover: string;
  url?: string;
  isLocal?: boolean;
  isHiRes?: boolean;
  synthProfile?: 'refraccion' | 'horizonte' | 'patio';
  lyrics?: MediaLyricLine[];
}

export const INITIAL_TASKS: WorkspaceTask[] = [
  {
    id: 't1',
    title: 'Revisar curvas de resorte del menú flotante',
    due: 'Hoy · 16:00',
    area: 'Movimiento',
    done: true,
  },
  {
    id: 't2',
    title: 'Ajustar opacidad del cristal en modo oscuro',
    due: 'Hoy · 18:30',
    area: 'Superficies',
    done: false,
  },
  {
    id: 't3',
    title: 'Probar transición Continuar en tablet',
    due: 'Mañana',
    area: 'Adaptativo',
    done: false,
  },
  {
    id: 't4',
    title: 'Validar contraste AA en paletas cálidas',
    due: 'Viernes',
    area: 'Color dinámico',
    done: false,
  },
];

export const INITIAL_NOTES: WorkspaceNote[] = [
  {
    id: 'n1',
    title: 'Jerarquía visual en Android 17',
    body: 'Combinar superficies sólidas con capas translúcidas en el panel de ajustes rápidos y el control de volumen para reforzar la profundidad contextual.',
    updatedAt: 'Actualizado hace 18 min',
    locked: false,
  },
  {
    id: 'n2',
    title: 'Notas de lanzamiento internas',
    body: 'Recordar revisar los radios anidados en botones divididos y activar el bloqueo nativo para documentos personales antes de la presentación.',
    updatedAt: 'Actualizado ayer',
    locked: true,
  },
  {
    id: 'n3',
    title: 'Claves de diseño rápido',
    body: 'Usar 60% lienzo neutro, 30% contenedores tonales y 10% color de acento. Las formas expresivas se reservan para estados clave y avatares.',
    updatedAt: 'Actualizado el martes',
    locked: false,
  },
];

export const MEDIA_TRACKS: MediaTrack[] = [
  {
    id: 'm1',
    title: 'Refracción en calma',
    artist: 'Estudio Nexo',
    album: 'Superficies 17',
    durationSec: 214,
    cover: '/src/assets/images/album_cover_ambient_1798309920513.jpg',
    synthProfile: 'refraccion',
    lyrics: [
      { atPct: 0, text: 'Primera luz sobre el cristal templado' },
      { atPct: 16, text: 'Ondas suaves miden el compás' },
      { atPct: 33, text: 'Tonos profundos que acompañan la tarde' },
      { atPct: 50, text: 'Un silencio limpio entre cada acorde' },
      { atPct: 68, text: 'Capas translúcidas flotan en el aire' },
      { atPct: 84, text: 'Vuelve la calma al final del ciclo' },
    ],
  },
  {
    id: 'm2',
    title: 'Línea de horizonte',
    artist: 'Clara Soria',
    album: 'Tonos de papel',
    durationSec: 186,
    cover: '/src/assets/images/wallpaper_iris_sculpted_1798309919096.jpg',
    synthProfile: 'horizonte',
    lyrics: [
      { atPct: 0, text: 'Cielo de lavanda en la ventana' },
      { atPct: 20, text: 'El eco largo de una tarde clara' },
      { atPct: 40, text: 'Pasos lentos sobre piedra fría' },
      { atPct: 60, text: 'Luz oblicua dibujando el borde' },
      { atPct: 80, text: 'Todo se detiene en el horizonte' },
    ],
  },
  {
    id: 'm3',
    title: 'Patio de arcilla',
    artist: 'Bruno Valdés',
    album: 'Luz oblicua',
    durationSec: 242,
    cover: '/src/assets/images/wallpaper_terracotta_dune_1798309920154.jpg',
    synthProfile: 'patio',
    lyrics: [
      { atPct: 0, text: 'Calor sereno en la pared de tierra' },
      { atPct: 18, text: 'Sombras cortas cruzan la galería' },
      { atPct: 38, text: 'Madera tibia y agua en la fuente' },
      { atPct: 58, text: 'Respira lento el aire de la siesta' },
      { atPct: 78, text: 'Cae la noche con pulso constante' },
    ],
  },
];

export interface TypeScaleRow {
  token: string;
  role: string;
  sample: string;
  sizePx: number;
  lineHeightPx: number;
  baseWeight: number;
  emphWeight: number;
  tracking: string;
  font: 'display' | 'sans';
}

export const TYPE_SCALE: TypeScaleRow[] = [
  {
    token: 'display-large',
    role: 'Display grande',
    sample: 'Superficies con pulso propio',
    sizePx: 48,
    lineHeightPx: 54,
    baseWeight: 400,
    emphWeight: 700,
    tracking: '-0.025em',
    font: 'display',
  },
  {
    token: 'headline-large',
    role: 'Titular grande',
    sample: 'Color dinámico y forma adaptable',
    sizePx: 32,
    lineHeightPx: 38,
    baseWeight: 400,
    emphWeight: 700,
    tracking: '-0.02em',
    font: 'display',
  },
  {
    token: 'title-large',
    role: 'Título grande',
    sample: 'Continuidad entre móvil, plegable y tablet',
    sizePx: 22,
    lineHeightPx: 28,
    baseWeight: 400,
    emphWeight: 600,
    tracking: '-0.01em',
    font: 'display',
  },
  {
    token: 'body-large',
    role: 'Cuerpo grande',
    sample: 'Los controles responden con resortes calibrados y desenfoque en tiempo real para mantener el contexto visible.',
    sizePx: 16,
    lineHeightPx: 24,
    baseWeight: 400,
    emphWeight: 500,
    tracking: '0em',
    font: 'sans',
  },
  {
    token: 'label-large',
    role: 'Etiqueta grande',
    sample: 'Guardar cambios · Abrir ajustes rápidos',
    sizePx: 14,
    lineHeightPx: 20,
    baseWeight: 500,
    emphWeight: 700,
    tracking: '0.005em',
    font: 'sans',
  },
];
