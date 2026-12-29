// No expression evaluation or free-form generated equations. Operands
// must occur in the selected public visitor turns.
export function calculate(expression:string,premise:string,fr:boolean) {
  const numbers=new Set(["1","100",...(premise.replace(/(\d)[, \u202f](?=\d{3}\b)/g,"$1")
    .replace(/(\d),(?=\d)/g,"$1.").match(/-?\d+(?:\.\d+)?/g)??[])]);
  const stack:{value:number,display:string}[]=[];
  const tokens=expression.split(/\s+/);
  if(tokens.length>31 || tokens.length<3)return;
  const format=(n:number)=>String(n).replace(".",fr?",":".");
  for(const token of tokens){
    if(numbers.has(token) && Number.isFinite(+token) && +token<=Number.MAX_SAFE_INTEGER)stack.push({value:+token,display:format(+token)});
    else {
      const b=stack.pop(),a=stack.pop();
      if(!a||!b||!["+", "-", "*", "/"].includes(token))return;
      const value=token==="+"?a.value+b.value:token==="-"?a.value-b.value:token==="*"?a.value*b.value:a.value/b.value;
      if(!Number.isFinite(value)||Math.abs(value)>Number.MAX_SAFE_INTEGER)return;
      stack.push({value,display:"("+a.display+" "+token+" "+b.display+")"});
    }
  }
  if(stack.length!==1)return;
  const {value,display}=stack[0];
  const rounded=Number(value.toPrecision(12));
  return display.slice(1,-1)+(rounded===value?" = ":" ≈ ")+format(rounded);
}
