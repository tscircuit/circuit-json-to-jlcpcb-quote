import type { PassiveLookup } from "../types"
import type { CsvRow } from "./parse-csv-rows"

const SI_PREFIX_SCALE = new Map<SiPrefix, number>([
  ["p", 1e-12],
  ["n", 1e-9],
  ["u", 1e-6],
  ["µ", 1e-6],
  ["m", 1e-3],
  ["", 1],
  ["k", 1e3],
  ["K", 1e3],
  ["M", 1e6],
])
type SiPrefix = "p" | "n" | "u" | "µ" | "m" | "" | "k" | "K" | "M"

const PASSIVE_FOOTPRINT = /^(res|cap)(\d{4})/i
// Do not fall back to the mantissa when an exponent is incomplete.
const SI_QUANTITY = /^([\d.]+(?:[eE][+-]?\d+)?)(?![\d.eE])\s*([pnuµmkKM]?)/

const isSiPrefix = (prefix: string): prefix is SiPrefix =>
  SI_PREFIX_SCALE.has(prefix as SiPrefix)

/**
 * For a BOM row with no part number, describe a jlcsearch query from its
 * rating and footprint ("10k" + "res0402", "100n" + "cap0603"). Undefined
 * when the row is not a recognisable chip resistor or capacitor.
 */
export const getPassiveLookup = (bomRow: CsvRow): PassiveLookup | undefined => {
  const footprint = bomRow.Footprint?.match(PASSIVE_FOOTPRINT)
  const quantity = (bomRow.Value || bomRow.Comment || "").match(SI_QUANTITY)
  if (!footprint?.[1] || !footprint[2] || !quantity) return undefined
  const prefix = quantity[2] ?? ""
  if (!isSiPrefix(prefix)) return undefined
  const scale = SI_PREFIX_SCALE.get(prefix)
  if (scale === undefined) return undefined
  const literal = quantity[1] ?? ""
  const rating = Number(literal) * scale
  if (!Number.isFinite(rating)) return undefined
  // Underflow must not turn a nonzero rating into a zero-ohm jumper.
  if (rating === 0 && /^[\d.]*[1-9]/.test(literal)) return undefined
  const chipSize = footprint[2]
  return footprint[1].toLowerCase() === "res"
    ? {
        category: "resistors",
        query: { resistance: String(rating), package: chipSize },
      }
    : {
        category: "capacitors",
        query: {
          capacitance: rating.toExponential(),
          package: chipSize,
        },
      }
}
