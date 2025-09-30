/* script.js
   Task Manager functionality:
   - add, delete, toggle complete
   - filter: all / active / completed
   - sort by due date (toggles ascending/descending)
   - save/load from localStorage
   - import initial tasks via fetchInitialTasks() from an API (only if local storage is empty)
*/

// === constants & DOM refs ===
const TASKS_KEY = 'tasks';
const taskInput = document.getElementById('taskInput');
const dateInput = document.getElementById('dateInput');
const addBtn = document.getElementById('addBtn');

const taskList = document.getElementById('taskList');
const emptyHint = document.getElementById('emptyHint');

const filterAllBtn = document.getElementById('filterAll');
const filterActiveBtn = document.getElementById('filterActive');
const filterCompletedBtn = document.getElementById('filterCompleted');

const sortDueBtn = document.getElementById('sortDueBtn');
const removeCompletedBtn = document.getElementById('removeCompletedBtn');

let currentFilter = 'all';          // 'all' | 'active' | 'completed'
let sortAscending = true;           // toggles when user clicks sort button

// === localStorage helpers ===
function getTasks(){
  const raw = localStorage.getItem(TASKS_KEY);
  try {
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.warn('Corrupted tasks in localStorage, resetting.', e);
    localStorage.removeItem(TASKS_KEY);
    return [];
  }
}
function saveTasks(tasks){
  localStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
}

// === utility ===
function uid(prefix = '') {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2,8);
}
function formatDateISO(date){
  if(!date) return '';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth()+1).padStart(2,'0');
  const dd = String(d.getDate()).padStart(2,'0');
  return `${yyyy}-${mm}-${dd}`;
}
function formatDateReadable(date){
  if(!date) return 'No due date';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return 'No due date';
  return d.toLocaleDateString();
}

// === rendering ===
function renderTasks(){
  const tasks = getTasks();
  let toShow = filterTasks(tasks, currentFilter);

  // Apply sort *visually* (but keep saved order unless user requested sorting).
  toShow = sortTasksForRender(toShow);

  taskList.innerHTML = '';
  if (toShow.length === 0){
    emptyHint.style.display = 'block';
  } else {
    emptyHint.style.display = 'none';
    toShow.forEach(task => {
      const li = document.createElement('li');
      li.className = 'task-item' + (task.completed ? ' completed' : '');
      li.dataset.id = task.id;

      li.innerHTML = `
        <div class="task-main">
          <input class="task-checkbox" type="checkbox" ${task.completed ? 'checked' : ''} aria-label="Mark task completed" data-id="${task.id}">
          <div style="display:flex;flex-direction:column;min-width:0">
            <div class="task-text">${escapeHtml(task.text)}</div>
            <div class="task-meta">
              <small>Due: ${task.dueDate ? formatDateReadable(task.dueDate) : '—'}</small>
              <small>${task.completed ? 'Completed' : 'Pending'}</small>
            </div>
          </div>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <button class="icon-btn delete-btn" title="Delete" data-id="${task.id}">Delete</button>
        </div>
      `;

      taskList.appendChild(li);
    });
  }
}

// escape any HTML in user-provided text
function escapeHtml(s){
  if (!s) return '';
  return s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
}

// === filter & sort functions ===
function filterTasks(tasks, filter){
  switch(filter){
    case 'completed': return tasks.filter(t => t.completed === true);
    case 'active': return tasks.filter(t => !t.completed);
    default: return [...tasks];
  }
}

// Return a new sorted array for rendering based on due date.
// Does not mutate the original saved order.
function sortTasksForRender(tasks){
  // If no due dates at all, keep order.
  const withDates = tasks.slice();
  withDates.sort((a,b) => {
    const da = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
    const db = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
    return sortAscending ? da - db : db - da;
  });
  return withDates;
}

// When user requests to "sort" we will sort the saved array and persist it.
function sortAndSaveAllTasksByDueDate(){
  const tasks = getTasks();
  tasks.sort((a,b) => {
    const da = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
    const db = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
    return sortAscending ? da - db : db - da;
  });
  saveTasks(tasks);
  renderTasks();
}

// === task operations ===
function addTask(){
  const text = taskInput.value.trim();
  const due = dateInput.value ? formatDateISO(dateInput.value) : '';

  if (!text){
    taskInput.focus();
    return;
  }

  const tasks = getTasks();
  const newTask = {
    id: uid('t_'),
    text,
    dueDate: due || '',
    completed: false
  };
  tasks.push(newTask);
  saveTasks(tasks);
  taskInput.value = '';
  dateInput.value = '';
  renderTasks();
}

function toggleTaskCompleted(id){
  const tasks = getTasks();
  const i = tasks.findIndex(t => t.id === id);
  if (i === -1) return;
  tasks[i].completed = !tasks[i].completed;
  saveTasks(tasks);
  renderTasks();
}

function deleteTask(id){
  let tasks = getTasks();
  tasks = tasks.filter(t => t.id !== id);
  saveTasks(tasks);
  renderTasks();
}

function removeCompletedTasks(){
  let tasks = getTasks();
  tasks = tasks.filter(t => !t.completed);
  saveTasks(tasks);
  renderTasks();
}

// === initial API import ===
async function fetchInitialTasks(){
  // Only fetch initial tasks if localStorage is empty (so we don't overwrite user data).
  const existing = getTasks();
  if (existing && existing.length) {
    // already have tasks — skip importing to avoid overwriting user data
    renderTasks();
    return;
  }

  const url = 'https://jsonplaceholder.typicode.com/todos?_limit=5';
  try {
    const res = await fetch(url);
    if (!res.ok){
      console.warn('Failed to fetch initial tasks, status:', res.status);
      renderTasks();
      return;
    }
    const data = await res.json();
    // convert to our shape and give a due date within the next 7 days
    const now = new Date();
    const imported = data.map(item => {
      const days = Math.floor(Math.random() * 7); // 0..6
      const due = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
      return {
        id: uid('api_'),
        text: item.title || 'Imported task',
        dueDate: formatDateISO(due),
        completed: !!item.completed
      };
    });
    saveTasks(imported);
    renderTasks();
  } catch (err) {
    console.error('Error fetching initial tasks:', err);
    renderTasks();
  }
}

// === events ===
addBtn.addEventListener('click', addTask);
taskInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') addTask(); });

// Filters
function setActiveFilter(buttonId, filterName){
  currentFilter = filterName;
  [filterAllBtn, filterActiveBtn, filterCompletedBtn].forEach(b => b.classList.remove('active'));
  document.getElementById(buttonId).classList.add('active');
  renderTasks();
}
filterAllBtn.addEventListener('click', () => setActiveFilter('filterAll', 'all'));
filterActiveBtn.addEventListener('click', () => setActiveFilter('filterActive', 'active'));
filterCompletedBtn.addEventListener('click', () => setActiveFilter('filterCompleted', 'completed'));

// Sort button: toggles ascending/descending, sorts saved tasks and re-renders
sortDueBtn.addEventListener('click', () => {
  sortAscending = !sortAscending;
  sortDueBtn.textContent = `Sort by due date ${sortAscending ? '↑' : '↓'}`;
  sortAndSaveAllTasksByDueDate();
});

// Remove completed
removeCompletedBtn.addEventListener('click', () => {
  if (!confirm('Remove all completed tasks?')) return;
  removeCompletedTasks();
});

// Event delegation for list (checkbox toggles, delete button)
taskList.addEventListener('click', (e) => {
  const target = e.target;
  if (target.matches('.task-checkbox')){
    const id = target.dataset.id;
    if (id) toggleTaskCompleted(id);
  } else if (target.matches('.delete-btn')){
    const id = target.dataset.id;
    if (id && confirm('Delete this task?')) deleteTask(id);
  }
});

// === boot ===
document.addEventListener('DOMContentLoaded', () => {
  // Load from storage or fetch initial tasks if none present
  fetchInitialTasks();
});


let darkmode= localStorage.getItem('darkmode')
const themeSwitch = document.getElementById('theme-switch')

const enableDarkmode = () => {
  document.body.classList.add('darkmode')
  localStorage.setItem('darkmode','active')
}

const disableDarkmode = () => {
  document.body.classList.remove('darkmode')
  localStorage.setItem('darkmode',null)
}
themeSwitch.addEventListener("click", ()=>{
  darkmode!= "active" ? enableDarkmode() : disableDarkmode()
})

if(darkmode=== "active") enableDarkmode()

themeSwitch.addEventListener("click",() =>{
  darkmode = localStorage.getItem('darkmode')
  darkmode != "active" ? enableDarkmode() : disableDarkmode()
})

