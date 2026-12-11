// Shared DOM fixture for keypad tests. It does not render browser layout.
const fs = await import("node:fs/promises");
const vm = await import("node:vm");
const assert = await import("node:assert/strict");
const project = (await import("node:url")).fileURLToPath(new URL("../", import.meta.url));
const appHTML = await fs.readFile(project + "index.html", "utf8");
const appFiles = ["math-tools.js","script.js","math-display.js","advanced-tools.js","app-version.js","calculator-session.js"];
const appSources = await Promise.all(appFiles.map(name=>fs.readFile(project+name,"utf8")));

class TestEvent {
  constructor(type,options={}) {this.type=type;this.bubbles=Boolean(options.bubbles);this.defaultPrevented=false;Object.assign(this,options);}
  preventDefault(){this.defaultPrevented=true;}
}
class TestText {
  constructor(text){this.textContent=text;this.parentNode=null;}
}
class TestElement {
  constructor(tag,document){
    this.tagName=tag.toUpperCase();this.ownerDocument=document;this.attributes={};this.childNodes=[];this.parentNode=null;
    this.listeners={};this._value="";this._selectedIndex=0;this.selectionStart=0;this.selectionEnd=0;this.scrollTop=0;this.scrollHeight=100;
    const self=this;
    this.classList={
      contains(name){return self.className.split(/\s+/).includes(name);},
      add(...names){self.className=[...new Set(self.className.split(/\s+/).filter(Boolean).concat(names))].join(" ");},
      remove(...names){self.className=self.className.split(/\s+/).filter(name=>name&&!names.includes(name)).join(" ");},
      toggle(name,force){const add=force===undefined?!this.contains(name):Boolean(force);if(add)this.add(name);else this.remove(name);return add;}
    };
  }
  get children(){return this.childNodes.filter(node=>node instanceof TestElement);}
  get parentElement(){return this.parentNode instanceof TestElement?this.parentNode:null;}
  get textContent(){return this.childNodes.map(node=>node.textContent).join("");}
  set textContent(value){this.replaceChildren(new TestText(String(value)));}
  get id(){return this.attributes.id||"";}set id(value){this.attributes.id=String(value);}
  get className(){return this.attributes.class||"";}set className(value){this.attributes.class=String(value);}
  get type(){return this.attributes.type||"";}set type(value){this.attributes.type=String(value);}
  get title(){return this.attributes.title||"";}set title(value){this.attributes.title=String(value);}
  get htmlFor(){return this.attributes.for||"";}set htmlFor(value){this.attributes.for=String(value);}
  get hidden(){return Object.hasOwn(this.attributes,"hidden");}set hidden(value){if(value)this.attributes.hidden="";else delete this.attributes.hidden;}
  get dataset(){return Object.fromEntries(Object.entries(this.attributes).filter(([key])=>key.startsWith("data-")).map(([key,value])=>[key.slice(5).replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase()),value]));}
  get options(){return this.children.filter(node=>node.tagName==="OPTION");}
  get selectedIndex(){return this._selectedIndex;}set selectedIndex(value){this._selectedIndex=Number(value);}
  get value(){
    if(this.tagName==="SELECT")return this.options[this._selectedIndex]?.value||"";
    if(this.tagName==="OPTION")return this.attributes.value??this.textContent;
    return this._value;
  }
  set value(value){
    if(this.tagName==="SELECT"){this._selectedIndex=this.options.findIndex(option=>option.value===String(value));return;}
    if(this.tagName==="OPTION"){this.attributes.value=String(value);return;}
    this._value=String(value);this.selectionStart=this.selectionEnd=this._value.length;
  }
  get isConnected(){let node=this;while(node){if(node===this.ownerDocument)return true;node=node.parentNode;}return false;}
  setAttribute(name,value){this.attributes[name]=String(value);}
  getAttribute(name){return this.attributes[name]??null;}
  removeAttribute(name){delete this.attributes[name];}
  append(...nodes){
    for(let node of nodes){
      if(!(node instanceof TestElement)&&!(node instanceof TestText))node=new TestText(String(node));
      if(node.parentNode){const list=node.parentNode.childNodes;const i=list.indexOf(node);if(i>=0)list.splice(i,1);}
      node.parentNode=this;this.childNodes.push(node);
    }
  }
  appendChild(node){this.append(node);return node;}
  replaceChildren(...nodes){for(const child of this.childNodes)child.parentNode=null;this.childNodes=[];this.append(...nodes);}
  setSelectionRange(start,end){this.selectionStart=Math.max(0,Math.min(this.value.length,start));this.selectionEnd=Math.max(this.selectionStart,Math.min(this.value.length,end));}
  addEventListener(type,callback){(this.listeners[type]??=[]).push(callback);}
  dispatchEvent(event){
    if(!event.target)event.target=this;
    event.currentTarget=this;
    for(const callback of (this.listeners[event.type]||[]).slice())callback.call(this,event);
    if(event.bubbles&&this.parentNode?.dispatchEvent)this.parentNode.dispatchEvent(event);
    return !event.defaultPrevented;
  }
  focus(){this.ownerDocument.activeElement=this;this.dispatchEvent(new TestEvent("focus"));}
  matches(selector){
    return selector.split(",").some(part=>{
      let candidate=part.trim();
      const attributes=[...candidate.matchAll(/\[([^\]=]+)(?:=['"]?([^'"\]]+)['"]?)?\]/g)];
      candidate=candidate.replace(/\[[^\]]+\]/g,"");
      for(const [,key,value]of attributes){if(!Object.hasOwn(this.attributes,key))return false;if(value!==undefined&&this.attributes[key]!==value)return false;}
      const id=candidate.match(/#([\w-]+)/);if(id&&this.id!==id[1])return false;
      for(const match of candidate.matchAll(/\.([\w-]+)/g))if(!this.classList.contains(match[1]))return false;
      const tag=candidate.match(/^[a-z][\w-]*/i);return !tag||this.tagName===tag[0].toUpperCase();
    });
  }
  querySelectorAll(selector){const result=[];const visit=node=>{for(const child of node.children){if(child.matches(selector))result.push(child);visit(child);}};visit(this);return result;}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  closest(selector){let node=this;while(node instanceof TestElement){if(node.matches(selector))return node;node=node.parentElement;}return null;}
  click(){
    const pointer=new TestEvent("pointerdown");this.dispatchEvent(pointer);if(!pointer.defaultPrevented)this.focus();
    const event=new TestEvent("click",{bubbles:true});this.dispatchEvent(event);
    if(!event.defaultPrevented&&this.tagName==="BUTTON"&&this.type==="submit")this.closest("form")?.dispatchEvent(new TestEvent("submit",{bubbles:true}));
  }
}
function decodeHTML(value){return value.replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&#39;/g,"'");}
function createDocument(html){
  const doc={childNodes:[],listeners:{},activeElement:null};
  doc.createElement=tag=>new TestElement(tag,doc);
  doc.addEventListener=(type,fn)=>{(doc.listeners[type]??=[]).push(fn);};
  doc.dispatchEvent=event=>{for(const fn of doc.listeners[event.type]||[])fn(event);};
  const root=doc.createElement("test-root");root.parentNode=doc;doc.childNodes.push(root);
  const stack=[root];
  for(const match of html.matchAll(/<!--[\s\S]*?-->|<![^>]*>|<\/?[^>]+>|[^<]+/g)){
    const token=match[0];if(token.startsWith("<!"))continue;
    if(token.startsWith("</")){const tag=token.match(/^<\/([\w-]+)/)[1].toUpperCase();assert.equal(stack.pop().tagName,tag);continue;}
    if(token.startsWith("<")){
      const tag=token.match(/^<([\w-]+)/)[1],node=doc.createElement(tag);
      const content=token.slice(tag.length+1,-1);
      for(const attribute of content.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)){
        node.setAttribute(attribute[1],decodeHTML(attribute[2]??attribute[3]??attribute[4]??""));
      }
      stack[stack.length-1].append(node);
      if(tag==="input")node.value=node.getAttribute("value")||"";
      if(!["meta","link","input","br","hr","img","source"].includes(tag))stack.push(node);
    }else stack[stack.length-1].append(new TestText(decodeHTML(token)));
  }
  assert.equal(stack.length,1);
  doc.getElementById=id=>root.querySelector("#"+id);
  doc.querySelectorAll=selector=>root.querySelectorAll(selector);
  doc.querySelector=selector=>root.querySelector(selector);
  doc.body=doc.querySelector("body");doc.activeElement=doc.body;
  return doc;
}
function createApp(){
  const document=createDocument(appHTML);
  const context=vm.createContext({document,Event:TestEvent,console});
  for(let i=0;i<appSources.length;i++)new vm.Script(appSources[i],{filename:appFiles[i]}).runInContext(context);
  new vm.Script("globalThis.api={session:InfiniCalcSession,math:ScientificMath,tools:AdvancedTools,mathDisplay:MathDisplay,evaluate:evaluateExpression,handle:handleButtonClick,variables:calculatorVariables,formatNumber,formatResult,storeVariable,acceptToolAnswer,getAnswer:()=>lastAnswer,actions:new Set([...Object.keys(functionNames),...Object.keys(postfixSymbols),...Object.keys(operatorSymbols)])};").runInContext(context);
  const api=context.api;
  const fill=(field,value)=>{if(typeof field==="string")field=document.getElementById(field);assert.ok(field,"Missing input");field.value=String(value);field.dispatchEvent(new TestEvent("input",{bubbles:true}));};
  const choose=(field,value)=>{if(typeof field==="string")field=document.getElementById(field);assert.ok(field,"Missing select");field.value=String(value);assert.notEqual(field.selectedIndex,-1,"No option "+value);field.dispatchEvent(new TestEvent("change",{bubbles:true}));};
  const click=action=>{const button=document.querySelectorAll("button[data-action], button[data-value]").find(node=>node.dataset.action===action||node.dataset.value===String(action));if(button)button.click();else api.tools.menuAction(action);};
  return {document,api,tools:api.tools,fill,choose,click,expression:()=>document.getElementById("expression").value,result:()=>document.getElementById("display").textContent};
}

export { createApp, TestEvent, assert };
