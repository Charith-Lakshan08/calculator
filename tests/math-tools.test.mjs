// Run: node tests/math-tools.test.mjs
// Uses only Node built-ins; the website has no runtime dependencies.
var amFs=await import("node:fs/promises");var amVm=await import("node:vm");var amAssert=await import("node:assert/strict");
var amSource=await amFs.readFile(new URL("../math-tools.js", import.meta.url),"utf8");
var amContext={};new amVm.Script(amSource+"\nglobalThis.engine=ScientificMath;").runInNewContext(amContext);var am=amContext.engine;
var amFailures=[];var amCount=0;
function amTest(name,fn){amCount++;try{fn();}catch(error){amFailures.push({name,message:error.message});}}
function amClose(actual,expected,tolerance=1e-9){amAssert.ok(Math.abs(actual-expected)<=tolerance*Math.max(1,Math.abs(expected)),actual+" != "+expected);}
function amArray(actual,expected){amAssert.equal(JSON.stringify(actual),JSON.stringify(expected));}
amTest("unique equations",()=>{var result=am.solveLinearSystem([[2,1],[4,6]],[5,12]);amClose(result.solution[0],2.25);amClose(result.solution[1],.5);});
amTest("inconsistent equations",()=>amAssert.equal(am.solveLinearSystem([[1,1],[2,2]],[2,5]).status,"none"));
amTest("dependent equations",()=>amAssert.equal(am.solveLinearSystem([[1,1],[2,2]],[2,4]).status,"infinite"));
amTest("tiny scale equations",()=>amClose(am.solveLinearSystem([[1e-20]],[2e-20]).solution[0],2));
amTest("matrix inverse",()=>{var a=[[1,2],[3,4]];var product=am.matrixMultiply(a,am.matrixInverse(a));for(var i=0;i<2;i++)for(var j=0;j<2;j++)amClose(product[i][j],i===j?1:0);});
amTest("matrix determinant",()=>amClose(am.matrixDeterminant([[1,2],[3,4]]),-2));
amTest("matrix singular inverse",()=>amAssert.throws(()=>am.matrixInverse([[1,2],[2,4]]),/singular/));
amTest("matrix shape mismatch",()=>amAssert.throws(()=>am.matrixMultiply([[1,2]],[[1,2]]),/column/));
amTest("matrix transpose",()=>amArray(am.matrixTranspose([[1,2,3],[4,5,6]]),[[1,4],[2,5],[3,6]]));
amTest("matrix rank",()=>amAssert.equal(am.matrixRank([[1,2],[2,4]]),1));
amTest("matrix negative power",()=>amArray(am.matrixPower([[2,0],[0,4]],-1),[[0.5,0],[0,0.25]]));
amTest("complex multiplication",()=>amArray(am.complexMultiply({re:1,im:2},{re:3,im:4}),{re:-5,im:10}));
amTest("complex division",()=>{var z=am.complexDivide({re:1,im:2},{re:3,im:4});amClose(z.re,.44);amClose(z.im,.08);});
amTest("negative complex square root",()=>amArray(am.complexSquareRoot({re:-4,im:0}),{re:0,im:2}));
var polynomialSamples=[[[1,-3,2],[1,2]],[[1,0,1],null],[[1,-6,11,-6],[1,2,3]],[[1,-3,3,-1],[1,1,1]],[[1,0,0,-1],null],[[1,0,-5,0,4],[-2,-1,1,2]],[[1,-10,35,-50,24],[1,2,3,4]],[[1,-4,6,-4,1],[1,1,1,1]],[[1,0,0,0,1],null],[[1,0,0,1,1],null]];
for(var sample of polynomialSamples)amTest("polynomial "+sample[0],()=>{var roots=am.polynomialRoots(sample[0]);amAssert.equal(roots.length,sample[0].length-1);for(var root of roots){var value={re:0,im:0};for(var coefficient of sample[0])value=am.complexAdd(am.complexMultiply(value,root),{re:coefficient,im:0});amClose(Math.hypot(value.re,value.im),0,1e-7);}if(sample[1]){var real=roots.map(r=>r.re).sort((a,b)=>a-b);real.forEach((r,i)=>amClose(r,sample[1][i],1e-6));}});
amTest("inequality intervals",()=>{var result=am.polynomialInequality([1,-3,2],"le");amAssert.equal(result.length,1);amClose(result[0].left,1);amClose(result[0].right,2);amAssert.ok(result[0].leftClosed&&result[0].rightClosed);});
amTest("isolated inequality root",()=>{var result=am.polynomialInequality([1,-2,1],"le");amAssert.equal(result.length,1);amClose(result[0].left,1);amClose(result[0].right,1);});
amTest("vector cross",()=>amArray(am.vectorOperation([1,0,0],[0,1,0],"cross","degrees"),[0,0,1]));
amTest("vector angle",()=>amClose(am.vectorOperation([1,0],[0,1],"angle","degrees"),90));
amTest("vector zero unit",()=>amAssert.throws(()=>am.vectorOperation([0,0],[1,1],"unit","degrees"),/zero/));
amTest("statistics",()=>{var s=am.describeStatistics([1,2,3,4,5]);amClose(s.mean,3);amClose(s.populationVariance,2);amClose(s.sampleVariance,2.5);amClose(s.median,3);amClose(s.q1,1.5);});
amTest("linear regression",()=>{var r=am.regress([[0,1],[1,3],[2,5]],"linear");amClose(r.a,1);amClose(r.b,2);amClose(r.r,1);});
amTest("quadratic regression",()=>{var r=am.regress([[0,1],[1,6],[2,17],[3,34]],"quadratic");amClose(r.a,1);amClose(r.b,2);amClose(r.c,3);});
amTest("log regression domain",()=>amAssert.throws(()=>am.regress([[0,1],[1,2]],"log"),/positive/));
amTest("derivative",()=>amClose(am.differentiateNumerically(x=>x*x*x,2),12));
amTest("integral",()=>amClose(am.integrateNumerically(x=>x*x,0,1),1/3));
amTest("reversed integral",()=>amClose(am.integrateNumerically(Math.sin,Math.PI,0),-2));
amTest("sum",()=>amClose(am.finiteSeries(x=>x*x,1,10),385));
amTest("product",()=>amClose(am.finiteSeries(x=>x,1,5,true),120));
amTest("solve bracket",()=>amClose(am.solveNumerically(x=>x*x-2,1,0,2),Math.sqrt(2)));
amTest("solve repeated root",()=>amClose(am.solveNumerically(x=>(x-1)**2,.5,0,2),1,5e-6));
amTest("normal CDF zero",()=>amClose(am.normalCDF(0),.5));
amTest("normal CDF tail",()=>amClose(am.normalCDF(-5),2.866515718791933e-7,1e-12));
amTest("inverse normal",()=>amClose(am.inverseNormal(.975),1.959963984540054,1e-8));
amTest("normal interval",()=>amClose(am.distribution("normal-cdf",{lower:-1.96,upper:1.96,mean:0,sd:1}),.9500042097035591,1e-8));
amTest("binomial pmf",()=>amClose(am.distribution("binomial-pmf",{x:2,n:5,p:.5}),.3125));
amTest("binomial cdf",()=>amClose(am.distribution("binomial-cdf",{x:2,n:5,p:.5}),.5));
amTest("poisson pmf",()=>amClose(am.distribution("poisson-pmf",{x:0,lambda:3}),Math.exp(-3)));
amTest("poisson cdf",()=>amClose(am.distribution("poisson-cdf",{x:1,lambda:3}),4*Math.exp(-3)));
amTest("base conversion",()=>amAssert.equal(am.baseOperation("FF","",16,"convert",0).Decimal,"255"));
amTest("signed 32 bit conversion",()=>amAssert.equal(am.baseOperation("FFFFFFFF","",16,"convert",0).Decimal,"-1"));
amTest("base logic",()=>amAssert.equal(am.baseOperation("1010","1100",2,"and",0).Binary,"1000"));
amTest("bad base input",()=>amAssert.throws(()=>am.baseOperation("102","",2,"convert",0),/digits/));
amTest("ratio numerator",()=>amClose(am.solveRatio(2,3,9,"numerator"),6));
amTest("ratio denominator",()=>amClose(am.solveRatio(2,3,6,"denominator"),9));

amTest("tiny nonzero constant has no root",()=>amAssert.throws(()=>am.solveNumerically(()=>1e-20,1,0,2),/converge/));
amTest("tiny inconsistent equation",()=>amAssert.equal(am.solveLinearSystem([[0]],[1e-20]).status,"none"));
amTest("tiny complex roots are not real inequality boundaries",()=>amAssert.equal(am.polynomialInequality([1,0,1e-24],"le").length,0));
amTest("tiny real root interval",()=>{var result=am.polynomialInequality([1,0,-1e-20],"le");amAssert.equal(result.length,1);amAssert.ok(Math.abs(result[0].left / -1e-10-1)<1e-8);amAssert.ok(Math.abs(result[0].right/1e-10-1)<1e-8);});
amTest("quartic repeated boundary",()=>{var result=am.polynomialInequality([1,-2,2,-2,1],"le");amAssert.equal(result.length,1);amClose(result[0].left,1);amClose(result[0].right,1);});
amTest("stable large quadratic",()=>{var result=am.polynomialRoots([1,-1e200,1]).map(root=>root.re).sort((a,b)=>a-b);amAssert.ok(Math.abs(result[0]/1e-200-1)<1e-9);amAssert.ok(Math.abs(result[1]/1e200-1)<1e-9);});
amTest("stable complex square root",()=>{var result=am.complexSquareRoot({re:1e308,im:1e308});amAssert.ok(Number.isFinite(result.re)&&result.re>1e154);});
amTest("far normal tail",()=>{var actual=am.normalCDF(-10);amAssert.ok(Math.abs(actual/7.61985302416047e-24-1)<1e-12);});
amTest("tiny normal quantile",()=>amClose(am.inverseNormal(1e-20),-9.262340089798409,1e-10));
amTest("near-one normal quantile",()=>amClose(am.inverseNormal(1-1e-12),7.0344869100478356,1e-9));
function coefficientsFromRoots(roots){var values=[1];for(var root of roots){var next=Array(values.length+1).fill(0);for(var i=0;i<values.length;i++){next[i]+=values[i];next[i+1]-=values[i]*root;}values=next;}return values;}
var sampleSeed=9271;
function nextSample(){sampleSeed=(sampleSeed*1664525+1013904223)>>>0;return sampleSeed;}
for(var degree of [2,3,4])for(var sampleIndex=0;sampleIndex<75;sampleIndex++){
  var expectedRoots=Array.from({length:degree},()=>nextSample()%9-4).sort((a,b)=>a-b);
  var coefficients=coefficientsFromRoots(expectedRoots);
  amTest("known real roots "+coefficients,()=>{var roots=am.polynomialRoots(coefficients).sort((a,b)=>a.re-b.re);for(var i=0;i<degree;i++){amClose(roots[i].re,expectedRoots[i],1e-5);amClose(roots[i].im,0,1e-5);}});
}

amTest("large vector angle",()=>amClose(am.vectorOperation([1e308,1e308],[1e308,0],"angle","degrees"),45));
amTest("large vector unit",()=>{var unit=am.vectorOperation([1.7e308,1.7e308],[0,0],"unit","degrees");amClose(unit[0],Math.SQRT1_2);amClose(unit[1],Math.SQRT1_2);});
amTest("large linear regression scale",()=>{var result=am.regress([[-1e308,0],[0,1],[1e308,2]],"linear");amClose(result.a,1);amAssert.ok(Math.abs(result.b/1e-308-1)<1e-8);amClose(result.r,1);});
amTest("quadratic fit with year-scale x",()=>{var pairs=[2000,2001,2002,2003,2004].map(x=>[x,1+2*x+3*x*x]);var result=am.regress(pairs,"quadratic");for(var pair of pairs)amClose(result.a+result.b*pair[0]+result.c*pair[0]*pair[0],pair[1],1e-10);});
amTest("unsafe summation limits fail without freezing",()=>amAssert.throws(()=>new amVm.Script("ScientificMath.finiteSeries(x=>x,1e20,1e20)").runInNewContext(amContext,{timeout:100}),/safe whole-number/));
amTest("summation at the largest safe integer terminates",()=>amClose(am.finiteSeries(()=>1,Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER),1));
amTest("derivative of a large constant is zero",()=>amAssert.equal(am.differentiateNumerically(()=>1e100,2),0));
amTest("periodic integral does not mistake sample zeros for a zero function",()=>amClose(am.integrateNumerically(x=>Math.sin(4*Math.PI*x)**2,0,1),0.5,1e-9));
amTest("determinant balances small and large pivots",()=>amClose(am.matrixDeterminant([[1e-200,0,0,0],[0,1e-200,0,0],[0,0,1e200,0],[0,0,0,1e200]]),1));
console.log(JSON.stringify({suite:"numerical tools",tests:amCount,passed:amCount-amFailures.length,failures:amFailures},null,2));
if(amFailures.length)throw new Error("Numerical tests failed.");
