import{getJSON as e}from"./shared/getJSON.js";import{assertServerConfig as a}from"./shared/ServerConfiguration.js";async function getAvailableLanguageList(r){return a(r?.server,"Failed to get languages"),e(r.server,"availableLanguageList")}export{getAvailableLanguageList};
//# sourceMappingURL=language.js.map
