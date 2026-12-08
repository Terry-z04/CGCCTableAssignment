// Crystal Ballroom floor plan (CGCC Chicago Annual Gala, Dec 8 2026).
// Positions measured from the venue's revised plan of Dec 4 ("12.4号4-19pm"), stage riser at the top
// (landscape / "horizontal" view). Units are arbitrary SVG units (≈ 1.1 × the plan's pixels at 200 dpi).

// [floor-plan number, x, y]
const ROUND = [
  // left → right columns as seen from the back of the room
  [46, 198, 204], [44, 198, 336], [42, 198, 463], [40, 201, 595],
  [32, 326, 265], [34, 326, 395], [36, 326, 525], [38, 326, 655],
  [30, 440, 197], [28, 440, 327], [26, 443, 454], [24, 440, 586],
  [16, 559, 254], [18, 559, 382], [20, 557, 512], [22, 559, 648],
  [14, 674, 230], [12, 674, 360], [10, 676, 490], [8, 676, 622],
  [2, 792, 303], [4, 795, 439], [6, 792, 573],
  [1, 1292, 276], [3, 1292, 410], [5, 1292, 547],
  [13, 1413, 208], [11, 1413, 338], [9, 1413, 465], [7, 1413, 597],
  [15, 1536, 248], [17, 1534, 377], [19, 1534, 509], [21, 1529, 644],
  [29, 1661, 204], [27, 1661, 336], [25, 1664, 465], [23, 1664, 597],
  [31, 1782, 265], [33, 1782, 397], [35, 1782, 527], [37, 1782, 666],
  [45, 1908, 195], [43, 1908, 336], [41, 1908, 481], [39, 1908, 622],
]

export const VIEWBOX = { x: 50, y: 22, w: 1979, h: 743 }
export const ROOM = { x: 62, y: 32, w: 1955, h: 723 }

export const ROUND_TABLES = ROUND.map(([n, x, y]) => ({
  id: n <= 14 ? `P${n}` : String(n),
  number: n,
  x,
  y,
}))

// Long (head) tables: two double-width tables between the front sections; chairs come from the table's capacity (22 → 11 per side)
export const LONG_TABLES = [
  { id: 'L1', x: 974, y: 434, w: 56, h: 275 },
  { id: 'L2', x: 1142, y: 434, w: 56, h: 275 },
]

export const FIXTURES = [
  { label: 'STAGE · RISER 12′ × 32′ × 24″', x: 1051, y: 135, w: 376, h: 142, kind: 'stage' },
  { label: 'AV Tech Tables', x: 897, y: 670, w: 214, h: 30, kind: 'riser' },
]

/** Card / drawer title: "Table 16", "Head Table 1" (the long tables L1, L2 are the head tables). */
export const tableTitle = (t) => (t.kind === 'long' ? (t.label || t.id).replace(/^long\b/i, 'Head') : `Table ${t.id}`)

/** Display order used in lists: P1–P14, long tables, then 15–46. */
export function tableSortKey(t) {
  if (t.kind === 'long' || /^L/.test(t.id)) return -100 + parseInt(t.id.slice(1), 10) // head tables first
  const n = t.number ?? parseInt(String(t.id).replace(/\D/g, ''), 10)
  return n <= 14 ? n : 200 + n
}
