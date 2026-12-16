/**
 * Evidence registry. Every important coaching rule references one or more of these ids
 * so the app (and EVIDENCE.md) can show WHY a rule exists. Keep citations accurate;
 * when a newer edition supersedes one, update here and note it in DECISIONS.md.
 */
export interface EvidenceRef {
  id: string;
  short: string;
  citation: string;
  url?: string;
  usedFor: string;
}

export const EVIDENCE: Record<string, EvidenceRef> = {
  pag2018: {
    id: "pag2018",
    short: "Physical Activity Guidelines for Americans, 2nd ed.",
    citation: "U.S. Department of Health and Human Services. Physical Activity Guidelines for Americans, 2nd edition. 2018.",
    url: "https://health.gov/our-work/nutrition-physical-activity/physical-activity-guidelines",
    usedFor: "Long-term weekly targets: 150–300 min moderate aerobic activity + muscle strengthening ≥2 days/week; 'some activity is better than none'.",
  },
  cdcAdults: {
    id: "cdcAdults",
    short: "CDC adult physical activity recommendations",
    citation: "Centers for Disease Control and Prevention. Adult Activity: An Overview.",
    url: "https://www.cdc.gov/physical-activity-basics/guidelines/adults.html",
    usedFor: "Plain-language weekly activity targets and the talk test for moderate intensity.",
  },
  acsmScreening2015: {
    id: "acsmScreening2015",
    short: "ACSM preparticipation screening (Riebe 2015)",
    citation: "Riebe D, Franklin BA, Thompson PD, et al. Updating ACSM's Recommendations for Exercise Preparticipation Health Screening. Med Sci Sports Exerc. 2015;47(11):2473-2479.",
    usedFor: "Onboarding screening: current activity + known cardiovascular/metabolic/renal disease + signs/symptoms → when medical clearance is recommended; start light-to-moderate.",
  },
  acsmGuidelines11: {
    id: "acsmGuidelines11",
    short: "ACSM's Guidelines for Exercise Testing and Prescription, 11th ed.",
    citation: "American College of Sports Medicine. ACSM's Guidelines for Exercise Testing and Prescription. 11th ed. Wolters Kluwer; 2021.",
    usedFor: "FITT principles, gradual progression for deconditioned beginners, warm-up/cool-down, RPE use.",
  },
  acsmQuantity2011: {
    id: "acsmQuantity2011",
    short: "ACSM Position Stand on quantity & quality of exercise (Garber 2011)",
    citation: "Garber CE, Blissmer B, Deschenes MR, et al. Quantity and quality of exercise for developing and maintaining cardiorespiratory, musculoskeletal, and neuromotor fitness in apparently healthy adults. Med Sci Sports Exerc. 2011;43(7):1334-1359.",
    usedFor: "Light-to-moderate starting intensity for previously inactive adults, flexibility work, progression by duration before intensity.",
  },
  acsmResistance2009: {
    id: "acsmResistance2009",
    short: "ACSM Position Stand: progression models in resistance training (2009)",
    citation: "American College of Sports Medicine. Progression models in resistance training for healthy adults. Med Sci Sports Exerc. 2009;41(3):687-708.",
    usedFor: "Novice strength dosing: 1–3 sets, 8–12 reps, 2–3 days/week, gradual progression.",
  },
  acsmWeight2009: {
    id: "acsmWeight2009",
    short: "ACSM Position Stand on physical activity for weight loss (Donnelly 2009)",
    citation: "Donnelly JE, Blair SN, Jakicic JM, et al. Appropriate physical activity intervention strategies for weight loss and prevention of weight regain for adults. Med Sci Sports Exerc. 2009;41(2):459-471.",
    usedFor: "Exercise alone produces modest weight loss; activity matters most for health and weight maintenance — nutrition drives the deficit.",
  },
  overtraining2013: {
    id: "overtraining2013",
    short: "ECSS/ACSM consensus on overtraining (Meeusen 2013)",
    citation: "Meeusen R, Duclos M, Foster C, et al. Prevention, diagnosis, and treatment of the overtraining syndrome. Med Sci Sports Exerc. 2013;45(1):186-205.",
    usedFor: "Watch for persistent fatigue, declining performance, poor sleep and mood; respond with reduced load and rest.",
  },
  talkTest2008: {
    id: "talkTest2008",
    short: "Talk test as an intensity marker (Foster 2008)",
    citation: "Foster C, Porcari JP, Anderson J, et al. The talk test as a marker of exercise training intensity. J Cardiopulm Rehabil Prev. 2008;28(1):24-30.",
    usedFor: "Beginner intensity guidance without heart-rate or power testing.",
  },
  sleep2015: {
    id: "sleep2015",
    short: "AASM/SRS consensus: adults need ≥7 h sleep (Watson 2015)",
    citation: "Watson NF, Badr MS, Belenky G, et al. Recommended amount of sleep for a healthy adult. Sleep. 2015;38(6):843-844.",
    usedFor: "Readiness adjustments when sleep is short.",
  },
  mifflin1990: {
    id: "mifflin1990",
    short: "Mifflin-St Jeor equation (1990)",
    citation: "Mifflin MD, St Jeor ST, Hill LA, et al. A new predictive equation for resting energy expenditure in healthy individuals. Am J Clin Nutr. 1990;51(2):241-247.",
    usedFor: "Initial resting energy expenditure estimate.",
  },
  frankenfield2005: {
    id: "frankenfield2005",
    short: "Systematic review of RMR equations (Frankenfield 2005)",
    citation: "Frankenfield D, Roth-Yousey L, Compher C. Comparison of predictive equations for resting metabolic rate in healthy nonobese and obese adults: a systematic review. J Am Diet Assoc. 2005;105(5):775-789.",
    usedFor: "Why Mifflin-St Jeor is the default, and why it is still only an estimate (±10% for most people).",
  },
  obesityGuideline2013: {
    id: "obesityGuideline2013",
    short: "AHA/ACC/TOS adult overweight & obesity guideline (Jensen 2013)",
    citation: "Jensen MD, Ryan DH, Apovian CM, et al. 2013 AHA/ACC/TOS Guideline for the Management of Overweight and Obesity in Adults. Circulation. 2014;129(25 Suppl 2):S102-S138.",
    usedFor: "Moderate deficits (~500–750 kcal/day), ~1,500–1,800 kcal/day typical lower range for men, ~0.5–1 kg/week maximum rate.",
  },
  hall2011: {
    id: "hall2011",
    short: "Energy imbalance and body weight dynamics (Hall 2011)",
    citation: "Hall KD, Sacks G, Chandramohan D, et al. Quantification of the effect of energy imbalance on bodyweight. Lancet. 2011;378(9793):826-837.",
    usedFor: "Why expected weight loss slows over time and calorie targets must be recalibrated from real trends.",
  },
  thomas2013: {
    id: "thomas2013",
    short: "The 3500-kcal rule over- and under-predicts (Thomas 2013)",
    citation: "Thomas DM, Martin CK, Lettieri S, et al. Can a weight loss of one pound a week be achieved with a 3500-kcal deficit? Int J Obes. 2013;37(12):1611-1613.",
    usedFor: "Short-window back-calculation of expenditure uses ~7,700 kcal/kg as an approximation only; long-term projections are not shown as promises.",
  },
  exerciseEnergyAccuracy: {
    id: "exerciseEnergyAccuracy",
    short: "Wearable energy-expenditure estimates are inaccurate (Shcherbina 2017)",
    citation: "Shcherbina A, Mattsson CM, Waggott D, et al. Accuracy in wrist-worn, sensor-based measurements of heart rate and energy expenditure in a diverse cohort. J Pers Med. 2017;7(2):3.",
    usedFor: "Do not eat back all estimated workout calories; treat device calories as rough estimates.",
  },
  compensation2012: {
    id: "compensation2012",
    short: "Compensation reduces exercise-induced weight loss (Thomas 2012)",
    citation: "Thomas DM, Bouchard C, Church T, et al. Why do individuals not lose more weight from an exercise intervention at a defined dose? An energy balance analysis. Obes Rev. 2012;13(10):835-847.",
    usedFor: "Workout calorie add-back is off by default and capped when enabled.",
  },
  issnProtein2017: {
    id: "issnProtein2017",
    short: "ISSN position stand: protein and exercise (Jäger 2017)",
    citation: "Jäger R, Kerksick CM, Campbell BI, et al. International Society of Sports Nutrition Position Stand: protein and exercise. J Int Soc Sports Nutr. 2017;14:20.",
    usedFor: "Protein ~1.4–2.0 g/kg/day for active people; we use a moderate target anchored to goal weight.",
  },
  morton2018: {
    id: "morton2018",
    short: "Protein supplementation & resistance training meta-analysis (Morton 2018)",
    citation: "Morton RW, Murphy KT, McKellar SR, et al. A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength in healthy adults. Br J Sports Med. 2018;52(6):376-384.",
    usedFor: "Benefits plateau around ~1.6 g/kg/day; no need for very high protein.",
  },
  dga2025: {
    id: "dga2025",
    short: "Dietary Guidelines for Americans 2025–2030",
    citation: "U.S. Department of Agriculture and U.S. Department of Health and Human Services. Dietary Guidelines for Americans, 2025-2030. January 2026.",
    url: "https://www.dietaryguidelines.gov/",
    usedFor: "Current federal pattern: prioritize whole foods and protein at meals, limit highly processed foods and added sugars (stricter than 2020–2025), keep saturated fat under 10% of calories. Its 1.2–1.6 g/kg protein range is close to the app's existing target.",
  },
  dga2020: {
    id: "dga2020",
    short: "Dietary Guidelines for Americans 2020–2025",
    citation: "U.S. Department of Agriculture and U.S. Department of Health and Human Services. Dietary Guidelines for Americans, 2020-2025. 9th Edition. December 2020.",
    url: "https://www.dietaryguidelines.gov/",
    usedFor: "Sodium <2,300 mg/day; saturated fat <10% of calories; added sugars <10% of calories; fiber ~14 g per 1,000 kcal; healthy eating patterns. Superseded by dga2025; kept for the numeric sodium and fiber values it states.",
  },
  aha2021: {
    id: "aha2021",
    short: "AHA 2021 Dietary Guidance to Improve Cardiovascular Health",
    citation: "Lichtenstein AH, Appel LJ, Vadiveloo M, et al. 2021 Dietary Guidance to Improve Cardiovascular Health: A Scientific Statement From the American Heart Association. Circulation. 2021;144(23):e472-e487.",
    usedFor: "Heart-healthy pattern: vegetables, fruit, whole grains, lean/plant protein, liquid plant oils, minimal processed food, limit added sugar and salt.",
  },
  ahaSugar2009: {
    id: "ahaSugar2009",
    short: "AHA added-sugar statement (Johnson 2009)",
    citation: "Johnson RK, Appel LJ, Brands M, et al. Dietary sugars intake and cardiovascular health: a scientific statement from the American Heart Association. Circulation. 2009;120(11):1011-1020.",
    usedFor: "Optional heart-focused cap of ~36 g (150 kcal) added sugar/day for men.",
  },
  ahaSodium: {
    id: "ahaSodium",
    short: "AHA sodium recommendation",
    citation: "American Heart Association. How much sodium should I eat per day? (Ideal limit ≤1,500 mg/day for most adults, especially with high blood pressure.)",
    url: "https://www.heart.org/en/healthy-living/healthy-eating/eat-smart/sodium/how-much-sodium-should-i-eat-per-day",
    usedFor: "Heart-focused sodium mode (only when the user or clinician chooses it).",
  },
  nasemWater2005: {
    id: "nasemWater2005",
    short: "NASEM Dietary Reference Intakes for water (2005)",
    citation: "Institute of Medicine. Dietary Reference Intakes for Water, Potassium, Sodium, Chloride, and Sulfate. National Academies Press; 2005.",
    usedFor: "Adequate intake ~3.7 L total water/day for men (about 80% from beverages); thirst and urine color are practical guides.",
  },
  weightFluctuation2020: {
    id: "weightFluctuation2020",
    short: "Daily/weekly weight fluctuation patterns (Turicchi 2020)",
    citation: "Turicchi J, O'Driscoll R, Finlayson G, et al. Weekly, seasonal and holiday body weight fluctuation patterns among individuals engaged in a European multi-centre behavioural weight loss maintenance intervention. PLoS One. 2020;15(4):e0232152.",
    usedFor: "Day-to-day weight changes are mostly noise; use trend weight and multi-week windows.",
  },
  plews2013: {
    id: "plews2013",
    short: "Monitoring training with heart rate variability (Plews 2013)",
    citation: "Plews DJ, Laursen PB, Stanley J, Kilding AE, Buchheit M. Training adaptation and heart rate variability in elite endurance athletes: opening the door to effective monitoring. Sports Med. 2013;43(9):773-781.",
    usedFor: "Judge HRV against your own rolling baseline, averaged over several days and on a log scale, not from a single reading.",
  },
  javaloyes2019: {
    id: "javaloyes2019",
    short: "HRV-guided training in cyclists (Javaloyes 2019)",
    citation: "Javaloyes A, Sarabia JM, Lamberts RP, Moya-Ramon M. Training prescription guided by heart-rate variability in cycling. Int J Sports Physiol Perform. 2019;14(1):23-32.",
    usedFor: "Easing off when HRV falls below the personal normal range, rather than following a fixed plan, gave similar or better fitness gains.",
  },
  buchheit2014: {
    id: "buchheit2014",
    short: "Heart rate measures for monitoring training status (Buchheit 2014)",
    citation: "Buchheit M. Monitoring training status with HR measures: do all roads lead to Rome? Front Physiol. 2014;5:73.",
    usedFor: "Resting heart rate and HRV change with fatigue but are noisy day to day; read them as trends against your own baseline, alongside how you feel.",
  },
  paluch2022: {
    id: "paluch2022",
    short: "Daily steps and mortality, 15 cohorts (Paluch 2022)",
    citation: "Paluch AE, Bajpai S, Bassett DR, et al. Daily steps and all-cause mortality: a meta-analysis of 15 international cohorts. Lancet Public Health. 2022;7(3):e219-e228. doi:10.1016/S2468-2667(21)00302-9",
    usedFor: "More steps a day went with lower risk, with the steepest gains at the low end and benefits levelling off around 8,000-10,000 for adults under 60. So a step nudge starts from your own average, not from 10,000.",
  },
  lally2010: {
    id: "lally2010",
    short: "How habits form in real life (Lally 2010)",
    citation: "Lally P, van Jaarsveld CHM, Potts HWW, Wardle J. How are habits formed: Modelling habit formation in the real world. European Journal of Social Psychology. 2010;40(6):998-1009.",
    usedFor: "Small daily actions repeated in the same context become automatic over weeks; missing a day now and then doesn't undo the habit.",
  },
  gardner2012: {
    id: "gardner2012",
    short: "Making health habitual (Gardner 2012)",
    citation: "Gardner B, Lally P, Wardle J. Making health habitual: the psychology of 'habit-formation' and general practice. British Journal of General Practice. 2012;62(605):664-666.",
    usedFor: "Start with one small change tied to a daily cue; build habits one at a time instead of overhauling the whole diet.",
  },
  dennis2010: {
    id: "dennis2010",
    short: "Water before meals (Dennis 2010)",
    citation: "Dennis EA, Dengo AL, Comber DL, et al. Water consumption increases weight loss during a hypocaloric diet intervention in middle-aged and older adults. Obesity. 2010;18(2):300-307.",
    usedFor: "A glass of water before meals is a simple, low-effort habit that helped adults eat a little less.",
  },
  malik2013: {
    id: "malik2013",
    short: "Sugar-sweetened drinks and weight gain (Malik 2013)",
    citation: "Malik VS, Pan A, Willett WC, Hu FB. Sugar-sweetened beverages and weight gain in children and adults: a systematic review and meta-analysis. American Journal of Clinical Nutrition. 2013;98(4):1084-1102.",
    usedFor: "Swapping sugary drinks for water or unsweetened drinks is one of the easiest changes with a real effect.",
  },
  ohkuma2015: {
    id: "ohkuma2015",
    short: "Eating speed and body weight (Ohkuma 2015)",
    citation: "Ohkuma T, Hirakawa Y, Nakamura U, et al. Association between eating rate and obesity: a systematic review and meta-analysis. International Journal of Obesity. 2015;39(11):1589-1596.",
    usedFor: "Eating more slowly is linked with lower body weight; slowing down is a habit that needs no food changes.",
  },
  rolls2005: {
    id: "rolls2005",
    short: "Portion size and energy density (Ello-Martin, Ledikwe, Rolls 2005)",
    citation: "Ello-Martin JA, Ledikwe JH, Rolls BJ. The influence of food portion size and energy density on energy intake: implications for weight management. American Journal of Clinical Nutrition. 2005;82(1 Suppl):236S-241S.",
    usedFor: "Filling more of the plate with vegetables and fruit lets you eat a satisfying amount for fewer calories.",
  },
  leidy2015: {
    id: "leidy2015",
    short: "Protein and appetite (Leidy 2015)",
    citation: "Leidy HJ, Clifton PM, Astrup A, et al. The role of protein in weight loss and maintenance. American Journal of Clinical Nutrition. 2015;101(6):1320S-1329S.",
    usedFor: "Including protein at meals, breakfast especially, helps with fullness while losing weight.",
  },
  gollwitzer2006: {
    id: "gollwitzer2006",
    short: "If-then plans (Gollwitzer & Sheeran 2006)",
    citation: "Gollwitzer PM, Sheeran P. Implementation intentions and goal achievement: a meta-analysis of effects and processes. Advances in Experimental Social Psychology. 2006;38:69-119.",
    usedFor: "Deciding in advance when and where you'll act ('When X happens, I will do Y') makes people much more likely to follow through.",
  },
  dempsey2016: {
    id: "dempsey2016",
    short: "Breaking up sitting (Dempsey 2016)",
    citation: "Dempsey PC, Larsen RN, Sethi P, et al. Benefits for type 2 diabetes of interrupting prolonged sitting with brief bouts of light walking or simple resistance activities. Diabetes Care. 2016;39(6):964-972.",
    usedFor: "Three-minute breaks of light walking or simple bodyweight moves (half-squats, calf raises) during long sitting improved blood sugar after meals compared with sitting straight through.",
  },
  who2020: {
    id: "who2020",
    short: "WHO guidelines on physical activity and sedentary behaviour (2020)",
    citation: "Bull FC, Al-Ansari SS, Biddle S, et al. World Health Organization 2020 guidelines on physical activity and sedentary behaviour. British Journal of Sports Medicine. 2020;54(24):1451-1462.",
    url: "https://www.who.int/publications/i/item/9789240015128",
    usedFor: "Adults should limit time spent sitting; replacing sitting with activity of any intensity, even light, has health benefits.",
  },
  rhodes2009: {
    id: "rhodes2009",
    short: "Enjoyment and sticking with exercise (Rhodes 2009)",
    citation: "Rhodes RE, Fiala B, Conner M. A review and meta-analysis of affective judgments and physical activity in adult populations. Annals of Behavioral Medicine. 2009;38(3):180-204.",
    usedFor: "How much people enjoy an activity is one of the most consistent predictors of whether they keep doing it, so the plan offers choices of class type rather than one kind of workout.",
  },
  ekelund2019: {
    id: "ekelund2019",
    short: "Activity dose and mortality (Ekelund 2019)",
    citation: "Ekelund U, Tarp J, Steene-Johannessen J, et al. Dose-response associations between accelerometry measured physical activity and sedentary time and all cause mortality: systematic review and harmonised meta-analysis. BMJ. 2019;366:l4570.",
    usedFor: "The steepest health gains come from moving from very little activity to some, so a short workout is always better than skipping.",
  },
  iversen2021: {
    id: "iversen2021",
    short: "Time-efficient strength training (Iversen 2021)",
    citation: "Iversen VM, Norum M, Schoenfeld BJ, Fimland MS. No time to lift? Designing time-efficient training programs for strength and hypertrophy: a narrative review. Sports Medicine. 2021;51(10):2079-2095.",
    usedFor: "Short full-body strength sessions built on a few compound moves, with sets taken close to failure, keep most of the benefit when time is limited.",
  },
  momma2022: {
    id: "momma2022",
    short: "Muscle-strengthening dose and health (Momma 2022)",
    citation: "Momma H, Kawakami R, Honda T, Sawada SS. Muscle-strengthening activities are associated with lower risk and mortality in major non-communicable diseases: a systematic review and meta-analysis of cohort studies. British Journal of Sports Medicine. 2022;56(13):755-763.",
    usedFor: "The largest risk reductions were seen at roughly 30–60 minutes of muscle-strengthening activity a week, so two short strength sessions are kept even when time is tight.",
  },
  milanovic2015: {
    id: "milanovic2015",
    short: "Intervals and aerobic fitness (Milanović 2015)",
    citation: "Milanović Z, Sporiš G, Weston M. Effectiveness of high-intensity interval training (HIT) and continuous endurance training for VO2max improvements: a systematic review and meta-analysis of controlled trials. Sports Medicine. 2015;45(10):1469-1481.",
    usedFor: "Interval training improved aerobic fitness at least as much as longer continuous training, which is why a short interval ride replaces a long easy one when time is short.",
  },
  wewege2017: {
    id: "wewege2017",
    short: "Intervals vs steady cardio for body fat (Wewege 2017)",
    citation: "Wewege M, van den Berg R, Ward RE, Keech A. The effects of high-intensity interval training vs. moderate-intensity continuous training on body composition in overweight and obese adults: a systematic review and meta-analysis. Obesity Reviews. 2017;18(6):635-646.",
    usedFor: "Interval and steady training reduced body fat similarly, with intervals taking about 40% less time.",
  },
  noetel2024: {
    id: "noetel2024",
    short: "Exercise for depression (Noetel 2024)",
    citation: "Noetel M, Sanders T, Gallardo-Gómez D, et al. Effect of exercise for depression: systematic review and network meta-analysis of randomised controlled trials. BMJ. 2024;384:e075847.",
    usedFor: "Exercise reduces depressive symptoms; walking or jogging, yoga and strength training were among the most effective, so they appear in the plan.",
  },
  campbell2009: {
    id: "campbell2009",
    short: "Exercise and body image (Campbell & Hausenblas 2009)",
    citation: "Campbell A, Hausenblas HA. Effects of exercise interventions on body image: a meta-analysis. Journal of Health Psychology. 2009;14(6):780-793.",
    usedFor: "Exercise programmes improve how people feel about their bodies compared with not exercising.",
  },
  jackson2015: {
    id: "jackson2015",
    short: "Partners and health behaviour change (Jackson 2015)",
    citation: "Jackson SE, Steptoe A, Wardle J. The influence of partner's behavior on health behavior change: the English Longitudinal Study of Ageing. JAMA Internal Medicine. 2015;175(3):385-392.",
    usedFor: "People were more likely to become physically active when their partner did too, so the app supports two people training side by side.",
  },
  bellows2008: {
    id: "bellows2008",
    short: "Physical activity and parenthood (Bellows-Riecken & Rhodes 2008)",
    citation: "Bellows-Riecken KH, Rhodes RE. A birth of inactivity? A review of physical activity and parenthood. Preventive Medicine. 2008;46(2):99-110. PMID 17919713.",
    usedFor: "Parents tend to be less active than adults without children, so the plan fits around family life: short sessions, training at home, and moving with the kids.",
  },
  jay2011: {
    id: "jay2011",
    short: "Kettlebell training for desk and manual workers (Jay 2011)",
    citation: "Jay K, Frisch D, Hansen K, et al. Kettlebell training for musculoskeletal and cardiovascular health: a randomized controlled trial. Scandinavian Journal of Work, Environment & Health. 2011;37(3):196-203. doi:10.5271/sjweh.3136. PMID 21107513.",
    usedFor: "Eight weeks of kettlebell swings and similar moves, three times a week, reduced neck, shoulder and low back pain and strengthened the low back in working adults.",
  },
  lake2012: {
    id: "lake2012",
    short: "Kettlebell swing training and strength (Lake & Lauder 2012)",
    citation: "Lake JP, Lauder MA. Kettlebell swing training improves maximal and explosive strength. Journal of Strength and Conditioning Research. 2012;26(8):2228-33. doi:10.1519/JSC.0b013e31825c2c9b. PMID 22580981.",
    usedFor: "Twice-weekly kettlebell swings for six weeks improved leg strength and power as much as jump-squat training: a light bell gives a real training effect.",
  },
  fdaAllergens: {
    id: "fdaAllergens",
    short: "FDA food allergen labeling (FALCPA, FASTER Act) & guidance",
    citation: "U.S. Food and Drug Administration. Food Allergies: What You Need to Know; Questions and Answers Regarding Food Allergens, including the Food Allergen Labeling Requirements (Guidance for Industry, Edition 5, 2025).",
    url: "https://www.fda.gov/food/food-labeling-nutrition/food-allergies",
    usedFor: "Peanut and tree nuts are major allergens; 'may contain' statements are voluntary and unregulated, so labels must be checked every time.",
  },
  hhsWarningSigns: {
    id: "hhsWarningSigns",
    short: "AHA warning signs of heart attack and stroke",
    citation: "American Heart Association. Warning Signs of a Heart Attack.",
    url: "https://www.heart.org/en/health-topics/heart-attack/warning-signs-of-a-heart-attack",
    usedFor: "Red-flag symptom screening: chest discomfort, shortness of breath, fainting, etc. → stop and seek care.",
  },
};

export function cite(...ids: string[]): string[] {
  return ids.filter((id) => id in EVIDENCE);
}
