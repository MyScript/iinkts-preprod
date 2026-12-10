import{SymbolType as e}from"../../../symbol/Symbol.js";import{isRecognizedText as r}from"../../../symbol/stroke/Stroke.js";class GestureHelpers{canvas;constructor(e){this.canvas=e}isDecorable(s){return s.type===e.Stroke||s.type===e.Text||r(s)}}export{GestureHelpers};
//# sourceMappingURL=GestureHelpers.js.map
