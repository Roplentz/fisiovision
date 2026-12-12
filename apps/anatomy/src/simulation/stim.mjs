// Illustrative animation only; not a physiological or prescription model.
export const modes=Object.freeze({TENS:{motor:false},NMES:{motor:true},FES:{motor:true}});
export function frame({mode,time,frequency,pulseWidthUs,onSeconds=3,offSeconds=3}){
 if(!Object.hasOwn(modes,mode)||![time,frequency,pulseWidthUs,onSeconds,offSeconds].every(Number.isFinite)||time<0||frequency<=0||pulseWidthUs<=0||onSeconds<=0||offSeconds<0||pulseWidthUs*frequency>=1e6) throw new RangeError('Invalid simulation parameters');
 const cycle=time%(onSeconds+offSeconds);
 const active=cycle<onSeconds;
 const pulse=active&&(time*frequency%1)<pulseWidthUs*frequency/1e6;
 const motor=modes[mode].motor;
 const envelope=motor&&active?Math.max(0,Math.min(1,cycle/.3,(onSeconds-cycle)/.3)):0;
 return {active,pulse,illustrativeContraction:envelope,illustrativeMovement:mode==='FES'?envelope:0,educationalOnly:true};
}
