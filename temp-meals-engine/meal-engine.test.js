// Test suite for meal-engine.js — run: node meal-engine.test.js
const MealEngine = require('./meal-engine.js');
const DB = require('./pakistani_food_db.js');
const engine = MealEngine.createEngine(DB);

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; }
  else { fail++; console.log('  FAIL: ' + msg); }
}
function section(s){ console.log('== ' + s); }

// ---------- 1. Targets ----------
section('Targets: 26M 78kg 175cm muscle 4d');
const pM = { userId:'u1', gender:'male', age:26, weightKg:78, heightCm:175, goal:'muscle', trainingDays:4, cardio:'none', activity:'sedentary', mealsPerDay:'3+1' };
const tM = engine.computeTargets(pM);
ok(Math.abs(tM.bmr - 1749) <= 2, 'BMR ~1749, got ' + tM.bmr);
ok(tM.tdee > 2200 && tM.tdee < 2500, 'TDEE sane, got ' + tM.tdee);
ok(tM.kcal > tM.tdee, 'bulk kcal above TDEE');
ok(tM.protein_g >= 135 && tM.protein_g <= 150, 'protein ~140 (1.8g/kg), got ' + tM.protein_g);
ok(tM.kcal - (tM.protein_g*4 + tM.carbs_g*4 + tM.fat_g*9) < 60, 'macros sum to kcal');

section('Targets: 30F 65kg 160cm reduce sedentary');
const pF = { userId:'u2', gender:'female', age:30, weightKg:65, heightCm:160, goal:'reduce', trainingDays:3, activity:'sedentary', mealsPerDay:'3+1', targetWeightKg:58 };
const tF = engine.computeTargets(pF);
ok(tF.kcal >= 1200, 'female floor respected, got ' + tF.kcal);
ok(tF.kcal < tF.tdee, 'cut below TDEE');
ok(tF.expectedWeeklyChangeKg < 0, 'expected weekly loss negative');
ok(tF.etaWeeks > 0, 'ETA computed: ' + tF.etaWeeks + ' weeks');

section('Targets: extreme small female floors');
const tTiny = engine.computeTargets({ gender:'female', age:22, weightKg:45, heightCm:150, goal:'reduce', pace:'aggressive', activity:'sedentary' });
ok(tTiny.kcal >= 1200, 'kcal floor 1200, got ' + tTiny.kcal);

section('Targets: goal vs targetWeight conflict');
const tConf = engine.computeTargets({ gender:'male', age:25, weightKg:70, goal:'muscle', targetWeightKg:63 });
ok(tConf.kcal < tConf.tdee, 'targetWeight below current forces deficit');

// ---------- 2. Day plan: cut ----------
section('Day plan: female cut');
const planF = engine.generateDayPlan(pF, { date:'2026-07-03' });
const fitKcalF = planF.totals.kcal / planF.targets.kcal;
ok(fitKcalF > 0.9 && fitKcalF < 1.1, 'cut day kcal within 10%: ' + planF.totals.kcal + '/' + planF.targets.kcal);
ok(planF.totals.protein_g >= planF.targets.protein_g * 0.85, 'protein >=85%: ' + planF.totals.protein_g + '/' + planF.targets.protein_g);
let friedOrSweet = [];
planF.slots.forEach(s => s.items.forEach(x => { if (x.item.tags.includes('fried') || x.item.tags.includes('sweet')) friedOrSweet.push(x.item.name); }));
ok(friedOrSweet.length === 0, 'no fried/sweet on cut: ' + friedOrSweet.join(','));
ok(planF.slots.length === 4, '3+1 → 4 slots');
planF.slots.forEach(s => ok(s.items.length > 0, 'slot ' + s.name + ' non-empty'));

// ---------- 3. Day plan: bulk ----------
section('Day plan: male bulk');
const planM = engine.generateDayPlan(pM, { date:'2026-07-03' });
const fitKcalM = planM.totals.kcal / planM.targets.kcal;
ok(fitKcalM > 0.9 && fitKcalM < 1.1, 'bulk day kcal within 10%: ' + planM.totals.kcal + '/' + planM.targets.kcal);
ok(planM.totals.protein_g >= planM.targets.protein_g * 0.85, 'protein >=85%: ' + planM.totals.protein_g + '/' + planM.targets.protein_g);

// ---------- 4. Determinism & variety ----------
section('Determinism & variety');
const planM2 = engine.generateDayPlan(pM, { date:'2026-07-03' });
ok(JSON.stringify(planM2.slots.map(s=>s.items.map(x=>[x.item.id,x.portions]))) === JSON.stringify(planM.slots.map(s=>s.items.map(x=>[x.item.id,x.portions]))), 'same user+date → identical plan');
const planM3 = engine.generateDayPlan(pM, { date:'2026-07-04' });
ok(JSON.stringify(planM3.slots.map(s=>s.items.map(x=>x.item.id))) !== JSON.stringify(planM.slots.map(s=>s.items.map(x=>x.item.id))), 'different date → different plan');

// ---------- 5. Dietary exclusions ----------
section('Vegetarian & no-beef');
const pVeg = Object.assign({}, pF, { userId:'u3', dietExclusions:['chicken','beef','mutton','fish'] });
const planVeg = engine.generateDayPlan(pVeg, { date:'2026-07-03' });
let meatFound = [];
planVeg.slots.forEach(s => s.items.forEach(x => { if (['chicken','beef','mutton','fish'].includes(x.item.protein_source)) meatFound.push(x.item.name); }));
ok(meatFound.length === 0, 'veg plan has no meat: ' + meatFound.join(','));
ok(planVeg.totals.protein_g >= planVeg.targets.protein_g * 0.7, 'veg protein >=70%: ' + planVeg.totals.protein_g + '/' + planVeg.targets.protein_g);

const pNoBeef = Object.assign({}, pM, { userId:'u4', dietExclusions:['beef'] });
const planNB = engine.generateDayPlan(pNoBeef, { date:'2026-07-03' });
let beefFound = [];
planNB.slots.forEach(s => s.items.forEach(x => { if (x.item.protein_source==='beef') beefFound.push(x.item.name); }));
ok(beefFound.length === 0, 'no-beef respected');

// ---------- 6. Ramadan ----------
section('Ramadan pattern');
const pRam = Object.assign({}, pM, { userId:'u5', mealsPerDay:'ramadan' });
const planRam = engine.generateDayPlan(pRam, { date:'2026-07-03' });
ok(planRam.slots.length === 3, 'ramadan → 3 slots (iftar, dinner, suhoor)');
ok(planRam.slots[0].name === 'Iftar', 'first slot iftar');
const iftarNames = planRam.slots[0].items.map(x=>x.item.name).join(', ');
ok(planRam.slots[0].items.length > 0, 'iftar non-empty: ' + iftarNames);
const ramFit = planRam.totals.kcal / planRam.targets.kcal;
ok(ramFit > 0.85 && ramFit < 1.15, 'ramadan kcal within 15%: ' + planRam.totals.kcal + '/' + planRam.targets.kcal);

// ---------- 7. Swap ----------
section('Swap');
// find a slot item with role main/complete
let si=-1, ii=-1;
planM.slots.forEach((s,i)=>s.items.forEach((x,j)=>{ if(si<0 && (x.role==='main'||x.role==='complete')) {si=i; ii=j;} }));
ok(si>=0, 'found a main to swap');
const opts = engine.swapOptions(pM, planM, si, ii, 6);
ok(opts.length >= 3, 'swap options >=3, got ' + opts.length);
ok(opts.every(o => o.item.id !== planM.slots[si].items[ii].item.id), 'no self-swap');
ok(opts.every(o => Math.abs(o.deltaKcal) < 250), 'swaps macro-similar (|dKcal|<250)');
const before = planM.slots[si].totals.kcal;
const planSwapped = engine.applySwap(JSON.parse(JSON.stringify(planM)), si, ii, opts[0]);
ok(Math.abs(planSwapped.slots[si].totals.kcal - (before + opts[0].deltaKcal)) < 3, 'applySwap recomputes totals');

// ---------- 8. Logging & summary ----------
section('Logging & day summary');
const log = engine.createDayLog('2026-07-03');
engine.logPlanned(log, planM, 0);                       // full breakfast
engine.logFood(log, { itemId: 25, portions: 1 });        // something from DB
engine.logFood(log, { name:'Ammi ka salan', kcal:350, protein_g:20, carbs_g:12, fat_g:24 }); // custom
const summary = engine.daySummary(tM, log);
const manual = log.entries.reduce((a,e)=>a+e.macros.kcal,0);
ok(summary.kcal.consumed === Math.round(manual), 'consumed kcal adds up');
ok(summary.kcal.remaining === summary.kcal.target - summary.kcal.consumed, 'remaining = target - consumed');
ok(summary.protein.pct >= 0, 'pct computed');
const entryId = log.entries[log.entries.length-1].id;
engine.removeLogEntry(log, entryId);
ok(log.entries.every(e=>e.id!==entryId), 'entry removed');

// grams-based logging
const eG = engine.logFood(log, { itemId: 1, grams: 80 });  // 2 rotis by weight
ok(Math.abs(eG.portions - 2) < 0.01, 'grams→portions conversion (80g roti = 2)');

// ---------- 9. Suggest for remaining ----------
section('Suggest for remaining');
const sr = engine.suggestForRemaining(pM, tM, log, 6);
ok(sr.suggestions.length > 0, 'suggestions non-empty');
ok(sr.suggestions.every(s => s.macros.kcal <= sr.remaining.kcal * 1.15 + 1), 'each fits remaining kcal');
// near-full day → no suggestions
const logFull = engine.createDayLog('2026-07-03');
engine.logFood(logFull, { name:'big day', kcal: tM.kcal - 30, protein_g: tM.protein_g, carbs_g: 100, fat_g: 40 });
const sr2 = engine.suggestForRemaining(pM, tM, logFull, 6);
ok(sr2.suggestions.length === 0, 'no suggestions when day nearly full');

// ---------- 10. Adaptive adjustment ----------
section('Adaptive weigh-in adjustment');
const wSlow = [
  {date:'2026-06-01',weightKg:80},{date:'2026-06-05',weightKg:80.1},
  {date:'2026-06-10',weightKg:79.9},{date:'2026-06-15',weightKg:80.0},
];
const adjSlow = engine.adjustFromWeighIns(Object.assign({},pF,{weightKg:80}), wSlow, null);
ok(adjSlow.adjusted === true && adjSlow.deltaKcal < 0, 'cut stalling → reduce kcal: ' + adjSlow.reason);
const wFew = [{date:'2026-06-01',weightKg:80},{date:'2026-06-03',weightKg:79.8}];
const adjFew = engine.adjustFromWeighIns(pF, wFew, null);
ok(adjFew.adjusted === false, 'insufficient data → no adjust');
const wGood = [
  {date:'2026-06-01',weightKg:80},{date:'2026-06-05',weightKg:79.6},
  {date:'2026-06-10',weightKg:79.2},{date:'2026-06-15',weightKg:78.9},
];
const adjGood = engine.adjustFromWeighIns(Object.assign({},pF,{weightKg:79}), wGood, null);
ok(adjGood.adjusted === false || Math.abs(adjGood.deltaKcal) <= 150, 'on-track cut → small/no change: ' + adjGood.reason);

// ---------- 11. Search ----------
section('Search');
ok(engine.searchFoods('daal').length >= 4, 'daal finds daals');
ok(engine.searchFoods('dal')[0].name.toLowerCase().includes('daal'), 'dal → daal');
ok(engine.searchFoods('anda').some(i=>i.name.includes('Anda')||i.name.includes('Egg')), 'anda → eggs');
ok(engine.searchFoods('biryani')[0].name.includes('Biryani'), 'biryani exact');
ok(engine.searchFoods('murgh').some(i=>i.protein_source==='chicken'), 'murgh → chicken');
ok(engine.searchFoods('xyzzy').length === 0, 'gibberish → empty');

// ---------- 12. Week plan ----------
section('Week plan');
const week = engine.generateWeekPlan(pM, { startDate:'2026-07-03' });
ok(week.days.length === 7, '7 days');
const d0 = week.days[0].slots.map(s=>s.items.map(x=>x.item.id).join(',')).join('|');
const d1 = week.days[1].slots.map(s=>s.items.map(x=>x.item.id).join(',')).join('|');
ok(d0 !== d1, 'consecutive days differ');
let lunchMains = week.days.map(d => { const l=d.slots.find(s=>s.mealTime==='lunch'); const m=l&&l.items.find(x=>x.role==='main'||x.role==='complete'); return m?m.item.id:null; });
const uniqueLunchMains = new Set(lunchMains.filter(x=>x!=null));
ok(uniqueLunchMains.size >= 4, 'lunch mains vary across week (' + uniqueLunchMains.size + ' unique)');

// ---------- 13. All meals-per-day patterns generate ----------
section('All patterns');
['3','3+1','3+2','2','ramadan'].forEach(mp => {
  const pl = engine.generateDayPlan(Object.assign({},pM,{mealsPerDay:mp}), { date:'2026-07-03' });
  const fit = pl.totals.kcal / pl.targets.kcal;
  ok(fit > 0.85 && fit < 1.15, mp + ' kcal within 15%: ' + pl.totals.kcal + '/' + pl.targets.kcal);
});

// ---------- Robustness sweep: 200 random profiles ----------
section('Robustness sweep (200 random profiles)');
const genders=['male','female'], goals=['muscle','lean','stronger','reduce','fitness','powerlifting'],
      acts=['sedentary','light','active'], mps=['3','3+1','3+2','2','ramadan'],
      excls=[[],['beef'],['beef','mutton'],['chicken','beef','mutton','fish'],['dairy']];
let worstKcal=1, worstP=1, failures=0;
for (let i=0;i<200;i++){
  const prof={ userId:'sweep'+i, gender:genders[i%2], age:16+(i*7)%60, weightKg:40+(i*13)%100,
    heightCm:145+(i*11)%50, goal:goals[i%6], trainingDays:2+(i%5), activity:acts[i%3],
    mealsPerDay:mps[i%5], dietExclusions:excls[i%5], pace:['relaxed','standard','aggressive'][i%3] };
  try {
    const t=engine.computeTargets(prof);
    const pl=engine.generateDayPlan(prof,{date:'2026-07-0'+(1+i%9)});
    const fk=pl.totals.kcal/t.kcal, fp=pl.totals.protein_g/t.protein_g;
    if (fk<worstKcal) worstKcal=fk;
    if (fp<worstP) worstP=fp;
    if (fk<0.82||fk>1.18) { failures++; if(failures<4) console.log('  kcal off: '+JSON.stringify(prof.gender+'/'+prof.goal+'/'+prof.mealsPerDay+'/'+prof.weightKg+'kg')+' → '+pl.totals.kcal+'/'+t.kcal); }
  } catch(e){ failures++; console.log('  THROW: '+e.message+' @ '+JSON.stringify(prof)); }
}
ok(failures===0, failures+' sweep failures; worst kcal fit '+worstKcal.toFixed(2)+', worst protein fit '+worstP.toFixed(2));
console.log('  worst kcal fit: '+worstKcal.toFixed(3)+'  worst protein fit: '+worstP.toFixed(3));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
