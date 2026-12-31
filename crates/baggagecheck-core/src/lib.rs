//! Baggage Check core: the shifts at the checkpoint (who comes through, their passports,
//! boarding passes and bags, and what is wrong with them), the rules that build up day by day,
//! judging each traveller, scoring, pay, stars, upgrades, the daily shift and the player's
//! progress. The checkpoint, the people and the X-ray are drawn on screen; the screens ask the
//! core for a shift and report what the player decided.

mod rng;

use rng::{seed_of, Rng};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

// ---- the calendar -----------------------------------------------------------------------------

/// Days since 1 January 2027 to (year, month 1..12, day 1..31). The game's own calendar.
pub fn ymd(days: i32) -> (i32, u32, u32) {
    // civil_from_days (Howard Hinnant), shifted so 0 is 2027-01-01
    let z = days as i64 + 20819 + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    ((y + if m <= 2 { 1 } else { 0 }) as i32, m, d)
}

const MONTHS: [&str; 12] = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

pub fn date_label(days: i32) -> String {
    let (y, m, d) = ymd(days);
    format!("{:02} {} {}", d, MONTHS[(m - 1) as usize], y)
}

// ---- what can be in a bag ------------------------------------------------------------------

/// Everything that can turn up in a bag: id, what it is called, whether it is banned by a rule
/// (the rule's id) or always fine, and how big it lies in the bag (w, h in bag units).
pub struct Kind {
    pub id: &'static str,
    pub name: &'static str,
    pub rule: Option<&'static str>,
    pub w: f64,
    pub h: f64,
}

pub const KINDS: [Kind; 34] = [
    // always fine
    Kind { id: "shirt", name: "a folded shirt", rule: None, w: 0.34, h: 0.26 },
    Kind { id: "jeans", name: "jeans", rule: None, w: 0.38, h: 0.24 },
    Kind { id: "shoes", name: "shoes", rule: None, w: 0.26, h: 0.2 },
    Kind { id: "book", name: "a book", rule: None, w: 0.2, h: 0.26 },
    Kind { id: "laptop", name: "a laptop", rule: None, w: 0.42, h: 0.3 },
    Kind { id: "phone", name: "a phone", rule: None, w: 0.08, h: 0.15 },
    Kind { id: "headphones", name: "headphones", rule: None, w: 0.18, h: 0.18 },
    Kind { id: "camera", name: "a camera", rule: None, w: 0.16, h: 0.12 },
    Kind { id: "toothbrush", name: "a toothbrush", rule: None, w: 0.04, h: 0.2 },
    Kind { id: "small_bottle", name: "a small bottle (under 100 ml)", rule: None, w: 0.06, h: 0.12 },
    Kind { id: "keys", name: "keys", rule: None, w: 0.1, h: 0.1 },
    Kind { id: "teddy", name: "a teddy bear", rule: None, w: 0.2, h: 0.24 },
    Kind { id: "umbrella", name: "an umbrella", rule: None, w: 0.06, h: 0.4 },
    Kind { id: "sandwich", name: "a sandwich", rule: None, w: 0.14, h: 0.12 },
    Kind { id: "sunglasses", name: "sunglasses", rule: None, w: 0.14, h: 0.06 },
    Kind { id: "charger", name: "a charger", rule: None, w: 0.1, h: 0.1 },
    Kind { id: "power_bank", name: "a power bank", rule: None, w: 0.08, h: 0.14 },
    Kind { id: "hairdryer", name: "a hairdryer", rule: None, w: 0.2, h: 0.16 },
    Kind { id: "toy_car", name: "a toy car", rule: None, w: 0.12, h: 0.07 },
    Kind { id: "banana", name: "a banana", rule: None, w: 0.16, h: 0.08 },
    Kind { id: "wallet", name: "a wallet", rule: None, w: 0.1, h: 0.08 },
    Kind { id: "spoon", name: "a spoon", rule: None, w: 0.04, h: 0.14 },
    // banned by a rule
    Kind { id: "knife", name: "a pocket knife", rule: Some("sharp"), w: 0.05, h: 0.16 },
    Kind { id: "scissors", name: "scissors", rule: Some("sharp"), w: 0.07, h: 0.16 },
    Kind { id: "big_bottle", name: "a big bottle of water", rule: Some("liquids"), w: 0.08, h: 0.26 },
    Kind { id: "perfume", name: "a big bottle of perfume", rule: Some("liquids"), w: 0.08, h: 0.12 },
    Kind { id: "lighter", name: "a lighter", rule: Some("flames"), w: 0.04, h: 0.07 },
    Kind { id: "aerosol", name: "a spray can", rule: Some("flames"), w: 0.06, h: 0.18 },
    Kind { id: "fireworks", name: "fireworks", rule: Some("fireworks"), w: 0.14, h: 0.12 },
    Kind { id: "hammer", name: "a hammer", rule: Some("tools"), w: 0.08, h: 0.24 },
    Kind { id: "wrench", name: "a wrench", rule: Some("tools"), w: 0.06, h: 0.22 },
    Kind { id: "crab", name: "a live crab", rule: Some("animals"), w: 0.16, h: 0.12 },
    Kind { id: "snow_globe", name: "a snow globe", rule: Some("snow_globe"), w: 0.1, h: 0.1 },
    Kind { id: "durian", name: "a durian", rule: Some("durian"), w: 0.16, h: 0.16 },
];

pub fn kind(id: &str) -> Option<&'static Kind> {
    KINDS.iter().find(|k| k.id == id)
}

// ---- rules ---------------------------------------------------------------------------------

/// The rules in the order they arrive: id, the day it first applies, the line in the rulebook.
/// Rules from day 7 on ("snow_globe", "durian") are rules of the day: one of them some days.
pub const RULES: [(&str, u32, &str); 13] = [
    ("expired", 1, "Passports must be in date. Check the expiry date against today's date."),
    ("sharp", 1, "No knives or scissors in cabin bags."),
    ("liquids", 1, "No liquids over 100 ml: big bottles of water or perfume."),
    ("date", 2, "The boarding pass must be for today's date."),
    ("name", 3, "The name on the boarding pass must match the passport."),
    ("flames", 3, "No lighters or spray cans."),
    ("photo", 4, "The passport photo must match the face in front of you."),
    ("fireworks", 4, "No fireworks. Not even small ones."),
    ("cancelled", 5, "Cancelled flights: nobody boards a flight to a city on today's cancelled list."),
    ("tools", 5, "No hammers or wrenches in cabin bags."),
    ("animals", 6, "No live animals in cabin bags. Yes, crabs too."),
    ("snow_globe", 7, "Rule of the day: no snow globes (the liquid inside counts)."),
    ("durian", 7, "Rule of the day: no durians. The airline says the smell is too strong."),
];
const DAILY_RULES: [&str; 2] = ["snow_globe", "durian"];

pub fn rule_text(id: &str) -> &'static str {
    RULES.iter().find(|r| r.0 == id).map(|r| r.2).unwrap_or("")
}

// ---- people ----------------------------------------------------------------------------------

const FIRST: [&str; 60] = [
    "Aisha", "Ben", "Carlos", "Dara", "Elena", "Femi", "Grace", "Hiro", "Ines", "Jamal", "Kavya", "Liam", "Mei", "Nikolai",
    "Olu", "Priya", "Quinn", "Rosa", "Sanjay", "Tomas", "Uma", "Victor", "Wen", "Ximena", "Yusuf", "Zara", "Arjun", "Bea",
    "Chloe", "Diego", "Emre", "Farah", "Gus", "Hana", "Ivan", "Joon", "Kofi", "Lucia", "Mateo", "Nadia", "Omar", "Pia",
    "Rafael", "Sofia", "Tariq", "Uri", "Vera", "Will", "Yara", "Zeke", "Anika", "Bruno", "Celia", "Dev", "Esme", "Felix",
    "Gita", "Hugo", "Ida", "Jonah",
];
const LAST: [&str; 50] = [
    "Okafor", "Silva", "Tanaka", "Haddad", "Novak", "Kapoor", "Mensah", "Lindqvist", "Moreau", "Kowalski", "Reyes", "Chen",
    "Petrov", "Adeyemi", "Nakamura", "Rossi", "Fischer", "Sharma", "Osei", "Nguyen", "Garcia", "Kim", "Dubois", "Ali",
    "Jensen", "Popescu", "Mwangi", "Santos", "Ivanova", "Kaur", "Brennan", "Castillo", "Yilmaz", "Andersen", "Herrera",
    "Abe", "Costa", "Weber", "Banerjee", "Mahlangu", "Quinn", "Larsen", "Ortiz", "Farouk", "Lim", "Muller", "Sato",
    "Rahman", "Torres", "Walsh",
];
const COUNTRIES: [&str; 30] = [
    "Canada", "Brazil", "Japan", "Nigeria", "India", "Sweden", "France", "Kenya", "Mexico", "Australia", "Ireland", "Korea",
    "Egypt", "Norway", "Ghana", "Spain", "Italy", "Chile", "Vietnam", "Poland", "Portugal", "Peru", "Turkey", "Germany",
    "Singapore", "Malaysia", "Philippines", "New Zealand", "Morocco", "Iceland",
];
const CITIES: [&str; 18] = [
    "London", "Tokyo", "Lisbon", "Nairobi", "Toronto", "Sydney", "Mumbai", "Lima", "Oslo", "Cairo", "Seoul", "Mexico City",
    "Reykjavik", "Singapore", "Rome", "Cape Town", "Vancouver", "Istanbul",
];

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Fault {
    None,
    Expired,
    Date,
    Name,
    Photo,
    Cancelled,
}

impl Fault {
    fn rule(&self) -> Option<&'static str> {
        match self {
            Fault::None => None,
            Fault::Expired => Some("expired"),
            Fault::Date => Some("date"),
            Fault::Name => Some("name"),
            Fault::Photo => Some("photo"),
            Fault::Cancelled => Some("cancelled"),
        }
    }
}

#[derive(Serialize, Clone, Debug)]
pub struct Item {
    pub kind: String,
    /// Centre in the bag (0..1 across, 0..1 down) and turn in degrees.
    pub x: f64,
    pub y: f64,
    pub rot: f64,
    /// Lies under another item (harder to see).
    pub under: bool,
    pub banned: bool,
}

#[derive(Serialize, Clone, Debug)]
pub struct Traveller {
    /// Seed of how they look; the passport photo uses `photo` (the same unless it's a fake).
    pub look: u32,
    pub photo: u32,
    /// How many features differ in a fake photo (2 is easy, 1 is hard).
    pub photo_diff: u32,
    pub name: String,
    pub pass_name: String,
    pub country: String,
    pub born: String,
    pub expires: String,
    pub bp_date: String,
    pub flight: String,
    pub dest: String,
    pub seat: String,
    pub bag: Vec<Item>,
    pub bag_style: u32,
    /// The answers (for the supervisor's hints and the feedback).
    pub fault: Fault,
    pub fault_text: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct Shift {
    /// Day number, or 0 for the daily shift.
    pub day: u32,
    pub date: String,
    pub rules: Vec<String>,
    pub new_rules: Vec<String>,
    pub cancelled: Vec<String>,
    pub travellers: Vec<Traveller>,
    pub hints: u32,
    pub forgive: u32,
}

fn active_rules(day: u32, r: &mut Rng) -> Vec<String> {
    let mut v: Vec<String> = RULES
        .iter()
        .filter(|(id, d, _)| *d <= day && !DAILY_RULES.contains(id))
        .map(|(id, _, _)| id.to_string())
        .collect();
    if day >= 7 && r.chance(0.7) {
        v.push(r.pick(&DAILY_RULES).to_string());
    }
    v
}

fn name_typo(name: &str, r: &mut Rng) -> String {
    // change one letter of the first name, or swap the surname
    let parts: Vec<&str> = name.split(' ').collect();
    if r.chance(0.5) {
        let first: Vec<char> = parts[0].chars().collect();
        let i = 1 + r.range(0, first.len() as i64 - 2) as usize;
        let vowels = ['A', 'E', 'I', 'O', 'U'];
        let mut f = first.clone();
        let c = f[i];
        let mut nc = *r.pick(&vowels);
        if nc == c.to_ascii_uppercase() {
            nc = if nc == 'A' { 'E' } else { 'A' };
        }
        f[i] = nc;
        format!("{} {}", f.iter().collect::<String>(), parts[1])
    } else {
        let mut other = *r.pick(&LAST);
        if other.to_uppercase() == parts[1] {
            other = "Smith";
        }
        format!("{} {}", parts[0], other.to_uppercase())
    }
}

/// Lays out a bag: 4 to 9 things, the banned ones chosen by the shift, spread so most can be
/// seen; at higher days a banned thing may lie under clothes.
fn pack(r: &mut Rng, day: u32, banned: &[&'static Kind], allowed: &[&'static Kind], rules: &[String]) -> Vec<Item> {
    let n = (4 + r.range(0, 2 + (day as i64).min(4))) as usize;
    let mut kinds: Vec<&Kind> = banned.to_vec();
    while kinds.len() < n {
        let k = *r.pick(allowed);
        if kinds.iter().filter(|x| x.id == k.id).count() < 1 || matches!(k.id, "shirt" | "book") {
            kinds.push(k);
        }
    }
    r.shuffle(&mut kinds);
    // big things first, so small ones land on top of them
    kinds.sort_by(|a, b| (b.w * b.h).partial_cmp(&(a.w * a.h)).unwrap());
    let mut out: Vec<Item> = Vec::new();
    let mut placed: Vec<(f64, f64, f64, f64)> = Vec::new();
    for k in kinds {
        let mut best = (0.5, 0.5, f64::MAX);
        for _ in 0..24 {
            let x = 0.12 + r.f() * 0.76;
            let y = 0.14 + r.f() * 0.72;
            let overlap: f64 = placed
                .iter()
                .map(|(px, py, pw, ph)| {
                    let ox = ((pw + k.w) / 2.0 - (x - px).abs()).max(0.0);
                    let oy = ((ph + k.h) / 2.0 - (y - py).abs()).max(0.0);
                    ox * oy
                })
                .sum();
            if overlap < best.2 {
                best = (x, y, overlap);
            }
        }
        let banned_here = k.rule.map(|ru| rules.iter().any(|x| x == ru)).unwrap_or(false);
        // a banned thing may be hidden under clothes from day 4
        let hide = banned_here && day >= 4 && r.chance(0.25);
        let rot = (r.range(-3, 3) * 15) as f64 + if r.chance(0.3) { 90.0 } else { 0.0 };
        placed.push((best.0, best.1, k.w, k.h));
        out.push(Item { kind: k.id.into(), x: best.0, y: best.1, rot, under: hide, banned: banned_here });
    }
    // hidden ones go first so the screen draws them beneath
    out.sort_by_key(|i| !i.under);
    out
}

impl Shift {
    pub fn make(day: u32, daily: Option<i32>, up: &Upgrades) -> Shift {
        let seed = match daily {
            Some(d) => 0xDA11 ^ (d as u64).wrapping_mul(0x9E3779B97F4A7C15),
            None => 0xBA66 + day as u64 * 7919,
        };
        let mut r = Rng::new(seed);
        let level = if daily.is_some() { day.max(3) } else { day };
        let today = match daily {
            Some(d) => d,
            None => 20 + (day as i32 - 1) * 3 + r.range(0, 2) as i32,
        };
        let rules = active_rules(level, &mut r);
        let new_rules: Vec<String> = if daily.is_some() {
            vec![]
        } else {
            RULES
                .iter()
                .filter(|(id, d, _)| (*d == day && !DAILY_RULES.contains(id)) || (DAILY_RULES.contains(id) && rules.iter().any(|x| x == id)))
                .map(|(id, _, _)| id.to_string())
                .collect()
        };
        let has = |id: &str| rules.iter().any(|x| x == id);
        let mut cities: Vec<&str> = CITIES.to_vec();
        r.shuffle(&mut cities);
        let flights: Vec<&str> = cities[0..6].to_vec();
        let cancelled: Vec<String> = if has("cancelled") { vec![flights[5].to_string()] } else { vec![] };
        let n = if daily.is_some() { 10 } else { (6 + day.min(8)) as usize };
        let banned_kinds: Vec<&'static Kind> = KINDS.iter().filter(|k| k.rule.map(|ru| has(ru)).unwrap_or(false)).collect();
        // things that look worrying but are allowed show up more once players know the rules
        let allowed: Vec<&'static Kind> = KINDS.iter().filter(|k| k.rule.map(|ru| !has(ru)).unwrap_or(true)).collect();
        let doc_faults: Vec<Fault> = [Fault::Expired, Fault::Date, Fault::Name, Fault::Photo, Fault::Cancelled]
            .into_iter()
            .filter(|f| has(f.rule().unwrap()))
            .collect();
        // who has a problem: about a quarter with papers, about a third with bags, never the first
        let mut order: Vec<usize> = (1..n).collect();
        r.shuffle(&mut order);
        let n_doc = if doc_faults.is_empty() { 0 } else { ((n as f64 * if day <= 2 { 0.2 } else { 0.27 }).round() as usize).max(1) };
        let n_bag = if banned_kinds.is_empty() { 0 } else { ((n as f64 * 0.32).round() as usize).max(2) };
        let doc_set: Vec<usize> = order.iter().copied().take(n_doc).collect();
        let bag_set: Vec<usize> = order.iter().copied().skip(n_doc).take(n_bag).collect();
        let mut used_looks: Vec<u32> = vec![];
        let mut travellers = Vec::new();
        for i in 0..n {
            let mut look = (r.next_u64() % 1_000_000) as u32 + 1;
            while used_looks.contains(&look) {
                look += 1;
            }
            used_looks.push(look);
            let first = *r.pick(&FIRST);
            let last = *r.pick(&LAST);
            let name = format!("{} {}", first, last.to_uppercase());
            let country = r.pick(&COUNTRIES).to_string();
            let born = date_label(-365 * r.range(18, 75) as i32 - r.range(0, 364) as i32);
            let mut expires_d = today + r.range(60, 3000) as i32;
            let mut bp_d = today;
            let mut pass_name = name.clone();
            let mut photo = look;
            let mut photo_diff = 0;
            let mut dest = flights[r.range(0, 4) as usize].to_string();
            // the first traveller of a day is always fine, so the day starts gently
            let doc = doc_set.contains(&i);
            let mut fault = Fault::None;
            let mut fault_text = String::new();
            if doc {
                // a new rule shows up more on the day it arrives
                let fresh: Vec<&Fault> = doc_faults.iter().filter(|f| new_rules.iter().any(|x| x == f.rule().unwrap())).collect();
                fault = if !fresh.is_empty() && r.chance(0.6) { (*r.pick(&fresh)).clone() } else { r.pick(&doc_faults).clone() };
                match fault {
                    Fault::Expired => {
                        expires_d = today - if r.chance(0.5) { r.range(1, 40) as i32 } else { r.range(200, 1500) as i32 };
                        fault_text = format!("The passport expired on {}.", date_label(expires_d));
                    }
                    Fault::Date => {
                        bp_d = today + if r.chance(0.5) { 1 } else { -1 } * r.range(1, 3) as i32;
                        fault_text = format!("The boarding pass is for {}, not today.", date_label(bp_d));
                    }
                    Fault::Name => {
                        pass_name = name_typo(&name, &mut r);
                        fault_text = format!("The boarding pass says {}, but the passport says {}.", pass_name, name);
                    }
                    Fault::Photo => {
                        photo = (r.next_u64() % 1_000_000) as u32 + 1_000_001;
                        photo_diff = if day <= 6 { 3 } else if day <= 10 { 2 } else { 1 + r.range(0, 1) as u32 };
                        fault_text = "The passport photo is someone else.".into();
                    }
                    Fault::Cancelled => {
                        dest = cancelled[0].clone();
                        fault_text = format!("Flights to {} are cancelled today.", dest);
                    }
                    Fault::None => {}
                }
            }
            // what is in the bag: about a third carry something banned (never on the first)
            let mut bad: Vec<&'static Kind> = vec![];
            if bag_set.contains(&i) {
                bad.push(*r.pick(&banned_kinds));
                if day >= 5 && r.chance(0.2) {
                    let k = *r.pick(&banned_kinds);
                    if k.id != bad[0].id {
                        bad.push(k);
                    }
                }
            }
            let bag = pack(&mut r, day, &bad, &allowed, &rules);
            let fl = format!("BC {}", 100 + r.range(0, 899));
            let seat = format!("{}{}", r.range(3, 38), ["A", "B", "C", "D", "E", "F"][r.range(0, 5) as usize]);
            travellers.push(Traveller {
                look,
                photo,
                photo_diff,
                name,
                pass_name,
                country,
                born,
                expires: date_label(expires_d),
                bp_date: date_label(bp_d),
                flight: fl,
                dest,
                seat,
                bag,
                bag_style: r.range(0, 5) as u32,
                fault,
                fault_text,
            });
        }
        Shift {
            day: if daily.is_some() { 0 } else { day },
            date: date_label(today),
            rules,
            new_rules,
            cancelled,
            travellers,
            hints: 1 + up.trainee,
            forgive: up.coffee,
        }
    }
}

// ---- judging ---------------------------------------------------------------------------------

#[derive(Serialize, Clone, Debug, Default)]
pub struct Verdict {
    /// The player's call on the documents was right.
    pub docs_ok: bool,
    /// Indexes of banned things the player flagged, missed, and harmless things flagged.
    pub caught: Vec<usize>,
    pub missed: Vec<usize>,
    pub wrong: Vec<usize>,
    pub mistakes: u32,
    pub points: i32,
    /// Refused someone whose papers were fine.
    pub wrongly_refused: bool,
    /// Let through someone whose papers were not fine.
    pub let_through: bool,
}

pub fn judge(t: &Traveller, refused: bool, flags: &[usize]) -> Verdict {
    let mut v = Verdict::default();
    let fault = t.fault != Fault::None;
    if refused {
        v.docs_ok = fault;
        v.wrongly_refused = !fault;
        if fault {
            v.points += 12;
        } else {
            v.mistakes += 1;
            v.points -= 8;
        }
        return v;
    }
    v.docs_ok = !fault;
    if fault {
        v.let_through = true;
        v.mistakes += 1;
        v.points -= 8;
    } else {
        v.points += 6;
    }
    for (i, it) in t.bag.iter().enumerate() {
        let flagged = flags.contains(&i);
        match (it.banned, flagged) {
            (true, true) => {
                v.caught.push(i);
                v.points += 8;
            }
            (true, false) => {
                v.missed.push(i);
                v.mistakes += 1;
                v.points -= 8;
            }
            (false, true) => {
                v.wrong.push(i);
                v.points -= 3;
            }
            _ => {}
        }
    }
    // pointless searches annoy people; three in one bag count as a mistake
    if v.wrong.len() >= 3 {
        v.mistakes += 1;
    }
    if v.mistakes == 0 && v.caught.is_empty() {
        v.points += 2;
    }
    v
}

pub fn stars_for(mistakes: u32, forgive: u32) -> u32 {
    match mistakes.saturating_sub(forgive) {
        0 => 3,
        1 => 2,
        2..=3 => 1,
        _ => 0,
    }
}

// ---- progress ----------------------------------------------------------------------------------

/// Upgrades: id, prices for each next level.
const UPGRADES: [(&str, &[u32]); 4] = [
    ("trainee", &[150, 350, 700]),
    ("coffee", &[250, 600]),
    ("scanner", &[200, 500]),
    ("desk", &[120, 260, 480]),
];

pub fn price(what: &str, have: u32) -> Option<u32> {
    let (_, p) = UPGRADES.iter().find(|(w, _)| *w == what)?;
    p.get(have as usize).copied()
}

#[derive(Serialize, Deserialize, Default, Clone, Copy)]
pub struct Upgrades {
    /// More supervisor hints each shift.
    pub trainee: u32,
    /// Mistakes forgiven each shift.
    pub coffee: u32,
    /// Zoom (1) and metal outlines (2) on the X-ray.
    pub scanner: u32,
    /// A nicer desk: plant, mug, radio. Pay +10% a level.
    pub desk: u32,
}

impl Upgrades {
    fn get(&self, w: &str) -> Option<u32> {
        match w {
            "trainee" => Some(self.trainee),
            "coffee" => Some(self.coffee),
            "scanner" => Some(self.scanner),
            "desk" => Some(self.desk),
            _ => None,
        }
    }
    fn bump(&mut self, w: &str) {
        match w {
            "trainee" => self.trainee += 1,
            "coffee" => self.coffee += 1,
            "scanner" => self.scanner += 1,
            "desk" => self.desk += 1,
            _ => {}
        }
    }
}

#[derive(Serialize, Deserialize, Default)]
pub struct Save {
    pub version: u32,
    /// The next day to work (1 on the first day).
    pub day: u32,
    pub stars: Vec<u8>,
    pub coins: u32,
    pub up: Upgrades,
    pub travellers: u32,
    pub caught: u32,
    /// What has been caught, by kind, for the shelf of confiscated things.
    pub shelf: Vec<(String, u32)>,
    pub daily_last: i32,
    pub daily_streak: u32,
    pub daily_best: u32,
    pub last_pay: u32,
    pub doubled: bool,
}

pub struct Game {
    pub save: Save,
    dirty: bool,
    shift: Option<Shift>,
    verdicts: Vec<Option<Verdict>>,
    hints_left: u32,
    daily_today: Option<i32>,
}

impl Game {
    pub fn load(json: Option<&str>) -> Game {
        let mut save: Save = json.and_then(|j| serde_json::from_str(j).ok()).unwrap_or_default();
        save.version = 1;
        if save.day == 0 {
            save.day = 1;
        }
        Game { save, dirty: false, shift: None, verdicts: vec![], hints_left: 0, daily_today: None }
    }

    pub fn to_json(&self) -> String {
        serde_json::to_string(&self.save).unwrap()
    }

    pub fn take_dirty(&mut self) -> bool {
        std::mem::take(&mut self.dirty)
    }

    fn state(&self) -> Value {
        let s = &self.save;
        let ups: Vec<Value> = UPGRADES
            .iter()
            .map(|(w, p)| {
                let have = s.up.get(w).unwrap_or(0);
                json!({"what": w, "have": have, "max": p.len(), "price": price(w, have)})
            })
            .collect();
        let known: Vec<Value> = RULES
            .iter()
            .filter(|(id, d, _)| *d < s.day || (DAILY_RULES.contains(id) && s.day > 7))
            .map(|(id, d, text)| json!({"id": id, "day": d, "text": text}))
            .collect();
        json!({
            "day": s.day,
            "stars": s.stars.iter().map(|&x| x as u32).sum::<u32>(),
            "starsByDay": s.stars,
            "coins": s.coins,
            "upgrades": ups,
            "travellers": s.travellers,
            "caught": s.caught,
            "shelf": s.shelf,
            "rules": known,
            "dailyStreak": s.daily_streak,
            "dailyBest": s.daily_best,
            "dailyLast": s.daily_last,
            "canDouble": s.last_pay > 0 && !s.doubled,
        })
    }

    pub fn dispatch(&mut self, cmd: &str, args: &Value) -> Result<Value, String> {
        match cmd {
            "state" => Ok(self.state()),
            "start" => {
                let daily = args["daily"].as_i64().map(|d| d as i32);
                let day = match daily {
                    Some(_) => self.save.day.saturating_sub(1).max(1),
                    None => {
                        let d = args["day"].as_u64().unwrap_or(self.save.day as u64) as u32;
                        if d == 0 || d > self.save.day {
                            return Err("That day hasn't come yet".into());
                        }
                        d
                    }
                };
                let sh = Shift::make(day, daily, &self.save.up);
                self.verdicts = vec![None; sh.travellers.len()];
                self.hints_left = sh.hints;
                self.daily_today = daily;
                let out = serde_json::to_value(&sh).unwrap();
                self.shift = Some(sh);
                Ok(out)
            }
            "judge" => {
                let sh = self.shift.as_ref().ok_or("No shift is on")?;
                let i = args["i"].as_u64().ok_or("Which traveller?")? as usize;
                let t = sh.travellers.get(i).ok_or("Nobody there")?;
                if self.verdicts[i].is_some() {
                    return Err("Already judged".into());
                }
                let refused = args["refuse"].as_bool().unwrap_or(false);
                let flags: Vec<usize> = args["flags"]
                    .as_array()
                    .map(|a| a.iter().filter_map(|x| x.as_u64().map(|x| x as usize)).filter(|&x| x < t.bag.len()).collect())
                    .unwrap_or_default();
                let v = judge(t, refused, &flags);
                self.verdicts[i] = Some(v.clone());
                Ok(json!({
                    "verdict": v,
                    "fault": t.fault,
                    "faultText": t.fault_text,
                    "banned": t.bag.iter().enumerate().filter(|(_, it)| it.banned).map(|(k, it)| json!({"i": k, "kind": it.kind, "name": kind(&it.kind).map(|x| x.name).unwrap_or(""), "rule": kind(&it.kind).and_then(|x| x.rule)})).collect::<Vec<_>>(),
                }))
            }
            "hint" => {
                if self.shift.is_none() {
                    return Err("No shift is on".into());
                }
                if args["ad"].as_bool() == Some(true) {
                    self.hints_left += 1;
                }
                if self.hints_left == 0 {
                    return Ok(json!({"ok": false, "left": 0}));
                }
                self.hints_left -= 1;
                Ok(json!({"ok": true, "left": self.hints_left}))
            }
            "finish" => {
                let sh = self.shift.take().ok_or("No shift is on")?;
                let vs: Vec<Verdict> = self.verdicts.drain(..).map(|v| v.unwrap_or(Verdict { mistakes: 1, ..Default::default() })).collect();
                let mistakes: u32 = vs.iter().map(|v| v.mistakes).sum();
                let points: i32 = vs.iter().map(|v| v.points).sum();
                let caught: u32 = vs.iter().map(|v| v.caught.len() as u32).sum();
                let stars = stars_for(mistakes, sh.forgive);
                let base = points.max(0) as u32 + 10 * stars;
                let pay = base + base * self.save.up.desk / 10;
                let s = &mut self.save;
                s.coins += pay;
                s.last_pay = pay;
                s.doubled = false;
                s.travellers += vs.len() as u32;
                s.caught += caught;
                for (t, v) in sh.travellers.iter().zip(vs.iter()) {
                    for &k in &v.caught {
                        let id = t.bag[k].kind.clone();
                        match s.shelf.iter_mut().find(|(x, _)| *x == id) {
                            Some(e) => e.1 += 1,
                            None => s.shelf.push((id, 1)),
                        }
                    }
                }
                let mut best = false;
                let mut next = false;
                let mut streak = s.daily_streak;
                if let Some(d) = self.daily_today.take() {
                    if s.daily_last != d || s.daily_streak == 0 {
                        streak = if s.daily_last == d - 1 { s.daily_streak + 1 } else { 1 };
                        s.daily_streak = streak;
                        s.daily_best = s.daily_best.max(streak);
                        s.daily_last = d;
                    }
                } else {
                    let i = (sh.day - 1) as usize;
                    if s.stars.len() <= i {
                        s.stars.resize(i + 1, 0);
                    }
                    best = stars as u8 > s.stars[i];
                    s.stars[i] = s.stars[i].max(stars as u8);
                    if stars >= 1 && sh.day == s.day {
                        s.day += 1;
                        next = true;
                    }
                }
                self.dirty = true;
                Ok(json!({
                    "stars": stars, "mistakes": mistakes, "forgiven": mistakes.min(sh.forgive), "points": points,
                    "pay": pay, "caught": caught, "people": vs.len(), "best": best, "nextDay": next,
                    "daily": sh.day == 0, "streak": streak, "state": self.state(),
                }))
            }
            "double" => {
                let s = &mut self.save;
                if s.last_pay == 0 || s.doubled {
                    return Err("Nothing to double".into());
                }
                s.coins += s.last_pay;
                s.doubled = true;
                self.dirty = true;
                Ok(self.state())
            }
            "buy" => {
                let w = args["what"].as_str().ok_or("Buy what?")?;
                let have = self.save.up.get(w).ok_or("No such upgrade")?;
                let p = price(w, have).ok_or("Already the best")?;
                if self.save.coins < p {
                    return Err("Not enough coins".into());
                }
                self.save.coins -= p;
                self.save.up.bump(w);
                self.dirty = true;
                Ok(self.state())
            }
            "reset" => {
                self.save = Save::default();
                self.save.day = 1;
                self.save.version = 1;
                self.shift = None;
                self.dirty = true;
                Ok(self.state())
            }
            "daily_seed" => Ok(json!(seed_of(args["s"].as_str().unwrap_or("")))),
            _ => Err(format!("Unknown command {cmd}")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn calendar() {
        assert_eq!(ymd(0), (2027, 1, 1));
        assert_eq!(ymd(59), (2027, 3, 1));
        assert_eq!(ymd(365), (2028, 1, 1));
        assert_eq!(ymd(-1), (2026, 12, 31));
        assert_eq!(date_label(31), "01 FEB 2027");
    }

    #[test]
    fn shifts_grow_and_follow_their_rules() {
        let up = Upgrades::default();
        for day in 1..=14 {
            let s = Shift::make(day, None, &up);
            assert_eq!(s.travellers.len(), (6 + day.min(8)) as usize);
            assert!(s.travellers[0].fault == Fault::None && s.travellers[0].bag.iter().all(|i| !i.banned), "day {day} starts gently");
            for t in &s.travellers {
                if let Some(r) = t.fault.rule() {
                    assert!(s.rules.iter().any(|x| x == r), "day {day}: fault {:?} without its rule", t.fault);
                }
                for it in &t.bag {
                    let k = kind(&it.kind).unwrap();
                    assert_eq!(it.banned, k.rule.map(|r| s.rules.iter().any(|x| x == r)).unwrap_or(false));
                    assert!(it.x > 0.0 && it.x < 1.0 && it.y > 0.0 && it.y < 1.0);
                }
                assert!((4..=10).contains(&t.bag.len()));
                match t.fault {
                    Fault::Name => assert_ne!(t.name, t.pass_name),
                    Fault::Photo => assert_ne!(t.look, t.photo),
                    Fault::Cancelled => assert!(s.cancelled.contains(&t.dest)),
                    _ => {}
                }
                if t.fault != Fault::Cancelled {
                    assert!(!s.cancelled.contains(&t.dest));
                }
            }
            // the same day is the same shift every time
            let again = Shift::make(day, None, &up);
            assert_eq!(s.travellers[3].name, again.travellers[3].name);
        }
        let d1 = Shift::make(1, None, &up);
        assert_eq!(d1.new_rules, vec!["expired", "sharp", "liquids"]);
    }

    #[test]
    fn every_day_has_something_to_catch() {
        let up = Upgrades::default();
        for day in 1..=30 {
            let s = Shift::make(day, None, &up);
            let docs = s.travellers.iter().filter(|t| t.fault != Fault::None).count();
            let bags = s.travellers.iter().filter(|t| t.bag.iter().any(|i| i.banned)).count();
            assert!(docs + bags >= 2, "day {day}: only {docs} papers and {bags} bags to catch");
        }
    }

    #[test]
    fn judging() {
        let up = Upgrades::default();
        let s = Shift::make(6, None, &up);
        for t in &s.travellers {
            let bad: Vec<usize> = t.bag.iter().enumerate().filter(|(_, i)| i.banned).map(|(k, _)| k).collect();
            let perfect = if t.fault != Fault::None { judge(t, true, &[]) } else { judge(t, false, &bad) };
            assert_eq!(perfect.mistakes, 0);
            assert!(perfect.points > 0);
            if t.fault == Fault::None {
                let refused = judge(t, true, &[]);
                assert_eq!(refused.mistakes, 1);
                assert!(refused.wrongly_refused);
                if !bad.is_empty() {
                    let missed = judge(t, false, &[]);
                    assert_eq!(missed.missed.len(), bad.len());
                    assert_eq!(missed.mistakes, bad.len() as u32);
                }
            } else {
                assert!(judge(t, false, &bad).let_through);
            }
        }
        assert_eq!(stars_for(0, 0), 3);
        assert_eq!(stars_for(1, 1), 3);
        assert_eq!(stars_for(2, 0), 1);
        assert_eq!(stars_for(5, 0), 0);
    }

    #[test]
    fn a_perfect_day_moves_on_and_pays() {
        let mut g = Game::load(None);
        let sh = g.dispatch("start", &json!({})).unwrap();
        let n = sh["travellers"].as_array().unwrap().len();
        for i in 0..n {
            let t = &sh["travellers"][i];
            let refuse = t["fault"] != "none";
            let flags: Vec<usize> = t["bag"].as_array().unwrap().iter().enumerate().filter(|(_, it)| it["banned"] == true).map(|(k, _)| k).collect();
            let r = g.dispatch("judge", &json!({"i": i, "refuse": refuse, "flags": flags})).unwrap();
            assert_eq!(r["verdict"]["mistakes"], 0);
        }
        let f = g.dispatch("finish", &json!({})).unwrap();
        assert_eq!(f["stars"], 3);
        assert_eq!(f["nextDay"], true);
        assert!(f["pay"].as_u64().unwrap() > 50);
        assert_eq!(g.save.day, 2);
        let coins = g.save.coins;
        g.dispatch("double", &json!({})).unwrap();
        assert_eq!(g.save.coins, coins * 2);
        assert!(g.dispatch("double", &json!({})).is_err());
        assert!(g.dispatch("start", &json!({"day": 5})).is_err());
        // a saved game loads back
        let j = g.to_json();
        let g2 = Game::load(Some(&j));
        assert_eq!(g2.save.day, 2);
    }

    #[test]
    fn daily_streaks() {
        let mut g = Game::load(None);
        for (d, want) in [(100, 1), (101, 2), (101, 2), (103, 1)] {
            g.dispatch("start", &json!({"daily": d})).unwrap();
            let f = g.dispatch("finish", &json!({})).unwrap();
            assert_eq!(f["streak"], want, "day {d}");
        }
        assert_eq!(g.save.daily_best, 2);
        // the daily shift is the same for everyone on a date
        let a = Shift::make(3, Some(500), &Upgrades::default());
        let b = Shift::make(3, Some(500), &Upgrades::default());
        assert_eq!(a.travellers[5].name, b.travellers[5].name);
    }

    #[test]
    fn hints_and_upgrades() {
        let mut g = Game::load(None);
        g.save.coins = 10_000;
        g.dispatch("buy", &json!({"what": "trainee"})).unwrap();
        g.dispatch("start", &json!({})).unwrap();
        assert_eq!(g.dispatch("hint", &json!({})).unwrap()["left"], 1);
        assert_eq!(g.dispatch("hint", &json!({})).unwrap()["left"], 0);
        assert_eq!(g.dispatch("hint", &json!({})).unwrap()["ok"], false);
        assert_eq!(g.dispatch("hint", &json!({"ad": true})).unwrap()["ok"], true);
        for _ in 0..3 {
            g.dispatch("buy", &json!({"what": "desk"})).unwrap();
        }
        assert!(g.dispatch("buy", &json!({"what": "desk"})).is_err());
    }
}
