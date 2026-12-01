import type { TSymbol } from "@/iink"
import { DecoratorKind, GroupContextMenu, UngroupContextMenu } from "@/iink"

import { asCanvas, createCanvasMock } from "../../__mocks__/createCanvasMock"
import { buildIIDecorator, buildIIStroke } from "../../helpers"

describe("GroupContextMenu.ts", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  const grouped = (groupId: string): TSymbol => ({ ...buildIIStroke(), groupId })

  const setup = (selected: TSymbol[], others: TSymbol[] = []) => {
    const canvas = createCanvasMock()
    ;[...selected, ...others].forEach((s) => canvas.model.addSymbol(s))
    selected.forEach((s) => canvas.model.selectSymbol(s.id))
    const group = new GroupContextMenu(asCanvas(canvas))
    const ungroup = new UngroupContextMenu(asCanvas(canvas))
    ;[group, ungroup].forEach((item) => {
      document.body.appendChild(item.getElement())
      item.update()
    })
    return { canvas, group: group.getElement(), ungroup: ungroup.getElement() }
  }
  const isShown = (button: HTMLElement) => button.style.display !== "none"
  const click = async (button: HTMLElement) => {
    button.dispatchEvent(new Event("pointerup", { bubbles: true }))
    await Promise.resolve()
  }

  test("offers Group for two loose symbols, and groups the selection", async () => {
    const [a, b] = [buildIIStroke(), buildIIStroke()]
    const { canvas, group, ungroup } = setup([a, b])

    expect([group.id, group.textContent]).toEqual(["ms-menu-context-group", "Group"])
    expect([isShown(group), isShown(ungroup)]).toEqual([true, false])
    await click(group)

    expect(canvas.groupSymbols).toHaveBeenCalledWith([a.id, b.id])
  })

  test("offers no Group for one symbol, nor for one symbol and its decorator", () => {
    const a = buildIIStroke()
    const decorator = { ...buildIIDecorator(DecoratorKind.Underline), targetIds: [a.id] }
    expect(isShown(setup([a]).group)).toBe(false)
    expect(isShown(setup([a, decorator]).group)).toBe(false)
  })

  test("offers Ungroup and no Group when the selection is exactly one group, and ungroups it", async () => {
    const [a, b] = [grouped("g1"), grouped("g1")]
    const { canvas, group, ungroup } = setup([a, b])

    expect([ungroup.id, ungroup.textContent]).toEqual(["ms-menu-context-ungroup", "Ungroup"])
    expect([isShown(group), isShown(ungroup)]).toEqual([false, true])
    await click(ungroup)

    expect(canvas.ungroupSymbols).toHaveBeenCalledWith([a.id, b.id])
  })

  test("offers both for a group and a loose symbol", () => {
    const { group, ungroup } = setup([grouped("g1"), grouped("g1"), buildIIStroke()])
    expect([isShown(group), isShown(ungroup)]).toEqual([true, true])
  })

  test("offers no Ungroup for a symbol whose group has no other member", () => {
    const { ungroup } = setup([grouped("g1"), buildIIStroke()])
    expect(isShown(ungroup)).toBe(false)
  })
})
