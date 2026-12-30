import {
  fabricationFilePatterns,
  findFabricationFile,
  findFabricationFiles,
} from "./fabrication-files/find-fabrication-files"
import { getBomLinesFromCsv } from "./fabrication-files/get-bom-lines-from-csv"
import { getSidesWithComponents } from "./fabrication-files/get-sides-with-components"
import { getViaSizes } from "./fabrication-files/get-via-sizes"
import { isOnDrillHit } from "./fabrication-files/is-on-drill-hit"
import {
  type DrillHit,
  parseExcellonDrill,
} from "./fabrication-files/parse-excellon-drill"
import { summarizeGerber } from "./fabrication-files/summarize-gerber"
import { fabricationFileRules, fabricationPrices } from "./jlcpcb-price-table"
import type {
  BoardFeatures,
  BomLine,
  FabricationFiles,
  JlcpcbQuoteOptions,
} from "./types"

const roundToHundredthMm = (lengthMm: number) =>
  Math.round(lengthMm * 100) / 100

const getPasteOpenings = (files: FabricationFiles, pastePattern: RegExp) => {
  const pasteGerber = findFabricationFile(files, pastePattern)
  return pasteGerber === undefined ? [] : summarizeGerber(pasteGerber).flashes
}

const countPasteOpenings = (
  files: FabricationFiles,
  pastePattern: RegExp,
): number => getPasteOpenings(files, pastePattern).length

/**
 * Read what the quote needs out of a JLCPCB fabrication bundle: Gerbers,
 * Excellon drills, the BOM CSV and the pick-and-place CSV.
 *
 * Fabrication files do not say what the board is made of or how thick it
 * is; those are order-form choices. A stiffener layer marks the board as
 * flex (only flex boards carry stiffeners), otherwise it is FR4, and the
 * thickness is the order form's default for that material. Callers that know
 * the real board override both fields.
 */
export const getQuoteInputsFromFabricationFiles = (
  files: FabricationFiles,
  options: Pick<JlcpcbQuoteOptions, "assembly"> = {},
): { features: BoardFeatures; bom: BomLine[]; warnings: string[] } => {
  const warnings: string[] = []

  const outlineGerber = findFabricationFile(
    files,
    fabricationFilePatterns.boardOutline,
  )
  if (outlineGerber === undefined) {
    throw new Error("No board outline (Edge_Cuts) gerber found")
  }
  const outline = summarizeGerber(outlineGerber)

  const copperFiles = findFabricationFiles(
    files,
    fabricationFilePatterns.copper,
  )
  const topCopperFile = copperFiles.find((copperFile) =>
    fabricationFilePatterns.topCopper.test(copperFile.fileName),
  )
  if (!topCopperFile) throw new Error("No top copper (F_Cu) gerber found")
  const traceWidthsMm = copperFiles.flatMap((copperFile) => {
    const { minDrawWidthMm } = summarizeGerber(copperFile.content)
    return minDrawWidthMm === null ? [] : [minDrawWidthMm]
  })

  const platedHits: DrillHit[] = []
  const nonPlatedHits: DrillHit[] = []
  for (const drillFile of findFabricationFiles(
    files,
    fabricationFilePatterns.drill,
  )) {
    const isNonPlated =
      fabricationFilePatterns.nonPlatedDrillName.test(drillFile.fileName) ||
      fabricationFilePatterns.nonPlatedDrillContent.test(drillFile.content)
    const hits = parseExcellonDrill(drillFile.content)
    if (isNonPlated) nonPlatedHits.push(...hits)
    else platedHits.push(...hits)
  }
  const viaHits = platedHits.filter(
    (hit) => hit.diameterMm <= fabricationFileRules.maxViaHoleMm,
  )
  const bomCsv = findFabricationFile(files, fabricationFilePatterns.bom)
  const bom = bomCsv === undefined ? [] : getBomLinesFromCsv(bomCsv)
  const pickAndPlaceCsv = findFabricationFile(
    files,
    fabricationFilePatterns.pickAndPlace,
  )?.trim()
  const sidesWithComponents = pickAndPlaceCsv
    ? getSidesWithComponents(pickAndPlaceCsv)
    : []
  // A header-only CSV cannot tell us which sides to assemble or count joints on.
  if (
    options.assembly !== "none" &&
    bom.length > 0 &&
    sidesWithComponents.length === 0
  ) {
    throw new Error(
      "The bundle has a BOM but no pick-and-place CSV with placements. Supply placement rows or request bare PCBs.",
    )
  }

  const topPasteOpenings = countPasteOpenings(
    files,
    fabricationFilePatterns.topPaste,
  )
  const bottomPasteOpenings = countPasteOpenings(
    files,
    fabricationFilePatterns.bottomPaste,
  )
  // Through-hole pins of top-side parts come out on the bottom, and tscircuit
  // exports paste openings on them. Only openings elsewhere are unexpected.
  const strayBottomPasteOpenings = sidesWithComponents.includes("bottom")
    ? 0
    : getPasteOpenings(files, fabricationFilePatterns.bottomPaste).filter(
        (opening) => !isOnDrillHit(opening, platedHits),
      ).length
  if (strayBottomPasteOpenings > 0) {
    warnings.push(
      `${strayBottomPasteOpenings} paste openings on the bottom are not on a through-hole pin and no parts are placed there; not counted as joints`,
    )
  }

  const stiffenerCount = findFabricationFiles(
    files,
    fabricationFilePatterns.stiffener,
  ).length
  const viaSizes = getViaSizes({
    viaHits,
    topCopper: summarizeGerber(topCopperFile.content),
  })

  return {
    features: {
      widthMm: roundToHundredthMm(outline.maxX - outline.minX),
      heightMm: roundToHundredthMm(outline.maxY - outline.minY),
      numLayers: copperFiles.length,
      thicknessMm:
        stiffenerCount > 0
          ? fabricationPrices.flex.defaultThicknessMm
          : fabricationPrices.pricedRigidThicknessMm,
      material: stiffenerCount > 0 ? "flex" : "fr4",
      stiffenerCount,
      viaCount: viaHits.length,
      smallestVia: viaSizes[0] ?? null,
      viaSizes,
      holeCount: platedHits.length + nonPlatedHits.length,
      minTraceWidthMm:
        traceWidthsMm.length > 0 ? Math.min(...traceWidthsMm) : null,
      sidesWithComponents,
      smtJointsPerBoard:
        (sidesWithComponents.includes("top") ? topPasteOpenings : 0) +
        (sidesWithComponents.includes("bottom") ? bottomPasteOpenings : 0),
    },
    bom,
    warnings,
  }
}
