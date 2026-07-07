/* ============================ Workout Engine demo — UI ============================
 * Plain-script UI. Engine + app-core + ENRICHED data are inlined above this block
 * by build.mjs, so everything here is global. Persists to localStorage.
 * ============================================================================== */
const LIB = ENRICHED.exerciseLibrary;
const OPT = { exerciseLibrary: LIB, loadConfig: ENRICHED.loadConfig };
const LB = 2.2046226218;
const PROJECT_WEEKS = 6;
const SAVE_KEY = "workout-engine-demo-v1";

/* ---- quiz data/logic (ported from workout-quiz.html) ---- */
const PLANS = [
 {name:"M&S Full Body Workout Routine", goals:["muscle","fitness","stronger"], days:[2,3], levels:["beginner","intermediate"], splits:["Full Body"], gender:"any", cardio:false, rank:2, adult:false},
 {name:"Jason Blaha ICF 5x5 (Novice)", goals:["stronger","muscle","powerlifting"], days:[2,3], levels:["beginner"], splits:["Full Body"], gender:"any", cardio:false, rank:3, adult:false},
 {name:"Bill Starr 5x5 (Intermediate)", goals:["stronger","muscle","powerlifting"], days:[3], levels:["intermediate","advanced"], splits:["Full Body"], gender:"any", cardio:false, rank:4, adult:false},
 {name:"PHUL (Power Hypertrophy Upper Lower)", goals:["muscle","stronger"], days:[4], levels:["intermediate"], splits:["Upper/Lower"], gender:"any", cardio:false, rank:1, adult:false},
 {name:"SHUL (Strength Hypertrophy Upper Lower)", goals:["muscle","stronger"], days:[4], levels:["advanced"], splits:["Upper/Lower"], gender:"any", cardio:false, rank:6, adult:false},
 {name:"3 Day PPL for Beginners", goals:["muscle","fitness"], days:[3], levels:["beginner"], splits:["Push/Pull/Legs"], gender:"any", cardio:false, rank:5, adult:false},
 {name:"5 Day Push/Pull/Legs Cycle", goals:["muscle"], days:[5], levels:["intermediate"], splits:["Push/Pull/Legs"], gender:"any", cardio:false, rank:7, adult:false},
 {name:"6 Day PPL Powerbuilding", goals:["muscle","stronger"], days:[6], levels:["intermediate","advanced"], splits:["Push/Pull/Legs"], gender:"any", cardio:false, rank:8, adult:false},
 {name:"Jim Wendler 5/3/1", goals:["powerlifting","stronger"], days:[3,4], levels:["intermediate","advanced"], splits:["5/3/1","Upper/Lower","Full Body"], gender:"any", cardio:false, rank:9, adult:false},
 {name:"8 Week Fat Loss for Beginners", goals:["lean","reduce","fitness"], days:[2,3,4], levels:["beginner"], splits:["Upper/Lower"], gender:"any", cardio:true, rank:10, adult:false},
 {name:"12 Week Fat Destroyer", goals:["lean","reduce"], days:[4,5], levels:["intermediate"], splits:["Upper/Lower","Push/Pull/Legs"], gender:"any", cardio:true, rank:11, adult:false},
 {name:"Fat Loss Inferno (5 Day)", goals:["lean","reduce"], days:[5,6], levels:["intermediate","advanced"], splits:["Body-part"], gender:"any", cardio:true, rank:12, adult:false},
 {name:"Whole Body Conditioning (Women)", goals:["fitness","lean","reduce"], days:[3,4], levels:["beginner","intermediate"], splits:["Full Body"], gender:"female", cardio:true, rank:13, adult:false},
 {name:"12 Week PPL for Women", goals:["muscle","lean","stronger"], days:[6], levels:["intermediate"], splits:["Push/Pull/Legs"], gender:"female", cardio:false, rank:14, adult:false},
 {name:"8 Week Muscle Building Program for Adults 40+", goals:["muscle","fitness","stronger"], days:[3,4], levels:["beginner","intermediate","advanced"], splits:["Full Body","Upper/Lower"], gender:"any", cardio:false, rank:20, adult:true},
 {name:"10 Week Lean & Strong for Women 40+", goals:["muscle","lean","fitness","reduce","stronger"], days:[3,4], levels:["beginner","intermediate","advanced"], splits:["Full Body","Upper/Lower"], gender:"female", cardio:true, rank:21, adult:true},
];
const GOALS=[["muscle","Build muscle"],["lean","Get lean"],["stronger","Get stronger"],["reduce","Reduce bodyweight"],["fitness","Improve fitness"],["powerlifting","Practise powerlifting"]];
const STEPS=[
 {key:"gender", q:"What's your gender?", opts:[["male","Male"],["female","Female"]]},
 {key:"over40", q:"Are you 40 or older?", opts:[["yes","Yes"],["no","No"]]},
 {key:"adult", q:"Want a program designed specifically for 40+?", opts:[["yes","Yes - give me a 40+ program"],["no","No - treat me as standard"]], skip:a=>a.over40!=="yes"},
 {key:"goal", q:"What's your main goal?", opts:GOALS, skip:a=>a.adult==="yes"},
 {key:"days", q:"How many days per week will you train?", opts:[["2","2 days"],["3","3 days"],["4","4 days"],["5","5 days"],["6","6 days"]]},
 {key:"level", q:"What's your training experience?", opts:[["beginner","Beginner"],["intermediate","Intermediate"],["advanced","Advanced"]]},
 {key:"split", q:"Do you have a preferred split?", opts:[["Full Body","Full Body"],["Upper/Lower","Upper / Lower"],["Push/Pull/Legs","Push / Pull / Legs"],["No preference","No preference"]]},
 {key:"cardio", q:"Add cardio sessions? (optional add-on)", opts:[["none","No cardio"],["2x","2x per week"],["3x","3x per week"]]},
 {key:"stretch", q:"Add a stretching / mobility routine?", opts:[["yes","Yes, add mobility work"],["no","No thanks"]]},
];
function qscore(p,gender,goal,days,level,split){
  if(!p.goals.includes(goal)) return -1;
  if(p.gender==="female" && gender!=="female") return -1;
  let s=0;
  s += p.days.includes(days)?40:Math.max(0,20-5*Math.min.apply(null,p.days.map(d=>Math.abs(days-d))));
  s += (split!=="No preference")?(p.splits.includes(split)?25:0):8;
  s += p.levels.includes(level)?20:0;
  if(p.gender===gender) s+=6;
  s += Math.max(0,10-p.rank);
  return s;
}
function qpick(gender,goal,days,level,split,adult){
  const pool=PLANS.filter(p=>p.adult===adult);
  const scored=pool.map(p=>({p,sc:qscore(p,gender,goal,days,level,split)})).filter(x=>x.sc>=0).sort((a,b)=>b.sc-a.sc||a.p.rank-b.p.rank);
  return scored.length?scored[0].p:PLANS[0];
}

/* ----------------------------------- state ----------------------------------- */
let state = load() || { screen:"home", quiz:{answers:{},idx:0}, profile:null, planName:null, modules:[], progress:{}, cursor:{week:1,dayIndex:0}, session:null };
function save(){ try{ const c={}; for(const k in state){ if(k[0]!=="_") c[k]=state[k]; } localStorage.setItem(SAVE_KEY, JSON.stringify(c)); }catch(e){} }
function load(){ try{ return JSON.parse(localStorage.getItem(SAVE_KEY)); }catch(e){ return null; } }
function reset(){ localStorage.removeItem(SAVE_KEY); state={screen:"home",quiz:{answers:{},idx:0},profile:null,planName:null,modules:[],progress:{},cursor:{week:1,dayIndex:0},session:null}; render(); }

const app = ()=>document.getElementById("app");
const esc = (s)=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function plan(){ return ENRICHED.plans.find(p=>p.plan===state.planName); }
function unit(){ return (state.profile&&state.profile.units)||"kg"; }
function disp(kg){ if(kg==null) return "-"; return unit()==="lb"? (Math.round(kg*LB/2.5)*2.5) : (Math.round(kg*100)/100); }
function toast(msg){ const t=document.getElementById("toast"); t.innerHTML='<div class="toast">'+esc(msg)+'</div>'; clearTimeout(toast._t); toast._t=setTimeout(()=>t.innerHTML="",2600); }
function exerciseVideo(slug, compact){
  const entry=LIB[slug];
  if(!entry||!entry.videoUrl) return "";
  const title=esc(entry.name||slug);
  return '<div class="ex-vid'+(compact?" compact":"")+'"><video src="'+esc(entry.videoUrl)+'" controls loop playsinline preload="metadata" title="'+title+'"></video></div>';
}

/* --------------------------------- top actions ------------------------------- */
function renderTop(){
  const t=document.getElementById("topActions");
  if(state.profile && state.screen!=="home"){
    t.innerHTML='<button class="ghost sm" id="goHome">Home</button> <button class="ghost sm" id="reset">Start over</button>';
    document.getElementById("goHome").onclick=()=>{state.screen="program";save();render();};
    document.getElementById("reset").onclick=()=>{ if(confirm("Clear your profile and progress?")) reset(); };
  } else t.innerHTML="";
}

/* ----------------------------------- HOME ------------------------------------ */
function renderHome(){
  const has=state.profile&&state.planName;
  app().innerHTML=
   '<div class="card">'
   +'<h1>Pick a plan. Get exact weights &amp; reps. Train.</h1>'
   +'<p class="sub">Take a 60-second quiz to match one of 16 real strength programs, tell us a little about yourself, and the engine assigns an exact weight x reps for every set - then adapts it as you log workouts and give feedback.</p>'
   +'<div class="row">'
   +'<button class="btn" id="start">'+(has?"Take the quiz again":"Take the quiz")+'</button>'
   +(has?'<button class="good" id="resume">Resume my program</button>':'')
   +'</div>'
   +(has?'<div class="note good">Saved: <b>'+esc(state.planName)+'</b> - your progress is stored in this browser.</div>':'')
   +'</div>'
   +'<div class="card"><h2>How it works</h2><table class="kv">'
   +'<tr><td>1. Quiz</td><td>matches goal / days / level / split to a plan</td></tr>'
   +'<tr><td>2. Onboarding</td><td>bodyweight, age, experience, any lifts you know</td></tr>'
   +'<tr><td>3. Program</td><td>full multi-week plan, every set with a weight &amp; reps</td></tr>'
   +'<tr><td>4. Train</td><td>log sets, give feedback - weights &amp; sets auto-calibrate</td></tr>'
   +'</table></div>';
  document.getElementById("start").onclick=()=>{state.quiz={answers:{},idx:0};state.screen="quiz";save();render();};
  if(has) document.getElementById("resume").onclick=()=>{state.screen="program";save();render();};
}

/* ----------------------------------- QUIZ ------------------------------------ */
function visibleSteps(){ return STEPS.filter(s=>!(s.skip&&s.skip(state.quiz.answers))); }
function renderQuiz(){
  const steps=visibleSteps(), a=state.quiz.answers;
  if(state.quiz.idx>=steps.length) return renderResult();
  const step=steps[state.quiz.idx], pct=Math.round((state.quiz.idx/steps.length)*100);
  app().innerHTML='<div class="card"><div class="bar"><i style="width:'+pct+'%"></i></div>'
   +'<h2>Question '+(state.quiz.idx+1)+' of '+steps.length+'</h2>'
   +'<h1 style="font-size:21px">'+esc(step.q)+'</h1>'
   +'<div class="opts">'+step.opts.map((o,i)=>'<div class="opt '+(a[step.key]===o[0]?"sel":"")+'" data-v="'+esc(o[0])+'"><span class="k">'+(i+1)+'</span><span>'+esc(o[1])+'</span></div>').join("")+'</div>'
   +'<div class="nav"><button class="ghost" id="back" '+(state.quiz.idx===0?'style="visibility:hidden"':"")+'>Back</button>'
   +'<button class="btn" id="next" '+(a[step.key]?"":"disabled")+'>'+(state.quiz.idx===steps.length-1?"See my plan":"Next")+'</button></div></div>';
  app().querySelectorAll(".opt").forEach(el=>el.onclick=()=>{a[step.key]=el.dataset.v;save();render();});
  const nx=document.getElementById("next"); nx.onclick=()=>{ if(a[step.key]){state.quiz.idx++;save();render();} };
  const bk=document.getElementById("back"); if(bk) bk.onclick=()=>{state.quiz.idx--;save();render();};
}
function renderResult(){
  const a=state.quiz.answers;
  const adult=a.over40==="yes"&&a.adult==="yes";
  const goal=adult?"muscle":a.goal;
  const picked=qpick(a.gender,goal,parseInt(a.days),a.level,a.split,adult);
  const enriched=mapQuizToEnriched(picked.name,ENRICHED.plans);
  const modules=[]; if(a.cardio&&a.cardio!=="none") modules.push("Cardio "+a.cardio+"/week"); if(a.stretch==="yes") modules.push("Mobility / stretching");
  state._pending={planName:enriched.plan, quizName:picked.name, modules, gender:a.gender, level:a.level, over40:a.over40==="yes", days:parseInt(a.days)};
  app().innerHTML='<div class="card"><div class="bar"><i style="width:100%"></i></div>'
   +'<h2 style="color:var(--good)">Your recommended plan</h2>'
   +'<h1>'+esc(enriched.plan)+'</h1>'
   +'<p class="sub">'+esc(enriched.level||"")+' &middot; '+enriched.daysPerWeek+' days/week &middot; '+esc(enriched.split||"")+' &middot; model '+esc(enriched.progressionModel)+'</p>'
   +'<div class="chips"><span class="chip tag">'+esc((GOALS.find(g=>g[0]===a.goal)||["","goal"])[1])+'</span><span class="chip tag">'+esc(a.level)+'</span>'
   +modules.map(m=>'<span class="chip mod">+ '+esc(m)+'</span>').join("")+'</div>'
   +'<div class="note">We matched on your goal, training days and split, filtered to your level. Next: a few details so we can set your starting weights.</div>'
   +'<div class="nav"><button class="ghost" id="back">Back</button><button class="btn" id="go">Continue to setup</button></div></div>';
  document.getElementById("back").onclick=()=>{state.quiz.idx--;save();render();};
  document.getElementById("go").onclick=()=>{state.screen="onboard";save();render();};
}

/* --------------------------------- ONBOARD ----------------------------------- */
const KNOWN=[["barbell-bench-press","Bench press"],["back-squat","Back squat"],["deadlift","Deadlift"],["barbell-shoulder-press","Overhead press"]];
function renderOnboard(){
  const p=state._pending||{};
  app().innerHTML='<div class="card"><h1>About you</h1><p class="sub">These set your starting loads. If you do not know a lift, leave it blank - the engine seeds a conservative weight from bodyweight, age and sex, and flags it for calibration on your first session.</p>'
   +'<div class="row"><div class="col field"><label>Units</label><select id="units"><option value="kg">Kilograms (kg)</option><option value="lb">Pounds (lb)</option></select></div>'
   +'<div class="col field"><label>Sex</label><select id="sex"><option value="male">Male</option><option value="female">Female</option></select></div></div>'
   +'<div class="row"><div class="col field"><label>Bodyweight (<span class="ulab">kg</span>)</label><input id="bw" type="number" value="80"></div>'
   +'<div class="col field"><label>Age</label><input id="age" type="number" value="30"></div>'
   +'<div class="col field"><label>Experience</label><select id="exp"><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></div></div>'
   +'<h2 style="margin-top:8px">Lifts you already know (optional)</h2>'
   +'<p class="mini" style="margin:-6px 0 10px">Enter a weight and the reps you can do with it - e.g. 80 x 5. We convert it to an estimated 1RM.</p>'
   +KNOWN.map(k=>'<div class="row" style="margin-bottom:8px"><div class="col"><label>'+k[1]+' weight</label><input class="kw" data-slug="'+k[0]+'" type="number" placeholder="-"></div><div class="col"><label>reps</label><input class="kr" data-slug="'+k[0]+'" type="number" placeholder="-"></div></div>').join("")
   +'<div class="nav"><button class="ghost" id="back">Back</button><button class="btn" id="build">Build my program</button></div></div>';
  const u=document.getElementById("units"), sex=document.getElementById("sex"), exp=document.getElementById("exp");
  if(p.gender){ sex.value=p.gender; }
  if(p.level){ exp.value=p.level; }
  if(p.over40){ document.getElementById("age").value=45; }
  const syncU=()=>document.querySelectorAll(".ulab").forEach(e=>e.textContent=u.value);
  u.onchange=syncU; syncU();
  document.getElementById("back").onclick=()=>{state.screen="quiz";state.quiz.idx=visibleSteps().length;save();render();};
  document.getElementById("build").onclick=()=>{
    const units=u.value, toKg=(v)=>units==="lb"? v/LB : v;
    const known=[];
    document.querySelectorAll(".kw").forEach(w=>{
      const slug=w.dataset.slug, rEl=document.querySelector('.kr[data-slug="'+slug+'"]');
      const wv=parseFloat(w.value), rv=parseInt(rEl.value);
      if(wv>0&&rv>=1) known.push({slug, weightKg: toKg(wv), reps: rv});
    });
    const profile=buildProfile({units, bodyweightKg: toKg(parseFloat(document.getElementById("bw").value)||(units==="lb"?176:80)), sex:sex.value, ageYears:parseInt(document.getElementById("age").value)||30, experience:exp.value, knownLifts:known});
    state.profile=profile; state.planName=p.planName; state.modules=p.modules||[]; state.progress={}; state.cursor={week:1,dayIndex:0}; state.session=null;
    state.screen="program"; save(); render();
  };
}

/* --------------------------------- PROGRAM ----------------------------------- */
function dayKey(week,di){ return "w"+week+"d"+di; }
function renderProgram(){
  const pl=plan();
  if(!pl){ state.screen="home"; return render(); }
  if(!state._weeks){ state._weeks=projectProgram(pl, state.profile, PROJECT_WEEKS, OPT); }
  const weeks=state._weeks;
  const wk=state.cursor.week, wkData=weeks[wk-1];
  const coldMsgs=(weeks[0].days.flatMap(d=>d.messages||[]).filter(m=>m.type==="calibration"));
  let html='<div class="card"><h1>'+esc(pl.plan)+'</h1>'
   +'<p class="sub">'+esc(pl.level||"")+' &middot; '+pl.daysPerWeek+' days/week &middot; '+esc(pl.split||"")+' &middot; progression model '+esc(pl.progressionModel)+' &middot; units '+unit()+'</p>'
   +'<div class="chips">'+(state.modules||[]).map(m=>'<span class="chip mod">+ '+esc(m)+'</span>').join("")+(pl.deload&&pl.deload.everyWeeks?'<span class="chip">deload ~every '+pl.deload.everyWeeks+'w</span>':"")+'</div>';
  if(coldMsgs.length) html+='<div class="note warn"><b>Calibration recommended.</b> '+coldMsgs.length+' lift'+(coldMsgs.length>1?"s were":" was")+' seeded from bodyweight/age. Your first logged sets will lock in accurate weights. You can also enter a known lift below.</div>';
  html+='<div class="row"><button class="btn sm" id="startToday">Start Week '+wk+' &middot; '+esc(wkData.days[state.cursor.dayIndex]?wkData.days[state.cursor.dayIndex].day:"Day 1")+'</button>'
   +'<button class="ghost sm" id="recal">Recalibrate a lift</button></div></div>';
  // weeks selector
  html+='<div class="card"><h2>Projected program <span class="mini">(assumes you hit targets - live training adapts it)</span></h2>'
   +'<div class="weeks">'+weeks.map((w,i)=>'<div class="week '+(i+1===wk?"sel":"")+'" data-w="'+(i+1)+'">Week '+(i+1)+'</div>').join("")+'</div>';
  wkData.days.forEach((d,di)=>{
    const key=dayKey(wk,di), done=state.progress[key]&&state.progress[key].done;
    const working=d.sets.filter(s=>!s.isWarmup);
    const open = di===state.cursor.dayIndex;
    html+='<div class="day"><div class="dhead" data-day="'+di+'"><div style="min-width:0"><span class="nm">'+esc(d.day)+'</span> <span class="mini">'+working.length+' working sets'+(done?' &middot; <span class="setdone">done</span>':"")+'</span><div class="preview">'+dayPreview(d)+'</div></div><button class="'+(done?"ghost":"btn")+' sm startday" data-di="'+di+'">'+(done?"Repeat":"Start")+'</button></div>'
     +'<div class="dbody'+(open?"":" hide")+'" id="db'+di+'">'+renderDaySets(d)+'</div></div>';
  });
  html+='</div>';
  app().innerHTML=html;
  app().querySelectorAll(".week").forEach(el=>el.onclick=()=>{state.cursor.week=parseInt(el.dataset.w);state.cursor.dayIndex=0;save();render();});
  app().querySelectorAll(".dhead").forEach(el=>el.onclick=(e)=>{ if(e.target.classList.contains("startday"))return; const b=document.getElementById("db"+el.dataset.day); b.classList.toggle("hide"); });
  app().querySelectorAll(".startday").forEach(el=>el.onclick=()=>startWorkout(wk, parseInt(el.dataset.di)));
  document.getElementById("startToday").onclick=()=>startWorkout(wk, state.cursor.dayIndex);
  document.getElementById("recal").onclick=renderRecal;
}
function renderDaySets(d){
  const byEx={}; const order=[];
  d.sets.forEach(s=>{ if(!byEx[s.slug]){byEx[s.slug]=[];order.push(s.slug);} byEx[s.slug].push(s); });
  return order.map(slug=>{
    const sets=byEx[slug], first=sets[0];
    const work=sets.filter(s=>!s.isWarmup), wu=sets.filter(s=>s.isWarmup);
    let line;
    if(first.loadMode==="duration") line='<span class="pill">'+esc(work[0]?work[0].repsText:first.repsText)+'</span>';
    else if(first.loadMode==="bodyweight") line=work.map(s=>'<span class="pill">BW x '+esc(s.repsText)+'</span>').join(" ");
    else line=work.map(s=>'<span class="pill"><span class="wt">'+disp(s.weightKg)+'</span> x '+esc(s.repsText)+'</span>').join(" ");
    return '<div class="ex"><div class="eh"><span class="en">'+esc(first.name)+'</span><span class="role">'+esc(first.role||"")+'</span></div>'
     +exerciseVideo(slug, true)
     +(wu.length?'<div class="mini">warm-up: '+wu.map(s=>disp(s.weightKg)+'x'+s.reps).join(", ")+'</div>':"")
     +'<div class="setline">'+line+(first.targetRIR!=null?' <span class="mini">RIR '+first.targetRIR+'</span>':"")+' <span class="mini">rest '+(first.restSec||90)+'s</span></div></div>';
  }).join("");
}

function dayPreview(d){
  const byEx={}, order=[];
  d.sets.forEach(s=>{ if(!s.isWarmup){ if(!byEx[s.slug]){byEx[s.slug]=[];order.push(s.slug);} byEx[s.slug].push(s); } });
  return order.slice(0,4).map(slug=>{
    const s=byEx[slug][0];
    const short=s.name.replace(/Barbell |Dumbbell |Machine |Seated |Cable |One Arm /g,"").split(" ").slice(0,2).join(" ");
    let w; if(s.loadMode==="duration") w=esc(s.repsText); else if(s.loadMode==="bodyweight") w="BW"; else w=disp(s.weightKg)+unit();
    return '<span class="pv">'+esc(short)+' <b>'+w+'</b></span>';
  }).join('<span class="dot">&middot;</span>');
}

/* ------------------------------ RECALIBRATE ---------------------------------- */
function renderRecal(){
  app().innerHTML='<div class="card"><h1>Recalibrate a lift</h1><p class="sub">Did a hard set recently? Enter it and we will re-estimate your 1RM and re-derive every weight that depends on it.</p>'
   +'<div class="field"><label>Lift</label><select id="rslug">'+Object.keys(LIB).filter(s=>["barbell-bench-press","back-squat","deadlift","barbell-shoulder-press","bent-over-barbell-row","front-squat","romanian-deadlift"].includes(s)).map(s=>'<option value="'+s+'">'+esc(LIB[s].name)+'</option>').join("")+'</select></div>'
   +'<div class="row"><div class="col field"><label>Weight ('+unit()+')</label><input id="rw" type="number"></div><div class="col field"><label>Reps (near failure)</label><input id="rr" type="number"></div></div>'
   +'<div class="nav"><button class="ghost" id="back">Cancel</button><button class="btn" id="apply">Recalibrate</button></div></div>';
  document.getElementById("back").onclick=()=>{state.screen="program";render();};
  document.getElementById("apply").onclick=()=>{
    const slug=document.getElementById("rslug").value;
    const w=parseFloat(document.getElementById("rw").value), r=parseInt(document.getElementById("rr").value);
    const kg=unit()==="lb"? w/LB : w;
    if(!(kg>0)|| !(r>=1)){ toast("Enter a weight and reps."); return; }
    recalibrateLift(state.profile, slug, kg, r);
    state._weeks=null; save(); toast("Recalibrated "+LIB[slug].name+" - weights updated."); state.screen="program"; render();
  };
}

/* --------------------------------- WORKOUT ----------------------------------- */
function startWorkout(week, dayIndex){
  const pl=plan();
  const rx=getPrescription(pl, dayIndex, state.profile, OPT);
  const byEx={}, order=[];
  rx.sets.forEach(s=>{ if(!byEx[s.slug]){byEx[s.slug]=[];order.push(s.slug);} byEx[s.slug].push(s); });
  const exercises=order.map(slug=>{
    const sets=byEx[slug];
    const ex=findEx(pl,dayIndex,slug);
    return { slug, name:sets[0].name, role:sets[0].role, loadMode:sets[0].loadMode, restSec:sets[0].restSec||90,
      enriched:ex,
      sets: sets.map(s=>({ isWarmup:!!s.isWarmup, weightKg:s.weightKg, reps:s.reps, repsText:s.repsText, targetRIR:s.targetRIR, done:false, actualReps:null, feedback:null })),
      committed:false, change:null };
  });
  state.session={ week, dayIndex, day:rx.day, exercises, messages:rx.messages, deloadDue:rx.deloadDue };
  state.screen="workout"; save(); render();
}
function findEx(pl,di,slug){ for(const e of pl.days[di].exercises) if(e.slug===slug) return e; return {slug, repsMin:5, repsMax:8, loadMode:"rir"}; }

function renderWorkout(){
  const S=state.session; if(!S){state.screen="program";return render();}
  const pl=plan();
  let html='<div class="card"><h2>Week '+S.week+'</h2><h1>'+esc(S.day)+'</h1>';
  if(S.deloadDue) html+='<div class="note warn">Deload is due - consider a lighter week (~60%).</div>';
  const cal=(S.messages||[]).filter(m=>m.type==="calibration");
  if(cal.length) html+='<div class="note">First time on '+cal.length+' lift'+(cal.length>1?"s":"")+': weights are seeded estimates - your logged reps will calibrate them.</div>';
  html+='<p class="mini">Log the reps you actually hit and tap a feedback chip. Too hard / Failed auto-drops the rest of that exercise; Too easy nudges it up. Finishing each lift updates next session\'s weight.</p></div>';
  S.exercises.forEach((ex,ei)=>{
    html+='<div class="card" id="ex'+ei+'"><div class="eh"><h3>'+esc(ex.name)+'</h3><span class="role">'+esc(ex.role||"")+' &middot; '+esc(ex.loadMode)+'</span></div>';
    html+=exerciseVideo(ex.slug);
    html+='<div class="mini hint">'+esc(progressionHint(ex))+'</div>';
    if(ex.loadMode==="duration"){ html+='<div class="setline"><span class="pill">'+esc(ex.sets[0].repsText)+'</span> <span class="mini">no load - just complete it</span></div>'; html+=exFooter(ex,ei); html+='</div>'; return; }
    ex.sets.forEach((s,si)=>{
      const w=ex.loadMode==="bodyweight"?"BW":disp(s.weightKg);
      html+='<div class="setline '+(s.isWarmup?"wu":"")+'">'
       +'<span class="pill"><span class="wt">'+w+'</span>'+(ex.loadMode==="bodyweight"?"":" "+unit())+'</span>'
       +'<span class="mini">'+(s.isWarmup?"warm-up":("set "+(workIndex(ex,si)+1)))+'</span>'
       +'<span class="pill">target '+esc(s.repsText)+'</span>';
      if(!s.isWarmup){
        html+='<input class="repin" id="r'+ei+'_'+si+'" type="number" placeholder="'+(typeof s.reps==="number"?s.reps:"reps")+'" value="'+(s.actualReps!=null?s.actualReps:(typeof s.reps==="number"?s.reps:""))+'">'
         +'<span class="fb" data-ei="'+ei+'" data-si="'+si+'">'
         +fbBtn(ei,si,"tooEasy","Easy",s.feedback)+fbBtn(ei,si,"good","Good",s.feedback)+fbBtn(ei,si,"hard","Hard",s.feedback)+fbBtn(ei,si,"failed","Fail",s.feedback)
         +'</span>';
      }
      html+='<button class="'+(s.done?"good":"ghost")+' sm setdoneb" data-ei="'+ei+'" data-si="'+si+'">'+(s.done?"✓":"done")+'</button>';
      html+='</div>';
    });
    html+=exFooter(ex,ei)+'</div>';
  });
  html+='<div class="card"><div class="nav"><button class="ghost" id="back">Back to program</button><button class="btn" id="finish">Finish workout</button></div></div>';
  app().innerHTML=html;
  // wire
  app().querySelectorAll(".fb button").forEach(b=>b.onclick=()=>setFeedback(parseInt(b.parentNode.dataset.ei),parseInt(b.parentNode.dataset.si),b.dataset.fb));
  app().querySelectorAll(".setdoneb").forEach(b=>b.onclick=()=>toggleDone(parseInt(b.dataset.ei),parseInt(b.dataset.si)));
  app().querySelectorAll(".repin").forEach(inp=>inp.onchange=()=>{ const [ei,si]=inp.id.slice(1).split("_").map(Number); state.session.exercises[ei].sets[si].actualReps=inp.value===""?null:parseInt(inp.value); save(); });
  app().querySelectorAll(".finishex").forEach(b=>b.onclick=()=>finishEx(parseInt(b.dataset.ei)));
  document.getElementById("back").onclick=()=>{state.screen="program";save();render();};
  document.getElementById("finish").onclick=finishWorkout;
}
function exFooter(ex,ei){
  if(ex.committed) return '<div class="note good">'+esc(changeText(ex))+'</div>';
  if(ex.loadMode==="duration") return '<div class="nav" style="margin-top:8px"><span></span><button class="good sm finishex" data-ei="'+ei+'">Mark complete</button></div>';
  const done=ex.sets.filter(s=>!s.isWarmup&&s.done).length, total=ex.sets.filter(s=>!s.isWarmup).length;
  const tp=topProgress(ex); let status;
  if(ex.loadMode==="percent1RM"||ex.loadMode==="repGoal"||ex.loadMode==="pyramid") status='<span class="mini">'+done+'/'+total+' sets done</span>';
  else if(tp.total && tp.atTop>=tp.total) status='<span class="mini upnext">\u25B2 all sets at top ('+tp.top+' reps) - weight goes up next time</span>';
  else status='<span class="mini">'+done+'/'+total+' done &middot; '+tp.atTop+'/'+tp.total+' sets at top ('+tp.top+' reps)</span>';
  return '<div class="nav" style="margin-top:8px">'+status+'<button class="good sm finishex" data-ei="'+ei+'">Finish lift</button></div>';
}
function fbBtn(ei,si,key,label,cur){ return '<button class="'+key.toLowerCase()+(cur===key?" on":"")+'" data-fb="'+key+'">'+label+'</button>'; }
function workIndex(ex,si){ let n=-1; for(let i=0;i<=si;i++) if(!ex.sets[i].isWarmup) n++; return n; }
function progressionHint(ex){
  const e=ex.enriched||{}, m=e.progression||(plan()&&plan().progressionModel);
  if(ex.loadMode==="duration") return "Timed / distance - just complete it.";
  if(ex.loadMode==="bodyweight") return "Bodyweight - add reps each time; the app tracks your best.";
  if(ex.loadMode==="percent1RM") return "Percent of your training max. Push the last (AMRAP) set - it drives next cycle's weights.";
  if(ex.loadMode==="pyramid") return "Ascending pyramid - the heaviest (last) set drives progress. Keep 2-3 reps in reserve.";
  if(ex.loadMode==="repGoal") return "Beat the total rep goal across all sets to earn a weight jump.";
  if(m==="M2"||ex.loadMode==="rir"){ const top=e.repsMax||e.repsMin; return "Add weight once you hit "+top+" reps on ALL sets (double progression). Tap Easy = you hit the top."; }
  if(m==="M1") return "Hit all target reps to add weight next session.";
  return "Hit your targets to progress.";
}
function topProgress(ex){
  const e=ex.enriched||{}, top=e.repsMax||e.repsMin||99;
  const work=ex.sets.filter(s=>!s.isWarmup);
  const atTop=work.filter(s=>s.actualReps!=null && s.actualReps>=top).length;
  return {atTop, total:work.length, top};
}
function changeText(ex){
  const c=ex.change; if(!c) return "Logged.";
  const a=c.action||"", d=c.details||{}, e=ex.enriched||{}, top=e.repsMax||e.repsMin||"";
  const up=/increment|bigJump|smallJump|addWeight|addRep|addSet|TM-bump/.test(a), down=/deload|-10%/i.test(a);
  if(d.toKg!=null) return (up?"\u25B2 ":down?"\u25BC ":"\u2192 ")+ex.name+": next session "+disp(d.toKg)+" "+unit()+(a.indexOf("addRep")>=0?" (added a rep)":a.indexOf("addSet")>=0?" (added a set)":down?" (eased after a stall)":up?" (+weight)":"")+".";
  if(d.tmKg!=null) return (down?"\u25BC ":"\u25B2 ")+ex.name+": training max "+disp(d.tmKg)+" "+unit()+".";
  if(/hold|miss|advanceWave|none|completed/.test(a)){
    let how="hit "+top+" reps on all sets to add weight.";
    if(ex.loadMode==="percent1RM") how="push the AMRAP set next cycle.";
    else if(ex.loadMode==="repGoal") how="beat the total rep goal to add weight.";
    else if(ex.loadMode==="pyramid") how="add reps on the heaviest set.";
    else if(ex.loadMode==="duration"||ex.loadMode==="bodyweight") how="nice work.";
    return "\u2192 "+ex.name+" holds - "+how+(d.e1rmKg!=null?" (est. 1RM ~"+disp(d.e1rmKg)+" "+unit()+")":"");
  }
  if(d.e1rmKg!=null) return ex.name+": est. 1RM ~"+disp(d.e1rmKg)+" "+unit()+" - "+(top?("hit "+top+" reps on all sets to add weight."):"keep progressing.");
  return ex.name+": "+(a||"logged")+".";
}
function setFeedback(ei,si,key){
  const ex=state.session.exercises[ei], s=ex.sets[si], e=ex.enriched||{};
  s.feedback = (s.feedback===key?null:key);
  if(s.feedback){
    const top=e.repsMax||e.repsMin||5, bot=e.repsMin||5;
    const map={ tooEasy: top, good:(typeof s.reps==="number"?s.reps:bot), hard:bot, failed:Math.max(1,bot-2) };
    s.actualReps = map[s.feedback]; s.done = true; // rating reflected as logged reps (transparent)
  }
  // auto-calibration: adjust remaining (not-done) working sets of this exercise
  if(s.feedback && (s.feedback==="failed"||s.feedback==="hard"||s.feedback==="tooEasy") && ex.loadMode!=="bodyweight"){
    const cat=classifyEquipment((LIB[ex.slug]&&LIB[ex.slug].equipment)||[]);
    let changed=false, newW=null;
    for(let j=si+1;j<ex.sets.length;j++){ const t=ex.sets[j]; if(t.isWarmup||t.done) continue; const adj=adjustWeightForFeedback(t.weightKg, s.feedback, cat); if(adj!==t.weightKg){ t.weightKg=adj; changed=true; newW=adj; } }
    if(changed) toast((s.feedback==="tooEasy"?"Nudged up":"Eased off")+" remaining sets to "+disp(newW)+" "+unit()+".");
  }
  save(); renderWorkout();
}
function toggleDone(ei,si){
  const s=state.session.exercises[ei].sets[si];
  s.done=!s.done;
  if(s.done){ const inp=document.getElementById("r"+ei+"_"+si); if(inp&&inp.value!=="") s.actualReps=parseInt(inp.value); if(!s.isWarmup&&s.restSec!==0) toast("Rest "+(state.session.exercises[ei].restSec)+"s"); }
  save(); renderWorkout();
}
function loggedFromExercise(ex){
  return ex.sets.filter(s=>!s.isWarmup && (s.done||s.actualReps!=null)).map(s=>{
    if(s.feedback) return feedbackToLoggedSet(ex.enriched, s, s.feedback, s.actualReps);
    return { weightKg: s.weightKg==null?0:s.weightKg, reps: s.actualReps!=null?s.actualReps:(typeof s.reps==="number"?s.reps:(ex.enriched.repsMin||5)), rir: s.targetRIR==null?2:s.targetRIR };
  });
}
function finishEx(ei){
  const ex=state.session.exercises[ei];
  if(ex.loadMode==="duration"){ ex.committed=true; ex.change={action:"completed",details:{}}; save(); renderWorkout(); return; }
  const logged=loggedFromExercise(ex);
  if(!logged.length){ toast("Log at least one set first (tap done)."); return; }
  const res=finishExercise(plan(), ex.enriched, logged, state.profile, OPT);
  ex.change=res.change; ex.committed=true;
  state._weeks=null; // re-project from new state next time we view the program
  save(); renderWorkout();
}
function finishWorkout(){
  const S=state.session;
  // auto-commit any uncommitted exercises that have logged data
  S.exercises.forEach((ex,ei)=>{ if(!ex.committed){ const logged=ex.loadMode==="duration"?[]:loggedFromExercise(ex); if(ex.loadMode==="duration"){ex.committed=true;} else if(logged.length){ const res=finishExercise(plan(),ex.enriched,logged,state.profile,OPT); ex.change=res.change; ex.committed=true; } } });
  state.progress[dayKey(S.week,S.dayIndex)]={done:true, when:Date.now()};
  // advance cursor
  const pl=plan(); let nd=S.dayIndex+1, nw=S.week;
  if(nd>=pl.days.length){ nd=0; nw=Math.min(PROJECT_WEEKS, S.week+1); if(state.profile) state.profile.weeksSinceDeload=(state.profile.weeksSinceDeload||0)+1; }
  state.cursor={week:nw, dayIndex:nd};
  state._weeks=null; state.session=null; state.screen="program";
  save(); render(); toast("Workout saved - your next sessions just updated.");
}

/* ---------------------------------- render ----------------------------------- */
function render(){
  renderTop();
  switch(state.screen){
    case "quiz": renderQuiz(); break;
    case "onboard": renderOnboard(); break;
    case "program": renderProgram(); break;
    case "workout": renderWorkout(); break;
    default: renderHome();
  }
  window.scrollTo(0,0);
}
render();
