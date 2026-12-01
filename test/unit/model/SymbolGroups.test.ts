import type { TSymbol } from "@/iink"
import { expandToGroups, groupMembers, IIModel } from "@/iink"

import { buildIIStroke } from "../helpers"

function grouped(groupId?: string): TSymbol {
  const stroke = buildIIStroke()
  return groupId ? { ...stroke, groupId } : stroke
}

describe("SymbolGroups", () => {
  describe("IIModel.symbolsByGroupId", () => {
    test("indexes the members of each group by its id", () => {
      const model = new IIModel()
      const [a, b, loose] = [grouped("g1"), grouped("g1"), grouped()]
      ;[a, b, loose].forEach((s) => model.addSymbol(s))
      expect(model.symbolsByGroupId.get("g1")?.map((s) => s.id)).toEqual([a.id, b.id])
      expect(model.symbolsByGroupId.size).toBe(1)
    })

    test("follows a member leaving its group", () => {
      const model = new IIModel()
      const [a, b] = [grouped("g1"), grouped("g1")]
      ;[a, b].forEach((s) => model.addSymbol(s))
      const draft = model.draftSymbol(a.id)!
      delete draft.groupId
      model.commitSymbol(draft)
      expect(model.symbolsByGroupId.get("g1")?.map((s) => s.id)).toEqual([b.id])
    })
  })

  describe("groupMembers", () => {
    test("returns every member of the group a symbol is in", () => {
      const model = new IIModel()
      const [a, b, c] = [grouped("g1"), grouped("g1"), grouped("g1")]
      ;[a, b, c].forEach((s) => model.addSymbol(s))
      expect(groupMembers(model, b.id).map((s) => s.id)).toEqual([a.id, b.id, c.id])
    })

    test("is empty for a symbol in no group, an unknown id, or a group of one", () => {
      const model = new IIModel()
      const [alone, loose] = [grouped("g1"), grouped()]
      ;[alone, loose].forEach((s) => model.addSymbol(s))
      expect(groupMembers(model, loose.id)).toEqual([])
      expect(groupMembers(model, "unknown")).toEqual([])
      expect(groupMembers(model, alone.id)).toEqual([])
    })
  })

  describe("expandToGroups", () => {
    test("adds the other members of every group an id is in, once, keeping loose ids", () => {
      const model = new IIModel()
      const [a, b, c, d, loose] = [grouped("g1"), grouped("g1"), grouped("g2"), grouped("g2"), grouped()]
      ;[a, b, c, d, loose].forEach((s) => model.addSymbol(s))
      expect(expandToGroups(model, [a.id, b.id, loose.id, c.id])).toEqual([a.id, b.id, loose.id, c.id, d.id])
    })
  })
})
