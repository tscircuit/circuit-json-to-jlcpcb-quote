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
  /^;\s*FORMAT=\{(\d):(\d)\s*\/\s*absolute\s*\/\s*(metric|inch)\s*\/\s*(suppress leading zeros|suppress trailing zeros|keep zeros)\}$/i
const MM_PER_INCH = 25.4

/** Only trust an unambiguous KiCad header. LZ/TZ alone gives no precision. */
const readFixedFormat = (lines: string[]) => {
  let inHeader = false
  let format: RegExpMatchArray | undefined
  let units: string | undefined
  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue
    if (!inHeader) {
      if (line.startsWith(";")) continue
      if (line !== "M48") return
      inHeader = true
      continue
    }
    if (line.startsWith(";")) {
      if (!/^;\s*FORMAT=\{.*\}$/i.test(line)) continue
      const next = line.toLowerCase().match(KICAD_FIXED_FORMAT)
      if (!next) return
      // Compare captured fields so differences in spacing don't count as conflicts.
      if (format?.some((value, i) => i > 0 && value !== next[i])) return
      format = next
    } else if (/^(METRIC|INCH)(,|$)/.test(line)) {
      if (units && units !== line) return
      units = line
    } else if (line !== "FMAT,2" && !TOOL_DEFINITION.test(line)) {
      // The header ends at % or M95. Stop at drill commands even if it is missing.
      break
    }
  }
  if (!format || !units) return
  const [, wholeDigits, fractionalDigits, unitName, mode] = format
  const trailing = mode === "suppress trailing zeros"
  const unit = unitName?.toUpperCase()
  // KiCad writes LZ when trailing zeros are omitted, TZ when leading ones are.
  if (units !== unit && units !== `${unit},${trailing ? "LZ" : "TZ"}`) return
  const decimals = Number(fractionalDigits)
  return {
    scale: 10 ** decimals,
    paddedWidth: trailing ? Number(wholeDigits) + decimals : 0,
  }
}

/** Read the drill hits of an Excellon file. A slot counts as one hit. */
export const parseExcellonDrill = (drillText: string): DrillHit[] => {
  const toolDiameters = new Map<DrillToolNumber, number>()
  const hits: DrillHit[] = []
  let mmPerUnit = 1
  let selectedDiameterMm = 0

  const lines = drillText.split("\n")
  const format = readFixedFormat(lines)

  const coordinateMm = (text: string) => {
    if (!format || text.includes(".")) return Number(text) * mmPerUnit
    // The sign is outside the fixed-width digit field.
    const width = format.paddedWidth + (text.startsWith("-") ? 1 : 0)
    return (Number(text.padEnd(width, "0")) / format.scale) * mmPerUnit
  }

  for (const rawLine of lines) {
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
