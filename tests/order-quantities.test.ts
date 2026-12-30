import { expect, test } from "bun:test"
import { getOrderQuantities } from "lib/estimate/get-order-quantities"
import { estimateJlcpcbQuote } from "lib/index"
import {
  createBoardFeatures,
  createPricedBomLine,
} from "./fixtures/create-test-order"

test("ignores assembledQuantity when assembly is none", () => {
  expect(
    getOrderQuantities({
      assembly: "none",
      quantity: 5,
      assembledQuantity: 0,
    }),
  ).toEqual({ quantity: 5, assembledQuantity: 0 })

  expect(
    getOrderQuantities({
      assembly: "none",
      quantity: 5,
      assembledQuantity: 9,
    }),
  ).toEqual({ quantity: 5, assembledQuantity: 0 })

  expect(
    getOrderQuantities({
      assembly: "none",
      quantity: 5,
      assembledQuantity: 2.5,
    }),
  ).toEqual({ quantity: 5, assembledQuantity: 0 })

  expect(
    getOrderQuantities({
      assembly: "none",
      quantity: 5,
      assembledQuantity: -1,
    }),
  ).toEqual({ quantity: 5, assembledQuantity: 0 })
})

test("bare-PCB quotes accept round-tripped order quantities", () => {
  const bareQuote = estimateJlcpcbQuote({
    features: createBoardFeatures(),
    bom: [createPricedBomLine()],
    options: { quantity: 5, assembly: "none" },
  })
  expect(bareQuote.order.assembledQuantity).toBe(0)

  const roundTripped = estimateJlcpcbQuote({
    features: createBoardFeatures(),
    bom: [createPricedBomLine()],
    options: {
      quantity: bareQuote.order.quantity,
      assembledQuantity: bareQuote.order.assembledQuantity,
      assembly: bareQuote.order.assembly,
    },
  })
  expect(roundTripped.order.assembledQuantity).toBe(0)
  expect(roundTripped.assemblyTotal).toBe(0)
  expect(roundTripped.grandTotal).toBe(bareQuote.grandTotal)

  const oversized = estimateJlcpcbQuote({
    features: createBoardFeatures(),
    bom: [createPricedBomLine()],
    options: { quantity: 5, assembledQuantity: 9, assembly: "none" },
  })
  expect(oversized.order.assembledQuantity).toBe(0)
  expect(oversized.assemblyTotal).toBe(0)
  expect(oversized.grandTotal).toBe(bareQuote.grandTotal)
})

test("still rejects invalid PCB quantity when assembly is none", () => {
  for (const quantity of [0, -1, 2.5]) {
    expect(() =>
      getOrderQuantities({ assembly: "none", quantity, assembledQuantity: 0 }),
    ).toThrow("PCB quantity must be a whole number")
  }
})

test("still validates assembledQuantity when assembly is enabled", () => {
  for (const assembly of ["auto", "economic", "standard", undefined] as const) {
    expect(() =>
      getOrderQuantities({ assembly, quantity: 5, assembledQuantity: 0 }),
    ).toThrow("Assembled boards must be a whole number")
    expect(() =>
      getOrderQuantities({ assembly, quantity: 5, assembledQuantity: 2.5 }),
    ).toThrow("Assembled boards must be a whole number")
    expect(() =>
      getOrderQuantities({ assembly, quantity: 5, assembledQuantity: 6 }),
    ).toThrow("Cannot assemble 6 boards from 5 PCBs")
  }
})
