import readExcelFile from 'read-excel-file/browser'
import Papa from 'papaparse'
import { readMerges, readShapes, fillMerged } from './xlsxMerges.js'
import { applyTableShapes } from './importParser.js'

/** Returns [{ sheet, data: any[][] }] for .xlsx or .csv files. */
export async function readWorkbook(file) {
  const name = file.name.toLowerCase()
  if (name.endsWith('.csv') || name.endsWith('.tsv') || file.type === 'text/csv') {
    const text = await file.text()
    const parsed = Papa.parse(text, { skipEmptyLines: false })
    return [{ sheet: file.name, data: parsed.data }]
  }
  const buf = await file.arrayBuffer()
  const [sheets, merges, shapes] = await Promise.all([readExcelFile(file), readMerges(buf), readShapes(buf)])
  return withShapeTables(fillMerged(sheets, merges), shapes)
}

/** Table numbers drawn as circles next to each block of rows become a Table column (see applyTableShapes). */
export function withShapeTables(sheets, shapes) {
  for (const s of sheets) {
    const res = applyTableShapes(s.data, shapes[s.sheet])
    s.data = res.data
    s.shapeTables = res.tables
    s.shapeConflicts = res.conflicts
  }
  return sheets
}
