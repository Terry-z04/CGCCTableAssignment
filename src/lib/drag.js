// Shared drag payload (dragover handlers can't read dataTransfer contents).
let current = null
export const setDragIds = (ids) => { current = ids }
export const getDragIds = () => current
export const clearDrag = () => { current = null }

export function startDrag(e, ids, label) {
  setDragIds(ids)
  e.dataTransfer.effectAllowed = 'move'
  e.dataTransfer.setData('text/plain', JSON.stringify(ids))
  // Small custom drag image showing how many people are moving
  const ghost = document.createElement('div')
  ghost.className = 'drag-ghost'
  ghost.textContent = label || `${ids.length} guest${ids.length === 1 ? '' : 's'}`
  document.body.appendChild(ghost)
  e.dataTransfer.setDragImage(ghost, 12, 12)
  setTimeout(() => ghost.remove(), 0)
}
