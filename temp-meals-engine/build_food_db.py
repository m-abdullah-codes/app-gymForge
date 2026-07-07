import json, csv
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter

# (name, category, meal_times, serving, serving_g, kcal, protein, carbs, fat, extra_tags)
B="breakfast"; L="lunch"; D="dinner"; S="snack"
ITEMS = [
# --- Breads ---
("Roti / Chapati (ghar ki, medium)","Bread",[B,L,D],"1 roti",40,120,4,24,1,["staple"]),
("Tandoori Roti","Bread",[L,D],"1 roti",90,255,8,48,3,["staple"]),
("Whole-wheat / Bran Roti","Bread",[B,L,D],"1 roti",40,110,4,22,1,["staple","healthy"]),
("Naan (plain)","Bread",[L,D],"1 naan",120,320,10,56,6,["staple"]),
("Roghni Naan","Bread",[L,D],"1 naan",130,380,10,58,12,[]),
("Paratha (plain, ghee)","Bread",[B],"1 paratha",100,330,6,38,17,["fried"]),
("Aloo Paratha","Bread",[B],"1 paratha",140,350,7,50,13,["fried"]),
("Anda Paratha","Bread",[B],"1 paratha",160,420,14,40,22,["fried"]),
("Puri","Bread",[B],"1 puri",40,140,2,15,8,["fried"]),
("Kulcha","Bread",[B,L],"1 kulcha",100,270,8,50,4,[]),
("Double Roti (white bread)","Bread",[B,S],"1 slice",25,70,2,13,1,[]),
("Brown Bread","Bread",[B,S],"1 slice",25,70,3,12,1,["healthy"]),
# --- Rice ---
("White Rice (boiled)","Rice",[L,D],"1 cup",160,205,4,45,1,["staple"]),
("Brown Rice (boiled)","Rice",[L,D],"1 cup",160,215,5,45,2,["staple","healthy"]),
("Chicken Biryani","Rice",[L,D],"1 plate",350,450,24,52,16,[]),
("Beef Biryani","Rice",[L,D],"1 plate",350,480,25,50,19,[]),
("Chicken Pulao","Rice",[L,D],"1 plate",300,400,22,48,13,[]),
("Mutton Pulao","Rice",[L,D],"1 plate",320,470,24,48,19,[]),
("Daal Chawal","Rice",[L,D],"1 plate",350,380,13,62,8,["veg"]),
("Khichdi","Rice",[L,D],"1 plate",300,300,10,50,6,["veg"]),
("Egg Fried Rice","Rice",[L,D],"1 plate",300,420,14,55,15,[]),
("Zarda (sweet rice)","Rice",[S],"1 katori",150,320,4,55,9,["sweet"]),
# --- Curries / Salan ---
("Chicken Karahi","Salan",[L,D],"1 serving (2 pcs + gravy)",250,380,30,8,25,[]),
("Mutton Karahi","Salan",[L,D],"1 serving",250,450,28,7,34,[]),
("Chicken Korma","Salan",[L,D],"1 katori",250,400,26,10,28,[]),
("Chicken Handi (boneless)","Salan",[L,D],"1 serving",250,420,30,8,29,[]),
("Beef Nihari","Salan",[B,L,D],"1 bowl",300,450,28,12,32,[]),
("Haleem","Salan",[L,D],"1 bowl",250,350,22,30,15,[]),
("Paya","Salan",[B,L],"1 bowl",300,350,25,6,25,[]),
("Aloo Gosht","Salan",[L,D],"1 katori",250,300,18,15,18,[]),
("Beef Keema","Salan",[L,D],"1 katori",150,280,22,6,18,[]),
("Kofta Curry","Salan",[L,D],"2 koftay + gravy",200,330,20,10,23,[]),
("Fish Curry","Salan",[L,D],"1 serving",200,280,24,8,16,[]),
("Palak Gosht","Salan",[L,D],"1 katori",250,320,22,9,21,[]),
("Karela Gosht","Salan",[L,D],"1 katori",250,290,20,10,19,[]),
("Chicken Jalfrezi","Salan",[L,D],"1 serving",250,320,28,12,17,[]),
("Butter Chicken","Salan",[L,D],"1 serving",250,430,26,12,30,[]),
("Chicken Shashlik (with gravy)","Salan",[L,D],"1 serving",300,350,30,18,16,[]),
# --- Daal & Sabzi ---
("Daal Chana","Daal/Sabzi",[L,D],"1 katori",150,180,10,25,5,["veg"]),
("Daal Maash","Daal/Sabzi",[L,D],"1 katori",150,190,11,26,5,["veg"]),
("Daal Masoor","Daal/Sabzi",[L,D],"1 katori",150,170,10,24,4,["veg"]),
("Daal Moong","Daal/Sabzi",[L,D],"1 katori",150,160,10,24,3,["veg"]),
("Lobia (black-eyed peas)","Daal/Sabzi",[L,D],"1 katori",150,190,11,28,4,["veg"]),
("Cholay / Chana Masala","Daal/Sabzi",[B,L,D],"1 katori",150,210,10,30,6,["veg"]),
("Kala Chana (boiled)","Daal/Sabzi",[S],"1 cup",160,220,12,35,4,["veg","healthy"]),
("Aloo Bhujia (sabzi)","Daal/Sabzi",[L,D],"1 katori",200,180,3,25,8,["veg"]),
("Bhindi Masala","Daal/Sabzi",[L,D],"1 katori",200,150,3,12,10,["veg"]),
("Baingan Bharta","Daal/Sabzi",[L,D],"1 katori",200,140,3,12,9,["veg"]),
("Mixed Sabzi","Daal/Sabzi",[L,D],"1 katori",200,130,4,15,6,["veg","healthy"]),
("Sarson ka Saag","Daal/Sabzi",[L,D],"1 katori",200,160,5,10,11,["veg"]),
("Kaddu Sabzi","Daal/Sabzi",[L,D],"1 katori",200,110,2,14,5,["veg"]),
("Palak Paneer","Daal/Sabzi",[L,D],"1 katori",200,280,12,10,22,["veg"]),
# --- BBQ / Grilled / Lean protein ---
("Chicken Tikka (leg quarter)","BBQ/Protein",[L,D],"1 piece",200,300,35,3,17,[]),
("Chicken Boti (boneless, grilled)","BBQ/Protein",[L,D],"6 pieces",150,280,34,4,14,[]),
("Chicken Malai Boti","BBQ/Protein",[L,D],"6 pieces",150,330,32,5,20,[]),
("Beef Seekh Kabab","BBQ/Protein",[L,D],"2 kabab",120,280,18,6,20,[]),
("Chicken Seekh Kabab","BBQ/Protein",[L,D],"2 kabab",120,220,20,5,13,[]),
("Chapli Kabab","BBQ/Protein",[L,D],"1 kabab",120,350,16,10,27,["fried"]),
("Shami Kabab","BBQ/Protein",[B,L,D,S],"1 kabab",60,140,9,8,8,[]),
("Grilled Fish (tandoori)","BBQ/Protein",[L,D],"1 fillet",200,320,40,4,15,["healthy"]),
("Fried Fish (Lahori)","BBQ/Protein",[L,D],"1 serving",200,420,35,15,24,["fried"]),
("Chargha","BBQ/Protein",[L,D],"1 quarter",250,350,38,2,21,[]),
("Grilled Chicken Breast (plain)","BBQ/Protein",[L,D],"1 breast",150,240,45,0,6,["healthy"]),
("Boiled Chicken Breast","BBQ/Protein",[L,D],"1 breast",150,230,43,0,5,["healthy"]),
("Beef Steak","BBQ/Protein",[L,D],"1 steak",200,400,50,0,21,[]),
("Mutton Chops","BBQ/Protein",[L,D],"2 chops",150,300,24,1,22,[]),
("Tuna (canned in water)","BBQ/Protein",[L,D,S],"1 can",120,120,26,0,1,["healthy"]),
# --- Eggs & Dairy ---
("Boiled Egg","Eggs/Dairy",[B,S],"1 egg",50,70,6,1,5,["healthy"]),
("Fried Egg","Eggs/Dairy",[B],"1 egg",55,100,6,1,8,[]),
("Omelette (2 eggs)","Eggs/Dairy",[B],"1 omelette",120,220,13,2,17,[]),
("Anda Bhurji (2 eggs)","Eggs/Dairy",[B],"1 serving",130,240,13,4,18,[]),
("Egg Whites","Eggs/Dairy",[B,S],"4 whites",130,68,14,1,0,["healthy"]),
("Doodh (full-fat milk)","Eggs/Dairy",[B,S],"1 glass (250ml)",250,150,8,12,8,[]),
("Doodh (skimmed milk)","Eggs/Dairy",[B,S],"1 glass (250ml)",250,90,9,12,1,["healthy"]),
("Dahi","Eggs/Dairy",[B,L,D],"1 katori",150,90,5,7,5,[]),
("Greek Yogurt","Eggs/Dairy",[B,S],"1 cup",170,100,17,6,1,["healthy"]),
("Paneer","Eggs/Dairy",[B,L,D],"50 g",50,130,9,2,10,["veg"]),
("Cheese Slice","Eggs/Dairy",[B,S],"1 slice",20,60,4,1,5,[]),
("Desi Ghee","Eggs/Dairy",[B,L,D],"1 tbsp",14,120,0,0,14,[]),
("Butter","Eggs/Dairy",[B],"1 tsp",5,35,0,0,4,[]),
("Lassi (meethi)","Eggs/Dairy",[B],"1 glass",300,220,6,35,6,["sweet"]),
("Lassi (namkeen)","Eggs/Dairy",[B,L],"1 glass",300,100,5,8,5,[]),
# --- Breakfast / Cereal ---
("Halwa Puri Chana (full plate)","Breakfast",[B],"2 puri + halwa + chana",350,700,12,85,35,["fried","sweet"]),
("Oats (cooked in water)","Breakfast",[B],"1 bowl",240,150,5,27,3,["healthy"]),
("Oats with Milk","Breakfast",[B],"1 bowl",300,250,11,35,7,["healthy"]),
("Cornflakes with Milk","Breakfast",[B],"1 bowl",250,220,8,40,4,[]),
# --- Snacks / Street food ---
("Samosa (aloo)","Snack",[S],"1 samosa",60,150,3,17,8,["fried"]),
("Samosa (chicken)","Snack",[S],"1 samosa",60,160,6,15,9,["fried"]),
("Pakora","Snack",[S],"1 plate",100,280,7,25,17,["fried"]),
("Chicken Paratha Roll","Snack",[L,D,S],"1 roll",200,400,18,38,20,["fried"]),
("Chicken Shawarma","Snack",[L,D,S],"1 shawarma",180,350,20,35,14,[]),
("Bun Kabab","Snack",[L,S],"1 bun kabab",180,380,14,45,16,["fried"]),
("Dahi Bhalla","Snack",[S],"1 plate",200,250,8,30,11,[]),
("Chana Chaat","Snack",[S],"1 plate",200,220,9,32,6,["veg","healthy"]),
("Fruit Chaat","Snack",[S],"1 katori",150,130,2,30,1,["veg","healthy"]),
("Gol Gappay","Snack",[S],"6 pcs + pani",120,180,3,30,5,["fried"]),
("French Fries","Snack",[S],"1 medium serving",115,340,4,44,16,["fried"]),
("Chips (packet)","Snack",[S],"1 small packet",30,160,2,15,10,["fried"]),
("Nimco Mix","Snack",[S],"1 handful",30,160,4,13,10,["fried"]),
("Plain Biscuits (Marie-type)","Snack",[S],"2 biscuits",14,60,1,10,2,[]),
("Rusk","Snack",[S],"1 rusk",10,45,1,8,1,[]),
("Almonds","Snack",[S],"10 almonds",12,70,3,3,6,["healthy"]),
("Roasted Peanuts","Snack",[S],"1 handful",30,170,7,5,14,["healthy"]),
("Peanut Butter","Snack",[B,S],"1 tbsp",16,95,4,3,8,["healthy"]),
("Khajoor (dates)","Snack",[S],"2 dates",16,45,0,12,0,["healthy"]),
# --- Sweets ---
("Gulab Jamun","Sweet",[S],"1 piece",40,150,2,20,7,["sweet","fried"]),
("Jalebi","Sweet",[S],"2 pieces",60,210,1,33,8,["sweet","fried"]),
("Kheer","Sweet",[S],"1 katori",150,250,6,35,9,["sweet"]),
("Sooji ka Halwa","Sweet",[B,S],"1 katori",100,300,4,40,14,["sweet"]),
("Gajar ka Halwa","Sweet",[S],"1 katori",120,280,5,35,14,["sweet"]),
("Ras Malai","Sweet",[S],"1 piece",80,180,5,20,9,["sweet"]),
("Barfi","Sweet",[S],"1 piece",30,120,2,15,6,["sweet"]),
("Kulfi","Sweet",[S],"1 kulfi",100,200,4,22,11,["sweet"]),
# --- Drinks ---
("Chai (doodh patti, with sugar)","Drink",[B,S],"1 cup",200,120,3,14,6,["sweet"]),
("Chai (regular, 1 tsp sugar)","Drink",[B,S],"1 cup",200,60,2,8,3,[]),
("Green Tea (no sugar)","Drink",[S],"1 cup",200,2,0,0,0,["healthy"]),
("Soft Drink","Drink",[S],"1 can (330ml)",330,140,0,35,0,["sweet"]),
("Fresh Orange Juice","Drink",[B,S],"1 glass",250,110,2,26,0,[]),
("Sugarcane Juice (roh)","Drink",[S],"1 glass",250,180,0,45,0,["sweet"]),
("Shikanjabeen","Drink",[S],"1 glass",250,90,0,23,0,["sweet"]),
("Mango Shake","Drink",[S],"1 glass",300,280,6,45,9,["sweet"]),
("Rooh Afza (with water)","Drink",[S],"1 glass",250,100,0,25,0,["sweet"]),
("Whey Protein (1 scoop in water)","Drink",[B,S],"1 scoop",35,120,24,3,2,["healthy"]),
# --- Fruits & Salad ---
("Banana (kela)","Fruit",[B,S],"1 medium",118,105,1,27,0,["healthy"]),
("Apple (saib)","Fruit",[S],"1 medium",180,95,1,25,0,["healthy"]),
("Mango (aam)","Fruit",[S],"1 cup sliced",165,100,1,25,1,["healthy"]),
("Orange (kinnow)","Fruit",[S],"1 medium",130,62,1,15,0,["healthy"]),
("Guava (amrood)","Fruit",[S],"1 medium",100,68,3,14,1,["healthy"]),
("Watermelon (tarbooz)","Fruit",[S],"1 cup",150,46,1,11,0,["healthy"]),
("Kachumber Salad","Fruit",[L,D],"1 plate",150,40,2,8,0,["veg","healthy"]),
# --- v1.1 additions (lean mains, sides, soups for the meal engine) ---
("Murgh Cholay","Salan",[B,L],"1 katori",250,280,22,22,12,[]),
("Vegetable Omelette (2 eggs)","Eggs/Dairy",[B],"1 omelette",150,230,14,6,17,["healthy"]),
("Grilled Chicken Sandwich (brown bread)","Snack",[B,L,S],"1 sandwich",180,320,28,34,8,["healthy"]),
("Grilled Chicken Salad","BBQ/Protein",[L,D],"1 plate",250,280,32,10,12,["healthy"]),
("Chicken Corn Soup","Snack",[D,S],"1 bowl",250,160,12,20,4,["healthy"]),
("Chicken Yakhni (clear soup)","Snack",[D,S],"1 cup",250,80,10,2,3,["healthy"]),
("Raita","Daal/Sabzi",[L,D],"1 katori",100,60,3,5,3,["veg","healthy"]),
("Sattu Drink","Drink",[B,S],"1 glass",250,180,7,30,3,["veg","healthy"]),
]

# ---- protein_source: primary protein/meat source, used for dietary filters ----
SOURCE_OVERRIDES = {
    "Haleem":"beef", "Paya":"mutton", "Shami Kabab":"beef", "Kofta Curry":"beef",
    "Bun Kabab":"beef", "Chapli Kabab":"beef", "Chicken Shawarma":"chicken",
    "Chargha":"chicken", "Halwa Puri Chana (full plate)":"plant", "Dahi Bhalla":"dairy",
    "Aloo Gosht":"mutton", "Palak Gosht":"mutton", "Karela Gosht":"mutton",
}
def protein_source(name):
    if name in SOURCE_OVERRIDES: return SOURCE_OVERRIDES[name]
    n = name.lower()
    for kws, src in [
        (["fish","tuna"],"fish"),
        (["chicken","murgh"],"chicken"),
        (["beef","nihari"],"beef"),
        (["mutton"],"mutton"),
        (["egg","anda","omelette"],"egg"),
        (["paneer","dahi","doodh","milk","yogurt","cheese","lassi","kulfi","kheer",
          "ras malai","barfi","gulab jamun","gajar ka halwa","butter","ghee","raita",
          "chai","whey","mango shake"],"dairy"),
    ]:
        if any(k in n for k in kws): return src
    return "plant"

items = []
for i,(name,cat,mt,serving,g,kcal,p,c,f,extra) in enumerate(ITEMS,1):
    tags = list(extra)
    if p >= 15: tags.append("high_protein")
    # sanity check: kcal should roughly match 4/4/9 macro math
    est = 4*p + 4*c + 9*f
    if kcal > 40 and abs(est - kcal) / kcal > 0.30:
        print(f"WARN macro mismatch: {name}: listed {kcal} vs computed {est}")
    items.append({
        "id": i, "name": name, "category": cat, "meal_times": mt,
        "serving": serving, "serving_g": g, "kcal": kcal,
        "protein_g": p, "carbs_g": c, "fat_g": f,
        "protein_source": protein_source(name), "tags": tags,
    })

db = {
    "version": "1.1",
    "note": "Per-serving estimates for common Pakistani foods. Values vary with oil/ghee and portion size; restaurant versions typically 20-40% higher in fat. Cross-checked against public Pakistani food calorie charts. v1.1: +8 lean/side items, protein_source field for dietary filters.",
    "count": len(items),
    "items": items,
}
with open("pakistani_food_db.json","w",encoding="utf-8") as fp:
    json.dump(db, fp, indent=2, ensure_ascii=False)

cols = ["id","name","category","meal_times","serving","serving_g","kcal","protein_g","carbs_g","fat_g","protein_source","tags"]
with open("pakistani_food_db.csv","w",newline="",encoding="utf-8-sig") as fp:
    w = csv.writer(fp); w.writerow(cols)
    for it in items:
        w.writerow([it["id"],it["name"],it["category"],",".join(it["meal_times"]),it["serving"],
                    it["serving_g"],it["kcal"],it["protein_g"],it["carbs_g"],it["fat_g"],it["protein_source"],",".join(it["tags"])])

# JS export: loadable via <script src> (no fetch/CORS issues) and require() in Node
js_payload = json.dumps(db, ensure_ascii=False)
with open("pakistani_food_db.js","w",encoding="utf-8") as fp:
    fp.write("// Auto-generated by build_food_db.py - do not edit by hand.\n")
    fp.write("(function(root,data){if(typeof module!=='undefined'&&module.exports){module.exports=data;}else{root.PAKISTANI_FOOD_DB=data;}})(typeof self!=='undefined'?self:this,")
    fp.write(js_payload)
    fp.write(");\n")

wb = Workbook()
ws = wb.active; ws.title = "Food Database"
hdr = ["ID","Food","Category","Meal Times","Serving","Serving (g)","Calories","Protein (g)","Carbs (g)","Fat (g)","Source","Tags"]
ws.append(hdr)
hf = Font(bold=True, color="FFFFFF", name="Arial"); fill = PatternFill("solid", start_color="1F6E43")
for c in ws[1]:
    c.font = hf; c.fill = fill; c.alignment = Alignment(horizontal="center")
for it in items:
    ws.append([it["id"],it["name"],it["category"],", ".join(it["meal_times"]),it["serving"],
               it["serving_g"],it["kcal"],it["protein_g"],it["carbs_g"],it["fat_g"],it["protein_source"],", ".join(it["tags"])])
for row in ws.iter_rows(min_row=2):
    for c in row: c.font = Font(name="Arial", size=10)
widths = [5,34,13,24,22,11,9,11,10,9,10,26]
for i,wd in enumerate(widths,1): ws.column_dimensions[get_column_letter(i)].width = wd
ws.freeze_panes = "A2"
ws.auto_filter.ref = f"A1:L{ws.max_row}"

rm = wb.create_sheet("Read Me")
notes = [
 ["Pakistani Food Database v1.1"],
 [""],
 [f"Items: {len(items)}. All values are PER SERVING (local units: roti, katori, plate, glass)."],
 ["Estimates for typical homemade preparation; restaurant/oily versions run 20-40% higher in fat & calories."],
 ["Cross-checked against public Pakistani food calorie charts (Truly Pakistan, Jacked Nutrition, LFAC carb-counting guide for Pakistan)."],
 [""],
 ["Schema (matches pakistani_food_db.json):"],
 ["  meal_times: breakfast / lunch / dinner / snack - use to fill your 3 suggestion slots"],
 ["  tags: high_protein (auto: >=15g), healthy, veg, fried, sweet, staple - use for suggestions & filters"],
 ["  protein_source: chicken / beef / mutton / fish / egg / dairy / plant - for dietary preference filters"],
 ["  serving_g: reference weight so you can scale portions (0.5x, 2x) in the app"],
 [""],
 ["Suggestion engine tip: filter by meal_time, prefer tag high_protein until protein target met,"],
 ["then fill remaining calories with staples; exclude fried/sweet for users on a cut."],
]
for r in notes: rm.append(r)
rm.column_dimensions["A"].width = 110
rm["A1"].font = Font(bold=True, size=13, name="Arial")
for row in rm.iter_rows(min_row=2):
    for c in row: c.font = Font(name="Arial", size=10)

wb.save("pakistani_food_db.xlsx")
print(f"OK {len(items)} items")
