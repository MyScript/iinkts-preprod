import{applyMatrixToPoint as t}from"../Matrix.js";import{Geometry2d as o}from"./Geometry2d.js";class PointsGeometry2d extends o{points;constructor(t,o){super(o),this.points=t}computeVertices(){return this.points}mapPoints(o){return this.points.map(s=>t(s,o))}}export{PointsGeometry2d};
//# sourceMappingURL=PointsGeometry2d.js.map
