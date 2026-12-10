async function parseApiError(t){return t.headers.get("content-type")?.includes("application/json")?await t.json():{code:t.status.toString(),message:await t.text()}}export{parseApiError};
//# sourceMappingURL=ClientApiError.js.map
