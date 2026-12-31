import { expect, test } from "bun:test"
import { lookupJlcParts } from "lib/index"
import type { BomLine } from "lib/index"
import {
  createFakeFetch,
  createFootprintShapes,
} from "./fixtures/create-fake-fetch"

const line: BomLine = {
  designators: ["U1"],
  quantity: 1,
  comment: "PART7",
  requestedJlcPartNumber: "C7",
}

const baseComponent = {
  mfr: "PART7",
  package: "0603",
  is_basic: false,
  is_preferred: true,
  stock: 42,
}

test.each(["[]", "[ ]"])(
  "falls back to search pricing when catalog price is %j instead of treating it as $0",
  async (emptyTiers) => {
    const result = await lookupJlcParts([line], {
      fetch: createFakeFetch({
        catalogComponents: {
          C7: {
            ...baseComponent,
            price: emptyTiers,
            weight_grams: 0.004,
            category: "Resistors",
          },
        },
        components: {
          C7: { ...baseComponent, price: 0.5 },
        },
        footprintShapes: {
          C7: createFootprintShapes({ smt: 2, throughHole: 0 }),
        },
      }),
      jlcsearchBaseUrl: "https://jlcsearch.test",
    })
    expect(result.unresolvedBomLines).toEqual([])
    expect(result.pricedBom[0]?.part).toMatchObject({
      lcsc: "C7",
      unitPrice: 0.5,
      priceTiers: [],
      weightGrams: 0.004,
      category: "Resistors",
    })
  },
)

test("marks a part unresolved when catalog price is an empty array and search has no match", async () => {
  const result = await lookupJlcParts([line], {
    fetch: createFakeFetch({
      catalogComponents: {
        C7: { ...baseComponent, price: "[]" },
      },
      components: {},
    }),
    jlcsearchBaseUrl: "https://jlcsearch.test",
  })
  expect(result.pricedBom).toEqual([])
  expect(result.unresolvedBomLines).toEqual([
    { line, reason: "C7 is not on jlcsearch" },
  ])
})

test("rejects malformed array prices instead of coercing single-element arrays via Number()", async () => {
  await expect(
    lookupJlcParts([line], {
      fetch: createFakeFetch({
        catalogComponents: {
          C7: { ...baseComponent, price: "[5]" },
        },
        components: {},
      }),
      jlcsearchBaseUrl: "https://jlcsearch.test",
    }),
  ).rejects.toThrow("Unexpected answer from jlcsearch for C7")
})

test.each([
  ["0.02", 0.02],
  [".05", 0.05],
  ["1e-2", 0.01],
])(
  "parses plain numeric catalog price string %s",
  async (price, expectedPrice) => {
    const result = await lookupJlcParts([line], {
      fetch: createFakeFetch({
        catalogComponents: {
          C7: { ...baseComponent, price },
        },
        footprintShapes: {
          C7: createFootprintShapes({ smt: 2, throughHole: 0 }),
        },
      }),
      jlcsearchBaseUrl: "https://jlcsearch.test",
    })
    expect(result.pricedBom[0]?.part).toMatchObject({
      unitPrice: expectedPrice,
      priceTiers: [],
    })
  },
)
