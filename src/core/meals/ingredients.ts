/**
 * Built-in ingredient nutrition table used by the recipe library.
 *
 * Values are per 100 g of the raw / as-purchased edible portion (canned beans: drained & rinsed).
 * Whole foods use approximate USDA FoodData Central (SR Legacy / Foundation) values; branded-type
 * products (sauces, tortillas, breads) use typical US label values. All numbers are approximate.
 *
 * Household rule: this table contains NO peanuts, tree nuts, coconut, or products made from them.
 * Items with `checkLabel: true` are packaged foods where nut cross-contact is plausible.
 */
import type { GroceryDepartment, IngredientInfo } from "../types";

const SR = "USDA FDC SR Legacy (approx.)";
const LABEL = "Typical US label (approx.)";

/** Nutrient tuple order: kcal, protein g, carbs g, fat g, fiber g, sat fat g, sodium mg, sugar g, added sugar g. */
type N = [number, number, number, number, number, number, number, number, number];

interface Opts {
  allergens?: string[];
  checkLabel?: boolean;
  source?: string;
}

function ing(
  key: string,
  name: string,
  department: GroceryDepartment,
  n: N,
  unitGrams: Record<string, number>,
  opts: Opts = {},
): IngredientInfo {
  const [kcal, proteinG, carbsG, fatG, fiberG, satFatG, sodiumMg, sugarG, addedSugarG] = n;
  const info: IngredientInfo = {
    key,
    name,
    department,
    per100g: { kcal, proteinG, carbsG, fatG, fiberG, satFatG, sodiumMg, sugarG, addedSugarG },
    unitGrams,
    allergens: opts.allergens ?? [],
    source: opts.source ?? SR,
  };
  if (opts.checkLabel) info.checkLabel = true;
  return info;
}

const WG = ["wheat", "gluten"];

const LIST: IngredientInfo[] = [
  // -------------------------------------------------------------------------
  // Meat, poultry, seafood
  // -------------------------------------------------------------------------
  ing("chicken_breast_raw", "Boneless skinless chicken breast", "meat_seafood", [120, 22.5, 0, 2.6, 0, 0.6, 45, 0, 0], { each: 225 }),
  ing("chicken_thigh_raw", "Boneless skinless chicken thighs", "meat_seafood", [121, 19.7, 0, 4.1, 0, 1.0, 84, 0, 0], { each: 110 }),
  ing("ground_turkey_93", "Ground turkey, 93% lean", "meat_seafood", [150, 18.7, 0, 8.3, 0, 2.3, 69, 0, 0], { package: 454 }),
  ing("ground_beef_90", "Ground beef, 90% lean", "meat_seafood", [176, 20, 0, 10, 0, 3.9, 66, 0, 0], { package: 454 }),
  ing("pork_tenderloin_raw", "Pork tenderloin", "meat_seafood", [109, 21, 0, 2.2, 0, 0.7, 53, 0, 0], { each: 510 }),
  ing("salmon_fillet_raw", "Salmon fillet (Atlantic)", "meat_seafood", [208, 20.4, 0, 13.4, 0, 3.1, 59, 0, 0], { each: 170 }, { allergens: ["fish"] }),
  ing("shrimp_raw", "Shrimp, peeled & deveined (raw or frozen)", "meat_seafood", [85, 20.1, 0, 0.5, 0, 0.1, 119, 0, 0], { cup: 145, each: 12 }, { allergens: ["shellfish"] }),
  ing("tuna_canned_water", "Chunk light tuna in water, drained", "canned", [86, 19.4, 0, 1, 0, 0.3, 247, 0, 0], { can: 113, cup: 140 }, { allergens: ["fish"] }),
  ing("turkey_deli_low_sodium", "Turkey breast deli slices, lower sodium", "meat_seafood", [104, 17, 3.5, 2, 0, 0.6, 600, 2, 1.5], { slice: 28 }, { source: LABEL }),
  ing("turkey_pepperoni", "Turkey pepperoni", "meat_seafood", [233, 30, 3, 13, 0, 4, 1900, 0, 0], { slice: 1.8, cup: 50 }, { source: LABEL }),
  ing("tofu_firm", "Firm tofu", "produce", [144, 17.3, 2.8, 8.7, 2.3, 1.3, 14, 0.6, 0], { block: 397, cup: 252 }, { allergens: ["soy"] }),

  // -------------------------------------------------------------------------
  // Dairy & eggs
  // -------------------------------------------------------------------------
  ing("egg", "Eggs, large", "dairy_eggs", [143, 12.6, 0.7, 9.5, 0, 3.1, 142, 0.4, 0], { each: 50 }, { allergens: ["egg"] }),
  ing("egg_whites_liquid", "Liquid egg whites (carton)", "dairy_eggs", [52, 10.9, 0.7, 0.2, 0, 0, 166, 0.7, 0], { cup: 243, tbsp: 15, ml: 1.03 }, { allergens: ["egg"] }),
  ing("mozzarella_part_skim", "Part-skim mozzarella (shredded or sticks)", "dairy_eggs", [254, 24.3, 2.8, 15.9, 0, 10.1, 619, 1.1, 0], { cup: 112, tbsp: 7, stick: 28, slice: 21 }, { allergens: ["milk"] }),
  ing("cheddar_reduced_fat", "Reduced-fat cheddar cheese", "dairy_eggs", [280, 25, 2, 19, 0, 12, 640, 0.5, 0], { cup: 113, tbsp: 7, slice: 21 }, { allergens: ["milk"], source: LABEL }),
  ing("parmesan_grated", "Parmesan cheese, grated", "dairy_eggs", [420, 38, 4, 28, 0, 17, 1500, 0.9, 0], { cup: 100, tbsp: 5, tsp: 1.7 }, { allergens: ["milk"] }),
  ing("ricotta_part_skim", "Part-skim ricotta cheese", "dairy_eggs", [138, 11.4, 5.1, 7.9, 0, 4.9, 125, 0.3, 0], { cup: 246, tbsp: 15 }, { allergens: ["milk"] }),
  ing("greek_yogurt_nonfat", "Plain nonfat Greek yogurt", "dairy_eggs", [59, 10.2, 3.6, 0.4, 0, 0.1, 36, 3.2, 0], { cup: 227, tbsp: 14, tsp: 5 }, { allergens: ["milk"] }),
  ing("cottage_cheese_lowfat", "Low-fat (1%) cottage cheese", "dairy_eggs", [72, 12.4, 2.7, 1, 0, 0.6, 406, 2.7, 0], { cup: 226, tbsp: 14 }, { allergens: ["milk"] }),
  ing("milk_1pct", "Milk, 1% low-fat", "dairy_eggs", [42, 3.4, 5, 1, 0, 0.6, 44, 5.2, 0], { cup: 244, tbsp: 15, ml: 1.03 }, { allergens: ["milk"] }),
  ing("milk_2pct", "Milk, 2% reduced-fat", "dairy_eggs", [50, 3.3, 4.8, 2, 0, 1.1, 47, 5.1, 0], { cup: 244, tbsp: 15, ml: 1.03 }, { allergens: ["milk"] }),

  // -------------------------------------------------------------------------
  // Legumes
  // -------------------------------------------------------------------------
  ing("black_beans_canned", "Black beans, canned (drained & rinsed)", "canned", [110, 7, 20, 0.4, 7.5, 0.1, 230, 0.3, 0], { can: 240, cup: 172 }),
  ing("kidney_beans_canned", "Kidney beans, canned (drained & rinsed)", "canned", [110, 7.5, 19, 0.6, 6.4, 0.1, 230, 0.5, 0], { can: 240, cup: 177 }),
  ing("chickpeas_canned", "Chickpeas (garbanzo beans), canned (drained & rinsed)", "canned", [139, 7, 22.5, 2.7, 6.4, 0.3, 240, 3.9, 0], { can: 240, cup: 164 }),
  ing("cannellini_beans_canned", "Cannellini (white kidney) beans, canned (drained & rinsed)", "canned", [114, 7.3, 21, 0.3, 5, 0.1, 230, 0.3, 0], { can: 240, cup: 179 }),
  ing("lentils_dry", "Brown or green lentils, dry", "pantry", [352, 24.6, 63.4, 1.1, 10.7, 0.2, 6, 2, 0], { cup: 192, tbsp: 12 }),

  // -------------------------------------------------------------------------
  // Grains, flours, breads
  // -------------------------------------------------------------------------
  ing("rolled_oats", "Old-fashioned rolled oats", "pantry", [379, 13.2, 67.7, 6.5, 10.1, 1.1, 6, 1, 0], { cup: 81, tbsp: 5 }, { checkLabel: true }),
  ing("brown_rice_raw", "Brown rice, long grain, uncooked", "pantry", [367, 7.5, 76.2, 3.2, 3.6, 0.6, 7, 0.9, 0], { cup: 185 }),
  ing("white_rice_raw", "White rice, long grain, uncooked", "pantry", [365, 7.1, 80, 0.7, 1.3, 0.2, 5, 0.1, 0], { cup: 185 }),
  ing("quinoa_dry", "Quinoa, uncooked", "pantry", [368, 14.1, 64.2, 6.1, 7, 0.7, 5, 0, 0], { cup: 170 }),
  ing("ww_pasta_dry", "Whole wheat pasta, dry (penne, rotini or spaghetti)", "pantry", [352, 14, 73, 2.5, 9, 0.4, 6, 2.7, 0], { cup: 85, box: 454 }, { allergens: WG }),
  ing("pasta_dry", "Pasta, regular enriched, dry", "pantry", [371, 13, 74.7, 1.5, 3.2, 0.3, 6, 2.7, 0], { cup: 90, box: 454 }, { allergens: WG }),
  ing("ww_flour", "Whole wheat flour", "pantry", [340, 13.2, 72, 2.5, 10.7, 0.4, 2, 0.4, 0], { cup: 120, tbsp: 7.5 }, { allergens: WG }),
  ing("flour_ap", "All-purpose flour", "pantry", [364, 10.3, 76.3, 1, 2.7, 0.2, 2, 0.3, 0], { cup: 125, tbsp: 7.8, tsp: 2.6 }, { allergens: WG }),
  ing("panko", "Panko breadcrumbs", "pantry", [367, 11.7, 77, 1.7, 3.3, 0.3, 280, 3.3, 3], { cup: 60, tbsp: 3.75 }, { allergens: WG, checkLabel: true, source: LABEL }),
  ing("ww_tortilla", "Whole wheat flour tortillas (each = 8-inch, large = 10-inch)", "bakery", [290, 9, 47, 7.5, 7, 2, 600, 2, 2], { each: 45, large: 70 }, { allergens: WG, checkLabel: true, source: LABEL }),
  ing("corn_tortilla", "Corn tortillas (6-inch)", "bakery", [218, 5.7, 44.6, 2.9, 6.3, 0.4, 45, 0.9, 0], { each: 26 }),
  ing("ww_bread", "100% whole wheat bread", "bakery", [252, 12.4, 43, 3.5, 6, 0.7, 450, 5.6, 4], { slice: 32 }, { allergens: WG, checkLabel: true, source: LABEL }),
  ing("ww_english_muffin", "Whole wheat English muffins", "bakery", [203, 8.8, 40, 2.1, 6.7, 0.3, 360, 8, 3], { each: 66 }, { allergens: WG, checkLabel: true, source: LABEL }),
  ing("ww_hamburger_bun", "Whole wheat hamburger buns", "bakery", [260, 10, 46, 4, 6, 0.8, 440, 6, 5], { each: 52 }, { allergens: WG, checkLabel: true, source: LABEL }),
  ing("ww_naan", "Whole wheat naan / flatbread", "bakery", [270, 9, 44, 6.5, 5, 1.5, 480, 4, 3], { each: 90 }, { allergens: ["wheat", "gluten", "milk"], checkLabel: true, source: LABEL }),
  ing("ww_pita", "Whole wheat pita bread (6.5-inch)", "bakery", [266, 9.8, 55, 2.6, 7.4, 0.4, 527, 0.8, 0.5], { each: 64 }, { allergens: WG, checkLabel: true }),

  // -------------------------------------------------------------------------
  // Produce
  // -------------------------------------------------------------------------
  ing("onion", "Yellow onion", "produce", [40, 1.1, 9.3, 0.1, 1.7, 0, 4, 4.2, 0], { each: 110, cup: 160, tbsp: 10 }),
  ing("red_onion", "Red onion", "produce", [40, 1.1, 9.3, 0.1, 1.7, 0, 4, 4.2, 0], { each: 110, cup: 160, tbsp: 10 }),
  ing("garlic", "Garlic", "produce", [149, 6.4, 33, 0.5, 2.1, 0.1, 17, 1, 0], { clove: 3, tsp: 2.8, tbsp: 8.5 }),
  ing("bell_pepper", "Bell pepper (any color)", "produce", [26, 1, 6, 0.3, 2.1, 0, 4, 4.2, 0], { each: 120, cup: 149 }),
  ing("broccoli", "Broccoli florets", "produce", [34, 2.8, 6.6, 0.4, 2.6, 0, 33, 1.7, 0], { cup: 91, head: 500 }),
  ing("carrot", "Carrots", "produce", [41, 0.9, 9.6, 0.2, 2.8, 0, 69, 4.7, 0], { each: 61, cup: 128 }),
  ing("spinach_baby", "Baby spinach", "produce", [23, 2.9, 3.6, 0.4, 2.2, 0.1, 79, 0.4, 0], { cup: 30 }),
  ing("romaine", "Romaine lettuce", "produce", [17, 1.2, 3.3, 0.3, 2.1, 0, 8, 1.2, 0], { cup: 47, leaf: 15, heart: 280 }),
  ing("tomato", "Tomatoes", "produce", [18, 0.9, 3.9, 0.2, 1.2, 0, 5, 2.6, 0], { each: 123, cup: 180, slice: 20 }),
  ing("cherry_tomatoes", "Cherry or grape tomatoes", "produce", [18, 0.9, 3.9, 0.2, 1.2, 0, 5, 2.6, 0], { cup: 149, each: 17 }),
  ing("cucumber", "Cucumber", "produce", [15, 0.7, 3.6, 0.1, 0.5, 0, 2, 1.7, 0], { each: 300, cup: 119 }),
  ing("zucchini", "Zucchini", "produce", [17, 1.2, 3.1, 0.3, 1, 0.1, 8, 2.5, 0], { each: 200, cup: 124 }),
  ing("mushrooms", "White or cremini mushrooms", "produce", [22, 3.1, 3.3, 0.3, 1, 0, 5, 2, 0], { cup: 70, each: 18 }),
  ing("sweet_potato", "Sweet potatoes", "produce", [86, 1.6, 20.1, 0.1, 3, 0, 55, 4.2, 0], { each: 150, cup: 133 }),
  ing("russet_potato", "Russet potatoes", "produce", [79, 2.1, 18.1, 0.1, 1.3, 0, 6, 0.6, 0], { each: 213, cup: 150 }),
  ing("banana", "Bananas", "produce", [89, 1.1, 22.8, 0.3, 2.6, 0.1, 1, 12.2, 0], { each: 118, cup: 225 }),
  ing("apple", "Apples", "produce", [52, 0.3, 13.8, 0.2, 2.4, 0, 1, 10.4, 0], { each: 182, cup: 125 }),
  ing("strawberries", "Strawberries", "produce", [32, 0.7, 7.7, 0.3, 2, 0, 1, 4.9, 0], { cup: 166, each: 12 }),
  ing("lemon", "Lemons", "produce", [29, 1.1, 9.3, 0.3, 2.8, 0, 2, 2.5, 0], { each: 84, tbsp: 15, tsp: 5 }),
  ing("lime", "Limes", "produce", [30, 0.7, 10.5, 0.2, 2.8, 0, 2, 1.7, 0], { each: 67, tbsp: 15, tsp: 5 }),
  ing("cilantro", "Fresh cilantro", "produce", [23, 2.1, 3.7, 0.5, 2.8, 0, 46, 0.9, 0], { cup: 16, tbsp: 1, bunch: 60 }),
  ing("avocado", "Avocados", "produce", [160, 2, 8.5, 14.7, 6.7, 2.1, 7, 0.7, 0], { each: 150, cup: 150 }),
  ing("coleslaw_mix", "Shredded cabbage / coleslaw mix", "produce", [25, 1.3, 5.8, 0.1, 2.5, 0, 18, 3.2, 0], { cup: 70 }),
  ing("celery", "Celery", "produce", [14, 0.7, 3, 0.2, 1.6, 0, 80, 1.3, 0], { stalk: 40, cup: 101 }),
  ing("jalapeno", "Jalapeño pepper", "produce", [29, 0.9, 6.5, 0.4, 2.8, 0.1, 3, 4.1, 0], { each: 14 }),
  ing("green_onion", "Green onions (scallions)", "produce", [32, 1.8, 7.3, 0.2, 2.6, 0, 16, 2.3, 0], { each: 15, cup: 100, tbsp: 6 }),

  // -------------------------------------------------------------------------
  // Frozen
  // -------------------------------------------------------------------------
  ing("green_beans_frozen", "Frozen cut green beans", "frozen", [31, 1.8, 7, 0.2, 3, 0, 3, 1.5, 0], { cup: 110 }),
  ing("mixed_veg_frozen", "Frozen mixed vegetables (carrots, corn, peas, green beans)", "frozen", [64, 3.3, 13.5, 0.5, 4, 0.1, 47, 3.1, 0], { cup: 135 }),
  ing("peas_frozen", "Frozen green peas", "frozen", [77, 5.2, 13.6, 0.4, 4.5, 0.1, 108, 5, 0], { cup: 134 }),
  ing("corn_frozen", "Frozen sweet corn kernels", "frozen", [88, 3, 21, 0.8, 2, 0.1, 1, 3.2, 0], { cup: 145 }),
  ing("berries_frozen", "Frozen mixed berries, unsweetened", "frozen", [50, 0.7, 12, 0.4, 3.5, 0, 1, 7.5, 0], { cup: 140 }),

  // -------------------------------------------------------------------------
  // Canned goods & broths
  // -------------------------------------------------------------------------
  ing("diced_tomatoes_nsa", "Diced tomatoes, no salt added (14.5-oz can)", "canned", [21, 0.8, 4.4, 0.3, 1, 0, 10, 2.6, 0], { can: 411, cup: 240 }),
  ing("crushed_tomatoes", "Crushed tomatoes (28-oz can)", "canned", [32, 1.6, 7.3, 0.3, 1.9, 0, 130, 4.4, 0], { can: 794, cup: 242 }, { source: LABEL }),
  ing("tomato_paste", "Tomato paste", "canned", [82, 4.3, 18.9, 0.5, 4.1, 0.1, 59, 12.2, 0], { tbsp: 16, can: 170 }),
  ing("green_chiles_canned", "Diced green chiles (4-oz can)", "canned", [21, 0.7, 4.6, 0.3, 1.7, 0, 400, 2.4, 0], { can: 113, tbsp: 15 }, { source: LABEL }),
  ing("enchilada_sauce", "Red enchilada sauce (10-oz can)", "canned", [33, 0.8, 5, 1.2, 1, 0.1, 450, 1.5, 0.5], { can: 284, cup: 245 }, { allergens: WG, checkLabel: true, source: LABEL }),
  ing("chicken_broth_low_sodium", "Low-sodium chicken broth", "canned", [6, 0.8, 0.4, 0.2, 0, 0.1, 58, 0.2, 0], { cup: 240, ml: 1, carton: 946 }, { source: LABEL }),
  ing("vegetable_broth_low_sodium", "Low-sodium vegetable broth", "canned", [6, 0.2, 1.2, 0, 0, 0, 58, 0.5, 0], { cup: 240, ml: 1, carton: 946 }, { source: LABEL }),
  ing("beef_broth_low_sodium", "Low-sodium beef broth", "canned", [6, 1.2, 0.2, 0.1, 0, 0, 58, 0, 0], { cup: 240, ml: 1, carton: 946 }, { source: LABEL }),

  // -------------------------------------------------------------------------
  // Condiments & sauces
  // -------------------------------------------------------------------------
  ing("marinara_sauce", "Marinara / pasta sauce, jarred (choose lower sodium)", "condiments", [56, 1.6, 8.8, 1.6, 1.6, 0.2, 380, 5.6, 1.5], { cup: 250, tbsp: 16, jar: 680 }, { checkLabel: true, source: LABEL }),
  ing("pizza_sauce", "Pizza sauce", "condiments", [40, 1.4, 7, 0.8, 1.6, 0.1, 380, 4, 1], { cup: 250, tbsp: 16, jar: 396 }, { source: LABEL }),
  ing("salsa", "Salsa, jarred", "condiments", [29, 1.5, 6.6, 0.2, 1.8, 0, 700, 4, 0], { cup: 260, tbsp: 16, jar: 454 }, { source: LABEL }),
  ing("light_mayo", "Light mayonnaise", "condiments", [233, 0.5, 6.7, 23, 0, 3.3, 830, 1.5, 1.5], { tbsp: 15, tsp: 5 }, { allergens: ["egg"], source: LABEL }),
  ing("dijon_mustard", "Dijon mustard", "condiments", [66, 4, 5.8, 3.3, 3.3, 0.2, 2400, 1, 0], { tbsp: 15, tsp: 5 }, { source: LABEL }),
  ing("ketchup", "Ketchup", "condiments", [101, 1, 27.4, 0.1, 0.3, 0, 907, 21.3, 18], { tbsp: 17, tsp: 5.7 }),
  ing("bbq_sauce", "Barbecue sauce", "condiments", [172, 0.8, 41, 0.6, 0.6, 0.1, 830, 33, 32], { tbsp: 17, cup: 280 }, { checkLabel: true, source: LABEL }),
  ing("soy_sauce_low_sodium", "Low-sodium soy sauce", "condiments", [60, 8, 5.6, 0.1, 0.8, 0, 3330, 1.7, 0.4], { tbsp: 16, tsp: 5.3, ml: 1.1 }, { allergens: ["soy", "wheat", "gluten"], source: LABEL }),
  ing("rice_vinegar", "Rice vinegar, unseasoned", "condiments", [18, 0, 0.1, 0, 0, 0, 1, 0, 0], { tbsp: 15, tsp: 5, ml: 1 }),
  ing("red_wine_vinegar", "Red wine vinegar", "condiments", [19, 0, 0.3, 0, 0, 0, 8, 0, 0], { tbsp: 15, tsp: 5, ml: 1 }),

  // -------------------------------------------------------------------------
  // Pantry: oils, sweeteners, baking, seeds
  // -------------------------------------------------------------------------
  ing("olive_oil", "Olive oil (extra-virgin)", "pantry", [884, 0, 0, 100, 0, 13.8, 2, 0, 0], { tbsp: 13.5, tsp: 4.5, cup: 216, ml: 0.92 }),
  ing("canola_oil", "Canola oil", "pantry", [884, 0, 0, 100, 0, 7.4, 0, 0, 0], { tbsp: 14, tsp: 4.7, cup: 218, ml: 0.92 }),
  ing("cooking_spray", "Cooking spray (canola or olive oil); 1 spray = about a 1-second spray", "pantry", [792, 0, 0, 88, 0, 7, 0, 0, 0], { spray: 0.8 }, { source: LABEL }),
  ing("sesame_oil", "Toasted sesame oil", "pantry", [884, 0, 0, 100, 0, 14.2, 0, 0, 0], { tsp: 4.5, tbsp: 13.6 }, { allergens: ["sesame"] }),
  ing("honey", "Honey", "pantry", [304, 0.3, 82.4, 0, 0.2, 0, 4, 82.1, 82.1], { tbsp: 21, tsp: 7, cup: 340 }),
  ing("maple_syrup", "Pure maple syrup", "pantry", [260, 0, 67, 0.1, 0, 0, 12, 60.5, 60.5], { tbsp: 20, tsp: 6.7, cup: 315 }),
  ing("cornstarch", "Cornstarch", "pantry", [381, 0.3, 91.3, 0.1, 0.9, 0, 9, 0, 0], { tbsp: 8, tsp: 2.7 }),
  ing("baking_powder", "Baking powder", "pantry", [53, 0, 27.7, 0, 0.2, 0, 10600, 0, 0], { tsp: 4.6, tbsp: 13.8 }),
  ing("cocoa_powder", "Unsweetened cocoa powder", "pantry", [228, 19.6, 57.9, 13.7, 37, 8.1, 21, 1.8, 0], { tbsp: 5.4, cup: 86 }, { checkLabel: true }),
  ing("chocolate_chips", "Semi-sweet chocolate chips (choose a nut-free-facility brand)", "pantry", [479, 4.2, 63.9, 30, 5.9, 17.8, 11, 54.5, 54], { tbsp: 10.5, cup: 168 }, { allergens: ["milk", "soy"], checkLabel: true }),
  ing("vanilla_extract", "Vanilla extract", "pantry", [288, 0.1, 12.7, 0.1, 0, 0, 9, 12.7, 12.7], { tsp: 4.2, tbsp: 13 }),
  ing("sesame_seeds", "Sesame seeds", "pantry", [573, 17.7, 23.4, 49.7, 11.8, 7, 11, 0.3, 0], { tbsp: 9, tsp: 3 }, { allergens: ["sesame"], checkLabel: true }),
  ing("chia_seeds", "Chia seeds", "pantry", [486, 16.5, 42.1, 30.7, 34.4, 3.3, 16, 0, 0], { tbsp: 12, tsp: 4 }, { checkLabel: true }),
  ing("ground_flaxseed", "Ground flaxseed (flax meal)", "pantry", [534, 18.3, 28.9, 42.2, 27.3, 3.7, 30, 1.6, 0], { tbsp: 7, tsp: 2.3 }, { checkLabel: true }),
  ing("tahini", "Tahini (sesame paste)", "pantry", [595, 17, 21.2, 53.8, 9.3, 7.5, 35, 0.5, 0], { tbsp: 15, tsp: 5 }, { allergens: ["sesame"], checkLabel: true }),

  // -------------------------------------------------------------------------
  // Spices & seasonings
  // -------------------------------------------------------------------------
  ing("salt", "Table salt", "spices", [0, 0, 0, 0, 0, 0, 38758, 0, 0], { tsp: 6, tbsp: 18 }),
  ing("black_pepper", "Ground black pepper", "spices", [251, 10.4, 64, 3.3, 25.3, 1.4, 20, 0.6, 0], { tsp: 2.3 }),
  ing("chili_powder", "Chili powder", "spices", [282, 13.5, 49.7, 14.3, 34.8, 2.5, 1640, 7.2, 0], { tsp: 2.7, tbsp: 8 }, { checkLabel: true }),
  ing("cumin", "Ground cumin", "spices", [375, 17.8, 44.2, 22.3, 10.5, 1.5, 168, 2.3, 0], { tsp: 2.1, tbsp: 6.3 }),
  ing("paprika", "Paprika", "spices", [282, 14.1, 54, 12.9, 34.9, 2.1, 68, 10.3, 0], { tsp: 2.3, tbsp: 6.9 }),
  ing("smoked_paprika", "Smoked paprika", "spices", [282, 14.1, 54, 12.9, 34.9, 2.1, 68, 10.3, 0], { tsp: 2.3, tbsp: 6.9 }),
  ing("garlic_powder", "Garlic powder", "spices", [331, 16.6, 72.7, 0.7, 9, 0.2, 60, 2.4, 0], { tsp: 3.1, tbsp: 9.3 }),
  ing("onion_powder", "Onion powder", "spices", [341, 10.4, 79.1, 1, 15.2, 0.2, 73, 6.6, 0], { tsp: 2.4, tbsp: 7.2 }),
  ing("italian_seasoning", "Italian seasoning (dried herb blend)", "spices", [271, 9, 64, 4.3, 40, 1.6, 25, 4, 0], { tsp: 1, tbsp: 3 }, { checkLabel: true }),
  ing("oregano_dried", "Dried oregano", "spices", [265, 9, 68.9, 4.3, 42.5, 1.6, 25, 4.1, 0], { tsp: 1, tbsp: 3 }),
  ing("thyme_dried", "Dried thyme", "spices", [276, 9.1, 63.9, 7.4, 37, 2.7, 55, 1.7, 0], { tsp: 1, tbsp: 3 }),
  ing("basil_dried", "Dried basil", "spices", [233, 23, 47.8, 4.1, 37.7, 2.2, 76, 1.7, 0], { tsp: 0.7, tbsp: 2.1 }),
  ing("bay_leaf", "Bay leaves", "spices", [313, 7.6, 75, 8.4, 26.3, 2.3, 23, 0, 0], { each: 0.2 }),
  ing("cinnamon", "Ground cinnamon", "spices", [247, 4, 80.6, 1.2, 53.1, 0.3, 10, 2.2, 0], { tsp: 2.6, tbsp: 7.8 }),
  ing("taco_seasoning_low_sodium", "Taco seasoning, reduced sodium", "spices", [290, 6, 55, 5, 10, 0.8, 4500, 10, 8], { tsp: 2.7, tbsp: 8, packet: 28 }, { checkLabel: true, source: LABEL }),
  ing("red_pepper_flakes", "Crushed red pepper flakes", "spices", [318, 12, 56.6, 17.3, 27.2, 3.3, 30, 10.3, 0], { tsp: 1.8 }),
  ing("ginger_ground", "Ground ginger", "spices", [335, 9, 71.6, 4.2, 14.1, 2.6, 27, 3.4, 0], { tsp: 1.8, tbsp: 5.4 }),
];

export const INGREDIENTS: Record<string, IngredientInfo> = Object.fromEntries(LIST.map((i) => [i.key, i]));

export function getIngredient(key: string): IngredientInfo | undefined {
  return INGREDIENTS[key];
}
