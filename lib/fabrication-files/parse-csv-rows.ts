import Papa from "papaparse"

/** A header-row column name, e.g. "Designator" */
type CsvColumnName = string

/** One CSV record, keyed by column name */
export type CsvRow = Partial<Record<CsvColumnName, string>>

export const parseCsvRows = (csvText: string): CsvRow[] => {
  // JLCPCB's BOM and pick-and-place files are comma-separated. Saying so
  // keeps a one-column file from failing delimiter detection.
  const parsed = Papa.parse<CsvRow>(csvText.trim(), {
    header: true,
    skipEmptyLines: true,
    delimiter: ",",
  })
  for (const error of parsed.errors) {
    // Optional trailing cells can be omitted, and some exports pad rows
    // with empty cells. Non-empty overflow can shift a part number or layer.
    if (error.code === "TooFewFields") continue
    if (error.code === "TooManyFields" && error.row !== undefined) {
      const extra: unknown = parsed.data[error.row]?.__parsed_extra
      if (Array.isArray(extra) && extra.every((cell) => !cell.trim())) continue
      throw new Error(
        `CSV data row ${error.row + 1} has more fields than the header. Quote fields containing commas.`,
      )
    }
    throw new Error(`Could not read CSV (row ${error.row}): ${error.message}`)
  }
  const { data: csvRows } = parsed
  return csvRows
}
