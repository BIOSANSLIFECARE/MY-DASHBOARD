
// API_URL is defined in config.js

const STORAGE_KEY = "globalChecklistUrls";

let selectedUrls = [];
let currentName = "";
let currentEmail = "";
let currentTasks = [];
let currentFilter = "All";

// MESSAGE
function showMessage(id, message, success = false) {
  const element = document.getElementById(id);
  element.textContent = message;
  element.classList.toggle("success", success);
}

// LOAD SAVED URLS
function loadSavedUrls() {
  try {
    const saved = JSON.parse(
      localStorage.getItem(STORAGE_KEY) || "[]"
    );

    selectedUrls =
      Array.isArray(saved) && saved.length ? saved : [""];

  } catch (error) {
    selectedUrls = [""];
  }

  renderUrls();
}

// SAVE URLS
function saveUrls() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(selectedUrls)
  );
}

// DISPLAY URL INPUTS
function renderUrls() {
  const list = document.getElementById("urlList");
  list.innerHTML = "";

  selectedUrls.forEach((url, index) => {
    const row = document.createElement("div");
    row.className = "url-row";

    const number = document.createElement("div");
    number.className = "url-num";
    number.textContent = index + 1;

    const input = document.createElement("input");
    input.type = "text";
    input.placeholder =
      "Paste Google Spreadsheet URL here";
    input.value = url;

    input.oninput = function() {
      selectedUrls[index] = input.value;
      saveUrls();
    };

    const remove = document.createElement("button");
    remove.className = "remove";
    remove.textContent = "Remove";
    remove.disabled = selectedUrls.length === 1;

    remove.onclick = function() {
      selectedUrls.splice(index, 1);
      saveUrls();
      renderUrls();
    };

    row.appendChild(number);
    row.appendChild(input);
    row.appendChild(remove);
    list.appendChild(row);
  });
}

// ADD ANOTHER SHEET
function addUrl() {
  selectedUrls.push("");
  renderUrls();
}

// CONNECT SHEETS
function connectSheets() {
  const urls = selectedUrls
    .map(url => url.trim())
    .filter(Boolean);

  if (!urls.length) {
    showMessage(
      "connectMessage",
      "Please enter at least one Google Sheet URL."
    );
    return;
  }

  if (urls.length > 10) {
    showMessage(
      "connectMessage",
      "Maximum 10 spreadsheets can be connected."
    );
    return;
  }

  const valid = urls.every(url =>
    /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[a-zA-Z0-9_-]+/.test(url)
  );

  if (!valid) {
    showMessage(
      "connectMessage",
      "Please enter valid Google Spreadsheet URLs."
    );
    return;
  }

  selectedUrls = [...new Set(urls)];
  saveUrls();

  document.getElementById("connectBox")
    .classList.add("hidden");

  document.getElementById("loginBox")
    .classList.remove("hidden");

  showMessage("connectMessage", "");
}

// BACK TO SHEET SCREEN
function backToSheets() {
  document.getElementById("loginBox")
    .classList.add("hidden");

  document.getElementById("connectBox")
    .classList.remove("hidden");
}

// API GET REQUEST
async function getTasksFromServer() {
  const params = new URLSearchParams();

  params.append("name", currentName);
  params.append("email", currentEmail);
  params.append("urls", JSON.stringify(selectedUrls));
  params.append("_ts", Date.now());

  const response = await fetch(
    API_URL + "?" + params.toString(),
    { cache: "no-store" }
  );

  if (!response.ok) {
    throw new Error("Server error: " + response.status);
  }

  return await response.json();
}

// EMPLOYEE LOGIN
async function login() {
  const name = document.getElementById("employeeName")
    .value.trim();

  const email = document.getElementById("employeeEmail")
    .value.trim();

  if (!name || !email) {
    showMessage(
      "loginMessage",
      "Please enter employee name and email."
    );
    return;
  }

  if (!selectedUrls.length ||
      !selectedUrls.some(url => url.trim())) {
    showMessage(
      "loginMessage",
      "Please connect your sheets first."
    );
    return;
  }

  const button = document.getElementById("loginButton");
  button.disabled = true;
  button.textContent = "Checking...";

  currentName = name;
  currentEmail = email;

  try {
    const result = await getTasksFromServer();

    if (!result.success) {
      throw new Error(result.message || "Login failed.");
    }

    document.getElementById("loginBox")
      .classList.add("hidden");

    document.getElementById("dashboard")
      .classList.remove("hidden");

    currentFilter = "All";
    renderDashboard(result);

    if (result.sheetErrors && result.sheetErrors.length) {
      showMessage(
        "dashboardMessage",
        result.sheetErrors.join(" | ")
      );
    }

  } catch (error) {
    currentName = "";
    currentEmail = "";

    showMessage(
      "loginMessage",
      "Login error: " + error.message
    );

  } finally {
    button.disabled = false;
    button.textContent = "Login to Dashboard";
  }
}

// PARSE DATE
function parseTaskDate(value) {
  if (!value) return null;

  const text = String(value).trim();

  // dd/MM/yyyy or dd/MM/yyyy HH:mm:ss
  const match = text.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})/
  );

  if (match) {
    return new Date(
      Number(match[3]),
      Number(match[2]) - 1,
      Number(match[1])
    );
  }

  const date = new Date(text);
  return isNaN(date.getTime()) ? null : date;
}

// CHECK TODAY TASK
function isTodayTask(task) {
  const taskDate = parseTaskDate(task.planned);
  if (!taskDate) return false;

  const today = new Date();

  return taskDate.getDate() === today.getDate() &&
    taskDate.getMonth() === today.getMonth() &&
    taskDate.getFullYear() === today.getFullYear();
}

// RENDER DASHBOARD
function renderDashboard(result) {
  document.getElementById("welcome").textContent =
    "Welcome, " + result.employee.name;

  document.getElementById("employeeInfo").textContent =
    (result.employee.department || "") +
    " | " + result.employee.email;

  const chip = document.getElementById("userChip");
  chip.classList.remove("hidden");
  document.getElementById("userChipName").textContent =
    result.employee.name;
  document.getElementById("userAvatar").textContent =
    (result.employee.name || "?").trim().charAt(0).toUpperCase();

  currentTasks = result.tasks || [];

  document.getElementById("totalTasks").textContent =
    currentTasks.length;

  document.getElementById("todayTasks").textContent =
    currentTasks.filter(isTodayTask).length;

  document.getElementById("pendingTasks").textContent =
    currentTasks.filter(t => t.status === "Pending").length;

  document.getElementById("completedTasks").textContent =
    currentTasks.filter(t => t.status === "Completed").length;

  const completedCount =
    currentTasks.filter(t => t.status === "Completed").length;
  const percent = currentTasks.length
    ? Math.round(completedCount / currentTasks.length * 100)
    : 0;

  document.getElementById("progressText").textContent =
    percent + "% complete (" + completedCount + " of " +
    currentTasks.length + ")";
  document.getElementById("progressFill").style.width =
    percent + "%";

  renderTasks();
}

// FILTER CARDS
function setFilter(filter) {
  currentFilter = filter;

  document.getElementById("allCard")
    .classList.toggle("active", filter === "All");

  document.getElementById("todayCard")
    .classList.toggle("active", filter === "Today");

  document.getElementById("pendingCard")
    .classList.toggle("active", filter === "Pending");

  document.getElementById("completedCard")
    .classList.toggle("active", filter === "Completed");

  renderTasks();
}

// DISPLAY TASKS
function renderTasks() {
  const list = document.getElementById("taskList");
  list.innerHTML = "";

  document.getElementById("taskHeading").textContent =
    currentFilter === "All"
      ? "All Tasks"
      : currentFilter + " Tasks";

  const filtered = currentTasks.filter(task => {
    if (currentFilter === "All") return true;
    if (currentFilter === "Today") return isTodayTask(task);
    return task.status === currentFilter;
  });

  document.getElementById("taskCount").textContent =
    filtered.length;

  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="4" y="4" width="16" height="16" rx="3"/>' +
      '<path d="M8.5 12.5l2.5 2.5 4.5-5"/></svg>';
    const text = document.createElement("p");
    text.textContent = "No tasks found.";
    empty.appendChild(text);
    list.appendChild(empty);
    return;
  }

  function chip(label, value) {
    const span = document.createElement("span");
    span.className = "chip";
    const b = document.createElement("b");
    b.textContent = label;
    span.appendChild(b);
    span.appendChild(document.createTextNode(" " + value));
    return span;
  }

  filtered.forEach(task => {
    const isDone = task.status === "Completed";

    const div = document.createElement("div");
    div.className = "task" + (isDone ? " is-done" : "");

    const main = document.createElement("div");
    main.className = "task-main";

    const title = document.createElement("h3");
    title.textContent = task.task || "Untitled Task";

    const meta = document.createElement("div");
    meta.className = "meta";
    meta.appendChild(chip("ID", task.taskId || "-"));
    meta.appendChild(chip("Frequency", task.frequency || "-"));
    meta.appendChild(chip("Planned", task.planned || "-"));

    const source = document.createElement("p");
    source.className = "sheet-name";
    source.textContent =
      "Spreadsheet: " + (task.spreadsheetName || "") +
      " | Tab: " + (task.sheetName || "");

    main.appendChild(title);
    main.appendChild(meta);
    main.appendChild(source);

    const side = document.createElement("div");
    side.className = "task-side";

    const status = document.createElement("span");
    status.className = "badge " + (isDone ? "done" : "status");
    status.textContent = isDone ? "Completed" : "Pending";
    side.appendChild(status);

    if (isDone && task.actual) {
      const when = document.createElement("span");
      when.className = "done-time";
      when.textContent = task.actual;
      side.appendChild(when);
    }

    if (!isDone) {
      const button = document.createElement("button");
      button.textContent = "Mark Done";
      button.onclick = () => markDone(task, button);
      side.appendChild(button);
    }

    div.appendChild(main);
    div.appendChild(side);
    list.appendChild(div);
  });
}

// MARK TASK DONE
async function markDone(task, button) {
  if (!confirm("Are you sure this task is completed?")) {
    return;
  }

  const card = button.closest(".task");

  button.disabled = true;
  button.textContent = "Updating...";
  button.classList.add("neon-btn");
  if (card) card.classList.add("neon-working");

  try {
    const body = new URLSearchParams();

    body.append("name", currentName);
    body.append("email", currentEmail);
    body.append("spreadsheetId", task.spreadsheetId);
    body.append("sheetId", task.sheetId);
    body.append("rowNumber", task.rowNumber);

    const response = await fetch(API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: body.toString()
    });

    if (!response.ok) {
      throw new Error("Server error: " + response.status);
    }

    const result = await response.json();

    if (!result.success) {
      throw new Error(result.message || "Update failed.");
    }

    showMessage(
      "dashboardMessage",
      result.message || "Task updated successfully.",
      true
    );

    // green neon flash, then reload the list
    if (card) {
      card.classList.remove("neon-working");
      card.classList.add("neon-success");
    }
    button.textContent = "Done ✓";
    await new Promise(resolve => setTimeout(resolve, 1000));

    await refreshTasks();

  } catch (error) {
    showMessage(
      "dashboardMessage",
      "Update error: " + error.message
    );

    if (card) card.classList.remove("neon-working", "neon-success");
    button.classList.remove("neon-btn");
    button.disabled = false;
    button.textContent = "Mark Done";
  }
}

// REFRESH TASKS
async function refreshTasks() {
  const button = document.getElementById("refreshButton");

  button.disabled = true;
  button.textContent = "Refreshing...";

  try {
    const result = await getTasksFromServer();

    if (!result.success) {
      throw new Error(result.message || "Refresh failed.");
    }

    renderDashboard(result);

    showMessage(
      "dashboardMessage",
      "Latest tasks loaded successfully!",
      true
    );

  } catch (error) {
    showMessage(
      "dashboardMessage",
      "Refresh error: " + error.message
    );

  } finally {
    button.disabled = false;
    button.textContent = "Refresh ↻";
  }
}

// LOGOUT
function logout() {
  currentName = "";
  currentEmail = "";
  currentTasks = [];
  currentFilter = "All";

  document.getElementById("dashboard")
    .classList.add("hidden");

  document.getElementById("userChip")
    .classList.add("hidden");

  document.getElementById("loginBox")
    .classList.remove("hidden");

  document.getElementById("employeeName").value = "";
  document.getElementById("employeeEmail").value = "";

  showMessage("loginMessage", "");
  showMessage("dashboardMessage", "");
}

// START
loadSavedUrls();

