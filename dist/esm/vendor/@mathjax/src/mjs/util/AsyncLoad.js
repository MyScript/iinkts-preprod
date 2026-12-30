import{mathjax as a}from"../mathjax.js";function asyncLoad(o){return a.asyncLoad?new Promise((n,e)=>{const t=a.asyncLoad(o);t instanceof Promise?t.then(a=>n(a)).catch(a=>e(a)):n(t)}):Promise.reject(`Can't load '${o}': No mathjax.asyncLoad method specified`)}export{asyncLoad};
//# sourceMappingURL=AsyncLoad.js.map
