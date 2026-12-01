// Small name helpers shared by the app and Node scripts (no React here).
export const affKey = (s) => (s || '').trim().toLowerCase()
export const affLabel = (s) => (s && s.trim()) || 'No affiliation'
