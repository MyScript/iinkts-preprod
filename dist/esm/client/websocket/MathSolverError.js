import{ClientError as r}from"../shared/ClientError.js";class MathSolverError extends Error{code;action;blockId;constructor(o,e,t){super(t.message||r.UNKNOWN),this.name="MathSolverError",this.code=t.code,this.action=o,this.blockId=e}}export{MathSolverError};
//# sourceMappingURL=MathSolverError.js.map
