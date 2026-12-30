import{isVersionSuperiorOrEqual as r}from"../../core/std/version.js";const e={};function eraserForServer(e,o){const{"erase-policy":s,...c}=e;return!s||r(o,"4.6.0")?e:{...c,"erase-precisely":"precise"===s}}export{e as DefaultEraserConfiguration,eraserForServer};
//# sourceMappingURL=EraserConfiguration.js.map
