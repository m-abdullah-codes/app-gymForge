#!/usr/bin/env python3
"""
build-food-db.py  --  Food DB v2 for the realistic meal engine.

Reads the frozen v1 DB (../../../temp-meals-engine/pakistani_food_db.json, 138
items, macros already reference-verified & Atwater-consistent), then:

  1. ENRICHES every item with:
       - portion : { unit, typical, max, step, bfMax }  <- realism metadata
       - fiber_g : per-serving dietary fiber (v1 had none)
  2. APPENDS ~40 common foods that were missing (veg protein, everyday sabzi,
     more fruit, egg curry, coffee, etc.) -- see NEW_ITEMS.
  3. Re-derives protein_source + high_protein/fiber tags.
  4. Emits food-db.v2.json / .js / .csv / .xlsx (self-contained; the engine and
     app consume the JSON/JS -- they do NOT read the upstream file).

The `portion` block is the heart of the realism fix. It says, per food, how much
a real person eats at ONE sitting, in the food's own household unit:
  unit    : household label for one serving ("roti","cup","plate","egg",...)
  typical : servings a normal person eats at a meal
  max     : realistic ceiling for a big/hungry person at ONE meal
  bfMax   : ceiling at breakfast (staples are eaten less at breakfast)
  step    : allowed increment (1 = discrete/whole only, 0.5 = divisible)

Run:  python3 build-food-db.py       (writes into this folder)
"""
import json, csv, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
UPSTREAM = os.path.normpath(os.path.join(HERE, "..", "..", "..", "temp-meals-engine", "pakistani_food_db.json"))
B, L, D, S = "breakfast", "lunch", "dinner", "snack"

# ----------------------------------------------------------------------------
# 1. New foods (fill real gaps: veg protein, everyday sabzi, fruit, etc.)
#    (name, category, meal_times, serving, serving_g, kcal, protein, carbs, fat, tags)
# ----------------------------------------------------------------------------
NEW_ITEMS = [
    # Breads
    ("Missi Roti", "Bread", [L, D], "1 roti", 60, 170, 6, 28, 4, ["staple", "healthy"]),
    ("Sheermal", "Bread", [B, S], "1 piece", 90, 300, 6, 48, 9, ["sweet"]),
    # Rice / complete plates
    ("Vegetable Biryani", "Rice", [L, D], "1 plate", 330, 400, 10, 62, 13, ["veg"]),
    ("Matar Pulao", "Rice", [L, D], "1 plate", 300, 360, 8, 60, 10, ["veg"]),
    ("Rajma Chawal", "Rice", [L, D], "1 plate", 350, 400, 15, 65, 8, ["veg", "healthy"]),
    ("Channa Pulao", "Rice", [L, D], "1 plate", 320, 390, 13, 63, 9, ["veg"]),
    # Salan / curries
    ("Daal Gosht", "Salan", [L, D], "1 katori", 250, 340, 24, 18, 18, []),
    ("Aloo Keema", "Salan", [L, D], "1 katori", 200, 320, 20, 16, 20, []),
    ("Anda Curry (egg salan)", "Salan", [B, L, D], "2 eggs + gravy", 250, 300, 16, 10, 22, ["egg"]),
    ("Chicken White Karahi", "Salan", [L, D], "1 serving", 250, 400, 30, 8, 28, []),
    ("Achari Chicken", "Salan", [L, D], "1 serving", 250, 380, 29, 9, 26, []),
    ("Bhindi Gosht", "Salan", [L, D], "1 katori", 250, 300, 20, 12, 18, []),
    ("Daal Palak (veg)", "Daal/Sabzi", [L, D], "1 katori", 200, 180, 10, 22, 6, ["veg", "healthy"]),
    # Sabzi (everyday veg)
    ("Aloo Matar", "Daal/Sabzi", [L, D], "1 katori", 200, 170, 5, 24, 7, ["veg"]),
    ("Gobi Aloo", "Daal/Sabzi", [L, D], "1 katori", 200, 160, 4, 20, 8, ["veg"]),
    ("Turai Sabzi", "Daal/Sabzi", [L, D], "1 katori", 200, 120, 3, 12, 7, ["veg", "healthy"]),
    ("Tinda Sabzi", "Daal/Sabzi", [L, D], "1 katori", 200, 120, 3, 12, 7, ["veg", "healthy"]),
    ("Methi Aloo", "Daal/Sabzi", [L, D], "1 katori", 200, 160, 4, 20, 8, ["veg"]),
    ("Rajma (kidney beans)", "Daal/Sabzi", [L, D], "1 katori", 180, 210, 12, 30, 4, ["veg", "healthy"]),
    ("Soya Keema (veg)", "Daal/Sabzi", [L, D], "1 katori", 180, 230, 20, 18, 9, ["veg", "healthy"]),
    ("Tofu Bhurji", "Daal/Sabzi", [B, L, D], "1 katori", 180, 200, 16, 8, 12, ["veg", "healthy"]),
    # BBQ / grilled protein
    ("Reshmi Kabab", "BBQ/Protein", [L, D], "2 kabab", 120, 240, 22, 4, 15, []),
    ("Grilled Prawns", "BBQ/Protein", [L, D], "8 prawns", 150, 180, 30, 3, 5, ["fish", "healthy"]),
    ("Beef Boti (grilled)", "BBQ/Protein", [L, D], "6 pieces", 150, 300, 34, 3, 17, []),
    # Eggs / dairy
    ("Buttermilk (chaach)", "Eggs/Dairy", [L, D, S], "1 glass", 250, 70, 5, 8, 2, ["healthy"]),
    ("Flavored Yogurt", "Eggs/Dairy", [B, S], "1 cup", 150, 140, 6, 22, 3, ["sweet"]),
    ("Cottage Cheese (low-fat)", "Eggs/Dairy", [B, S], "1 katori", 150, 140, 20, 6, 4, ["healthy"]),
    ("Boiled Egg Whites (4)", "Eggs/Dairy", [B, S], "4 whites", 130, 68, 14, 1, 0, ["healthy"]),
    # Breakfast
    ("Besan Chilla (veg)", "Breakfast", [B], "2 chilla", 180, 260, 14, 28, 10, ["veg", "healthy"]),
    ("Aloo Anda (bhujia)", "Breakfast", [B], "1 serving", 180, 300, 14, 14, 21, ["egg"]),
    ("Daliya (porridge, milk)", "Breakfast", [B], "1 bowl", 300, 220, 9, 38, 4, ["healthy"]),
    ("Keema Paratha", "Breakfast", [B], "1 paratha", 170, 420, 18, 42, 21, ["fried"]),
    # Snacks
    ("Popcorn (plain)", "Snack", [S], "1 bowl", 30, 120, 3, 24, 2, ["healthy"]),
    ("Makhana (fox nuts)", "Snack", [S], "1 bowl", 30, 110, 4, 20, 1, ["healthy"]),
    ("Dry Fruit Mix", "Snack", [S], "1 handful", 30, 160, 5, 12, 11, ["healthy"]),
    ("Protein Bar", "Snack", [S], "1 bar", 60, 220, 20, 22, 7, ["healthy"]),
    ("Chholay Chaat", "Snack", [S], "1 plate", 200, 230, 10, 34, 6, ["veg", "healthy"]),
    # Fruit
    ("Grapes (angoor)", "Fruit", [S], "1 cup", 150, 90, 1, 23, 0, ["healthy"]),
    ("Papaya (papita)", "Fruit", [B, S], "1 cup", 145, 62, 1, 16, 0, ["healthy"]),
    ("Pomegranate (anaar)", "Fruit", [S], "1 cup", 174, 145, 3, 33, 2, ["healthy"]),
    ("Pear (nashpati)", "Fruit", [S], "1 medium", 178, 100, 1, 27, 0, ["healthy"]),
    ("Melon (kharbooza)", "Fruit", [B, S], "1 cup", 160, 54, 1, 13, 0, ["healthy"]),
    ("Dates (khajoor, plain)", "Fruit", [B, S], "3 dates", 24, 66, 1, 16, 0, ["healthy"]),
    # Drinks
    ("Coffee (with milk, sugar)", "Drink", [B, S], "1 cup", 200, 90, 3, 12, 3, ["sweet"]),
    ("Black Coffee (no sugar)", "Drink", [B, S], "1 cup", 200, 5, 0, 1, 0, ["healthy"]),
    ("Coconut Water", "Drink", [S], "1 glass", 240, 44, 0, 11, 0, ["healthy"]),
]

# ----------------------------------------------------------------------------
# 2. Portion realism metadata
# ----------------------------------------------------------------------------
# Per-name overrides win; otherwise rules by (category, unit, serving_g) apply.
# max = realistic ceiling at ONE meal; bfMax = ceiling at breakfast.
PORTION_OVERRIDES = {
    # bread (roti ~40g -> up to 3 at lunch/dinner, 2 at breakfast)
    "Roti / Chapati (ghar ki, medium)": dict(unit="roti", typical=2, max=3, bfMax=2, step=0.5),
    "Whole-wheat / Bran Roti":          dict(unit="roti", typical=2, max=3, bfMax=2, step=0.5),
    "Missi Roti":                       dict(unit="roti", typical=1.5, max=2.5, bfMax=2, step=0.5),
    "Tandoori Roti":                    dict(unit="roti", typical=1.5, max=2, bfMax=1.5, step=0.5),
    "Naan (plain)":                     dict(unit="naan", typical=1, max=2, bfMax=1, step=0.5),
    "Roghni Naan":                      dict(unit="naan", typical=1, max=1.5, bfMax=1, step=0.5),
    "Paratha (plain, ghee)":            dict(unit="paratha", typical=1, max=2, bfMax=2, step=0.5),
    "Aloo Paratha":                     dict(unit="paratha", typical=1, max=2, bfMax=1.5, step=0.5),
    "Anda Paratha":                     dict(unit="paratha", typical=1, max=1.5, bfMax=1.5, step=0.5),
    "Keema Paratha":                    dict(unit="paratha", typical=1, max=1.5, bfMax=1.5, step=0.5),
    "Puri":                             dict(unit="puri", typical=2, max=4, bfMax=4, step=1),
    "Kulcha":                           dict(unit="kulcha", typical=1, max=2, bfMax=2, step=0.5),
    "Double Roti (white bread)":        dict(unit="slice", typical=2, max=4, bfMax=4, step=1),
    "Brown Bread":                      dict(unit="slice", typical=2, max=4, bfMax=4, step=1),
    "Sheermal":                         dict(unit="piece", typical=1, max=2, bfMax=2, step=0.5),
    # rice
    "White Rice (boiled)":              dict(unit="cup", typical=1, max=2, step=0.5),
    "Brown Rice (boiled)":              dict(unit="cup", typical=1, max=2, step=0.5),
    # eggs (whole eggs = discrete)
    "Boiled Egg":                       dict(unit="egg", typical=2, max=4, bfMax=4, step=1),
    "Fried Egg":                        dict(unit="egg", typical=2, max=3, bfMax=3, step=1),
    # condiments (not a plate filler)
    "Desi Ghee":                        dict(unit="tbsp", typical=1, max=2, step=0.5),
    "Butter":                           dict(unit="tsp", typical=1, max=2, step=0.5),
    "Cheese Slice":                     dict(unit="slice", typical=1, max=2, step=1),
    # dates for iftar
    "Khajoor (dates)":                  dict(unit="serving", typical=1, max=4, step=1),
    "Dates (khajoor, plain)":           dict(unit="serving", typical=1, max=4, step=1),
}

# category-level defaults: (typical, max, step)
CAT_DEFAULT = {
    "Bread":       (1.5, 2.5, 0.5),
    "Rice":        (1, 1.5, 0.5),     # plates (biryani/pulao) are already a full serving
    "Salan":       (1, 2, 0.5),
    "Daal/Sabzi":  (1, 2, 0.5),
    "BBQ/Protein": (1, 2, 0.5),
    "Eggs/Dairy":  (1, 2, 0.5),
    "Breakfast":   (1, 1.5, 0.5),
    "Snack":       (1, 2, 1),
    "Sweet":       (1, 2, 1),
    "Drink":       (1, 1, 1),
    "Fruit":       (1, 2, 0.5),
}

def portion_meta(name, cat, serving, serving_g):
    if name in PORTION_OVERRIDES:
        p = dict(PORTION_OVERRIDES[name])
    else:
        typ, mx, step = CAT_DEFAULT.get(cat, (1, 2, 0.5))
        # heavy single-serving plates/bowls (>=280g) shouldn't be doubled much
        if cat in ("Rice", "Salan", "Breakfast") and serving_g >= 280:
            mx = min(mx, 1.5)
        # small snack pieces can be eaten in a few
        if cat == "Snack" and serving_g <= 35:
            mx = 3
        p = dict(unit=_unit_from_serving(serving), typical=typ, max=mx, step=step)
    p.setdefault("bfMax", p["max"])
    # normalise types
    p["typical"] = float(p["typical"]); p["max"] = float(p["max"])
    p["bfMax"] = float(p["bfMax"]); p["step"] = float(p["step"])
    return p

def _unit_from_serving(serving):
    s = serving.lower()
    for u in ["roti", "naan", "paratha", "puri", "kulcha", "slice", "plate", "katori",
              "bowl", "cup", "glass", "kabab", "piece", "egg", "omelette", "fillet",
              "breast", "steak", "quarter", "can", "scoop", "bar", "handful", "packet",
              "samosa", "roll", "shawarma", "sandwich", "tbsp", "tsp"]:
        if u in s:
            return u
    return "serving"

# ----------------------------------------------------------------------------
# 3. Fiber estimation (per serving), rules by category / name
# ----------------------------------------------------------------------------
FIBER_OVERRIDES = {
    "Roti / Chapati (ghar ki, medium)": 3, "Whole-wheat / Bran Roti": 4, "Missi Roti": 4,
    "Tandoori Roti": 3, "Naan (plain)": 2, "Roghni Naan": 2, "Kulcha": 2, "Sheermal": 1,
    "Double Roti (white bread)": 1, "Brown Bread": 2, "Puri": 1,
    "Paratha (plain, ghee)": 2, "Aloo Paratha": 4, "Anda Paratha": 3, "Keema Paratha": 3,
    "White Rice (boiled)": 1, "Brown Rice (boiled)": 3.5, "Chicken Biryani": 3, "Beef Biryani": 3,
    "Chicken Pulao": 2, "Mutton Pulao": 2, "Daal Chawal": 6, "Khichdi": 4, "Egg Fried Rice": 2,
    "Vegetable Biryani": 5, "Matar Pulao": 4, "Rajma Chawal": 9, "Channa Pulao": 7,
    "Oats (cooked in water)": 4, "Oats with Milk": 4, "Cornflakes with Milk": 1,
    "Daliya (porridge, milk)": 5, "Besan Chilla (veg)": 4,
    "Halwa Puri Chana (full plate)": 5, "Chholay Chaat": 9, "Chana Chaat": 8, "Fruit Chaat": 4,
    "Popcorn (plain)": 4, "Makhana (fox nuts)": 3, "Dry Fruit Mix": 3,
    "Kala Chana (boiled)": 11, "Cholay / Chana Masala": 9, "Rajma (kidney beans)": 11,
    "Lobia (black-eyed peas)": 9, "Soya Keema (veg)": 8,
    "Banana (kela)": 3, "Apple (saib)": 4, "Guava (amrood)": 5, "Orange (kinnow)": 3,
    "Mango (aam)": 3, "Watermelon (tarbooz)": 1, "Grapes (angoor)": 1, "Papaya (papita)": 2,
    "Pomegranate (anaar)": 7, "Pear (nashpati)": 6, "Melon (kharbooza)": 1,
    "Almonds": 2, "Roasted Peanuts": 3, "Peanut Butter": 1, "Kachumber Salad": 3,
    "Sattu Drink": 4, "Fresh Orange Juice": 1, "Raita": 1, "Dahi Bhalla": 1, "Lassi (namkeen)": 0, "Lassi (meethi)": 0,
}
# daal katori ~7g, sabzi ~4g, meat salan ~2g, plain protein ~0g, egg/dairy ~0g
def fiber_est(name, cat, tags, carbs):
    if name in FIBER_OVERRIDES:
        return float(FIBER_OVERRIDES[name])
    n = name.lower()
    if cat == "Daal/Sabzi":
        if "daal" in n or "lentil" in n:
            return 7.0
        return 4.0                       # sabzi
    if cat == "Salan":
        return 2.0                       # tomato/onion gravy
    if cat == "BBQ/Protein":
        return 0.0
    if cat == "Eggs/Dairy":
        return 0.0
    if cat == "Fruit":
        return 2.0
    if cat == "Drink":
        return 0.0
    if cat == "Sweet":
        return 1.0
    if cat == "Snack":
        return 2.0
    return round(carbs * 0.06, 1)        # weak fallback

# ----------------------------------------------------------------------------
# 4. protein_source (carried from v1 logic + new-item overrides)
# ----------------------------------------------------------------------------
SOURCE_OVERRIDES = {
    "Haleem": "beef", "Paya": "mutton", "Shami Kabab": "beef", "Kofta Curry": "beef",
    "Bun Kabab": "beef", "Chapli Kabab": "beef", "Chicken Shawarma": "chicken",
    "Chargha": "chicken", "Halwa Puri Chana (full plate)": "plant", "Dahi Bhalla": "dairy",
    "Aloo Gosht": "mutton", "Palak Gosht": "mutton", "Karela Gosht": "mutton",
    "Daal Gosht": "mutton", "Aloo Keema": "beef", "Bhindi Gosht": "mutton",
    "Beef Boti (grilled)": "beef", "Anda Curry (egg salan)": "egg",
    "Grilled Prawns": "fish", "Soya Keema (veg)": "plant", "Tofu Bhurji": "plant",
    "Rajma Chawal": "plant", "Rajma (kidney beans)": "plant", "Cottage Cheese (low-fat)": "dairy",
    "Buttermilk (chaach)": "dairy", "Flavored Yogurt": "dairy", "Protein Bar": "dairy",
}
def protein_source(name):
    if name in SOURCE_OVERRIDES:
        return SOURCE_OVERRIDES[name]
    n = name.lower()
    for kws, src in [
        (["fish", "tuna", "prawn"], "fish"),
        (["chicken", "murgh"], "chicken"),
        (["beef", "nihari"], "beef"),
        (["mutton"], "mutton"),
        (["egg", "anda", "omelette"], "egg"),
        (["paneer", "dahi", "doodh", "milk", "yogurt", "cheese", "lassi", "kulfi", "kheer",
          "ras malai", "barfi", "gulab jamun", "gajar ka halwa", "butter", "ghee", "raita",
          "chai", "whey", "mango shake", "coffee", "buttermilk", "chaach", "cottage"], "dairy"),
    ]:
        if any(k in n for k in kws):
            return src
    return "plant"

# ----------------------------------------------------------------------------
# 5. Build
# ----------------------------------------------------------------------------
def load_base():
    with open(UPSTREAM, encoding="utf-8") as fp:
        return json.load(fp)["items"]

def make_item(idx, name, cat, mt, serving, g, kcal, p, c, f, tags):
    tags = [t for t in tags if t not in ("high_protein",)]  # recompute
    if p >= 15 and "high_protein" not in tags:
        tags.append("high_protein")
    fiber = fiber_est(name, cat, tags, c)
    if fiber >= 6 and "high_fiber" not in tags:
        tags.append("high_fiber")
    # Atwater sanity
    est = 4 * p + 4 * c + 9 * f
    if kcal > 40 and abs(est - kcal) / kcal > 0.30:
        print(f"WARN macro mismatch: {name}: listed {kcal} vs atwater {est}", file=sys.stderr)
    return {
        "id": idx, "name": name, "category": cat, "meal_times": mt,
        "serving": serving, "serving_g": g, "kcal": kcal,
        "protein_g": p, "carbs_g": c, "fat_g": f, "fiber_g": fiber,
        "protein_source": protein_source(name),
        "portion": portion_meta(name, cat, serving, g),
        "tags": tags,
    }

def main():
    base = load_base()
    items = []
    idx = 1
    for it in base:
        items.append(make_item(idx, it["name"], it["category"], it["meal_times"],
                               it["serving"], it["serving_g"], it["kcal"],
                               it["protein_g"], it["carbs_g"], it["fat_g"], list(it["tags"])))
        idx += 1
    for (name, cat, mt, serving, g, kcal, p, c, f, tags) in NEW_ITEMS:
        items.append(make_item(idx, name, cat, mt, serving, g, kcal, p, c, f, list(tags)))
        idx += 1

    db = {
        "version": "2.0",
        "note": ("Per-serving estimates for common Pakistani foods, homemade preparation "
                 "(restaurant versions run 20-40% higher in fat). v2 adds fiber_g and a "
                 "portion{} realism block (unit/typical/max/bfMax/step) consumed by the "
                 "meal engine to keep suggested portions realistic. Macros are "
                 "Atwater-consistent and spot-verified against public references "
                 "(USDA, foodstruct, Pakistani calorie charts)."),
        "count": len(items),
        "items": items,
    }

    out = lambda fn: os.path.join(HERE, fn)
    with open(out("food-db.v2.json"), "w", encoding="utf-8") as fp:
        json.dump(db, fp, indent=2, ensure_ascii=False)

    cols = ["id", "name", "category", "meal_times", "serving", "serving_g", "kcal",
            "protein_g", "carbs_g", "fat_g", "fiber_g", "protein_source",
            "portion_unit", "portion_typical", "portion_max", "portion_bfMax", "portion_step", "tags"]
    with open(out("food-db.v2.csv"), "w", newline="", encoding="utf-8-sig") as fp:
        w = csv.writer(fp); w.writerow(cols)
        for it in items:
            pp = it["portion"]
            w.writerow([it["id"], it["name"], it["category"], ",".join(it["meal_times"]),
                        it["serving"], it["serving_g"], it["kcal"], it["protein_g"], it["carbs_g"],
                        it["fat_g"], it["fiber_g"], it["protein_source"], pp["unit"], pp["typical"],
                        pp["max"], pp["bfMax"], pp["step"], ",".join(it["tags"])])

    payload = json.dumps(db, ensure_ascii=False)
    with open(out("food-db.v2.js"), "w", encoding="utf-8") as fp:
        fp.write("// Auto-generated by build-food-db.py - do not edit by hand.\n")
        fp.write("(function(root,data){if(typeof module!=='undefined'&&module.exports)"
                 "{module.exports=data;}else{root.PAKISTANI_FOOD_DB=data;}})"
                 "(typeof self!=='undefined'?self:this,")
        fp.write(payload); fp.write(");\n")

    try:
        _write_xlsx(out("food-db.v2.xlsx"), items)
    except Exception as e:  # openpyxl optional
        print(f"(xlsx skipped: {e})", file=sys.stderr)

    print(f"OK  {len(items)} items -> food-db.v2.json/.js/.csv/.xlsx  (v2.0)")
    # quick summary
    import collections
    cats = collections.Counter(i["category"] for i in items)
    print("   categories:", dict(cats))
    print("   with high_fiber tag:", sum(1 for i in items if "high_fiber" in i["tags"]))


def _write_xlsx(path, items):
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill, Alignment
    from openpyxl.utils import get_column_letter
    wb = Workbook(); ws = wb.active; ws.title = "Food Database v2"
    hdr = ["ID", "Food", "Category", "Meal Times", "Serving", "Serving (g)", "Calories",
           "Protein (g)", "Carbs (g)", "Fat (g)", "Fiber (g)", "Source",
           "Unit", "Typical", "Max/meal", "Max/bfast", "Step", "Tags"]
    ws.append(hdr)
    hf = Font(bold=True, color="FFFFFF", name="Arial"); fill = PatternFill("solid", start_color="1F6E43")
    for c in ws[1]:
        c.font = hf; c.fill = fill; c.alignment = Alignment(horizontal="center")
    for it in items:
        pp = it["portion"]
        ws.append([it["id"], it["name"], it["category"], ", ".join(it["meal_times"]), it["serving"],
                   it["serving_g"], it["kcal"], it["protein_g"], it["carbs_g"], it["fat_g"],
                   it["fiber_g"], it["protein_source"], pp["unit"], pp["typical"], pp["max"],
                   pp["bfMax"], pp["step"], ", ".join(it["tags"])])
    for row in ws.iter_rows(min_row=2):
        for c in row: c.font = Font(name="Arial", size=10)
    widths = [5, 32, 12, 22, 20, 10, 9, 10, 9, 8, 9, 9, 9, 8, 9, 9, 6, 24]
    for i, wd in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = wd
    ws.freeze_panes = "A2"; ws.auto_filter.ref = f"A1:R{ws.max_row}"
    wb.save(path)


if __name__ == "__main__":
    main()
