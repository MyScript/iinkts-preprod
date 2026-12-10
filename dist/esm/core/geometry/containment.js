import{isBetween as n}from"../math/number.js";function isPointInsideBox(t,i){return n(t.x,i.x,i.x+i.width)&&n(t.y,i.y,i.y+i.height)}function isPointInsidePolygon(n,t){let i=!1;for(let o=0,e=t.length-1;o<t.length;e=o++){const y=t[o],s=t[e];y.y>n.y!=s.y>n.y&&n.x<(s.x-y.x)*(n.y-y.y)/(s.y-y.y)+y.x&&(i=!i)}return i}export{isPointInsideBox,isPointInsidePolygon};
//# sourceMappingURL=containment.js.map
