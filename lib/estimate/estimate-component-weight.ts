import type { PricedBomLine } from "../types"

// Approximate grams per installed component. A package is more specific
// than a broad catalog category such as "Capacitors".
const packageGrams: Record<string, number> = {
  "0201": 0.0002,
  "0402": 0.001,
  "0603": 0.003,
  "0805": 0.006,
  "1206": 0.01,
  "1210": 0.03,
  "SOT-23": 0.008,
  "SOT-89": 0.05,
  "SOD-123": 0.01,
  "SOIC-8": 0.08,
  "TO-252": 0.3,
}

// When the catalog omits the category, use the reference prefix if known.
const categoryGrams: [RegExp, number][] = [
  [/terminal block/i, 2],
  [/connector|^J$/i, 0.75],
  [/relay|transformer/i, 5],
  [/buzzer|speaker|audio products|^BZ$/i, 1],
  [/switch|inductor|^(SW|L)$/i, 0.3],
  [/resistor|diode|transistor|\bled\b|^[RDQ]$/i, 0.01],
]

const estimatePartGrams = ({ part, designators }: PricedBomLine): number => {
  const { weightGrams, category, package: packageName } = part
  if (
    weightGrams !== undefined &&
    weightGrams > 0 &&
    Number.isFinite(weightGrams)
  ) {
    return weightGrams
  }
  const grams = packageGrams[packageName.trim().toUpperCase()]
  if (grams !== undefined) return grams
  const prefix = designators[0]?.match(/^[A-Za-z]+/)?.[0]
  const kind = category || prefix || ""
  for (const [pattern, estimate] of categoryGrams) {
    if (pattern.test(kind)) return estimate
  }
  return 0.1
}

/** Count placements per PCB. Spares and minimum purchase quantities stay off the board. */
export const estimateComponentGramsPerBoard = (bom: readonly PricedBomLine[]) =>
  bom.reduce(
    (grams, line) => grams + line.quantity * estimatePartGrams(line),
    0,
  )
