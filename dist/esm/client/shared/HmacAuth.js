import{computeHmac as e}from"./crypto.js";async function resolveHmac(r,i){if(r.sign)return await r.sign(i,r.applicationKey)||void 0;if(r.hmacKey){if("string"!=typeof r.hmacKey)throw new Error("server.hmacKey must be a string, use server.sign to sign on a server");return e(i,r.applicationKey,r.hmacKey)}}export{resolveHmac};
//# sourceMappingURL=HmacAuth.js.map
