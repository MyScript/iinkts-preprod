import{JIIXElementType as e}from"../client/jiix/JIIX.js";function elementToMarkdown(n){switch(n.type){case e.Text:return n.label;case e.Math:return n.label?`$$${n.label}$$`:void 0;default:return}}function jiixToMarkdown(e){return e.label?e.label:(e.elements??[]).map(elementToMarkdown).filter(e=>void 0!==e).join("\n\n")}export{jiixToMarkdown};
//# sourceMappingURL=toMarkdown.js.map
