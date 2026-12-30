class Token{constructor(t,r,e){this._token=t,this._char=r,this._attributes=e}get token(){return this._token}get char(){return this._char}get attributes(){return this._attributes}}class Macro{constructor(t,r,e=[]){this._token=t,this._func=r,this._args=e}get token(){return this._token}get func(){return this._func}get args(){return this._args}}export{Macro,Token};
//# sourceMappingURL=Token.js.map
