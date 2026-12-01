// Shown when a whole table is dropped onto a table that already has guests.
import Backdrop from './Backdrop.jsx'
import { affLabel } from '../lib/store.jsx'

const companies = (list) => [...new Set(list.map((g) => affLabel(g.affiliation)))].slice(0, 3).join(', ') + (new Set(list.map((g) => g.affiliation)).size > 3 ? '…' : '')

export default function MoveTableDialog({ from, to, fromList, toList, toCap, fromCap, onMerge, onSwap, onClose }) {
  const open = toCap - toList.length
  const mergeOver = fromList.length - Math.max(open, 0)
  const swapOver = Math.max(fromList.length - toCap, 0) + Math.max(toList.length - fromCap, 0)
  return (
    <Backdrop onClose={onClose}>
      <div className="modal modal-narrow move-dialog">
        <div className="modal-head">
          <h3>Move table {from} → {to}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="modal-body">
          <p><b>{from}</b>: {fromList.length} guest{fromList.length === 1 ? '' : 's'} ({companies(fromList)})<br />
            <b>{to}</b>: {toList.length} already seated ({companies(toList)}), {Math.max(open, 0)} open</p>
          <button className="choice" onClick={onSwap}>
            <b>Swap the two tables</b>
            <span>Everyone at {from} goes to {to} and everyone at {to} goes to {from}, keeping seat numbers.</span>
            {swapOver > 0 && <span className="bad">One table will be over capacity.</span>}
          </button>
          <button className="choice" onClick={onMerge}>
            <b>Move {from}'s guests into {to}'s open seats</b>
            <span>{to} keeps its current guests.</span>
            {mergeOver > 0 && <span className="bad">{to} will be {mergeOver} over capacity.</span>}
          </button>
        </div>
        <div className="modal-foot"><span className="grow" /><button className="btn" onClick={onClose}>Cancel</button></div>
      </div>
    </Backdrop>
  )
}
