import { expect, test } from "bun:test"
import { getPassiveLookup } from "lib/fabrication-files/get-passive-lookup"

test.each([
  { value: "4k7", expected: "4700" },
  { value: "4K7", expected: "4700" },
  { value: "1M5", expected: "1500000" },
  { value: "2R2", expected: "2.2" },
  { value: "2r2", expected: "2.2" },
  { value: "0R22", expected: "0.22" },
  { value: "4k7 1%", expected: "4700" },
])(
  "parses RKM resistor value $value as $expected ohms",
  ({ value, expected }) => {
    expect(getPassiveLookup({ Footprint: "res0402", Value: value })).toEqual({
      category: "resistors",
      query: { resistance: expected, package: "0402" },
    })
  },
)

test.each([
  { value: "4n7", equivalent: "4.7n" },
  { value: "2u2", equivalent: "2.2u" },
  { value: "2µ2", equivalent: "2.2u" },
  { value: "4p7", equivalent: "4.7p" },
])(
  "parses RKM capacitor value $value identically to $equivalent",
  ({ value, equivalent }) => {
    expect(getPassiveLookup({ Footprint: "cap0603", Value: value })).toEqual(
      getPassiveLookup({ Footprint: "cap0603", Value: equivalent }),
    )
  },
)

test("preserves standard SI passive values and ignores R-decimal on capacitors", () => {
  expect(getPassiveLookup({ Footprint: "res0402", Value: "10k" })).toEqual({
    category: "resistors",
    query: { resistance: "10000", package: "0402" },
  })
  expect(getPassiveLookup({ Footprint: "res0402", Value: "4.7k" })).toEqual({
    category: "resistors",
    query: { resistance: "4700", package: "0402" },
  })
  expect(getPassiveLookup({ Footprint: "res0402", Value: "100R" })).toEqual({
    category: "resistors",
    query: { resistance: "100", package: "0402" },
  })
  expect(getPassiveLookup({ Footprint: "res0402", Value: "100" })).toEqual({
    category: "resistors",
    query: { resistance: "100", package: "0402" },
  })
  expect(getPassiveLookup({ Footprint: "cap0603", Value: "10u16V" })).toEqual(
    getPassiveLookup({ Footprint: "cap0603", Value: "10u" }),
  )
  expect(
    getPassiveLookup({ Footprint: "cap0603", Value: "4R7" }),
  ).toBeUndefined()
  expect(
    getPassiveLookup({ Footprint: "cap0603", Value: "NP" }),
  ).toBeUndefined()
})
