const e=2*Math.PI;function convertRadianToDegree(n){return+(n%e/Math.PI*180).toFixed(4)}function convertDegreeToRadian(e){return e%360/180*Math.PI}function normalizeAngle(n){let t=(n+Math.PI)%e-Math.PI;return t<-Math.PI&&(t+=e),t}export{e as TWO_PI,convertDegreeToRadian,convertRadianToDegree,normalizeAngle};
//# sourceMappingURL=angle.js.map
