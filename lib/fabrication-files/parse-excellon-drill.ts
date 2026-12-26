/** Tool number without leading zeros, e.g. "10" for T10 */
type DrillToolNumber = string

interface DrillTool {
  diameterMm: number
  /** Undefined when the file supplies only file-level plating information. */
  plating?: "Plated" | "NonPlated"
}

export interface DrillHit extends DrillTool {
  x: number
  y: number
  /** For a slot, where the drill stops; null for a round hole */
  slotEnd: { x: number; y: number } | null
}

const TOOL_ATTRIBUTE = /^;\s*#@!\s*TA\.AperFunction,([^,]+)/
const CLEAR_ATTRIBUTE = /^;\s*#@!\s*TD(?:\.AperFunction)?$/
const TOOL_DEFINITION = /^T(\d+)C([\d.]+)/
const TOOL_SELECTION = /^T(\d+)$/
const HIT = /^X(-?[\d.]+)Y(-?[\d.]+)/
const SLOT_END = /^G85X(-?[\d.]+)Y(-?[\d.]+)/
const MM_PER_INCH = 25.4

/** Read the drill hits of an Excellon file. A slot counts as one hit. */
export const parseExcellonDrill = (drillText: string): DrillHit[] => {
  const tools = new Map<DrillToolNumber, DrillTool>()
  const hits: DrillHit[] = []
  let mmPerUnit = 1
  let selectedTool: DrillTool | undefined
  let plating: DrillTool["plating"]
  for (const rawLine of drillText.split("\n")) {
    const line = rawLine.trim()
    if (line === "INCH" || line.startsWith("INCH,")) mmPerUnit = MM_PER_INCH

    // KiCad 10 can combine plated and non-plated tools in a single file.
    // Capture the attribute at definition time, not in the order tools are used.
    const attribute = line.match(TOOL_ATTRIBUTE)
    if (attribute || CLEAR_ATTRIBUTE.test(line)) {
      const value = attribute?.[1]
      plating = value === "Plated" || value === "NonPlated" ? value : undefined
      continue
    }
    const toolDefinition = line.match(TOOL_DEFINITION)
    if (toolDefinition) {
      tools.set(String(Number(toolDefinition[1])), {
        diameterMm: Number(toolDefinition[2]) * mmPerUnit,
        plating,
      })
      continue
    }
    const toolSelection = line.match(TOOL_SELECTION)
    if (toolSelection) {
      const toolNumber = String(Number(toolSelection[1]))
      selectedTool = tools.get(toolNumber)
      if (!selectedTool) {
        throw new Error(`Drill file selects undefined tool T${toolNumber}`)
      }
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
          x: Number(slotEnd[1]) * mmPerUnit,
          y: Number(slotEnd[2]) * mmPerUnit,
        },
      })
      continue
    }
    const hit = line.match(HIT)
    if (!hit) continue
    if (!selectedTool || selectedTool.diameterMm <= 0) {
      throw new Error("Drill file has a hit before any tool is selected")
    }
    hits.push({
      ...selectedTool,
      x: Number(hit[1]) * mmPerUnit,
      y: Number(hit[2]) * mmPerUnit,
      slotEnd: null,
    })
  }
  return hits
}
