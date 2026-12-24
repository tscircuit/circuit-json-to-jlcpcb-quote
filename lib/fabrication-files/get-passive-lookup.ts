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
// Infix/RKM notation like "4k7", "2R2", or "2u2"; skip voltage-suffixed ratings like "10u16V".
const RKM_QUANTITY = /^(\d+)([pnuµmkKMrR])(\d+)(?!\d*[vV])/
const SI_QUANTITY = /^([\d.]+)\s*([pnuµmkKM]?)/

const isSiPrefix = (prefix: string): prefix is SiPrefix =>
  SI_PREFIX_SCALE.has(prefix as SiPrefix)

const parsePassiveQuantity = (
  value: string,
  isResistor: boolean,
): { magnitude: number; prefix: SiPrefix } | undefined => {
  const rkm = value.match(RKM_QUANTITY)
  if (rkm?.[1] && rkm[2] && rkm[3]) {
    if (rkm[2] === "r" || rkm[2] === "R") {
      if (!isResistor) return undefined
      return { magnitude: Number(`${rkm[1]}.${rkm[3]}`), prefix: "" }
    }
    if (!isSiPrefix(rkm[2])) return undefined
    return { magnitude: Number(`${rkm[1]}.${rkm[3]}`), prefix: rkm[2] }
  }
  const quantity = value.match(SI_QUANTITY)
  if (!quantity) return undefined
  const prefix = quantity[2] ?? ""
  if (!isSiPrefix(prefix)) return undefined
  const magnitude = Number(quantity[1])
  return Number.isFinite(magnitude) ? { magnitude, prefix } : undefined
}

/**
 * For a BOM row with no part number, describe a jlcsearch query from its
 * rating and footprint ("10k" + "res0402", "4k7" + "res0402", "100n" + "cap0603").
 * Undefined when the row is not a recognisable chip resistor or capacitor.
 */
export const getPassiveLookup = (bomRow: CsvRow): PassiveLookup | undefined => {
  const footprint = bomRow.Footprint?.match(PASSIVE_FOOTPRINT)
  if (!footprint?.[1] || !footprint[2]) return undefined
  const isResistor = footprint[1].toLowerCase() === "res"
  const parsed = parsePassiveQuantity(
    bomRow.Value || bomRow.Comment || "",
    isResistor,
  )
  if (!parsed) return undefined
  const scale = SI_PREFIX_SCALE.get(parsed.prefix)
  if (scale === undefined) return undefined
  const chipSize = footprint[2]
  return isResistor
    ? {
        category: "resistors",
        query: {
          resistance: String(parsed.magnitude * scale),
          package: chipSize,
        },
      }
    : {
        category: "capacitors",
        query: {
          capacitance: (parsed.magnitude * scale).toExponential(),
          package: chipSize,
        },
      }
}
