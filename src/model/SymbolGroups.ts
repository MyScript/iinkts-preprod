import { createUUID } from "@/core"
import type { TSymbol } from "@/symbol"

import type { IIModel } from "./IIModel"

/**
 * Every member of the group the symbol `id` is in, itself included, in document order.
 * Empty when the symbol is in no group, is unknown, or is alone in its group: a group of one is no group.
 * @group Model
 */
export function groupMembers(model: IIModel, id: string): TSymbol[] {
  const groupId = model.getSymbol(id)?.groupId
  const members = groupId ? model.symbolsByGroupId.get(groupId) : undefined
  return members && members.length > 1 ? members : []
}

/**
 * `ids` plus every other member of the groups they are in, each id once, in the order first reached.
 * What a selection becomes once it is widened to whole groups.
 * @group Model
 */
export function expandToGroups(model: IIModel, ids: readonly string[]): string[] {
  const expanded = new Set<string>()
  for (const id of ids) {
    expanded.add(id)
    groupMembers(model, id).forEach((member) => expanded.add(member.id))
  }
  return [...expanded]
}

/**
 * Gives copies a group of their own: the copies of one group share a new id, never the original's.
 * Changes the copies in place; they must not be in the document yet.
 * @group Model
 */
export function regroupCopies(copies: Pick<TSymbol, "groupId">[]): void {
  const newIds = new Map<string, string>()
  copies.forEach((copy) => {
    if (copy.groupId) {
      const newId = newIds.get(copy.groupId) ?? createUUID()
      newIds.set(copy.groupId, newId)
      copy.groupId = newId
    }
  })
}
