// Possible-duplicate detection for guests (used when adding or renaming a guest).

const strip = (s) => (s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '')

/** "  Jiwen  James ZHANG " → "jiwen james zhang" (keeps CJK characters). */
export function normName(s) {
  return strip(s).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
}

const AFF_NOISE = new Set(['the', 'inc', 'incorporated', 'llc', 'llp', 'lp', 'ltd', 'limited', 'co', 'corp', 'corporation',
  'company', 'group', 'holding', 'holdings', 'usa', 'us', 'america', 'americas', 'north', 'na', 'chicago', 'il', 'of'])

/** "Wanda America Investment Holding Co., Ltd." → "wanda investment" ; "BDO 3" → "bdo" */
export function normAffiliation(s) {
  if (/^\s*(tbd|tba)\s*$/i.test(s || '')) return '' // "TBD" is not a company
  return normName(s).replace(/\s\d+$/, '').split(' ').filter((w) => w && !AFF_NOISE.has(w)).join(' ')
}

/** Edit distance where swapping two neighbouring letters ("Zhou"/"Zhuo") counts as one edit. */
export function levenshtein(a, b) {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[a.length][b.length]
}

export function similarAffiliation(a, b) {
  const x = normAffiliation(a)
  const y = normAffiliation(b)
  if (!x || !y) return false
  if (x === y || x.includes(y) || y.includes(x)) return true
  return Math.max(x.length, y.length) >= 6 && levenshtein(x, y) <= 2
}

const firstEmail = (s) => (s || '').toLowerCase().split(/[,;\s]+/).filter(Boolean)[0] || ''

/**
 * Guests that look like the same person as `cand` ({first_name, last_name, chinese_name, affiliation, email}).
 * Returns [{ guest, score, reasons: string[] }], best first.
 */
export function findSimilarGuests(cand, guests, excludeId, { loose = false } = {}) {
  const first = normName(cand.first_name)
  const last = normName(cand.last_name)
  const full = [first, last].filter(Boolean).join(' ')
  const email = firstEmail(cand.email)
  const cn = normName(cand.chinese_name)
  if (!full && !email && !cn) return []

  const out = []
  for (const g of guests) {
    if (g.id === excludeId) continue
    const gf = normName(g.first_name)
    const gl = normName(g.last_name)
    const gfull = [gf, gl].filter(Boolean).join(' ')
    const sameAff = [cand.affiliation, cand.original_company].some((a) =>
      [g.affiliation, g.original_company].some((b) => similarAffiliation(a, b)))
    const reasons = []
    let score = 0
    const hit = (s, why) => { if (s > score) score = s; reasons.push(why) }

    if (full && gfull) {
      if (full === gfull) hit(100, 'Same name')
      else if (first && last && gf && gl && first === gl && last === gf) hit(90, 'Same name, first/last swapped')
      else {
        const d = levenshtein(full, gfull)
        const len = Math.max(full.length, gfull.length)
        const nameClose = first && gf && (first.includes(gf) || gf.includes(first) ||
          ((first.length <= 2 || gf.length <= 2) && first[0] === gf[0]))
        // "Xin He" / "Xin Adam He": the same first and last name, one with an extra (middle) name
        const ta = full.split(' ')
        const tb = gfull.split(' ')
        const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta]
        const middle = short.length >= 2 && long.length > short.length && short[0] === long[0] &&
          short[short.length - 1] === long[long.length - 1]
        if (d <= (len >= 12 ? 2 : 1) && (sameAff || (d === 1 && len >= 10))) hit(70, 'Very similar name')
        else if (middle) hit(65, 'Same name, one with a middle name')
        else if (last && last === gl && nameClose && sameAff) hit(60, 'Similar name')
        // Loose (used when importing someone else's list): companies are often blank or different
        else if (loose && d === 1 && len >= 8) hit(65, 'Very similar name')
        else if (loose && last && last === gl && nameClose) hit(55, 'Similar name')
      }
    }
    // A shared contact email (one assistant registering a whole table) doesn't make two named people the same
    if (email && email === firstEmail(g.email) && !(loose && full && gfull)) hit(95, 'Same email')
    if (cn && cn === normName(g.chinese_name)) hit(85, 'Same Chinese name')
    if (!score) continue
    if (sameAff) { score += 10; reasons.push('Same company') }
    out.push({ guest: g, score, reasons })
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 5)
}

/** Unnamed "TBD" seats reserved for the same company (a new named guest may belong in one). */
export function findTbdSeats(affiliation, guests) {
  if (!normAffiliation(affiliation)) return []
  return guests
    .filter((g) => !g.first_name && !g.last_name && similarAffiliation(affiliation, g.affiliation))
    .sort((a, b) => String(a.table_id).localeCompare(String(b.table_id)) || (a.seat ?? 99) - (b.seat ?? 99))
}
