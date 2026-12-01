import type { TInteractiveInkCanvas } from "@/canvas"
import { groupMembers } from "@/model"
import type { TSymbol } from "@/symbol"
import { isDecorator } from "@/symbol"

import type { TMenuButton } from "../items"
import { ButtonMenuItem } from "../items"

/** The selected symbols a group can hold: decorators follow their targets and are never members. */
function groupableSelection(canvas: TInteractiveInkCanvas): TSymbol[] {
  return canvas.model.symbolsSelected.filter((s) => !isDecorator(s))
}

function isInGroup(canvas: TInteractiveInkCanvas, symbol: TSymbol): boolean {
  return groupMembers(canvas.model, symbol.id).length > 0
}

/** A selection is widened to whole groups, so sharing one group id means being exactly that group. */
function isExactlyOneGroup(canvas: TInteractiveInkCanvas, symbols: TSymbol[]): boolean {
  const [first] = symbols
  return !!first && isInGroup(canvas, first) && symbols.every((s) => s.groupId === first.groupId)
}

/** Shows the item when the selection offers its action, hides it otherwise. */
function showWhen(item: ButtonMenuItem, offered: boolean): void {
  if (offered) {
    item.getElement().style.removeProperty("display")
  } else {
    item.getElement().style.setProperty("display", "none")
  }
}

/**
 * @group Menu
 * @remarks Context menu Group: groups the selection, merging the groups it holds, when it holds at least
 * two symbols and is not already exactly one group. Hidden with `menu.context.group: false`, with Ungroup.
 */
export class GroupContextMenu extends ButtonMenuItem {
  constructor(canvas: TInteractiveInkCanvas, idPrefix = "ms-menu-context") {
    const config: TMenuButton = {
      type: "button",
      id: `${idPrefix}-group`,
      label: canvas.i18n.t("menu.context.group"),
      action: async (canvas: TInteractiveInkCanvas) => {
        await canvas.groupSymbols(groupableSelection(canvas).map((s) => s.id))
        canvas.selector.drawSelectedGroup(canvas.model.symbolsSelected)
      },
    }
    super(config, canvas)
  }

  update(): void {
    super.update()
    const symbols = groupableSelection(this.canvas)
    showWhen(this, symbols.length > 1 && !isExactlyOneGroup(this.canvas, symbols))
  }
}

/**
 * @group Menu
 * @remarks Context menu Ungroup: dissolves every group the selection holds. Hidden with `menu.context.group: false`.
 */
export class UngroupContextMenu extends ButtonMenuItem {
  constructor(canvas: TInteractiveInkCanvas, idPrefix = "ms-menu-context") {
    const config: TMenuButton = {
      type: "button",
      id: `${idPrefix}-ungroup`,
      label: canvas.i18n.t("menu.context.ungroup"),
      action: async (canvas: TInteractiveInkCanvas) => {
        await canvas.ungroupSymbols(groupableSelection(canvas).map((s) => s.id))
        canvas.selector.drawSelectedGroup(canvas.model.symbolsSelected)
      },
    }
    super(config, canvas)
  }

  update(): void {
    super.update()
    showWhen(
      this,
      groupableSelection(this.canvas).some((s) => isInGroup(this.canvas, s))
    )
  }
}
