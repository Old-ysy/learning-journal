/* ============================================================
   今日打卡 · app.js
   纯原生 JavaScript，无框架无依赖（TECH_DESIGN.md 第 1 节）
   数据流：用户操作 → state → save() → localStorage
           页面加载：localStorage → state → render()
   ============================================================ */

'use strict';

/* ---------- 常量 ---------- */

var STORAGE_KEY = 'habits';
var MAX_HABITS = 12;          // PRD F1：上限 12 个
var MAX_NAME_LEN = 20;        // PRD F1：1-20 字符

// Day 29：待办独立存储（TECH_DESIGN.md 3.2 节）——不塞进 habits，互不污染
var TODO_KEY = 'todos';
var MAX_TODO_TEXT = 50;       // 待办是一句话，比习惯名（20）宽
var WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

// Day 30：今日清单的打卡记录（TECH_DESIGN.md 3.3 节）。
// 计划本身写在 plan.js 里不进存储，这里只存「哪天做了」。
var DAILY_KEY = 'daily-log';

// v1.5.0：计划本身也是用户数据（v1.4.0 之前计划写死在 plan.js 里，
// 改个考试日期都得找我改代码 —— 那不叫能自己用的工具）。
// plan.js 降级成「首次打开 / 恢复默认」用的种子。
var PLAN_KEY = 'plan-data';
var OLD_CUSTOM_KEY = 'custom-plan';   // 只为把 v1.4.0 的老数据搬过来，搬完不再写
var MAX_TASKS = 30;                   // 清单项上限：再多也不叫清单了
var MAX_PHASES = 12;                  // 阶段上限
var MAX_TITLE_LEN = 20;               // 清单项名字长度，和习惯名同一档
var MAX_PHASE_NAME_LEN = 20;
var TASK_GROUPS = [
  { key: 'phase', label: '当前阶段' },
  { key: 'daily', label: '每日固定' },
  { key: 'mine',  label: '我的计划' }
];

/* ---------- Day 20：数据源 -------------
 * 公网 https 页面 → 从云端拉真实数据
 * 本地打开（file:// / http://127.0.0.1）→ 继续用 localStorage
 *
 * 为什么用 location.protocol 判断：测试夹具里的 window.location 只有
 * pathname 和 search，没有 protocol，所以会自然落回本地分支 ——
 * Day 13 / Day 14 那套回归测试一行都不用改就能继续跑。
 * --------------------------------------- */
var USE_CLOUD = window.location.protocol === 'https:';

// 跨域是怎么过的：环境的「安全域名」白名单里已经有静态托管的公网域名，
// 网关按白名单回显 Access-Control-Allow-Origin，所以这个跨 HTTPS 域名的请求是被许可的。
// 白名单之外的来源拿不到任何 ACAO 头，会被浏览器直接拦掉 —— 这是网关层规则，
// 前端代码改不了，只能在 CloudBase 控制台加安全域名。
var API_HABITS =
  'https://the-old-d7gopkcrpbbb52f3b-1499234669.ap-shanghai.app.tcloudbase.com/api/habits';

/* ---------- 状态 ---------- */

var state = {
  habits: [],   // [{ id, name, createdAt, records: ['YYYY-MM-DD', ...] }]
  todos: [],    // Day 29：[{ id, text, dueDate, done, createdAt, completedAt }]
  dailyLog: {}, // Day 30：{ words: ['2026-10-31', ...], 'course-c1-main': [...], ... }
  plan: null,   // v1.5.0：{ version, phases: [], tasks: [], cetExam: {} } 计划全量数据
  editing: false,      // 清单/阶段管理面板是否展开
  filter: ''    // 筛选只作用于显示，不持久化（SKILL.md 规则 1）
};

/* ---------- DOM 引用 ---------- */

var dateEl = document.getElementById('today-date');
var formEl = document.getElementById('add-form');
var inputEl = document.getElementById('habit-input');
var hintEl = document.getElementById('hint');
var listEl = document.getElementById('habit-list');
var emptyEl = document.getElementById('empty-state');
var noResultEl = document.getElementById('no-result');
var filterInputEl = document.getElementById('filter-input');

// Day 13：视图切换 + 状态切换
var tabsEl = document.getElementById('view-tabs');
var viewListEl = document.getElementById('view-list');
var viewDetailEl = document.getElementById('view-detail');
var viewStatsEl = document.getElementById('view-stats');
var detailContentEl = document.getElementById('detail-content');
var crumbBackEl = document.getElementById('crumb-back');
var crumbCurrentEl = document.getElementById('crumb-current');
var stateLoadingEl = document.getElementById('state-loading');
var stateErrorEl = document.getElementById('state-error');
var errorMsgEl = document.getElementById('error-message');
var errorRetryEl = document.getElementById('error-retry');
var statsListEl = document.getElementById('stats-list');
var statsEmptyEl = document.getElementById('stats-empty');

// v1.6.0：统计页的今日清单部分
var dailyStatsEl = document.getElementById('daily-stats');
var dailyStatsSummaryEl = document.getElementById('daily-stats-summary');
var weekGridEl = document.getElementById('week-grid');
var dailyStatsListEl = document.getElementById('daily-stats-list');

// Day 28 余力加练：数据导出按钮（测试夹具没有这个节点，用判空保护）
var exportBtnEl = document.getElementById('export-btn');

// Day 29：待办相关节点。测试夹具的 getElementById 总是返回一个空元素，
// 所以这里再加一层判空是为了防真浏览器里节点被删/改名的极端情况。
var todoFormEl = document.getElementById('todo-form');
var todoInputEl = document.getElementById('todo-input');
var todoDateEl = document.getElementById('todo-date');
var todoListEl = document.getElementById('todo-list');
var todoEmptyEl = document.getElementById('todo-empty');
var todoAlertEl = document.getElementById('todo-alert');
var todoSummaryEl = document.getElementById('todo-summary');
var todoStatsEl = document.getElementById('todo-stats');
var todoStatsListEl = document.getElementById('todo-stats-list');
var todoAlertTimer = null;

// Day 30 / v1.5.0：学习计划看板。同样判空——测试夹具里没有这些节点，
// 计划区坏了也不能让习惯/待办跟着崩。
var planNowEl = document.getElementById('plan-now');
var dailyListEl = document.getElementById('daily-list');
var dailyCountEl = document.getElementById('daily-count');
var planAddFormEl = document.getElementById('plan-add-form');
var planAddInputEl = document.getElementById('plan-add-input');
var planAddGroupEl = document.getElementById('plan-add-group');
var phaseListEl = document.getElementById('phase-list');
var cetListEl = document.getElementById('cet-list');

// v1.5.0：管理面板（清单项 / 阶段都能在页面上改，不用改代码）
var taskEditBtnEl = document.getElementById('plan-edit-btn');
var taskEditorEl = document.getElementById('task-editor');
var taskEditorListEl = document.getElementById('task-editor-list');
var phaseEditBtnEl = document.getElementById('phase-edit-btn');
var phaseEditorEl = document.getElementById('phase-editor');
var phaseEditorListEl = document.getElementById('phase-editor-list');
var phaseAddCourseEl = document.getElementById('phase-add-course');
var phaseAddCetEl = document.getElementById('phase-add-cet');
var cetExamNameEl = document.getElementById('cet-exam-name');
var cetExamDateEl = document.getElementById('cet-exam-date');
var planResetEl = document.getElementById('plan-reset');

// 当前视图与列表状态（仅内存，不持久化——刷新就回到默认）
var currentView = 'list';      // list | detail | stats
var listState = 'normal';      // normal | loading | empty | error
// Day 20：error 卡片上那句话现在有两种来源（本地读取失败 / 云端读取失败），
// 所以抽成变量，由触发失败的一方写入
var listErrorMessage = '本地数据读取失败，请检查浏览器存储权限或重试';
// Day 24：本地数据是否已损坏（读都读不出来）。损坏时光点重试救不回来，
// 坏数据还在 localStorage 里，每次 load() 都会再抛一次 —— 需要一条清空重来的路。
var hasCorruptData = false;
var currentHabitId = null;     // detail 视图用
// Day 14 修复：应用内有没有可返回的页面。
// 深链直达（?view=detail 直接打开）时为 false，返回按钮不能走 history.back()，否则会退出应用。
var hasInAppHistory = false;

/* ---------- 日期工具 ---------- */

/**
 * 把 Date 转成本地时区的 'YYYY-MM-DD'。
 * 不能用 toISOString()——那是 UTC，会导致晚上打卡算到第二天。
 */
function toDateStr(date) {
  var y = date.getFullYear();
  var m = String(date.getMonth() + 1).padStart(2, '0');
  var d = String(date.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + d;
}

function todayStr() {
  return toDateStr(new Date());
}

/* ---------- Day 20：云端读取 ---------- */

/**
 * 从 habits 接口拉习惯列表。
 * 成功 → resolve 习惯数组（接口已经返回 camelCase，前端直接用）
 * 失败 → reject 一个带中文说明的 Error，交给 list 的 error 状态展示
 *
 * 这里刻意不 catch：错误统一汇总到调用处，避免同一件事在两处处理。
 */
function fetchHabits() {
  return fetch(API_HABITS).then(function (res) {
    if (!res.ok) throw new Error('接口返回 HTTP ' + res.status);
    return res.json();
  }).then(function (json) {
    if (!json || json.ok !== true || !json.data) {
      throw new Error((json && json.error && json.error.message) || '返回数据格式不正确');
    }
    return json.data;
  });
}

/* ---------- 持久化（F5） ---------- */

// Day 24 余力：写盘这一层之前也没人接异常 —— 和主任务那个 Bug 是同一个疏漏。
//
// localStorage 写被拒其实很常见：Safari 隐私模式直接禁用 Storage、配额写满、
// 站点策略黑名单 —— 抛的都是 setItem 这一句的 DOMException。
// 而 addHabit / toggleHabit / deleteHabit 三个调用点全是「save(); render();」连写，
// save 一抛，render() 就不执行了：
//   用户点了「添加」→ 界面纹丝不动 → 输入框的字还留着 → 连句提示都没有。
//   他会以为没点上，再点一次 —— 第一条其实已经进了内存 state.habits，
//   于是越点越多，刷新之后一条都不剩。
//
// 失败状态刻意不塞进 addHabit / toggleHabit 的返回值：
// 那两个返回对象是 Day 11 回归测试的断言目标，加字段会连带让旧断言失效。
// 改用模块级标记传递，由调用方自己决定怎么提示。
var storageWritable = true;

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ habits: state.habits }));
    storageWritable = true;
    return true;
  } catch (err) {
    // 原文只进控制台，界面上给人话
    console.error('写入本地数据失败：', err);
    storageWritable = false;
    return false;
  }
}

function load() {
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    var parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.habits)) {
      state.habits = parsed.habits;
    }
  } catch (err) {
    // 数据损坏时不静默清空，先在控制台报出来，方便排查
    console.error('读取本地数据失败，已忽略：', err);
    throw err;                          // Day 13：让上层决定显示 error 状态
  }
}

/* ---------- streak 计算（F3） ---------- */

/**
 * 规则（PRD F3）：
 * - 按自然日；从今天往前数连续天数
 * - 今天还没勾，就从昨天往前数（不归零，只是不给今天的份）
 * - 中间断一天，从断点重新计数
 * records 用日期字符串数组，天然去重（TECH_DESIGN.md 第 3 节）
 */
function calcStreak(records) {
  if (!records || records.length === 0) return 0;

  var set = {};
  for (var i = 0; i < records.length; i++) {
    set[records[i]] = true;
  }

  var cursor = new Date();
  // 今天没完成 → 从昨天开始数（保留"昨天的战绩"）
  if (!set[toDateStr(cursor)]) {
    cursor.setDate(cursor.getDate() - 1);
  }

  var streak = 0;
  while (set[toDateStr(cursor)]) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/* ---------- 操作：增 / 改 / 删 ---------- */

function addHabit(name) {
  var trimmed = name.trim();

  if (trimmed === '') {
    return { ok: false };                     // A2：空输入无反应、无报错
  }
  if (state.habits.length >= MAX_HABITS) {
    return { ok: false, message: '最多 ' + MAX_HABITS + ' 个，先删一个吧' };
  }

  state.habits.unshift({
    id: 'h_' + Date.now() + Math.random().toString(36).slice(2, 6),  // 随机尾巴防同毫秒 id 撞车
    name: trimmed.slice(0, MAX_NAME_LEN),
    createdAt: todayStr(),
    records: []
  });

  save();
  render();
  // 写失败不回滚：数据已经在内存里了，先让人看得见，再把风险说清楚
  if (!storageWritable) showHint('已添加，但没能保存到本地（刷新会丢失）');
  return { ok: true };
}

function toggleHabit(id) {
  var today = todayStr();
  var result = null;

  for (var i = 0; i < state.habits.length; i++) {
    var habit = state.habits[i];
    if (habit.id !== id) continue;

    var idx = habit.records.indexOf(today);
    var nowChecked = idx === -1;
    if (nowChecked) {
      habit.records.push(today);        // 勾上
    } else {
      habit.records.splice(idx, 1);     // 撤销
    }
    // Day 11：把操作结果带出去，让界面能给出「生效了」的反馈
    result = { checked: nowChecked, streak: calcStreak(habit.records) };
    break;
  }

  save();
  render();
  return result;
}

/**
 * Day 11：统一的打卡反馈
 * - 勾上 → hint 提示「已打卡 · 连续 N 天」+ streak 徽章脉冲一次
 * - 取消 → hint 提示「已取消今日打卡」
 * 反馈发生在 render() 之后，所以直接查新 DOM 里的徽章。
 */
function handleToggle(id) {
  var result = toggleHabit(id);
  if (!result) return result;

  if (result.checked) {
    showHint(storageWritable
      ? '已打卡 · 连续 ' + result.streak + ' 天'
      : '打卡已生效，但没能保存到本地（刷新会丢失）');
    var li = listEl.querySelector('[data-id="' + id + '"]');
    if (li) {
      var badge = li.querySelector('.habit-streak');
      if (badge) badge.classList.add('is-pulse');
    }
  } else {
    showHint(storageWritable
      ? '已取消今日打卡'
      : '已取消，但没能保存到本地（刷新会丢失）');
  }
  return result;
}

function deleteHabit(id) {
  state.habits = state.habits.filter(function (habit) {
    return habit.id !== id;
  });
  save();
  render();
  if (!storageWritable) showHint('已删除，但没能保存到本地（刷新会恢复）');
}

/* ---------- Day 29：今日待办 ---------- */

/**
 * 读待办。失败只在控制台报，不向上抛 ——
 * 待办是附加数据源，坏了不能让习惯列表跟着进 error 状态。
 */
function loadTodos() {
  try {
    var raw = localStorage.getItem(TODO_KEY);
    if (!raw) return;
    var parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.todos)) {
      state.todos = parsed.todos;
    }
  } catch (err) {
    console.error('读取待办失败，已忽略：', err);
  }
}

function saveTodos() {
  try {
    localStorage.setItem(TODO_KEY, JSON.stringify({ todos: state.todos }));
    return true;
  } catch (err) {
    console.error('写入待办失败：', err);
    return false;
  }
}

/**
 * 新增待办。
 * dueDate 必填、默认今天（TECH_DESIGN.md 3.2）：默认今天让「逾期」自然产生 ——
 * 昨天没做完的，今天打开就是逾期，不然逾期标红永远没机会出现。
 */
function addTodo(text, dueDate) {
  var trimmed = String(text == null ? '' : text).trim();
  if (trimmed === '') return { ok: false };

  var due = dueDate || todayStr();
  state.todos.unshift({
    id: 't_' + Date.now() + Math.random().toString(36).slice(2, 6),
    text: trimmed.slice(0, MAX_TODO_TEXT),
    dueDate: due,
    done: false,
    createdAt: todayStr(),
    completedAt: null
  });

  saveTodos();
  renderTodos();
  return { ok: true };
}

/**
 * 勾选 / 取消。
 * completedAt 记完成当天：需求第 4 条「哪天清了几项」全靠它按日期推导，
 * 不再单独维护一份完成日志。
 */
function toggleTodo(id) {
  var today = todayStr();
  for (var i = 0; i < state.todos.length; i++) {
    var t = state.todos[i];
    if (t.id !== id) continue;
    t.done = !t.done;
    t.completedAt = t.done ? today : null;
    saveTodos();
    renderTodos();
    return { done: t.done };
  }
  return null;
}

function deleteTodo(id) {
  state.todos = state.todos.filter(function (t) {
    return t.id !== id;
  });
  saveTodos();
  renderTodos();
}

/**
 * 排序（只在渲染时算，不落盘）：
 *   1. 未完成在前
 *   2. 未完成内部：dueDate <= 今天（今日 + 逾期）置顶
 *   3. 同组按 dueDate 升序，再按创建日期
 */
function sortedTodos() {
  var today = todayStr();
  return state.todos.slice().sort(function (a, b) {
    if (!!a.done !== !!b.done) return a.done ? 1 : -1;

    var aDue = a.dueDate <= today;
    var bDue = b.dueDate <= today;
    if (aDue !== bDue) return aDue ? -1 : 1;

    if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
    return (a.createdAt || '') < (b.createdAt || '') ? -1 : 1;
  });
}

/** N 的口径：未完成 且 dueDate <= 今天（今日到期 + 逾期）。 */
function todayTodoCount() {
  var today = todayStr();
  var n = 0;
  for (var i = 0; i < state.todos.length; i++) {
    var t = state.todos[i];
    if (!t.done && t.dueDate <= today) n++;
  }
  return n;
}

/** 把 'YYYY-MM-DD' 变成人话（只用于展示）。 */
function humanDue(dueDate, today) {
  var d1 = new Date(dueDate + 'T00:00:00');
  var d2 = new Date(today + 'T00:00:00');
  var diff = Math.round((d1 - d2) / 86400000);
  if (diff === 0) return '今天';
  if (diff === -1) return '昨天';
  if (diff === 1) return '明天';
  if (diff < 0) return Math.abs(diff) + ' 天前';
  return diff + ' 天后';
}

function buildTodoItem(todo, today) {
  var isDone = !!todo.done;
  var isOverdue = !isDone && todo.dueDate < today;
  var isToday = !isDone && todo.dueDate === today;

  var li = document.createElement('li');
  li.className = 'todo-item' + (isDone ? ' is-done' : '') + (isOverdue ? ' is-overdue' : '');
  li.dataset.id = todo.id;

  var check = document.createElement('input');
  check.type = 'checkbox';
  check.className = 'todo-check';
  check.checked = isDone;
  check.setAttribute('aria-label', '完成待办「' + todo.text + '」');

  var text = document.createElement('span');
  text.className = 'todo-text';
  text.textContent = todo.text;

  var due = document.createElement('span');
  due.className = 'todo-due' + (isToday ? ' is-today' : '');
  if (isDone) {
    due.textContent = '已完成';
  } else if (isOverdue) {
    due.textContent = '逾期 ' + humanDue(todo.dueDate, today);
  } else {
    due.textContent = humanDue(todo.dueDate, today);
  }

  var del = document.createElement('button');
  del.type = 'button';
  del.className = 'todo-delete';
  del.textContent = '×';
  del.title = '删除';
  del.setAttribute('aria-label', '删除待办「' + todo.text + '」');

  li.appendChild(check);
  li.appendChild(text);
  li.appendChild(due);
  li.appendChild(del);
  return li;
}

function renderTodos() {
  if (!todoListEl) return;

  var today = todayStr();
  var list = sortedTodos();
  todoListEl.textContent = '';
  for (var i = 0; i < list.length; i++) {
    todoListEl.appendChild(buildTodoItem(list[i], today));
  }

  if (todoEmptyEl) todoEmptyEl.hidden = state.todos.length > 0;

  // 今日完成数（需求第 4 条的即时反馈；历史留痕在统计视图）
  if (todoSummaryEl) {
    var doneToday = 0;
    for (var d = 0; d < state.todos.length; d++) {
      if (state.todos[d].completedAt === today) doneToday++;
    }
    todoSummaryEl.hidden = doneToday === 0;
    todoSummaryEl.textContent = doneToday > 0 ? '今天已完成 ' + doneToday + ' 项待办' : '';
  }

  renderTodoAlert();
}

/**
 * 顶部提示条（需求第 3 条）：
 *   N>0 → 「今天还有 N 项待办」
 *   N=0 且今天确实有过待办 → 「今天的待办已清空 ✓」，3 秒后淡出
 *   没有任何今日待办 → 不出现
 * 不弹窗、不骚扰。
 */
function renderTodoAlert() {
  if (!todoAlertEl) return;

  var n = todayTodoCount();
  if (n > 0) {
    if (todoAlertTimer) { clearTimeout(todoAlertTimer); todoAlertTimer = null; }
    todoAlertEl.hidden = false;
    todoAlertEl.className = 'todo-alert';
    todoAlertEl.textContent = '今天还有 ' + n + ' 项待办';
    return;
  }

  var today = todayStr();
  var hadToday = false;
  for (var i = 0; i < state.todos.length; i++) {
    if (state.todos[i].dueDate <= today) { hadToday = true; break; }
  }

  if (hadToday) {
    todoAlertEl.hidden = false;
    todoAlertEl.className = 'todo-alert is-clear';
    todoAlertEl.textContent = '今天的待办已清空 ✓';
    if (todoAlertTimer) clearTimeout(todoAlertTimer);
    todoAlertTimer = setTimeout(function () {
      if (todoAlertEl) todoAlertEl.hidden = true;
    }, 3000);
  } else {
    if (todoAlertTimer) { clearTimeout(todoAlertTimer); todoAlertTimer = null; }
    todoAlertEl.hidden = true;
  }
}

/**
 * 统计视图：最近 7 天每天完成了几项待办（需求第 4 条的留痕展示）。
 * 数据全部从 completedAt 推导，没有额外的日志结构。
 */
function renderTodoStats() {
  if (!todoStatsEl || !todoStatsListEl) return;

  var counts = {};
  for (var i = 0; i < state.todos.length; i++) {
    var c = state.todos[i].completedAt;
    if (c) counts[c] = (counts[c] || 0) + 1;
  }

  var days = [];
  var cursor = new Date();
  for (var d = 0; d < 7; d++) {
    days.push(toDateStr(cursor));
    cursor.setDate(cursor.getDate() - 1);
  }

  todoStatsListEl.textContent = '';
  var any = false;
  for (var k = 0; k < days.length; k++) {
    var n = counts[days[k]] || 0;
    if (n > 0) any = true;
    var row = document.createElement('li');
    row.className = 'todo-stats-row';
    row.textContent = days[k] + '　' + (n > 0 ? n + ' 项' : '—');
    todoStatsListEl.appendChild(row);
  }

  todoStatsEl.hidden = !any;
}

/* ============================================================
   v1.6.0：统计页的「今日清单」部分
   ------------------------------------------------------------
   数据全部从 daily-log（key = 清单项 id）推导，不新增任何存储：
     每日条数 = 那天有几个 key 勾过
     连续天数 = dailyStreak(key)，今天没勾就是 0
     累计次数 = 该 key 的日期数组长度
   只统计「当前清单里还在的项」：删掉的项记录仍留在 localStorage，
   加回来能接上，但不占统计面板（否则删了还赖在榜上更奇怪）。
   ============================================================ */

var WEEK_LABEL = ['日', '一', '二', '三', '四', '五', '六'];

/** 只认形如 2026-10-31 且月份/日期在范围内 —— '2026-13-99' 这种也得挡掉 */
function isDayStr(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var p = s.split('-');
  var m = Number(p[1]);
  var d = Number(p[2]);
  return m >= 1 && m <= 12 && d >= 1 && d <= 31;
}

/** 'YYYY-MM-DD' → 星期几的文字（'周日'） */
function weekdayText(dateStr) {
  var p = dateStr.split('-');
  var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  return '周' + WEEK_LABEL[d.getDay()];
}

/** 最近 7 天，从 6 天前到今天（左旧右新） */
function lastWeekDays() {
  var out = [];
  var d = new Date();
  d.setDate(d.getDate() - 6);
  for (var i = 0; i < 7; i++) {
    out.push(toDateStr(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

function renderDailyStats() {
  if (!dailyStatsEl) return;

  var today = todayStr();
  var tasks = (state.plan && state.plan.tasks) || [];

  var dayCount = {};   // 'YYYY-MM-DD' → 那天勾了几项
  var items = [];
  var doneToday = 0;
  var i, j, k;

  for (i = 0; i < tasks.length; i++) {
    var t = tasks[i];
    var rec = state.dailyLog ? state.dailyLog[t.id] : null;
    var seen = {};
    var days = [];

    if (Array.isArray(rec)) {
      for (j = 0; j < rec.length; j++) {
        var ds = rec[j];
        // 脏数据（null / 不是日期 / 13 月 99 日）直接跳过，别让一条坏记录毁掉整页
        if (!isDayStr(ds)) continue;
        if (seen[ds]) continue;
        seen[ds] = true;
        days.push(ds);
        dayCount[ds] = (dayCount[ds] || 0) + 1;
      }
    }

    if (seen[today]) doneToday++;
    items.push({
      name: t.name,
      streak: dailyStreak(t.id),
      total: days.length
    });
  }

  // 一条记录都没有 → 这块不出现，别在统计页摆一排 0
  var hasAny = false;
  for (i = 0; i < items.length; i++) {
    if (items[i].total > 0) { hasAny = true; break; }
  }
  dailyStatsEl.hidden = !hasAny;

  if (!hasAny) {
    if (weekGridEl) weekGridEl.textContent = '';
    if (dailyStatsListEl) dailyStatsListEl.textContent = '';
    return;
  }

  var cells = lastWeekDays();
  var weekDays = 0;
  for (k = 0; k < cells.length; k++) {
    if (dayCount[cells[k]]) weekDays++;
  }

  var maxStreak = 0;
  for (i = 0; i < items.length; i++) {
    if (items[i].streak > maxStreak) maxStreak = items[i].streak;
  }

  // 摘要行：今天 x/y · 这 7 天有 N 天打卡 · 最长连续 M 天
  if (dailyStatsSummaryEl) {
    dailyStatsSummaryEl.textContent = '今天 ' + doneToday + '/' + tasks.length +
      ' · 这 7 天有 ' + weekDays + ' 天打卡' +
      (maxStreak > 0 ? ' · 最长连续 ' + maxStreak + ' 天' : '');
  }

  // 7 格热力条
  if (weekGridEl) {
    weekGridEl.textContent = '';
    for (k = 0; k < cells.length; k++) {
      var day = cells[k];
      var n = dayCount[day] || 0;
      var lv = n === 0 ? 0 : (n >= 4 ? 4 : n >= 3 ? 3 : n >= 2 ? 2 : 1);

      var cell = document.createElement('div');
      cell.className = 'week-cell' + (lv ? ' is-lv' + lv : '') + (day === today ? ' is-today' : '');
      cell.setAttribute('role', 'listitem');
      cell.setAttribute('title', shortDate(day) + ' ' + weekdayText(day) + '：' + (n ? n + ' 项' : '没打卡'));

      var lbl = document.createElement('span');
      lbl.className = 'week-day';
      lbl.textContent = day === today ? '今天' : weekdayText(day);

      var num = document.createElement('span');
      num.className = 'week-num';
      num.textContent = n ? String(n) : '·';

      cell.appendChild(lbl);
      cell.appendChild(num);
      weekGridEl.appendChild(cell);
    }
  }

  // 每项：连续 N 天 · 共 M 次（连续长的排前面）
  if (dailyStatsListEl) {
    var ranked = items.filter(function (x) { return x.total > 0; });
    ranked.sort(function (a, b) {
      return (b.streak - a.streak) || (b.total - a.total);
    });

    dailyStatsListEl.textContent = '';
    for (i = 0; i < ranked.length; i++) {
      var row = document.createElement('li');
      row.className = 'daily-stats-row';

      var nm = document.createElement('span');
      nm.className = 'daily-stats-name';
      nm.textContent = ranked[i].name;
      nm.title = ranked[i].name;

      var mt = document.createElement('span');
      mt.className = 'daily-stats-meta';
      if (ranked[i].streak > 1) {
        var st = document.createElement('span');
        st.className = 'daily-stats-streak';
        st.textContent = '连续 ' + ranked[i].streak + ' 天';
        mt.appendChild(st);
        var sep = document.createElement('span');
        sep.textContent = ' · ';
        mt.appendChild(sep);
      }
      var cnt = document.createElement('span');
      cnt.textContent = '共 ' + ranked[i].total + ' 次';
      mt.appendChild(cnt);

      row.appendChild(nm);
      row.appendChild(mt);
      dailyStatsListEl.appendChild(row);
    }
  }
}

/* ============================================================
   v1.5.0：学习计划
   ------------------------------------------------------------
   设计原则（v1.4.0 之前是反例）：
   计划不是「程序员写死的配置」，是用户自己的数据。所以 phases / tasks
   全部存在 localStorage（key = plan-data），页面上能增删改，改坏了能恢复默认。
   plan.js 只在两种时候起作用：第一次打开、点「恢复默认计划」。

   打卡 key = task.id。改名字、换分组都不会丢历史记录。
   ============================================================ */

/**
 * 两个 'YYYY-MM-DD' 相差多少天（to - from）。
 * 只有算倒计时才转 Date —— 其余比较一律用字符串字典序，省掉时区的坑。
 */
function daysBetween(fromStr, toStr) {
  var a = fromStr.split('-');
  var b = toStr.split('-');
  var da = new Date(Number(a[0]), Number(a[1]) - 1, Number(a[2]));
  var db = new Date(Number(b[0]), Number(b[1]) - 1, Number(b[2]));
  return Math.round((db.getTime() - da.getTime()) / 86400000);
}

/** '2026-11-11' → '11/11'，卡片上地方小 */
function shortDate(str) {
  if (!str) return '';
  var p = str.split('-');
  return Number(p[1]) + '/' + Number(p[2]);
}

/* ---------- 打卡记录（key = task.id）---------- */

function loadDailyLog() {
  state.dailyLog = {};
  try {
    var raw = localStorage.getItem(DAILY_KEY);
    if (!raw) return;
    var parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      state.dailyLog = parsed;
    }
  } catch (err) {
    // 和 loadTodos 一样：坏了不能拖垮主页面
    console.error('打卡记录读取失败，按空处理：', err);
  }
}

function saveDailyLog() {
  try {
    localStorage.setItem(DAILY_KEY, JSON.stringify(state.dailyLog));
    return true;
  } catch (err) {
    console.error('打卡记录写入失败：', err);
    return false;
  }
}

function isDailyDone(key, day) {
  var rec = state.dailyLog[key];
  return Array.isArray(rec) && rec.indexOf(day) !== -1;
}

/** 从今天往前数连续有记录的天数（今天没打就是 0） */
function dailyStreak(key) {
  var rec = state.dailyLog[key];
  if (!Array.isArray(rec) || rec.length === 0) return 0;

  var set = {};
  for (var i = 0; i < rec.length; i++) set[rec[i]] = true;

  var streak = 0;
  var d = new Date();
  for (var n = 0; n < 366; n++) {
    if (!set[toDateStr(d)]) break;
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

function toggleDaily(key) {
  if (!findTask(key)) return;

  var day = todayStr();
  var rec = state.dailyLog[key];
  if (!Array.isArray(rec)) rec = state.dailyLog[key] = [];

  var i = rec.indexOf(day);
  if (i === -1) rec.push(day);
  else rec.splice(i, 1);

  if (!saveDailyLog()) showHint('已勾选，但没能保存到本地（刷新会恢复）');
  renderDailyList();
}

/* ---------- 数据层 ---------- */

function clonePlan(src) {
  return JSON.parse(JSON.stringify(src));
}

/** 默认模板 → 可用的 plan 对象（深拷贝，改它不会污染 window.DEFAULT_PLAN） */
function blankPlan() {
  var seed = clonePlan(window.DEFAULT_PLAN || { phases: [], tasks: [] });
  if (!Array.isArray(seed.phases)) seed.phases = [];
  if (!Array.isArray(seed.tasks)) seed.tasks = [];
  seed.version = 3;
  seed.bound = { course: '', cet: '' };
  return seed;
}

/**
 * 读出来的东西一律先过一遍：结构不对的条目丢掉，不让一条脏数据搞崩整个看板。
 * 宁可少一条，不能整块白屏。
 */
function sanitizePlan(raw) {
  if (!raw || typeof raw !== 'object') return null;

  var out = {
    // version 保留原值：低于 3 的还要走一次日期校准（migratePhaseDates）
    version: typeof raw.version === 'number' ? raw.version : 2,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    phases: [],
    tasks: [],
    cetExam: {
      name: raw.cetExam && typeof raw.cetExam.name === 'string' ? raw.cetExam.name : '六级考试',
      date: raw.cetExam && typeof raw.cetExam.date === 'string' ? raw.cetExam.date : ''
    },
    bound: {
      course: raw.bound && typeof raw.bound.course === 'string' ? raw.bound.course : '',
      cet: raw.bound && typeof raw.bound.cet === 'string' ? raw.bound.cet : ''
    }
  };

  var i;
  if (Array.isArray(raw.phases)) {
    for (i = 0; i < raw.phases.length && out.phases.length < MAX_PHASES; i++) {
      var p = raw.phases[i];
      if (!p || typeof p.id !== 'string' || !p.id) continue;
      out.phases.push({
        id: p.id,
        track: p.track === 'cet' ? 'cet' : 'course',
        name: typeof p.name === 'string' ? p.name : '',
        start: typeof p.start === 'string' ? p.start : '',
        end: typeof p.end === 'string' ? p.end : '',
        main: typeof p.main === 'string' ? p.main : '',
        secondary: typeof p.secondary === 'string' ? p.secondary : '',
        examName: typeof p.examName === 'string' ? p.examName : '',
        examDate: typeof p.examDate === 'string' ? p.examDate : ''
      });
    }
  }

  if (Array.isArray(raw.tasks)) {
    for (i = 0; i < raw.tasks.length && out.tasks.length < MAX_TASKS; i++) {
      var t = raw.tasks[i];
      if (!t || typeof t.id !== 'string' || !t.id) continue;
      if (typeof t.name !== 'string' || !t.name) continue;
      out.tasks.push({
        id: t.id,
        name: t.name,
        group: t.group === 'phase' || t.group === 'daily' ? t.group : 'mine'
      });
    }
  }

  return out;
}

/**
 * v1.6.1：出厂模板的日期整体往后挪了一次
 *   - 课内阶段一：10/31 → 11/01 开始
 *   - 六级三段：10/31 起 → 11/02（周一）起，每段按周对齐
 *
 * 老用户浏览器里已经有一份 plan-data，光改 plan.js 是不会生效的。
 * 所以这里做一次校准，但**只动跟旧出厂值一模一样的阶段** —— 用户自己改过的日期一律不碰。
 */
var LEGACY_PHASE_DATES = {
  c1: ['2026-10-31', '2026-11-11'],
  c2: ['2026-11-12', '2026-11-18'],
  c3: ['2026-11-19', '2026-11-21'],
  '0': ['2026-10-31', '2026-11-06'],
  '1': ['2026-11-07', '2026-11-20'],
  '2': ['2026-11-21', '2026-12-12']
};

function migratePhaseDates(plan) {
  if (!plan || !Array.isArray(plan.phases)) return false;
  if (typeof plan.version === 'number' && plan.version >= 3) return false;

  var tpl = window.DEFAULT_PLAN;
  if (!tpl || !Array.isArray(tpl.phases)) { plan.version = 3; return false; }

  var fresh = {};
  var i;
  for (i = 0; i < tpl.phases.length; i++) fresh[tpl.phases[i].id] = tpl.phases[i];

  var changed = false;
  for (i = 0; i < plan.phases.length; i++) {
    var p = plan.phases[i];
    var old = LEGACY_PHASE_DATES[p.id];
    var now = fresh[p.id];
    if (!old || !now) continue;
    // 跟旧出厂值不一样 = 用户自己调过，跳过
    if (p.start !== old[0] || p.end !== old[1]) continue;
    if (p.start === now.start && p.end === now.end) continue;

    p.start = now.start;
    p.end = now.end;
    changed = true;
  }

  plan.version = 3;
  return changed;
}

function loadPlan() {
  var loaded = null;
  try {
    var raw = localStorage.getItem(PLAN_KEY);
    if (raw) loaded = sanitizePlan(JSON.parse(raw));
  } catch (err) {
    console.error('计划数据读取失败，回退到默认模板：', err);
  }

  if (loaded) {
    state.plan = loaded;
    // 日期校准（v1.6.1）：改过才落盘，没改就不多写一次
    if (migratePhaseDates(state.plan)) savePlan();
    return;
  }

  state.plan = blankPlan();
  migrateOldCustom(state.plan);
  savePlan();
}

/**
 * v1.4.0 的 custom-plan 搬进 tasks。
 * id 直接用老的打卡 key（custom-<老id>），所以那几天的记录一条都不丢。
 */
function migrateOldCustom(plan) {
  var raw = null;
  try {
    raw = localStorage.getItem(OLD_CUSTOM_KEY);
  } catch (err) {
    return;
  }
  if (!raw) return;

  try {
    var arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return;
    for (var i = 0; i < arr.length; i++) {
      var it = arr[i];
      // id 必须校验：没有 id 会拼出 'custom-undefined' 这种垃圾 key
      if (!it || typeof it.id !== 'string' || !it.id) continue;
      if (typeof it.name !== 'string' || !it.name) continue;
      if (plan.tasks.length >= MAX_TASKS) break;
      plan.tasks.push({
        id: 'custom-' + it.id,
        name: Array.from(it.name).slice(0, MAX_TITLE_LEN).join(''),
        group: 'mine'
      });
    }
  } catch (err) {
    console.error('旧自定义计划迁移失败（不影响新数据）：', err);
  }
}

function savePlan() {
  try {
    localStorage.setItem(PLAN_KEY, JSON.stringify(state.plan));
    return true;
  } catch (err) {
    console.error('计划数据写入失败：', err);
    return false;
  }
}

/** 恢复默认：清掉自己的改动，回到 plan.js 的出厂设置 */
function resetPlan() {
  state.plan = blankPlan();
  savePlan();
  syncPhaseTasks(todayStr());
  renderPlan();
  showHint('已恢复默认计划');
}

/* ---------- 查询 ---------- */

function planPhases(track) {
  var out = [];
  var list = (state.plan && state.plan.phases) || [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].track === track) out.push(list[i]);
  }
  return out;
}

function findPhase(id) {
  var list = (state.plan && state.plan.phases) || [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === id) return list[i];
  }
  return null;
}

function findTask(id) {
  var list = (state.plan && state.plan.tasks) || [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === id) return list[i];
  }
  return null;
}

function activePhase(today, track) {
  var list = planPhases(track);
  for (var i = 0; i < list.length; i++) {
    var p = list[i];
    if (p.start && p.end && today >= p.start && today <= p.end) return p;
  }
  return null;
}

/** active = 落在区间内；upcoming = 还没开始；done = 已过去 */
function phaseStatus(phase, today) {
  if (!phase.start || !phase.end) return 'upcoming';
  if (today < phase.start) return 'upcoming';
  if (today > phase.end) return 'done';
  return 'active';
}

/* ---------- 清单项增删改 ---------- */

function removeTaskById(id) {
  state.plan.tasks = state.plan.tasks.filter(function (t) {
    return t.id !== id;
  });
}

/** 阶段那段的主攻/次攻同步进清单。名字变了跟着改；手删了不复活 */
function syncOne(id, name, allowCreate) {
  var tasks = state.plan.tasks;
  var idx = -1;
  for (var i = 0; i < tasks.length; i++) {
    if (tasks[i].id === id) { idx = i; break; }
  }

  if (!name) {
    if (idx !== -1 && !allowCreate) tasks.splice(idx, 1);
    return;
  }
  if (idx !== -1) {
    tasks[idx].name = name;
    return;
  }
  if (!allowCreate) return;
  if (tasks.length >= MAX_TASKS) return;
  tasks.push({ id: id, name: name, group: 'phase' });
}

function dropPhaseTasks(phaseId, track) {
  if (!phaseId) return;
  if (track === 'cet') {
    removeTaskById('cet-' + phaseId);
  } else {
    removeTaskById('course-' + phaseId + '-main');
    removeTaskById('course-' + phaseId + '-sec');
  }
}

/**
 * 把「当前阶段」的主攻/次攻/六级重点同步进清单。
 * allowCreate 只在阶段真的换人时为 true —— 这样你自己删掉的项本阶段内不会复活，
 * 但阶段一换就会重新出现（那时候本来就该有一组新的）。
 */
function syncPhaseTasks(today) {
  var plan = state.plan;
  if (!plan) return;
  if (!plan.bound) plan.bound = { course: '', cet: '' };

  var course = activePhase(today, 'course');
  if (course) {
    var courseChanged = course.id !== plan.bound.course;
    if (courseChanged) dropPhaseTasks(plan.bound.course, 'course');
    plan.bound.course = course.id;
    syncOne('course-' + course.id + '-main', course.main, courseChanged);
    syncOne('course-' + course.id + '-sec', course.secondary, courseChanged);
  }

  var cet = activePhase(today, 'cet');
  if (cet) {
    var cetChanged = cet.id !== plan.bound.cet;
    if (cetChanged) dropPhaseTasks(plan.bound.cet, 'cet');
    plan.bound.cet = cet.id;
    syncOne('cet-' + cet.id, cet.main ? '六级 · ' + cet.main : '', cetChanged);
  }

  savePlan();
}

function addTask(text, group) {
  var name = String(text == null ? '' : text).trim();
  var g = group === 'phase' || group === 'daily' ? group : 'mine';

  if (!name) return { ok: false, message: '写点什么再加（1–' + MAX_TITLE_LEN + ' 字）' };

  // 中文按 1 个字算：Array.from 走码点，emoji 不会被算成 2 个
  var len = Array.from(name).length;
  if (len > MAX_TITLE_LEN) {
    return { ok: false, message: '最多 ' + MAX_TITLE_LEN + ' 个字，现在 ' + len + ' 个' };
  }
  if (state.plan.tasks.length >= MAX_TASKS) {
    return { ok: false, message: '清单最多 ' + MAX_TASKS + ' 项，先删几条吧' };
  }
  for (var i = 0; i < state.plan.tasks.length; i++) {
    if (state.plan.tasks[i].name === name && state.plan.tasks[i].group === g) {
      return { ok: false, message: '这个组里已经有「' + name + '」了' };
    }
  }

  state.plan.tasks.push({
    // 随机尾巴防同毫秒撞车；不用下标——删中间一条后下标前移会串记录
    id: 'tk_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    name: name,
    group: g
  });
  savePlan();
  renderPlan();
  return { ok: true };
}

function renameTask(id, value) {
  var task = findTask(id);
  if (!task) return { ok: false, message: '这一项已经不在了' };

  var name = String(value == null ? '' : value).trim();
  if (!name) {
    renderPlan();
    return { ok: false, message: '名字不能为空' };
  }
  if (Array.from(name).length > MAX_TITLE_LEN) {
    renderPlan();
    return { ok: false, message: '最多 ' + MAX_TITLE_LEN + ' 个字' };
  }

  task.name = name;
  savePlan();
  renderPlan();
  return { ok: true };
}

function moveTask(id, group) {
  var task = findTask(id);
  if (!task) return;
  if (group !== 'phase' && group !== 'daily' && group !== 'mine') return;
  if (task.group === group) return;
  task.group = group;
  savePlan();
  renderPlan();
}

function removeTask(id) {
  var before = state.plan.tasks.length;
  removeTaskById(id);
  if (state.plan.tasks.length === before) return;

  savePlan();
  // daily-log 里这一项的历史留着：那天做过是事实，
  // 不因为今天不想看了就被抹掉（TECH_DESIGN.md 3.3）
  renderPlan();
}

/* ---------- 阶段增删改 ---------- */

function addPhase(track) {
  var t = track === 'cet' ? 'cet' : 'course';
  if (state.plan.phases.length >= MAX_PHASES) {
    showHint('最多 ' + MAX_PHASES + ' 个阶段');
    return null;
  }

  var today = todayStr();
  var phase = {
    id: 'ph_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    track: t,
    name: t === 'cet' ? '新的六级阶段' : '新的阶段',
    start: today,
    end: today,
    main: '',
    secondary: '',
    examName: '',
    examDate: ''
  };

  state.plan.phases.push(phase);
  savePlan();
  renderPlan();
  return phase;
}

function updatePhase(id, fieldName, value) {
  var p = findPhase(id);
  if (!p) return { ok: false, message: '这个阶段已经不在了' };

  var v = String(value == null ? '' : value);

  if (fieldName === 'name') {
    v = v.trim();
    if (!v) { showHint('阶段名不能空着'); renderPlan(); return { ok: false }; }
    if (Array.from(v).length > MAX_PHASE_NAME_LEN) {
      showHint('阶段名最多 ' + MAX_PHASE_NAME_LEN + ' 个字');
      renderPlan();
      return { ok: false };
    }
  }
  if (fieldName === 'track') {
    if (v !== 'course' && v !== 'cet') return { ok: false };
  }
  if (fieldName === 'start' || fieldName === 'end') {
    if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return { ok: false };
  }
  if (fieldName === 'examDate' && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return { ok: false };

  var allowed = ['name', 'track', 'start', 'end', 'main', 'secondary', 'examName', 'examDate'];
  if (allowed.indexOf(fieldName) === -1) return { ok: false };

  p[fieldName] = v;

  // 改日期/主攻后要重算清单里的阶段项：字段变了就允许重建
  if (p.track === 'course' && p.id === (state.plan.bound || {}).course) {
    state.plan.bound.course = '';   // 让 sync 视作「换了阶段」，把新名字写进去
  }
  savePlan();
  syncPhaseTasks(todayStr());
  renderPlan();
  return { ok: true };
}

function deletePhase(id) {
  var p = findPhase(id);
  if (!p) return;

  dropPhaseTasks(p.id, p.track);
  if (state.plan.bound && state.plan.bound[p.track === 'cet' ? 'cet' : 'course'] === id) {
    state.plan.bound[p.track === 'cet' ? 'cet' : 'course'] = '';
  }
  state.plan.phases = state.plan.phases.filter(function (x) {
    return x.id !== id;
  });

  savePlan();
  renderPlan();
}

function updateCetExam(fieldName, value) {
  if (!state.plan.cetExam) state.plan.cetExam = { name: '六级考试', date: '' };
  if (fieldName === 'date') {
    var v = String(value == null ? '' : value);
    if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
    state.plan.cetExam.date = v;
  } else if (fieldName === 'name') {
    state.plan.cetExam.name = String(value == null ? '' : value).trim();
  }
  savePlan();
  renderPlan();
}

/* ---------- 渲染：今日清单 ---------- */

function buildPlanGroups() {
  var groups = [];
  var tasks = (state.plan && state.plan.tasks) || [];

  for (var g = 0; g < TASK_GROUPS.length; g++) {
    var items = [];
    for (var i = 0; i < tasks.length; i++) {
      if (tasks[i].group !== TASK_GROUPS[g].key) continue;
      items.push({ key: tasks[i].id, name: tasks[i].name });
    }
    if (items.length) {
      groups.push({ key: TASK_GROUPS[g].key, label: TASK_GROUPS[g].label, items: items });
    }
  }

  return groups;
}

function buildDailyItem(item, today) {
  var checked = isDailyDone(item.key, today);

  var li = document.createElement('li');
  li.className = 'daily-item' + (checked ? ' is-done' : '');
  li.setAttribute('data-key', item.key);
  li.setAttribute('role', 'checkbox');
  li.setAttribute('tabindex', '0');
  li.setAttribute('aria-checked', checked ? 'true' : 'false');
  li.setAttribute('aria-label', (checked ? '取消' : '勾选') + '：' + item.name);

  var mark = document.createElement('span');
  mark.className = 'daily-mark';
  mark.textContent = checked ? '✓' : '';

  var name = document.createElement('span');
  name.className = 'daily-name';
  name.textContent = item.name;
  // 长名字靠 CSS 截断，hover 看全文
  name.title = item.name;

  var meta = document.createElement('span');
  meta.className = 'daily-streak';
  var s = dailyStreak(item.key);
  meta.textContent = s > 1 ? '连续 ' + s + ' 天' : '';

  li.appendChild(mark);
  li.appendChild(name);
  li.appendChild(meta);

  return li;
}

function renderDailyList() {
  if (!dailyListEl) return;

  var today = todayStr();
  var groups = buildPlanGroups();

  var done = 0;
  var total = 0;
  dailyListEl.textContent = '';

  for (var i = 0; i < groups.length; i++) {
    var box = document.createElement('div');
    box.className = 'daily-group';

    var label = document.createElement('p');
    label.className = 'daily-group-label';
    label.textContent = groups[i].label;
    box.appendChild(label);

    var ul = document.createElement('ul');
    ul.className = 'daily-list';

    for (var j = 0; j < groups[i].items.length; j++) {
      var item = groups[i].items[j];
      total++;
      if (isDailyDone(item.key, today)) done++;
      ul.appendChild(buildDailyItem(item, today));
    }

    box.appendChild(ul);
    dailyListEl.appendChild(box);
  }

  if (!groups.length) {
    var empty = document.createElement('p');
    empty.className = 'editor-empty';
    empty.textContent = '清单是空的，下面加一条';
    dailyListEl.appendChild(empty);
  }

  if (dailyCountEl) dailyCountEl.textContent = done + '/' + total;
}

/* ---------- 渲染：现在主攻 ---------- */

function renderPlanNow() {
  if (!planNowEl) return;
  planNowEl.textContent = '';
  if (!state.plan) return;

  var today = todayStr();
  var list = planPhases('course');
  var active = null;
  var next = null;

  for (var i = 0; i < list.length; i++) {
    var st = phaseStatus(list[i], today);
    if (st === 'active' && !active) active = list[i];
    if (st === 'upcoming' && !next) next = list[i];
  }

  var focus = active || next;

  if (focus) {
    var label = document.createElement('p');
    label.className = 'plan-now-label';
    label.textContent = active ? '现在主攻' : '下一阶段主攻';

    var main = document.createElement('p');
    main.className = 'plan-now-main';
    main.textContent = focus.main || focus.name || '（还没填主攻科目）';

    planNowEl.appendChild(label);
    planNowEl.appendChild(main);

    if (focus.secondary) {
      var sub = document.createElement('p');
      sub.className = 'plan-now-sub';
      sub.textContent = '次：' + focus.secondary;
      planNowEl.appendChild(sub);
    }

    if (focus.examName && focus.examDate) {
      var left = daysBetween(today, focus.examDate);
      var cd = document.createElement('p');
      cd.className = 'plan-countdown';

      if (left > 0) {
        // 不用 createTextNode：测试夹具没有它，用 span 承载纯文本更省事
        var prefix = document.createElement('span');
        prefix.textContent = '距「' + focus.examName + '」还有 ';
        var num = document.createElement('strong');
        num.textContent = String(left);
        var suffix = document.createElement('span');
        suffix.textContent = ' 天';
        cd.appendChild(prefix);
        cd.appendChild(num);
        cd.appendChild(suffix);
        if (left <= 3) cd.classList.add('is-urgent');
        else if (left <= 7) cd.classList.add('is-soon');
      } else if (left === 0) {
        cd.textContent = '今天就是「' + focus.examName + '」';
        cd.classList.add('is-urgent');
      } else {
        cd.textContent = '「' + focus.examName + '」已结束';
      }
      planNowEl.appendChild(cd);
    }
  } else {
    var none = document.createElement('p');
    none.className = 'plan-now-done';
    none.textContent = list.length ? '阶段都过完了，下一段还没排' : '还没排阶段计划，点下面「编辑」加一段';
    planNowEl.appendChild(none);
  }

  var cetExam = state.plan.cetExam;
  if (cetExam && cetExam.date) {
    var cetLeft = daysBetween(today, cetExam.date);
    if (cetLeft >= 0) {
      var cetStage = activePhase(today, 'cet');
      var line = document.createElement('p');
      line.className = 'plan-cet-now';
      line.textContent = (cetExam.name || '六级') +
        (cetStage ? ' · ' + cetStage.name + (cetStage.main ? '：' + cetStage.main : '') : '') +
        ' · 还有 ' + cetLeft + ' 天';
      planNowEl.appendChild(line);
    }
  }
}

/* ---------- 渲染：阶段计划 / 六级 ---------- */

function renderPhaseList() {
  if (!phaseListEl) return;
  phaseListEl.textContent = '';

  var today = todayStr();
  var list = planPhases('course');

  for (var i = 0; i < list.length; i++) {
    var p = list[i];
    var st = phaseStatus(p, today);

    var li = document.createElement('li');
    li.className = 'phase-item is-' + st;

    var head = document.createElement('div');
    head.className = 'phase-head';

    var name = document.createElement('span');
    name.className = 'phase-name';
    name.textContent = p.name || '（未命名阶段）';

    var badge = document.createElement('span');
    badge.className = 'phase-badge';
    badge.textContent = st === 'active' ? '进行中' : (st === 'done' ? '已结束' : '未开始');

    head.appendChild(name);
    head.appendChild(badge);

    var range = document.createElement('p');
    range.className = 'phase-range';
    if (p.start && p.end) {
      range.textContent = shortDate(p.start) + ' – ' + shortDate(p.end) +
        ' · 共 ' + (daysBetween(p.start, p.end) + 1) + ' 天';
    } else {
      range.textContent = '还没填日期';
    }

    var subj = document.createElement('p');
    subj.className = 'phase-subjects';
    subj.textContent = '主：' + (p.main || '—') + (p.secondary ? ' · 次：' + p.secondary : '');

    li.appendChild(head);
    li.appendChild(range);
    li.appendChild(subj);

    if (p.examName && p.examDate) {
      var exam = document.createElement('p');
      exam.className = 'phase-note';
      exam.textContent = p.examName + ' · ' + shortDate(p.examDate);
      li.appendChild(exam);
    }

    phaseListEl.appendChild(li);
  }

  if (!list.length) {
    var empty = document.createElement('li');
    empty.className = 'phase-item';
    empty.textContent = '还没有课内阶段，点下面「编辑阶段」加一段';
    phaseListEl.appendChild(empty);
  }
}

function renderCetList() {
  if (!cetListEl) return;
  cetListEl.textContent = '';

  var today = todayStr();
  var list = planPhases('cet');

  for (var i = 0; i < list.length; i++) {
    var s = list[i];
    var isActive = s.start && s.end && today >= s.start && today <= s.end;

    var li = document.createElement('li');
    li.className = 'cet-item' + (isActive ? ' is-active' : '');

    var label = document.createElement('span');
    label.className = 'cet-label';
    label.textContent = s.name || '（未命名）';

    var focus = document.createElement('span');
    focus.className = 'cet-focus';
    focus.textContent = s.main || '—';

    var range = document.createElement('span');
    range.className = 'cet-range';
    range.textContent = s.start && s.end ? shortDate(s.start) + '–' + shortDate(s.end) : '';

    li.appendChild(label);
    li.appendChild(focus);
    li.appendChild(range);
    cetListEl.appendChild(li);
  }

  if (!list.length) {
    var empty = document.createElement('li');
    empty.className = 'cet-item';
    empty.textContent = '还没有六级阶段';
    cetListEl.appendChild(empty);
  }
}

/* ---------- 渲染：管理面板 ---------- */

function makeInput(type, value, label, onChange) {
  var el = document.createElement('input');
  el.type = type;
  el.className = 'editor-input';
  el.value = value || '';
  el.setAttribute('aria-label', label);
  el.addEventListener('change', function () { onChange(el.value); });
  return el;
}

function makeSelect(options, values, current, label, onChange) {
  var el = document.createElement('select');
  el.className = 'editor-select';
  el.setAttribute('aria-label', label);

  for (var i = 0; i < options.length; i++) {
    var opt = document.createElement('option');
    opt.value = values[i];
    opt.textContent = options[i];
    if (values[i] === current) opt.selected = true;
    el.appendChild(opt);
  }
  el.addEventListener('change', function () { onChange(el.value); });
  return el;
}

function makeDelButton(label, onClick) {
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'editor-del';
  btn.textContent = '×';
  btn.setAttribute('aria-label', label);
  btn.addEventListener('click', onClick);
  return btn;
}

function buildTaskRow(task) {
  var row = document.createElement('div');
  row.className = 'editor-row';
  row.setAttribute('data-id', task.id);

  var nameInput = makeInput('text', task.name, '清单项名称', function (v) {
    renameTask(task.id, v);
  });
  nameInput.maxLength = MAX_TITLE_LEN;

  var groupSel = makeSelect(
    ['当前阶段', '每日固定', '我的计划'],
    ['phase', 'daily', 'mine'],
    task.group,
    '这一项属于哪个组',
    function (v) { moveTask(task.id, v); }
  );

  row.appendChild(nameInput);
  row.appendChild(groupSel);
  row.appendChild(makeDelButton('删除：' + task.name, function () { removeTask(task.id); }));
  return row;
}

function renderTaskEditor() {
  if (!taskEditorListEl) return;
  taskEditorListEl.textContent = '';

  var tasks = (state.plan && state.plan.tasks) || [];
  for (var i = 0; i < tasks.length; i++) {
    taskEditorListEl.appendChild(buildTaskRow(tasks[i]));
  }

  if (!tasks.length) {
    var empty = document.createElement('p');
    empty.className = 'editor-empty';
    empty.textContent = '清单是空的，用下面的输入框加一条';
    taskEditorListEl.appendChild(empty);
  }
}

function buildPhaseRow(p) {
  var row = document.createElement('div');
  row.className = 'phase-edit-row';
  row.setAttribute('data-id', p.id);

  var head = document.createElement('div');
  head.className = 'editor-row';

  var nameInput = makeInput('text', p.name, '阶段名称', function (v) {
    updatePhase(p.id, 'name', v);
  });
  nameInput.maxLength = MAX_PHASE_NAME_LEN;
  nameInput.className = 'editor-input editor-input-wide';

  var trackSel = makeSelect(['课内', '六级'], ['course', 'cet'], p.track, '阶段类型',
    function (v) { updatePhase(p.id, 'track', v); });

  head.appendChild(nameInput);
  head.appendChild(trackSel);
  head.appendChild(makeDelButton('删除阶段：' + (p.name || ''), function () { deletePhase(p.id); }));

  var dates = document.createElement('div');
  dates.className = 'editor-row';
  dates.appendChild(labelText('开始'));
  dates.appendChild(makeInput('date', p.start, '阶段开始日期', function (v) { updatePhase(p.id, 'start', v); }));
  dates.appendChild(labelText('结束'));
  dates.appendChild(makeInput('date', p.end, '阶段结束日期', function (v) { updatePhase(p.id, 'end', v); }));

  var subjects = document.createElement('div');
  subjects.className = 'editor-row';
  subjects.appendChild(labelText('主攻'));
  subjects.appendChild(makeInput('text', p.main, '主攻科目', function (v) { updatePhase(p.id, 'main', v); }));
  subjects.appendChild(labelText('次'));
  subjects.appendChild(makeInput('text', p.secondary, '次要科目（可空）', function (v) { updatePhase(p.id, 'secondary', v); }));

  row.appendChild(head);
  row.appendChild(dates);
  row.appendChild(subjects);

  if (p.track === 'course') {
    var exam = document.createElement('div');
    exam.className = 'editor-row';
    exam.appendChild(labelText('考试'));
    exam.appendChild(makeInput('text', p.examName, '考试名称（可空）', function (v) { updatePhase(p.id, 'examName', v); }));
    exam.appendChild(makeInput('date', p.examDate, '考试日期（可空）', function (v) { updatePhase(p.id, 'examDate', v); }));
    row.appendChild(exam);
  }

  return row;
}

function labelText(text) {
  var el = document.createElement('span');
  el.className = 'editor-label';
  el.textContent = text;
  return el;
}

function renderPhaseEditor() {
  if (!phaseEditorListEl) return;
  phaseEditorListEl.textContent = '';

  var list = (state.plan && state.plan.phases) || [];
  for (var i = 0; i < list.length; i++) {
    phaseEditorListEl.appendChild(buildPhaseRow(list[i]));
  }

  if (!list.length) {
    var empty = document.createElement('p');
    empty.className = 'editor-empty';
    empty.textContent = '还没有阶段，下面加一段';
    phaseEditorListEl.appendChild(empty);
  }

  if (cetExamNameEl && state.plan && state.plan.cetExam) {
    cetExamNameEl.value = state.plan.cetExam.name || '';
  }
  if (cetExamDateEl && state.plan && state.plan.cetExam) {
    cetExamDateEl.value = state.plan.cetExam.date || '';
  }
}

function renderPlan() {
  if (!state.plan) return;
  renderPlanNow();
  renderDailyList();
  renderPhaseList();
  renderCetList();
  renderTaskEditor();
  renderPhaseEditor();
}

/* ---------- 渲染 ---------- */

function showHint(message) {
  hintEl.textContent = message;
  if (showHint.timer) clearTimeout(showHint.timer);
  showHint.timer = setTimeout(function () {
    hintEl.textContent = '';
  }, 2500);
}

function renderDate() {
  var now = new Date();
  dateEl.textContent = toDateStr(now) + ' ' + WEEKDAYS[now.getDay()];
}

function buildItem(habit) {
  var today = todayStr();
  var isDone = habit.records.indexOf(today) !== -1;
  var streak = calcStreak(habit.records);

  var li = document.createElement('li');
  li.className = 'habit-item' + (isDone ? ' is-done' : '');
  li.dataset.id = habit.id;

  var checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'habit-check';
  checkbox.checked = isDone;
  checkbox.setAttribute('aria-label', '完成「' + habit.name + '」');

  var name = document.createElement('span');
  name.className = 'habit-name';
  name.textContent = habit.name;          // textContent 防注入
  // Day 11 余力：名字可勾选，但要给键盘用户留路——可聚焦 + 语义角色 + 键盘事件
  // Day 27：名字的行为改回「打卡」，与它自己的 aria-label 终于一致
  //          （Day 13 曾把名字改成进详情，aria-label 没跟着改，语义与行为打架）
  name.tabIndex = 0;
  name.setAttribute('role', 'button');
  name.setAttribute('aria-label', '切换「' + habit.name + '」的今日打卡');

  var streakEl = document.createElement('span');
  streakEl.className = 'habit-streak' + (streak > 0 ? ' is-active' : '');
  // streak 为 0 时不挂火苗（"🔥 0 天"像嘲讽），显示中性文案
  streakEl.textContent = streak > 0 ? '🔥 ' + streak + ' 天' : '还没开始';
  // Day 27：详情入口挪到天数上——想看细节就点天数，符合直觉
  streakEl.tabIndex = 0;
  streakEl.setAttribute('role', 'link');
  streakEl.setAttribute('aria-label', '查看「' + habit.name + '」的详情');

  var del = document.createElement('button');
  del.type = 'button';
  del.className = 'habit-delete';
  del.textContent = '×';
  del.title = '删除';
  del.setAttribute('aria-label', '删除「' + habit.name + '」');

  li.appendChild(checkbox);
  li.appendChild(name);
  li.appendChild(streakEl);
  li.appendChild(del);
  return li;
}

/* ---------- 筛选（Day 12 · filter-interaction Skill） ---------- */

/**
 * 返回当前应显示的习惯列表：有筛选词时按名称双向包含、大小写不敏感、忽略首尾空格。
 * SKILL.md 规则 2：只筛显示，不改 state.habits。
 */
function visibleHabits() {
  var q = state.filter.trim().toLowerCase();
  if (!q) return state.habits;
  return state.habits.filter(function (habit) {
    return habit.name.toLowerCase().indexOf(q) !== -1;
  });
}

function render() {
  listEl.textContent = '';

  var shown = visibleHabits();
  for (var i = 0; i < shown.length; i++) {
    listEl.appendChild(buildItem(shown[i]));
  }

  // F6 空状态（本来就没有习惯）
  emptyEl.hidden = state.habits.length > 0;
  // 筛选无命中（有习惯但都不匹配），SKILL.md 规则 4：两种空态分开
  noResultEl.hidden = !(state.habits.length > 0 && shown.length === 0);

  // Day 29：待办和习惯是两类条目，同一页各自渲染
  renderTodos();

  // Day 30：计划看板（当前主攻 + 倒计时 + 每日四件）
  renderPlan();
}

/* ---------- Day 13：视图路由 ---------- */

/**
 * 读 URL 切视图、列表状态、当前习惯 id。popstate 时也调这个。
 * URL 结构：?view=list|detail|stats[&habit=xxx][&state=loading|empty|error][&filter=xxx]
 */
function applyRoute() {
  var params = new URLSearchParams(window.location.search);

  // 1) filter 同步到 state（保留 Day 12 的能力）
  var f = params.get('filter');
  if (f !== null) {
    state.filter = f;
    filterInputEl.value = f;
  }

  // 2) 视图
  var view = params.get('view') || 'list';
  if (view !== 'list' && view !== 'detail' && view !== 'stats') view = 'list';
  currentView = view;
  currentHabitId = view === 'detail' ? params.get('habit') : null;

  // 3) list 视图的子状态
  if (view === 'list') {
    var st = params.get('state');
    listState = (st === 'loading' || st === 'empty' || st === 'error') ? st : 'normal';
  } else {
    listState = 'normal';
  }

  renderRoute();
}

/**
 * 根据 currentView / listState / currentHabitId 切换面板。
 * 不改数据，只改 DOM 的 hidden 属性和当前 tab 的 aria-current。
 */
function renderRoute() {
  viewListEl.hidden = currentView !== 'list';
  viewDetailEl.hidden = currentView !== 'detail';
  viewStatsEl.hidden = currentView !== 'stats';

  // tab 高亮
  function findTabs(node) {
    var out = [];
    for (var i = 0; i < (node.children || []).length; i++) {
      var c = node.children[i];
      if (c.classList && c.classList.contains('view-tab')) out.push(c);
      out = out.concat(findTabs(c));
    }
    return out;
  }
  var tabs = findTabs(tabsEl);
  for (var i = 0; i < tabs.length; i++) {
    var tab = tabs[i];
    if (tab.dataset.view === currentView) {
      tab.setAttribute('aria-current', 'page');
    } else {
      tab.setAttribute('aria-current', 'false');
    }
  }

  // 面包屑 + 返回按钮（余力加练）
  crumbBackEl.hidden = currentView === 'list';
  crumbCurrentEl.textContent =
    currentView === 'detail' ? '习惯详情' :
    currentView === 'stats'  ? '统计'     : '列表';

  // list 子状态
  if (currentView === 'list') renderListState();

  // detail 内容
  if (currentView === 'detail') renderDetail();

  // stats 内容
  if (currentView === 'stats') renderStats();
}

/**
 * list 视图的 4 种状态：normal / loading / empty / error
 * normal 由原来的 render() 负责（normal / 筛选无结果 / 原本空），其他三态靠隐藏列表+展示占位
 */
function renderListState() {
  if (listState === 'normal') {
    stateLoadingEl.hidden = true;
    stateErrorEl.hidden = true;
    return;
  }
  // loading / empty / error：隐藏原列表与筛选无结果提示
  listEl.textContent = '';
  emptyEl.hidden = true;
  noResultEl.hidden = true;
  filterInputEl.disabled = listState === 'loading' || listState === 'error';
  filterInputEl.value = '';

  if (listState === 'loading') {
    stateLoadingEl.hidden = false;
    stateErrorEl.hidden = true;
  } else if (listState === 'empty') {
    stateLoadingEl.hidden = true;
    stateErrorEl.hidden = true;
    emptyEl.hidden = false;
  } else if (listState === 'error') {
    stateLoadingEl.hidden = true;
    stateErrorEl.hidden = false;
    errorMsgEl.textContent = listErrorMessage;   // Day 20：来源可能是本地，也可能是云端
  }
}

/**
 * detail 视图：找到对应习惯，显示它的名称、总打卡次数、连续天数、最近 30 天日历。
 * 找不到 id → 显示「习惯不存在」的占位。
 */
function renderDetail() {
  detailContentEl.textContent = '';
  var habit = null;
  for (var i = 0; i < state.habits.length; i++) {
    if (state.habits[i].id === currentHabitId) { habit = state.habits[i]; break; }
  }
  if (!habit) {
    var p = document.createElement('p');
    p.className = 'empty-state';
    p.textContent = '习惯不存在或已被删除';
    detailContentEl.appendChild(p);
    return;
  }

  var streak = calcStreak(habit.records);
  var total = habit.records.length;
  var last30 = last30DaysMap(habit.records);

  var h2 = document.createElement('h2');
  h2.className = 'detail-name';
  h2.textContent = habit.name;
  detailContentEl.appendChild(h2);

  var meta = document.createElement('p');
  meta.className = 'detail-meta';
  meta.textContent = '连续 ' + streak + ' 天 · 累计 ' + total + ' 次';
  detailContentEl.appendChild(meta);

  var grid = document.createElement('div');
  grid.className = 'detail-cal';
  var dates = last30Dates();
  for (var d = 0; d < dates.length; d++) {
    var cell = document.createElement('div');
    cell.className = 'detail-cal-cell' + (last30[dates[d]] ? ' is-done' : '');
    cell.title = dates[d] + (last30[dates[d]] ? ' · 已打卡' : '');
    grid.appendChild(cell);
  }
  detailContentEl.appendChild(grid);

  var calHint = document.createElement('p');
  calHint.className = 'detail-cal-hint';
  calHint.textContent = '最近 30 天打卡日历';
  detailContentEl.appendChild(calHint);
}

/**
 * 把 records 转成 {'YYYY-MM-DD': true}，方便查最近 30 天。
 */
function last30DaysMap(records) {
  var set = {};
  for (var i = 0; i < (records || []).length; i++) set[records[i]] = true;
  return set;
}

/**
 * 返回最近 30 天的 'YYYY-MM-DD'，从今天往前数。
 */
function last30Dates() {
  var arr = [];
  var d = new Date();
  for (var i = 0; i < 30; i++) {
    arr.push(toDateStr(d));
    d.setDate(d.getDate() - 1);
  }
  return arr;
}

/**
 * stats 视图：复用列表渲染，但只展示 streak > 0 的习惯，并按 streak 倒序。
 */
function renderStats() {
  statsListEl.textContent = '';
  var ranked = state.habits.slice().sort(function (a, b) {
    return calcStreak(b.records) - calcStreak(a.records);
  });
  for (var i = 0; i < ranked.length; i++) {
    statsListEl.appendChild(buildItem(ranked[i]));
  }
  statsEmptyEl.hidden = state.habits.length > 0;

  // 今日清单的坚持情况（v1.6.0）—— 在 HTML 里就排在最前面，这块才是每天真在用的
  renderDailyStats();

  // 待办的最近 7 天完成留痕，跟着统计视图一起刷新
  renderTodoStats();
}

/* ---------- 事件绑定 ---------- */

// 视图切换：拦截 tab 点击，只改 URL 不刷新页面
tabsEl.addEventListener('click', function (event) {
  var a = event.target.closest('a.view-tab');
  if (!a) return;
  event.preventDefault();
  var view = a.dataset.view;
  // 只切视图，保留 filter；不带 habit/state
  var params = new URLSearchParams(window.location.search);
  params.set('view', view);
  params.delete('habit');
  params.delete('state');
  var qs = params.toString();
  hasInAppHistory = true;
  history.pushState(null, '', window.location.pathname + (qs ? '?' + qs : ''));
  applyRoute();
});

// 浏览器前进/后退
window.addEventListener('popstate', applyRoute);

/**
 * Day 27：把「进详情」抽出来共用。
 * 入口从习惯名改成了天数（.habit-streak）——名字归打卡。
 */
function openDetailFrom(el) {
  var li = el.closest('.habit-item');
  if (!li) return;
  var params = new URLSearchParams(window.location.search);
  params.set('view', 'detail');
  params.set('habit', li.dataset.id);
  hasInAppHistory = true;
  history.pushState(null, '', window.location.pathname + '?' + params.toString());
  applyRoute();
}

// 天数点击 → 进详情（只对 list/stats 的 streak 起作用）
listEl.addEventListener('click', function (event) {
  if (event.target.classList && event.target.classList.contains('habit-streak')) {
    openDetailFrom(event.target);
  }
});

statsListEl.addEventListener('click', function (event) {
  if (event.target.classList && event.target.classList.contains('habit-streak')) {
    openDetailFrom(event.target);
  }
});

// 面包屑返回按钮（余力加练；Day 14 修复深链场景）
// 从列表点进来的：栈里有应用内页面，正常 back。
// 深链直达 detail/stats 的：栈里没有应用内页面，back 会退出应用——改为进入应用内列表。
crumbBackEl.addEventListener('click', function () {
  if (hasInAppHistory) {
    history.back();
  } else {
    hasInAppHistory = true;
    history.pushState(null, '', window.location.pathname + '?view=list');
    applyRoute();
  }
});

// error 状态的重试按钮：按当前数据源重试
errorRetryEl.addEventListener('click', function () {
  // Day 24：损坏数据导致的失败，光重试救不回来 —— 坏数据还躺在 localStorage 里，
  // 每次 load() 都会再抛一次同一个错。所以这里给用户一条真正能走出去的路：
  // 确认之后清空重来。删数据要用户点头，不自作主张。
  if (hasCorruptData) {
    var yes = window.confirm(
      '本地数据已损坏，无法正常读取。\n\n要清空损坏的数据并重新开始吗？\n（原来的记录将无法找回）'
    );
    if (!yes) return;
    localStorage.removeItem(STORAGE_KEY);
    hasCorruptData = false;
  }
  bootstrap();
});

/* ---------- Day 28 余力加练：数据导出 ----------
 * 验收表「额度、到期和备份」要求能给出数据导出说明；
 * 与其只写文档，不如给用户一个真的能点的按钮。
 * 导出的就是当前内存里的 state（公网=云端数据，本地=localStorage 数据），
 * JSON 保存到本地文件，打卡记录一条不丢。
 */
function exportData() {
  var payload = {
    app: 'habit-tracker',
    exportedAt: new Date().toISOString(),
    source: USE_CLOUD ? 'cloud' : 'local',
    total: state.habits.length,
    habits: state.habits,
    // Day 29：待办也一起导出，免得误以为备份了全部数据
    todoTotal: state.todos.length,
    todos: state.todos,
    // Day 31 / v1.5.0：计划全量导出（含阶段、清单项、打卡记录），
    // 这样导出的文件才是真的能还原的备份
    plan: state.plan,
    planLog: state.dailyLog,
  };
  var json = JSON.stringify(payload, null, 2);
  var filename = 'habits-export-' + todayStr() + '.json';

  // v1.8.0：装成 App 之后这条路径必须换。
  // WebView 里点 <a download> 用的是浏览器那套下载器，App 里根本没接上，
  // 表现就是「点了什么都没发生」。改走原生分享面板，用户发给文件传输助手
  // 或者自己的邮箱都行，比落到手机存储里更好找。
  if (window.DailyApp && typeof window.DailyApp.shareExport === 'function') {
    window.DailyApp.shareExport(filename, json);
    showHint('备份已生成，选一个地方发出去');
    return;
  }

  var blob = new Blob([json], { type: 'application/json' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showHint('已导出 ' + state.habits.length + ' 个习惯的备份文件');
}

if (exportBtnEl) {
  exportBtnEl.addEventListener('click', exportData);
}

/* ---------- Day 29：待办事件 ---------- */

// 截止日期默认今天（用户可改）
if (todoDateEl) {
  todoDateEl.value = todayStr();
}

if (todoFormEl) {
  todoFormEl.addEventListener('submit', function (event) {
    event.preventDefault();
    var due = (todoDateEl && todoDateEl.value) ? todoDateEl.value : todayStr();
    var result = addTodo(todoInputEl ? todoInputEl.value : '', due);
    if (result.ok) {
      if (todoInputEl) todoInputEl.value = '';
      if (todoDateEl) todoDateEl.value = todayStr();
      showHint('');
    }
  });
}

if (todoListEl) {
  // 事件委托：一个监听器管住整张待办列表
  todoListEl.addEventListener('click', function (event) {
    var target = event.target;
    if (!target || !target.closest) return;
    var li = target.closest('.todo-item');
    if (!li) return;
    var id = li.dataset.id;

    if (target.classList && target.classList.contains('todo-check')) {
      toggleTodo(id);
    } else if (target.classList && target.classList.contains('todo-delete')) {
      var ok = window.confirm('确定删除这条待办吗？');
      if (ok) deleteTodo(id);
    }
  });
}

/* ---------- v1.5.0：今日清单 / 管理面板事件 ---------- */

if (dailyListEl) {
  // 整个 li 都是点击目标（手机上点小方块太费劲）
  dailyListEl.addEventListener('click', function (event) {
    var target = event.target;
    if (!target || !target.closest) return;
    var li = target.closest('.daily-item');
    if (!li) return;
    toggleDaily(li.dataset.key);
  });

  // 键盘等价操作：Enter / 空格
  dailyListEl.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
    var target = event.target;
    if (!target || !target.closest) return;
    var li = target.closest('.daily-item');
    if (!li) return;
    event.preventDefault();
    toggleDaily(li.dataset.key);
  });
}

// 加一项：可以选加进哪个组
if (planAddFormEl) {
  planAddFormEl.addEventListener('submit', function (event) {
    event.preventDefault();
    var group = planAddGroupEl ? planAddGroupEl.value : 'mine';
    var result = addTask(planAddInputEl ? planAddInputEl.value : '', group);
    if (result.ok) {
      if (planAddInputEl) planAddInputEl.value = '';
      showHint('');
    } else if (result.message) {
      showHint(result.message);
    }
  });
}

// 展开 / 收起管理面板
if (taskEditBtnEl) {
  taskEditBtnEl.addEventListener('click', function () {
    state.editing = !state.editing;
    if (taskEditorEl) taskEditorEl.hidden = !state.editing;
    taskEditBtnEl.textContent = state.editing ? '收起' : '管理';
    taskEditBtnEl.setAttribute('aria-expanded', state.editing ? 'true' : 'false');
    if (state.editing) renderTaskEditor();
  });
}

if (phaseEditBtnEl) {
  phaseEditBtnEl.addEventListener('click', function () {
    if (!phaseEditorEl) return;
    phaseEditorEl.hidden = !phaseEditorEl.hidden;
    phaseEditBtnEl.textContent = phaseEditorEl.hidden ? '编辑阶段' : '收起';
  });
}

if (phaseAddCourseEl) {
  phaseAddCourseEl.addEventListener('click', function () { addPhase('course'); });
}

if (phaseAddCetEl) {
  phaseAddCetEl.addEventListener('click', function () { addPhase('cet'); });
}

if (planResetEl) {
  planResetEl.addEventListener('click', function () {
    var ok = window.confirm('恢复默认计划会覆盖你现在的阶段和清单改动，打卡记录不受影响。继续？');
    if (ok) resetPlan();
  });
}

if (cetExamNameEl) {
  cetExamNameEl.addEventListener('change', function () {
    updateCetExam('name', cetExamNameEl.value);
  });
}

if (cetExamDateEl) {
  cetExamDateEl.addEventListener('change', function () {
    updateCetExam('date', cetExamDateEl.value);
  });
}

formEl.addEventListener('submit', function (event) {
  event.preventDefault();
  var result = addHabit(inputEl.value);
  if (result.ok) {
    inputEl.value = '';
    // 写盘失败时别用空字符串把刚才那句警告冲掉
    if (storageWritable) showHint('');
  } else if (result.message) {
    showHint(result.message);
  }
});

// 事件委托：一个监听器管住整张列表
listEl.addEventListener('click', function (event) {
  var target = event.target;
  var li = target.closest ? target.closest('.habit-item') : null;
  if (!li) return;
  var id = li.dataset.id;

  if (target.classList.contains('habit-check')) {
    handleToggle(id);                                   // F2 + Day 11 反馈
  } else if (target.classList.contains('habit-name')) {
    // Day 27：真实用户第一反应是点名字，点它就得打上卡（此前会跳详情，且详情页里打不了卡）
    handleToggle(id);
  } else if (target.classList.contains('habit-delete')) {
    var ok = window.confirm('确定删除这个习惯吗？删除后记录不保留。');   // F4
    if (ok) deleteHabit(id);
  }
});

// Day 11 余力：键盘也能操作——Enter / Space 触发名字勾选
// Day 27：名字 = 打卡（与 aria-label 一致），天数 = 进详情
listEl.addEventListener('keydown', function (event) {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  var target = event.target;
  if (!target.classList) return;
  event.preventDefault();                                // 阻止空格滚动页面

  if (target.classList.contains('habit-name')) {
    var li = target.closest('.habit-item');
    if (li) handleToggle(li.dataset.id);
    return;
  }
  if (target.classList.contains('habit-streak')) {
    openDetailFrom(target);
  }
});

// Day 12：筛选输入即筛。用 input 事件不用 change（change 要失焦才触发，SKILL.md 规则 3）
filterInputEl.addEventListener('input', function () {
  state.filter = filterInputEl.value;
  render();
});

/* ---------- 启动 ---------- */

/**
 * Day 20：公网路径 —— 从云端取真数据。
 * 先显示 Day 13 做好的骨架屏，取到数据再渲染；失败就进 error 状态，
 * 复用当时建的那张错误卡片和重试按钮，这次总算有真实用途了。
 *
 * ⚠️ 这里必须用 renderRoute() 而不是 applyRoute()：
 * applyRoute() 会重读 URL 的 state 参数并覆盖 listState，
 * 一调用就把刚设好的 loading/error 冲回 normal。
 */
function loadFromCloud() {
  applyRoute();            // 先按 URL 定视图
  listState = 'loading';   // 再单独覆盖 list 子状态
  renderRoute();

  fetchHabits().then(function (habits) {
    state.habits = habits;
    listState = 'normal';
    render();
    renderRoute();
    renderUpdatedAt();
  }, function (err) {
    listState = 'error';
    listErrorMessage = '云端数据读取失败：' + (err && err.message ? err.message : '未知原因');
    renderRoute();
  });
}

/**
 * 启动入口：按数据源二选一。
 * 公网 → 云端；本地 → localStorage（Day 13 的原逻辑，一行没动）。
 */
function bootstrap() {
  // Day 29：待办先读（纯本地），和习惯的数据源互不阻塞
  loadTodos();
  // Day 30：今日清单的打卡记录同理
  loadDailyLog();
  // v1.5.0：计划全量数据（没有就用 plan.js 的默认模板，顺便迁移旧自定义项）
  loadPlan();
  // 阶段换人了就把这一段的科目同步进清单（同阶段内不会重复插入）
  syncPhaseTasks(todayStr());

  // 底部那句数据来源跟着实际数据源走：本地打开却写着「来自云端」会误导人
  var srcEl = document.getElementById('habit-source');
  if (srcEl) {
    srcEl.textContent = USE_CLOUD ? '列表来自云端数据库（只读）' : '数据只存在这台浏览器里';
  }
  if (USE_CLOUD) loadFromCloud();
  else loadWithState();
}

/**
 * 余力加练：底部「最后更新时间」。
 * 每次拉数据成功后刷新一次 —— 控制台改完数据回页面按 F5，时间跟着变，
 * 肉眼就能确认「这次刷的是新数据」而不是浏览器缓存。
 */
function renderUpdatedAt() {
  var updatedEl = document.getElementById('updated-at');
  if (!updatedEl) return;
  var now = new Date();
  var hh = String(now.getHours()).padStart(2, '0');
  var mm = String(now.getMinutes()).padStart(2, '0');
  var ss = String(now.getSeconds()).padStart(2, '0');
  updatedEl.textContent = '数据更新于 ' + hh + ':' + mm + ':' + ss;
}

/**
 * Day 13：把 load 包一层，根据 URL ?state 决定展示哪种 list 状态。
 *   state=loading  → 显示骨架 250ms 再切回 normal（演示加载）
 *   state=empty    → 不读 localStorage，强行空
 *   state=error     → 强行模拟读取失败
 *   其它（不传或 normal）→ 正常读 localStorage
 */
function loadWithState() {
  var params = new URLSearchParams(window.location.search);
  var forced = params.get('state');

  if (forced === 'empty') {
    state.habits = [];
    listState = 'normal';           // 让正常渲染路径显示 empty-state
    render();
    applyRoute();
    return;
  }

  if (forced === 'error') {
    listState = 'error';
    applyRoute();
    return;
  }

  if (forced === 'loading') {
    listState = 'loading';
    applyRoute();
    setTimeout(function () {
      // 把 URL 的 state=loading 摘掉，回到正常
      var p = new URLSearchParams(window.location.search);
      p.delete('state');
      history.replaceState(null, '', window.location.pathname + (p.toString() ? '?' + p : ''));
      listState = 'normal';
      load();
      render();
      renderRoute();
    }, 600);
    return;
  }

  // 正常路径
  //
  // Day 24 修复：load() 读到损坏数据会抛错，而这条链路上原本**没人接** ——
  //     顶层 renderDate(); bootstrap();
  //       → bootstrap() → loadWithState() → load()  ← 三层都没有 try/catch
  //   异常一路冒出去变成「未捕获异常」，bootstrap() 从 load() 那一行直接中断，
  //   后面的 render() / applyRoute() 全部不执行：列表一片空白，
  //   而 Day 13 专门为此做的 error 卡片 + 重试按钮也永远等不到上场。
  //   load() 里那句注释写着「让上层决定显示 error 状态」——上层确实该决定，以前是忘了。
  var loadErr = null;
  try {
    load();
  } catch (err) {
    loadErr = err;
  }

  // 无论读写成功与否，都先把视图按 URL 定好
  applyRoute();

  if (loadErr) {
    console.error('本地数据读取失败，已切到错误状态：', loadErr);
    hasCorruptData = true;
    // ⚠️ 顺序不能反：applyRoute() 会重读 URL 的 state 参数覆盖 listState，
    //    所以必须在 applyRoute() 之后再设 error，否则会被冲回 normal（和 loadFromCloud 同一个坑）。
    listState = 'error';
    listErrorMessage = '本地数据读取失败，数据可能已损坏。可重试，或清空后重新开始。';
  }

  render();
  renderRoute();
}

renderDate();
bootstrap();

// 方便在控制台调试（PRD 验收 A12 要求数据可读）
// Day 20：公网数据源已经不是 localStorage，改成直接吐内存里的 state
window.__habits = function () {
  return state.habits;
};
