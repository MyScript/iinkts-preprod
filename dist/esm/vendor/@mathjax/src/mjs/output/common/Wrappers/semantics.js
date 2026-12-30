function CommonSemanticsMixin(e){return class CommonSemanticsMixin extends e{computeBBox(e,i=!1){if(this.childNodes.length){const{w:i,h:t,d:n}=this.childNodes[0].getBBox();e.w=i,e.h=t,e.d=n}}get breakCount(){return this.node.isEmbellished?this.coreMO().embellishedBreakCount:this.childNodes[0].breakCount}}}export{CommonSemanticsMixin};
//# sourceMappingURL=semantics.js.map
