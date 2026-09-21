/** Source-drawn panels/rules, in PDF coordinates. No page/content-specific rules. */
const multiply = (a,b) => [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
const point = (m,x,y) => [m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];

export function inspectPdfSourceRegions(operatorList, OPS, pageWidth, pageHeight) {
  const names=Object.fromEntries(Object.entries(OPS).map(([name,id])=>[id,name]));
  let state={matrix:[1,0,0,1,0,0],fill:[0,0,0]}, path=[];
  const stack=[], panels=[], rules=[], bullets=[];
  const paint = filled => {
    if(!path.length) return;
    const xs=path.map(p=>p[0]),ys=path.map(p=>p[1]);
    const x=Math.min(...xs),bottom=Math.min(...ys),right=Math.max(...xs),top=Math.max(...ys);
    const width=right-x,height=top-bottom;
    const region={x,y:pageHeight-top,width,height};
    if(filled && width>=1.2 && width<=6 && height>=1.2 && height<=6 && width/height>.75 && width/height<1.3) bullets.push(region);
    if(filled===true && width>pageWidth*.25 && height>12 && height<pageHeight*.93
      && Math.max(...state.fill)-Math.min(...state.fill)<35
      && Math.min(...state.fill)>170 && Math.max(...state.fill)<254) panels.push(region);
    if(filled!=='clip' && width>pageWidth*.3 && height<1) rules.push({...region,baseline:top});
    path=[];
  };
  for(let i=0;i<operatorList.fnArray.length;i++) {
    const name=names[operatorList.fnArray[i]],args=operatorList.argsArray[i] || [];
    if(name==='save'||name==='paintFormXObjectBegin') {
      stack.push({matrix:[...state.matrix],fill:[...state.fill]});
      if(name==='paintFormXObjectBegin'&&args[0])state.matrix=multiply(state.matrix,args[0]);
    }
    else if(name==='restore'||name==='paintFormXObjectEnd') state=stack.pop() || state;
    else if(name==='transform') state.matrix=multiply(state.matrix,args);
    else if(name==='setFillRGBColor') state.fill=Array.from(args);
    else if(name==='constructPath') {
      const [ops,coords]=args;let k=0;
      for(const op of ops) {
        const type=names[op];
        if(type==='rectangle') {const [x,y,w,h]=coords.slice(k,k+4);k+=4;path.push(point(state.matrix,x,y),point(state.matrix,x+w,y+h));}
        else {const n=({moveTo:2,lineTo:2,curveTo:6,curveTo2:4,curveTo3:4})[type]||0;
          for(let j=0;j<n;j+=2)path.push(point(state.matrix,coords[k+j],coords[k+j+1]));k+=n;}
      }
    } else if(['clip','eoClip'].includes(name)) paint('clip');
    else if(['fill','eoFill','fillStroke','eoFillStroke','closeFillStroke','closeEOFillStroke'].includes(name)) paint(true);
    else if(['stroke','closeStroke'].includes(name)) paint(false);
    else if(name==='endPath') path=[];
  }
  return {panels:panels.filter((r,i)=>!panels.slice(0,i).some(p=>Math.abs(p.x-r.x)<4&&Math.abs(p.y-r.y)<4&&Math.abs(p.height-r.height)<5)),rules,bullets};
}

export function assignPdfSourceBlocks(lines, sourceRegions, pageHeight) {
  const blocks=[];
  for(const line of lines) {
    line.sourceBullet=(sourceRegions.bullets || []).some(b=>line.x-b.x>b.width+2 && line.x-b.x<line.fontSize*2
      && Math.abs(pageHeight-line.y-line.fontSize*.3-(b.y+b.height/2))<line.fontSize*.5);
  }
  for(const [index,region] of sourceRegions.panels.entries()) {
    const contained=lines.filter(line=>line.x>=region.x-2 && line.x<region.x+region.width
      && pageHeight-line.y>=region.y && pageHeight-line.y<region.y+region.height);
    if(contained.length<1) continue;
    const monoCount=contained.filter(line=>line.runs?.some(run=>run.monospace && /[A-Za-z0-9_{}\[\]#]/.test(line.text.slice(run.start,run.end)))).length;
    // A drawn panel plus repeated code-font spans is block-level evidence.
    // Multiple aligned columns are tables/diagrams, not a single code panel.
    const grid=contained.filter(line=>line.clusterCount>=3).length>=2;
    if(monoCount && monoCount>=contained.length*.5 && !grid) {
      const block={id:`panel-${index}`,kind:'preformatted',...region};
      blocks.push(block);
      for(const line of contained)line.sourceBlock=block.id;
    }
  }
  return blocks;
}
