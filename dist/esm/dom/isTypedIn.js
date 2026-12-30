const e=["INPUT","TEXTAREA"];function isTypedIn(t){return t.composedPath().some(t=>t instanceof Element&&(e.includes(t.tagName)||function isEditable(e){const t=e.getAttribute("contenteditable");return null!==t&&"false"!==t.toLowerCase()}(t)))}export{isTypedIn};
//# sourceMappingURL=isTypedIn.js.map
