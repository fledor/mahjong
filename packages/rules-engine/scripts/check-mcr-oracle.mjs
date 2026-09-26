import { spawnSync } from 'node:child_process';
import { scoreMcrHand } from '../dist/mcr-scoring.js';
import { MCR_PATTERNS } from '../dist/mcr-patterns.js';
import { decomposeStandardHand } from '../dist/decomposition.js';
import { physicalHandCounts } from '../dist/hand-structure.js';
const executable = process.argv[2];
if (!executable) throw new Error('Pass the path of the compiled MCR comparison bridge');
let seed=7731;
const random=n=>{ seed=(Math.imul(seed,1664525)+1013904223)>>>0; return Math.floor(seed / 4294967296 * n); };
const tile=t=>t<27 ? `${t%9+1}${['m','s','p'][Math.floor(t/9)]}` : 'ESWNCFP'[t-27];
const hands=[];
for(let i=0;i<20000;i++){
  const concealed=new Uint8Array(34),physical=new Uint8Array(34),melds=[];
  for(let j=0;j<4;j++){
    const gang=random(6)===0, chi=!gang && random(2)===0, start=chi?random(3)*9+random(7):random(34);
    const tiles=chi?[start,start+1,start+2]:Array(gang?4:3).fill(start);
    tiles.forEach(t=>physical[t]++);
    if(gang || random(3)===0) melds.push({kind:gang?'gang':chi?'chi':'peng',tiles,exposed:!gang || random(2)===0});
    else tiles.forEach(t=>concealed[t]++);
  }
  const pair=random(34); concealed[pair]+=2;physical[pair]+=2;
  if(physical.some(n=>n>4))continue;
  const available=Array.from(concealed).flatMap((n,t)=>n?[t]:[]), winningTile=available[random(available.length)],selfDrawn=random(2)===0;
  const context={winningTile,selfDrawn,lastTile:melds.filter(m=>m.exposed).flatMap(m=>m.tiles).filter(t=>t===winningTile).length===3,seatWind:'nan',prevalentWind:'xi'};
  const hand={concealed,melds,context}, result=scoreMcrHand(hand);
  concealed[winningTile]--;
  const notation=melds.map(m=>`[${m.tiles.map(tile).join('')}${m.exposed?'1':''}]`).join('')+Array.from(concealed).flatMap((n,t)=>Array(n).fill(tile(t))).join('')+tile(winningTile);
  concealed[winningTile]++;
  hands.push({hand,result,notation});
}
const input=hands.map(h=>`${h.notation} ${h.hand.context.selfDrawn?1:0} 2 1`).join('\n')+'\n';
const oracle=spawnSync(executable,[],{input,encoding:'utf8',maxBuffer:20e6});
if (oracle.error || oracle.status !== 0) throw oracle.error ?? new Error(oracle.stderr);
const mismatch=[];
let editionDifferences = 0;
const ids=MCR_PATTERNS.map(p=>p[0]); ids.splice(47,1);ids.splice(52,0,'two-concealed-gangs');ids.unshift('none'); ids.push('concealed-and-melded-gang');
const output = oracle.stdout.trim().split('\n');
if (output.length !== hands.length) throw new Error('Comparison bridge returned an incomplete result');
output.forEach((line,i)=>{
  const [total,...patterns]=line.split(' '), h=hands[i];
  if (+total < 0 || !h.result) throw new Error(`Invalid generated hand: ${h.notation}`);
  const reference = new Map(patterns.map(p=>{const[id,count]=p.split(':'); return [ids[+id],+count];}));
  const actual = new Set(h.result.entries.map(entry=>entry.id));
  const gangs = h.hand.melds.filter(meld=>meld.kind==='gang');
  const concealedGangs = gangs.filter(meld=>!meld.exposed).length;
  let adjustment = actual.has('four-concealed-pengs') && h.hand.context.selfDrawn ? 3 : 0;
  if (gangs.length===2) adjustment += concealedGangs===2 ? 2 : concealedGangs===1 ? 1 : 0;
  if (gangs.length>=3) {
    adjustment += Math.floor(concealedGangs/2)*8+(concealedGangs%2)*2;
    if (reference.has('two-concealed-pengs') && !actual.has('two-concealed-pengs')) adjustment -= 2;
  }
  const waits = ['closed-wait','single-wait','edge-wait'];
  if (waits.some(id=>actual.has(id)) && !waits.some(id=>reference.has(id))) {
    const before=Uint8Array.from(h.hand.concealed);
    before[h.hand.context.winningTile]--;
    const owned=physicalHandCounts({...h.hand,concealed:before});
    const impossibleAlternative=Array.from(owned).some((count,tile)=>{
      if(count!==4) return false;
      before[tile]++;
      const completes=decomposeStandardHand(before).length>0;
      before[tile]--;
      return completes;
    });
    if(impossibleAlternative) adjustment++;
  }
  if(+total+adjustment!==h.result.totalPoints) mismatch.push({notation:h.notation, context:h.hand.context, reference:+total, adjustment, actual:h.result.totalPoints, referenceEntries:[...reference], entries:h.result.entries});
  else if(adjustment) editionDifferences++;
});
console.log(JSON.stringify({hands:hands.length,editionDifferences,unexplained:mismatch.length,samples:mismatch.slice(0,10)},null,2));
if(mismatch.length) process.exitCode=1;
