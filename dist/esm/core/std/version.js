const isVersionSuperiorOrEqual=(t,r)=>{const e=t.split("."),n=r.split(".");for(let t=0;t<n.length;t++){const r=Number(n[t]),o=Number(e[t]);if(r>o)return!1;if(r<o)return!0}return!0};export{isVersionSuperiorOrEqual};
//# sourceMappingURL=version.js.map
