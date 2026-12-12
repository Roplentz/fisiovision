export function exportStoryboard({title,scenes,format='vertical',references=[]}){
 if(typeof title!=='string'||!title.trim()||!Array.isArray(scenes)||!scenes.length||!['vertical','horizontal'].includes(format))throw new TypeError('Invalid storyboard');
 if(!Array.isArray(references)||!references.every(r=>typeof r==='string'))throw new TypeError('Invalid references');
 let start=0;
 const timeline=scenes.map((s,i)=>{
 if(!s||!Number.isFinite(s.duration)||s.duration<=0||typeof s.narration!=='string'||typeof s.visual!=='string')throw new TypeError('Invalid scene');
 const item={id:'scene-'+(i+1),start,duration:s.duration,narration:s.narration,visual:s.visual,educationalOnly:true};start+=s.duration;return item;
 });
 return {schema:'fisioanatomy.storyboard.v1',title,format,width:format==='vertical'?1080:1920,height:format==='vertical'?1920:1080,duration:start,scenes:timeline,references,referencesVerified:false,requiresReview:true,paidGenerationAllowed:false,signature:'FisioTube IA - Prof. Dr Rodrigo Plentz'};
}
