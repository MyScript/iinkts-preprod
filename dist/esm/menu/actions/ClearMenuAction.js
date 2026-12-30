import t from"../../assets/svg/trash.svg.js";import{ButtonMenuItem as e}from"../items/ButtonMenuItem.js";class ClearMenuAction extends e{constructor(e,n="ms-menu-action"){super({type:"button",id:`${n}-clear`,label:e.i18n.t("menu.action.clear"),icon:t,action:t=>t.clear(),disabled:t=>t.history.context.empty},e)}}export{ClearMenuAction};
//# sourceMappingURL=ClearMenuAction.js.map
