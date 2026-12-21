import { expect, test } from "bun:test"
import { getQuoteInputsFromFabricationFiles } from "lib/index"

const layer = (body: string, unit = "MM") =>
  `%FSLAX46Y46*%\n%MO${unit}*%\n%ADD10C,0.1*%\nD10*\nG75*\n${body}\nM02*`

const measure = (outline: string, unit = "MM") =>
  getQuoteInputsFromFabricationFiles({
    "Edge_Cuts.gbr": layer(outline, unit),
    "F_Cu.gbr": layer("X0Y0D03*"),
  }).features

test("a full circle has a diameter even when both endpoints coincide", () => {
  const board = measure(
    "X15000000Y10000000D02*G03*X15000000Y10000000I-5000000J0D01*",
  )
  expect([board.widthMm, board.heightMm]).toEqual([10, 10])
})

test("a clockwise semicircle includes the peak between its endpoints", () => {
  const board = measure("X0Y0D02*G02X10000000Y0I5000000J0D01*G01*X0Y0D01*")
  expect([board.widthMm, board.heightMm]).toEqual([10, 5])
})

test("a short sweep across zero degrees includes only its right extreme", () => {
  const board = measure(
    "X3000000Y-4000000D02*G03*Y4000000I-3000000J4000000D01*G01*Y-4000000D01*",
  )
  expect([board.widthMm, board.heightMm]).toEqual([2, 8])
})

test("reversing direction takes the long sweep around the same center", () => {
  const board = measure(
    "X3000000Y-4000000D02*G02*Y4000000I-3000000J4000000D01*G01*Y-4000000D01*",
  )
  expect([board.widthMm, board.heightMm]).toEqual([8, 10])
})

test("modal arcs in inches use the same scale for offsets and endpoints", () => {
  const board = measure(
    "X0Y0D02*G02*X1000000Y0I500000J0D01*X0Y0I-500000J0D01*",
    "IN",
  )
  expect([board.widthMm, board.heightMm]).toEqual([25.4, 25.4])
})

test("a full circular copper draw contributes to minimum trace width", () => {
  const { features } = getQuoteInputsFromFabricationFiles({
    "Edge_Cuts.gbr": layer("X0Y0D02*X12000000Y12000000D01*"),
    "F_Cu.gbr": layer("X9000000Y5000000D02*G02*I-4000000J0D01*"),
  })
  expect(features.minTraceWidthMm).toBe(0.1)
})

test("region contours and zero-length linear moves are not copper traces", () => {
  const { features } = getQuoteInputsFromFabricationFiles({
    "Edge_Cuts.gbr": layer("X0Y0D02*X12000000Y12000000D01*"),
    "F_Cu.gbr": layer(
      "G36*X9000000Y5000000D02*G02*I-4000000J0D01*G37*G01*X9000000Y5000000D01*",
    ),
  })
  expect(features.minTraceWidthMm).toBeNull()
})
