import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
class Element{constructor(){this.children=[];this.disabled=false;this.attributes={};}setAttribute(k,v){this.attributes[k]=v;}removeAttribute(k){delete this.attributes[k];}append(e){this.children.push(e);}}
const elements={},listeners={},html=fs.readFileSync(new URL('../tutorial.html',import.meta.url),'utf8');
for(const m of html.matchAll(/id="([^"]+)"/g))elements[m[1]]=new Element();
const classes=new Set(),doc={body:{classList:{add:n=>classes.add(n)}},getElementById:id=>elements[id],createElement:()=>new Element(),addEventListener:(name,fn)=>listeners[name]=fn};
const source=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
const context=vm.createContext({document:doc,location:{href:'https://example.test/tutorial.html?embedded=1'},URL});
vm.runInContext(source,context);assert(classes.has('embedded'));assert.equal(elements.steps.children.length,6);assert.equal(elements.progress.textContent,'1 / 6');assert.equal(elements.previous.disabled,true);
for(let i=1;i<6;i++){elements.next.onclick();assert.equal(elements.progress.textContent,(i+1)+' / 6');assert.equal(elements.picture.src,'./tutorial-assets/cat-'+(i+1)+'.webp');}
assert.equal(elements.next.disabled,true);elements.previous.onclick();assert.equal(elements.progress.textContent,'5 / 6');elements.steps.children[1].onclick();assert.equal(elements.progress.textContent,'2 / 6');
listeners.keydown({target:{closest:()=>null},key:'ArrowLeft',preventDefault(){}});assert.equal(elements.progress.textContent,'1 / 6');
for(let i=1;i<=6;i++)assert(fs.statSync(new URL('../tutorial-assets/cat-'+i+'.webp',import.meta.url)).size>1000);
assert(!/indexedDB|saveProject|saveRefinement|parent\./.test(source));
console.log('PASS: all six steps, previous/next/jump/keyboard navigation, embedded view, local images; tutorial contains no project-writing or parent-editor calls.');
