// ═══════════════════════════════════════════
//  KHARCHA — Core Logic
// ═══════════════════════════════════════════

const state = {
  income:          0,
  needs:           [],          // { id, label, amount }
  savingsCommit:   0,           // monthly savings commitment
  expenses:        [],          // { id, amount, category, desc, date, mood }
  goals:           [],          // { id, name, target, saved, date, icon }
  groups:          [],
  currentMood:     null
};

const CAT_EMOJI = {
  food:'🍔', transport:'🚗', entertainment:'🎬',
  shopping:'🛍️', bills:'⚡', health:'💊', education:'📚', other:'📌'
};

const MOOD_MSG = {
  happy:     '😊 Happy spending! You tend to make thoughtful purchases in this state.',
  stressed:  '⚠️ Heads up — people spend 30-40% more when stressed. Pause before you buy.',
  bored:     '😑 Boredom spending is real. Try a free activity before opening your wallet.',
  sad:       '💙 Feeling low? Give it 30 minutes before making a purchase.',
  rewarding: '🎉 Treating yourself is healthy — just keep it within budget.',
  necessary: '✅ Necessary purchase. These are your most grounded spending moments.'
};

// ── Computed helpers ──────────────────────

function totalNeeds()    { return state.needs.reduce((s,n) => s + n.amount, 0); }
function spendablePool() { return Math.max(0, state.income - totalNeeds() - state.savingsCommit); }
function daysInMonth()   { const n = new Date(); return new Date(n.getFullYear(), n.getMonth()+1, 0).getDate(); }
function dailyBudget()   { return state.income > 0 ? Math.floor(spendablePool() / daysInMonth()) : 0; }

function todaySpent() {
  const today = new Date().toISOString().split('T')[0];
  return state.expenses.filter(e => e.date === today).reduce((s,e) => s + e.amount, 0);
}

// ═══════════════════════════════════════════
//  NAVIGATION
// ═══════════════════════════════════════════

function setupNav() {
  const btns  = document.querySelectorAll('.nav-btn');
  const pages = document.querySelectorAll('.page');
  const title = document.getElementById('topbarTitle');

  btns.forEach(btn => {
    btn.addEventListener('click', () => {
      btns.forEach(b  => b.classList.remove('active'));
      pages.forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      const target = document.getElementById(btn.dataset.page);
      if (target) target.classList.add('active');
      title.textContent = btn.querySelector('span:last-child').textContent;
      if (btn.dataset.page === 'insights') refreshInsights();
    });
  });
}

// ═══════════════════════════════════════════
//  CLOCK
// ═══════════════════════════════════════════

function tickClock() {
  const now = new Date();
  const pad = n => String(n).padStart(2,'0');
  const cl  = document.getElementById('clock');
  const dt  = document.getElementById('topbarDate');
  if (cl) cl.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  if (dt) dt.textContent = `${pad(now.getDate())}.${pad(now.getMonth()+1)}.${now.getFullYear()}`;
}

// ═══════════════════════════════════════════
//  INCOME
// ═══════════════════════════════════════════

function setupIncome() {
  const btn   = document.getElementById('setIncomeBtn');
  const input = document.getElementById('incomeInput');
  if (!btn || !input) return;
  btn.addEventListener('click', () => {
    const val = parseFloat(input.value);
    if (!val || val <= 0) { toast('Enter a valid income amount.'); return; }
    state.income = val;
    updateDashboard();
    renderBreakdown();
    toast(`Monthly income set to ₹${val.toLocaleString('en-IN')} ✓`);
  });
}

// ═══════════════════════════════════════════
//  NEEDS & WANTS PLANNER
// ═══════════════════════════════════════════

function setupNeedsForm() {
  const form = document.getElementById('needForm');
  if (!form) return;
  form.addEventListener('submit', e => {
    e.preventDefault();
    const label  = document.getElementById('needLabel').value.trim();
    const amount = parseFloat(document.getElementById('needAmount').value);
    if (!label)         { toast('Enter a label for this need.'); return; }
    if (!amount || amount <= 0) { toast('Enter a valid amount.'); return; }
    state.needs.push({ id: Date.now(), label, amount });
    renderNeedsList();
    renderBreakdown();
    updateDashboard();
    form.reset();
    toast(`"${label}" added to needs ✓`);
  });
}

function setupSavingsCommit() {
  const btn   = document.getElementById('setSavingsCommitBtn');
  const input = document.getElementById('savingsCommitInput');
  if (!btn || !input) return;
  btn.addEventListener('click', () => {
    const val = parseFloat(input.value) || 0;
    state.savingsCommit = val;
    renderBreakdown();
    updateDashboard();
    toast(`Savings commitment set to ₹${val.toLocaleString('en-IN')}/month ✓`);
  });
}

function renderNeedsList() {
  const el = document.getElementById('needsList');
  if (!el) return;
  if (state.needs.length === 0) {
    el.innerHTML = '<p class="empty-hint">No needs added yet.</p>';
    return;
  }
  el.innerHTML = state.needs.map(n => `
    <div class="need-item">
      <span class="need-label">${n.label}</span>
      <span class="need-amount">₹${n.amount.toLocaleString('en-IN')}</span>
      <button class="need-del" onclick="deleteNeed(${n.id})">✕</button>
    </div>
  `).join('');
}

function deleteNeed(id) {
  state.needs = state.needs.filter(n => n.id !== id);
  renderNeedsList();
  renderBreakdown();
  updateDashboard();
  toast('Need removed.');
}

function renderBreakdown() {
  const el = document.getElementById('breakdownContent');
  if (!el) return;

  if (state.income === 0) {
    el.innerHTML = '<p class="empty-hint">Set your income on the Dashboard first.</p>';
    return;
  }

  const needs    = totalNeeds();
  const pool     = spendablePool();
  const daily    = dailyBudget();
  const days     = daysInMonth();
  const leftover = state.income - needs - state.savingsCommit;

  el.innerHTML = `
    <div class="breakdown-row">
      <span class="breakdown-label">Monthly Income</span>
      <span class="breakdown-val green">₹${state.income.toLocaleString('en-IN')}</span>
    </div>
    <div class="breakdown-row">
      <span class="breakdown-label">Fixed Needs (${state.needs.length} items)</span>
      <span class="breakdown-val red">− ₹${needs.toLocaleString('en-IN')}</span>
    </div>
    <div class="breakdown-row">
      <span class="breakdown-label">Savings Commitment</span>
      <span class="breakdown-val teal">− ₹${state.savingsCommit.toLocaleString('en-IN')}</span>
    </div>
    <div class="breakdown-divider"></div>
    <div class="breakdown-row">
      <span class="breakdown-label">Spendable This Month</span>
      <span class="breakdown-val amber big">₹${pool.toLocaleString('en-IN')}</span>
    </div>
    <div class="breakdown-row">
      <span class="breakdown-label">Daily Spending Limit (÷ ${days} days)</span>
      <span class="breakdown-val teal big">₹${daily.toLocaleString('en-IN')}/day</span>
    </div>
    ${leftover < 0 ? `<div class="meter-status danger" style="margin-top:10px;">⚠️ Your needs + savings exceed your income by ₹${Math.abs(leftover).toLocaleString('en-IN')}. Review your numbers.</div>` : ''}
  `;
}

// ═══════════════════════════════════════════
//  DASHBOARD — full refresh
// ═══════════════════════════════════════════

function updateDashboard() {
  const totalExp = state.expenses.reduce((s,e) => s + e.amount, 0);
  const balance  = Math.max(0, state.income - totalExp);
  const daily    = dailyBudget();

  setText('statIncome',      `₹${state.income.toLocaleString('en-IN')}`);
  setText('statExpenses',    `₹${totalExp.toLocaleString('en-IN')}`);
  setText('statBalance',     `₹${balance.toLocaleString('en-IN')}`);
  setText('statDailyBudget', daily > 0 ? `₹${daily.toLocaleString('en-IN')}/day` : '₹0');

  renderDailyMeter();
  renderGoalReminders();
  updateBriefing(totalExp, balance);
  renderRecent();
  drawCategoryChart();
}

// ── Daily spend-o-meter ───────────────────

function renderDailyMeter() {
  const el = document.getElementById('dailyMeter');
  if (!el) return;

  const daily = dailyBudget();
  if (daily === 0) {
    el.innerHTML = '<p class="empty-hint">Set income &amp; needs/wants budget first.</p>';
    return;
  }

  const spent  = todaySpent();
  const left   = Math.max(0, daily - spent);
  const pct    = Math.min(100, Math.round((spent / daily) * 100));
  const cls    = pct < 70 ? 'safe' : pct < 100 ? 'warning' : 'danger';

  const statusMsg = pct === 0
    ? `You haven't spent anything today. Daily limit: ₹${daily.toLocaleString('en-IN')}.`
    : pct < 70
    ? `Great — you've spent ₹${spent.toLocaleString('en-IN')} today. ₹${left.toLocaleString('en-IN')} remaining.`
    : pct < 100
    ? `Heads up — you've used ${pct}% of today's budget. Only ₹${left.toLocaleString('en-IN')} left.`
    : `You've exceeded today's budget by ₹${(spent - daily).toLocaleString('en-IN')}. Try to balance tomorrow.`;

  el.innerHTML = `
    <div class="meter-wrap">
      <div class="meter-header">
        <span class="meter-title">Spent today</span>
        <span class="meter-amount">₹${spent.toLocaleString('en-IN')} <span style="font-size:14px;color:var(--text3);font-weight:400;">of ₹${daily.toLocaleString('en-IN')}</span></span>
      </div>
      <div class="meter-track">
        <div class="meter-fill ${cls}" style="width:${pct}%"></div>
      </div>
      <div class="meter-labels">
        <span>₹0</span>
        <span>₹${Math.round(daily/2).toLocaleString('en-IN')}</span>
        <span>₹${daily.toLocaleString('en-IN')}</span>
      </div>
      <div class="meter-status ${cls}">${statusMsg}</div>
    </div>
  `;
}

// ── Goal reminders on dashboard ───────────

function renderGoalReminders() {
  const el = document.getElementById('goalReminders');
  if (!el) return;

  if (state.goals.length === 0) {
    el.innerHTML = '<p class="empty-hint">No goals yet — add one in Dream Goals.</p>';
    return;
  }

  el.innerHTML = state.goals.map(g => {
    const pct      = Math.min(100, Math.round((g.saved / g.target) * 100));
    const left     = Math.max(0, g.target - g.saved);
    const daysLeft = g.date
      ? Math.max(1, Math.ceil((new Date(g.date) - new Date()) / 86400000))
      : null;
    const daily = daysLeft ? Math.ceil(left / daysLeft) : null;

    return `
      <div class="goal-reminder">
        <div class="goal-rem-top">
          <span class="goal-rem-emoji">${g.icon}</span>
          <span class="goal-rem-name">${g.name}</span>
          <span class="goal-rem-pct">${pct}%</span>
        </div>
        <div class="goal-rem-track">
          <div class="goal-rem-fill" style="width:${pct}%"></div>
        </div>
        <div class="goal-rem-hint">
          ₹${g.saved.toLocaleString('en-IN')} saved of ₹${g.target.toLocaleString('en-IN')}
          ${daily ? ` · Save ₹${daily.toLocaleString('en-IN')}/day to reach by ${g.date}` : ''}
        </div>
      </div>
    `;
  }).join('');
}

// ── Briefing ─────────────────────────────

function updateBriefing(totalExp, balance) {
  const el = document.getElementById('briefingText');
  if (!el) return;

  if (state.income === 0) {
    el.textContent = 'Set your income above to get a personalised daily briefing.';
    return;
  }

  const daily   = dailyBudget();
  const spent   = todaySpent();
  const pctUsed = Math.round((totalExp / state.income) * 100);
  const daysGone = new Date().getDate();
  const expectedByNow = daily * daysGone;

  let msg = '';
  if (totalExp === 0) {
    msg = `Income set at ₹${state.income.toLocaleString('en-IN')}. Your daily spending limit is ₹${daily.toLocaleString('en-IN')}. Start logging expenses to track progress.`;
  } else if (totalExp <= expectedByNow * 0.9) {
    msg = `You're spending less than expected — ₹${totalExp.toLocaleString('en-IN')} against an expected ₹${expectedByNow.toLocaleString('en-IN')} by today. You're ${pctUsed}% through your budget with ${daysInMonth() - daysGone} days left.`;
  } else if (pctUsed < 80) {
    msg = `You've used ${pctUsed}% of your income (₹${totalExp.toLocaleString('en-IN')}). Daily limit is ₹${daily.toLocaleString('en-IN')} — you spent ₹${spent.toLocaleString('en-IN')} today.`;
  } else {
    msg = `⚠️ You've used ${pctUsed}% of your income. Only ₹${balance.toLocaleString('en-IN')} left. Consider pausing non-essential spending for the rest of the month.`;
  }

  if (state.goals.length > 0) {
    const g = state.goals[0];
    const pct = Math.round((g.saved / g.target) * 100);
    msg += ` Your "${g.name}" goal is ${pct}% funded.`;
  }

  el.textContent = msg;
}

// ── Recent transactions ───────────────────

function renderRecent() {
  const el = document.getElementById('recentList');
  if (!el) return;
  if (state.expenses.length === 0) {
    el.innerHTML = '<p class="empty-hint">No transactions yet — log one in Expenses.</p>';
    return;
  }
  el.innerHTML = state.expenses.slice(0,5).map(e => `
    <div class="tx-item">
      <div class="tx-emoji">${CAT_EMOJI[e.category]||'📌'}</div>
      <div class="tx-info">
        <div class="tx-name">${e.desc}</div>
        <div class="tx-meta">${e.category} · ${e.date}</div>
      </div>
      <div class="tx-amount">−₹${e.amount.toLocaleString('en-IN')}</div>
    </div>
  `).join('');
}

// ═══════════════════════════════════════════
//  CATEGORY CHART
// ═══════════════════════════════════════════

function drawCategoryChart() {
  const canvas = document.getElementById('categoryChart');
  if (!canvas) return;

  const totals = {};
  state.expenses.forEach(e => { totals[e.category] = (totals[e.category]||0) + e.amount; });
  const labels = Object.keys(totals);
  const vals   = labels.map(k => totals[k]);

  const W = canvas.offsetWidth || 400;
  const H = 260;
  canvas.width  = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0,0,W,H);

  if (labels.length === 0) {
    ctx.fillStyle = 'rgba(92,61,46,0.3)';
    ctx.font = '13px "DM Mono"';
    ctx.textAlign = 'center';
    ctx.fillText('Add expenses to see the chart', W/2, H/2);
    return;
  }

  const COLORS = ['#3a7a7a','#c0392b','#c47c2b','#5a9a9a','#7a5040','#a93226','#5c3d2e','#2e6060'];
  const pad    = {top:20, right:20, bottom:52, left:62};
  const cW     = W - pad.left - pad.right;
  const cH     = H - pad.top  - pad.bottom;
  const maxV   = Math.max(...vals);
  const barW   = Math.min(48, (cW/labels.length)*0.6);
  const step   = cW/labels.length;

  for (let i=0; i<=4; i++) {
    const y = pad.top + (cH/4)*i;
    ctx.strokeStyle = 'rgba(92,61,46,0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad.left,y); ctx.lineTo(pad.left+cW,y); ctx.stroke();
    const lv = maxV-(maxV/4)*i;
    ctx.fillStyle = 'rgba(92,61,46,0.4)';
    ctx.font = '10px "DM Mono"';
    ctx.textAlign = 'right';
    ctx.fillText(lv>=1000?'₹'+(lv/1000).toFixed(0)+'k':'₹'+lv, pad.left-5, y+4);
  }

  labels.forEach((label,i) => {
    const x   = pad.left + step*i + (step-barW)/2;
    const bH  = maxV>0?(vals[i]/maxV)*cH:0;
    const y   = pad.top+cH-bH;
    const col = COLORS[i%COLORS.length];
    ctx.save();
    ctx.shadowColor = col; ctx.shadowBlur = 8;
    const g = ctx.createLinearGradient(x,y,x,y+bH);
    g.addColorStop(0,col); g.addColorStop(1,col+'55');
    ctx.fillStyle = g;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x,y,barW,bH,[4,4,0,0]); else ctx.rect(x,y,barW,bH);
    ctx.fill(); ctx.restore();
    ctx.fillStyle = col; ctx.font = 'bold 10px "DM Mono"'; ctx.textAlign = 'center';
    ctx.fillText(vals[i]>=1000?'₹'+(vals[i]/1000).toFixed(1)+'k':'₹'+vals[i], x+barW/2, y-5);
    ctx.fillStyle='rgba(92,61,46,0.55)'; ctx.font='10px "DM Mono"';
    ctx.fillText((CAT_EMOJI[label]||'')+' '+label.slice(0,5), x+barW/2, H-10);
  });
}

// ═══════════════════════════════════════════
//  EXPENSES
// ═══════════════════════════════════════════

function setupExpenseForm() {
  const form = document.getElementById('expenseForm');
  if (!form) return;
  const dateInput = document.getElementById('expDate');
  if (dateInput) dateInput.valueAsDate = new Date();

  form.addEventListener('submit', e => {
    e.preventDefault();
    const amount   = parseFloat(document.getElementById('expAmount').value);
    const category = document.getElementById('expCategory').value;
    const desc     = document.getElementById('expDesc').value.trim() || category;
    const date     = document.getElementById('expDate').value;

    if (!amount||amount<=0) { toast('Enter a valid amount.'); return; }
    if (!category)          { toast('Please select a category.'); return; }
    if (!date)              { toast('Please pick a date.'); return; }

    state.expenses.unshift({ id:Date.now(), amount, category, desc, date, mood:state.currentMood||'necessary' });
    renderExpenseList();
    updateDashboard();
    drawEmotionChart();
    toast(`₹${amount.toLocaleString('en-IN')} logged for ${category} ✓`);
    form.reset();
    if (dateInput) dateInput.valueAsDate = new Date();
  });
}

function renderExpenseList() {
  const el = document.getElementById('expenseList');
  if (!el) return;
  if (state.expenses.length===0) {
    el.innerHTML='<p class="empty-hint">No expenses logged yet.</p>'; return;
  }
  el.innerHTML = state.expenses.map(e => `
    <div class="tx-item">
      <div class="tx-emoji">${CAT_EMOJI[e.category]||'📌'}</div>
      <div class="tx-info">
        <div class="tx-name">${e.desc}</div>
        <div class="tx-meta">${e.category} · ${e.date}${e.mood?' · '+e.mood:''}</div>
      </div>
      <div class="tx-amount">−₹${e.amount.toLocaleString('en-IN')}</div>
      <button class="tx-del" onclick="deleteExpense(${e.id})">✕</button>
    </div>
  `).join('');
}

function deleteExpense(id) {
  state.expenses = state.expenses.filter(e => e.id!==id);
  renderExpenseList(); updateDashboard(); drawEmotionChart(); refreshInsights();
  toast('Expense removed.');
}

// ═══════════════════════════════════════════
//  MOOD
// ═══════════════════════════════════════════

function setupMoodButtons() {
  document.querySelectorAll('.emo-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.emo-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      state.currentMood = btn.dataset.emotion;
      const msgEl = document.getElementById('moodMsg');
      if (msgEl) { msgEl.textContent = MOOD_MSG[state.currentMood]||''; msgEl.classList.remove('hidden'); }
      toast(`Mood set to "${state.currentMood}" — now log an expense to tag it.`);
    });
  });
}

// ═══════════════════════════════════════════
//  EMOTION CHART
// ═══════════════════════════════════════════

function drawEmotionChart() {
  const canvas = document.getElementById('emotionChart');
  if (!canvas) return;

  const totals = {};
  state.expenses.forEach(e => { const m=e.mood||'necessary'; totals[m]=(totals[m]||0)+e.amount; });
  const labels = Object.keys(totals);
  const vals   = labels.map(k=>totals[k]);

  const insightEl = document.getElementById('emotionInsight');
  if (insightEl) {
    if (labels.length===0) {
      insightEl.textContent='Log expenses with moods to see patterns here.';
    } else {
      const topMood = labels[vals.indexOf(Math.max(...vals))];
      const topAmt  = Math.max(...vals);
      const total   = vals.reduce((s,v)=>s+v,0);
      const pct     = total>0?Math.round((topAmt/total)*100):0;
      insightEl.innerHTML = `📊 You spend the most when feeling <strong>${topMood}</strong> — ₹${topAmt.toLocaleString('en-IN')} (${pct}% of tagged spend). ${topMood==='stressed'?'Try the 10-minute rule: wait before buying when stressed.':'Keep tracking to see more patterns.'}`;
    }
  }

  const W=canvas.offsetWidth||400, H=260;
  canvas.width=W; canvas.height=H;
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,W,H);

  if (labels.length===0) return;

  const COLORS=['#3a7a7a','#c0392b','#c47c2b','#5a9a9a','#2e6060','#a93226'];
  const pad={top:20,right:20,bottom:55,left:62};
  const cW=W-pad.left-pad.right, cH=H-pad.top-pad.bottom;
  const maxV=Math.max(...vals);
  const barW=Math.min(48,(cW/labels.length)*0.55), step=cW/labels.length;

  for (let i=0;i<=4;i++) {
    const y=pad.top+(cH/4)*i;
    ctx.strokeStyle='rgba(92,61,46,0.1)'; ctx.lineWidth=1;
    ctx.beginPath(); ctx.moveTo(pad.left,y); ctx.lineTo(pad.left+cW,y); ctx.stroke();
    const lv=maxV-(maxV/4)*i;
    ctx.fillStyle='rgba(92,61,46,0.4)'; ctx.font='10px "DM Mono"'; ctx.textAlign='right';
    ctx.fillText(lv>=1000?'₹'+(lv/1000).toFixed(0)+'k':'₹'+lv, pad.left-5, y+4);
  }

  labels.forEach((label,i)=>{
    const x=pad.left+step*i+(step-barW)/2;
    const bH=maxV>0?(vals[i]/maxV)*cH:0;
    const y=pad.top+cH-bH;
    const col=COLORS[i%COLORS.length];
    ctx.save(); ctx.shadowColor=col; ctx.shadowBlur=8;
    const g=ctx.createLinearGradient(x,y,x,y+bH);
    g.addColorStop(0,col); g.addColorStop(1,col+'44');
    ctx.fillStyle=g; ctx.beginPath();
    if(ctx.roundRect) ctx.roundRect(x,y,barW,bH,[4,4,0,0]); else ctx.rect(x,y,barW,bH);
    ctx.fill(); ctx.restore();
    ctx.fillStyle=col; ctx.font='bold 10px "DM Mono"'; ctx.textAlign='center';
    ctx.fillText(vals[i]>=1000?'₹'+(vals[i]/1000).toFixed(1)+'k':'₹'+vals[i], x+barW/2, y-5);
    ctx.fillStyle='rgba(92,61,46,0.55)'; ctx.font='10px "DM Mono"';
    ctx.fillText(label.slice(0,7), x+barW/2, H-10);
  });
}

// ═══════════════════════════════════════════
//  GOALS
// ═══════════════════════════════════════════

function setupGoalForm() {
  const form = document.getElementById('goalForm');
  if (!form) return;
  form.addEventListener('submit', e => {
    e.preventDefault();
    const name   = document.getElementById('goalName').value.trim();
    const target = parseFloat(document.getElementById('goalTarget').value);
    const saved  = parseFloat(document.getElementById('goalSaved').value)||0;
    const date   = document.getElementById('goalDate').value;
    if (!name)         { toast('Enter a goal name.'); return; }
    if (!target||target<=0) { toast('Enter a valid target amount.'); return; }
    state.goals.push({id:Date.now(), name, target, saved, date, icon:'⭐'});
    renderGoals(); renderGoalReminders();
    form.reset();
    toast(`Goal "${name}" created!`);
  });
}

function renderGoals() {
  const grid = document.getElementById('goalsGrid');
  if (!grid) return;
  if (state.goals.length===0) {
    grid.innerHTML='<p class="empty-hint" style="padding:20px 0;">No goals yet. Create one below.</p>'; return;
  }
  grid.innerHTML = state.goals.map(g => {
    const pct      = Math.min(100, Math.round((g.saved/g.target)*100));
    const remaining= Math.max(0, g.target-g.saved);
    const daysLeft = g.date ? Math.max(1,Math.ceil((new Date(g.date)-new Date())/86400000)) : 365;
    const daily    = Math.ceil(remaining/daysLeft);
    return `
    <div class="goal-card">
      <div class="goal-top">
        <div class="goal-emoji">${g.icon}</div>
        <div>
          <div class="goal-title">${g.name}</div>
          <div class="goal-sub">${daysLeft} days left${g.date?' · '+g.date:''}</div>
        </div>
      </div>
      <div class="goal-nums">
        <div><div class="goal-num-label">Target</div><div class="goal-num-val">₹${g.target.toLocaleString('en-IN')}</div></div>
        <div><div class="goal-num-label">Saved</div><div class="goal-num-val">₹${g.saved.toLocaleString('en-IN')}</div></div>
        <div><div class="goal-num-label">Left</div><div class="goal-num-val">₹${remaining.toLocaleString('en-IN')}</div></div>
      </div>
      <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
      <div class="progress-label">${pct}% funded</div>
      <div class="goal-tip">💡 Save ₹${daily.toLocaleString('en-IN')}/day to reach this by ${g.date||'your target date'}.</div>
      <div class="goal-actions">
        <button class="btn-teal" onclick="addToGoal(${g.id})">+ Add Savings</button>
        <button class="btn-ghost" onclick="deleteGoal(${g.id})">Remove</button>
      </div>
    </div>`;
  }).join('');
}

function addToGoal(id) {
  const amt = parseFloat(prompt('How much to add? (₹)'));
  if (!amt||amt<=0) return;
  const g = state.goals.find(g=>g.id===id);
  if (!g) return;
  g.saved = Math.min(g.target, g.saved+amt);
  renderGoals(); renderGoalReminders(); updateDashboard();
  toast(`₹${amt.toLocaleString('en-IN')} added to "${g.name}"!`);
}

function deleteGoal(id) {
  state.goals = state.goals.filter(g=>g.id!==id);
  renderGoals(); renderGoalReminders(); updateDashboard();
  toast('Goal removed.');
}

// ═══════════════════════════════════════════
//  GROUPS
// ═══════════════════════════════════════════

function setupGroupForm() {
  const form = document.getElementById('groupForm');
  if (!form) return;
  form.addEventListener('submit', e => {
    e.preventDefault();
    const name   = document.getElementById('grpName').value.trim();
    const amount = parseFloat(document.getElementById('grpAmount').value);
    const desc   = document.getElementById('grpDesc').value.trim();
    const paidBy = document.getElementById('grpPaidBy').value.trim();
    const people = parseInt(document.getElementById('grpPeople').value);

    if (!name)             { toast('Enter a group name.'); return; }
    if (!amount||amount<=0){ toast('Enter a valid amount.'); return; }
    if (!desc)             { toast('Describe the expense.'); return; }
    if (!paidBy)           { toast('Enter who paid.'); return; }
    if (!people||people<2) { toast('At least 2 people required.'); return; }

    let group = state.groups.find(g=>g.name.toLowerCase()===name.toLowerCase());
    if (!group) { group={id:Date.now(),name,expenses:[]}; state.groups.push(group); }
    group.expenses.push({desc,amount,paidBy,people,perPerson:amount/people,date:new Date().toISOString().split('T')[0]});
    renderGroups(); form.reset();
    toast(`₹${amount.toLocaleString('en-IN')} split ${people} ways — ₹${Math.round(amount/people).toLocaleString('en-IN')} each.`);
  });
}

function renderGroups() {
  const el = document.getElementById('groupList');
  if (!el) return;
  if (state.groups.length===0) { el.innerHTML='<p class="empty-hint">No group expenses yet.</p>'; return; }
  el.innerHTML = state.groups.map(g => {
    const total   = g.expenses.reduce((s,e)=>s+e.amount,0);
    const youPaid = g.expenses.filter(e=>e.paidBy.toLowerCase()==='you').reduce((s,e)=>s+e.amount,0);
    const share   = g.expenses.reduce((s,e)=>s+e.perPerson,0);
    const balance = youPaid-share;
    return `
    <div class="group-item">
      <div class="group-avatar">${g.name.charAt(0).toUpperCase()}</div>
      <div class="group-info">
        <div class="group-name">${g.name}</div>
        <div class="group-meta">${g.expenses.length} expense${g.expenses.length!==1?'s':''} · ₹${total.toLocaleString('en-IN')} total</div>
      </div>
      <div class="group-balance">
        <span class="balance-label">${balance>=0?'Others owe you':'You owe'}</span>
        <span class="balance-amount ${balance>=0?'bal-receive':'bal-owe'}">₹${Math.abs(Math.round(balance)).toLocaleString('en-IN')}</span>
      </div>
    </div>`;
  }).join('');
}

// ═══════════════════════════════════════════
//  AI INSIGHTS
// ═══════════════════════════════════════════

function refreshInsights() {
  const expenses = state.expenses;
  const count = expenses.length;
  const total = expenses.reduce((s,e)=>s+e.amount,0);
  setText('insTxCount', count);

  if (count===0) {
    setText('insTopCat','—'); setText('insAvgDay','—');
    setText('aiAnalysis','Log some expenses first to generate insights.');
    return;
  }

  const catTotals={};
  expenses.forEach(e=>{catTotals[e.category]=(catTotals[e.category]||0)+e.amount;});
  const topCat  = Object.entries(catTotals).sort((a,b)=>b[1]-a[1])[0];
  const topPct  = Math.round((topCat[1]/total)*100);
  const dates   = [...new Set(expenses.map(e=>e.date))].length||1;
  const avgDay  = Math.round(total/dates);

  setText('insTopCat',`${CAT_EMOJI[topCat[0]]||''} ${topCat[0]}`);
  setText('insAvgDay',`₹${avgDay.toLocaleString('en-IN')}`);

  const moodTotals={};
  expenses.forEach(e=>{const m=e.mood||'necessary'; moodTotals[m]=(moodTotals[m]||0)+e.amount;});
  const topMood = Object.entries(moodTotals).sort((a,b)=>b[1]-a[1])[0];

  let analysis = `📊 ${count} transaction${count!==1?'s':''} totalling ₹${total.toLocaleString('en-IN')}.<br/><br/>`;
  analysis += `🏆 Top category: <strong>${topCat[0]}</strong> — ₹${topCat[1].toLocaleString('en-IN')} (${topPct}%).<br/><br/>`;
  analysis += `📅 Average spend on days you log: ₹${avgDay.toLocaleString('en-IN')}.<br/><br/>`;
  if (topMood) {
    const mPct=Math.round((topMood[1]/total)*100);
    analysis+=`💭 Most spending tagged to mood: <strong>${topMood[0]}</strong> — ₹${topMood[1].toLocaleString('en-IN')} (${mPct}%).<br/><br/>`;
  }
  if (state.income>0) {
    const pct=Math.round((total/state.income)*100);
    analysis+=`💡 ${pct}% of monthly income used. ${pct>70?'Review discretionary spends.':'You are managing well.'}`;
  }
  if (dailyBudget()>0) {
    const db=dailyBudget();
    analysis+=`<br/><br/>📆 Your daily spending limit based on needs/wants split: <strong>₹${db.toLocaleString('en-IN')}/day</strong>.`;
  }

  const aiEl=document.getElementById('aiAnalysis');
  if (aiEl) aiEl.innerHTML=analysis;
}

// ═══════════════════════════════════════════
//  WHAT-IF SIMULATOR
// ═══════════════════════════════════════════

function runSimulator() {
  const input   = document.getElementById('simInput');
  const results = document.getElementById('simResults');
  if (!input||!results) return;

  const dailyExtra   = parseFloat(input.value)||0;
  const monthlyExtra = dailyExtra*30;
  const annualExtra  = dailyExtra*365;

  let goalLine='';
  if (state.goals.length>0) {
    const g=state.goals[0];
    const remaining=Math.max(0,g.target-g.saved);
    const daysLeft=g.date?Math.max(1,Math.ceil((new Date(g.date)-new Date())/86400000)):365;
    const curDaily=remaining/daysLeft;
    const newDaysNeeded=dailyExtra>0?Math.ceil(remaining/(curDaily+dailyExtra)):daysLeft;
    const saved=Math.max(0,daysLeft-newDaysNeeded);
    goalLine=`<div class="sim-result-item"><span class="sim-result-label">"${g.name}" goal</span><span class="sim-result-val">${saved>0?saved+' days earlier':'No change'}</span></div>`;
  }

  results.innerHTML=`
    <div class="sim-result-item"><span class="sim-result-label">Extra savings / month</span><span class="sim-result-val">₹${monthlyExtra.toLocaleString('en-IN')}</span></div>
    ${goalLine}
    <div class="sim-result-item"><span class="sim-result-label">Extra savings / year</span><span class="sim-result-val">₹${annualExtra.toLocaleString('en-IN')}</span></div>
  `;
  results.classList.remove('hidden');
  toast(`₹${dailyExtra}/day extra = ₹${monthlyExtra.toLocaleString('en-IN')}/month more saved`);
}

// ═══════════════════════════════════════════
//  TOAST & HELPERS
// ═══════════════════════════════════════════

let _toastTimer = null;
function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  if (_toastTimer) clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.add('hidden'), 3500);
}

function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

// ═══════════════════════════════════════════
//  INIT
// ═══════════════════════════════════════════

document.addEventListener('DOMContentLoaded', () => {
  setupNav();
  tickClock();
  setInterval(tickClock, 1000);

  setupIncome();
  setupNeedsForm();
  setupSavingsCommit();
  setupExpenseForm();
  setupMoodButtons();
  setupGoalForm();
  setupGroupForm();

  renderNeedsList();
  renderExpenseList();
  renderGoals();
  renderGroups();
  updateDashboard();

  window.addEventListener('resize', () => { drawCategoryChart(); drawEmotionChart(); });

  // Expose onclick functions
  window.runSimulator  = runSimulator;
  window.deleteExpense = deleteExpense;
  window.deleteNeed    = deleteNeed;
  window.addToGoal     = addToGoal;
  window.deleteGoal    = deleteGoal;

  setTimeout(() => toast('Welcome to Kharcha — set your income to get started.'), 800);
});
