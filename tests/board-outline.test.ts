import { expect, test } from "bun:test"
import {
  getQuoteInputsFromFabricationFiles,
  quoteFabricationFiles,
} from "lib/index"

const bundle = (outline: string) => ({
  "Edge_Cuts.gbr":
    "%FSLAX46Y46*%\n%MOMM*%\n%ADD10C,0.05*%\nD10*\n" + outline + "\nM02*",
  "F_Cu.gbr": "M02*",
  "B_Cu.gbr": "M02*",
})

test.each([
  ["header only", ""],
  ["no plotted coordinates", "G04 No edge cuts*"],
  ["single position", "X0Y0D02*"],
  ["no width", "X0Y0D02*X0Y4000000D01*"],
  ["no height", "X0Y0D02*X4000000Y0D01*"],
  ["width rounded to zero", "X0Y0D02*X4000Y4000000D01*"],
])("rejects an unmeasurable outline (%s)", (_, outline) => {
  expect(() => getQuoteInputsFromFabricationFiles(bundle(outline))).toThrow(
    /board outline.*positive/i,
  )
})

test("an empty outline cannot produce a bare-board quote with infinite freight", async () => {
  await expect(
    quoteFabricationFiles({
      files: { ...bundle(""), "Edge_Cuts.gbr": "" },
      options: { assembly: "none" },
    }),
  ).rejects.toThrow(/board outline.*positive/i)
})

test("negative coordinates and empty copper layers can still give valid dimensions", async () => {
  const quote = await quoteFabricationFiles({
    files: bundle(
      "X-3000000Y-1000000D02*X1000000Y-1000000D01*X1000000Y1000000D01*X-3000000Y1000000D01*X-3000000Y-1000000D01*",
    ),
    options: { assembly: "none" },
  })
  expect(quote.features).toMatchObject({ widthMm: 4, heightMm: 2 })
  expect(quote.shippingOptions.length).toBeGreaterThan(0)
  expect(
    quote.shippingOptions.every((option) => Number.isFinite(option.total)),
  ).toBe(true)
})
