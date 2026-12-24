import type { BoardSide } from "../types"
import { parseCsvRows } from "./parse-csv-rows"

/** Which sides the pick-and-place files put parts on, top first. */
export const getSidesWithComponents = (
  ...pickAndPlaceCsvs: string[]
): BoardSide[] => {
  // The filename matcher also catches e.g. "position-sensor-bom.csv".
  // Prefer files with placement columns, but still report invalid input
  // when none of the candidates has a recognized header.
  const candidates = pickAndPlaceCsvs.map(parseCsvRows)
  const placements = candidates.filter((rows) =>
    rows.some((row) => "Layer" in row || "Side" in row),
  )
  const files = placements.length > 0 ? placements : candidates
  const sides = new Set<BoardSide>()
  for (const placementRow of files.flat()) {
    const layer = (placementRow.Layer ?? placementRow.Side ?? "").toLowerCase()
    if (layer.startsWith("t") || layer.startsWith("f")) sides.add("top")
    else if (layer.startsWith("b")) sides.add("bottom")
    else {
      throw new Error(
        `Pick-and-place row for ${placementRow.Designator ?? placementRow.Ref} has no top/bottom layer`,
      )
    }
  }
  const orderedSides: BoardSide[] = ["top", "bottom"]
  return orderedSides.filter((side) => sides.has(side))
}
