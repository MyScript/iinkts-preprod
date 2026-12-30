async function computeHmac(t,e,a){const n=new TextEncoder,o=n.encode(t),r=n.encode(e+a),c=await crypto.subtle.importKey("raw",r,{name:"HMAC",hash:{name:"SHA-512"}},!1,["sign"]),p=await crypto.subtle.sign("HMAC",c,o),i=new Uint8Array(p);return Array.prototype.map.call(i,t=>t.toString(16).padStart(2,"0")).join("")}export{computeHmac};
//# sourceMappingURL=crypto.js.map
