function buildLabel(t){const e=document.createElement("label");if(e.textContent=t.text,t.htmlFor&&(e.htmlFor=t.htmlFor),t.style&&(e.style.cssText=t.style),t.className){const s=Array.isArray(t.className)?t.className:[t.className];e.classList.add(...s)}return e}export{buildLabel};
//# sourceMappingURL=labelElement.js.map
