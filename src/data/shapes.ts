export type ShapeCategory = 'todas' | 'organicas' | 'geometricas' | 'festivas' | 'pixel';

export interface M3ShapeDef {
  id: string;
  name: string;
  englishName: string;
  category: Exclude<ShapeCategory, 'todas'>;
  path: string;
}

/**
 * Generates smooth polar scalloped / cookie / burst SVG paths centered at (50, 50).
 */
function buildPolarPath(
  points: number,
  innerR: number,
  outerR: number,
  smooth = 0.55,
  rotationDeg = 0
): string {
  const radOffset = (rotationDeg * Math.PI) / 180;
  const total = points * 2;
  const verts: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < total; i++) {
    const angle = radOffset + (i * Math.PI * 2) / total;
    const r = i % 2 === 0 ? outerR : innerR;
    verts.push({
      x: 50 + r * Math.cos(angle),
      y: 50 + r * Math.sin(angle),
    });
  }

  if (smooth <= 0) {
    return (
      verts
        .map((v, i) => `${i === 0 ? 'M' : 'L'} ${v.x.toFixed(1)} ${v.y.toFixed(1)}`)
        .join(' ') + ' Z'
    );
  }

  // Smooth Catmull-like quadratic curve through midpoints
  const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  });

  const firstMid = mid(verts[total - 1], verts[0]);
  let d = `M ${firstMid.x.toFixed(1)} ${firstMid.y.toFixed(1)}`;
  for (let i = 0; i < total; i++) {
    const curr = verts[i];
    const next = verts[(i + 1) % total];
    const m = mid(curr, next);
    const cx = m.x + (curr.x - m.x) * smooth * 1.45;
    const cy = m.y + (curr.y - m.y) * smooth * 1.45;
    d += ` Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${m.x.toFixed(1)} ${m.y.toFixed(1)}`;
    void cx;
    void cy;
  }
  return d + ' Z';
}

function buildRegularPolygon(sides: number, radius: number, round = 0.2, rotationDeg = -90): string {
  const radOffset = (rotationDeg * Math.PI) / 180;
  const verts = Array.from({ length: sides }, (_, i) => {
    const a = radOffset + (i * Math.PI * 2) / sides;
    return { x: 50 + radius * Math.cos(a), y: 50 + radius * Math.sin(a) };
  });

  if (round <= 0) {
    return (
      verts.map((v, i) => `${i === 0 ? 'M' : 'L'} ${v.x.toFixed(1)} ${v.y.toFixed(1)}`).join(' ') +
      ' Z'
    );
  }

  const parts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const prev = verts[(i - 1 + sides) % sides];
    const curr = verts[i];
    const next = verts[(i + 1) % sides];
    const p1x = curr.x + (prev.x - curr.x) * round;
    const p1y = curr.y + (prev.y - curr.y) * round;
    const p2x = curr.x + (next.x - curr.x) * round;
    const p2y = curr.y + (next.y - curr.y) * round;
    parts.push(`${i === 0 ? 'M' : 'L'} ${p1x.toFixed(1)} ${p1y.toFixed(1)}`);
    parts.push(`Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${p2x.toFixed(1)} ${p2y.toFixed(1)}`);
  }
  return parts.join(' ') + ' Z';
}

/**
 * 35 Official Material 3 Expressive Shapes (100x100 viewBox).
 */
export const M3_SHAPES: M3ShapeDef[] = [
  {
    id: 'circle',
    name: 'Círculo',
    englishName: 'Circle',
    category: 'geometricas',
    path: 'M 50 6 A 44 44 0 1 1 49.99 6 Z',
  },
  {
    id: 'square',
    name: 'Cuadrado suave',
    englishName: 'Square',
    category: 'geometricas',
    path: 'M 26 8 H 74 A 18 18 0 0 1 92 26 V 74 A 18 18 0 0 1 74 92 H 26 A 18 18 0 0 1 8 74 V 26 A 18 18 0 0 1 26 8 Z',
  },
  {
    id: 'slanted',
    name: 'Inclinado',
    englishName: 'Slanted',
    category: 'geometricas',
    path: 'M 24 14 Q 26 8 34 8 H 84 Q 94 8 92 18 L 78 84 Q 76 92 66 92 H 16 Q 6 92 8 82 Z',
  },
  {
    id: 'arch',
    name: 'Arco',
    englishName: 'Arch',
    category: 'geometricas',
    path: 'M 10 50 A 40 40 0 0 1 90 50 V 80 A 12 12 0 0 1 78 92 H 22 A 12 12 0 0 1 10 80 Z',
  },
  {
    id: 'fan',
    name: 'Abanico',
    englishName: 'Fan',
    category: 'organicas',
    path: 'M 10 50 A 40 40 0 0 1 50 10 A 40 40 0 0 1 90 50 L 90 74 A 16 16 0 0 1 74 90 L 50 90 A 40 40 0 0 1 10 50 Z',
  },
  {
    id: 'arrow',
    name: 'Flecha',
    englishName: 'Arrow',
    category: 'geometricas',
    path: 'M 42 12 Q 50 2 58 12 L 88 68 Q 95 82 80 86 L 56 76 Q 50 73 44 76 L 20 86 Q 5 82 12 68 Z',
  },
  {
    id: 'semicircle',
    name: 'Semicírculo',
    englishName: 'Semi-circle',
    category: 'geometricas',
    path: 'M 8 68 A 42 42 0 0 1 92 68 Q 92 78 82 78 H 18 Q 8 78 8 68 Z',
  },
  {
    id: 'oval',
    name: 'Óvalo',
    englishName: 'Oval',
    category: 'geometricas',
    path: 'M 50 16 A 44 34 0 1 1 49.99 16 Z',
  },
  {
    id: 'pill',
    name: 'Cápsula',
    englishName: 'Pill',
    category: 'geometricas',
    path: 'M 30 22 L 70 22 A 28 28 0 0 1 70 78 L 30 78 A 28 28 0 0 1 30 22 Z',
  },
  {
    id: 'triangle',
    name: 'Triángulo',
    englishName: 'Triangle',
    category: 'geometricas',
    path: buildRegularPolygon(3, 47, 0.22, -90),
  },
  {
    id: 'diamond',
    name: 'Diamante',
    englishName: 'Diamond',
    category: 'geometricas',
    path: buildRegularPolygon(4, 46, 0.24, -90),
  },
  {
    id: 'clamshell',
    name: 'Concha',
    englishName: 'Clam shell',
    category: 'organicas',
    path: 'M 50 12 C 78 12 94 34 86 64 C 81 80 68 88 50 88 C 32 88 19 80 14 64 C 6 34 22 12 50 12 Z',
  },
  {
    id: 'pentagon',
    name: 'Pentágono',
    englishName: 'Pentagon',
    category: 'geometricas',
    path: buildRegularPolygon(5, 46, 0.2, -90),
  },
  {
    id: 'gem',
    name: 'Gema',
    englishName: 'Gem',
    category: 'geometricas',
    path: buildRegularPolygon(6, 46, 0.16, -90),
  },
  {
    id: 'sunny',
    name: 'Soleado',
    englishName: 'Sunny',
    category: 'festivas',
    path: buildPolarPath(8, 37, 47, 0.45, -22.5),
  },
  {
    id: 'very_sunny',
    name: 'Sol radiante',
    englishName: 'Very sunny',
    category: 'festivas',
    path: buildPolarPath(12, 39, 47, 0.5, 0),
  },
  {
    id: 'cookie_4',
    name: 'Galleta 4',
    englishName: '4-sided cookie',
    category: 'organicas',
    path: buildPolarPath(4, 34, 48, 0.65, 45),
  },
  {
    id: 'cookie_6',
    name: 'Galleta 6',
    englishName: '6-sided cookie',
    category: 'organicas',
    path: buildPolarPath(6, 37, 47, 0.65, 0),
  },
  {
    id: 'cookie_7',
    name: 'Galleta 7',
    englishName: '7-sided cookie',
    category: 'organicas',
    path: buildPolarPath(7, 38, 47, 0.65, -90),
  },
  {
    id: 'cookie_9',
    name: 'Galleta 9',
    englishName: '9-sided cookie',
    category: 'organicas',
    path: buildPolarPath(9, 40, 47, 0.65, -90),
  },
  {
    id: 'cookie_12',
    name: 'Galleta 12',
    englishName: '12-sided cookie',
    category: 'organicas',
    path: buildPolarPath(12, 41, 47, 0.65, 0),
  },
  {
    id: 'ghostish',
    name: 'Espectro suave',
    englishName: 'Ghost-ish',
    category: 'organicas',
    path: 'M 50 8 C 76 8 88 26 88 52 C 88 74 78 90 66 86 C 58 83 54 78 50 78 C 46 78 42 83 34 86 C 22 90 12 74 12 52 C 12 26 24 8 50 8 Z',
  },
  {
    id: 'clover_4',
    name: 'Trébol 4',
    englishName: '4-leaf clover',
    category: 'organicas',
    path: buildPolarPath(4, 24, 48, 0.8, 45),
  },
  {
    id: 'clover_8',
    name: 'Trébol 8',
    englishName: '8-leaf clover',
    category: 'organicas',
    path: buildPolarPath(8, 32, 47, 0.8, 22.5),
  },
  {
    id: 'burst',
    name: 'Estallido',
    englishName: 'Burst',
    category: 'festivas',
    path: buildPolarPath(12, 29, 48, 0, -90),
  },
  {
    id: 'soft_burst',
    name: 'Estallido suave',
    englishName: 'Soft burst',
    category: 'festivas',
    path: buildPolarPath(10, 32, 48, 0.45, -90),
  },
  {
    id: 'boom',
    name: 'Impulso',
    englishName: 'Boom',
    category: 'festivas',
    path: buildPolarPath(15, 31, 48, 0.15, -90),
  },
  {
    id: 'soft_boom',
    name: 'Impulso suave',
    englishName: 'Soft boom',
    category: 'festivas',
    path: buildPolarPath(14, 35, 47, 0.55, -90),
  },
  {
    id: 'flower',
    name: 'Flor',
    englishName: 'Flower',
    category: 'organicas',
    path: buildPolarPath(8, 28, 48, 0.85, 0),
  },
  {
    id: 'puffy',
    name: 'Mullido',
    englishName: 'Puffy',
    category: 'festivas',
    path: buildPolarPath(6, 33, 47, 0.9, -90),
  },
  {
    id: 'puffy_diamond',
    name: 'Rombo mullido',
    englishName: 'Puffy diamond',
    category: 'festivas',
    path: buildPolarPath(4, 30, 48, 0.42, -90),
  },
  {
    id: 'pixel_circle',
    name: 'Círculo píxel',
    englishName: 'Pixel circle',
    category: 'pixel',
    path: 'M 32 8 H 68 V 18 H 82 V 32 H 92 V 68 H 82 V 82 H 68 V 92 H 32 V 82 H 18 V 68 H 8 V 32 H 18 V 18 H 32 Z',
  },
  {
    id: 'pixel_triangle',
    name: 'Triángulo píxel',
    englishName: 'Pixel triangle',
    category: 'pixel',
    path: 'M 40 12 H 60 V 26 H 72 V 44 H 82 V 62 H 92 V 84 H 8 V 62 H 18 V 44 H 28 V 26 H 40 Z',
  },
  {
    id: 'bun',
    name: 'Nube doble',
    englishName: 'Bun',
    category: 'organicas',
    path: 'M 28 14 H 72 A 20 20 0 0 1 88 46 A 20 20 0 0 1 72 86 H 28 A 20 20 0 0 1 12 54 A 20 20 0 0 1 28 14 Z',
  },
  {
    id: 'heart',
    name: 'Corazón',
    englishName: 'Heart',
    category: 'festivas',
    path: 'M 50 86 C 32 72 10 56 10 34 C 10 20 21 10 34 10 C 42 10 47 15 50 21 C 53 15 58 10 66 10 C 79 10 90 20 90 34 C 90 56 68 72 50 86 Z',
  },
];

export const SHAPE_CATEGORIES: Array<{ id: ShapeCategory; label: string }> = [
  { id: 'todas', label: 'Todas (35)' },
  { id: 'organicas', label: 'Orgánicas' },
  { id: 'geometricas', label: 'Geométricas' },
  { id: 'festivas', label: 'Festivas' },
  { id: 'pixel', label: 'Píxel' },
];
