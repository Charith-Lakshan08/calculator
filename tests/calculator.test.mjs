// Run: node tests/calculator.test.mjs
// Verify the physical keypad workflow rather than the removed web forms.
import { createApp, TestEvent, assert } from './dom-fixture.mjs';
import { Script, createContext } from 'node:vm';
let count=0;const failures=[];
function test(name,fn){count++;try{fn();}catch(error){failures.push({name,message:String(error.message).slice(0,500)});}}
function near(a,b,t=1e-8){assert.ok(Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),a+' != '+b);}
function enter(c,text){c.fill('expression',text);c.click('equals');}
function mode(c,name){c.choose('mode-menu','mode:'+name);}
function matrix(c,name,data){c.tools.defineMatrix(name);c.click(data.length);c.click(data[0].length);for(const row of data)for(const value of row)enter(c,String(value));assert.equal(c.tools.phase,'grid');c.click('clear');assert.equal(c.tools.phase,'expression');}
function evaluate(c,text){return c.api.evaluate(text,'degrees',c.api.getAnswer());}

test('all scripts initialize with one LCD and no form widgets',()=>{const c=createApp();assert.equal(c.result(),'0');assert.equal(c.document.querySelectorAll('form').length,0);assert.equal(c.document.querySelectorAll('input').length,0);assert.equal(c.document.querySelectorAll('textarea').length,1);assert.ok(c.document.getElementById('math-expression'));assert.ok(!c.document.getElementById('advanced-panel'));});
test('integral key inserts a natural template directly in Calculate',()=>{const c=createApp();c.click('integral');assert.equal(c.tools.activeMode,'calculate');assert.equal(c.tools.phase,'expression');assert.equal(c.expression(),'integral(□,□,□)');assert.ok(c.document.querySelector('.math-calculus'));assert.ok(c.document.querySelector('.math-large-symbol'));});
test('integral entered entirely with physical keys',()=>{const c=createApp();c.click('integral');c.click('variable-x');c.click('square');c.click('cursor-right');c.click(0);c.click('cursor-right');c.click(1);c.click('equals');assert.equal(c.expression(),'integral(x²,0,1)');near(Number(c.result()),1/3);});
test('integrals combine with the rest of an expression',()=>{const c=createApp();c.click(2);c.click('add');c.click('integral');c.click('variable-x');c.click('square');c.click('cursor-right');c.click(0);c.click('cursor-right');c.click(1);c.click('equals');near(Number(c.result()),2+1/3);});
test('derivative dropdown inserts a two-dimensional template',()=>{const c=createApp();c.tools.menuAction('mode:calculus:derivative');c.fill('expression','diff(4*x²-5*x,0.2)');assert.ok(c.document.querySelector('.math-evaluation-point'));c.click('equals');near(Number(c.result()),-3.4);});
test('sum and product are executable expressions',()=>{const c=createApp();near(evaluate(c,'sumx(x²+1,-3,7)'),165);near(evaluate(c,'prodx(x,1,5)'),120);near(evaluate(c,'integral(frac(1,x),2,5)'),Math.log(2.5));});
test('fraction key and arrows fill numerator then denominator',()=>{const c=createApp();c.click('fraction');c.click(1);c.click('cursor-right');c.click(2);assert.equal(c.expression(),'frac(1,2)');assert.ok(c.document.querySelector('.math-fraction'));c.click('equals');assert.equal(c.result(),'0.5');});
test('fraction key wraps the preceding operand',()=>{const c=createApp();c.click(1);c.click('add');c.click(2);c.click('fraction');c.click(4);c.click('equals');assert.equal(c.expression(),'1+frac(2,4)');assert.equal(c.result(),'1.5');});
test('mixed fractions have three selectable entries',()=>{const c=createApp();c.click('mixed-fraction');c.click(2);c.click('cursor-right');c.click(1);c.click('cursor-right');c.click(3);c.click('equals');near(Number(c.result()),7/3);});
test('root and nested fraction templates can be filled',()=>{const c=createApp();c.click('square-root');c.click('fraction');c.click(1);c.click('cursor-right');c.click(4);c.click('equals');assert.equal(c.expression(),'sqrt(frac(1,4))');assert.equal(c.result(),'0.5');});
test('power key adds an editable superscript',()=>{const c=createApp();c.click(2);c.click('power');c.click(3);assert.ok(c.document.querySelector('.math-power'));c.click('equals');assert.equal(c.result(),'8');});
test('left arrow selects the previous blank template slot',()=>{const c=createApp();c.click('integral');c.click('cursor-right');c.click('cursor-left');c.click('variable-x');assert.equal(c.expression(),'integral(x,□,□)');});
test('missing template values report an error and can be completed',()=>{const c=createApp();c.click('square-root');c.click('equals');assert.ok(c.result().includes('Complete'));c.click(9);c.click('equals');assert.equal(c.result(),'3');});
test('inverse sine dropdown returns focus and shows inverse notation',()=>{const c=createApp();c.choose('shift-menu','arcsine');assert.ok(c.document.activeElement===c.document.getElementById('expression'));c.click('decimal');c.click(5);c.click('equals');assert.equal(c.result(),'30');});
test('equations use numbered LCD menus and coefficient cells',()=>{const c=createApp();mode(c,'equations');assert.equal(c.tools.phase,'menu');c.click(1);c.click(2);assert.equal(c.tools.grid.rows,2);assert.equal(c.tools.grid.columns,3);assert.ok(c.document.querySelector('.lcd-grid'));assert.equal(c.document.querySelectorAll('input').length,0);});
test('equals enters coefficients then displays solutions one at a time',()=>{const c=createApp();mode(c,'equations');c.click(1);c.click(2);for(const n of [2,1,5,4,6,12])enter(c,String(n));assert.equal(c.tools.phase,'grid');c.click('equals');assert.equal(c.tools.phase,'result');assert.equal(c.result(),'2.25');c.click('equals');assert.equal(c.result(),'0.5');c.click('clear');assert.equal(c.tools.phase,'grid');});
test('AC clears equation coefficients rather than solving',()=>{const c=createApp();mode(c,'equations');c.click(1);c.click(2);enter(c,'7');c.click('clear');assert.equal(c.tools.phase,'grid');assert.ok(c.tools.grid.values.every(row=>row.every(v=>v==='0')));});
test('coefficient cursor keys move across the grid',()=>{const c=createApp();mode(c,'equations');c.click(1);c.click(3);c.click('history-next');assert.equal(c.tools.grid.index,4);c.click('cursor-right');assert.equal(c.tools.grid.index,5);});
test('polynomial coefficients produce real and complex solution pages',()=>{const c=createApp();mode(c,'equations');c.click(2);c.click(2);for(const n of [1,0,1])enter(c,String(n));c.click('equals');assert.ok(c.result().includes('i'));c.click('equals');assert.ok(c.result().includes('i'));});
test('matrix definition uses dimensions, cell entry and AC return',()=>{const c=createApp();mode(c,'matrix');matrix(c,'A',[[1,2],[3,4]]);assert.equal(c.expression(),'MatA');assert.equal(JSON.stringify(c.tools.matrices.A),'[[1,2],[3,4]]');});
test('matrix inverse and multiplication use the normal expression display',()=>{const c=createApp();mode(c,'matrix');matrix(c,'A',[[1,2],[3,4]]);c.click('reciprocal');c.click('multiply');c.tools.menuAction('insert:MatA');c.click('equals');assert.equal(c.expression(),'MatA⁻¹*MatA');const result=c.api.getAnswer();assert.equal(result.kind,'matrix');near(result.data[0][0],1);near(result.data[1][1],1);assert.ok(c.document.querySelector('.lcd-matrix'));});
test('matrix functions use ordinary inline arguments',()=>{const c=createApp();mode(c,'matrix');matrix(c,'A',[[1,2],[3,4]]);enter(c,'det(MatA)');assert.equal(c.result(),'-2');assert.equal(evaluate(c,'trn(MatA)').data[0][1],3);assert.throws(()=>evaluate(c,'MatB'),/Define/);});
test('matrix results can be reused through Ans',()=>{const c=createApp();mode(c,'matrix');matrix(c,'A',[[1,2],[3,4]]);enter(c,'MatA+MatA');c.click('multiply');c.click(2);c.click('equals');near(c.api.getAnswer().data[0][0],4);});
test('vector data and functions use the same screen',()=>{const c=createApp();mode(c,'vector');c.tools.defineVector('A');c.click(3);for(const n of [1,0,0])enter(c,String(n));c.click('clear');c.tools.vectors.B=[0,1,0];enter(c,'cross(VctA,VctB)');assert.equal(JSON.stringify(c.api.getAnswer().data),'[0,0,1]');near(evaluate(c,'angle(VctA,VctB)'),90);});
test('complex expressions calculate directly with i',()=>{const c=createApp();mode(c,'complex');enter(c,'(1+2*i)*(3+4*i)');assert.equal(c.api.getAnswer().re,-5);assert.equal(c.api.getAnswer().im,10);enter(c,'sqrt(-4)');assert.equal(c.result(),'2i');near(evaluate(c,'abs(3+4*i)'),5);});
test('complex option inserts i and two-argument coordinate templates',()=>{const c=createApp();mode(c,'complex');c.tools.menuAction('function:rec');assert.equal(c.expression(),'rec(□,□)');enter(c,'rec(2,90)');assert.equal(c.result(),'2i');enter(c,'pol(1,1)');assert.ok(c.result().includes('45'));});
test('Base-N changes base and accepts hexadecimal and binary expressions',()=>{const c=createApp();mode(c,'base');enter(c,'255');c.tools.menuAction('base:16');assert.equal(c.result(),'FF');enter(c,'2A+1');assert.equal(c.result(),'2B');c.tools.menuAction('base:2');assert.equal(c.result(),'101011');enter(c,'and(1010,1100)');assert.equal(c.result(),'1000');});
test('STAT data is entered with equals and read through OPTN',()=>{const c=createApp();mode(c,'statistics');c.click(1);for(const n of [1,2,3,4,5])enter(c,String(n));c.tools.menuAction('stat-results');assert.equal(c.tools.phase,'result');assert.equal(c.result(),'5');assert.ok(c.document.querySelector('.lcd-result-label'));});
test('regression data is a two-column LCD grid',()=>{const c=createApp();mode(c,'statistics');c.click(2);for(const n of [1,3,2,5,3,7])enter(c,String(n));c.tools.menuAction('stat-results');assert.equal(c.result(),'1');c.click('equals');assert.equal(c.result(),'2');});
test('distribution prompts are sequential LCD entries with equals',()=>{const c=createApp();mode(c,'distribution');c.click(2);for(const n of [-1.96,1.96,1,0])enter(c,String(n));assert.equal(c.tools.phase,'result');near(Number(c.result()),0.950004209704);assert.equal(c.document.querySelectorAll('input').length,0);});
test('function table prompts produce an on-screen table',()=>{const c=createApp();mode(c,'table');for(const text of ['x²','2*x+1','0','3','1'])enter(c,text);assert.equal(c.tools.phase,'table');assert.equal(c.tools.tableView.rows.length,4);assert.equal(c.tools.tableView.rows[3][1],'9');});
test('inequality coefficients produce a solution set',()=>{const c=createApp();mode(c,'inequality');c.click(2);c.click(2);for(const n of [1,-3,2])enter(c,String(n));c.click('equals');assert.equal(c.tools.phase,'result');assert.ok(c.result().includes('[1, 2]'));});
test('ratios use successive values and the hardware equals button',()=>{const c=createApp();mode(c,'ratio');c.click(1);for(const n of [2,3,9])enter(c,String(n));assert.equal(c.result(),'6');});
test('SOLVE acts on the entered equation then asks for x',()=>{const c=createApp();c.fill('expression','x²=2');c.tools.menuAction('mode:calculus:solve');assert.equal(c.tools.phase,'entry');enter(c,'1');assert.equal(c.tools.phase,'result');near(Number(c.result()),Math.sqrt(2));c.click('equals');near(Number(c.result()),0);});
test('CALC asks for variables then evaluates the displayed expression',()=>{const c=createApp();c.fill('expression','A²+1');c.click('variables');assert.equal(c.tools.phase,'entry');enter(c,'3');assert.equal(c.tools.phase,'expression');assert.equal(c.result(),'10');});
test('STO and recall use the current scalar result',()=>{const c=createApp();enter(c,'2+3');c.tools.menuAction('store:A');assert.equal(c.api.variables.A,5);c.tools.menuAction('var:A');c.click('equals');assert.equal(c.result(),'5');});
test('spreadsheet entries and formulas stay inside the LCD grid',()=>{const c=createApp();mode(c,'spreadsheet');enter(c,'3');enter(c,'=A1*2');assert.equal(c.tools.sheetValue('B1'),6);assert.equal(c.document.querySelectorAll('input').length,0);c.tools.sheet.C1='=SUM(A1:B1)';assert.equal(c.tools.sheetValue('C1'),9);c.tools.sheet.D1='=D1';assert.throws(()=>c.tools.sheetValue('D1'),/Circular/);});
test('constants insert their value in the pending expression',()=>{const c=createApp();c.fill('expression','2+');c.tools.menuAction('mode:constants');c.click(1);c.click('equals');near(Number(c.result()),299792460);});
test('conversions insert an executable expression',()=>{const c=createApp();c.tools.menuAction('mode:conversions');c.click(1);c.click(1);c.click(2);assert.ok(c.expression().startsWith('convert('));c.click(1);c.click('equals');assert.equal(c.result(),'0.001');});
test('keyboard arrows navigate templates and Enter evaluates',()=>{const c=createApp();c.click('fraction');c.click(1);const editor=c.document.getElementById('expression');c.document.dispatchEvent(new TestEvent('keydown',{key:'ArrowRight',target:editor}));c.click(2);c.document.dispatchEvent(new TestEvent('keydown',{key:'Enter',target:editor}));assert.equal(c.result(),'0.5');});
test('keyboard digits choose on-screen menus',()=>{const c=createApp();mode(c,'equations');const editor=c.document.getElementById('expression');c.document.dispatchEvent(new TestEvent('keydown',{key:'1',target:editor}));c.document.dispatchEvent(new TestEvent('keydown',{key:'2',target:editor}));assert.equal(c.tools.grid.rows,2);});
test('clear, delete, undo and redo retain the shared editor behavior',()=>{const c=createApp();c.click(1);c.click(2);c.click('undo');assert.equal(c.expression(),'1');c.click('redo');assert.equal(c.expression(),'12');c.click('backspace');assert.equal(c.expression(),'1');c.click('clear');assert.equal(c.expression(),'');});
test('result format, memory and error recovery continue to work',()=>{const c=createApp();enter(c,'7/3');c.click('format-mixed');assert.ok(c.document.getElementById('display').querySelector('.math-fraction'));assert.ok(c.document.getElementById('display').getAttribute('aria-label').includes('2 1/3'));enter(c,'1/0');assert.ok(c.result().includes('zero'));c.click('clear');enter(c,'3');c.click('memory-add');assert.equal(c.api.variables.M,3);});
test('ON, OFF and reset work from any screen',()=>{const c=createApp();mode(c,'equations');c.tools.menuAction('power-off');assert.equal(c.result(),'OFF');assert.ok(c.document.getElementById('expression').disabled);c.click('power-on');assert.equal(c.tools.phase,'expression');assert.equal(c.result(),'0');c.api.variables.A=9;c.tools.menuAction('reset-app');assert.equal(c.api.variables.A,0);});
test('no mode recreates form or Calculate buttons',()=>{const c=createApp();for(const name of ['calculate','complex','matrix','vector','equations','statistics','distribution','spreadsheet','table','inequality','ratio','variables','base']){mode(c,name);assert.equal(c.document.querySelectorAll('form').length,0,name);assert.equal(c.document.querySelectorAll('input').length,0,name);assert.ok(!c.document.querySelectorAll('button').some(b=>b.textContent==='Calculate'),name);}});

test('scientific exponent key displays a superscript before equals',()=>{const c=createApp();c.click(1);c.click('scientific-exponent');c.click(3);assert.ok(c.document.querySelector('.math-power'));c.click('equals');assert.equal(c.result(),'1000');});
test('DEL edits template contents without deleting hidden separators',()=>{const c=createApp();c.click('fraction');c.click(1);c.click('cursor-right');c.click(2);c.click('cursor-right');c.click('backspace');assert.equal(c.expression(),'frac(1,□)');c.click(4);c.click('equals');assert.equal(c.result(),'0.25');});
test('DEL removes an empty nested template while keeping its parent slot',()=>{const c=createApp();c.click('integral');c.click('square-root');c.click('backspace');assert.equal(c.expression(),'integral(□,□,□)');});
test('up and down move between integral limits',()=>{const c=createApp();c.click('integral');c.click('history-prev');c.click(1);assert.equal(c.expression(),'integral(□,□,1)');c.click('history-next');c.click(0);assert.equal(c.expression(),'integral(□,0,1)');});
test('all distribution menus complete with their current default values',()=>{for(let type=1;type<=7;type++){const c=createApp();mode(c,'distribution');c.click(type);const fields=c.tools.entry.fields.length;for(let i=0;i<fields;i++)c.click('equals');assert.equal(c.tools.phase,'result','distribution '+type);assert.ok(!c.document.getElementById('display').classList.contains('is-error'));}});
test('all statistics analyses remain available in the LCD',()=>{for(let type=1;type<=8;type++){const c=createApp();mode(c,'statistics');c.click(type);c.tools.statRows.splice(0,c.tools.statRows.length,['1','3'],['2','5'],['3','7']);c.tools.openDataEditor();c.tools.menuAction('stat-results');assert.equal(c.tools.phase,'result','analysis '+type);}});
test('4x4 matrix editor and determinant work',()=>{const c=createApp();mode(c,'matrix');matrix(c,'A',[[1,0,0,0],[0,2,0,0],[0,0,3,0],[0,0,0,4]]);enter(c,'det(MatA)');assert.equal(c.result(),'24');});
test('Base-N accepts its minimum signed value',()=>{const c=createApp();mode(c,'base');enter(c,'-2147483648');assert.equal(c.result(),'-2147483648');});
test('prevented menu Enter events are not executed twice',()=>{const c=createApp();mode(c,'equations');const editor=c.document.getElementById('expression');const event=new TestEvent('keydown',{key:'Enter',target:editor});event.preventDefault();c.document.dispatchEvent(event);assert.equal(c.tools.menu.title,'Equation / Function');});

test('accessible answer labels follow changes from fraction to decimal',()=>{const c=createApp();enter(c,'7/3');c.click('format-mixed');enter(c,'5+1');assert.equal(c.result(),'6');assert.equal(c.document.getElementById('display').getAttribute('aria-label'),'Calculation result 6');});
test('clearing memory updates an open memory prompt',()=>{const c=createApp();c.api.variables.M=5;c.tools.selectMode('variables');c.click(9);assert.equal(c.tools.phase,'entry');c.tools.menuAction('memory-clear');assert.equal(c.expression(),'0');c.click('equals');assert.equal(c.api.variables.M,0);});

test('a new fraction wraps the whole preceding power',()=>{const c=createApp();c.click(2);c.click('power');c.click(3);c.click('cursor-right');c.click('fraction');c.click(2);c.click('equals');assert.equal(c.result(),'4');});
test('conversions use the number already entered',()=>{const c=createApp();c.fill('expression','1000');c.tools.menuAction('mode:conversions');c.click(1);c.click(1);c.click(2);c.click('equals');assert.equal(c.result(),'1');});
const scalarCases=[['2+3*4',14],['(2+3)*4',20],['2^3^2',512],['-2^2',-4],['(-2)^2',4],['2^-3',.125],['2π',2*Math.PI],['6/2(1+2)',1],['sin(30)',.5],['cos(90)',0],['atan(1/2)',26.56505117707799],['log(100)',2],['log(8,2)',3],['ln(exp(2))',2],['root(-8,3)',-2],['ncr(5,2)',10],['npr(5,2)',20],['round(1.234,2)',1.23],['gcd(12,18)',6],['lcm(12,18)',36],['0!+5!',121],['1e-7+2e-7',3e-7],['0.1+0.2',.3],['(-3)³',-27],['min(3,1,2)+max(3,1,2)',4],['sqrt(16)+cbrt(-8)',2],['sin⁻¹(.5)',30],['200+10%',200.1],['1+2*90+atan(1/2)',207.56505117707799]];
for(const [expression,expected] of scalarCases)test('scalar '+expression,()=>near(evaluate(createApp(),expression),expected));
test('parser rejects JavaScript and invalid templates',()=>{const c=createApp();for(const expression of ['alert(1)','Math.random()','1;2','constructor(1)','integral(x,0)','diff(x,0,1)','frac(1,2,3)'])assert.throws(()=>evaluate(c,expression),expression);});
// IC-01: representable results must not fail because an intermediate overflows.
for(const [expression,expected] of [
  ['mean(1e308,1e308)',1e308],
  ['mean(-1e308,-1e308)',-1e308],
  ['mean(1e308,-1e308)',0],
  ['mean(1e-300,1e-300)',1e-300],
  ['mean(5e-324,5e-324)',Number.MIN_VALUE],
  ['mean(1e308,-1e308,3)',1],
  ['mean(0,0)',0],
  ['round(1e308,2)',1e308],
  ['round(-1e308,12)',-1e308],
  ['round(-1.25,1)',-1.2],
  ['round(1234,-2)',1200]
])test('IC-01 '+expression,()=>{
  const actual=evaluate(createApp(),expression);
  assert.ok(Number.isFinite(actual));
  if(expected===0||Math.abs(expected)<1e-290)assert.equal(actual,expected);
  else assert.ok(Math.abs(actual/expected-1)<1e-12);
});
test('IC-01 invalid rounding precision still reports an error',()=>assert.throws(()=>evaluate(createApp(),'round(1,13)'),/whole-number place/));
test('IC-01 a genuinely overflowing sum still reports an error',()=>assert.throws(()=>evaluate(createApp(),'sum(1e308,1e308)'),/out of range/));
for(const [expression,expected] of [
  ['mean(1,1,10)',4], ['mean(2,4,9)',5], ['mean(2,5,5)',4]
])test('IC-01 exact Base-N '+expression,()=>{
  const app=createApp();mode(app,'base');
  assert.equal(evaluate(app,expression),expected);
});

// IC-02: bound the whole calculation, while preserving ordinary numerical work.
for(const expression of [
  'sumx(sumx(x,1,5000),1,5000)',
  'integral(sumx(sumx(x,1,5000),1,5000),0,1)',
  'diff(sumx(sumx(x,1,5000),1,5000),1)'
])test('IC-02 shared work limit '+expression,()=>{
  const app=createApp();
  const context=createContext({run:()=>evaluate(app,expression)});
  // A broken work limit must not hang the test runner. A VM timeout does not
  // count as success: the calculator must throw its own explanatory error.
  assert.throws(()=>new Script('run()').runInContext(context,{timeout:1000}),/calculation is too complex/);
});
test('IC-02 the supported 5001-term sum still completes',()=>{
  const n=5001;
  assert.equal(evaluate(createApp(),'sumx(x²,1,5001)'),n*(n+1)*(2*n+1)/6);
});
test('IC-02 affordable nested sums still calculate normally',()=>assert.equal(evaluate(createApp(),'sumx(sumx(x,1,10),1,10)'),550));
test('IC-02 each independent expression receives a fresh work budget',()=>{
  const app=createApp();
  for(let i=0;i<4;i++)assert.equal(evaluate(app,'sumx(x,1,5001)'),12507501);
});
test('IC-02 an expensive expression reports an error and the next calculation recovers',()=>{
  const app=createApp();enter(app,'sumx(sumx(x,1,5000),1,5000)');
  assert.match(app.result(),/calculation is too complex/);
  enter(app,'integral(x²,0,1)');near(Number(app.result()),1/3);
});
test('IC-02 SOLVE shares one budget across its numerical samples',()=>{
  const app=createApp();app.fill('expression','sumx(x,1,5001)-x');app.tools.solve();
  new Script('run()').runInContext(createContext({run:()=>app.click('equals')}),{timeout:1000});
  assert.match(app.result(),/calculation is too complex/);
});
test('IC-02 a function table shares one budget across its rows',()=>{
  const app=createApp();mode(app,'table');
  new Script('run()').runInContext(createContext({run:()=>{
    for(const value of ['sumx(x,1,5001)','',0,5,1])enter(app,String(value));
  }}),{timeout:1000});
  assert.match(app.result(),/calculation is too complex/);
});

console.log(JSON.stringify({suite:'physical display and keypad workflows',tests:count,passed:count-failures.length,failures},null,2));
if(failures.length)throw new Error('Calculator tests failed.');
