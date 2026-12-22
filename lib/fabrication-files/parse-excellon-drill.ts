/** Tool number without leading zeros, e.g. "10" for T10 */
type DrillToolNumber = string

export interface DrillHit {
  diameterMm: number
  x: number
  y: number
  /** For a slot, where the drill stops; null for a round hole */
  slotEnd: { x: number; y: number } | null
}

const TOOL_DEFINITION = /^T(\d+)C([\d.]+)/
const TOOL_SELECTION = /^T(\d+)$/
const HIT = /^X(-?[\d.]+)Y(-?[\d.]+)/
const SLOT_END = /^G85X(-?[\d.]+)Y(-?[\d.]+)/
const KICAD_FIXED_FORMAT =
  /^;\s*FORMAT=\{(\d):(\d)\s*\/\s*absolute\s*\/\s*(?:metric|inch)\s*\/\s*(suppress leading zeros|suppress trailing zeros|keep zeros)\}/im
const MM_PER_INCH = 25.4

/** Read the drill hits of an Excellon file. A slot counts as one hit. */
export const parseExcellonDrill = (drillText: string): DrillHit[] => {
  const toolDiameters = new Map<DrillToolNumber, number>()
  const hits: DrillHit[] = []
  let mmPerUnit = 1
  let selectedDiameterMm = 0

  // LZ/TZ alone does not declare a precision. Keep unmarked files in plain units.
  const format = drillText.match(KICAD_FIXED_FORMAT)
  const decimals = Number(format?.[2] ?? 0)
  const scale = 10 ** decimals
  const paddedWidth =
    format?.[3]?.toLowerCase() === "suppress trailing zeros"
      ? Number(format[1]) + decimals
      : 0

  const coordinateMm = (text: string) => {
    if (!format || text.includes(".")) return Number(text) * mmPerUnit
    // The sign is outside the fixed-width digit field.
    const width = paddedWidth + (text.startsWith("-") ? 1 : 0)
    return (Number(text.padEnd(width, "0")) / scale) * mmPerUnit
  }

  for (const rawLine of drillText.split("\n")) {
    const line = rawLine.trim()
    if (line === "INCH" || line.startsWith("INCH,")) mmPerUnit = MM_PER_INCH

    const toolDefinition = line.match(TOOL_DEFINITION)
    if (toolDefinition) {
      toolDiameters.set(
        String(Number(toolDefinition[1])),
        Number(toolDefinition[2]) * mmPerUnit,
      )
      continue
    }
    const toolSelection = line.match(TOOL_SELECTION)
    if (toolSelection) {
      const toolNumber = String(Number(toolSelection[1]))
      const diameterMm = toolDiameters.get(toolNumber)
      if (diameterMm === undefined) {
        throw new Error(`Drill file selects undefined tool T${toolNumber}`)
      }
      selectedDiameterMm = diameterMm
      continue
    }
    // "G85X..Y.." is the far end of a slot whose start is the previous hit.
    const slotEnd = line.match(SLOT_END)
    if (slotEnd) {
      const slotStart = hits.pop()
      if (!slotStart) throw new Error("Drill file has a slot end with no start")
      hits.push({
        ...slotStart,
        slotEnd: {
          x: coordinateMm(slotEnd[1]!),
          y: coordinateMm(slotEnd[2]!),
        },
      })
      continue
    }
    const hit = line.match(HIT)
    if (!hit) continue
    if (selectedDiameterMm <= 0) {
      throw new Error("Drill file has a hit before any tool is selected")
    }
    hits.push({
      diameterMm: selectedDiameterMm,
      x: coordinateMm(hit[1]!),
      y: coordinateMm(hit[2]!),
      slotEnd: null,
    })
  }
  return hits
}
