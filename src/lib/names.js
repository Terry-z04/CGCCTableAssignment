// Small name helpers shared by the app and Node scripts (no React here).

/** Stored for guests whose company isn't known yet. */
export const TBD_AFFILIATION = 'TBD'
export const isTbdAffiliation = (s) => !s || /^\s*(tbd|tba)?\s*$/i.test(s)
/** Blank and "TBD" affiliations group together. */
export const affKey = (s) => (isTbdAffiliation(s) ? 'tbd' : s.trim().toLowerCase())
export const affLabel = (s) => (isTbdAffiliation(s) ? TBD_AFFILIATION : s.trim())
