function getSheetByName_(name) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) throw new Error(name + " sheet not found!");
  return sheet;
}

function normalize_(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function json_(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

// Verify Name + Email against original Doer List
// A = Name, B = Department, C = Email Address
function verifyEmployee_(name, email) {
  var rows = getSheetByName_("Doer List")
    .getDataRange().getValues();

  for (var i = 1; i < rows.length; i++) {
    if (
      normalize_(rows[i][0]) === normalize_(name) &&
      normalize_(rows[i][2]) === normalize_(email) &&
      normalize_(rows[i][2]) !== ""
    ) {
      return {
        name: rows[i][0],
        department: rows[i][1],
        email: String(rows[i][2]).trim().toLowerCase()
      };
    }
  }

  return null;
}

// Find columns by heading, not fixed column letters
function getHeaderMap_(sheet) {
  var values = sheet.getDataRange().getValues();
  var aliases = {
    name: ["name", "employee name", "doer"],
    email: ["email", "email address", "employee email"],
    department: ["department", "dept"],
    taskId: ["task id", "taskid", "id"],
    frequency: ["frequency", "freq"],
    task: ["task", "task name", "activity"],
    planned: ["planned", "planned date", "due date"],
    actual: ["actual", "actual date", "completed date"],
    status: ["status", "task status"]
  };

  for (var r = 0; r < Math.min(values.length, 10); r++) {
    var map = {};

    values[r].forEach(function(value, c) {
      var heading = normalize_(value);

      Object.keys(aliases).forEach(function(key) {
        if (aliases[key].some(function(alias) {
          return heading === normalize_(alias);
        })) {
          map[key] = c;
        }
      });
    });

    if (
      map.email !== undefined &&
      map.task !== undefined &&
      map.planned !== undefined &&
      map.actual !== undefined &&
      map.status !== undefined
    ) {
      map.headerRow = r;
      return map;
    }
  }

  return null;
}

// Convert date to readable text
function formatDate_(value) {
  if (value instanceof Date) {
    return Utilities.formatDate(
      value,
      Session.getScriptTimeZone(),
      "dd/MM/yyyy HH:mm:ss"
    );
  }
  return value || "";
}

// Extract spreadsheet ID from URL or ID
function getSpreadsheetId_(url) {
  var value = String(url || "").trim();

  var match = value.match(
    /\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/
  );

  if (match) return match[1];

  if (/^[a-zA-Z0-9_-]{20,}$/.test(value)) {
    return value;
  }

  throw new Error("Invalid Google Spreadsheet URL.");
}

// Get URLs submitted by this browser
function getSelectedIds_(rawUrls) {
  var urls;

  try {
    urls = JSON.parse(rawUrls || "[]");
  } catch (e) {
    throw new Error("Invalid spreadsheet URL list.");
  }

  if (!Array.isArray(urls) || urls.length === 0) {
    throw new Error("Please add at least one Google Sheet URL.");
  }

  if (urls.length > 10) {
    throw new Error("Maximum 10 spreadsheets can be connected.");
  }

  var ids = [];

  urls.forEach(function(url) {
    var id = getSpreadsheetId_(url);
    if (ids.indexOf(id) === -1) ids.push(id);
  });

  return ids;
}

// Read tasks from all selected spreadsheets and matching tabs
function getTasksFromSheets_(email, ids) {
  var tasks = [];
  var errors = [];

  ids.forEach(function(id) {
    try {
      var ss = SpreadsheetApp.openById(id);

      ss.getSheets().forEach(function(sheet) {
        var map = getHeaderMap_(sheet);
        if (!map) return;

        var values = sheet.getDataRange().getValues();

        for (var r = map.headerRow + 1; r < values.length; r++) {
          var row = values[r];

          if (
            normalize_(row[map.email]) !== normalize_(email)
          ) continue;

          if (!row[map.task]) continue;

          var actual = row[map.actual];
          var status = normalize_(row[map.status]);

          var completed =
            actual !== "" && actual !== null ||
            status === "done" ||
            status === "completed";

          tasks.push({
            task: row[map.task],
            taskId: map.taskId !== undefined
              ? String(row[map.taskId] || "")
              : "",
            frequency: map.frequency !== undefined
              ? row[map.frequency] || ""
              : "",
            planned: formatDate_(
              row[map.planned]
            ),
            actual: formatDate_(actual),
            status: completed ? "Completed" : "Pending",
            spreadsheetId: id,
            spreadsheetName: ss.getName(),
            sheetId: sheet.getSheetId(),
            sheetName: sheet.getName(),
            rowNumber: r + 1
          });
        }
      });

    } catch (error) {
      errors.push(
        "A spreadsheet could not be accessed: " + error.message
      );
    }
  });

  return {
    tasks: tasks,
    errors: errors
  };
}

// Login API
function employeeLogin(name, email, rawUrls) {
  var employee = verifyEmployee_(name, email);

  if (!employee) {
    return {
      success: false,
      message: "Incorrect employee name or email."
    };
  }

  var ids = getSelectedIds_(rawUrls);
  var result = getTasksFromSheets_(employee.email, ids);
  var tasks = result.tasks;

  return {
    success: true,
    employee: employee,
    tasks: tasks,
    total: tasks.length,
    pending: tasks.filter(function(t) {
      return t.status === "Pending";
    }).length,
    completed: tasks.filter(function(t) {
      return t.status === "Completed";
    }).length,
    sheetErrors: result.errors
  };
}

// Mark Done in the original spreadsheet
function markEmployeeTaskDone(
  name, email, spreadsheetId, sheetId, rowNumber
) {
  var employee = verifyEmployee_(name, email);

  if (!employee) {
    throw new Error("Employee verification failed.");
  }

  var id = getSpreadsheetId_(spreadsheetId);
  var ss = SpreadsheetApp.openById(id);

  var sheet = ss.getSheets().filter(function(s) {
    return String(s.getSheetId()) === String(sheetId);
  })[0];

  if (!sheet) throw new Error("Task sheet not found.");

  var map = getHeaderMap_(sheet);
  if (!map) throw new Error("Task columns could not be identified.");

  var row = Number(rowNumber);

  if (
    !Number.isInteger(row) ||
    row <= map.headerRow + 1 ||
    row > sheet.getLastRow()
  ) {
    throw new Error("Invalid task row.");
  }

  var rowData = sheet.getRange(
    row, 1, 1, sheet.getLastColumn()
  ).getValues()[0];

  if (
    normalize_(rowData[map.email]) !== normalize_(employee.email)
  ) {
    throw new Error("This task does not belong to this employee.");
  }

  var actual = rowData[map.actual];
  var status = normalize_(rowData[map.status]);

  if (
    actual ||
    status === "done" ||
    status === "completed"
  ) {
    return {
      success: true,
      message: "Task already completed."
    };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    sheet.getRange(row, map.actual + 1).setValue(new Date());
    sheet.getRange(row, map.status + 1).setValue("Done");
  } finally {
    lock.releaseLock();
  }

  return {
    success: true,
    message: "Task completed successfully."
  };
}

// Website API
function doGet(e) {
  try {
    var result = employeeLogin(
      e.parameter.name || "",
      e.parameter.email || "",
      e.parameter.urls || "[]"
    );

    return json_(result);

  } catch (error) {
    return json_({
      success: false,
      message: error.message
    });
  }
}

// Website Mark Done API
function doPost(e) {
  try {
    var result = markEmployeeTaskDone(
      e.parameter.name,
      e.parameter.email,
      e.parameter.spreadsheetId,
      e.parameter.sheetId,
      e.parameter.rowNumber
    );

    return json_(result);

  } catch (error) {
    return json_({
      success: false,
      message: error.message
    });
  }
}

// Basic backend test
function testBackend() {
  var master = getSheetByName_("Master");
  var doers = getSheetByName_("Doer List");

  Logger.log("Master rows: " + (master.getLastRow() - 1));
  Logger.log("Doer List rows: " + (doers.getLastRow() - 1));
}