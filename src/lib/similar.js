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
  return normName(s).replace(/\s\d+$/, '').split(' ').filter((w) => w && !AFF_NOISE.has(w)).join(' ')
}

export function levenshtein(a, b) {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[b.length]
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
export function findSimilarGuests(cand, guests, excludeId) {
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
        if (d <= (len >= 10 ? 2 : 1) && (sameAff || (d === 1 && len >= 10))) hit(70, 'Very similar name')
        else if (last && last === gl && first && gf && sameAff &&
          (first.includes(gf) || gf.includes(first) ||
            ((first.length <= 2 || gf.length <= 2) && first[0] === gf[0]))) hit(60, 'Similar name')
      }
    }
    if (email && email === firstEmail(g.email)) hit(95, 'Same email')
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
