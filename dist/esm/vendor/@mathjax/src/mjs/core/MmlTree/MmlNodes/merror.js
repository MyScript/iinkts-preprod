import{AbstractMmlNode as r,TEXCLASS as e}from"../MmlNode.js";class MmlMerror extends r{constructor(){super(...arguments),this.texclass=e.ORD}get kind(){return"merror"}get arity(){return-1}get linebreakContainer(){return!0}}MmlMerror.defaults=Object.assign({},r.defaults);export{MmlMerror};
//# sourceMappingURL=merror.js.map
