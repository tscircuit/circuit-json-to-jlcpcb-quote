import { expect, test } from "bun:test"
import type { FetchLike } from "lib/index"
import { lookupJlcParts } from "lib/index"
import { createCachingFetch } from "site/create-caching-fetch"

test("caches 404 responses without requiring a JSON body", async () => {
  let calls = 0
  const baseFetch: FetchLike = async (url) => {
    calls++
    if (url.includes("/api/easyeda_components/")) {
      return new Response("Not Found", { status: 404 })
    }
    return new Response(
      JSON.stringify({
        components: [
          {
            lcsc: 7,
            mfr: "PART7",
            package: "0603",
            is_basic: false,
            is_preferred: true,
            stock: 42,
            price: "0.5",
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    )
  }

  const cachingFetch = createCachingFetch(baseFetch)
  const bom = [
    {
      designators: ["U1"],
      quantity: 1,
      comment: "PART7",
      requestedJlcPartNumber: "C7",
    },
  ]

  const first = await lookupJlcParts(bom, {
    fetch: cachingFetch,
    jlcsearchBaseUrl: "https://jlcsearch.test",
  })
  expect(first.unresolvedBomLines).toEqual([])
  expect(first.pricedBom[0]?.footprintJoints).toEqual({
    smt: 0,
    throughHole: 1,
  })
  expect(calls).toBe(2)

  // Re-quoting reuses both the cached catalog answer and the cached 404.
  const second = await lookupJlcParts(bom, {
    fetch: cachingFetch,
    jlcsearchBaseUrl: "https://jlcsearch.test",
  })
  expect(second.pricedBom[0]?.footprintJoints).toEqual({
    smt: 0,
    throughHole: 1,
  })
  expect(calls).toBe(2)
})

test("does not parse or cache non-404 error responses", async () => {
  let calls = 0
  const baseFetch: FetchLike = async () => {
    calls++
    if (calls === 1) {
      return new Response("Forbidden", { status: 403 })
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 })
  }

  const cachingFetch = createCachingFetch(baseFetch)
  const first = await cachingFetch("https://jlcsearch.test/api/search?q=C7")
  expect(first.status).toBe(403)
  expect(first.ok).toBe(false)

  const second = await cachingFetch("https://jlcsearch.test/api/search?q=C7")
  expect(second.status).toBe(200)
  expect(await second.json()).toEqual({ ok: true })
  expect(calls).toBe(2)
})
