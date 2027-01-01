import { expect, test } from "bun:test"
import { getBomLinesFromCsv } from "lib/fabrication-files/get-bom-lines-from-csv"

// U+00B5 MICRO SIGN and U+03BC GREEK SMALL LETTER MU look alike.
test.each(["u", "\u00b5", "\u03bc"])(
  "read %s as micro in BOM values and comments",
  (prefix) => {
    const lines = getBomLinesFromCsv(
      [
        "Designator,Value,Comment,Footprint",
        `C1,1 ${prefix}F,,cap0603`,
        `C2,,2${prefix}F,cap0402`,
      ].join("\n"),
    )
    expect(lines.map((line) => line.passiveLookup)).toEqual([
      {
        category: "capacitors",
        query: { capacitance: "1e-6", package: "0603" },
      },
      {
        category: "capacitors",
        query: { capacitance: "2e-6", package: "0402" },
      },
    ])
  },
)
