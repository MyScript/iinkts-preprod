import{isVersionSuperiorOrEqual as r}from"../../core/std/version.js";function dropCustomSkForServer(o,e){if(r(e,"4.6.0"))return!1;const t=o.filter(r=>!!r?.["custom-sk"]);return t.forEach(r=>delete r["custom-sk"]),t.length>0}export{dropCustomSkForServer};
//# sourceMappingURL=CustomSubsetKnowledge.js.map
