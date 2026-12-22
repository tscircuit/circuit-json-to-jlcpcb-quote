import { expect, test } from "bun:test"
import { estimateOrderWeightGrams, estimateOrderWeightKg } from "lib/index"
import {
  createBoardFeatures,
  createJlcPart,
  createPricedBomLine,
} from "./fixtures/create-test-order"

const order = {
  features: createBoardFeatures({ widthMm: 56, heightMm: 56 }),
  quantity: 50,
  assembledQuantity: 10,
}

test.each([
  { weightGrams: 0.002, package: "0402", category: "Resistors", grams: 0.002 },
  {
    weightGrams: undefined,
    package: "0402",
    category: "Resistors",
    grams: 0.001,
  },
  { weightGrams: -1, package: "SMD", category: "Relays", grams: 5 },
  { weightGrams: NaN, package: "SMD", category: "Connectors", grams: 0.75 },
  { weightGrams: undefined, package: "SMD", category: "", grams: 0.1 },
])(
  "part weight from $weightGrams g, package $package, category $category",
  ({ grams, ...metadata }) => {
    const bom = [createPricedBomLine({ part: createJlcPart(metadata) })]
    expect(
      estimateOrderWeightGrams({ ...order, bom }).componentGrams,
    ).toBeCloseTo(grams * order.assembledQuantity, 5)
  },
)

test("only the populated boards carry parts, regardless of billing minimums", () => {
  const bom = [
    createPricedBomLine({
      quantity: 2,
      part: createJlcPart({
        weightGrams: 1.25,
        billing: { spareQuantity: 20, minimumQuantity: 1000 },
      }),
    }),
    createPricedBomLine({
      designators: ["J1"],
      part: createJlcPart({ package: "SMD" }),
    }),
  ]
  const loaded = estimateOrderWeightGrams({ ...order, bom })
  const empty = estimateOrderWeightGrams({ ...order, bom: [] })
  expect(loaded.componentGrams).toBe((2 * 1.25 + 0.75) * 10)
  expect(loaded.pcbGrams).toBe(empty.pcbGrams)
  expect(loaded.packagingGrams).toBe(empty.packagingGrams)
  expect(estimateOrderWeightKg({ ...order, bom, assembly: "none" })).toBe(0.671)
  expect(estimateOrderWeightKg({ ...order, bom, assembledQuantity: 0 })).toBe(
    0.671,
  )
})

test("the service affects packing independently of the PCB and component weights", () => {
  const bom = [createPricedBomLine()]
  const economic = estimateOrderWeightGrams({
    ...order,
    bom,
    assembly: "economic",
  })
  const standard = estimateOrderWeightGrams({
    ...order,
    bom,
    assembly: "standard",
  })
  expect(economic.packagingGrams).toBeLessThan(standard.packagingGrams)
  expect(economic.componentGrams).toBe(standard.componentGrams)
  expect(economic.pcbGrams).toBe(standard.pcbGrams)
})
