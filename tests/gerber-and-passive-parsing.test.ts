import { describe, expect, test } from "bun:test"
import { getPassiveLookup } from "lib/fabrication-files/get-passive-lookup"
import { getSidesWithComponents } from "lib/fabrication-files/get-sides-with-components"
import { summarizeGerber } from "lib/fabrication-files/summarize-gerber"

describe("summarizeGerber RS-274X edge cases", () => {
  test("ignores un-drawn D02 park/home moves when measuring extents", () => {
    // 50mm x 40mm board spanning (100, 100) to (150, 140), ending with a D02 home move to (0, 0)
    const gerber = [
      "%FSLAX46Y46*%",
      "%MOMM*%",
      "%ADD10C,0.05*%",
      "D10*",
      "X100000000Y100000000D02*",
      "X150000000Y100000000D01*",
      "X150000000Y140000000D01*",
      "X100000000Y140000000D01*",
      "X100000000Y100000000D01*",
      "X0Y0D02*",
      "M02*",
    ].join("\n")

    const summary = summarizeGerber(gerber)
    expect(summary.minX).toBe(100)
    expect(summary.maxX).toBe(150)
    expect(summary.minY).toBe(100)
    expect(summary.maxY).toBe(140)
  })

  test("handles explicit + signs, distinct X/Y decimal counts, and MOMM after MOIN", () => {
    const gerber = [
      "%FSLAX35Y36*%",
      "%MOIN*%",
      "%MOMM*%",
      "%ADD10C,0.20*%",
      "D10*",
      "X+100000Y+2000000D02*",
      "X+300000Y+5000000D01*",
      "X+200000Y+3500000D03*",
      "M02*",
    ].join("\n")

    const summary = summarizeGerber(gerber)
    expect(summary.minX).toBe(1)
    expect(summary.maxX).toBe(3)
    expect(summary.minY).toBe(2)
    expect(summary.maxY).toBe(5)
    expect(summary.minDrawWidthMm).toBe(0.2)
    expect(summary.flashes).toEqual([{ x: 2, y: 3.5, diameterMm: 0.2 }])
  })
})

describe("getPassiveLookup SI prefix and whitespace handling", () => {
  test("parses Greek mu (U+03BC), meg prefix, and padded values/footprints", () => {
    expect(
      getPassiveLookup({ Footprint: "cap0603", Value: "10\u03BCF" }),
    ).toEqual(getPassiveLookup({ Footprint: "cap0603", Value: "10uF" }))

    expect(getPassiveLookup({ Footprint: "res0402", Value: "10meg" })).toEqual({
      category: "resistors",
      query: { resistance: String(10e6), package: "0402" },
    })

    expect(
      getPassiveLookup({ Footprint: " res0603 ", Value: " 4.7k " }),
    ).toEqual({
      category: "resistors",
      query: { resistance: "4700", package: "0603" },
    })
  })
})

describe("getSidesWithComponents whitespace handling", () => {
  test("trims padded Layer/Side values in pick-and-place CSV", () => {
    const csv = [
      "Designator,Mid X,Mid Y,Layer,Rotation",
      "R1,1.0,2.0, Top ,0",
      "C1,3.0,4.0, Bottom ,90",
    ].join("\n")
    expect(getSidesWithComponents(csv)).toEqual(["top", "bottom"])
  })
})
