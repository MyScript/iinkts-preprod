import{serverUrl as t}from"./ServerConfiguration.js";async function getJSON(r,o){const e=await fetch(t(r,o));if(!e.ok)throw new Error(`GET ${o} failed: ${e.status} ${e.statusText}`);return await e.json()}export{getJSON};
//# sourceMappingURL=getJSON.js.map
