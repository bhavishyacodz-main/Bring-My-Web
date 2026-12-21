// Normalized crop positioning; every crop fills its target frame without blank edges.
export function cropGeometry(width,height,ratio,zoom=1,x=.5,y=.5,rotation=0){
 if(![width,height,ratio,zoom,x,y,rotation].every(Number.isFinite)||width<=0||height<=0||ratio<=0||zoom<1||zoom>3||![0,90,180,270].includes(rotation))throw new Error("Invalid crop geometry");
 const sideways=rotation===90||rotation===270;const w=sideways?height:width,h=sideways?width:height;
 const cw=Math.min(w,h*ratio)/zoom,ch=cw/ratio;
 return {width:w,height:h,cw,ch,sx:(w-cw)*Math.max(0,Math.min(1,x)),sy:(h-ch)*Math.max(0,Math.min(1,y))};
}
export function bioFrameRatio(document,sectionType,path){
 if(sectionType==="header"||/logo/i.test(path))return 1;
 const s=document.sections.find(s=>s.type===sectionType);
 const layout=s?.props?.layoutVariant;
 if(sectionType==="hero")return ["banner","full-bleed"].includes(layout)?16/9:layout==="minimal"?2:1;
 if(sectionType==="about")return layout==="wide"?16/9:layout==="minimal"?3:1;
 const itemId=/\.items\.@([^.]*)\./.exec(path||"")?.[1];
 const firstItem=Boolean(itemId&&s?.props?.items?.[0]?.id===itemId);
 if(sectionType==="services")return layout==="image-cards"?4/3:layout==="featured"&&firstItem?16/9:1;
 if(sectionType==="products"){const style=document.metadata?.bioDesign?.products;return style==="wide"||style==="bento"&&firstItem?16/9:1;}
 return 1;
}

// Fit preserves the entire rotated photo with transparent margins.
// Fill retains the existing bounded crop behavior.
export function photoFramePlan(width,height,ratio,zoom=1,x=.5,y=.5,rotation=0,mode="fill",limit=1200){
 const g=cropGeometry(width,height,ratio,zoom,x,y,rotation);
 if(!["fit","fill"].includes(mode)||!Number.isSafeInteger(limit)||limit<1)throw Error("Invalid photo frame");
 const max=Math.min(limit,mode==="fit"?Math.max(g.width,g.height):Math.max(g.cw,g.ch));
 const outputWidth=Math.max(1,Math.round(max*Math.min(1,ratio))),outputHeight=Math.max(1,Math.round(max*Math.min(1,1/ratio)));
 if(mode==="fill")return {...g,outputWidth,outputHeight,scaleX:outputWidth/g.cw,scaleY:outputHeight/g.ch,offsetX:-g.sx,offsetY:-g.sy};
 const scale=Math.min(outputWidth/g.width,outputHeight/g.height);
 return {...g,outputWidth,outputHeight,scaleX:scale,scaleY:scale,offsetX:(outputWidth/scale-g.width)/2,offsetY:(outputHeight/scale-g.height)/2};
}
