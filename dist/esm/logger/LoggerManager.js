import{Logger as e,LoggerLevel as g}from"./logger.js";class LoggerManager{static#e=new Map;static getLogger(r){return this.#e.has(r)||this.#e.set(r,new e(r,g.ERROR)),this.#e.get(r)}static setLoggerLevel(e){for(const[g,r]of Object.entries(e))LoggerManager.getLogger(g).level=r}}export{LoggerManager};
//# sourceMappingURL=LoggerManager.js.map
