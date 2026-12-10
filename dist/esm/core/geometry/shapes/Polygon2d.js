import{PointsGeometry2d as o}from"./PointsGeometry2d.js";class Polygon2d extends o{constructor(o,e=!1,s=0){super(o,{isClosed:!0,isFilled:e,frameAngle:s})}transform(o){return new Polygon2d(this.mapPoints(o),this.isFilled,this.rotatedFrameAngle(o))}}export{Polygon2d};
//# sourceMappingURL=Polygon2d.js.map
