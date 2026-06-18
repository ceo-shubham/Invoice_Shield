const po=[{sku:'SKU-99X',qty:100,price:12.50},{sku:'SKU-11B',qty:50,price:45},{sku:'SKU-44C',qty:30,price:28}];
const grn=[{sku:'SKU-99X',qty:85},{sku:'SKU-11B',qty:50},{sku:'SKU-44C',qty:30}];
const inv=[{sku:'SKU-99X',qty:100,price:12.50},{sku:'SKU-11B',qty:50,price:49},{sku:'SKU-44C',qty:30,price:28},{sku:'SKU-LOST',qty:2,price:100}];
const pm={},gm={};
po.forEach(i=>pm[i.sku]=i); grn.forEach(i=>gm[i.sku]=i);
const findings=[];
inv.forEach(i=>{
  const p=pm[i.sku],g=gm[i.sku];
  if(!p){findings.push({t:'PHANTOM',l:i.qty*i.price});return;}
  if(i.price>p.price) findings.push({t:'OVERPRICE',l:(i.price-p.price)*i.qty});
  const d=g?g.qty:0; if(i.qty>d) findings.push({t:'SHORTSHIP',l:(i.qty-d)*i.price});
});
const total=findings.reduce((s,f)=>s+f.leak||s+f.l,0);
findings.forEach(f=>console.log(f.t, '$'+(f.leak||f.l).toFixed(2)));
console.log('TOTAL: $'+total.toFixed(2), total.toFixed(2)==='587.50'?'✓ PASS':'✗ FAIL');
 