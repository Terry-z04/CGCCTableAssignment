import { isVip } from '../lib/store.jsx'

/** Gold star for VIPs (anyone attending the VIP cocktail). */
export default function VipStar({ g }) {
  return isVip(g) ? <span className="vip" title="VIP (VIP cocktail)" aria-label="VIP">★</span> : null
}
