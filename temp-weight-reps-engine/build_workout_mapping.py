import itertools
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side

# ---------------- PLAN LIBRARY ----------------
# user goals: muscle, lean, stronger, reduce, fitness, powerlifting
PLANS = [
 dict(name="M&S Full Body Workout Routine", url="https://www.muscleandstrength.com/workouts/muscle-strength-full-body-workout-routine",
      goals={'muscle','fitness','stronger'}, days={3,2}, levels={'beginner','intermediate'}, splits={'Full Body'}, gender='any', cardio=False, rank=2),
 dict(name="Jason Blaha ICF 5x5 (Novice)", url="https://www.muscleandstrength.com/workouts/jason-blaha-ice-cream-fitness-5x5-novice-workout",
      goals={'stronger','muscle','powerlifting'}, days={3,2}, levels={'beginner'}, splits={'Full Body'}, gender='any', cardio=False, rank=3),
 dict(name="Bill Starr 5x5 (Intermediate)", url="https://www.muscleandstrength.com/workouts/bill-starr-5x5-linear-version-intermediate-lifters.html",
      goals={'stronger','muscle','powerlifting'}, days={3}, levels={'intermediate','advanced'}, splits={'Full Body'}, gender='any', cardio=False, rank=4),
 dict(name="PHUL (Power Hypertrophy Upper Lower)", url="https://www.muscleandstrength.com/workouts/phul-workout",
      goals={'muscle','stronger'}, days={4}, levels={'intermediate'}, splits={'Upper/Lower'}, gender='any', cardio=False, rank=1),
 dict(name="SHUL (Strength Hypertrophy Upper Lower)", url="https://www.muscleandstrength.com/workouts/shul-workout",
      goals={'muscle','stronger'}, days={4}, levels={'advanced'}, splits={'Upper/Lower'}, gender='any', cardio=False, rank=6),
 dict(name="3 Day PPL for Beginners", url="https://www.muscleandstrength.com/workouts/3-day-PPL-workout-for-beginners",
      goals={'muscle','fitness'}, days={3}, levels={'beginner'}, splits={'Push/Pull/Legs'}, gender='any', cardio=False, rank=5),
 dict(name="5 Day Push/Pull/Legs Cycle", url="https://www.muscleandstrength.com/workouts/5-day-push-pull-legs-workout-program-cycle",
      goals={'muscle'}, days={5}, levels={'intermediate'}, splits={'Push/Pull/Legs'}, gender='any', cardio=False, rank=7),
 dict(name="6 Day PPL Powerbuilding", url="https://www.muscleandstrength.com/workouts/6-day-powerbuilding-split-meal-plan",
      goals={'muscle','stronger'}, days={6}, levels={'intermediate','advanced'}, splits={'Push/Pull/Legs'}, gender='any', cardio=False, rank=8),
 dict(name="Jim Wendler 5/3/1", url="https://www.muscleandstrength.com/workouts/hardcore-look-at-jim-wendlers-5-3-1-powerlifting-system.html",
      goals={'powerlifting','stronger'}, days={4,3}, levels={'intermediate','advanced'}, splits={'5/3/1','Upper/Lower','Full Body'}, gender='any', cardio=False, rank=9),
 dict(name="8 Week Fat Loss for Beginners", url="https://www.muscleandstrength.com/workouts/beginner-fat-loss-workout",
      goals={'lean','reduce','fitness'}, days={4,3,2}, levels={'beginner'}, splits={'Upper/Lower'}, gender='any', cardio=True, rank=10),
 dict(name="12 Week Fat Destroyer", url="https://www.muscleandstrength.com/workouts/12-week-fat-destroyer",
      goals={'lean','reduce'}, days={4,5}, levels={'intermediate'}, splits={'Upper/Lower','Push/Pull/Legs'}, gender='any', cardio=True, rank=11),
 dict(name="Fat Loss Inferno (5 Day)", url="https://www.muscleandstrength.com/workouts/fat-loss-inferno-5-day-workout",
      goals={'lean','reduce'}, days={5,6}, levels={'intermediate','advanced'}, splits={'Body-part'}, gender='any', cardio=True, rank=12),
 dict(name="Whole Body Conditioning (Women)", url="https://www.muscleandstrength.com/workouts/conditioning-workout-for-women.html",
      goals={'fitness','lean','reduce'}, days={3,4}, levels={'beginner','intermediate'}, splits={'Full Body'}, gender='female', cardio=True, rank=13),
 dict(name="12 Week PPL for Women", url="https://www.muscleandstrength.com/workouts/12-week-push-pull-legs-for-women",
      goals={'muscle','lean','stronger'}, days={6}, levels={'intermediate'}, splits={'Push/Pull/Legs'}, gender='female', cardio=False, rank=14),
 dict(name="8 Week Muscle Building Program for Adults 40+", url="https://www.muscleandstrength.com/content/8-week-muscle-building-program-adults-40",
      goals={'muscle','fitness','stronger'}, days={3,4}, levels={'beginner','intermediate','advanced'}, splits={'Full Body','Upper/Lower'}, gender='any', cardio=False, rank=20, adult=True),
 dict(name="10 Week Lean & Strong for Women 40+", url="https://www.muscleandstrength.com/workouts/women-over-40",
      goals={'muscle','lean','fitness','reduce','stronger'}, days={4,3}, levels={'beginner','intermediate','advanced'}, splits={'Full Body','Upper/Lower'}, gender='female', cardio=True, rank=21, adult=True),
]
for p in PLANS:
    p.setdefault('adult', False)

GOAL_LABEL = {'muscle':'Build muscle','lean':'Get lean','stronger':'Get stronger',
              'reduce':'Reduce bodyweight','fitness':'Improve fitness','powerlifting':'Practise powerlifting'}

def score(plan, gender, goal, days, level, split):
    if goal not in plan['goals']:
        return -1
    if plan['gender'] == 'female' and gender != 'female':
        return -1
    s = 0
    s += 40 if days in plan['days'] else max(0, 20 - 5*min(abs(days-d) for d in plan['days']))
    if split != 'No preference':
        s += 25 if split in plan['splits'] else 0
    else:
        s += 8
    s += 20 if level in plan['levels'] else 0
    if plan['gender'] == gender:
        s += 6
    s += max(0, 10 - plan['rank'])
    return s

def pick(gender, goal, days, level, split, adult):
    pool = [p for p in PLANS if p['adult'] == adult]
    scored = sorted(((score(p,gender,goal,days,level,split), p['rank'], p) for p in pool
                     if score(p,gender,goal,days,level,split) >= 0),
                    key=lambda t:(-t[0], t[1]))
    if not scored:
        return PLANS[0]
    return scored[0][2]

# ---------------- ENUMERATE COMBINATIONS ----------------
genders=['male','female']; goals=list(GOAL_LABEL); days_opts=[2,3,4,5,6]
levels=['beginner','intermediate','advanced']
splits=['Full Body','Upper/Lower','Push/Pull/Legs','No preference']

rows=[]; idx=0
for gender in genders:
    for over40, adult_opt in [('No',[None]), ('Yes',['decline','accept'])]:
        for adult_choice in adult_opt:
            if adult_choice=='accept':
                for days in days_opts:
                    for level in levels:
                        for split in splits:
                            idx+=1
                            plan=pick(gender,'muscle',days,level,split,adult=True)
                            rows.append([idx,gender,over40,'Yes (adult program)','— (skipped)',days,level,split,plan['name'],plan['url'],'Yes' if plan['cardio'] else 'optional add-on'])
            else:
                adult_label = 'No (standard program)' if over40=='Yes' else 'N/A'
                for goal in goals:
                    for days in days_opts:
                        for level in levels:
                            for split in splits:
                                idx+=1
                                plan=pick(gender,goal,days,level,split,adult=False)
                                rows.append([idx,gender,over40,adult_label,GOAL_LABEL[goal],days,level,split,plan['name'],plan['url'],'Yes' if plan['cardio'] else 'optional add-on'])

# ---------------- WRITE WORKBOOK ----------------
wb=Workbook()
HDR=Font(bold=True,color='FFFFFF',name='Arial',size=11); HFILL=PatternFill('solid',start_color='2F5496')
BASE=Font(name='Arial',size=10); ALT=PatternFill('solid',start_color='F2F5FB')
thin=Side(style='thin',color='D9D9D9'); BORDER=Border(left=thin,right=thin,top=thin,bottom=thin)
wrap=Alignment(vertical='top',wrap_text=True); center=Alignment(horizontal='center',vertical='top')

def style_header(ws,ncol):
    for c in range(1,ncol+1):
        cell=ws.cell(1,c); cell.font=HDR; cell.fill=HFILL; cell.alignment=Alignment(vertical='center',wrap_text=True); cell.border=BORDER
    ws.row_dimensions[1].height=30; ws.freeze_panes='A2'

ws=wb.active; ws.title='1. Questions'
q=[["#","Question","Options","Logic / Notes"],
 [1,"What's your gender?","Male / Female","Soft filter. Women-only plans are offered to women; most plans serve both."],
 [2,"Are you 40 or older?","Yes / No","If No -> skip Q3. The site has dedicated 40+ programming."],
 [3,"(If 40+) Want a program designed for 40+?","Yes / No","If Yes -> skip Q4 (goal); routed to a 40+ plan. If No -> continue as standard."],
 [4,"What's your main goal?","1 Build muscle, 2 Get lean, 3 Get stronger, 4 Reduce bodyweight, 5 Improve fitness, 6 Practise powerlifting","Skipped when Q3 = Yes. This is the strongest matching filter."],
 [5,"How many days per week will you train?","2 / 3 / 4 / 5 / 6","Strong filter. Constrains which split is realistic (see Q7)."],
 [6,"Training experience?","Beginner / Intermediate / Advanced","Filters plan difficulty."],
 [7,"Preferred split?","Full Body / Upper-Lower / Push-Pull-Legs / No preference","Soft filter. If it conflicts with days/level it is relaxed first."],
 ["8a","Add cardio? (TOGGLE, not a plan filter)","No / 2x week / 3x week","Append as a module. Several fat-loss plans already include cardio."],
 ["8b","Add a stretching / mobility routine? (TOGGLE)","No / Yes","Append as a module. Does not change the chosen plan."]]
for r in q: ws.append(r)
style_header(ws,4)
ws.column_dimensions['A'].width=5; ws.column_dimensions['B'].width=42; ws.column_dimensions['C'].width=55; ws.column_dimensions['D'].width=55
for r in range(2,ws.max_row+1):
    for c in range(1,5):
        cell=ws.cell(r,c); cell.font=BASE; cell.alignment=wrap; cell.border=BORDER
        if r%2==0: cell.fill=ALT

ws2=wb.create_sheet('2. Plan Library')
ws2.append(["#","Plan (to download)","Goals served","Best days/wk","Levels","Split","Gender","Cardio included?","40+ program?","URL"])
for i,p in enumerate(sorted(PLANS,key=lambda x:x['rank']),1):
    ws2.append([i,p['name'],", ".join(sorted(GOAL_LABEL[g] for g in p['goals'])),
                ", ".join(str(d) for d in sorted(p['days'])),", ".join(sorted(p['levels'])),
                ", ".join(sorted(p['splits'])),p['gender'],"Yes" if p['cardio'] else "No",
                "Yes" if p['adult'] else "No",p['url']])
style_header(ws2,10)
widths=[5,42,34,12,28,26,9,15,11,70]
for i,w in enumerate(widths,1): ws2.column_dimensions[chr(64+i)].width=w
for r in range(2,ws2.max_row+1):
    for c in range(1,11):
        cell=ws2.cell(r,c); cell.font=BASE; cell.alignment=wrap; cell.border=BORDER
        if r%2==0: cell.fill=ALT

ws3=wb.create_sheet('3. Decision Logic')
logic=[["Step","Rule"],
 [0,"If 40+ AND user opts into adult program: route by gender -> Women 40+ plan (female) or Adults 40+ plan (others). Goal/split/days are advisory only."],
 [1,"GOAL is a hard filter. Build muscle/Get stronger/Powerlifting -> strength & build plans; Get lean/Reduce bodyweight -> fat-loss plans; Improve fitness -> conditioning/full-body plans."],
 [2,"DAYS/WEEK: prefer a plan whose target days match exactly (+40). Otherwise score by closeness; nearest day count wins."],
 [3,"SPLIT: if the user has a preference and it matches, +25. 'No preference' takes neutral credit so it never blocks a match."],
 [4,"EXPERIENCE: matching level +20 (keeps beginners off advanced plans)."],
 [5,"GENDER: women-only plans are excluded for men; a gender match gives a small bonus, never blocks."],
 [6,"TIE-BREAK: more popular plan (lower rank number) wins."],
 [7,"FALLBACK: if a combination has no exact match (e.g. 2 days + PPL), the split is relaxed first, then days snap to the nearest available -- so every combination always resolves to a real plan."],
 ["","CARDIO & STRETCHING are NOT in the matching -- they are appended as modules after the plan is chosen, so they don't multiply the plan set."]]
for r in logic: ws3.append(r)
style_header(ws3,2)
ws3.column_dimensions['A'].width=7; ws3.column_dimensions['B'].width=115
for r in range(2,ws3.max_row+1):
    for c in range(1,3):
        cell=ws3.cell(r,c); cell.font=BASE; cell.alignment=wrap; cell.border=BORDER
        if r%2==0: cell.fill=ALT

ws4=wb.create_sheet('4. Combination Map')
ws4.append(["Combo #","Gender","40+?","Adult program?","Goal","Days/wk","Experience","Preferred split","-> Mapped plan","Plan URL","Cardio in plan?"])
for row in rows: ws4.append(row)
style_header(ws4,11)
widths4=[8,9,7,20,20,8,13,16,40,68,16]
for i,w in enumerate(widths4,1): ws4.column_dimensions[chr(64+i)].width=w
for r in range(2,ws4.max_row+1):
    for c in range(1,12):
        cell=ws4.cell(r,c); cell.font=BASE; cell.border=BORDER
        cell.alignment=center if c in (1,3,6) else wrap
        if r%2==0: cell.fill=ALT

ws5=wb.create_sheet('5. Coverage')
from collections import Counter
cnt=Counter(r[8] for r in rows)
ws5.append(["Plan","# of combinations routed here"])
for name,n in sorted(cnt.items(),key=lambda x:-x[1]): ws5.append([name,n])
ws5.append(["TOTAL COMBINATIONS",len(rows)])
style_header(ws5,2)
ws5.column_dimensions['A'].width=45; ws5.column_dimensions['B'].width=32
for r in range(2,ws5.max_row+1):
    for c in range(1,3):
        cell=ws5.cell(r,c); cell.font=BASE; cell.border=BORDER
        cell.alignment=center if c==2 else wrap
        if r%2==0: cell.fill=ALT
ws5.cell(ws5.max_row,1).font=Font(name='Arial',size=10,bold=True)
ws5.cell(ws5.max_row,2).font=Font(name='Arial',size=10,bold=True)

wb.save('workout_plan_mapping.xlsx')
print("rows:",len(rows),"distinct plans used:",len(cnt))
