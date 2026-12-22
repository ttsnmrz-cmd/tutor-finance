// Only the uploader can rewrite the file. The signer always checks stored bytes strictly.
const tags=new Set('svg g defs symbol use style a title desc path rect circle ellipse line polyline polygon text tspan linearGradient radialGradient stop clipPath mask marker pattern'.split(' '));
const attrs=new Set(('id class role focusable aria-label aria-hidden aria-labelledby viewBox preserveAspectRatio version x y x1 y1 x2 y2 dx dy width height cx cy r rx ry fx fy d points transform rotate pathLength fr gradientUnits gradientTransform spreadMethod offset clipPathUnits maskUnits maskContentUnits markerWidth markerHeight markerUnits refX refY orient patternUnits patternContentUnits patternTransform textLength lengthAdjust').split(' '));
const presentation=new Set('fill fill-rule fill-opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset stroke-opacity opacity color stop-color stop-opacity clip-path clip-rule mask marker-start marker-mid marker-end font-family font-weight font-style font-size text-anchor dominant-baseline alignment-baseline letter-spacing word-spacing vector-effect paint-order display visibility shape-rendering text-rendering text-decoration font-stretch font-variant baseline-shift unicode-bidi direction writing-mode color-interpolation overflow pointer-events'.split(' '));
export class SvgError extends Error {
 readonly reason:'parse'|'unsafe'|'reference'|'unsupported';
 readonly field:string;
 constructor(reason:SvgError['reason'],field=''){
  super(reason);
  this.reason=reason;
  this.field=field;
 }
}
const fragment=/^#[\w.:-]+$/u;
function safeValue(value:string){
 // Empty presentation attributes (e.g. stroke-dasharray="") have no effect.
 return !value||/^url\(\s*(["']?)#[\w.:-]+\1\s*\)$/i.test(value)
  ||/^(?:rgb|rgba|hsl|hsla)\([\d.,% +\-/]+\)$/i.test(value)
  ||/^[\p{L}\p{M}\d_#.,% '"-]+$/u.test(value);
}
function declarations(css:string){
 for(const rule of css.split(';')){
  if(!rule.trim())continue;
  const colon=rule.indexOf(':'),key=rule.slice(0,colon).trim().toLowerCase(),value=rule.slice(colon+1).trim();
  if(key==='transform'&&/^(?:(?:matrix|scale[XY]?|rotate|translate[XY]?|skew[XY]?)\([\d.,% +\-a-zA-Z]+\)\s*)+$/i.test(value))continue;
  if(colon<1||!presentation.has(key)||!safeValue(value))throw new SvgError('unsafe','style');
 }
}
function stylesheet(css:string){
 // Only simple selectors and static presentation properties. No at-rules,
 // escapes, nested rules or comments that could alter tokenization.
 if(/[@\\]|\/\*/.test(css))throw new SvgError('unsafe','style');
 for(const rule of css.trim().split('}')){
  if(!rule.trim())continue;
  const [selector,body,...extra]=rule.split('{');
  if(extra.length||body===undefined||!/^[-\w.#, *>\s]+$/.test(selector))throw new SvgError('unsafe','style');
  declarations(body);
 }
}
type XmlNode={
 nodeType:number; nodeName:string; namespaceURI?:string|null; nodeValue?:string|null;
 firstChild:XmlNode|null; nextSibling:XmlNode|null;
 attributes?:ArrayLike<{name:string;value:string}>|null;
 removeAttribute?:(name:string)=>void;
};
const ns='http://www.w3.org/2000/svg';
const xlink='http://www.w3.org/1999/xlink';
export async function checkStaticSvg<T extends XmlNode>(blob:Blob,parse:(xml:string)=>T,sanitize=false):Promise<T|null>{
 let xml:string;
 try{xml=new TextDecoder('utf-8',{fatal:true}).decode(await blob.arrayBuffer());}
 catch{throw new SvgError('parse');}
 xml=xml.replace(/^<\?xml\s+version=["']1\.0["'](?:\s+encoding=["']utf-8["'])?(?:\s+standalone=["'](?:yes|no)["'])?\s*\?>/i,'');
 if(/<\?|<!DOCTYPE|<!ENTITY/i.test(xml))throw new SvgError('unsafe','XML');
 let root:T;
 try{root=parse(xml);}catch{throw new SvgError('parse');}
 if(!root||root.nodeName!=='svg'||root.namespaceURI!==ns)throw new SvgError('parse');
 let changed=false;
 function visit(node:XmlNode,depth:number){
  if(node.nodeType===3||node.nodeType===4||node.nodeType===8)return;
  const tag=node.nodeName;
  if(depth>100||node.nodeType!==1||node.namespaceURI!==ns||!tags.has(tag)){
   throw new SvgError(/^(script|foreignObject|iframe|object|embed|set|animate.*|image)$/i.test(tag)?'unsafe':'unsupported',tag);
  }
  for(const {name,value} of Array.from(node.attributes||[])){
   if(/^data-[\w.-]+$/.test(name)||attrs.has(name)||name==='xmlns'&&value===ns||
      name==='xmlns:xlink'&&value===xlink||name==='xml:space'&&/^(default|preserve)$/.test(value)||
      name==='xml:lang'||tag==='style'&&name==='type'&&value==='text/css')continue;
   if(/^on/i.test(name)||name==='xml:base'||name==='src')throw new SvgError('unsafe',name);
   if(name==='href'||name==='xlink:href'){
    if(!fragment.test(value))throw new SvgError('reference',name);
    continue;
   }
   if(name==='style'){declarations(value);continue;}
   if(presentation.has(name)){
    if(!safeValue(value.trim()))throw new SvgError(/url\s*\(/i.test(value)?'reference':'unsafe',name);
    continue;
   }
   // Strip inert exporter hints only. Never repair links, namespaces or active markup.
   if(sanitize&&node.removeAttribute&&/^[a-zA-Z][\w.-]*$/.test(name)&&!/^xmlns/i.test(name)&&safeValue(value)){
    node.removeAttribute(name);changed=true;continue;
   }
   throw new SvgError('unsupported',name);
  }
  if(tag==='style'){
   let css='';
   for(let c=node.firstChild;c;c=c.nextSibling){
    if(c.nodeType!==3&&c.nodeType!==4)throw new SvgError('unsafe','style');
    css+=c.nodeValue||'';
   }
   stylesheet(css);return;
  }
  for(let child=node.firstChild;child;child=child.nextSibling)visit(child,depth+1);
 }
 visit(root,0);
 return changed?root:null;
}
