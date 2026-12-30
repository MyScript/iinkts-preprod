import{SymbolType as o}from"../symbol/Symbol.js";import{isStroke as r}from"../symbol/stroke/Stroke.js";function reanchorCopies(e){e.forEach(t=>{if(t.type===o.Edge||r(t))for(const o of["startAnchor","endAnchor"]){const r=t[o],s=r&&e.get(r.symbolId);s?r.symbolId=s.id:delete t[o]}})}export{reanchorCopies};
//# sourceMappingURL=SymbolAnchors.js.map
