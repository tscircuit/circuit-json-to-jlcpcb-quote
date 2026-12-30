import { expect, test } from "bun:test"
import { convertCircuitJsonToJlcpcbQuote, type CircuitJson } from "lib/index"

type Board = Extract<CircuitJson[number], { type: "pcb_board" }>

const left: Board = {
  type: "pcb_board",
  pcb_board_id: "left",
  center: { x: -22, y: 0 },
  width: 36,
  height: 30,
  thickness: 1.6,
  num_layers: 2,
  material: "fr4",
}

const right: Board = {
  ...left,
  pcb_board_id: "right",
  center: { x: 22, y: 0 },
  width: 28,
  height: 25,
}

const quote = (circuitJson: CircuitJson, panelDesigns?: number) =>
  convertCircuitJsonToJlcpcbQuote({
    circuitJson,
    quantity: 5,
    assembly: "none",
    panelDesigns,
  })

for (const [field, change] of [
  ["material", { material: "flex" }],
  ["thickness", { thickness: 0.8 }],
  ["layer count", { num_layers: 6 }],
] as const) {
  test(`a different ${field} on either board prevents a combined quote`, async () => {
    const other = { ...right, ...change }
    for (const boards of [
      [left, other],
      [other, left],
    ]) {
      await expect(quote(boards)).rejects.toThrow(/quote .*separately/i)
      await expect(quote(boards, 2)).rejects.toThrow(/quote .*separately/i)
    }
  })
}

test("different designs on a compatible panel keep their panel pricing in either order", async () => {
  const panel = {
    type: "pcb_panel" as const,
    pcb_panel_id: "panel",
    center: { x: 0, y: 0 },
    width: 100,
    height: 100,
    thickness: 1.6,
    covered_with_solder_mask: true,
  }
  const boards = [left, right].map((board) => ({
    ...board,
    pcb_panel_id: panel.pcb_panel_id,
  }))
  const first = await quote([panel, ...boards], 2)
  const second = await quote([panel, ...boards.reverse()], 2)
  expect(first.features).toMatchObject({
    widthMm: 100,
    heightMm: 100,
    thicknessMm: 1.6,
    material: "fr4",
    numLayers: 2,
  })
  expect(first.order.panelDesigns).toBe(2)
  expect(
    first.fabricationLineItems.some((item) => item.key === "pcb_panel"),
  ).toBe(true)
  expect(second).toEqual(first)
})
