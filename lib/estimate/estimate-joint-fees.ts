import { assemblyPrices } from "../jlcpcb-price-table"
import type { QuoteLineItem } from "../types"
import { createQuoteLineItem } from "./create-quote-line-item"
import type { AssemblyOrder } from "./estimate-assembly-fees"
import { isHandSoldered } from "./is-hand-soldered"

export const estimateJointFees = (order: AssemblyOrder): QuoteLineItem[] => {
  const smtJoints = order.features.smtJointsPerBoard * order.assembledQuantity
  const manualJoints =
    order.assembledQuantity *
    order.bom
      .filter(isHandSoldered)
      .reduce(
        (joints, line) =>
          joints + line.quantity * line.footprintJoints.throughHole,
        0,
      )
  const lineItems = [
    createQuoteLineItem({
      category: "assembly",
      key: "smt_placement",
      label: `SMT placement (${smtJoints} joints)`,
      cost: smtJoints * assemblyPrices[order.assembly].smtPerJoint,
      confidence: order.assembly === "economic" ? "quoted" : "published",
    }),
  ]
  if (manualJoints > 0) {
    lineItems.push(
      createQuoteLineItem({
        category: "assembly",
        key: "through_hole",
        label: `Through-hole soldering (${manualJoints} joints)`,
        cost:
          assemblyPrices.handSolderingLaborPerOrder +
          manualJoints * assemblyPrices.throughHolePerJoint,
        confidence: "quoted",
      }),
    )
  }
  return lineItems
}
