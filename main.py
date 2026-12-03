# ═══════════════════════════════════════════════════════
#  KHARCHA — FastAPI Backend
#  Pure Python · No LLM APIs · 100% offline-ready
# ═══════════════════════════════════════════════════════

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from typing import List, Optional
import re, math
from datetime import datetime, timedelta, date

app = FastAPI(title="Kharcha API", version="2.0")

# ── Mount static files ──────────────────────────────────
app.mount("/static", StaticFiles(directory="static"), name="static")

@app.get("/")
def root():
    return FileResponse("static/index.html")


# ═══════════════════════════════════════════════════════
#  SHARED HELPERS
# ═══════════════════════════════════════════════════════

def days_in_month(d: date = None) -> int:
    if d is None:
        d = date.today()
    if d.month == 12:
        return 31
    return (date(d.year, d.month + 1, 1) - timedelta(days=1)).day

def days_remaining_in_month(d: date = None) -> int:
    if d is None:
        d = date.today()
    return days_in_month(d) - d.day + 1


# ═══════════════════════════════════════════════════════
#  ENDPOINT 1 — Smart Hinglish/English Expense Parser
# ═══════════════════════════════════════════════════════

class ParseRequest(BaseModel):
    text: str
    default_date: Optional[str] = None   # ISO format YYYY-MM-DD

class ParseResponse(BaseModel):
    amount: Optional[float]
    category: str
    mood: str
    date: str
    desc: str
    confidence: float
    raw_text: str

# ── Keyword maps ────────────────────────────────────────
CAT_KEYWORDS = {
    "food": [
        "zomato","swiggy","blinkit","zepto","dunzo","biryani","pizza","burger",
        "chai","coffee","tea","lunch","dinner","breakfast","snack","eat","food",
        "restaurant","cafe","dhaba","maggi","noodles","paratha","dosa","idli",
        "thali","samosa","vada","sandwich","juice","lassi","milkshake","mess",
        "canteen","hotel","khana","peena","nashta",
    ],
    "transport": [
        "uber","ola","rapido","auto","rickshaw","cab","taxi","metro","bus","train",
        "petrol","diesel","fuel","parking","toll","flight","ticket","travel",
        "ride","commute","rapido","yulu","bounce","bikeshare","ferry",
    ],
    "entertainment": [
        "netflix","prime","hotstar","spotify","youtube","movie","pvr","inox","film",
        "game","steam","playstation","xbox","concert","show","event","party",
        "club","bar","pub","bowling","arcade","zoo","museum","theme","park",
        "webseries","ott","subscription","bookmyshow",
    ],
    "shopping": [
        "amazon","flipkart","myntra","ajio","meesho","zara","h&m","nike","adidas",
        "clothes","shoes","shirt","jeans","dress","kurta","saree","bag","watch",
        "phone","laptop","gadget","accessory","jewellery","cosmetics","makeup",
        "skincare","haircut","salon","spa","facewash","shampoo","online","order",
    ],
    "bills": [
        "wifi","internet","electricity","water","gas","rent","emi","insurance",
        "recharge","mobile","prepaid","postpaid","bill","maintenance","society",
        "broadband","dth","dish","cable","subscription","netflix bill",
        "credit card","loan","emi payment","utility",
    ],
    "health": [
        "pharmacy","medicine","meds","doctor","hospital","clinic","dentist","eye",
        "gym","fitness","yoga","protein","supplement","health","medical",
        "apollo","1mg","netmeds","blood test","lab","injection","operation",
        "consultation","chemist","tablet","capsule","ayurvedic",
    ],
    "education": [
        "book","textbook","notebook","stationery","pen","course","udemy","coursera",
        "unacademy","byjus","college","university","exam","fee","tuition","class",
        "coaching","school","library","xerox","photocopy","printing","project",
        "assignment","internship","certification","workshop","seminar",
    ],
}

MOOD_KEYWORDS = {
    "stressed": [
        "stressed","stress","tension","tense","anxious","anxiety","overwhelmed",
        "exam","deadline","pressure","frustrated","irritated","nervous","worried",
        "panic","burnout","exhausted","tired","hectic","rough day","bad day",
    ],
    "bored": [
        "bored","boring","timepass","time pass","nothing to do","scrolling",
        "procrastinating","idle","killing time","random","just","anyway",
        "whatever","chilling","free time","no work",
    ],
    "sad": [
        "sad","upset","low","down","unhappy","crying","miss","lonely","heartbreak",
        "depressed","gloomy","dull","miserable","disappointed","grief","moody",
        "not okay","bad mood","feeling off",
    ],
    "rewarding": [
        "treat","treating","celebrate","celebration","party","reward","birthday",
        "salary","bonus","promotion","achievement","deserve","won","success",
        "accomplishment","gift","splurge","occasion","anniversary","farewell",
    ],
    "happy": [
        "happy","excited","great","amazing","wonderful","fantastic","joy","fun",
        "good mood","elated","thrilled","cheerful","content","blessed","grateful",
        "positive","energetic","motivated","pumped",
    ],
}

# ── Amount extraction ────────────────────────────────────
def extract_amount(text: str) -> Optional[float]:
    t = text.lower().replace(",", "")

    # 1.5k / 2k / 2.5k
    m = re.search(r'(\d+(?:\.\d+)?)\s*k\b', t)
    if m:
        return float(m.group(1)) * 1000

    # ₹450 / rs 450 / rs. 450 / inr 450
    m = re.search(r'(?:₹|rs\.?\s*|rupees?\s*|inr\s*)(\d+(?:\.\d+)?)', t)
    if m:
        return float(m.group(1))

    # 450 rupees / 450 rs
    m = re.search(r'(\d+(?:\.\d+)?)\s*(?:rupees?|rs\.?)\b', t)
    if m:
        return float(m.group(1))

    # bare number (first occurrence of reasonable size)
    m = re.search(r'\b(\d{2,6}(?:\.\d{1,2})?)\b', t)
    if m:
        return float(m.group(1))

    return None

# ── Category detection ───────────────────────────────────
def detect_category(text: str) -> tuple[str, float]:
    t = text.lower()
    scores = {cat: 0 for cat in CAT_KEYWORDS}
    for cat, keywords in CAT_KEYWORDS.items():
        for kw in keywords:
            if kw in t:
                scores[cat] += (2 if len(kw) > 5 else 1)
    best = max(scores, key=scores.get)
    conf = min(1.0, scores[best] / 3)
    return (best if scores[best] > 0 else "other"), conf

# ── Mood detection ───────────────────────────────────────
def detect_mood(text: str) -> str:
    t = text.lower()
    scores = {mood: 0 for mood in MOOD_KEYWORDS}
    for mood, keywords in MOOD_KEYWORDS.items():
        for kw in keywords:
            if kw in t:
                scores[mood] += 1
    best = max(scores, key=scores.get)
    return best if scores[best] > 0 else "necessary"

# ── Date detection ───────────────────────────────────────
def detect_date(text: str, default_date: str = None) -> str:
    base = date.fromisoformat(default_date) if default_date else date.today()
    t = text.lower()
    if "yesterday" in t or "kal" in t:
        return (base - timedelta(days=1)).isoformat()
    if "day before" in t or "parso" in t:
        return (base - timedelta(days=2)).isoformat()
    if "last week" in t:
        return (base - timedelta(days=7)).isoformat()
    # explicit date in text e.g. "on 12th"
    m = re.search(r'\b(\d{1,2})(?:st|nd|rd|th)?\b', t)
    if m:
        day = int(m.group(1))
        if 1 <= day <= 31:
            try:
                return date(base.year, base.month, day).isoformat()
            except ValueError:
                pass
    return base.isoformat()

# ── Description generation ───────────────────────────────
STOP_WORDS = {
    "i","me","my","we","the","a","an","and","or","but","in","on","at","to",
    "for","of","with","from","was","is","are","been","have","had","did","do",
    "spent","spend","paid","pay","bought","buy","ordered","order","got","get",
    "rs","rupees","inr","₹","because","since","when","just","also","some",
    "today","yesterday","this","that","it","its","very","so","then","there",
    "stressed","happy","bored","sad","treat","necessary","feeling","felt",
}

def generate_desc(text: str, category: str) -> str:
    words = re.sub(r'[^\w\s]', ' ', text.lower()).split()
    meaningful = [
        w.capitalize() for w in words
        if w not in STOP_WORDS and not re.match(r'^\d+$', w) and len(w) > 2
    ]
    if not meaningful:
        return category.capitalize()
    return " ".join(meaningful[:4])


@app.post("/api/parse-expense", response_model=ParseResponse)
def parse_expense(req: ParseRequest):
    text = req.text.strip()
    amount = extract_amount(text)
    category, cat_conf = detect_category(text)
    mood = detect_mood(text)
    expense_date = detect_date(text, req.default_date)
    desc = generate_desc(text, category)
    confidence = round((0.6 if amount else 0.1) + cat_conf * 0.4, 2)

    return ParseResponse(
        amount=amount,
        category=category,
        mood=mood,
        date=expense_date,
        desc=desc,
        confidence=min(1.0, confidence),
        raw_text=text,
    )


# ═══════════════════════════════════════════════════════
#  ENDPOINT 2 — Should I Buy This? Impulse Decision Engine
# ═══════════════════════════════════════════════════════

class Goal(BaseModel):
    name: str
    target: float
    saved: float
    target_date: Optional[str] = None

class BuyRequest(BaseModel):
    item_name: str
    item_price: float
    current_mood: str
    income: float
    total_needs: float
    savings_commit: float
    total_spent_month: float
    spent_today: float
    goals: List[Goal] = []

class BuyResponse(BaseModel):
    verdict: str          # "BUY" | "WAIT" | "SKIP"
    risk_score: int       # 0–100
    headline: str
    reasoning: str
    smart_alternative: str
    daily_limit: float
    remaining_today: float
    remaining_spendable_month: float
    goal_delay_days: int

ESSENTIAL_CATEGORIES = {"food", "bills", "health", "education", "transport"}
HIGH_RISK_MOODS = {"stressed", "bored", "sad"}

@app.post("/api/should-i-buy", response_model=BuyResponse)
def should_i_buy(req: BuyRequest):
    today = date.today()
    dim = days_in_month(today)
    days_rem = days_remaining_in_month(today)

    # ── Core financials ──────────────────────────────────
    spendable_pool = max(0.0, req.income - req.total_needs - req.savings_commit)
    daily_limit = spendable_pool / dim if dim > 0 else 0
    remaining_spendable_month = max(0.0, spendable_pool - req.total_spent_month)
    remaining_today = max(0.0, daily_limit - req.spent_today)

    # ── Goal delay calculation ───────────────────────────
    goal_delay_days = 0
    primary_goal = req.goals[0] if req.goals else None
    if primary_goal:
        remaining_goal = max(0.0, primary_goal.target - primary_goal.saved)
        if primary_goal.target_date:
            d = date.fromisoformat(primary_goal.target_date)
            days_left = max(1, (d - today).days)
            current_daily_save = remaining_goal / days_left
            if current_daily_save > 0:
                new_remaining = remaining_goal + req.item_price
                new_days = math.ceil(new_remaining / current_daily_save)
                goal_delay_days = max(0, new_days - days_left)

    # ── Impulse Risk Score (0–100) ───────────────────────
    score = 0.0

    # Factor 1: price-to-daily-limit ratio (0–35 pts)
    if daily_limit > 0:
        ratio = req.item_price / daily_limit
        score += min(35, ratio * 14)
    else:
        score += 35

    # Factor 2: monthly liquidity impact (0–30 pts)
    if remaining_spendable_month > 0:
        liq = req.item_price / remaining_spendable_month
        score += min(30, liq * 30)
    else:
        score += 30

    # Factor 3: emotional vulnerability (0–20 pts)
    mood_penalty = {"stressed": 20, "bored": 16, "sad": 14, "rewarding": 6, "happy": 4, "necessary": 0}
    score += mood_penalty.get(req.current_mood, 0)

    # Factor 4: goal delay penalty (0–15 pts)
    score += min(15, goal_delay_days * 0.5)

    risk_score = min(100, int(round(score)))

    # ── Verdict ─────────────────────────────────────────
    if risk_score <= 30:
        verdict = "BUY"
    elif risk_score <= 60:
        verdict = "WAIT"
    else:
        verdict = "SKIP"

    # ── Dynamic text generation ──────────────────────────
    item = req.item_name.strip().title()
    mood = req.current_mood
    fmt = lambda x: f"₹{x:,.0f}"

    if verdict == "BUY":
        headline = f"Go ahead — {item} fits your budget today."
        reasoning = (
            f"Your daily limit is {fmt(daily_limit)} and you have {fmt(remaining_today)} left today. "
            f"{item} at {fmt(req.item_price)} is within range. "
            f"Your monthly spendable pool still has {fmt(remaining_spendable_month)} remaining."
        )
        if goal_delay_days > 0:
            reasoning += f" Note: this delays your {primary_goal.name if primary_goal else 'goal'} by ~{goal_delay_days} day{'s' if goal_delay_days != 1 else ''}."
        smart_alternative = f"If you want to stay ahead, consider a cheaper alternative or buy next week when your fresh daily budget resets."

    elif verdict == "WAIT":
        headline = f"Pause before buying {item} — the timing isn't ideal."
        mood_note = f"You're feeling {mood} right now, which can lead to impulse buys. " if mood in HIGH_RISK_MOODS else ""
        reasoning = (
            f"{mood_note}{item} costs {fmt(req.item_price)}. You've already spent {fmt(req.spent_today)} today "
            f"against a {fmt(daily_limit)} daily limit. Only {fmt(remaining_spendable_month)} of spendable budget left this month."
        )
        if goal_delay_days > 0:
            reasoning += f" Buying now delays your '{primary_goal.name if primary_goal else 'goal'}' by {goal_delay_days} days."
        smart_alternative = f"Wait 24 hours — if you still want it tomorrow, your daily budget resets and you'll decide with a clearer head."

    else:  # SKIP
        headline = f"Skip {item} for now — it's putting your finances at risk."
        mood_note = f"Spending {fmt(req.item_price)} while feeling {mood} is a classic impulse pattern. " if mood in HIGH_RISK_MOODS else ""
        reasoning = (
            f"{mood_note}This purchase would use {fmt(req.item_price)} of your {fmt(remaining_spendable_month)} remaining "
            f"monthly budget ({int(req.item_price / remaining_spendable_month * 100) if remaining_spendable_month > 0 else 100}%). "
            f"Daily limit is {fmt(daily_limit)} but you've used {fmt(req.spent_today)} today."
        )
        if goal_delay_days > 0:
            reasoning += f" Your '{primary_goal.name if primary_goal else 'goal'}' gets pushed back by {goal_delay_days} day{'s' if goal_delay_days != 1 else ''}."
        smart_alternative = (
            f"Save {fmt(req.item_price / max(days_rem, 1))}/day for the next {days_rem} days "
            f"and buy it guilt-free next month."
        )

    return BuyResponse(
        verdict=verdict,
        risk_score=risk_score,
        headline=headline,
        reasoning=reasoning,
        smart_alternative=smart_alternative,
        daily_limit=round(daily_limit, 2),
        remaining_today=round(remaining_today, 2),
        remaining_spendable_month=round(remaining_spendable_month, 2),
        goal_delay_days=goal_delay_days,
    )


# ═══════════════════════════════════════════════════════
#  ENDPOINT 3 — Statistical Spending & Behavioral Analyzer
# ═══════════════════════════════════════════════════════

class Expense(BaseModel):
    amount: float
    category: str
    date: str           # YYYY-MM-DD
    mood: Optional[str] = "necessary"

class InsightsRequest(BaseModel):
    expenses: List[Expense]
    income: float
    total_needs: float
    savings_commit: float
    goals: List[Goal] = []

class InsightsBullet(BaseModel):
    icon: str
    title: str
    body: str

class InsightsResponse(BaseModel):
    bullets: List[InsightsBullet]
    projected_month_end_balance: float
    burn_rate_safe: bool
    runout_date: Optional[str]
    emotional_spend_pct: float
    weekend_vs_weekday: dict

@app.post("/api/ai-insights", response_model=InsightsResponse)
def ai_insights(req: InsightsRequest):
    today = date.today()
    dim = days_in_month(today)
    days_gone = today.day
    days_rem = dim - days_gone

    spendable_pool = max(0.0, req.income - req.total_needs - req.savings_commit)
    daily_limit = spendable_pool / dim if dim > 0 else 0

    expenses = req.expenses
    total_spent = sum(e.amount for e in expenses)
    bullets: List[InsightsBullet] = []

    # ── Burn-rate projection ─────────────────────────────
    avg_daily = total_spent / days_gone if days_gone > 0 else 0
    projected_total = total_spent + avg_daily * days_rem
    projected_balance = req.income - req.total_needs - projected_total
    runout_date = None
    burn_safe = True

    if avg_daily > 0 and spendable_pool > 0:
        days_until_runout = spendable_pool / avg_daily
        if days_until_runout < dim:
            burn_safe = False
            runout_date = (date(today.year, today.month, 1) + timedelta(days=int(days_until_runout))).isoformat()
            bullets.append(InsightsBullet(
                icon="🔥",
                title="Budget Runout Warning",
                body=(
                    f"At your current pace of ₹{avg_daily:,.0f}/day, you'll exhaust your spendable budget "
                    f"around {runout_date}. Cut daily spend by ₹{max(0, avg_daily - daily_limit):,.0f} to stay safe."
                )
            ))
        else:
            bullets.append(InsightsBullet(
                icon="✅",
                title="Burn Rate: On Track",
                body=(
                    f"You're spending ₹{avg_daily:,.0f}/day on average against a ₹{daily_limit:,.0f} daily limit. "
                    f"Projected month-end balance: ₹{projected_balance:,.0f}."
                )
            ))

    # ── Emotional spending analysis ──────────────────────
    HIGH_RISK = {"stressed", "bored", "sad"}
    emotional_spend = sum(e.amount for e in expenses if (e.mood or "").lower() in HIGH_RISK)
    emotional_pct = round(emotional_spend / total_spent * 100, 1) if total_spent > 0 else 0.0

    if emotional_pct > 0:
        risk_label = "high" if emotional_pct > 40 else "moderate" if emotional_pct > 20 else "low"
        bullets.append(InsightsBullet(
            icon="💭",
            title=f"Emotional Spending: {emotional_pct}% ({risk_label} risk)",
            body=(
                f"₹{emotional_spend:,.0f} ({emotional_pct}% of your total) was spent while feeling stressed, "
                f"bored, or sad. {'This is a significant pattern — try the 24-hour pause rule.' if emotional_pct > 30 else 'Keep tracking moods to stay aware.'}"
            )
        ))

    # ── Weekend vs weekday ───────────────────────────────
    weekend_spend = 0.0
    weekday_spend = 0.0
    weekend_days_set = set()
    weekday_days_set = set()

    for e in expenses:
        try:
            d = date.fromisoformat(e.date)
            if d.weekday() >= 5:   # Saturday=5, Sunday=6
                weekend_spend += e.amount
                weekend_days_set.add(e.date)
            else:
                weekday_spend += e.amount
                weekday_days_set.add(e.date)
        except ValueError:
            pass

    wknd_days = max(1, len(weekend_days_set))
    wkdy_days = max(1, len(weekday_days_set))
    wknd_avg = weekend_spend / wknd_days
    wkdy_avg = weekday_spend / wkdy_days

    if expenses:
        spike_pct = int((wknd_avg / wkdy_avg - 1) * 100) if wkdy_avg > 0 else 0
        if spike_pct > 20:
            bullets.append(InsightsBullet(
                icon="📅",
                title=f"Weekend Spending Spike: +{spike_pct}%",
                body=(
                    f"You spend ₹{wknd_avg:,.0f}/day on weekends vs ₹{wkdy_avg:,.0f}/day on weekdays — "
                    f"a {spike_pct}% spike. Plan weekend activities with a soft cap to avoid post-weekend regret."
                )
            ))
        else:
            bullets.append(InsightsBullet(
                icon="📅",
                title="Consistent Spending Pattern",
                body=(
                    f"Weekend avg: ₹{wknd_avg:,.0f}/day vs weekday avg: ₹{wkdy_avg:,.0f}/day. "
                    f"Your spending is fairly consistent across the week."
                )
            ))

    # ── Category concentration ───────────────────────────
    cat_totals: dict[str, float] = {}
    for e in expenses:
        cat_totals[e.category] = cat_totals.get(e.category, 0) + e.amount

    if cat_totals:
        top_cat, top_amt = max(cat_totals.items(), key=lambda x: x[1])
        top_pct = int(top_amt / total_spent * 100) if total_spent > 0 else 0
        if top_pct > 40:
            bullets.append(InsightsBullet(
                icon="⚠️",
                title=f"Category Concentration: {top_cat.title()} ({top_pct}%)",
                body=(
                    f"₹{top_amt:,.0f} — {top_pct}% of your spending — went to {top_cat}. "
                    f"A healthy split is usually no single category exceeding 35%. "
                    f"Consider setting a monthly cap for {top_cat}."
                )
            ))

    # ── Goal progress ────────────────────────────────────
    if req.goals:
        g = req.goals[0]
        pct = int(g.saved / g.target * 100) if g.target > 0 else 0
        remaining = max(0.0, g.target - g.saved)
        if g.target_date:
            d_goal = date.fromisoformat(g.target_date)
            days_left = max(1, (d_goal - today).days)
            needed_daily = remaining / days_left
            on_track = needed_daily <= (req.savings_commit / dim) if dim > 0 else False
            bullets.append(InsightsBullet(
                icon="⭐",
                title=f"Goal: {g.name} — {pct}% funded",
                body=(
                    f"₹{g.saved:,.0f} saved of ₹{g.target:,.0f}. "
                    f"Need ₹{needed_daily:,.0f}/day to hit it by {g.target_date}. "
                    f"{'You are on track! 🎯' if on_track else 'Consider increasing your daily savings contribution.'}"
                )
            ))

    if not bullets:
        bullets.append(InsightsBullet(
            icon="📊",
            title="Not enough data yet",
            body="Log at least 5 expenses with moods and dates to unlock full behavioral insights."
        ))

    return InsightsResponse(
        bullets=bullets,
        projected_month_end_balance=round(projected_balance, 2),
        burn_rate_safe=burn_safe,
        runout_date=runout_date,
        emotional_spend_pct=emotional_pct,
        weekend_vs_weekday={
            "weekend_avg": round(wknd_avg, 2),
            "weekday_avg": round(wkdy_avg, 2),
            "weekend_total": round(weekend_spend, 2),
            "weekday_total": round(weekday_spend, 2),
        }
    )
