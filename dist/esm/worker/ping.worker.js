function pingWorker(){let e;self.addEventListener("message",r=>{clearInterval(e),e=setInterval(()=>{postMessage({type:"ping"})},r.data.pingDelay)})}let e;function createPingWorker(){return e??=URL.createObjectURL(new Blob([`(${pingWorker})()`],{type:"text/javascript"})),new Worker(e)}export{createPingWorker,pingWorker};
//# sourceMappingURL=ping.worker.js.map
