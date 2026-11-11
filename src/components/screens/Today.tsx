"use client";
import { useCallback,useEffect,useState } from "react";
import { supabase } from "@/lib/supabase";
import { totals } from "@/lib/nutrition";
import Gauge from "@/components/ui/Gauge";
import MacroRing from "@/components/ui/MacroRing";
import type { MealType } from "@/components/ui/types";

type Item={name:string;kcal:number;protein_g:number;carbs_g:number;fat_g:number;fiber_g:number;sugar_g:number;sodium_mg:number};
type Meal={id:string;eaten_at:string;meal_type:string;note:string|null;meal_items:Item[]};
const fallback={goal_kcal:2100,goal_protein_g:120,goal_carbs_g:220,goal_fat_g:65};
export default function Today({onSnap,onType,celebrate}:{onSnap:(mealType?:MealType)=>void;onType:(mealType?:MealType)=>void;celebrate:boolean}) {
 const [meals,setMeals]=useState<Meal[]>([]),[goals,setGoals]=useState(fallback),[error,setError]=useState("");
 const load=useCallback(async()=>{const start=new Date();start.setHours(0,0,0,0);const [m,p]=await Promise.all([supabase.from("meals").select("id,eaten_at,meal_type,note,meal_items(name,kcal,protein_g,carbs_g,fat_g,fiber_g,sugar_g,sodium_mg)").gte("eaten_at",start.toISOString()).order("eaten_at",{ascending:false}),supabase.from("profiles").select("goal_kcal,goal_protein_g,goal_carbs_g,goal_fat_g").maybeSingle()]);if(m.error)setError(m.error.message);else setMeals((m.data??[]) as Meal[]);if(p.data)setGoals(p.data);},[]);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch
 useEffect(()=>{void load();},[load]);
 const day=totals(meals.flatMap(m=>m.meal_items)); const left=goals.goal_kcal-day.kcal;
 return <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 px-4 pb-36 pt-6">
  <header className="flex items-center justify-between"><div><p className="text-sm text-muted">{new Date().toLocaleDateString(undefined,{weekday:"long",month:"short",day:"numeric"})}</p><h1 className="text-3xl font-black tracking-tight">Today</h1></div><div className="rounded-full bg-surface px-3 py-2 text-sm font-bold"><span aria-hidden>🔥</span> 12</div></header>
  <section className="card flex flex-col items-center gap-4 p-5" aria-label="Daily progress">
   <Gauge value={day.kcal} goal={goals.goal_kcal} className={celebrate?"ring-pop":""}><div className="text-4xl font-black tabular-nums">{Math.round(Math.abs(left))}</div><div className={`text-sm font-semibold ${left<0?"text-[var(--fat)]":"text-muted"}`}>{left>=0?"kcal left":"kcal over"}</div></Gauge>
   <div className="grid w-full grid-cols-3 gap-2"><MacroRing label="Protein" value={day.protein_g} goal={goals.goal_protein_g} color="var(--protein)"/><MacroRing label="Carbs" value={day.carbs_g} goal={goals.goal_carbs_g} color="var(--carbs)"/><MacroRing label="Fat" value={day.fat_g} goal={goals.goal_fat_g} color="var(--fat)"/></div>
   <p className="text-center text-xs text-muted tabular-nums">Fiber {Math.round(day.fiber_g)} g · Sugar {Math.round(day.sugar_g)} g · Sodium {Math.round(day.sodium_mg)} mg</p>
  </section>
  {error&&<p role="alert" className="text-center text-sm text-danger">{error}</p>}
  <section className="flex flex-col gap-3" aria-label="Meals today"><h2 className="text-xl font-extrabold">Meals</h2>{meals.length===0?<div className="card p-6 text-center"><p className="text-3xl">🍽️</p><p className="mt-2 font-bold">Nothing logged yet</p><p className="text-sm text-muted">Snap your first bite 📸</p></div>:meals.map(m=>{const t=totals(m.meal_items);return <article key={m.id} className="card flex items-center justify-between gap-3 p-4"><div className="min-w-0"><p className="text-xs uppercase tracking-wide text-muted">{m.meal_type} · {new Date(m.eaten_at).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"})}</p><p className="truncate font-semibold">{m.note||m.meal_items.map(i=>i.name).join(", ")}</p><p className="text-xs text-muted tabular-nums">P {Math.round(t.protein_g)} · C {Math.round(t.carbs_g)} · F {Math.round(t.fat_g)}</p></div><p className="shrink-0 text-lg font-black text-brand tabular-nums">{Math.round(t.kcal)}</p></article>;})}</section>
  <div className="fixed inset-x-0 bottom-[6rem] z-10 flex justify-center gap-3 px-4"><button onClick={()=>onType()} className="btn-secondary rounded-full">✍️ Type it</button><button onClick={()=>onSnap()} className="btn-primary rounded-full">📸 Snap meal</button></div>
 </main>;
}
