export function jointAngle(a,b,c,minVisibility=0.7){
 if (![a,b,c].every(p=>p && Number.isFinite(p.x)&&Number.isFinite(p.y)&&(p.visibility??0)>=minVisibility)) return null;
 const u=[a.x-b.x,a.y-b.y],v=[c.x-b.x,c.y-b.y];
 const d=Math.hypot(...u)*Math.hypot(...v);
 if(d<1e-10) return null;
 return Math.acos(Math.max(-1,Math.min(1,(u[0]*v[0]+u[1]*v[1])/d)))*180/Math.PI;
}
export function pixelPoint(p,width,height){return {...p,x:p.x*width,y:p.y*height};}
export const joints={leftElbow:[11,13,15],rightElbow:[12,14,16],leftKnee:[23,25,27],rightKnee:[24,26,28],leftShoulder:[23,11,13],rightShoulder:[24,12,14]};
export function measure(points,width,height){return Object.fromEntries(Object.entries(joints).map(([k,ids])=>[k,jointAngle(...ids.map(i=>points[i]?pixelPoint(points[i],width,height):null))]));}
