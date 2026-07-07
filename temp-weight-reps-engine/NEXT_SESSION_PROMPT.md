@excercises.json 

## Task

I'm building a combined workout dataset. I'll attach a JSON file I already have. Do **ONE** plan this session: scrape its exercises from Muscle & Strength, enrich each with Fitbod data, and **append it to the attached JSON** (do not start a new file). Save the result to the same folder.

**TARGET PLAN :**
- Name: `10 Week Lean & Strong Women 40+`
- URL: `https://www.muscleandstrength.com/workouts/women-over-40`

Remaining plans to choose from (do one per session):
PHUL ✅ done · M&S Full Body Routine ✅ done · ICF 5x5 (Novice) ✅ done · Bill Starr 5x5 ✅ done· 3 Day PPL for Beginners ✅ done · SHUL ✅ done · 5 Day PPL Cycle ✅ done · 6 Day PPL Powerbuilding ✅ done · Jim Wendler 5/3/1 ✅ done · 8 Week Fat Loss for Beginners ✅ done· 12 Week Fat Destroyer ✅ done · Fat Loss Inferno (5 Day) ✅ done · Whole Body Conditioning (Women) ✅ done  · 12 Week PPL for Women ✅ done · 8 Week Muscle Building 40+ ✅ done  · 10 Week Lean & Strong Women 40+

## Output schema (multi-plan container)

Append:

```json
{
  "plans": [
    {
      "plan": "PHUL — Power Hypertrophy Upper Lower",
      "level": "...", "daysPerWeek": 4, "split": "...", "goals": ["..."],
      "planSource": "<M&S url>",
      "days": [
        { "day": "Day 1 — ...",
          "exercises": [
            { "name": "Barbell Bench Press", "slug": "barbell-bench-press",
              "sets": "3-4", "reps": "3-5",
              "alternates": ["dumbbell-bench-press", "smith-machine-bench-press", "hammerstrength-chest-press"] }
          ]
        }
      ]
    }
  ],
  "exerciseDataSource": "Fitbod (https://fitbod.me/exercises)",
  "exerciseLibrary": {
    "barbell-bench-press": {
      "name": "Barbell Bench Press",
      "fitbodUrl": "https://fitbod.me/exercises/barbell-bench-press",
      "primaryMuscles": ["Chest"], "secondaryMuscles": ["Triceps","Shoulders"],
      "equipment": ["Barbell","Flat Bench"],
      "instructions": ["step 1", "step 2", "..."]
    }
  }
}
```

Rules for appending:
- Add the new plan object to `plans`.
- The `exerciseLibrary` is **shared across all plans**. Only add entries for slugs not already present (heavy overlap is expected — reuse existing entries, don't duplicate or overwrite).
- Reference every exercise and alternate **by slug**; alternates are leaf entries (no nested sub-alternates).

## Approach that worked (use this exactly — it's the efficient path)

1. **Get the plan's exercise list from Muscle & Strength** with `mcp__workspace__web_fetch` on the plan URL. The page returns each day's table of exercise names + sets + reps as plain text. Build the day/exercise list from that.

2. **Fitbod data needs a real browser.** Fitbod exercise pages are JavaScript-rendered — `web_fetch` returns the instructions but the muscles/equipment come back **empty**. So use the **Claude in Chrome extension**: `navigate` to each exercise page then run a `javascript_tool` DOM extractor. Do NOT use bash/python/curl to fetch (blocked), and do NOT rely on same-origin `fetch()` or iframes inside the page (both time out).

3. **Batch with `browser_batch`**: put ~6–8 `navigate` + `javascript_tool` pairs in a single call (same tabId). Each extractor **polls** until the data renders (loop up to 30× with 200ms waits) or a 404 ("Page Not Found") is detected.

4. **Two extractors:**
   - **Base exercises** → full extractor: returns `primaryMuscles`, `secondaryMuscles`, `equipment`, and the page's **variations** list (the top 3 variations become that exercise's `alternates`).
   - **Alternate exercises** → slim extractor: returns just `primaryMuscles`, `secondaryMuscles`, `equipment` (faster, smaller output).
   - For **instructions**, write plain factual movements closely aligned to the Fitbod page. **Do not paste Fitbod's exact instruction prose** — author the steps in plain wording.

5. **Equipment filter:** drop rank tokens like `"5th"` (regex `/^\d+(st|nd|rd|th)$/`) and anything containing `mSCORE`/`SWAPPED`.

6. **Slug discovery.** Guess the Fitbod slug (lowercase, hyphenated). If the extractor reports `h1: "Page Not Found"`, get the correct slug from Fitbod's **muscle-group index pages** (e.g. `https://fitbod.me/exercises/chest`, `/back`, `/quads`, `/hamstrings`, `/calves`, `/shoulders`, `/biceps`, `/triceps`) — they list every exercise's slug server-side. Known gotchas:
   - Squat → `back-squat`  · Bent Over Row → `bent-over-barbell-row`  · Overhead Press → `barbell-shoulder-press`
   - Leg Curl → `seated-leg-curl` / `lying-hamstrings-curl`  · Standing Calf Raise (generic) → `calf-raise`
   - Cable Tricep Extension → `cable-tricep-pushdown`  · Seated Calf Raise (machine) → `seated-machine-calf-press`
   - Romanian DL → `romanian-deadlift` / `dumbbell-romanian-deadlift`  · Incline DB Curl → `incline-dumbbell-curl`

7. **Reuse the library.** Before fetching an exercise, check if its slug is already in the attached `exerciseLibrary` — if so, skip the fetch entirely and just reference it. This is where most of the time savings come from across plans.

8. **Verify** at the end: confirm the JSON parses and that every `slug` + `alternates` reference in the new plan's days resolves to an `exerciseLibrary` entry. (Note: the sandbox VM may be unavailable; if so, verify references manually.)

## The DOM extractor (paste into `javascript_tool`)

Full extractor (base exercises — includes variations):

```js
await (async()=>{const M=new Set(['Chest','Triceps','Shoulders','Biceps','Back','Quads','Glutes','Hamstrings','Calves','Abs','Trapezius','Forearms','Adductors','Abductors','Lower Back','Obliques','Neck']);const rank=t=>/^\d+(st|nd|rd|th)$/.test(t);const cm=l=>{const all=[...document.querySelectorAll('*')];const n=all.find(e=>e.children.length===0&&e.textContent.trim()===l);if(!n)return[];for(let lv=1;lv<=3;lv++){let p=n;for(let i=0;i<lv;i++){if(p.parentElement)p=p.parentElement;}const lk=[...p.querySelectorAll('a')].map(a=>a.textContent.trim()).filter(t=>M.has(t));const tx=p.textContent;if(lk.length&&!(tx.includes('Primary Muscles')&&tx.includes('Secondary Muscles')))return[...new Set(lk)];}return[];};const geteq=()=>{const all=[...document.querySelectorAll('*')];const e=all.find(x=>x.children.length===0&&x.textContent.trim()==='Equipment Required');if(!e)return[];let p=e;for(let i=0;i<3;i++){if(p.parentElement)p=p.parentElement;}return[...new Set([...p.querySelectorAll('a[href*="/exercises/"]')].map(a=>a.textContent.trim()).filter(t=>!M.has(t)&&!rank(t)&&!/mSCORE|SWAPPED/.test(t)))];};const s2n=s=>s.split('-').map(w=>w[0].toUpperCase()+w.slice(1)).join(' ');const getvr=()=>{const vr=[];document.querySelectorAll('a[href*="/exercises/"]').forEach(a=>{const t=a.textContent.trim();const h=a.getAttribute('href');if(/mSCORE|SWAPPED/.test(t)){const sl=h.split('/exercises/')[1];if(sl&&!sl.includes('/')&&!vr.find(v=>v.slug===sl))vr.push({slug:sl,name:s2n(sl)});}});return vr.slice(0,6);};const ins=()=>{const ol=document.querySelector('ol');return ol?[...ol.querySelectorAll('li')].map(li=>li.textContent.trim()):[];};for(let i=0;i<30;i++){const h1=document.querySelector('h1');const p=cm('Primary Muscles');if(p.length||(h1&&/not found|404/i.test(h1.textContent)))return JSON.stringify({slug:location.pathname.split('/exercises/')[1],h1:h1?h1.textContent.trim():null,p:p,s:cm('Secondary Muscles'),e:geteq(),vr:getvr(),fitbodInstructions:ins()});await new Promise(x=>setTimeout(x,200));}return JSON.stringify({slug:location.pathname.split('/exercises/')[1],p:cm('Primary Muscles'),s:cm('Secondary Muscles'),e:geteq(),vr:getvr(),fitbodInstructions:ins()});})()
```

Slim extractor (alternates — muscles + equipment only): same as above but return only `{slug,h1,p,s,e}` (drop `vr` and `fitbodInstructions`). "DO NOT USE slim extractor".

(`fitbodInstructions` is captured only to confirm the page loaded / sanity-check the movement — author your own plain-worded steps for the file.)

*Important:* 1. The alternates should exactly match the best top 3 variations listed on the Fitbod. 2. Use cursor browser since you are cursor agent.