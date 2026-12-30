const e=/[\\/:*?"<>|\u0000-\u001f]/g,fileNameFromText=(i,l)=>i.replace(e," ").split(/\s+/).filter(Boolean).slice(0,l).join(" ").slice(0,60).replace(/^[.\s]+|[.\s]+$/g,"")||void 0,datedFileName=(e=new Date)=>`iink-ts-${e.toISOString().replace(/\.\d+Z$/,"").replace(/:/g,"-")}`;export{datedFileName,fileNameFromText};
//# sourceMappingURL=fileName.js.map
