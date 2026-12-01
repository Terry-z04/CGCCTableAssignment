import readExcelFile from 'read-excel-file/browser'
import Papa from 'papaparse'
import { readMerges, fillMerged } from './xlsxMerges.js'

/** Returns [{ sheet, data: any[][] }] for .xlsx or .csv files. */
export async function readWorkbook(file) {
  const name = file.name.toLowerCase()
  if (name.endsWith('.csv') || name.endsWith('.tsv') || file.type === 'text/csv') {
    const text = await file.text()
    const parsed = Papa.parse(text, { skipEmptyLines: false })
    return [{ sheet: file.name, data: parsed.data }]
  }
  const [sheets, merges] = await Promise.all([readExcelFile(file), file.arrayBuffer().then(readMerges)])
  return fillMerged(sheets, merges)
}
