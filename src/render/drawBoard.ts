import { detectValueSwap, easeOut } from '../core/timeline.js';
import type { ArrayView, Board, CollectionView, GraphView, GridView, TableView } from '../core/types.js';
import { box, fill, palette, roleColor, setFont, type Paint, type Rect } from './palette.js';

function inset(rect: Rect, pad: number): Rect {
  return { x: rect.x + pad, y: rect.y + pad, w: Math.max(0, rect.w - pad * 2), h: Math.max(0, rect.h - pad * 2) };
}

function split(rect: Rect, count: number): Rect[] {
  if (count <= 1) return [rect];
  const cols = count > 1 && rect.w > rect.h * 1.05 ? 2 : 1;
  const rows = Math.ceil(count / cols);
  const cellW = rect.w / cols;
  const cellH = rect.h / rows;
  const out: Rect[] = [];
  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    out.push({ x: rect.x + col * cellW, y: rect.y + row * cellH, w: cellW, h: cellH });
  }
  return out;
}

function title(ctx: Paint, text: string, rect: Rect) {
  setFont(ctx, Math.max(8, Math.min(12, Math.floor(rect.w / 28))));
  ctx.fillStyle = palette.muted;
  ctx.fillText(text.toUpperCase().slice(0, 28), rect.x, rect.y);
}

function drawArray(ctx: Paint, array: ArrayView, prev: ArrayView | undefined, t: number, rect: Rect) {
  title(ctx, array.name, rect);
  const body = inset(rect, 4);
  body.y += 16;
  body.h -= 16;
  const lane = 28;
  const chart: Rect = { ...body, h: Math.max(20, body.h - lane) };
  const values = array.values;
  if (values.length === 0) return;
  const swap = prev && t < 1 ? detectValueSwap(prev.values, values) : null;
  const ease = easeOut(t);
  const gap = values.length > 14 ? 2 : 4;
  const barW = Math.max(4, Math.floor((chart.w - gap * (values.length - 1)) / values.length));
  const used = barW * values.length + gap * (values.length - 1);
  const originX = chart.x + Math.max(0, (chart.w - used) / 2);
  const peak = Math.max(1, ...values, ...(prev?.values ?? []));
  const slot = (index: number) => originX + index * (barW + gap);

  const drawBar = (index: number, x: number) => {
    const value = values[index];
    const h = Math.max(4, Math.round((Math.abs(value) / peak) * (chart.h - 18)));
    const y = chart.y + chart.h - h;
    fill(ctx, palette.ink, { x: x + 3, y: y + 3, w: barW, h });
    fill(ctx, roleColor(array.roles[index] ?? 'idle'), { x, y, w: barW, h });
    if (barW >= 16 && h > 8) {
      setFont(ctx, barW >= 36 ? 10 : 8);
      ctx.fillStyle = palette.ink;
      const label = String(value);
      const width = ctx.measureText(label).width;
      if (width < barW - 2) ctx.fillText(label, x + (barW - width) / 2, y + 4);
    }
  };

  values.forEach((_, index) => {
    if (swap && (index === swap[0] || index === swap[1])) return;
    drawBar(index, slot(index));
  });
  if (swap) {
    for (const index of swap) {
      const from = index === swap[0] ? swap[1] : swap[0];
      const x = slot(from) + (slot(index) - slot(from)) * ease;
      drawBar(index, x);
    }
  }

  const grouped = new Map<number, string[]>();
  for (const pointer of array.pointers) {
    const labels = grouped.get(pointer.index) ?? [];
    labels.push(pointer.label);
    grouped.set(pointer.index, labels);
  }
  setFont(ctx, 8);
  for (const [index, labels] of grouped) {
    const text = labels.join(' ');
    ctx.fillStyle = palette.cream;
    const width = ctx.measureText(text).width;
    ctx.fillText(text, slot(index) + barW / 2 - width / 2, chart.y + chart.h + 8);
  }
}

function drawCollection(ctx: Paint, collection: CollectionView, rect: Rect) {
  title(ctx, `${collection.name} ${collection.kind}`, rect);
  const body = inset({ ...rect, y: rect.y + 16, h: rect.h - 16 }, 6);
  if (collection.flash) {
    setFont(ctx, 8);
    ctx.fillStyle = palette.coral;
    ctx.fillText(`OUT ${collection.flash}`.slice(0, 24), body.x, body.y);
    body.y += 14;
    body.h -= 14;
  }
  const items = collection.pairs;
  if (items.length === 0) {
    setFont(ctx, 8);
    ctx.fillStyle = palette.muted;
    ctx.fillText('EMPTY', body.x, body.y);
    return;
  }
  if (collection.kind === 'stack' || collection.kind === 'queue') {
    const horizontal = collection.kind === 'queue';
    const size = horizontal
      ? Math.max(18, Math.min(48, Math.floor(body.w / items.length) - 4))
      : Math.max(16, Math.min(28, Math.floor(body.h / items.length) - 4));
    items.forEach((item, index) => {
      const visualIndex = collection.kind === 'stack' ? items.length - 1 - index : index;
      const cell = horizontal
        ? { x: body.x + visualIndex * (size + 4), y: body.y + body.h / 2 - 14, w: size, h: 28 }
        : { x: body.x, y: body.y + visualIndex * (size + 4), w: Math.min(body.w, 160), h: size };
      box(ctx, cell, item.hot ? '#3a2a18' : palette.panel, item.hot ? palette.amber : palette.line);
      setFont(ctx, 8);
      ctx.fillStyle = palette.cream;
      ctx.fillText(item.v.slice(0, 10), cell.x + 4, cell.y + 6);
    });
    return;
  }
  const rowH = 22;
  items.slice(0, Math.max(1, Math.floor(body.h / rowH))).forEach((item, index) => {
    const row = { x: body.x, y: body.y + index * rowH, w: body.w, h: rowH - 4 };
    box(ctx, row, item.hot ? '#3a2a18' : palette.panel, item.hot ? palette.sky : palette.line);
    setFont(ctx, 8);
    ctx.fillStyle = palette.cream;
    const value = collection.kind === 'set' || item.v === '' ? item.k : `${item.k} : ${item.v}`;
    ctx.fillText(value.slice(0, 28), row.x + 6, row.y + 5);
  });
}

interface CellLook {
  fill: string;
  light: string;
  dark: string;
}

const look = (fill: string, light: string, dark: string): CellLook => ({ fill, light, dark });
const LAND = look('#3f8f3a', '#6cc25a', '#235a22');
const WATER = look('#1f5fa8', '#4f93d8', '#123a68');
const EARTH = look('#7a5230', '#a87a4c', '#4a3020');
const SAND = look('#c9a24a', '#e8cf86', '#86672a');
const EXTRA = [
  look('#7a4fa0', '#a984cf', '#4a2c68'),
  look('#2a9d9d', '#5fcfcf', '#175c5c'),
  look('#b5486a', '#e07f9d', '#782c44'),
  look('#8a8f3a', '#bcc268', '#555923'),
];

/** Generic value -> tile look: occupied=green, empty=blue, '#'=earth, '2'/visited-style values=sand, others hashed. */
function cellLook(text: string): CellLook {
  const t = text.trim();
  switch (t) {
    case '1':
    case 'true':
    case 'True':
    case 'TRUE':
    case 'X':
    case 'x':
      return LAND;
    case '0':
    case 'false':
    case 'False':
    case 'FALSE':
    case 'O':
    case 'o':
    case '.':
    case '':
      return WATER;
    case '#':
      return EARTH;
    case '2':
      return SAND;
    case 'S':
    case 'G':
      return look(palette.panel2, '#3a4a36', palette.panel);
  }
  let h = 0;
  for (const ch of t) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return EXTRA[h % EXTRA.length];
}

function drawGrid(ctx: Paint, grid: GridView, rect: Rect) {
  title(ctx, grid.name, rect);
  const body = inset({ ...rect, y: rect.y + 16, h: rect.h - 16 }, 8);
  const size = Math.max(8, Math.floor(Math.min(body.w / grid.cols, body.h / grid.rows)) - 3);
  const usedW = grid.cols * (size + 3);
  const usedH = grid.rows * (size + 3);
  const ox = body.x + (body.w - usedW) / 2;
  const oy = body.y + (body.h - usedH) / 2;
  grid.cells.forEach((cell, index) => {
    const c = index % grid.cols;
    const r = Math.floor(index / grid.cols);
    const tile = { x: ox + c * (size + 3), y: oy + r * (size + 3), w: size, h: size };
    const look = cellLook(cell.text);
    fill(ctx, look.fill, tile);
    // chunky 2px bevel: light top/left, dark bottom/right
    const bevel = size >= 16 ? 2 : 1;
    fill(ctx, look.light, { x: tile.x, y: tile.y, w: tile.w, h: bevel });
    fill(ctx, look.light, { x: tile.x, y: tile.y, w: bevel, h: tile.h });
    fill(ctx, look.dark, { x: tile.x, y: tile.y + tile.h - bevel, w: tile.w, h: bevel });
    fill(ctx, look.dark, { x: tile.x + tile.w - bevel, y: tile.y, w: bevel, h: tile.h });
    if (cell.text !== '' && cell.text !== '.') {
      const label = cell.text.slice(0, 3);
      setFont(ctx, Math.max(8, Math.min(24, Math.floor(size * 0.45))));
      const width = ctx.measureText(label).width;
      const fontPx = Math.max(8, Math.min(24, Math.floor(size * 0.45)));
      const lx = Math.round(tile.x + (tile.w - width) / 2);
      const ly = Math.round(tile.y + (tile.h - fontPx) / 2);
      ctx.fillStyle = palette.ink;
      ctx.fillText(label, lx + 2, ly + 2);
      ctx.fillStyle = cell.text === 'S' ? palette.mint : cell.text === 'G' ? palette.coral : palette.cream;
      ctx.fillText(label, lx, ly);
    }
    // highlight drawn last so it stays on top of the value fill
    if (cell.mark !== 'idle') {
      ctx.strokeStyle = roleColor(cell.mark);
      ctx.lineWidth = 3;
      ctx.strokeRect(tile.x + 1.5, tile.y + 1.5, tile.w - 3, tile.h - 3);
    }
  });
}

function drawGraph(ctx: Paint, graph: GraphView, rect: Rect) {
  title(ctx, graph.name, rect);
  const body = inset({ ...rect, y: rect.y + 16, h: rect.h - 16 }, 16);
  const point = (x: number, y: number) => ({ x: body.x + x * body.w, y: body.y + y * body.h });
  for (const edge of graph.edges) {
    const from = graph.nodes.find((node) => node.id === edge.from);
    const to = graph.nodes.find((node) => node.id === edge.to);
    if (!from || !to) continue;
    const a = point(from.x, from.y);
    const b = point(to.x, to.y);
    ctx.strokeStyle = roleColor(edge.mark);
    ctx.lineWidth = edge.mark === 'idle' ? 2 : 4;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    if (edge.weight) {
      setFont(ctx, 8);
      ctx.fillStyle = palette.cream;
      ctx.fillText(edge.weight, (a.x + b.x) / 2 + 4, (a.y + b.y) / 2 + 4);
    }
  }
  for (const node of graph.nodes) {
    const at = point(node.x, node.y);
    const nodeBox = { x: at.x - 16, y: at.y - 14, w: 32, h: 28 };
    box(ctx, nodeBox, palette.panel, roleColor(node.mark));
    setFont(ctx, 8);
    ctx.fillStyle = palette.cream;
    ctx.fillText(node.label.slice(0, 3), nodeBox.x + 6, nodeBox.y + 8);
  }
}

function drawTable(ctx: Paint, table: TableView, rect: Rect) {
  title(ctx, table.name, rect);
  const body = inset({ ...rect, y: rect.y + 16, h: rect.h - 16 }, 8);
  const gap = 3;
  const cellW = Math.max(12, Math.floor((body.w - gap * (table.cols - 1)) / table.cols));
  const cellH = Math.max(16, Math.floor((body.h - gap * (table.rows - 1)) / table.rows));
  for (let r = 0; r < table.rows; r++) {
    for (let c = 0; c < table.cols; c++) {
      const cell = table.cells[r * table.cols + c];
      const tile = { x: body.x + c * (cellW + gap), y: body.y + r * (cellH + gap), w: cellW, h: cellH };
      box(ctx, tile, palette.panel, roleColor(cell?.role ?? 'idle'));
      if (cell?.value) {
        setFont(ctx, cellW > 36 ? 10 : 8);
        ctx.fillStyle = palette.cream;
        ctx.fillText(cell.value.slice(0, 4), tile.x + 4, tile.y + 5);
      }
    }
  }
}

function drawVars(ctx: Paint, board: Board, rect: Rect) {
  title(ctx, 'variables', rect);
  const body = inset({ ...rect, y: rect.y + 16, h: rect.h - 16 }, 4);
  setFont(ctx, 8);
  board.variables.forEach((variable, index) => {
    const x = body.x + (index % 4) * (body.w / 4);
    const y = body.y + Math.floor(index / 4) * 16;
    ctx.fillStyle = palette.amber;
    ctx.fillText(`${variable.name}`.slice(0, 10), x, y);
    ctx.fillStyle = palette.cream;
    const nameW = ctx.measureText(`${variable.name} `.slice(0, 11)).width;
    ctx.fillText(String(variable.value).slice(0, 12), x + nameW, y);
  });
}

export function drawBoard(ctx: Paint, board: Board, prev: Board | null, t: number, rect: Rect) {
  const panels: { draw: (area: Rect) => void }[] = [
    ...board.arrays.map((array) => ({
      draw: (area: Rect) => drawArray(ctx, array, prev?.arrays.find((item) => item.name === array.name), t, area),
    })),
    ...board.collections.map((collection) => ({ draw: (area: Rect) => drawCollection(ctx, collection, area) })),
    ...board.grids.map((grid) => ({ draw: (area: Rect) => drawGrid(ctx, grid, area) })),
    ...board.graphs.map((graph) => ({ draw: (area: Rect) => drawGraph(ctx, graph, area) })),
    ...board.tables.map((table) => ({ draw: (area: Rect) => drawTable(ctx, table, area) })),
  ];
  fill(ctx, palette.bg, rect);
  if (panels.length === 0 && board.variables.length === 0) {
    setFont(ctx, 12);
    ctx.fillStyle = palette.muted;
    ctx.fillText('NO TRACE YET', rect.x + 16, rect.y + 24);
    return;
  }
  const vars = board.variables.length > 0;
  const main: Rect = vars ? { ...rect, h: Math.max(40, rect.h - 52) } : rect;
  const areas = split(main, Math.max(1, panels.length));
  panels.forEach((panel, index) => {
    const area = inset(areas[index] ?? main, 6);
    box(ctx, area, palette.panel, palette.line);
    panel.draw(inset(area, 10));
  });
  if (vars) drawVars(ctx, board, { x: rect.x + 8, y: rect.y + main.h, w: rect.w - 16, h: rect.h - main.h });
}
