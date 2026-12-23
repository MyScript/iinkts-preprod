import{AbstractDiffHistoryManager as e}from"./AbstractDiffHistoryManager.js";class IHistoryManager extends e{isChangesEmpty(e){return!(e.added?.length||e.removed?.length)}init(){this.initStack({})}reverseChanges(e){const r={};return e.added&&(r.removed=e.added),e.removed&&(r.added=e.removed),r}}export{IHistoryManager};
//# sourceMappingURL=IHistoryManager.js.map
