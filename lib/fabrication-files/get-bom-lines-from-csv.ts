import type { BomLine, LcscPartNumber } from "../types"
import { getPassiveLookup } from "./get-passive-lookup"
import { parseCsvRows } from "./parse-csv-rows"

/** Part number, or the descriptive fields that determine the lookup. */
type BomGroupKey = string

const LCSC_PART_NUMBER = /^C\d+$/i

/**
 * Group the rows of a JLCPCB BOM CSV into lines. Rows sharing a part number
 * (or, lacking one, the same comment, value and footprint) share a line.
 */
export const getBomLinesFromCsv = (bomCsv: string): BomLine[] => {
  const linesByGroup = new Map<BomGroupKey, BomLine>()
  for (const bomRow of parseCsvRows(bomCsv)) {
    const designators = (bomRow.Designator ?? "")
      .split(/[,\s]+/)
      .filter(Boolean)
    if (designators.length === 0) continue
    const partNumber = (
      bomRow["JLCPCB Part #"] ??
      bomRow["LCSC Part #"] ??
      bomRow.LCSC ??
      ""
    ).trim()
    const comment = bomRow.Comment || bomRow.Value || ""
    // getPassiveLookup prefers Value, even when Comment is a generic label.
    const groupKey: BomGroupKey = partNumber
      ? `part:${partNumber}`
      : JSON.stringify([comment, bomRow.Value || comment, bomRow.Footprint])
    const existingLine = linesByGroup.get(groupKey)
    if (existingLine) {
      linesByGroup.set(groupKey, {
        ...existingLine,
        designators: [...existingLine.designators, ...designators],
        quantity: existingLine.quantity + designators.length,
      })
      continue
    }
    const requestedJlcPartNumber: LcscPartNumber | undefined =
      LCSC_PART_NUMBER.test(partNumber) ? partNumber.toUpperCase() : undefined
    linesByGroup.set(groupKey, {
      designators,
      quantity: designators.length,
      comment,
      requestedJlcPartNumber,
      passiveLookup: requestedJlcPartNumber
        ? undefined
        : getPassiveLookup(bomRow),
    })
  }
  return [...linesByGroup.values()]
}
