class DeferredPromise{promise;resolve;reject;isFullFilled;isPending;constructor(){this.isFullFilled=!1,this.isPending=!0,this.promise=new Promise((i,e)=>{this.reject=async i=>(this.isFullFilled=!0,this.isPending=!1,e(i)),this.resolve=async e=>(this.isFullFilled=!0,this.isPending=!1,i(e))})}}export{DeferredPromise};
//# sourceMappingURL=DeferredPromise.js.map
