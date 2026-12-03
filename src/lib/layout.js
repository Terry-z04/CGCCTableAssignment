// Crystal Ballroom floor plan (CGCC Chicago Annual Gala, Dec 8 2026).
// Positions were measured from the venue PDF and rotated so the stage riser is at the top
// (landscape / "horizontal" view). Units are arbitrary SVG units.

// [floor-plan number, x, y]
const ROUND = [
  // left → right columns as seen from the back of the room
  [40, 147, 523], [42, 146, 407], [44, 146, 289], [46, 146, 171],
  [38, 261, 579], [36, 260, 461], [34, 261, 345], [32, 261, 224], [30, 260, 112],
  [22, 367, 515], [24, 367, 399], [26, 368, 281], [28, 367, 163],
  [20, 472, 472], [18, 472, 354], [16, 472, 237],
  [8, 577, 555], [10, 577, 438], [12, 577, 321], [14, 577, 203],
  [6, 687, 505], [4, 687, 384], [2, 687, 263],
  [5, 1139, 481], [3, 1139, 358], [1, 1139, 237],
  [7, 1249, 524], [9, 1251, 408], [11, 1251, 289], [13, 1250, 173],
  [19, 1361, 472], [17, 1361, 354], [15, 1361, 237],
  [21, 1473, 525], [23, 1474, 408], [25, 1473, 291], [27, 1473, 173],
  [37, 1583, 595], [35, 1584, 463], [33, 1584, 345], [31, 1584, 227], [29, 1584, 111],
  [39, 1698, 547], [41, 1698, 421], [43, 1698, 291], [45, 1698, 161],
]

export const VIEWBOX = { x: 50, y: 22, w: 1770, h: 666 }
export const ROOM = { x: 62, y: 32, w: 1746, h: 646 }

export const ROUND_TABLES = ROUND.map(([n, x, y]) => ({
  id: n <= 14 ? `P${n}` : String(n),
  number: n,
  x,
  y,
}))

// Long (head) tables: vertical bars between the front sections; chairs come from the table's capacity (22 → 11 per side)
export const LONG_TABLES = [
  { id: 'L1', x: 849, y: 378, w: 46, h: 250 },
  { id: 'L2', x: 991, y: 378, w: 46, h: 250 },
]

export const FIXTURES = [
  { label: 'STAGE · RISER 12′ × 32′', x: 920, y: 92, w: 342, h: 96, kind: 'stage' },
  { label: 'Press Riser', x: 837, y: 604, w: 85, h: 52, kind: 'riser' },
  { label: 'AV / Camera Riser', x: 995, y: 604, w: 85, h: 52, kind: 'riser' },
  { label: 'Tech', x: 704, y: 603, w: 62, h: 26, kind: 'tech' },
  { label: 'Tech', x: 1119, y: 603, w: 62, h: 26, kind: 'tech' },
]

/** Card / drawer title: "Table 16", "Head Table 1" (the long tables L1, L2 are the head tables). */
export const tableTitle = (t) => (t.kind === 'long' ? (t.label || t.id).replace(/^long\b/i, 'Head') : `Table ${t.id}`)

/** Display order used in lists: P1–P14, long tables, then 15–46. */
export function tableSortKey(t) {
  if (t.kind === 'long' || /^L/.test(t.id)) return 100 + parseInt(t.id.slice(1), 10)
  const n = t.number ?? parseInt(String(t.id).replace(/\D/g, ''), 10)
  return n <= 14 ? n : 200 + n
}
