// Shared by the browser and the signer. Reject the entire file on unsupported
// markup rather than silently dropping parts of a teaching diagram.
const tags=new Set('svg g defs title desc path rect circle ellipse line polyline polygon text tspan linearGradient radialGradient stop clipPath mask marker pattern'.split(' '));
const attrs=new Set(('id class role aria-label aria-hidden aria-labelledby viewBox preserveAspectRatio version x y x1 y1 x2 y2 dx dy width height cx cy r rx ry fx fy d points transform rotate pathLength gradientUnits gradientTransform spreadMethod offset clipPathUnits maskUnits maskContentUnits markerWidth markerHeight markerUnits refX refY orient patternUnits patternContentUnits patternTransform textLength lengthAdjust').split(' '));
const presentation=new Set('fill fill-rule fill-opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset stroke-opacity opacity color stop-color stop-opacity clip-path clip-rule mask marker-start marker-mid marker-end font-family font-weight font-style font-size text-anchor dominant-baseline alignment-baseline letter-spacing word-spacing vector-effect paint-order display visibility'.split(' '));
function safeValue(value:string){
 return /^url\(#[\w.-]+\)$/i.test(value)||/^(?:rgb|rgba|hsl|hsla)\([\d.,% +\-]+\)$/i.test(value)||/^[\w#.,% '"-]+$/.test(value);
}
type XmlNode={
 nodeType:number; nodeName:string; namespaceURI?:string|null;
 firstChild:XmlNode|null; nextSibling:XmlNode|null;
 attributes?:ArrayLike<{name:string;value:string}>|null;
};
const ns='http://www.w3.org/2000/svg';
export async function checkStaticSvg(blob:Blob,parse:(xml:string)=>XmlNode){
 const xml=new TextDecoder('utf-8',{fatal:true}).decode(await blob.arrayBuffer())
  .replace(/^<\?xml\s+version=["']1\.0["'](?:\s+encoding=["']utf-8["'])?(?:\s+standalone=["'](?:yes|no)["'])?\s*\?>/i,'');
 if(/<\?|<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('Invalid SVG');
 const root=parse(xml);
 if(root.nodeName!=='svg')throw Error('Invalid SVG');
 function visit(node:XmlNode,depth:number){
  if(node.nodeType===3||node.nodeType===8)return;
  if(depth>100||node.nodeType!==1||node.namespaceURI!==ns||!tags.has(node.nodeName))throw Error('Invalid SVG');
  for(const {name,value} of Array.from(node.attributes||[])){
   // Exporters attach inert metadata to static SVG elements.
   if(/^data-[a-zA-Z0-9_.-]+$/.test(name))continue;
   if(attrs.has(name)||name==='xmlns'&&value===ns||name==='xmlns:xlink'&&value==='http://www.w3.org/1999/xlink')continue;
   if(presentation.has(name)&&safeValue(value.trim()))continue;
   if(name==='style'&&value.split(';').every(rule=>{
    if(!rule.trim())return true;
    const [key,val,...rest]=rule.split(':');
    return !rest.length&&presentation.has(key.trim())&&!!val&&safeValue(val.trim());
   }))continue;
   throw Error('Invalid SVG');
  }
  for(let child=node.firstChild;child;child=child.nextSibling)visit(child,depth+1);
 }
 visit(root,0);
}
