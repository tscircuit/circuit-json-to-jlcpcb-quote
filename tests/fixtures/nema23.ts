import { readFileSync } from "node:fs"
import { parseCsvRows } from "lib/fabrication-files/parse-csv-rows"
import {
  createBoardFeatures,
  createJlcPart,
  createPricedBomLine,
} from "./create-test-order"

// imrishabh18/nema23-stepper-controller-ch32x035 v3.0.0, priced at 50 boards.
// Freeze the installed quantities, package names and categories for offline replay.
export const nema23Features = createBoardFeatures({
  widthMm: 56,
  heightMm: 56,
  viaCount: 134,
  holeCount: 154,
  minTraceWidthMm: 0.17,
  smallestVia: { holeDiameterMm: 0.3, padDiameterMm: 0.5 },
  smtJointsPerBoard: 220,
})

const csv = readFileSync(
  new URL("../assets/nema23-bom.csv", import.meta.url),
  "utf8",
)
export const nema23Bom = parseCsvRows(csv).map((row) => {
  if (!row.designators || !row.lcsc) throw new Error("Missing NEMA23 part")
  const designators = row.designators.split(" ")
  return createPricedBomLine({
    designators,
    quantity: designators.length,
    part: createJlcPart({
      lcsc: row.lcsc,
      package: row.package,
      category: row.category,
      isBasic: row.isBasic === "true",
      unitPrice: Number(row.unitPrice),
      billing: { spareQuantity: Number(row.spares), minimumQuantity: 0 },
    }),
    footprintJoints: {
      smt: Number(row.smt),
      throughHole: Number(row.throughHole),
    },
  })
})
