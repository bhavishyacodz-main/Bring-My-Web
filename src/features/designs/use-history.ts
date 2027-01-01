import {useState,type SetStateAction} from "react";

export function useHistory<T>(initial:T){
 const empty=(value:T)=>({past:[] as T[],value,future:[] as T[]});
 const [state,change]=useState(()=>empty(initial));
 function set(action:SetStateAction<T>){
  change(s=>{
   const value=typeof action==="function"?(action as (v:T)=>T)(s.value):action;
   return Object.is(value,s.value)?s:{past:[...s.past.slice(-24),s.value],value,future:[]};
  });
 }
 function move(forward:boolean){
  const {past,value,future}=state;
  if(forward? !future.length: !past.length)return value;
  const next=forward?{past:[...past,value],value:future[0],future:future.slice(1)}:
   {past:past.slice(0,-1),value:past[past.length-1],future:[value,...future]};
  change(next);
  return next.value;
 }
 return {value:state.value,set,reset:(v:T)=>change(empty(v)),move,canUndo:!!state.past.length,canRedo:!!state.future.length};
}
