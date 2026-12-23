import{PointsGeometry2d as e}from"./PointsGeometry2d.js";class Polyline2d extends e{constructor(e,s=0,t=0){super(e,{isClosed:!1,isFilled:!1,frameAngle:t,padding:s})}transform(e){return new Polyline2d(this.mapPoints(e),this.padding,this.rotatedFrameAngle(e))}}export{Polyline2d};
//# sourceMappingURL=Polyline2d.js.map
