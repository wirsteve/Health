/**
 * Everyday foods and meals as people describe them in plain language
 * ("two slices of pepperoni pizza", "a glass of milk", "large fries").
 *
 * Nutrients apply to the default `portion`. `unitMultipliers` scale other
 * units relative to that default. Values are rounded approximations from USDA
 * data or typical chain-restaurant / packaged-label figures; restaurant and
 * homemade dishes vary a lot, which `portionUncertain` flags.
 *
 * Allergen tags: milk, egg, wheat, soy, fish, shellfish, sesame, peanut, tree_nut, gluten.
 * Items containing peanuts or tree nuts are included so the app can WARN about them.
 */
import type { CommonFood } from "../types";

const USDA = "USDA FNDDS (approx.)";
const FDC = "USDA FoodData Central (approx.)";
const CHAIN = "Typical chain restaurant (approx.)";
const LABEL = "Typical packaged-product label (approx.)";
const HOME = "Typical home recipe (approx.)";

// Allergen shorthands
const WHEAT = ["wheat", "gluten"];
const MILK = ["milk"];
const EGG = ["egg"];

/** [kcal, protein g, carbs g, fat g, fiber g, sat fat g, sodium mg, sugar g, added sugar g] */
type NV = [number, number, number, number, number, number, number, number, number];

interface Opts {
  uncertain?: boolean;
  allergens?: string[];
  checkLabel?: boolean;
  source?: string;
  grams?: number;
}

function food(
  key: string,
  name: string,
  aliases: string[],
  portion: [unit: string, description: string],
  unitMultipliers: Record<string, number>,
  n: NV,
  o: Opts = {},
): CommonFood {
  const [kcal, proteinG, carbsG, fatG, fiberG, satFatG, sodiumMg, sugarG, addedSugarG] = n;
  const f: CommonFood = {
    key,
    name,
    aliases,
    portion: { unit: portion[0], description: portion[1], ...(o.grams !== undefined ? { grams: o.grams } : {}) },
    unitMultipliers,
    nutrients: { kcal, proteinG, carbsG, fatG, fiberG, satFatG, sodiumMg, sugarG, addedSugarG },
    portionUncertain: o.uncertain ?? false,
    allergens: [...new Set(o.allergens ?? [])],
    source: o.source ?? USDA,
  };
  if (o.checkLabel) f.checkLabel = true;
  return f;
}

const CUP_LIQUID = { cup: 1, glass: 1, oz: 0.125, "fl oz": 0.125 };

export const COMMON_FOODS: CommonFood[] = [
  // ---------------------------------------------------------------- Pizza
  food(
    "cheese_pizza_slice",
    "Cheese pizza, regular crust (1 slice of a 14-inch pie)",
    ["cheese pizza", "slice of cheese pizza", "slice of pizza", "pizza slice", "pizza", "plain pizza", "slices of pizza"],
    ["slice", "1 slice, 1/8 of a 14-inch regular-crust pizza"],
    { slice: 1, piece: 1, pie: 8, pizza: 8 },
    [285, 12, 36, 10, 2.5, 4.8, 640, 3.8, 1],
    { uncertain: true, allergens: [...WHEAT, ...MILK], source: CHAIN, grams: 107 },
  ),
  food(
    "pepperoni_pizza_slice",
    "Pepperoni pizza, regular crust (1 slice of a 14-inch pie)",
    ["pepperoni pizza", "slice of pepperoni pizza", "slices of pepperoni pizza", "pepperoni pizza slice", "pepperoni slice", "pepperoni"],
    ["slice", "1 slice, 1/8 of a 14-inch regular-crust pizza"],
    { slice: 1, piece: 1, pie: 8, pizza: 8 },
    [313, 13, 35, 13, 2.5, 5.3, 760, 3.8, 1],
    { uncertain: true, allergens: [...WHEAT, ...MILK], source: CHAIN, grams: 111 },
  ),

  // ---------------------------------------------------------------- Milk & dairy drinks
  food(
    "milk_whole",
    "Whole milk",
    ["whole milk", "glass of whole milk", "cup of whole milk", "vitamin d milk"],
    ["cup", "1 cup (8 fl oz)"],
    CUP_LIQUID,
    [149, 7.7, 11.7, 7.9, 0, 4.6, 105, 12.3, 0],
    { allergens: MILK, source: FDC, grams: 244 },
  ),
  food(
    "milk_2pct",
    "2% reduced-fat milk",
    ["milk", "glass of milk", "cup of milk", "2% milk", "2 percent milk", "reduced fat milk", "glass of 2% milk"],
    ["cup", "1 cup (8 fl oz)"],
    CUP_LIQUID,
    [122, 8.1, 11.7, 4.8, 0, 3.1, 115, 12.3, 0],
    { allergens: MILK, source: FDC, grams: 244 },
  ),
  food(
    "milk_1pct",
    "1% low-fat milk",
    ["1% milk", "1 percent milk", "low fat milk", "lowfat milk", "glass of 1% milk"],
    ["cup", "1 cup (8 fl oz)"],
    CUP_LIQUID,
    [102, 8.2, 12.2, 2.4, 0, 1.5, 107, 12.7, 0],
    { allergens: MILK, source: FDC, grams: 244 },
  ),
  food(
    "milk_skim",
    "Skim (fat-free) milk",
    ["skim milk", "nonfat milk", "non fat milk", "fat free milk", "glass of skim milk"],
    ["cup", "1 cup (8 fl oz)"],
    CUP_LIQUID,
    [83, 8.3, 12.2, 0.2, 0, 0.1, 103, 12.5, 0],
    { allergens: MILK, source: FDC, grams: 245 },
  ),
  food(
    "chocolate_milk",
    "Chocolate milk, low-fat",
    ["chocolate milk", "glass of chocolate milk"],
    ["cup", "1 cup (8 fl oz)"],
    CUP_LIQUID,
    [158, 8, 26, 2.5, 1, 1.5, 150, 24, 12],
    { allergens: MILK, source: FDC, grams: 250 },
  ),
  food(
    "almond_milk_unsweetened",
    "Almond milk, unsweetened",
    ["almond milk", "unsweetened almond milk", "glass of almond milk"],
    ["cup", "1 cup (8 fl oz)"],
    CUP_LIQUID,
    [35, 1, 1.5, 2.5, 0.5, 0.2, 170, 0, 0],
    { allergens: ["tree_nut"], checkLabel: true, source: LABEL, grams: 240 },
  ),
  food(
    "oat_milk",
    "Oat milk, original",
    ["oat milk", "glass of oat milk"],
    ["cup", "1 cup (8 fl oz)"],
    CUP_LIQUID,
    [120, 3, 16, 5, 2, 0.5, 100, 7, 7],
    { checkLabel: true, source: LABEL, grams: 240 },
  ),

  // ---------------------------------------------------------------- Eggs
  food(
    "egg_fried",
    "Fried egg (1 large, cooked in a little oil or butter)",
    ["fried egg", "fried eggs", "over easy egg", "over easy eggs", "sunny side up egg", "sunny side up eggs"],
    ["each", "1 large egg"],
    { egg: 1, each: 1 },
    [90, 6.3, 0.4, 7, 0, 2, 95, 0.2, 0],
    { allergens: EGG, grams: 46 },
  ),
  food(
    "eggs_scrambled",
    "Scrambled eggs (2 large, with a splash of milk and butter)",
    ["scrambled eggs", "scrambled egg", "plate of scrambled eggs"],
    ["serving", "2 large eggs, scrambled"],
    { serving: 1, egg: 0.5, cup: 1.4 },
    [200, 13.5, 2.2, 15, 0, 4.5, 340, 1.8, 0],
    { allergens: [...EGG, ...MILK], grams: 122 },
  ),
  food(
    "egg_hard_boiled",
    "Hard-boiled egg (1 large)",
    ["hard boiled egg", "hard boiled eggs", "boiled egg", "boiled eggs", "egg", "eggs", "soft boiled egg"],
    ["each", "1 large egg"],
    { egg: 1, each: 1 },
    [78, 6.3, 0.6, 5.3, 0, 1.6, 62, 0.6, 0],
    { allergens: EGG, grams: 50 },
  ),
  food(
    "omelet_cheese_2egg",
    "Cheese omelet (2 eggs)",
    ["omelet", "omelette", "cheese omelet", "cheese omelette", "2 egg omelet"],
    ["each", "1 omelet made with 2 eggs and cheese"],
    { omelet: 1, omelette: 1, each: 1 },
    [300, 19, 2, 24, 0, 11, 450, 1, 0],
    { uncertain: true, allergens: [...EGG, ...MILK], source: HOME },
  ),

  // ---------------------------------------------------------------- Bread & breakfast staples
  food(
    "toast_white",
    "Toast or sliced bread, white (1 slice, plain)",
    ["toast", "white toast", "slice of toast", "piece of toast", "white bread", "slice of bread", "bread"],
    ["slice", "1 slice"],
    { slice: 1, piece: 1 },
    [75, 2.6, 14, 1, 0.8, 0.2, 140, 1.5, 1.2],
    { allergens: WHEAT, grams: 27 },
  ),
  food(
    "toast_whole_wheat",
    "Whole-wheat toast or bread (1 slice, plain)",
    ["wheat toast", "whole wheat toast", "whole grain toast", "wheat bread", "whole wheat bread", "whole grain bread"],
    ["slice", "1 slice"],
    { slice: 1, piece: 1 },
    [80, 4, 14, 1.1, 2, 0.2, 145, 1.6, 1.2],
    { allergens: WHEAT, grams: 30 },
  ),
  food(
    "bagel_plain",
    "Bagel, plain (medium, bakery-style)",
    ["bagel", "plain bagel", "everything bagel"],
    ["each", "1 medium bagel (about 4 inches)"],
    { bagel: 1, each: 1, half: 0.5 },
    [280, 11, 55, 1.7, 2.4, 0.4, 470, 6, 5],
    { uncertain: true, allergens: WHEAT, grams: 105 },
  ),
  food(
    "bagel_cream_cheese",
    "Bagel with cream cheese",
    ["bagel with cream cheese", "bagel and cream cheese", "bagel w cream cheese"],
    ["each", "1 medium bagel with 2 tbsp cream cheese"],
    { bagel: 1, each: 1, half: 0.5 },
    [380, 13, 57, 11.5, 2.4, 6, 560, 8, 5],
    { uncertain: true, allergens: [...WHEAT, ...MILK] },
  ),
  food(
    "english_muffin",
    "English muffin, plain",
    ["english muffin", "english muffins"],
    ["each", "1 English muffin"],
    { each: 1, muffin: 1, half: 0.5 },
    [135, 4.5, 26, 1, 2, 0.1, 240, 2, 2],
    { allergens: WHEAT, grams: 57 },
  ),
  food(
    "cereal_bowl_with_milk",
    "Bowl of sweetened cereal with 2% milk",
    ["cereal", "bowl of cereal", "cereal with milk", "breakfast cereal", "cereal and milk"],
    ["bowl", "1.5 cups cereal with 1 cup 2% milk"],
    { bowl: 1, serving: 1 },
    [292, 11, 50, 5.8, 2, 3.1, 365, 24, 11],
    { uncertain: true, allergens: [...MILK, ...WHEAT], checkLabel: true },
  ),
  food(
    "oatmeal_plain",
    "Oatmeal, made with water (plain)",
    ["oatmeal", "bowl of oatmeal", "oats", "porridge", "plain oatmeal", "steel cut oats", "rolled oats"],
    ["cup", "1 cup cooked"],
    { cup: 1, bowl: 1.5 },
    [166, 5.9, 28, 3.6, 4, 0.6, 115, 0.6, 0],
    { grams: 234 },
  ),
  food(
    "oatmeal_instant_flavored",
    "Instant oatmeal packet, flavored (prepared)",
    ["instant oatmeal", "oatmeal packet", "flavored oatmeal", "maple oatmeal", "packet of oatmeal", "maple and brown sugar oatmeal"],
    ["packet", "1 packet, prepared with water"],
    { packet: 1, pack: 1 },
    [160, 4, 32, 2, 3, 0.4, 250, 12, 11],
    { checkLabel: true, source: LABEL },
  ),
  food(
    "pancakes_3",
    "Pancakes, plain (3 medium, no syrup or butter)",
    ["pancakes", "pancake", "stack of pancakes", "short stack", "buttermilk pancakes", "flapjacks"],
    ["serving", "3 medium pancakes (about 5 inch)"],
    { serving: 1, stack: 1, pancake: 1 / 3 },
    [350, 9, 50, 12, 1.5, 2.7, 720, 9, 7],
    { uncertain: true, allergens: [...WHEAT, ...MILK, ...EGG] },
  ),
  food(
    "pancake_syrup",
    "Pancake or maple syrup",
    ["syrup", "maple syrup", "pancake syrup"],
    ["serving", "1/4 cup (4 tbsp)"],
    { serving: 1, tbsp: 0.25, cup: 4 },
    [210, 0, 53, 0, 0, 0, 50, 40, 40],
    { uncertain: true },
  ),
  food(
    "waffles_frozen",
    "Frozen toaster waffles (2)",
    ["waffle", "waffles", "toaster waffles", "frozen waffles", "eggo", "eggos"],
    ["serving", "2 toaster waffles, plain"],
    { serving: 1, waffle: 0.5 },
    [180, 4, 28, 6, 1, 1.3, 400, 3, 3],
    { allergens: [...WHEAT, ...MILK, ...EGG, "soy"], checkLabel: true, source: LABEL },
  ),
  food(
    "waffle_belgian",
    "Belgian waffle, restaurant (plain)",
    ["belgian waffle", "restaurant waffle", "big waffle"],
    ["each", "1 waffle, about 7 inches"],
    { each: 1, waffle: 1 },
    [410, 10, 50, 19, 2, 8, 800, 8, 6],
    { uncertain: true, allergens: [...WHEAT, ...MILK, ...EGG], source: CHAIN },
  ),
  food(
    "french_toast_2",
    "French toast (2 slices, no syrup)",
    ["french toast"],
    ["serving", "2 slices"],
    { serving: 1, slice: 0.5, piece: 0.5 },
    [300, 11, 32, 14, 1.5, 4, 450, 8, 4],
    { uncertain: true, allergens: [...WHEAT, ...MILK, ...EGG], source: HOME },
  ),
  food(
    "bacon_3_slices",
    "Bacon, pan-fried (3 slices)",
    ["bacon", "strips of bacon", "slices of bacon", "bacon strips"],
    ["serving", "3 medium slices, cooked"],
    { serving: 1, slice: 1 / 3, strip: 1 / 3, piece: 1 / 3 },
    [130, 9, 0.4, 10, 0, 3.4, 580, 0, 0],
    { grams: 24 },
  ),
  food(
    "sausage_2_links",
    "Pork breakfast sausage (2 links or 1 patty)",
    ["sausage", "sausages", "sausage links", "sausage patty", "breakfast sausage"],
    ["serving", "2 small links or 1 patty"],
    { serving: 1, link: 0.5, patty: 1 },
    [170, 9, 1, 14, 0, 4.6, 400, 0.5, 0],
    { uncertain: true, grams: 48 },
  ),
  food(
    "hash_browns",
    "Hash browns (fast-food patty)",
    ["hash browns", "hash brown", "hashbrowns", "hashbrown"],
    ["each", "1 patty"],
    { each: 1, patty: 1 },
    [150, 1.5, 15, 9, 1.5, 1.5, 310, 0.2, 0],
    { uncertain: true, source: CHAIN, grams: 55 },
  ),
  food(
    "breakfast_sandwich",
    "Breakfast sandwich (egg, cheese and sausage on an English muffin)",
    ["breakfast sandwich", "egg sandwich", "egg and cheese sandwich", "sausage egg and cheese", "bacon egg and cheese", "egg mcmuffin", "sausage mcmuffin", "egg and cheese"],
    ["each", "1 sandwich"],
    { each: 1, sandwich: 1 },
    [450, 20, 29, 27, 2, 10, 900, 3, 2],
    { uncertain: true, allergens: [...WHEAT, ...MILK, ...EGG], source: CHAIN },
  ),
  food(
    "breakfast_burrito",
    "Breakfast burrito (fast-food size)",
    ["breakfast burrito"],
    ["each", "1 burrito"],
    { each: 1, burrito: 1 },
    [300, 13, 26, 16, 1, 6, 700, 2, 0],
    { uncertain: true, allergens: [...WHEAT, ...MILK, ...EGG], source: CHAIN },
  ),

  // ---------------------------------------------------------------- Fruit
  food("banana", "Banana (medium)", ["banana", "bananas"], ["each", "1 medium banana (7-8 inch)"], { each: 1, banana: 1 }, [105, 1.3, 27, 0.4, 3.1, 0.1, 1, 14.4, 0], { source: FDC, grams: 118 }),
  food("apple", "Apple (medium)", ["apple", "apples"], ["each", "1 medium apple"], { each: 1, apple: 1 }, [95, 0.5, 25, 0.3, 4.4, 0.1, 2, 19, 0], { source: FDC, grams: 182 }),
  food("orange", "Orange (medium)", ["orange", "oranges", "navel orange", "clementine", "clementines"], ["each", "1 medium orange"], { each: 1, orange: 1 }, [62, 1.2, 15.4, 0.2, 3.1, 0, 0, 12.2, 0], { source: FDC, grams: 131 }),
  food("grapes", "Grapes", ["grapes", "grape", "bunch of grapes"], ["cup", "1 cup"], { cup: 1, handful: 0.5 }, [104, 1.1, 27, 0.2, 1.4, 0.1, 3, 23, 0], { source: FDC, grams: 151 }),
  food("berries_mixed", "Mixed berries", ["berries", "mixed berries", "berry", "cup of berries"], ["cup", "1 cup"], { cup: 1, handful: 0.5 }, [70, 1, 17, 0.4, 4, 0, 1, 11, 0], { source: FDC, grams: 145 }),
  food("strawberries", "Strawberries", ["strawberries", "strawberry"], ["cup", "1 cup whole"], { cup: 1, handful: 0.5 }, [46, 1, 11, 0.4, 2.9, 0, 1, 7, 0], { source: FDC, grams: 144 }),
  food("blueberries", "Blueberries", ["blueberries", "blueberry"], ["cup", "1 cup"], { cup: 1, handful: 0.5 }, [84, 1.1, 21, 0.5, 3.6, 0, 1, 15, 0], { source: FDC, grams: 148 }),

  // ---------------------------------------------------------------- Yogurt & cheese
  food(
    "greek_yogurt_plain",
    "Greek yogurt, plain nonfat",
    ["greek yogurt", "plain greek yogurt", "nonfat greek yogurt", "container of greek yogurt"],
    ["container", "1 single-serve container (5.3-6 oz)"],
    { container: 1, cup: 1.4 },
    [100, 17, 6, 0.7, 0, 0.2, 61, 6, 0],
    { allergens: MILK, source: FDC, grams: 170 },
  ),
  food(
    "greek_yogurt_flavored",
    "Greek yogurt, flavored (vanilla or fruit)",
    ["flavored greek yogurt", "vanilla greek yogurt", "fruit greek yogurt", "strawberry greek yogurt"],
    ["container", "1 single-serve container (5.3 oz)"],
    { container: 1 },
    [130, 12, 16, 2, 0, 1.3, 50, 14, 9],
    { allergens: MILK, checkLabel: true, source: LABEL, grams: 150 },
  ),
  food(
    "yogurt_flavored",
    "Yogurt, regular low-fat fruit-flavored",
    ["yogurt", "fruit yogurt", "flavored yogurt", "strawberry yogurt", "vanilla yogurt", "cup of yogurt", "yoplait"],
    ["container", "1 container (6 oz)"],
    { container: 1 },
    [170, 7, 32, 2, 0, 1.2, 100, 29, 18],
    { allergens: MILK, checkLabel: true, source: LABEL, grams: 170 },
  ),
  food("cottage_cheese", "Cottage cheese, low-fat", ["cottage cheese"], ["serving", "1/2 cup"], { serving: 1, cup: 2 }, [90, 12, 5, 2.5, 0, 1.5, 400, 4, 0], { allergens: MILK, source: FDC, grams: 113 }),
  food("string_cheese", "String cheese (mozzarella stick, part-skim)", ["cheese stick", "string cheese", "mozzarella string cheese", "cheese sticks"], ["each", "1 stick (1 oz)"], { each: 1, stick: 1 }, [80, 7, 1, 5, 0, 3, 200, 0, 0], { allergens: MILK, source: LABEL, grams: 28 }),
  food("cheddar_cheese", "Cheddar cheese", ["cheese", "cheddar", "cheddar cheese", "slice of cheese", "slice of cheddar"], ["oz", "1 oz (1 thick slice or about 1/4 cup shredded)"], { oz: 1, slice: 1, cup: 4 }, [115, 6.5, 0.4, 9.5, 0, 5.4, 180, 0.1, 0], { allergens: MILK, source: FDC, grams: 28 }),
  food("american_cheese_slice", "American cheese slice", ["american cheese", "slice of american cheese", "kraft single", "kraft singles"], ["slice", "1 slice"], { slice: 1 }, [70, 3.5, 2, 5, 0, 3, 270, 1.5, 0], { allergens: MILK, source: LABEL, grams: 21 }),
  food("cream_cheese", "Cream cheese", ["cream cheese", "schmear"], ["serving", "2 tbsp"], { serving: 1, tbsp: 0.5 }, [100, 1.8, 1.6, 10, 0, 5.7, 90, 1.1, 0], { allergens: MILK, source: FDC, grams: 29 }),

  // ---------------------------------------------------------------- Sandwiches
  food(
    "turkey_sandwich",
    "Turkey sandwich (deli turkey, lettuce, tomato, mustard)",
    ["turkey sandwich", "sandwich", "deli sandwich", "turkey on wheat", "turkey and cheese sandwich"],
    ["each", "1 sandwich on 2 slices of bread with 3 oz deli turkey"],
    { each: 1, sandwich: 1, half: 0.5 },
    [300, 22, 36, 6, 3, 1.5, 1100, 6, 4],
    { uncertain: true, allergens: WHEAT, source: HOME },
  ),
  food(
    "ham_cheese_sandwich",
    "Ham and cheese sandwich",
    ["ham and cheese", "ham and cheese sandwich", "ham sandwich", "ham n cheese"],
    ["each", "1 sandwich"],
    { each: 1, sandwich: 1, half: 0.5 },
    [360, 22, 33, 15, 2, 6.5, 1300, 5, 3],
    { uncertain: true, allergens: [...WHEAT, ...MILK], source: HOME },
  ),
  food(
    "grilled_cheese",
    "Grilled cheese sandwich",
    ["grilled cheese", "grilled cheese sandwich"],
    ["each", "1 sandwich (2 slices white bread, 2 slices American cheese, butter)"],
    { each: 1, sandwich: 1, half: 0.5 },
    [400, 15, 30, 25, 1.5, 13, 1000, 5, 3],
    { uncertain: true, allergens: [...WHEAT, ...MILK], source: HOME },
  ),
  food(
    "pbj_sandwich",
    "Peanut butter and jelly sandwich",
    ["pb and j", "pbj", "pb&j", "peanut butter and jelly", "peanut butter and jelly sandwich", "peanut butter jelly sandwich", "pb and j sandwich", "peanut butter sandwich"],
    ["each", "1 sandwich (2 slices white bread, 2 tbsp peanut butter, 1 tbsp jelly)"],
    { each: 1, sandwich: 1, half: 0.5 },
    [390, 13, 50, 17, 4, 3.3, 450, 19, 15],
    { uncertain: true, allergens: ["peanut", ...WHEAT], source: HOME },
  ),
  food(
    "blt_sandwich",
    "BLT sandwich (bacon, lettuce, tomato, mayo)",
    ["blt", "blt sandwich", "bacon lettuce and tomato"],
    ["each", "1 sandwich on toasted bread"],
    { each: 1, sandwich: 1, half: 0.5 },
    [400, 14, 30, 25, 2, 6, 900, 5, 3],
    { uncertain: true, allergens: [...WHEAT, ...EGG], source: HOME },
  ),
  food(
    "tuna_salad_sandwich",
    "Tuna salad sandwich",
    ["tuna sandwich", "tuna salad sandwich", "tuna melt"],
    ["each", "1 sandwich"],
    { each: 1, sandwich: 1, half: 0.5 },
    [420, 22, 30, 23, 2, 3.5, 750, 5, 3],
    { uncertain: true, allergens: [...WHEAT, ...EGG, "fish"], source: HOME },
  ),
  food(
    "sub_6in_turkey",
    "6-inch turkey sub (chain sandwich shop, with veggies)",
    ["sub", "sub sandwich", "6 inch sub", "six inch sub", "turkey sub", "subway sandwich", "hoagie"],
    ["each", "1 six-inch sub"],
    { each: 1, sub: 1, footlong: 2 },
    [280, 18, 46, 3.5, 5, 1, 760, 7, 5],
    { uncertain: true, allergens: WHEAT, source: CHAIN },
  ),
  food(
    "sub_12in_italian",
    "12-inch Italian sub (cold cuts, cheese, oil)",
    ["footlong", "foot long", "12 inch sub", "italian sub", "italian hoagie", "footlong sub", "cold cut sub"],
    ["each", "1 twelve-inch sub"],
    { each: 1, sub: 1, half: 0.5 },
    [960, 44, 92, 46, 6, 17, 3000, 12, 8],
    { uncertain: true, allergens: [...WHEAT, ...MILK], source: CHAIN },
  ),

  // ---------------------------------------------------------------- Spreads
  food("peanut_butter", "Peanut butter", ["peanut butter", "pb", "spoonful of peanut butter"], ["serving", "2 tbsp"], { serving: 1, tbsp: 0.5, spoonful: 0.5 }, [190, 7, 7, 16, 2, 3.3, 140, 3, 2], { allergens: ["peanut"], source: FDC, grams: 32 }),
  food("jelly", "Jelly or jam", ["jelly", "jam", "grape jelly", "strawberry jam"], ["tbsp", "1 tbsp"], { tbsp: 1, tsp: 1 / 3 }, [50, 0, 13, 0, 0.2, 0, 5, 10, 10], { source: FDC, grams: 20 }),

  // ---------------------------------------------------------------- Burgers & fast food
  food(
    "burger_fast_food_single",
    "Fast-food cheeseburger (single small patty)",
    ["burger", "hamburger", "cheeseburger", "fast food burger", "single cheeseburger", "single burger", "plain burger"],
    ["each", "1 burger"],
    { each: 1, burger: 1 },
    [300, 15, 33, 13, 1.5, 6, 720, 7, 6],
    { uncertain: true, allergens: [...WHEAT, ...MILK, "soy", "sesame"], source: CHAIN },
  ),
  food(
    "burger_quarter_pound",
    "Fast-food quarter-pound cheeseburger",
    ["quarter pounder", "quarter pound burger", "quarter pounder with cheese", "big burger", "whopper"],
    ["each", "1 burger"],
    { each: 1, burger: 1 },
    [520, 30, 42, 26, 2.5, 12, 1110, 10, 9],
    { uncertain: true, allergens: [...WHEAT, ...MILK, "soy", "sesame"], source: CHAIN },
  ),
  food(
    "burger_fast_food_double",
    "Fast-food double cheeseburger",
    ["double cheeseburger", "double burger", "double hamburger"],
    ["each", "1 burger"],
    { each: 1, burger: 1 },
    [450, 25, 34, 24, 1.5, 11, 1100, 7, 6],
    { uncertain: true, allergens: [...WHEAT, ...MILK, "soy", "sesame"], source: CHAIN },
  ),
  food(
    "burger_homemade",
    "Homemade burger (4 oz 80/20 beef patty on a bun)",
    ["homemade burger", "burger at home", "grilled burger", "backyard burger", "homemade hamburger"],
    ["each", "1 burger with lettuce, tomato and ketchup"],
    { each: 1, burger: 1 },
    [480, 27, 28, 27, 1.5, 10, 550, 7, 5],
    { uncertain: true, allergens: WHEAT, source: HOME },
  ),
  food("fries_small", "French fries, small (fast food)", ["small fries", "small french fries", "small fry", "small order of fries"], ["order", "1 small order"], { order: 1, each: 1 }, [220, 3, 29, 10, 2.7, 1.5, 180, 0.2, 0], { uncertain: true, source: CHAIN, grams: 71 }),
  food("fries_medium", "French fries, medium (fast food)", ["fries", "french fries", "medium fries", "medium french fries", "order of fries", "side of fries"], ["order", "1 medium order"], { order: 1, each: 1 }, [320, 4.5, 43, 15, 4, 2, 260, 0.3, 0], { uncertain: true, source: CHAIN, grams: 111 }),
  food("fries_large", "French fries, large (fast food)", ["large fries", "large french fries", "large order of fries"], ["order", "1 large order"], { order: 1, each: 1 }, [480, 6, 63, 23, 6, 3, 400, 0.4, 0], { uncertain: true, source: CHAIN, grams: 150 }),
  food(
    "chicken_nuggets_6",
    "Chicken nuggets (6 pieces)",
    ["chicken nuggets", "nuggets", "6 piece nuggets", "6 nuggets", "six nuggets", "6 piece chicken nuggets", "mcnuggets", "6 pc nuggets"],
    ["order", "6 pieces"],
    { order: 1, nugget: 1 / 6, piece: 1 / 6 },
    [250, 14, 15, 15, 1, 2.5, 500, 0, 0],
    { allergens: WHEAT, source: CHAIN },
  ),
  food(
    "chicken_nuggets_10",
    "Chicken nuggets (10 pieces)",
    ["10 piece nuggets", "10 nuggets", "ten nuggets", "10 piece chicken nuggets", "10 pc nuggets", "10 piece mcnuggets"],
    ["order", "10 pieces"],
    { order: 1, nugget: 0.1, piece: 0.1 },
    [420, 23, 25, 25, 1.5, 4, 840, 0, 0],
    { allergens: WHEAT, source: CHAIN },
  ),
  food(
    "chicken_tenders_3",
    "Chicken tenders, breaded and fried (3 pieces)",
    ["chicken tenders", "chicken strips", "chicken fingers", "tenders", "chicken tender"],
    ["order", "3 pieces"],
    { order: 1, piece: 1 / 3, tender: 1 / 3, strip: 1 / 3 },
    [380, 27, 20, 21, 1, 3.5, 1000, 0, 0],
    { uncertain: true, allergens: [...WHEAT, ...EGG, ...MILK], source: CHAIN },
  ),
  food(
    "fried_chicken_breast",
    "Fried chicken breast piece (with skin and breading)",
    ["fried chicken", "fried chicken breast", "piece of fried chicken", "kfc"],
    ["piece", "1 breast piece"],
    { piece: 1, each: 1 },
    [400, 38, 12, 22, 0.5, 5, 1100, 0, 0],
    { uncertain: true, allergens: [...WHEAT, ...EGG, ...MILK], source: CHAIN },
  ),
  food(
    "chicken_sandwich_crispy",
    "Crispy chicken sandwich (fast food)",
    ["chicken sandwich", "crispy chicken sandwich", "fried chicken sandwich", "spicy chicken sandwich", "chick fil a sandwich"],
    ["each", "1 sandwich"],
    { each: 1, sandwich: 1 },
    [520, 28, 48, 23, 2, 4.5, 1200, 7, 5],
    { uncertain: true, allergens: [...WHEAT, ...EGG, ...MILK, "soy"], source: CHAIN },
  ),
  food(
    "chicken_sandwich_grilled",
    "Grilled chicken sandwich (fast food)",
    ["grilled chicken sandwich"],
    ["each", "1 sandwich"],
    { each: 1, sandwich: 1 },
    [380, 32, 40, 9, 3, 2, 900, 8, 6],
    { uncertain: true, allergens: [...WHEAT, ...MILK], source: CHAIN },
  ),
  food(
    "fish_sandwich",
    "Fried fish sandwich (fast food)",
    ["fish sandwich", "filet o fish", "fish fillet sandwich"],
    ["each", "1 sandwich"],
    { each: 1, sandwich: 1 },
    [390, 16, 38, 19, 1.5, 4, 560, 5, 4],
    { uncertain: true, allergens: [...WHEAT, ...MILK, ...EGG, "fish"], source: CHAIN },
  ),
  food(
    "hot_dog",
    "Hot dog with bun",
    ["hot dog", "hotdog", "hot dogs", "hotdogs"],
    ["each", "1 hot dog in a bun, plain"],
    { each: 1, "hot dog": 1 },
    [290, 10.5, 24, 17, 0.8, 6.5, 750, 4, 3],
    { allergens: WHEAT },
  ),
  food(
    "wings_6",
    "Buffalo chicken wings (6, bone-in, fried)",
    ["wings", "chicken wings", "buffalo wings", "hot wings", "6 wings"],
    ["order", "6 wings (no dip)"],
    { order: 1, wing: 1 / 6, piece: 1 / 6 },
    [480, 38, 2, 35, 0.5, 9, 1600, 0.5, 0],
    { uncertain: true, allergens: MILK, source: CHAIN },
  ),

  // ---------------------------------------------------------------- Mexican-style
  food(
    "burrito_chicken_chain",
    "Chicken burrito, chain-style (rice, beans, cheese, sour cream, salsa)",
    ["burrito", "chicken burrito", "chipotle burrito", "big burrito"],
    ["each", "1 large burrito in a flour tortilla"],
    { each: 1, burrito: 1, half: 0.5 },
    [1050, 55, 120, 37, 17, 16, 2300, 6, 0],
    { uncertain: true, allergens: [...WHEAT, ...MILK], source: CHAIN },
  ),
  food(
    "burrito_bowl_chicken",
    "Chicken burrito bowl, chain-style (rice, beans, cheese, sour cream, salsa)",
    ["burrito bowl", "chicken burrito bowl", "chipotle bowl", "chicken bowl"],
    ["bowl", "1 bowl"],
    { bowl: 1, each: 1, half: 0.5 },
    [730, 52, 72, 25, 16, 12, 1900, 6, 0],
    { uncertain: true, allergens: MILK, source: CHAIN },
  ),
  food(
    "bean_burrito",
    "Bean and cheese burrito (fast food)",
    ["bean burrito", "bean and cheese burrito"],
    ["each", "1 burrito"],
    { each: 1, burrito: 1 },
    [350, 13, 54, 9, 8, 3.5, 1000, 3, 0],
    { uncertain: true, allergens: [...WHEAT, ...MILK], source: CHAIN },
  ),
  food(
    "taco_crunchy_beef",
    "Crunchy beef taco (fast food)",
    ["taco", "tacos", "beef taco", "crunchy taco", "hard shell taco", "beef tacos"],
    ["each", "1 taco"],
    { each: 1, taco: 1 },
    [170, 8, 13, 10, 3, 3.5, 300, 1, 0],
    { uncertain: true, allergens: MILK, source: CHAIN },
  ),
  food(
    "taco_soft_chicken",
    "Soft chicken taco",
    ["soft taco", "chicken taco", "chicken tacos", "street taco", "street tacos", "soft tacos"],
    ["each", "1 taco"],
    { each: 1, taco: 1 },
    [200, 14, 18, 8, 2, 3, 400, 1, 0],
    { uncertain: true, allergens: [...WHEAT, ...MILK], source: CHAIN },
  ),
  food(
    "quesadilla_chicken",
    "Chicken quesadilla (restaurant, large flour tortilla)",
    ["quesadilla", "chicken quesadilla", "quesadillas"],
    ["each", "1 restaurant quesadilla (whole)"],
    { each: 1, quesadilla: 1, half: 0.5, wedge: 1 / 6 },
    [760, 45, 50, 40, 3, 20, 1600, 3, 0],
    { uncertain: true, allergens: [...WHEAT, ...MILK], source: CHAIN },
  ),
  food(
    "quesadilla_cheese_home",
    "Cheese quesadilla (homemade, 8-inch tortilla)",
    ["cheese quesadilla", "homemade quesadilla"],
    ["each", "1 quesadilla with 1/2 cup shredded cheese"],
    { each: 1, quesadilla: 1, half: 0.5 },
    [450, 19, 27, 29, 2, 15, 750, 1, 0],
    { uncertain: true, allergens: [...WHEAT, ...MILK], source: HOME },
  ),
  food("tortilla_chips", "Tortilla chips", ["tortilla chips", "chips and salsa", "corn chips", "nacho chips"], ["oz", "1 oz (about 10-12 chips)"], { oz: 1, bag: 1, handful: 1, basket: 4 }, [140, 2, 19, 7, 1.5, 0.8, 120, 0.3, 0], { uncertain: true, grams: 28 }),
  food("salsa", "Salsa", ["salsa", "pico de gallo"], ["serving", "2 tbsp"], { serving: 1, tbsp: 0.5, cup: 8 }, [10, 0.5, 2, 0, 0.6, 0, 200, 1.2, 0], { grams: 32 }),
  food("guacamole", "Guacamole", ["guacamole", "guac"], ["serving", "2 tbsp"], { serving: 1, tbsp: 0.5, cup: 8, side: 2 }, [50, 0.6, 2.7, 4.5, 2, 0.6, 115, 0.2, 0], { grams: 30 }),

  // ---------------------------------------------------------------- Pasta & Italian-American
  food(
    "spaghetti_meat_sauce_home",
    "Spaghetti with meat sauce (home portion)",
    ["spaghetti", "spaghetti with meat sauce", "spaghetti and meat sauce", "pasta with meat sauce", "spaghetti bolognese", "bolognese"],
    ["cup", "1 cup pasta with sauce"],
    { cup: 1, bowl: 2, plate: 2 },
    [330, 15, 40, 11, 3, 3.5, 500, 6, 2],
    { uncertain: true, allergens: WHEAT, source: HOME },
  ),
  food(
    "spaghetti_meat_sauce_restaurant",
    "Spaghetti with meat sauce or meatballs (restaurant plate)",
    ["restaurant spaghetti", "plate of spaghetti", "spaghetti dinner", "spaghetti and meatballs", "spaghetti with meatballs"],
    ["plate", "1 restaurant plate (about 3 cups)"],
    { plate: 1, each: 1, half: 0.5 },
    [900, 40, 110, 30, 9, 11, 1700, 16, 6],
    { uncertain: true, allergens: [...WHEAT, ...MILK, ...EGG], source: CHAIN },
  ),
  food(
    "pasta_marinara",
    "Pasta with marinara (tomato) sauce",
    ["pasta with marinara", "pasta with red sauce", "pasta with tomato sauce", "spaghetti with marinara", "spaghetti with tomato sauce", "marinara pasta", "pasta marinara"],
    ["cup", "1 cup pasta with 1/2 cup marinara"],
    { cup: 1, bowl: 2, plate: 2 },
    [290, 10, 54, 3.5, 5, 0.5, 450, 7, 2],
    { uncertain: true, allergens: WHEAT, source: HOME },
  ),
  food(
    "mac_and_cheese",
    "Macaroni and cheese",
    ["mac and cheese", "macaroni and cheese", "mac n cheese", "mac & cheese", "kraft mac and cheese", "boxed mac and cheese"],
    ["cup", "1 cup"],
    { cup: 1, bowl: 1.5, side: 0.75 },
    [380, 14, 48, 15, 2, 6, 780, 6, 0],
    { uncertain: true, allergens: [...WHEAT, ...MILK] },
  ),
  food(
    "lasagna_meat",
    "Lasagna with meat",
    ["lasagna", "lasagne", "piece of lasagna", "meat lasagna", "slice of lasagna"],
    ["piece", "1 piece (about 3 x 4 inches)"],
    { piece: 1, slice: 1, serving: 1 },
    [400, 24, 36, 18, 3, 9, 900, 8, 2],
    { uncertain: true, allergens: [...WHEAT, ...MILK, ...EGG], grams: 250 },
  ),
  food(
    "chicken_alfredo_restaurant",
    "Chicken fettuccine Alfredo (restaurant plate)",
    ["alfredo", "chicken alfredo", "fettuccine alfredo", "chicken fettuccine alfredo", "fettuccine"],
    ["plate", "1 restaurant plate"],
    { plate: 1, each: 1, half: 0.5 },
    [1300, 70, 95, 70, 5, 40, 2000, 6, 0],
    { uncertain: true, allergens: [...WHEAT, ...MILK, ...EGG], source: CHAIN },
  ),
  food("garlic_bread", "Garlic bread or breadstick", ["garlic bread", "breadstick", "breadsticks", "garlic knot", "garlic knots"], ["piece", "1 slice or breadstick"], { piece: 1, slice: 1, each: 1 }, [160, 4, 20, 7, 1, 2, 270, 1, 0.5], { uncertain: true, allergens: [...WHEAT, ...MILK] }),
  food("pasta_plain", "Pasta, cooked (plain)", ["pasta", "noodles", "plain pasta", "cup of pasta", "penne", "macaroni"], ["cup", "1 cup cooked"], { cup: 1, bowl: 2, plate: 2 }, [220, 8, 43, 1.3, 2.5, 0.3, 1, 0.8, 0], { allergens: WHEAT, source: FDC, grams: 140 }),

  // ---------------------------------------------------------------- Asian-American takeout & sushi
  food("fried_rice", "Chicken or pork fried rice (takeout)", ["fried rice", "chicken fried rice", "pork fried rice", "house fried rice"], ["cup", "1 cup"], { cup: 1, pint: 2, quart: 4, container: 3, order: 3 }, [330, 13, 42, 12, 1.5, 2, 650, 1.5, 0.5], { uncertain: true, allergens: [...EGG, "soy", ...WHEAT], source: CHAIN, grams: 198 }),
  food("lo_mein", "Chicken lo mein (takeout)", ["lo mein", "chicken lo mein", "pork lo mein", "lo mein noodles"], ["cup", "1 cup"], { cup: 1, pint: 2, quart: 4, container: 3, order: 3 }, [310, 13, 40, 11, 3, 2, 850, 4, 2], { uncertain: true, allergens: [...WHEAT, ...EGG, "soy"], source: CHAIN }),
  food("general_tsos_chicken", "General Tso's chicken (takeout)", ["general tsos chicken", "general tso's chicken", "general tso chicken", "general tso", "general tsos", "general tao chicken", "sesame chicken"], ["cup", "1 cup"], { cup: 1, pint: 2, quart: 4, container: 3, order: 3 }, [430, 20, 35, 23, 1, 4, 900, 17, 14], { uncertain: true, allergens: [...WHEAT, "soy", ...EGG], source: CHAIN, grams: 146 }),
  food("orange_chicken", "Orange chicken (takeout)", ["orange chicken"], ["cup", "1 cup"], { cup: 1, pint: 2, container: 3, order: 3 }, [420, 18, 45, 19, 1, 3.5, 650, 18, 16], { uncertain: true, allergens: [...WHEAT, "soy", ...EGG], source: CHAIN }),
  food("egg_roll", "Egg roll or spring roll (fried)", ["egg roll", "egg rolls", "spring roll", "spring rolls"], ["each", "1 roll"], { each: 1, roll: 1 }, [200, 6, 22, 10, 2, 2, 420, 3, 1], { uncertain: true, allergens: [...WHEAT, ...EGG, "soy"], source: CHAIN }),
  food("sushi_california_roll", "California roll (8 pieces)", ["california roll", "sushi", "sushi roll", "california rolls"], ["roll", "1 roll, 8 pieces"], { roll: 1, piece: 0.125 }, [255, 9, 38, 7, 3, 1, 430, 7, 4], { uncertain: true, allergens: ["fish", "shellfish", "sesame", "soy", ...EGG, ...WHEAT], source: CHAIN }),
  food("sushi_spicy_tuna_roll", "Spicy tuna roll (8 pieces)", ["spicy tuna roll", "tuna roll", "spicy tuna"], ["roll", "1 roll, 8 pieces"], { roll: 1, piece: 0.125 }, [290, 24, 26, 11, 3.5, 2, 500, 3, 2], { uncertain: true, allergens: ["fish", "sesame", "soy", ...EGG], source: CHAIN }),
  food("pad_thai", "Pad thai with chicken", ["pad thai", "chicken pad thai"], ["cup", "1 cup"], { cup: 1, plate: 3, order: 3 }, [360, 14, 46, 13, 2, 2, 900, 13, 9], { uncertain: true, allergens: ["peanut", ...EGG, "fish", "soy"], source: CHAIN }),
  food("ramen_instant", "Instant ramen noodles (whole package, prepared)", ["ramen", "instant ramen", "ramen noodles", "cup noodles", "cup of noodles", "top ramen", "maruchan"], ["package", "1 package (3 oz dry) with seasoning"], { package: 1, pack: 1, cup: 0.75 }, [380, 9, 52, 14, 2, 7, 1700, 2, 1], { allergens: [...WHEAT, "soy"], checkLabel: true, source: LABEL }),
  food("pho_beef", "Beef pho (large restaurant bowl)", ["pho", "beef pho", "pho bowl", "bowl of pho"], ["bowl", "1 large bowl"], { bowl: 1, each: 1 }, [500, 30, 65, 12, 2, 4, 2000, 6, 2], { uncertain: true, allergens: ["fish", "soy"], source: CHAIN }),
  food("teriyaki_chicken_bowl", "Teriyaki chicken bowl with rice", ["teriyaki chicken", "chicken teriyaki", "teriyaki bowl", "teriyaki chicken bowl"], ["bowl", "1 bowl"], { bowl: 1, each: 1 }, [650, 38, 85, 15, 3, 4, 1700, 18, 15], { uncertain: true, allergens: [...WHEAT, "soy"], source: CHAIN }),

  // ---------------------------------------------------------------- Salads & soups
  food(
    "caesar_salad_chicken",
    "Chicken Caesar salad with dressing and croutons (restaurant)",
    ["chicken caesar salad", "caesar salad", "chicken caesar", "caesar salad with chicken"],
    ["each", "1 entree salad"],
    { each: 1, salad: 1, bowl: 1, half: 0.5 },
    [590, 40, 20, 40, 4, 9, 1300, 4, 1],
    { uncertain: true, allergens: [...MILK, ...EGG, "fish", ...WHEAT], source: CHAIN },
  ),
  food(
    "garden_salad",
    "Garden salad, no dressing",
    ["salad", "garden salad", "side salad", "green salad", "house salad", "tossed salad"],
    ["each", "1 side salad (about 2 cups)"],
    { each: 1, salad: 1, bowl: 1.5 },
    [35, 2, 7, 0.3, 2.5, 0, 30, 4, 0],
    { uncertain: true },
  ),
  food("chicken_noodle_soup", "Chicken noodle soup", ["chicken noodle soup", "chicken soup", "bowl of chicken noodle soup"], ["cup", "1 cup"], { cup: 1, bowl: 1.5, can: 2.5 }, [80, 6, 9, 2.5, 1, 0.7, 800, 1, 0], { uncertain: true, allergens: [...WHEAT, ...EGG] }),
  food("chili_beef_beans", "Chili with beef and beans", ["chili", "bowl of chili", "chili with beans", "beef chili", "chili con carne"], ["cup", "1 cup"], { cup: 1, bowl: 1.5 }, [290, 18, 26, 13, 7, 5, 1000, 6, 1], { uncertain: true }),
  food("tomato_soup", "Tomato soup", ["tomato soup", "cream of tomato soup"], ["cup", "1 cup"], { cup: 1, bowl: 1.5, can: 2.5 }, [90, 2, 20, 0.7, 1.5, 0.2, 700, 12, 8], { uncertain: true }),

  // ---------------------------------------------------------------- Meat, fish & mains
  food("steak_sirloin", "Sirloin steak, cooked", ["steak", "sirloin", "sirloin steak", "grilled steak", "top sirloin"], ["serving", "6 oz cooked"], { serving: 1, oz: 1 / 6 }, [350, 50, 0, 15, 0, 6, 110, 0, 0], { uncertain: true, source: FDC, grams: 170 }),
  food("chicken_breast_grilled", "Grilled chicken breast", ["grilled chicken", "chicken breast", "grilled chicken breast", "baked chicken", "baked chicken breast", "chicken"], ["serving", "4 oz cooked"], { serving: 1, oz: 0.25, breast: 1.5 }, [190, 35, 0, 4.1, 0, 1.2, 300, 0, 0], { source: FDC, grams: 113 }),
  food("salmon_cooked", "Salmon fillet, cooked", ["salmon", "grilled salmon", "baked salmon", "salmon fillet"], ["serving", "4 oz cooked"], { serving: 1, oz: 0.25, fillet: 1.5 }, [235, 25, 0, 14, 0, 2.8, 70, 0, 0], { allergens: ["fish"], source: FDC, grams: 113 }),
  food("pork_chop", "Pork chop, boneless, cooked", ["pork chop", "pork chops", "grilled pork chop"], ["serving", "4 oz cooked"], { serving: 1, oz: 0.25, chop: 1.25 }, [210, 32, 0, 8.5, 0, 3, 60, 0, 0], { uncertain: true, source: FDC, grams: 113 }),
  food("shrimp_cooked", "Shrimp, cooked", ["shrimp", "grilled shrimp", "boiled shrimp", "shrimp cocktail"], ["serving", "4 oz cooked (about 12 large)"], { serving: 1, oz: 0.25 }, [112, 27, 0.2, 0.3, 0, 0.1, 250, 0, 0], { allergens: ["shellfish"], source: FDC, grams: 113 }),
  food("tuna_canned", "Tuna, canned in water (drained)", ["tuna", "canned tuna", "can of tuna", "tuna fish"], ["can", "1 can (about 4 oz drained)"], { can: 1, oz: 0.25 }, [120, 26, 0, 1, 0, 0.3, 300, 0, 0], { allergens: ["fish"], checkLabel: true, source: FDC }),
  food("meatloaf", "Meatloaf", ["meatloaf", "slice of meatloaf", "meat loaf"], ["slice", "1 slice (about 5 oz)"], { slice: 1, piece: 1 }, [250, 17, 10, 15, 0.5, 6, 500, 4, 2], { uncertain: true, allergens: [...EGG, ...WHEAT], source: HOME }),

  // ---------------------------------------------------------------- Starches & sides
  food("rice_white", "White rice, cooked", ["rice", "white rice", "bowl of rice", "cup of rice", "steamed rice"], ["cup", "1 cup cooked"], { cup: 1, bowl: 1.5, pint: 2 }, [205, 4.3, 45, 0.4, 0.6, 0.1, 2, 0.1, 0], { source: FDC, grams: 158 }),
  food("rice_brown", "Brown rice, cooked", ["brown rice", "cup of brown rice"], ["cup", "1 cup cooked"], { cup: 1, bowl: 1.5 }, [218, 4.5, 46, 1.6, 3.5, 0.3, 2, 0.7, 0], { source: FDC, grams: 195 }),
  food("baked_potato", "Baked potato, plain (medium)", ["baked potato", "potato", "potatoes", "baked potatoes", "plain baked potato"], ["each", "1 medium potato with skin"], { each: 1, potato: 1 }, [161, 4.3, 37, 0.2, 3.8, 0.1, 17, 2, 0], { source: FDC, grams: 173 }),
  food("baked_potato_loaded", "Loaded baked potato (butter, sour cream, cheese, bacon)", ["loaded baked potato", "loaded potato"], ["each", "1 large potato, loaded"], { each: 1, potato: 1 }, [500, 15, 55, 25, 5, 13, 600, 3, 0], { uncertain: true, allergens: MILK, source: CHAIN }),
  food("sweet_potato", "Sweet potato, baked (medium)", ["sweet potato", "sweet potatoes", "baked sweet potato", "yam", "yams"], ["each", "1 medium sweet potato"], { each: 1, potato: 1 }, [103, 2.3, 24, 0.2, 3.8, 0.1, 41, 7.4, 0], { source: FDC, grams: 114 }),
  food("mashed_potatoes", "Mashed potatoes (with milk and butter)", ["mashed potatoes", "mashed potato", "mashed taters"], ["cup", "1 cup"], { cup: 1, scoop: 0.5, side: 0.75 }, [240, 4, 35, 9, 3, 5, 660, 3, 0], { uncertain: true, allergens: MILK, grams: 210 }),
  food("gravy", "Brown gravy", ["gravy", "brown gravy", "turkey gravy"], ["serving", "1/4 cup"], { serving: 1, cup: 4, tbsp: 0.25 }, [40, 1, 4, 2, 0.2, 0.8, 340, 0.5, 0], { uncertain: true, allergens: WHEAT, grams: 60 }),
  food("cornbread", "Cornbread", ["cornbread", "corn bread", "piece of cornbread", "corn muffin"], ["piece", "1 piece (about 2.5 inch square)"], { piece: 1, slice: 1, each: 1 }, [200, 4, 30, 7, 1.5, 2, 370, 10, 9], { uncertain: true, allergens: [...WHEAT, ...MILK, ...EGG] }),
  food("dinner_roll", "Dinner roll", ["dinner roll", "dinner rolls", "roll", "bread roll", "rolls"], ["each", "1 roll"], { each: 1, roll: 1 }, [85, 2.7, 14.6, 1.8, 0.8, 0.4, 145, 1.6, 1.4], { allergens: WHEAT, grams: 28 }),
  food("biscuit", "Biscuit, buttermilk (restaurant-style)", ["biscuit", "biscuits", "buttermilk biscuit"], ["each", "1 medium biscuit"], { each: 1, biscuit: 1 }, [260, 4.5, 30, 13, 1, 6, 680, 3, 2.5], { uncertain: true, allergens: [...WHEAT, ...MILK], source: CHAIN }),

  // ---------------------------------------------------------------- Vegetables
  food("broccoli", "Broccoli, cooked", ["broccoli", "steamed broccoli", "roasted broccoli"], ["cup", "1 cup"], { cup: 1, side: 1 }, [55, 3.7, 11, 0.6, 5.1, 0.1, 64, 2.2, 0], { source: FDC, grams: 156 }),
  food("green_beans", "Green beans, cooked", ["green beans", "string beans", "green bean"], ["cup", "1 cup"], { cup: 1, side: 1 }, [44, 2.4, 10, 0.4, 4, 0.1, 1, 2, 0], { source: FDC, grams: 125 }),
  food("carrots", "Carrots, raw", ["carrots", "carrot", "baby carrots", "carrot sticks"], ["cup", "1 cup chopped or about 12 baby carrots"], { cup: 1, handful: 0.5, carrot: 0.5 }, [52, 1.2, 12, 0.3, 3.6, 0, 88, 6, 0], { source: FDC, grams: 128 }),
  food("salad_greens", "Salad greens (lettuce, spring mix, spinach)", ["salad greens", "lettuce", "spring mix", "spinach", "mixed greens", "romaine"], ["serving", "2 cups"], { serving: 1, cup: 0.5, bowl: 1 }, [15, 1.2, 3, 0.2, 1.5, 0, 25, 0.5, 0], { source: FDC, grams: 70 }),
  food("corn_on_cob", "Corn on the cob (medium ear, plain)", ["corn on the cob", "ear of corn", "corn", "sweet corn"], ["each", "1 medium ear"], { each: 1, ear: 1, cup: 1.4 }, [90, 3.3, 19, 1.4, 2, 0.2, 15, 6.4, 0], { source: FDC, grams: 100 }),

  // ---------------------------------------------------------------- Coffee & tea
  food("coffee_black", "Coffee, black", ["coffee", "black coffee", "cup of coffee", "drip coffee", "iced coffee", "americano", "cold brew"], ["cup", "1 cup (8 fl oz)"], { cup: 1, mug: 1.5, oz: 0.125, "fl oz": 0.125 }, [2, 0.3, 0, 0, 0, 0, 5, 0, 0], { source: FDC, grams: 237 }),
  food("coffee_cream_sugar", "Coffee with cream and sugar", ["coffee with cream and sugar", "coffee with milk and sugar", "regular coffee", "coffee with cream", "coffee with sugar", "light and sweet coffee"], ["cup", "1 cup (8 fl oz) with 2 tbsp half-and-half and 2 tsp sugar"], { cup: 1, mug: 1.5 }, [75, 1, 9, 3.5, 0, 2.2, 20, 9, 8], { uncertain: true, allergens: MILK }),
  food("latte_16oz", "Latte with 2% milk (16 oz)", ["latte", "cafe latte", "16 oz latte", "grande latte", "iced latte"], ["cup", "16 fl oz (grande)"], { cup: 1, oz: 1 / 16, "fl oz": 1 / 16 }, [190, 13, 19, 7, 0, 4.5, 170, 17, 0], { allergens: MILK, source: CHAIN }),
  food("latte_flavored_16oz", "Flavored latte, e.g. vanilla or caramel (16 oz, 2% milk)", ["vanilla latte", "caramel latte", "flavored latte", "pumpkin spice latte", "caramel macchiato"], ["cup", "16 fl oz (grande)"], { cup: 1, oz: 1 / 16, "fl oz": 1 / 16 }, [250, 12, 37, 6, 0, 3.5, 150, 35, 18], { allergens: MILK, source: CHAIN }),
  food("mocha_16oz", "Mocha with whipped cream (16 oz, 2% milk)", ["mocha", "cafe mocha", "mocha latte", "iced mocha"], ["cup", "16 fl oz (grande)"], { cup: 1, oz: 1 / 16, "fl oz": 1 / 16 }, [370, 13, 44, 15, 2, 9, 150, 35, 25], { allergens: MILK, source: CHAIN }),
  food("cappuccino_16oz", "Cappuccino with 2% milk (16 oz)", ["cappuccino"], ["cup", "16 fl oz (grande)"], { cup: 1, oz: 1 / 16, "fl oz": 1 / 16 }, [130, 9, 12, 5, 0, 3, 120, 11, 0], { allergens: MILK, source: CHAIN }),
  food("tea_unsweetened", "Tea, unsweetened", ["tea", "hot tea", "unsweetened tea", "unsweet tea", "green tea", "iced tea", "unsweetened iced tea", "black tea"], ["cup", "1 cup (8 fl oz)"], { cup: 1, mug: 1.5, oz: 0.125, "fl oz": 0.125 }, [2, 0, 0.5, 0, 0, 0, 7, 0, 0], { source: FDC }),
  food("sweet_tea_16oz", "Sweet tea (16 oz)", ["sweet tea", "sweetened iced tea", "sweet iced tea", "southern sweet tea"], ["cup", "16 fl oz"], { cup: 1, oz: 1 / 16, "fl oz": 1 / 16 }, [180, 0, 45, 0, 0, 0, 15, 44, 44], { uncertain: true, source: CHAIN }),
  food("coffee_creamer", "Flavored coffee creamer", ["creamer", "coffee creamer", "flavored creamer", "french vanilla creamer"], ["tbsp", "1 tbsp"], { tbsp: 1, tsp: 1 / 3 }, [35, 0, 5, 1.5, 0, 0.3, 5, 5, 5], { checkLabel: true, source: LABEL, grams: 15 }),
  food("half_and_half", "Half-and-half", ["half and half", "half & half", "cream"], ["tbsp", "1 tbsp"], { tbsp: 1, tsp: 1 / 3 }, [20, 0.4, 0.6, 1.7, 0, 1.1, 6, 0.6, 0], { allergens: MILK, source: FDC, grams: 15 }),

  // ---------------------------------------------------------------- Soft drinks & juice
  food("soda_can", "Regular soda (12 oz can)", ["soda", "can of soda", "coke", "pepsi", "cola", "pop", "soft drink", "sprite", "dr pepper", "mountain dew", "can of coke"], ["can", "12 fl oz can"], { can: 1, bottle: 20 / 12, oz: 1 / 12, "fl oz": 1 / 12, cup: 8 / 12 }, [140, 0, 39, 0, 0, 0, 45, 39, 39], { source: LABEL, grams: 370 }),
  food("diet_soda_can", "Diet or zero-sugar soda (12 oz can)", ["diet soda", "diet coke", "coke zero", "diet pepsi", "pepsi zero", "zero sugar soda", "sugar free soda", "can of diet coke"], ["can", "12 fl oz can"], { can: 1, bottle: 20 / 12, oz: 1 / 12, "fl oz": 1 / 12, cup: 8 / 12 }, [0, 0, 0, 0, 0, 0, 40, 0, 0], { source: LABEL, grams: 355 }),
  food("orange_juice", "Orange juice", ["orange juice", "oj", "juice", "glass of orange juice", "glass of juice"], ["cup", "1 cup (8 fl oz)"], CUP_LIQUID, [112, 1.7, 26, 0.5, 0.5, 0.1, 2, 21, 0], { source: FDC, grams: 248 }),
  food("apple_juice", "Apple juice", ["apple juice", "glass of apple juice"], ["cup", "1 cup (8 fl oz)"], CUP_LIQUID, [114, 0.2, 28, 0.3, 0.5, 0, 10, 24, 0], { source: FDC, grams: 248 }),
  food("sports_drink", "Sports drink (20 oz bottle)", ["sports drink", "gatorade", "powerade"], ["bottle", "20 fl oz bottle"], { bottle: 1, oz: 0.05, "fl oz": 0.05 }, [140, 0, 36, 0, 0, 0, 270, 34, 34], { source: LABEL }),

  // ---------------------------------------------------------------- Alcohol
  food("beer_regular", "Beer, regular (12 oz)", ["beer", "beers", "can of beer", "bottle of beer", "lager", "regular beer"], ["can", "12 fl oz"], { can: 1, bottle: 1, oz: 1 / 12, "fl oz": 1 / 12, pint: 16 / 12 }, [153, 1.6, 12.6, 0, 0, 0, 14, 0, 0], { allergens: ["gluten"], source: FDC, grams: 356 }),
  food("beer_light", "Light beer (12 oz)", ["light beer", "lite beer", "bud light", "coors light", "miller lite", "michelob ultra"], ["can", "12 fl oz"], { can: 1, bottle: 1, oz: 1 / 12, "fl oz": 1 / 12, pint: 16 / 12 }, [103, 0.9, 5.8, 0, 0, 0, 14, 0.3, 0], { allergens: ["gluten"], source: FDC, grams: 354 }),
  food("beer_ipa", "IPA or craft beer (12 oz)", ["ipa", "craft beer", "pale ale", "double ipa"], ["can", "12 fl oz"], { can: 1, bottle: 1, oz: 1 / 12, "fl oz": 1 / 12, pint: 16 / 12 }, [200, 2, 16, 0, 0, 0, 15, 0, 0], { uncertain: true, allergens: ["gluten"], source: LABEL }),
  food("wine_glass", "Wine, red or white (5 oz glass)", ["wine", "glass of wine", "red wine", "white wine", "glass of red wine", "glass of white wine", "rose"], ["glass", "5 fl oz"], { glass: 1, oz: 0.2, "fl oz": 0.2, bottle: 5 }, [123, 0.1, 3.8, 0, 0, 0, 6, 1, 0], { source: FDC, grams: 147 }),
  food("cocktail_mixed_drink", "Mixed drink (1.5 oz liquor with soda or juice)", ["cocktail", "mixed drink", "rum and coke", "jack and coke", "whiskey and coke", "vodka cranberry", "gin and tonic"], ["drink", "1 drink"], { drink: 1, each: 1 }, [180, 0, 20, 0, 0, 0, 10, 20, 20], { uncertain: true, source: USDA }),
  food("margarita", "Margarita (restaurant, about 8 oz)", ["margarita", "margaritas", "frozen margarita"], ["drink", "1 drink"], { drink: 1, each: 1 }, [330, 0, 38, 0, 0, 0, 300, 34, 32], { uncertain: true, source: CHAIN }),
  food("liquor_shot", "Liquor shot (1.5 oz, 80 proof)", ["shot", "shots", "shot of whiskey", "shot of vodka", "tequila shot", "shot of tequila", "whiskey", "vodka", "bourbon"], ["shot", "1.5 fl oz"], { shot: 1, oz: 2 / 3, "fl oz": 2 / 3 }, [97, 0, 0, 0, 0, 0, 0, 0, 0], { source: FDC, grams: 42 }),

  // ---------------------------------------------------------------- Snacks
  food("potato_chips", "Potato chips", ["chips", "potato chips", "bag of chips", "lays", "small bag of chips", "crisps"], ["oz", "1 oz (single-serve bag, about 15 chips)"], { oz: 1, bag: 1, handful: 1 }, [152, 2, 15, 10, 1.2, 1, 150, 0.1, 0], { source: FDC, grams: 28 }),
  food("pretzels", "Hard pretzels", ["pretzels", "pretzel", "pretzel twists", "pretzel sticks"], ["oz", "1 oz"], { oz: 1, bag: 1, handful: 1 }, [108, 2.9, 22.5, 0.8, 0.9, 0.2, 360, 0.8, 0.4], { allergens: WHEAT, source: FDC, grams: 28 }),
  food("soft_pretzel", "Soft pretzel (mall-style, salted)", ["soft pretzel", "auntie annes", "big soft pretzel"], ["each", "1 large pretzel"], { each: 1, pretzel: 1 }, [380, 10, 79, 3, 2, 0.7, 1000, 6, 5], { uncertain: true, allergens: [...WHEAT, ...MILK], source: CHAIN }),
  food("popcorn_air_popped", "Popcorn, air-popped or plain", ["popcorn", "air popped popcorn", "plain popcorn", "skinny pop"], ["serving", "3 cups popped"], { serving: 1, cup: 1 / 3, bag: 2 }, [93, 3, 19, 1.1, 3.6, 0.2, 2, 0.2, 0], { source: FDC, grams: 24 }),
  food("popcorn_microwave_butter", "Microwave popcorn, butter flavor", ["microwave popcorn", "butter popcorn", "buttered popcorn", "bag of popcorn"], ["serving", "3 cups popped"], { serving: 1, cup: 1 / 3, bag: 3 }, [140, 2, 14, 9, 2.5, 4, 240, 0.3, 0], { checkLabel: true, source: LABEL }),
  food("chocolate_bar", "Milk chocolate bar (standard size)", ["chocolate bar", "candy bar", "hershey bar", "chocolate", "milk chocolate", "snickers"], ["each", "1 bar (1.55 oz)"], { each: 1, bar: 1 }, [235, 3.4, 26, 13, 1.5, 8, 35, 23, 22], { allergens: [...MILK, "soy"], checkLabel: true, source: LABEL, grams: 44 }),
  food("trail_mix", "Trail mix with chocolate candies", ["trail mix", "handful of trail mix", "gorp"], ["serving", "1/4 cup"], { serving: 1, cup: 4, handful: 1 }, [175, 5, 17, 11, 2, 2, 85, 12, 6], { allergens: ["tree_nut", "peanut", ...MILK, "soy"], checkLabel: true, source: LABEL, grams: 37 }),
  food("almonds", "Almonds", ["almonds", "almond", "handful of almonds"], ["oz", "1 oz (about 23 almonds)"], { oz: 1, handful: 1, almond: 1 / 23 }, [164, 6, 6, 14, 3.5, 1.1, 0, 1.2, 0], { allergens: ["tree_nut"], source: FDC, grams: 28 }),
  food("mixed_nuts", "Mixed nuts, salted", ["mixed nuts", "nuts", "handful of nuts", "cashews"], ["oz", "1 oz (small handful)"], { oz: 1, handful: 1 }, [170, 5, 6, 15, 2, 2, 90, 1.2, 0], { allergens: ["tree_nut", "peanut"], checkLabel: true, source: FDC, grams: 28 }),
  food("peanuts", "Peanuts, dry-roasted, salted", ["peanuts", "peanut", "roasted peanuts", "handful of peanuts"], ["oz", "1 oz (about 28 peanuts)"], { oz: 1, handful: 1 }, [166, 7, 6, 14, 2.3, 2, 230, 1.2, 0], { allergens: ["peanut"], source: FDC, grams: 28 }),
  food("hummus_and_veggies", "Hummus with veggie sticks", ["hummus and veggies", "hummus with veggies", "veggies and hummus", "hummus and carrots", "hummus with carrots", "veggies with hummus", "hummus and vegetables"], ["serving", "1/4 cup hummus with 1 cup raw veggie sticks"], { serving: 1 }, [135, 5, 14, 6, 5, 0.8, 270, 4, 0], { allergens: ["sesame"] }),
  food("hummus", "Hummus", ["hummus", "houmous"], ["serving", "2 tbsp"], { serving: 1, tbsp: 0.5, cup: 8 }, [70, 2, 4, 5, 1.6, 0.7, 115, 0.1, 0], { allergens: ["sesame"], source: FDC, grams: 30 }),
  food("granola_bar", "Granola bar, chewy", ["granola bar", "granola bars", "nature valley", "chewy bar", "cereal bar", "quaker chewy"], ["each", "1 bar"], { each: 1, bar: 1 }, [100, 1.5, 18, 3.5, 1, 1.5, 65, 7, 7], { allergens: ["soy", "gluten"], checkLabel: true, source: LABEL, grams: 24 }),
  food("protein_bar", "Protein bar", ["protein bar", "protein bars", "quest bar", "clif bar", "rxbar"], ["each", "1 bar (about 60 g)"], { each: 1, bar: 1 }, [210, 20, 24, 7, 4, 3, 200, 4, 3], { allergens: [...MILK, "soy"], checkLabel: true, source: LABEL, grams: 60 }),

  // ---------------------------------------------------------------- Sweets & baked goods
  food("cookie_choc_chip", "Chocolate chip cookie (medium)", ["cookie", "cookies", "chocolate chip cookie", "chocolate chip cookies"], ["each", "1 medium cookie (about 3 inch)"], { each: 1, cookie: 1 }, [140, 1.6, 19, 7, 0.7, 3, 95, 11, 10], { allergens: [...WHEAT, ...MILK, ...EGG, "soy"], checkLabel: true, grams: 30 }),
  food("cookie_bakery_large", "Large bakery cookie", ["bakery cookie", "large cookie", "big cookie", "crumbl cookie", "giant cookie"], ["each", "1 large cookie (about 5 inch)"], { each: 1, cookie: 1, half: 0.5 }, [400, 4.5, 54, 19, 2, 10, 300, 32, 30], { uncertain: true, allergens: [...WHEAT, ...MILK, ...EGG], checkLabel: true, source: CHAIN }),
  food("brownie", "Brownie", ["brownie", "brownies"], ["each", "1 square (about 2 inch)"], { each: 1, square: 1, piece: 1 }, [230, 3, 30, 12, 1, 3.5, 140, 20, 18], { uncertain: true, allergens: [...WHEAT, ...MILK, ...EGG], checkLabel: true }),
  food("cake_slice", "Frosted layer cake", ["cake", "slice of cake", "piece of cake", "birthday cake", "chocolate cake"], ["slice", "1 slice (1/12 of a 9-inch layer cake)"], { slice: 1, piece: 1 }, [380, 4, 55, 17, 1, 5, 300, 40, 38], { uncertain: true, allergens: [...WHEAT, ...MILK, ...EGG] }),
  food("apple_pie_slice", "Apple pie", ["apple pie", "pie", "slice of pie", "piece of pie"], ["slice", "1 slice (1/8 of a 9-inch pie)"], { slice: 1, piece: 1 }, [410, 3.7, 58, 19, 2, 5, 330, 28, 22], { uncertain: true, allergens: WHEAT }),
  food("ice_cream", "Ice cream, vanilla (regular)", ["ice cream", "bowl of ice cream", "scoop of ice cream", "vanilla ice cream", "chocolate ice cream"], ["serving", "1/2 cup (1 scoop)"], { serving: 1, scoop: 1, cup: 2, bowl: 2, pint: 4 }, [137, 2.3, 16, 7.3, 0.5, 4.5, 53, 14, 11], { allergens: MILK, source: FDC, grams: 66 }),
  food("ice_cream_cone", "Soft-serve ice cream cone (small)", ["ice cream cone", "cone", "soft serve", "soft serve cone", "dairy queen cone"], ["each", "1 small cone"], { each: 1, cone: 1 }, [230, 5, 36, 7, 0, 4.5, 100, 25, 20], { allergens: [...MILK, ...WHEAT], source: CHAIN }),
  food("donut_glazed", "Glazed donut", ["donut", "doughnut", "glazed donut", "glazed doughnut", "donuts", "doughnuts"], ["each", "1 medium donut"], { each: 1, donut: 1, doughnut: 1 }, [240, 3.5, 31, 11.5, 0.7, 5, 220, 13, 12], { allergens: [...WHEAT, ...MILK, ...EGG, "soy"], source: CHAIN, grams: 60 }),
  food("cinnamon_roll", "Cinnamon roll with icing (bakery)", ["cinnamon roll", "cinnamon rolls", "cinnamon bun", "cinnabon"], ["each", "1 medium roll"], { each: 1, roll: 1, half: 0.5 }, [420, 6, 60, 17, 2, 6, 400, 28, 25], { uncertain: true, allergens: [...WHEAT, ...MILK, ...EGG], source: CHAIN }),
  food("toaster_pastry", "Frosted toaster pastry (1 pastry)", ["pop tart", "pop tarts", "poptart", "poptarts", "toaster pastry", "toaster pastries"], ["each", "1 pastry (packages usually hold 2)"], { each: 1, pastry: 1, package: 2 }, [190, 2, 35, 4.5, 0.5, 1.5, 170, 16, 16], { allergens: [...WHEAT, "soy"], checkLabel: true, source: LABEL, grams: 50 }),
  food("muffin_blueberry", "Blueberry muffin (coffee-shop size)", ["muffin", "blueberry muffin", "muffins", "bakery muffin"], ["each", "1 large muffin"], { each: 1, muffin: 1, half: 0.5 }, [430, 6, 61, 18, 1.5, 3, 400, 33, 30], { uncertain: true, allergens: [...WHEAT, ...MILK, ...EGG], source: CHAIN, grams: 113 }),

  // ---------------------------------------------------------------- Drinks: smoothies & shakes
  food("smoothie_fruit_16oz", "Fruit smoothie (16 oz, smoothie-shop style)", ["smoothie", "smoothies", "fruit smoothie", "strawberry banana smoothie"], ["cup", "16 fl oz"], { cup: 1, oz: 1 / 16, "fl oz": 1 / 16 }, [290, 4, 68, 1.5, 4, 0.5, 40, 55, 15], { uncertain: true, allergens: MILK, checkLabel: true, source: CHAIN }),
  food("milkshake", "Milkshake, fast-food (medium, about 16 oz)", ["milkshake", "milk shake", "chocolate shake", "vanilla shake", "strawberry shake", "milkshakes"], ["cup", "16 fl oz"], { cup: 1, oz: 1 / 16, "fl oz": 1 / 16 }, [530, 12, 85, 16, 0.5, 10, 350, 70, 55], { uncertain: true, allergens: MILK, source: CHAIN }),
  food("protein_shake", "Protein shake (ready-to-drink, 11 oz)", ["protein shake", "protein drink", "whey shake", "premier protein", "fairlife shake", "shake"], ["bottle", "1 bottle (11 fl oz)"], { bottle: 1, each: 1, scoop: 0.8 }, [160, 30, 5, 3, 1, 0.5, 220, 1, 0], { allergens: MILK, checkLabel: true, source: LABEL }),

  // ---------------------------------------------------------------- Fats, sauces & condiments
  food("butter_pat", "Butter", ["butter", "pat of butter", "salted butter"], ["pat", "1 pat (about 1 tsp)"], { pat: 1, tsp: 1, tbsp: 3 }, [36, 0, 0, 4.1, 0, 2.6, 32, 0, 0], { allergens: MILK, source: FDC, grams: 5 }),
  food("olive_oil", "Olive oil", ["olive oil", "oil", "cooking oil", "vegetable oil"], ["tbsp", "1 tbsp"], { tbsp: 1, tsp: 1 / 3 }, [119, 0, 0, 13.5, 0, 1.9, 0, 0, 0], { source: FDC, grams: 13.5 }),
  food("ranch_dressing", "Ranch dressing", ["ranch", "ranch dressing", "ranch dip"], ["serving", "2 tbsp"], { serving: 1, tbsp: 0.5, cup: 8 }, [130, 0.4, 2, 13.4, 0, 2.1, 270, 1.4, 1], { allergens: [...MILK, ...EGG], source: FDC, grams: 30 }),
  food("italian_dressing", "Italian dressing", ["italian dressing", "vinaigrette", "salad dressing", "dressing"], ["serving", "2 tbsp"], { serving: 1, tbsp: 0.5 }, [70, 0.1, 3, 6.5, 0, 1, 280, 2.5, 2], { checkLabel: true, source: FDC, grams: 30 }),
  food("mayonnaise", "Mayonnaise", ["mayo", "mayonnaise"], ["tbsp", "1 tbsp"], { tbsp: 1, tsp: 1 / 3, packet: 0.7 }, [94, 0.1, 0.1, 10.3, 0, 1.6, 88, 0.1, 0.1], { allergens: EGG, source: FDC, grams: 13.8 }),
  food("ketchup", "Ketchup", ["ketchup", "catsup"], ["tbsp", "1 tbsp"], { tbsp: 1, tsp: 1 / 3, packet: 0.55 }, [20, 0.2, 5, 0, 0.1, 0, 150, 3.7, 3.5], { source: FDC, grams: 17 }),
  food("bbq_sauce", "Barbecue sauce", ["bbq sauce", "barbecue sauce", "barbeque sauce"], ["serving", "2 tbsp"], { serving: 1, tbsp: 0.5 }, [60, 0.3, 14, 0.2, 0.3, 0, 350, 12, 11], { source: FDC, grams: 34 }),
  food("sour_cream", "Sour cream", ["sour cream"], ["serving", "2 tbsp"], { serving: 1, tbsp: 0.5 }, [60, 0.7, 1.4, 5.8, 0, 3.4, 10, 1, 0], { allergens: MILK, source: FDC, grams: 29 }),
  food("honey", "Honey", ["honey"], ["tbsp", "1 tbsp"], { tbsp: 1, tsp: 1 / 3 }, [64, 0.1, 17, 0, 0, 0, 1, 17, 17], { source: FDC, grams: 21 }),
  food("sugar", "Sugar", ["sugar", "spoonful of sugar", "teaspoon of sugar", "sugar packet", "packet of sugar"], ["tsp", "1 tsp (about 1 packet)"], { tsp: 1, packet: 1, tbsp: 3 }, [16, 0, 4.2, 0, 0, 0, 0, 4.2, 4.2], { source: FDC, grams: 4.2 }),
];

// ---------------------------------------------------------------------------
// Lookup
// ---------------------------------------------------------------------------

/** Very simple singularization used identically on aliases and user phrases. */
function singular(w: string): string {
  if (w.length <= 3) return w;
  if (w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (/(ss|x|ch|sh)es$/.test(w)) return w.slice(0, -2);
  if (/(ss|us|is)$/.test(w)) return w;
  if (w.endsWith("s")) return w.slice(0, -1);
  return w;
}

/** Lowercase, trim, "&" -> "and", drop apostrophes and punctuation, singularize each word. */
export function normalizeFoodPhrase(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9%\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map(singular)
    .join(" ");
}

interface AliasIndexEntry {
  alias: string;
  food: CommonFood;
}

const ALIAS_INDEX: AliasIndexEntry[] = (() => {
  const out: AliasIndexEntry[] = [];
  for (const f of COMMON_FOODS) {
    const seen = new Set<string>();
    for (const a of [...f.aliases, f.name, f.key.replace(/_/g, " ")]) {
      const n = normalizeFoodPhrase(a);
      if (n && !seen.has(n)) {
        seen.add(n);
        out.push({ alias: n, food: f });
      }
    }
  }
  // Longest alias first so "pepperoni pizza" beats "pizza", "large fries" beats "fries".
  return out.sort((a, b) => b.alias.length - a.alias.length);
})();

const BY_KEY: Record<string, CommonFood> = Object.fromEntries(COMMON_FOODS.map((f) => [f.key, f]));

/**
 * Find the everyday food a plain-language phrase refers to, e.g.
 * "two slices of pepperoni pizza" -> pepperoni_pizza_slice, "a glass of milk" -> milk_2pct.
 * Matches the longest alias contained (on word boundaries) in the normalized phrase.
 */
export function findCommonFood(phrase: string): CommonFood | undefined {
  const trimmed = phrase.trim();
  if (!trimmed) return undefined;
  const byKey = BY_KEY[trimmed.toLowerCase()];
  if (byKey) return byKey;
  const n = normalizeFoodPhrase(trimmed);
  if (!n) return undefined;
  const padded = ` ${n} `;
  return ALIAS_INDEX.find((e) => padded.includes(` ${e.alias} `))?.food;
}
