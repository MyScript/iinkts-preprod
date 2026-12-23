function isBetween(e,n,r){return e>=n&&e<=r}function roundTo(e,n){return Math.round(e/n)*n}function computeAverage(e){return e.reduce((e,n)=>e+n,0)/(e.length||1)}function isValidNumber(e){return null!=e&&(!isNaN(parseFloat(e.toString()))&&isFinite(+e))}export{computeAverage,isBetween,isValidNumber,roundTo};
//# sourceMappingURL=number.js.map
