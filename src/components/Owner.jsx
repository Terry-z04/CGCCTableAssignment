// Whose guest list someone came from (Jie = red, Ray = blue, anyone else gets a neutral tag).
export const OWNER_COLORS = {
  jie: { fg: '#b42318', bg: '#fde4e1', border: '#f5b5ae' },
  ray: { fg: '#1d4ed8', bg: '#dbeafe', border: '#a9c4f5' },
}
export const ownerColor = (o) => OWNER_COLORS[(o || '').trim().toLowerCase()] || { fg: '#475467', bg: '#eef1f5', border: '#d0d5dd' }

export default function OwnerTag({ owner }) {
  if (!owner) return null
  const c = ownerColor(owner)
  return (
    <span className="owner-tag" title={`From ${owner}'s guest list`} style={{ color: c.fg, background: c.bg, borderColor: c.border }}>
      {owner}
    </span>
  )
}

/** Head-table guest (from the VIP list that sits at the long tables L1 / L2). */
export function HeadTag({ g }) {
  return g?.head_table ? <span className="head-tag" title="Head table guest (VIP list, head tables L1 / L2)">Head table</span> : null
}
