import{ButtonMenuItem as t}from"../items/ButtonMenuItem.js";class DuplicateContextMenu extends t{constructor(t,e="ms-menu-context"){super({type:"button",id:`${e}-duplicate`,label:t.i18n.t("menu.context.duplicate"),action:async()=>{const t=this.canvas.model.symbolsSelected.slice();await this.canvas.duplicate(t)}},t)}}export{DuplicateContextMenu};
//# sourceMappingURL=DuplicateContextMenu.js.map
