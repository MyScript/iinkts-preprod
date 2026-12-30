import{serverUrl as t}from"./ServerConfiguration.js";async function getJSON(r,e,o){const a=await fetch(t(r,e,{query:o}));if(!a.ok)throw new Error(`GET ${e} failed: ${a.status} ${a.statusText}`);return await a.json()}export{getJSON};
//# sourceMappingURL=getJSON.js.map
