class RafCoalescer{#e;#i;schedule(e){this.#i=e,void 0===this.#e&&(this.#e=requestAnimationFrame(()=>{this.#e=void 0;const e=this.#i;this.#i=void 0,e?.()}))}cancel(){void 0!==this.#e&&(cancelAnimationFrame(this.#e),this.#e=void 0),this.#i=void 0}}export{RafCoalescer};
//# sourceMappingURL=RafCoalescer.js.map
