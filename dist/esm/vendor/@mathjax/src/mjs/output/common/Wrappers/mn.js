function CommonMnMixin(n){return class CommonMnMixin extends n{remapChars(n){if(n.length){const t=this.font.getRemappedChar("mn",n[0]);if(t){const i=this.unicodeChars(t,this.variant);1===i.length?n[0]=i[0]:n=i.concat(n.slice(1))}}return n}}}export{CommonMnMixin};
//# sourceMappingURL=mn.js.map
