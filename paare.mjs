// BizdenBize — legal.html check: every Turkish block needs a German partner.
// Usage: node paare.mjs legal.html   (exit code 0 = ok, 1 = errors)
import {JSDOM} from 'jsdom'; import fs from 'fs';
const f=process.argv[2]; const d=new JSDOM(fs.readFileSync(f,'utf8')).window.document;
const body=d.body; let errors=[];
if(body.getAttribute('data-lang')!=='tr') errors.push('data-lang is not tr');
for(const sec of d.querySelectorAll('.legal-section')){
  const tr=sec.querySelectorAll(':scope > [lang="tr"]').length, de=sec.querySelectorAll(':scope > [lang="de"]').length;
  if(tr!==de) errors.push(`${sec.id||'?'}: tr=${tr} de=${de}`);
  if(tr===0) errors.push(`${sec.id||'?'}: no language blocks`);
}
for(const sec of d.querySelectorAll('.legal-section')){
  const p=(l)=>sec.querySelectorAll('.ls-body[lang="'+l+'"] p').length, r=(l)=>sec.querySelectorAll('.ls-body[lang="'+l+'"] tr').length;
  if(p('tr')!==p('de')) errors.push(`${sec.id}: paragraphs tr=${p('tr')} de=${p('de')}`);
  if(r('tr')!==r('de')) errors.push(`${sec.id}: table rows tr=${r('tr')} de=${r('de')}`);
}
const nonHtml=(l)=>[...d.querySelectorAll('[lang="'+l+'"]')].filter(e=>e.tagName!=='HTML').length;
const trAll=nonHtml('tr'), deAll=nonHtml('de');
if(trAll!==deAll) errors.push(`total tr=${trAll} de=${deAll}`);
console.log(errors.length?'ERROR: '+errors.join('; '):`${trAll} TR blocks, ${deAll} DE blocks, ${d.querySelectorAll('.legal-section').length} sections checked, 0 errors.`);
process.exit(errors.length?1:0);
