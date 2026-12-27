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
// Absolute drill coordinates are modal: either axis may repeat implicitly.
const POSITION =
  /^(G85)?(?=[XY])(?:X([+-]?[\d.]+))?(?:Y([+-]?[\d.]+))?(?=\s*(?:$|;|G85))/
const MM_PER_INCH = 25.4

/** Read the drill hits of an Excellon file. A slot counts as one hit. */
export const parseExcellonDrill = (drillText: string): DrillHit[] => {
  const toolDiameters = new Map<DrillToolNumber, number>()
  const hits: DrillHit[] = []
  let mmPerUnit = 1
  let selectedDiameterMm = 0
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
    const position = line.match(POSITION)
    if (!position) continue
    const [, isSlotEnd, xText, yText] = position
    const previous = hits.at(-1)
    const start = previous?.slotEnd ?? previous
    const x = xText === undefined ? (start?.x ?? 0) : Number(xText) * mmPerUnit
    const y = yText === undefined ? (start?.y ?? 0) : Number(yText) * mmPerUnit

    // G85 completes the previous hit rather than drilling a second hole.
    if (isSlotEnd) {
      if (!previous) throw new Error("Drill file has a slot end with no start")
      previous.slotEnd = { x, y }
      continue
    }
    if (selectedDiameterMm <= 0) {
      throw new Error("Drill file has a hit before any tool is selected")
    }
    hits.push({ diameterMm: selectedDiameterMm, x, y, slotEnd: null })
  }
  return hits
}
