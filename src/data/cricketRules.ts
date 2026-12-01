export type CricketRuleCategory =
  | "basics"
  | "dismissals"
  | "extras"
  | "overs_powerplay"
  | "bowling_fielding"
  | "drs_tiebreak"
  | "equipment_spirit";

export interface CricketRuleEntry {
  id: string;
  lawRef: string;
  category: CricketRuleCategory;
  keywords: string[];
  title: {
    en: string;
    hi: string;
    or: string;
  };
  summary: {
    en: string;
    hi: string;
    or: string;
  };
  details: {
    en: string[];
    hi: string[];
    or: string[];
  };
}

export const CRICKET_CATEGORY_META: Record<
  CricketRuleCategory,
  {
    label: { en: string; hi: string; or: string };
    badgeClass: string;
  }
> = {
  basics: {
    label: {
      en: "Match, Formats & Pitch",
      hi: "मैच, फॉर्मेट और पिच",
      or: "ମ୍ୟାଚ୍, ଫର୍ମାଟ୍ ଓ ପିଚ୍",
    },
    badgeClass: "bg-sky-500/15 text-sky-300 border border-sky-500/35",
  },
  dismissals: {
    label: {
      en: "Ways of Dismissal (Out)",
      hi: "आउट होने के 10 नियम",
      or: "ଆଉଟ୍ ହେବାର ୧୦ଟି ନିୟମ",
    },
    badgeClass: "bg-rose-500/15 text-rose-300 border border-rose-500/35",
  },
  extras: {
    label: {
      en: "Extras & Penalty Runs",
      hi: "एक्स्ट्रा और पेनल्टी रन",
      or: "ଏକ୍ସଟ୍ରା ଓ ପେନାଲ୍ଟି ରନ୍",
    },
    badgeClass: "bg-amber-500/15 text-amber-300 border border-amber-500/35",
  },
  overs_powerplay: {
    label: {
      en: "Overs, Powerplay & Scoring",
      hi: "ओवर, पावरप्ले और स्कोरिंग",
      or: "ଓଭର, ପାୱାରପ୍ଲେ ଓ ସ୍କୋରିଂ",
    },
    badgeClass: "bg-emerald-500/15 text-emerald-300 border border-emerald-500/35",
  },
  bowling_fielding: {
    label: {
      en: "Bowling & Fielding Rules",
      hi: "गेंदबाज़ी और फील्डिंग नियम",
      or: "ବୋଲିଂ ଓ ଫିଲ୍ଡିଂ ନିୟମ",
    },
    badgeClass: "bg-violet-500/15 text-violet-300 border border-violet-500/35",
  },
  drs_tiebreak: {
    label: {
      en: "DRS, DLS & Super Over",
      hi: "DRS, DLS और सुपर ओवर",
      or: "DRS, DLS ଓ ସୁପର ଓଭର",
    },
    badgeClass: "bg-cyan-500/15 text-cyan-300 border border-cyan-500/35",
  },
  equipment_spirit: {
    label: {
      en: "Bat, Ball, Light & Spirit",
      hi: "बैट, बॉल, लाइट और खेल भावना",
      or: "ବ୍ୟାଟ୍, ବଲ୍, ଆଲୋକ ଓ ଖେଳ ଭାବନା",
    },
    badgeClass: "bg-indigo-500/15 text-indigo-300 border border-indigo-500/35",
  },
};

export const CRICKET_RULES_DATA: CricketRuleEntry[] = [
  {
    id: "players-and-substitutes",
    lawRef: "Laws 1, 2 & 24",
    category: "basics",
    keywords: ["players", "11", "eleven", "substitute", "concussion", "captain", "wicketkeeper", "खिलाड़ी", "सब्स्टीट्यूट"],
    title: {
      en: "Teams, 11 Players, Substitutes & Concussion Sub",
      hi: "टीम (11 खिलाड़ी), सब्स्टीट्यूट और कन्कशन नियम",
      or: "ଦଳ (୧୧ ଖେଳାଳି), ସବ୍‌ଷ୍ଟିଚ୍ୟୁଟ୍ ଓ କନକସନ୍ ନିୟମ",
    },
    summary: {
      en: "Each team plays with 11 players including a captain. A regular substitute can only field, whereas a Concussion Substitute (like-for-like) can bat and bowl.",
      hi: "हर टीम में कप्तान समेत 11 खिलाड़ी खेलते हैं। सामान्य सब्स्टीट्यूट सिर्फ़ फील्डिंग कर सकता है, लेकिन कन्कशन सब्स्टीट्यूट बैटिंग और बॉलिंग दोनों कर सकता है।",
      or: "ପ୍ରତି ଦଳରେ ଅଧିନାୟକଙ୍କ ସମେତ ୧୧ ଜଣ ଖେଳାଳି ଖେଳନ୍ତି। ସାଧାରଣ ସବ୍‌ଷ୍ଟିଚ୍ୟୁଟ୍ କେବଳ ଫିଲ୍ଡିଂ କରିପାରିବେ, କିନ୍ତୁ କନକସନ୍ ସବ୍‌ଷ୍ଟିଚ୍ୟୁଟ୍ ବ୍ୟାଟିଂ ଓ ବୋଲିଂ କରିପାରିବେ।",
    },
    details: {
      en: [
        "11 players per side; match cannot start with fewer than 11 unless agreed, though play continues if a player leaves injured.",
        "Regular substitute fielders CANNOT bat, bowl, or act as captain; they can keep wicket only with umpire approval.",
        "Concussion Replacement (ICC rule): If a player suffers a head/neck concussion, a like-for-like replacement approved by the Match Referee can bat and bowl.",
        "Runners for injured batters are NOT allowed in international cricket.",
      ],
      hi: [
        "दोनों टीमों में 11-11 खिलाड़ी होते हैं; टीम लिस्ट टॉस से पहले (या टॉस पर) देनी होती है।",
        "सामान्य सब्स्टीट्यूट न तो बैटिंग कर सकता है, न बॉलिंग और न ही कप्तानी; अंपायर की अनुमति से विकेटकीपिंग कर सकता है।",
        "कन्कशन नियम: सिर/गर्दन में चोट लगने पर मैच रेफरी की मंजूरी से उसी तरह का खिलाड़ी (like-for-like) आकर बैटिंग और बॉलिंग कर सकता है।",
        "अंतरराष्ट्रीय क्रिकेट में चोटिल बल्लेबाज़ के लिए 'रनर' लेने की अनुमति नहीं है।",
      ],
      or: [
        "ଉଭୟ ଦଳରେ ୧୧ ଜଣ ଲେଖାଏଁ ଖେଳାଳି ଥାଆନ୍ତି।",
        "ସାଧାରଣ ସବ୍‌ଷ୍ଟିଚ୍ୟୁଟ୍ ବ୍ୟାଟିଂ, ବୋଲିଂ କିମ୍ବା ଅଧିନାୟକତ୍ୱ କରିପାରିବେ ନାହିଁ।",
        "କନକସନ୍ ନିୟମ: ମୁଣ୍ଡରେ ଆଘାତ ଲାଗିଲେ ମ୍ୟାଚ୍ ରେଫରୀଙ୍କ ଅନୁମତିରେ ସମାନ ଦକ୍ଷତା ଥିବା ଖେଳାଳି ବ୍ୟାଟିଂ ଓ ବୋଲିଂ କରିପାରିବେ।",
        "ଆନ୍ତର୍ଜାତୀୟ କ୍ରିକେଟରେ ଆହତ ବ୍ୟାଟରଙ୍କ ପାଇଁ 'ରନର୍' ବ୍ୟବସ୍ଥା ବନ୍ଦ ହୋଇଯାଇଛି।",
      ],
    },
  },
  {
    id: "pitch-ground-wickets",
    lawRef: "Laws 6, 7, 8 & 19",
    category: "basics",
    keywords: ["pitch", "22 yards", "crease", "wicket", "stump", "bails", "boundary", "circle", "30 yard", "पिच", "स्टंप", "क्रीज़"],
    title: {
      en: "Pitch Dimensions, Creases, Wickets & Boundary",
      hi: "पिच की लंबाई, क्रीज़, स्टंप्स और बाउंड्री नियम",
      or: "ପିଚ୍‌ର ଲମ୍ବ, କ୍ରିଜ୍, ଷ୍ଟମ୍ପ୍ ଓ ବାଉଣ୍ଡରୀ ନିୟମ",
    },
    summary: {
      en: "The pitch is 22 yards (20.12 m) long between wickets. Stumps stand 28 inches tall and 9 inches wide; boundary is usually 65–90 yards.",
      hi: "पिच की लंबाई 22 गज (20.12 मीटर) होती है। स्टंप्स की ऊँचाई 28 इंच और चौड़ाई 9 इंच होती है, तथा बाउंड्री 65 से 90 गज की होती है।",
      or: "ପିଚ୍‌ର ଲମ୍ବ ୨୨ ଗଜ (୨୦.୧୨ ମିଟର)। ଷ୍ଟମ୍ପ୍‌ର ଉଚ୍ଚତା ୨୮ ଇଞ୍ଚ ଓ ଚଉଡ଼ା ୯ ଇଞ୍ଚ ହୋଇଥାଏ।",
    },
    details: {
      en: [
        "Pitch length: 22 yards (20.12 m) between bowling creases; width: 10 feet (3.05 m).",
        "Popping crease is 4 feet (1.22 m) in front of the bowling crease; return creases are 4 ft 4 in on either side of middle stump.",
        "Stumps: 3 wooden stumps 28 in (71.1 cm) tall, total width 9 in (22.86 cm), topped by 2 bails (not protruding >0.5 in).",
        "30-yard fielding circle: two semicircles of 30 yards (27.43 m) centered on each middle stump, joined by straight lines.",
        "ICC boundary size: minimum 65 yards (59.43 m) and maximum 90 yards (82.29 m) from center of pitch.",
      ],
      hi: [
        "पिच की लंबाई: दोनों बॉलिंग क्रीज़ के बीच 22 गज (20.12 मीटर) और चौड़ाई 10 फीट।",
        "पॉपिंग क्रीज़ बॉलिंग क्रीज़ से 4 फीट (1.22 मीटर) आगे होती है।",
        "विकेट: 3 स्टंप जिनकी ऊँचाई 28 इंच और कुल चौड़ाई 9 इंच होती है, ऊपर 2 बेल्स (गिल्लियाँ) रखी होती हैं।",
        "30-यार्ड सर्कल: दोनों छोर के मिडिल स्टंप से 30 गज (27.43 मीटर) की दूरी का घेरा।",
        "बाउंड्री: पिच के केंद्र से कम से कम 65 गज और अधिकतम 90 गज की दूरी पर रस्सी/बाउंड्री होती है।",
      ],
      or: [
        "ପିଚ୍ ଲମ୍ବ: ୨୨ ଗଜ (୨୦.୧୨ ମିଟର) ଏବଂ ଚଉଡ଼ା ୧୦ ଫୁଟ।",
        "ପପିଂ କ୍ରିଜ୍ ବୋଲିଂ କ୍ରିଜ୍ ଠାରୁ ୪ ଫୁଟ ଆଗରେ ଥାଏ।",
        "ଷ୍ଟମ୍ପ୍: ୩ଟି ଷ୍ଟମ୍ପ୍‌ର ଉଚ୍ଚତା ୨୮ ଇଞ୍ଚ ଓ ମୋଟ ଚଉଡ଼ା ୯ ଇଞ୍ଚ, ଉପରେ ୨ଟି ବେଲ୍ ଥାଏ।",
        "୩୦-ଗଜ ସର୍କଲ: ପିଚ୍‌ର ଉଭୟ ଷ୍ଟମ୍ପ୍‌ରୁ ୨୭.୪୩ ମିଟର ଦୂରତାରେ ଥାଏ।",
      ],
    },
  },
  {
    id: "match-formats",
    lawRef: "ICC Playing Conditions",
    category: "basics",
    keywords: ["test", "odi", "t20", "format", "innings", "follow on", "declare", "टेस्ट", "वनडे", "टी20", "फॉलोऑन"],
    title: {
      en: "Match Formats: Test, ODI & T20I Regulations",
      hi: "मैच के फॉर्मेट: टेस्ट, वनडे (ODI) और टी20 नियम",
      or: "ମ୍ୟାଚ୍ ଫର୍ମାଟ୍: ଟେଷ୍ଟ, ଦିନିକିଆ (ODI) ଓ ଟି-୨୦ ନିୟମ",
    },
    summary: {
      en: "Test matches last up to 5 days (2 innings each, red/pink ball); ODIs are 50 overs per side (white ball); T20Is are 20 overs per side.",
      hi: "टेस्ट मैच 5 दिन (2-2 पारियाँ) का होता है, ODI 50-50 ओवर का और T20 20-20 ओवर का होता है।",
      or: "ଟେଷ୍ଟ ମ୍ୟାଚ୍ ୫ ଦିନ (୨ଟି ଲେଖାଏଁ ଇନିଂସ), ଦିନିକିଆ ୫୦ ଓଭର ଏବଂ ଟି-୨୦ ମ୍ୟାଚ୍ ୨୦ ଓଭର ବିଶିଷ୍ଟ।",
    },
    details: {
      en: [
        "Test Cricket: 5 days, min 90 overs/day, 2 innings per team, unlimited overs per bowler. Follow-on lead required: 200 runs (5-day) or 150 runs (3-4 day). Captain can declare an innings closed at any time.",
        "ODI Cricket: 50 overs per side, white ball (1 new ball from each end). Each bowler may bowl maximum 10 overs. Minimum 20 overs per side needed for a rain-hit result.",
        "T20 International: 20 overs per side (85 min per innings), maximum 4 overs per bowler. Minimum 5 overs per side needed for a result.",
      ],
      hi: [
        "टेस्ट मैच: 5 दिन, रोज़ कम से कम 90 ओवर, कोई ओवर लिमिट नहीं। 5-दिवसीय टेस्ट में 200+ रन की बढ़त पर विपक्षी को फॉलो-ऑन दिया जा सकता है। कप्तान कभी भी पारी घोषित (Declare) कर सकता है।",
        "ODI (वनडे): दोनों टीमों को 50 ओवर, एक बॉलर अधिकतम 10 ओवर डाल सकता है। बारिश होने पर नतीजे के लिए कम से कम 20-20 ओवर जरूरी।",
        "T20I: 20-20 ओवर का मैच, एक बॉलर अधिकतम 4 ओवर डाल सकता है। बारिश में नतीजे के लिए कम से कम 5-5 ओवर जरूरी।",
      ],
      or: [
        "ଟେଷ୍ଟ କ୍ରିକେଟ୍: ୫ ଦିନ, ଦିନକୁ ୯୦ ଓଭର। ୨୦୦ ରନ୍ ଅଗ୍ରଣୀ ହେଲେ ଫଲୋ-ଅନ୍ ଦିଆଯାଇପାରିବ।",
        "ODI: ୫୦ ଓଭର, ଜଣେ ବୋଲର ସର୍ବାଧିକ ୧୦ ଓଭର ବୋଲିଂ କରିପାରିବେ। ଫଳାଫଳ ପାଇଁ ଅତ୍ୟନ୍ତ କମ୍ ୨୦ ଓଭର ଦରକାର।",
        "T20I: ୨୦ ଓଭର, ଜଣେ ବୋଲର ସର୍ବାଧିକ ୪ ଓଭର ପକାଇପାରିବେ। ଫଳାଫଳ ପାଇଁ ଅତ୍ୟନ୍ତ କମ୍ ୫ ଓଭର ଦରକାର।",
      ],
    },
  },
  {
    id: "bowled-caught-stumped",
    lawRef: "Laws 32, 33 & 39",
    category: "dismissals",
    keywords: ["bowled", "caught", "catch", "stumped", "stumping", "clean bowled", "आउट", "बोल्ड", "कैच", "स्टंपिंग"],
    title: {
      en: "Dismissals: Bowled, Caught & Stumped",
      hi: "आउट नियम: बोल्ड, कैच और स्टंपिंग",
      or: "ଆଉଟ୍ ନିୟମ: ବୋଲ୍ଡ, କ୍ୟାଚ୍ ଓ ଷ୍ଟମ୍ପିଂ",
    },
    summary: {
      en: "Bowled occurs when a legal ball breaks the wicket; Caught when a fielder catches a struck ball cleanly before it bounces; Stumped when the keeper breaks stumps while the batter is out of their ground without attempting a run.",
      hi: "वैध गेंद से स्टंप बिखरने पर बोल्ड, बिना टप्पा खाए गेंद पकड़ने पर कैच, और क्रीज़ से बाहर निकलने पर कीपर द्वारा गिल्लियाँ उड़ाने पर स्टंपिंग आउट होता है।",
      or: "ବୈଧ ବଲ୍‌ରେ ଷ୍ଟମ୍ପ୍ ଭାଙ୍ଗିଲେ ବୋଲ୍ଡ, ତଳେ ନ ପଡ଼ି ଧରିଲେ କ୍ୟାଚ୍ ଏବଂ ରନ୍ ନେବା ଛଡ଼ା କ୍ରିଜ୍ ବାହାରେ ଥିଲେ କିପର ଷ୍ଟମ୍ପିଂ କରିପାରିବେ।",
    },
    details: {
      en: [
        "Bowled (Law 32): At least one bail is completely dislodged from the stumps by the bowled ball (even off bat/body), provided it is NOT a No-Ball. Takes precedence over every other dismissal.",
        "Caught (Law 33): Batter hits ball with bat (or glove holding bat) and a fielder catches it cleanly inside the boundary without touching the boundary rope or ground. Not valid on a No-Ball.",
        "New Catch Rule (Law 18.11): When a batter is Caught, the NEW batter always takes strike for the next ball (unless it is the end of the over), even if batters crossed while the ball was in the air.",
        "Stumped (Law 39): Batter steps outside popping crease playing a shot (not attempting a run) and the wicketkeeper dislodges a bail (legal on Wide ball too, NOT on No-Ball).",
      ],
      hi: [
        "बोल्ड: वैध गेंद (नो-बॉल न हो) बल्ले या शरीर से लगकर भी स्टंप की कम से कम एक गिल्ली गिरा दे तो बोल्ड आउट।",
        "कैच: बल्ले (या बैट पकड़े ग्लव्स) से लगकर गेंद जमीन पर गिरे बिना फील्डर पकड़ ले और उसका पैर बाउंड्री को न छुए। नो-बॉल पर कैच आउट नहीं होता।",
        "नया कैच नियम: कैच आउट होने पर अगर दोनों बल्लेबाज़ क्रॉस भी कर लें, तब भी नया बल्लेबाज़ ही स्ट्राइक लेगा (जब तक ओवर खत्म न हो)।",
        "स्टंपिंग: रन लेने की कोशिश के बिना बल्लेबाज़ क्रीज़ से बाहर हो और कीपर बेल्स उड़ा दे। वाइड बॉल पर स्टंप आउट होता है, नो-बॉल पर नहीं।",
      ],
      or: [
        "ବୋଲ୍ଡ: ବୈଧ ବଲ୍ (ନୋ-ବଲ୍ ନୁହେଁ) ଷ୍ଟମ୍ପ୍‌ରୁ ବେଲ୍ ଖସାଇ ଦେଲେ ବୋଲ୍ଡ।",
        "କ୍ୟାଚ୍: ବ୍ୟାଟ୍ କିମ୍ବା ଗ୍ଲୋଭ୍‌ରେ ବାଜି ବଲ୍ ମାଟି ନ ଛୁଇଁ ଧରାପଡ଼ିଲେ କ୍ୟାଚ୍ ଆଉଟ୍।",
        "ନୂଆ କ୍ୟାଚ୍ ନିୟମ: କ୍ୟାଚ୍ ଆଉଟ୍ ପରେ ବ୍ୟାଟରମାନେ କ୍ରସ୍ କଲେ ବି ନୂଆ ବ୍ୟାଟର ହିଁ ଷ୍ଟ୍ରାଇକ୍ ନେବେ।",
        "ଷ୍ଟମ୍ପିଂ: ୱାଇଡ୍ ବଲ୍‌ରେ ଷ୍ଟମ୍ପିଂ ହୋଇପାରିବ, କିନ୍ତୁ ନୋ-ବଲ୍‌ରେ ନୁହେଁ।",
      ],
    },
  },
  {
    id: "lbw-law",
    lawRef: "Law 36",
    category: "dismissals",
    keywords: ["lbw", "leg before wicket", "pitching", "impact", "missing", "umpire call", "एलबीडब्ल्यू"],
    title: {
      en: "LBW (Leg Before Wicket) — Exact Conditions",
      hi: "LBW (लेग बिफोर विकेट) के पूरे नियम",
      or: "LBW (ଲେଗ୍ ବିଫୋର ୱିକେଟ୍) ନିୟମ",
    },
    summary: {
      en: "A batter is out LBW if a legal ball hits their body without hitting the bat first, does not pitch outside leg stump, and would have gone on to hit the stumps.",
      hi: "अगर वैध गेंद बिना बल्ले से लगे शरीर पर लगे, लेग स्टंप के बाहर टप्पा न खाई हो, और सीधे स्टंप पर जाकर लग रही हो तो LBW आउट होता है।",
      or: "ବୈଧ ବଲ୍ ବ୍ୟାଟ୍‌ରେ ନ ବାଜି ପାଦ ବା ଦେହରେ ଲାଗିଲେ, ଲେଗ୍ ଷ୍ଟମ୍ପ୍ ବାହାରେ ପିଚ୍ ନ ହୋଇଥିଲେ ଏବଂ ଷ୍ଟମ୍ପ୍‌ରେ ବାଜିବାର ଥିଲେ LBW ଆଉଟ୍ ହୁଏ।",
    },
    details: {
      en: [
        "No-Ball check: Cannot be out LBW off a No-Ball.",
        "No Bat First: Ball must strike pad/body before hitting bat or glove holding bat.",
        "Pitching: Ball must pitch in line between wicket and wicket, OR outside off stump (NEVER outside leg stump).",
        "Impact: Ball must hit body in line with the stumps—OR outside off stump ONLY if the batter offered NO genuine shot.",
        "Hitting Wickets: Ball projection must go on to hit the stumps (under DRS, >50% of the ball must hit stumps to overturn a Not Out, otherwise Umpire's Call stands).",
      ],
      hi: [
        "गेंद नो-बॉल नहीं होनी चाहिए और शरीर पर लगने से पहले बल्ले या ग्लव्स को नहीं छूनी चाहिए।",
        "पिचिंग (Pitching): गेंद दोनों स्टंप्स की सीध में या ऑफ स्टंप के बाहर टप्पा खा सकती है, लेकिन लेग स्टंप के बाहर पिच होने पर LBW आउट नहीं होता।",
        "इम्पैक्ट (Impact): शरीर पर गेंद स्टंप्स की लाइन में लगनी चाहिए; अगर बल्लेबाज़ शॉट खेलने की कोशिश न करे (leave करे) तो ऑफ स्टंप के बाहर लगने पर भी आउट हो सकता है।",
        "विकेट्स (Wickets): गेंद आगे जाकर स्टंप पर लगती हो। DRS में पलटने के लिए 50% से ज्यादा गेंद स्टंप पर लगनी चाहिए (वरना अंपायर्स कॉल)।",
      ],
      or: [
        "ବଲ୍ ନୋ-ବଲ୍ ହୋଇ ନ ଥିବ ଏବଂ ବ୍ୟାଟ୍‌ରେ ନ ବାଜି ପ୍ରଥମେ ପ୍ୟାଡ୍ ବା ଦେହରେ ବାଜିଥିବ।",
        "ପିଚିଂ: ବଲ୍ ଲେଗ୍ ଷ୍ଟମ୍ପ୍ ବାହାରେ ପିଚ୍ ହୋଇ ନ ଥିବ।",
        "ଇମ୍ପାକ୍ଟ: ବଲ୍ ଷ୍ଟମ୍ପ୍‌ ଲାଇନ୍‌ରେ ବାଜିଥିବ (ଶଟ୍ ନ ଖେଳିଲେ ଅଫ୍ ଷ୍ଟମ୍ପ୍ ବାହାରେ ବାଜିଲେ ବି ଆଉଟ୍ ହୋଇପାରେ)।",
        "ୱିକେଟ୍: ବଲ୍ ଯାଇ ଷ୍ଟମ୍ପ୍‌ରେ ବାଜୁଥିବ।",
      ],
    },
  },
  {
    id: "runout-and-mankad",
    lawRef: "Law 38",
    category: "dismissals",
    keywords: ["run out", "runout", "mankad", "non striker", "backing up", "crease", "रन आउट", "मांकडिंग"],
    title: {
      en: "Run Out & Non-Striker Run Out (Law 38.3)",
      hi: "रन आउट और नॉन-स्ट्राइकर रन आउट (मांकडिंग)",
      or: "ରନ୍ ଆଉଟ୍ ଓ ନନ୍-ଷ୍ଟ୍ରାଇକର ରନ୍ ଆଉଟ୍",
    },
    summary: {
      en: "A batter is Run Out if the wicket is broken while no part of their bat or body is grounded behind the popping crease. Non-striker run out before release is an official Run Out, not unfair play.",
      hi: "रन लेते समय या क्रीज़ से बाहर होने पर फील्डर स्टंप गिरा दे और बल्लेबाज़ का बैट या पैर क्रीज़ के अंदर जमीन पर न हो तो रन आउट होता है। गेंद फेंकने से पहले नॉन-स्ट्राइकर को आउट करना भी वैध रन आउट है।",
      or: "ରନ୍ ନେବା ବେଳେ ବ୍ୟାଟ୍ କିମ୍ବା ଗୋଡ଼ କ୍ରିଜ୍ ଭିତରେ ମାଟିରେ ନ ଥାଇ ଷ୍ଟମ୍ପ୍ ଭାଙ୍ଗିଲେ ରନ୍ ଆଉଟ୍ ହୁଏ। ବୋଲର ବଲ୍ ଛାଡ଼ିବା ପୂର୍ବରୁ ନନ୍-ଷ୍ଟ୍ରାଇକରଙ୍କୁ ରନ୍ ଆଉଟ୍ କରିବା ସମ୍ପୂର୍ଣ୍ଣ ବୈଧ।",
    },
    details: {
      en: [
        "Some part of the batter's person or grounded bat must be behind (inside) the popping crease line—touching the line itself is OUT.",
        "If the bat bounces up after grounding behind the crease and both feet are in the air when bails lift, modern law says the batter is NOT OUT if they maintained forward momentum (Law 30.1.2).",
        "Run Out IS valid even off a No-Ball or Wide.",
        "Non-Striker Run Out (Law 38.3, moved from Unfair Play): Before the bowler reaches the normal release point, they may run out the non-striker backing up outside the crease. If bails were already off, a stump must be pulled from the ground.",
      ],
      hi: [
        "बल्लेबाज़ का पैर या हाथ में पकड़ा बैट क्रीज़ की लाइन के पीछे जमीन को छूना चाहिए (लाइन के ऊपर होने पर भी आउट होता है)।",
        "अगर क्रीज़ के अंदर बैट रखने के बाद फिसलकर हवा में उठ जाए और पैर हवा में हों, तो भी 'कंटीन्यूअस मोशन' नियम से नॉट आउट माना जाता है।",
        "रन आउट नो-बॉल और वाइड दोनों पर वैध होता है।",
        "नॉन-स्ट्राइकर रन आउट (Law 38.3): गेंद हाथ से छूटने के समय से पहले अगर नॉन-स्ट्राइकर क्रीज़ से बाहर है, तो बॉलर उसे रन आउट कर सकता है—यह पूरी तरह वैध नियम है।",
      ],
      or: [
        "ବ୍ୟାଟ୍ କିମ୍ବା ଗୋଡ଼ ପପିଂ କ୍ରିଜ୍ ରେଖା ପଛରେ ମାଟିରେ ଲାଗିଥିବା ଦରକାର।",
        "ନୋ-ବଲ୍ ଓ ୱାଇଡ୍‌ରେ ମଧ୍ୟ ରନ୍ ଆଉଟ୍ ହୋଇପାରେ।",
        "ନନ୍-ଷ୍ଟ୍ରାଇକର ରନ୍ ଆଉଟ୍: ବୋଲର ବଲ୍ ଛାଡ଼ିବା ପୂର୍ବରୁ ନନ୍-ଷ୍ଟ୍ରାଇକର କ୍ରିଜ୍ ବାହାରେ ଥିଲେ ବୋଲର ତାଙ୍କୁ ରନ୍ ଆଉଟ୍ କରିପାରିବେ।",
      ],
    },
  },
  {
    id: "rare-dismissals",
    lawRef: "Laws 34, 35, 37, 40 & 25.4",
    category: "dismissals",
    keywords: ["hit wicket", "obstructing the field", "hit ball twice", "timed out", "retired out", "timed", "टाइम्ड आउट", "हिट विकेट"],
    title: {
      en: "Other Dismissals: Hit Wicket, Obstructing Field, Timed Out & More",
      hi: "बाकी 5 आउट नियम: हिट विकेट, ऑब्स्ट्रक्टिंग द फील्ड, टाइम्ड आउट",
      or: "ଅନ୍ୟ ୫ଟି ଆଉଟ୍: ହିଟ୍ ୱିକେଟ୍, ଅବ୍‌ଷ୍ଟ୍ରକ୍ଟିଂ, ଟାଇମ୍‌ଡ୍ ଆଉଟ୍",
    },
    summary: {
      en: "Covers Hit Wicket, Obstructing the Field (includes old Handled the Ball), Hit the Ball Twice, Timed Out (2–3 min), and Retired Out.",
      hi: "इसमें हिट विकेट, फील्डिंग में बाधा डालना (Obstructing the Field), गेंद को दो बार मारना, टाइम्ड आउट (देर से आना) और रिटायर्ड आउट शामिल हैं।",
      or: "ଏଥିରେ ହିଟ୍ ୱିକେଟ୍, ଫିଲ୍ଡିଂରେ ବାଧା, ବଲ୍‌କୁ ଦୁଇଥର ମାରିବା, ଟାଇମ୍‌ଡ୍ ଆଉଟ୍ ଓ ରିଟାୟର୍ଡ ଆଉଟ୍ ଅନ୍ତର୍ଭୁକ୍ତ।",
    },
    details: {
      en: [
        "Hit Wicket (Law 35): Batter breaks their own stumps with bat, body, or equipment (even helmet) while playing the shot or starting the first run. Not out on a No-Ball.",
        "Obstructing the Field (Law 37): Willfully obstructing/distracting fielders by word or action, or willfully hitting the ball with a hand not holding the bat (formerly Handled the Ball). Valid even on No-Ball.",
        "Hit the Ball Twice (Law 34): Willfully hitting a ball a second time except solely to protect the stumps.",
        "Timed Out (Law 40): New batter fails to be ready to face the next ball within 3 minutes (Tests) or 2 minutes (ODIs/T20Is, 90s in some leagues) after previous dismissal.",
        "Retired Out (Law 25.4): Leaving the field without umpire consent for reasons other than illness/injury; counts as a dismissal (unlike Retired Hurt).",
      ],
      hi: [
        "हिट विकेट: शॉट खेलते समय या पहला रन दौड़ते समय बल्लेबाज़ के बैट, शरीर या हेलमेट से अपना ही स्टंप गिर जाए तो आउट (नो-बॉल पर नहीं)।",
        "ऑब्स्ट्रक्टिंग द फील्ड: जानबूझकर फील्डर को रन आउट/कैच करने से रोकना या बैट के बिना हाथ से गेंद रोकना/हटाना (इसमें नो-बॉल पर भी आउट होता है)।",
        "हिट द बॉल ट्वाइस: सिर्फ स्टंप बचाने के अलावा जानबूझकर गेंद को दूसरी बार बल्ले से मारने पर आउट।",
        "टाइम्ड आउट: पिछले बल्लेबाज़ के आउट होने के बाद नया बल्लेबाज़ तय समय (टेस्ट में 3 मिनट, ODI/T20 में 2 मिनट) में खेलने के लिए तैयार न हो तो टाइम्ड आउट।",
        "रिटायर्ड आउट: बिना चोट/बीमारी के अपनी मर्जी से मैदान छोड़ना (रिटायर्ड हर्ट आउट नहीं होता और वापस आ सकता है)।",
      ],
      or: [
        "ହିଟ୍ ୱିକେଟ୍: ଶଟ୍ ଖେଳିବା ବା ପ୍ରଥମ ରନ୍ ନେବା ବେଳେ ନିଜ ବ୍ୟାଟ୍ ବା ଦେହରେ ଷ୍ଟମ୍ପ୍ ଭାଙ୍ଗିଲେ ଆଉଟ୍।",
        "ଅବ୍‌ଷ୍ଟ୍ରକ୍ଟିଂ ଦ ଫିଲ୍ଡ: ଜାଣିଶୁଣି ଫିଲ୍ଡରଙ୍କୁ ବାଧା ଦେଲେ କିମ୍ବା ହାତରେ ବଲ୍ ଅଟକାଇଲେ ଆଉଟ୍।",
        "ଟାଇମ୍‌ଡ୍ ଆଉଟ୍: ପୂର୍ବ ବ୍ୟାଟର ଆଉଟ୍ ହେବା ପରେ ନିର୍ଦ୍ଧାରିତ ସମୟ (ଟେଷ୍ଟରେ ୩ ମିନିଟ୍, ଦିନିକିଆ/ଟି-୨୦ରେ ୨ ମିନିଟ୍) ଭିତରେ ନୂଆ ବ୍ୟାଟର ପ୍ରସ୍ତୁତ ନ ହେଲେ ଆଉଟ୍।",
        "ରିଟାୟର୍ଡ ଆଉଟ୍: ଆହତ ନ ହୋଇ ପଡ଼ିଆ ଛାଡ଼ିଲେ ଆଉଟ୍ ଧରାଯାଏ।",
      ],
    },
  },
  {
    id: "wide-and-noball",
    lawRef: "Laws 21 & 22",
    category: "extras",
    keywords: ["wide", "no ball", "free hit", "waist", "overstep", "extra", "वाइड", "नो बॉल", "फ्री हिट"],
    title: {
      en: "Wide Ball, No-Ball & Free Hit Rules",
      hi: "वाइड बॉल, नो-बॉल और फ्री-हिट के नियम",
      or: "ୱାଇଡ୍ ବଲ୍, ନୋ-ବଲ୍ ଓ ଫ୍ରି-ହିଟ୍ ନିୟମ",
    },
    summary: {
      en: "Wide and No-Ball award 1 penalty run plus an extra delivery. In ODIs/T20Is, EVERY No-Ball triggers a Free Hit on the next ball.",
      hi: "वाइड और नो-बॉल पर 1 एक्स्ट्रा रन और 1 अतिरिक्त गेंद मिलती है। ODI और T20 में हर तरह की नो-बॉल के बाद अगली गेंद 'फ्री हिट' होती है।",
      or: "ୱାଇଡ୍ ଓ ନୋ-ବଲ୍‌ରେ ୧ଟି ଏକ୍ସଟ୍ରା ରନ୍ ଏବଂ ଆଉ ଏକ ଅତିରିକ୍ତ ବଲ୍ ମିଳେ। ODI ଓ T20ରେ ସବୁ ନୋ-ବଲ୍ ପରେ ଫ୍ରି-ହିଟ୍ ମିଳେ।",
    },
    details: {
      en: [
        "No-Ball triggers: (1) Front-foot completely over popping crease (no part grounded behind line), (2) Back foot touching/crossing return crease, (3) Full toss above waist height at upright crease stance, (4) >2 bouncers per over or bouncing more than once before batter, (5) Breaking non-striker stumps in delivery stride, (6) Illegal fielding position or chucking (>15° elbow bend).",
        "Free Hit (ODI/T20I): Following ANY No-Ball, the next legal ball is a Free Hit. The batter can ONLY be out Run Out, Hit the Ball Twice, or Obstructing the Field. Field cannot change if the same batter stays on strike.",
        "Wide Ball: Judged stricter in ODIs/T20Is (any ball down leg-side out of reach or outside wide tramline without touching bat/person). In Tests, judged more leniently by reach.",
        "On a Wide, batter can still be out Stumped, Run Out, Hit Wicket, or Obstructing the Field.",
      ],
      hi: [
        "नो-बॉल कब होती है: फ्रंट फुट पॉपिंग क्रीज़ के पूरी तरह आगे हो, बैक फुट रिटर्न क्रीज़ की लाइन को छुए, कमर से ऊपर फुल टॉस (बीमर), ओवर में 2 से ज्यादा बाउंसर, गेंद दो बार टप्पा खाए, या फील्डिंग नियम टूटे।",
        "फ्री-हिट (Free Hit): ODI व T20 में हर नो-बॉल के बाद अगली वैध गेंद फ्री-हिट होती है। फ्री-हिट पर बल्लेबाज़ केवल रन आउट, ऑब्स्ट्रक्टिंग या दो बार बॉल मारने पर ही आउट हो सकता है; अगर वही बल्लेबाज़ स्ट्राइक पर हो तो फील्डिंग नहीं बदल सकती।",
        "वाइड बॉल: टेस्ट में वाइड का दायरा थोड़ा बड़ा होता है, जबकि सीमित ओवर (ODI/T20) में लेग स्टंप से बाहर जाने वाली गेंद तुरंत वाइड दी जाती है।",
        "वाइड बॉल पर स्टंप आउट, रन आउट और हिट विकेट हो सकता है।",
      ],
      or: [
        "ନୋ-ବଲ୍: ପାଦ କ୍ରିଜ୍ ବାହାରକୁ ଗଲେ, ଅଣ୍ଟା ଉପରକୁ ଫୁଲ୍ ଟସ୍ ହେଲେ, ୨ଟିରୁ ଅଧିକ ବାଉନ୍ସର ପକାଇଲେ କିମ୍ବା ବଲ୍ ଦୁଇଥର ପିଚ୍ ହେଲେ ନୋ-ବଲ୍।",
        "ଫ୍ରି-ହିଟ୍: ସବୁ ନୋ-ବଲ୍ ପରେ ପରବର୍ତ୍ତୀ ବଲ୍ ଫ୍ରି-ହିଟ୍ ହୁଏ; ଏଥିରେ କେବଳ ରନ୍ ଆଉଟ୍ କିମ୍ବା ଫିଲ୍ଡ ବାଧା ଆଉଟ୍ ହୋଇପାରେ।",
        "ୱାଇଡ୍ ବଲ୍: ବ୍ୟାଟରଙ୍କ ପହଞ୍ଚ ବାହାରେ ଗଲେ ୱାଇଡ୍; ଏଥିରେ ଷ୍ଟମ୍ପିଂ ଓ ରନ୍ ଆଉଟ୍ ହୋଇପାରେ।",
      ],
    },
  },
  {
    id: "byes-legbyes-penalty",
    lawRef: "Laws 23 & 41",
    category: "extras",
    keywords: ["bye", "leg bye", "penalty", "5 runs", "helmet", "fake fielding", "बाय", "लेग बाय", "पेनल्टी", "हेलमेट"],
    title: {
      en: "Byes, Leg-Byes & 5 Penalty Runs",
      hi: "बाय, लेग-बाय और 5 पेनल्टी रन के नियम",
      or: "ବାଇ, ଲେଗ୍-ବାଇ ଓ ୫ ପେନାଲ୍ଟି ରନ୍ ନିୟମ",
    },
    summary: {
      en: "Byes occur when the ball misses bat and body; Leg-Byes occur off the body only when attempting a shot or evading. 5 Penalty runs apply for hitting a grounded helmet, fake fielding, or unfair play.",
      hi: "बल्ले व शरीर को छुए बिना बने रन 'बाय' होते हैं, और शॉट खेलते या बचते समय शरीर से लगकर बने रन 'लेग-बाय'। जमीन पर रखे हेलमेट पर गेंद लगने या फेक फील्डिंग पर 5 पेनल्टी रन मिलते हैं।",
      or: "ବ୍ୟାଟ୍ କିମ୍ବା ଦେହରେ ନ ବାଜି ରନ୍ ହେଲେ ବାଇ, ଏବଂ ଶଟ୍ ଖେଳିବା ବେଳେ ଦେହରେ ବାଜି ରନ୍ ହେଲେ ଲେଗ୍-ବାଇ। ପଡ଼ିଆରେ ଥିବା ହେଲମେଟ୍‌ରେ ବଲ୍ ବାଜିଲେ ୫ ପେନାଲ୍ଟି ରନ୍ ମିଳେ।",
    },
    details: {
      en: [
        "Bye: Runs scored after ball misses bat and batter's body completely (not a Wide/No-Ball). Counts toward team total, NOT batter's score.",
        "Leg-Bye: Valid ONLY if batter was attempting a genuine shot OR trying to avoid being hit. If no shot was offered, Leg-Byes are NOT awarded (dead ball).",
        "5 Penalty Runs awarded to Batting Side if: Ball hits fielding side's helmet on the ground, deliberate fake fielding to deceive batters, ball tampering, or returning fielder enters without umpire permission and fields.",
        "5 Penalty Runs awarded to Fielding Side if: Batters deliberately take a short run, damage the pitch willfully, or waste time.",
      ],
      hi: [
        "बाय (Bye): गेंद बिना बल्ले या शरीर को छुए निकल जाए और बल्लेबाज़ रन दौड़ ले या बाउंड्री चली जाए—ये टीम के खाते में जुड़ते हैं।",
        "लेग-बाय (Leg-Bye): तभी मिलते हैं जब बल्लेबाज़ शॉट खेलने की कोशिश करे या गेंद से बचने की कोशिश करे; बिना प्रयास किए पैर पर लगकर भागे तो रन नहीं मिलते।",
        "बैटिंग टीम को 5 पेनल्टी रन: मैदान पर रखे कीपर/फील्डर के हेलमेट पर गेंद लगने, जानबूझकर 'फेक फील्डिंग' करने, या बॉल टेम्परिंग पर।",
        "फील्डिंग टीम को 5 पेनल्टी रन: जानबूझकर 'शॉर्ट रन' चुराने या पिच को नुकसान पहुँचाने पर।",
      ],
      or: [
        "ବାଇ: ବ୍ୟାଟ୍ କିମ୍ବା ଦେହରେ ନ ବାଜି ରନ୍ ହେଲେ ଦଳୀୟ ସ୍କୋରରେ ଯୋଡ଼ାଯାଏ।",
        "ଲେଗ୍-ବାଇ: ଶଟ୍ ଖେଳିବା କିମ୍ବା ବଲ୍‌ରୁ ରକ୍ଷା ପାଇବା ବେଳେ ଦେହରେ ବାଜି ରନ୍ ହେଲେ ମିଳେ।",
        "୫ ପେନାଲ୍ଟି ରନ୍: ପଡ଼ିଆରେ ରଖାଯାଇଥିବା ହେଲମେଟ୍‌ରେ ବଲ୍ ବାଜିଲେ କିମ୍ବା ଫେକ୍ ଫିଲ୍ଡିଂ କଲେ ବ୍ୟାଟିଂ ଦଳକୁ ୫ ରନ୍ ମିଳେ।",
      ],
    },
  },
  {
    id: "powerplay-fielding-restrictions",
    lawRef: "ICC ODI & T20I Playing Conditions",
    category: "overs_powerplay",
    keywords: ["powerplay", "fielding restriction", "30 yard", "circle", "over rate", "पावरप्ले", "सर्कल", "स्लो ओवर रेट"],
    title: {
      en: "Powerplay Rules, Fielding Circle & Slow Over-Rate Penalty",
      hi: "पावरप्ले नियम, 30-यार्ड सर्कल और स्लो ओवर-रेट पेनल्टी",
      or: "ପାୱାରପ୍ଲେ ନିୟମ, ୩୦-ଗଜ ସର୍କଲ ଓ ସ୍ଲୋ ଓଭର-ରେଟ୍ ଦଣ୍ଡ",
    },
    summary: {
      en: "ODIs have 3 Powerplays (2, 4, then 5 outside the circle); T20Is have 1–6 overs Powerplay (max 2 outside). Slow over-rate forces an extra fielder inside the 30-yard circle.",
      hi: "ODI में 3 पावरप्ले (अधिकतम 2, 4 और 5 फील्डर बाहर) और T20 में पहले 6 ओवर (अधिकतम 2 फील्डर बाहर) होते हैं। स्लो ओवर-रेट पर एक अतिरिक्त फील्डर अंदर बुलाना पड़ता है।",
      or: "ODIରେ ୩ଟି ପାୱାରପ୍ଲେ (ସର୍ବାଧିକ ୨, ୪ ଓ ୫ ଜଣ ବାହାରେ) ଏବଂ T20ରେ ପ୍ରଥମ ୬ ଓଭର (ସର୍ବାଧିକ ୨ ଜଣ ବାହାରେ) ରହିପାରିବେ।",
    },
    details: {
      en: [
        "T20I Powerplay (Overs 1–6): Maximum 2 fielders allowed outside the 30-yard circle. After Over 6 (Overs 7–20): Maximum 5 fielders outside the circle.",
        "ODI Powerplay 1 (Overs 1–10): Max 2 outside 30-yard circle. Powerplay 2 (Overs 11–40): Max 4 outside. Powerplay 3 (Overs 41–50): Max 5 outside.",
        "Minimum 4 fielders (excluding bowler & wicketkeeper) must remain inside the 30-yard circle during non-powerplay overs in ODIs/T20Is.",
        "On-Side / Leg-Side Limit (All formats): At the instant of delivery, maximum 5 fielders may be on the leg side, and maximum 2 fielders behind square leg.",
        "In-Match Slow Over-Rate Penalty (ODI/T20I): If fielding team falls behind cut-off time before the final overs, 1 fewer fielder is allowed outside the circle (e.g., 4 instead of 5) for remaining overs.",
      ],
      hi: [
        "T20I पावरप्ले (ओवर 1–6): 30-यार्ड सर्कल के बाहर अधिकतम 2 फील्डर। ओवर 7–20 में अधिकतम 5 फील्डर बाहर।",
        "ODI पावरप्ले: ओवर 1–10 (अधिकतम 2 बाहर), ओवर 11–40 (अधिकतम 4 बाहर), और ओवर 41–50 (अधिकतम 5 बाहर)।",
        "लेग-साइड नियम (सभी फॉर्मेट): गेंद फेंकते समय लेग साइड में कुल 5 से ज्यादा फील्डर नहीं हो सकते, और स्क्वायर लेग के पीछे अधिकतम 2 ही रह सकते हैं।",
        "स्लो ओवर-रेट सजा: तय समय में ओवर पूरे न करने पर बचे हुए ओवरों में बाउंड्री पर 5 की जगह सिर्फ 4 फील्डर ही बाहर खड़े करने की अनुमति मिलती है।",
      ],
      or: [
        "T20I ପାୱାରପ୍ଲେ (୧–୬ ଓଭର): ୩୦-ଗଜ ସର୍କଲ ବାହାରେ ସର୍ବାଧିକ ୨ ଜଣ ଫିଲ୍ଡର ରହିପାରିବେ।",
        "ODI ପାୱାରପ୍ଲେ: ୧–୧୦ ଓଭର (ସର୍ବାଧିକ ୨ ବାହାରେ), ୧୧–୪୦ (ସର୍ବାଧିକ ୪ ବାହାରେ), ୪୧–୫୦ (ସର୍ବାଧିକ ୫ ବାହାରେ)।",
        "ଲେଗ୍-ସାଇଡ୍ ନିୟମ: ବଲ୍ ପକାଇବା ବେଳେ ଲେଗ୍-ସାଇଡ୍‌ରେ ୫ ଜଣରୁ ଅଧିକ ଏବଂ ସ୍କ୍ୱାୟାର ଲେଗ୍ ପଛରେ ୨ ଜଣରୁ ଅଧିକ ଫିଲ୍ଡର ରହିପାରିବେ ନାହିଁ।",
        "ସ୍ଲୋ ଓଭର-ରେଟ୍ ଦଣ୍ଡ: ସମୟ ଭିତରେ ଓଭର ଶେଷ ନ କଲେ ଶେଷ ଓଭରଗୁଡ଼ିକରେ ବାଉଣ୍ଡରୀରେ ୫ ବଦଳରେ ୪ ଜଣ ଫିଲ୍ଡର ରହିପାରିବେ।",
      ],
    },
  },
  {
    id: "scoring-overthrows-shortrun",
    lawRef: "Laws 17, 18 & 19",
    category: "overs_powerplay",
    keywords: ["four", "six", "boundary", "overthrow", "short run", "maiden", "चौका", "छक्का", "ओवरथ्रो", "मेडन"],
    title: {
      en: "Boundaries (4 & 6), Overthrows, Short Runs & Over Rules",
      hi: "चौका-छक्का, ओवरथ्रो, शॉर्ट रन और ओवर के नियम",
      or: "ଚଉକା-ଛକା, ଓଭରଥ୍ରୋ, ସର୍ଟ ରନ୍ ଓ ଓଭର ନିୟମ",
    },
    summary: {
      en: "An over consists of 6 legal balls. Overthrows add completed runs plus the boundary; in a deliberate short run, none of the runs count and a 5-run penalty applies.",
      hi: "एक ओवर में 6 वैध गेंदें होती हैं। ओवरथ्रो बाउंड्री में दौड़े गए रन + बाउंड्री के 4 रन मिलते हैं। जानबूझकर शॉर्ट रन भागने पर एक भी रन नहीं जुड़ता और 5 रन की पेनल्टी लगती है।",
      or: "ଗୋଟିଏ ଓଭରରେ ୬ଟି ବୈଧ ବଲ୍ ଥାଏ। ଓଭରଥ୍ରୋରେ ଦୌଡ଼ିଥିବା ରନ୍ ସହିତ ବାଉଣ୍ଡରୀ ୪ ରନ୍ ମିଳେ।",
    },
    details: {
      en: [
        "6 legal deliveries complete an over (Wides and No-Balls do not count toward the 6 balls). A bowler cannot bowl two consecutive overs.",
        "Maiden Over: A full over with 0 runs conceded off bat (Byes/Leg-byes don't break a bowler's maiden, Wides/No-Balls do).",
        "Boundary 4 & 6: 4 runs if struck ball bounces before crossing/touching boundary; 6 runs if it clears the boundary completely on the full without touching a grounded fielder on/over the rope.",
        "Overthrows: If a throw goes to the boundary, batters get 4 runs PLUS all runs already completed before the throw occurred.",
        "Short Run: If a batter fails to ground bat/body behind the popping crease before turning, 1 run is deducted (deliberate short running voids all runs + 5 penalty runs).",
      ],
      hi: [
        "6 वैध गेंदों का 1 ओवर होता है (वाइड और नो-बॉल नहीं गिनी जातीं)। एक बॉलर लगातार दो ओवर नहीं डाल सकता।",
        "मेडन ओवर: ऐसा ओवर जिसमें बल्ले से कोई रन न जाए और न ही कोई वाइड/नो-बॉल हो (बाय व लेग-बाय मेडन नहीं बिगाड़ते)।",
        "चौका और छक्का: गेंद टप्पा खाकर बाउंड्री पार करे तो 4 रन; बिना जमीन या बाउंड्री पार बैठे फील्डर को छुए सीधे बाहर गिरे तो 6 रन।",
        "ओवरथ्रो नियम: थ्रो किए जाने से पहले जितने रन दौड़ कर पूरे हो चुके थे (और अगर क्रॉस कर लिया हो जब थ्रो छूटे) वो + बाउंड्री के 4 रन मिलते हैं।",
      ],
      or: [
        "୬ଟି ବୈଧ ବଲ୍‌ରେ ୧ ଓଭର ହୁଏ; ଜଣେ ବୋଲର ଲଗାତାର ୨ଟି ଓଭର ପକାଇପାରିବେ ନାହିଁ।",
        "ମେଡେନ୍ ଓଭର: ଯେଉଁ ଓଭରରେ କୌଣସି ରନ୍, ୱାଇଡ୍ କିମ୍ବା ନୋ-ବଲ୍ ହୋଇ ନ ଥାଏ।",
        "ଓଭରଥ୍ରୋ: ଥ୍ରୋ ହେବା ପୂର୍ବରୁ ଦୌଡ଼ି ସାରିଥିବା ରନ୍ + ବାଉଣ୍ଡରୀ ୪ ରନ୍ ମିଳେ।",
      ],
    },
  },
  {
    id: "bowling-action-bouncers-deadball",
    lawRef: "Laws 20, 21.2 & 41.6",
    category: "bowling_fielding",
    keywords: ["chucking", "15 degree", "bouncer", "beamer", "dead ball", "stop clock", "बाउंसर", "बीमर", "डेड बॉल", "स्टॉप क्लॉक"],
    title: {
      en: "15° Bowling Action, Bouncers, Beamer & Stop-Clock Rule",
      hi: "15° बॉलिंग एक्शन, बाउंसर लिमिट, बीमर और स्टॉप-क्लॉक नियम",
      or: "୧୫° ବୋଲିଂ ଆକ୍ସନ୍, ବାଉନ୍ସର, ବିମର ଓ ଷ୍ଟପ୍-କ୍ଲକ୍ ନିୟମ",
    },
    summary: {
      en: "Elbow extension during delivery is capped at 15 degrees. Up to 2 bouncers per over are permitted; beamers and time-wasting carry strict penalties including Stop-Clock 5-run penalties.",
      hi: "गेंद फेंकते समय कोहनी अधिकतम 15 डिग्री तक ही सीधी हो सकती है। एक ओवर में 2 बाउंसर तक वैध हैं। नया स्टॉप-क्लॉक नियम: ओवर खत्म होने के 60 सेकंड में अगला ओवर शुरू न करने पर पेनल्टी।",
      or: "ବଲ୍ ପକାଇବା ବେଳେ କହୁଣୀ ସର୍ବାଧିକ ୧୫ ଡିଗ୍ରୀ ବଙ୍କା ହୋଇପାରିବ। ଗୋଟିଏ ଓଭରରେ ୨ଟି ବାଉନ୍ସର ବୈଧ।",
    },
    details: {
      en: [
        "Illegal Bowling Action (Throwing): Arm must not straighten beyond 15 degrees between upper arm reaching shoulder height and ball release.",
        "Bouncers (Short-pitched balls): Maximum 2 fast short-pitched deliveries passing above shoulder height per over in Tests, ODIs, and T20Is (3rd is a No-Ball).",
        "Dangerous High Full Toss (Beamer): Any full toss passing above waist height is immediately a No-Ball; dangerous repeated beamers can suspend the bowler from bowling in that innings.",
        "ICC Stop-Clock Rule (White-ball): Fielding side must be ready to start the next over within 60 seconds of the previous over ending. After 2 warnings, a 3rd breach costs 5 penalty runs.",
        "Ball passes behind stumps or strikes spidercam/roof -> Dead Ball.",
      ],
      hi: [
        "चकिंग (15° नियम): कंधे से हाथ ऊपर आने के बाद गेंद छोड़ने तक कोहनी 15 डिग्री से ज्यादा नहीं मुड़नी/सीधी होनी चाहिए।",
        "बाउंसर लिमिट: टेस्ट, ODI और T20I में प्रति ओवर अधिकतम 2 बाउंसर (कंधे से ऊपर पर सिर के ऊपर नहीं) वैध हैं; तीसरा बाउंसर नो-बॉल होता है।",
        "खतरनाक बीमर: कमर से ऊपर तेज फुल टॉस नो-बॉल होती है; जानबूझकर या बार-बार खतरनाक बीमर डालने पर बॉलर को उस पारी में बॉलिंग से रोका जा सकता है।",
        "ICC स्टॉप-क्लॉक नियम: पिछला ओवर खत्म होने के 60 सेकंड के अंदर नया ओवर शुरू करना होता है; 2 चेतावनी के बाद तीसरी गलती पर 5 पेनल्टी रन लगते हैं।",
      ],
      or: [
        "୧୫° ନିୟମ: ବଲ୍ ଛାଡ଼ିବା ବେଳେ ବୋଲରଙ୍କ କହୁଣୀ ୧୫ ଡିଗ୍ରୀରୁ ଅଧିକ ସିଧା ହେଲେ ତାହା ଅବୈଧ ଆକ୍ସନ୍।",
        "ବାଉନ୍ସର: ପ୍ରତି ଓଭରରେ ସର୍ବାଧିକ ୨ଟି ବାଉନ୍ସର ବୈଧ; ୩ୟ ବାଉନ୍ସର ନୋ-ବଲ୍।",
        "ଷ୍ଟପ୍-କ୍ଲକ୍ ନିୟମ: ୬୦ ସେକେଣ୍ଡ ଭିତରେ ପରବର୍ତ୍ତୀ ଓଭର ଆରମ୍ଭ ନ କଲେ ୨ ଚେତାବନୀ ପରେ ୫ ପେନାଲ୍ଟି ରନ୍।",
      ],
    },
  },
  {
    id: "drs-and-umpire-call",
    lawRef: "ICC DRS Protocols",
    category: "drs_tiebreak",
    keywords: ["drs", "review", "umpire call", "ultraedge", "ball tracking", "soft signal", "तीसरा अंपायर", "रिव्यू"],
    title: {
      en: "DRS (Decision Review System), Umpire's Call & Reviews",
      hi: "DRS रिव्यू नियम, अंपायर्स कॉल और सॉफ्ट सिग्नल",
      or: "DRS ରିଭ୍ୟୁ ନିୟମ, ଅମ୍ପାୟାର୍ସ କଲ୍ ଓ ଥାର୍ଡ ଅମ୍ପାୟାର",
    },
    summary: {
      en: "Teams get 3 reviews per innings in Tests and 2 in ODIs/T20Is (retained if successful or Umpire's Call). Soft Signal is abolished.",
      hi: "टेस्ट में हर पारी 3 और ODI/T20 में 2 रिव्यू मिलते हैं (सफल होने या 'अंपायर्स कॉल' पर रिव्यू बचा रहता है)। सॉफ्ट सिग्नल नियम अब हटा दिया गया है।",
      or: "ଟେଷ୍ଟରେ ୩ଟି ଏବଂ ଦିନିକିଆ/ଟି-୨୦ରେ ୨ଟି ରିଭ୍ୟୁ ମିଳେ। ସଫଳ ହେଲେ ବା 'ଅମ୍ପାୟାର୍ସ କଲ୍' ହେଲେ ରିଭ୍ୟୁ କଟି ନ ଥାଏ।",
    },
    details: {
      en: [
        "Player Review Quota: 3 unsuccessful reviews per innings in Tests; 2 per innings in ODIs and T20Is. Reviews must be requested within 15 seconds.",
        "Umpire's Call: On LBW ball-tracking, if the ball touches the stump zone marginally (<50% ball hitting or impact marginally outside), the on-field umpire's original decision stays AND the team keeps its review.",
        "No-Ball & Catch Fair Check: Third umpire automatically checks every front-foot No-Ball via live replay; Soft Signal by on-field umpires for low catches has been abolished.",
        "15-second review timer starts the moment the ball becomes dead/decision is made.",
      ],
      hi: [
        "रिव्यू संख्या: टेस्ट में प्रति पारी 3 असफल रिव्यू, ODI और T20I में प्रति पारी 2 रिव्यू। रिव्यू माँगने के लिए सिर्फ 15 सेकंड मिलते हैं।",
        "अंपायर्स कॉल (Umpire's Call): अगर 50% से कम गेंद स्टंप पर लग रही हो या इम्पैक्ट मार्जिन पर हो, तो मैदानी अंपायर का फैसला कायम रहता है और टीम का रिव्यू भी बच जाता है।",
        "सॉफ्ट सिग्नल खत्म: अब संदिग्ध कैच थर्ड अंपायर को भेजते समय मैदानी अंपायर को 'सॉफ्ट सिग्नल' देने की जरूरत नहीं होती।",
        "फ्रंट-फुट नो-बॉल थर्ड अंपायर द्वारा खुद चेक की जाती है।",
      ],
      or: [
        "ରିଭ୍ୟୁ ସଂଖ୍ୟା: ଟେଷ୍ଟରେ ୩ଟି ଏବଂ ODI/T20Iରେ ୨ଟି ରିଭ୍ୟୁ। ରିଭ୍ୟୁ ନେବାକୁ ୧୫ ସେକେଣ୍ଡ ସମୟ ମିଳେ।",
        "ଅମ୍ପାୟାର୍ସ କଲ୍: LBWରେ ୫୦%ରୁ କମ୍ ବଲ୍ ଷ୍ଟମ୍ପ୍‌ରେ ବାଜୁଥିଲେ ପଡ଼ିଆ ଅମ୍ପାୟାରଙ୍କ ନିଷ୍ପତ୍ତି ବଳବତ୍ତର ରହେ ଓ ରିଭ୍ୟୁ ନଷ୍ଟ ହୁଏ ନାହିଁ।",
        "ସଫ୍ଟ ସିଗନାଲ୍ ନିୟମ ବନ୍ଦ କରିଦିଆଯାଇଛି।",
      ],
    },
  },
  {
    id: "dls-and-super-over",
    lawRef: "ICC Tie & Rain Regulations",
    category: "drs_tiebreak",
    keywords: ["dls", "duckworth", "rain", "super over", "tie", "boundary count", "सुपर ओवर", "बारिश", "टाई"],
    title: {
      en: "Super Over (Tie Breaker) & DLS Rain Target Rules",
      hi: "सुपर ओवर (टाई नियम) और DLS (बारिश लक्ष्य) नियम",
      or: "ସୁପର ଓଭର (ଟାଇ ନିୟମ) ଓ DLS ବର୍ଷା ନିୟମ",
    },
    summary: {
      en: "Tied limited-overs matches use a 1-over Super Over (2 wickets limit)—if tied again, Super Overs repeat until a winner emerges. Rain targets use Duckworth-Lewis-Stern (DLS).",
      hi: "सीमित ओवर का मैच टाई होने पर 1-1 ओवर (2 विकेट) का सुपर ओवर होता है; अगर सुपर ओवर भी टाई हो तो विजेता मिलने तक फिर सुपर ओवर खेले जाते हैं।",
      or: "ମ୍ୟାଚ୍ ଟାଇ ହେଲେ ୧ ଓଭର (୨ ୱିକେଟ୍) ବିଶିଷ୍ଟ ସୁପର ଓଭର ଖେଳାଯାଏ; ପୁଣି ଟାଇ ହେଲେ ବିଜେତା ମିଳିବା ପର୍ଯ୍ୟନ୍ତ ଆଉ ସୁପର ଓଭର ହୁଏ।",
    },
    details: {
      en: [
        "Super Over Rules: Each team nominates 3 batters (all out on 2 wickets) and 1 bowler for a 6-ball over. The team that batted second in the main match bats FIRST in the Super Over.",
        "If the Super Over ALSO ties: Under current ICC rules, ANOTHER Super Over is played until a clear winner is decided (Boundary Count rule was abolished after 2019).",
        "Any batter dismissed in the first Super Over cannot bat in the subsequent Super Over; bowlers from the 1st Super Over cannot bowl the 2nd.",
        "DLS Method (Duckworth-Lewis-Stern): Adjusts targets fairly in rain-interrupted matches based on overs AND wickets remaining (resources). Valid only if min 5 overs (T20) or 20 overs (ODI) are bowled in the 2nd innings.",
      ],
      hi: [
        "सुपर ओवर नियम: दोनों टीमें 3 बल्लेबाज़ (2 विकेट गिरने पर पारी खत्म) और 1 बॉलर चुनती हैं। मुख्य मैच में दूसरी पारी खेलने वाली टीम सुपर ओवर में पहले बैटिंग करती है।",
        "डबल सुपर ओवर: अगर सुपर ओवर भी टाई हो जाए, तो अब 'बाउंड्री काउंट' नियम नहीं चलता बल्कि तब तक नए सुपर ओवर होते हैं जब तक विजेता न मिल जाए।",
        "पहले सुपर ओवर में आउट हुआ बल्लेबाज़ अगले सुपर ओवर में बैटिंग नहीं कर सकता।",
        "DLS नियम: बारिश में बचे हुए ओवर और बचे हुए विकेट दोनों के हिसाब से नया टारगेट तय होता है।",
      ],
      or: [
        "ସୁପର ଓଭର: ପ୍ରତି ଦଳ ୩ ଜଣ ବ୍ୟାଟର (୨ ୱିକେଟ୍‌ରେ ଅଲ୍ ଆଉଟ୍) ଓ ୧ ବୋଲର ଚୟନ କରନ୍ତି।",
        "ପୁଣି ଟାଇ ହେଲେ: ବାଉଣ୍ଡରୀ କାଉଣ୍ଟ୍ ନିୟମ ବନ୍ଦ ହୋଇଛି — ସ୍ପଷ୍ଟ ବିଜେତା ମିଳିବା ପର୍ଯ୍ୟନ୍ତ ପୁଣି ସୁପର ଓଭର ଖେଳାଯାଏ।",
        "DLS ନିୟମ: ବର୍ଷା ଯୋଗୁଁ ବାଧାପ୍ରାପ୍ତ ମ୍ୟାଚ୍‌ରେ ବାକି ଥିବା ଓଭର ଓ ୱିକେଟ୍ ହିସାବରେ ନୂଆ ଟାର୍ଗେଟ୍ ସ୍ଥିର ହୁଏ।",
      ],
    },
  },
  {
    id: "bat-ball-saliva-light",
    lawRef: "Laws 4, 5 & 41.3",
    category: "equipment_spirit",
    keywords: ["bat size", "ball weight", "saliva", "sweat", "bad light", "tampering", "spirit", "बैट", "गेंद", "सलाइवा", "खराब रोशनी"],
    title: {
      en: "Bat/Ball Specs, Saliva Ban, Ball Tampering & Bad Light",
      hi: "बैट-बॉल साइज, सलाइवा बैन, बॉल टेम्परिंग और खराब रोशनी",
      or: "ବ୍ୟାଟ୍-ବଲ୍ ମାପ, ସାଲାଇଭା ନିଷେଧ, ବଲ୍ ଟେମ୍ପରିଂ ଓ କମ୍ ଆଲୋକ",
    },
    summary: {
      en: "Saliva on the ball is permanently banned (only sweat allowed). Bat dimensions are strictly capped, and ball tampering awards 5 penalty runs plus ball change.",
      hi: "गेंद चमकाने के लिए थूक (Saliva) का इस्तेमाल स्थायी रूप से प्रतिबंधित है (सिर्फ पसीना लगा सकते हैं)। बैट के साइज की सख्त सीमा है और बॉल से छेड़छाड़ पर 5 पेनल्टी रन लगते हैं।",
      or: "ବଲ୍ ଚମକାଇବା ପାଇଁ ଲାଳ (Saliva) ଲଗାଇବା ସ୍ଥାୟୀ ଭାବରେ ନିଷେଧ (କେବଳ ଝାଳ ବ୍ୟବହାର ହୋଇପାରିବ)।",
    },
    details: {
      en: [
        "Ball Specifications: Weight 155.9 g to 163 g (5.5–5.75 oz); circumference 22.4 to 22.9 cm. New Test ball available after 80 overs.",
        "Bat Size Limits (Law 5): Max length 38 in (96.5 cm), max width 4.25 in (10.8 cm), max depth 2.64 in (6.7 cm), max edge 1.56 in (4.0 cm).",
        "Saliva Permanently Banned: Applying saliva to the ball is illegal and treated as altering the ball's condition (only sweat is allowed).",
        "Ball Tampering: Changing the ball condition using fingernails, tape, sandpaper, or bottle tops results in ball replacement + 5 penalty runs to batting team + captain/player suspension.",
        "Bad Light: Umpires use a light meter when visibility becomes unsafe for batters facing fast bowling; play stops until light improves.",
      ],
      hi: [
        "गेंद का माप: वजन 155.9 से 163 ग्राम, गोलाई 22.4 से 22.9 सेमी। टेस्ट में 80 ओवर बाद नई गेंद ली जा सकती है।",
        "बैट का माप: लंबाई अधिकतम 38 इंच, चौड़ाई 4.25 इंच (10.8 सेमी), मोटाई 6.7 सेमी और किनारा 4 सेमी से ज्यादा नहीं हो सकता।",
        "सलाइवा बैन: गेंद चमकाने के लिए थूक लगाना पूरी तरह मना है, सिर्फ पसीना इस्तेमाल किया जा सकता है।",
        "खराब रोशनी (Bad Light): तेज़ गेंद देखने लायक रोशनी न होने पर अंपायर लाइट मीटर से जाँच कर खेल रोक देते हैं।",
      ],
      or: [
        "ବଲ୍‌ର ଓଜନ ୧୫୫.୯ ରୁ ୧୬୩ ଗ୍ରାମ୍। ଟେଷ୍ଟରେ ୮୦ ଓଭର ପରେ ନୂଆ ବଲ୍ ନିଆଯାଇପାରିବ।",
        "ବ୍ୟାଟ୍ ମାପ: ଲମ୍ବ ୩୮ ଇଞ୍ଚ, ଚଉଡ଼ା ୧୦.୮ ସେମି ଓ ମୋଟେଇ ୬.୭ ସେମି ଭିତରେ ରହିବା ଦରକାର।",
        "ସାଲାଇଭା ନିଷେଧ: ବଲ୍‌ରେ ଲାଳ ଲଗାଇବା ସମ୍ପୂର୍ଣ୍ଣ ନିଷେଧ, କେବଳ ଝାଳ ଲଗାଇପାରିବେ।",
      ],
    },
  },
];

export function searchCricketRulesForPrompt(query: string, maxResults = 3): CricketRuleEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const tokens = q.split(/[\s,?.!।|]+/).filter((t) => t.length >= 2);
  const scored = CRICKET_RULES_DATA.map((rule) => {
    let score = 0;
    const haystack = [
      rule.lawRef,
      rule.title.en,
      rule.title.hi,
      rule.title.or,
      rule.summary.en,
      rule.summary.hi,
      ...rule.keywords,
      ...rule.details.en,
      ...rule.details.hi,
    ]
      .join(" ")
      .toLowerCase();

    for (const kw of rule.keywords) {
      if (q.includes(kw.toLowerCase())) score += 5;
    }
    for (const tok of tokens) {
      if (haystack.includes(tok)) score += 2;
    }
    return { rule, score };
  })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults);

  return scored.map((s) => s.rule);
}
