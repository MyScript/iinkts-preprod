const bytesToBase64=t=>{let r="";for(let e=0;e<t.length;e+=32768)r+=String.fromCharCode(...t.subarray(e,e+32768));return btoa(r)},base64ToBytes=t=>{const r=atob(t),e=new Uint8Array(r.length);for(let t=0;t<r.length;t++)e[t]=r.charCodeAt(t);return e};export{base64ToBytes,bytesToBase64};
//# sourceMappingURL=base64.js.map
