const csvFileInput = document.getElementById("csvFile");
const fileNameLabel = document.getElementById("fileName");
const csvInput = document.getElementById("csvInput");
const analyzeBtn = document.getElementById("analyzeBtn");
const downloadBtn = document.getElementById("downloadBtn");

const summarySection = document.getElementById("summarySection");
const resultSection = document.getElementById("resultSection");
const summaryNote = document.getElementById("summaryNote");
const kpiGrid = document.getElementById("kpiGrid");
const gradeDistTable = document.getElementById("gradeDistTable");
const missedTable = document.getElementById("missedTable");
const resultTable = document.getElementById("resultTable");
const liveStatus = document.getElementById("liveStatus");

const DEFAULT_GEMINI_HEADERS = [
  "Student_ID",
  "L1_Comp",
  "L1_Composer",
  "L1_Analysis",
  "L2_Comp",
  "L2_Composer",
  "L2_Def_Char",
  "L2_Def_Virt",
  "L3_Comp",
  "L3_Composer",
  "L3_Legend",
  "L4_Comp",
  "L4_Composer",
  "L4_Melody",
  "L5_Comp",
  "L5_Composer",
  "L5_Poet",
  "L5_Pronoun",
  "L5_Romantic",
  "L6_Comp",
  "L6_Composer",
  "L6_Harmony",
  "L6_Poet",
  "L6_Lied",
  "L6_Raro",
  "L7_Comp",
  "L7_Composer",
  "L7_Prog_Abs",
  "L7_DiesIrae",
  "L7_TonePoem",
  "L8_Comp",
  "L8_Composer",
  "L8_Story",
  "L9_Comp",
  "L9_Composer",
  "L9_Janissary",
  "L9_Orch",
  "L10_Comp",
  "L10_Composer",
  "L10_Cycle",
  "L10_Piano",
  "L10_Journal",
  "L11_Comp",
  "L11_Composer",
  "L11_Form",
  "Terms_Total",
  "Score_ID_Total",
  "Rhythm_Total",
  "SA1",
  "SA2",
  "SA3",
  "SA4",
  "Extra_Credit_Dates",
  "TOTAL_SCORE",
];

let downloadableRows = [];
let autoAnalyzeTimer = null;

const AUTO_ANALYZE_DELAY_MS = 350;

csvFileInput.addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) {
    fileNameLabel.textContent = "No file selected";
    return;
  }

  fileNameLabel.textContent = file.name;
  csvInput.value = await file.text();
  runAnalysis({ showErrors: false, trigger: "auto" });
});

analyzeBtn.addEventListener("click", () => {
  runAnalysis({ showErrors: true, trigger: "manual" });
});

csvInput.addEventListener("input", () => {
  scheduleAutoAnalyze();
});

csvInput.addEventListener("blur", () => {
  runAnalysis({ showErrors: false, trigger: "auto" });
});

downloadBtn.addEventListener("click", () => {
  if (downloadableRows.length === 0) {
    return;
  }

  const csv = toCsv(downloadableRows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = "grading_results.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
});

function scheduleAutoAnalyze() {
  if (autoAnalyzeTimer) {
    clearTimeout(autoAnalyzeTimer);
  }
  autoAnalyzeTimer = setTimeout(() => {
    runAnalysis({ showErrors: false, trigger: "auto" });
  }, AUTO_ANALYZE_DELAY_MS);
}

function runAnalysis(options = {}) {
  const { showErrors = false, trigger = "auto" } = options;

  try {
    const raw = preprocessCsvInput(csvInput.value);
    if (!raw) {
      if (showErrors) {
        alert("Please upload or paste CSV first.");
      }
      clearAnalysisViews();
      liveStatus.textContent = "Paste rows to start.";
      return;
    }

    const normalized = normalizeInput(raw);
    const headers = normalized.headers;
    const rows = normalized.rows;

    if (rows.length === 0) {
      if (showErrors) {
        alert("No student rows found.");
      }
      clearAnalysisViews();
      return;
    }

    const analysis = analyzeClass(headers, rows, normalized.inputMode);
    renderSummary(analysis);
    renderResults(analysis);

    downloadableRows = analysis.students.map((student) => ({
      Student: student.student,
      Score: student.score,
      "Letter Grade": student.letter,
      "Bell Curve Score": student.curvedScore,
      "Bell Curve Grade": student.curvedLetter,
      "Curve Change": student.curveChange,
    }));

    downloadBtn.disabled = false;
    summarySection.hidden = false;
    resultSection.hidden = false;

    if (trigger === "auto") {
      liveStatus.textContent = `Auto-updated for ${rows.length} row${rows.length === 1 ? "" : "s"}.`;
    } else {
      liveStatus.textContent = `Analyzed ${rows.length} row${rows.length === 1 ? "" : "s"}.`;
    }
  } catch (error) {
    if (showErrors) {
      alert(`Could not analyze CSV: ${error.message}`);
    } else {
      liveStatus.textContent = "Auto analyze is waiting for complete row data.";
    }
  }
}

function clearAnalysisViews() {
  downloadableRows = [];
  downloadBtn.disabled = true;
  summarySection.hidden = true;
  resultSection.hidden = true;
}

function analyzeClass(headers, rows, inputMode = "full_csv") {
  const idColumn = guessIdColumn(headers);
  const existingTotalColumn = guessExistingTotalColumn(headers, rows);
  const numericColumns = headers.filter((col) => isMostlyNumeric(rows, col));

  const componentColumns = numericColumns.filter((col) => col !== idColumn && col !== existingTotalColumn);
  if (componentColumns.length === 0) {
    throw new Error("No numeric grading columns detected.");
  }

  const useRecordedScores = existingTotalColumn !== "" && rows.some((row) => parseOptionalNumber(row[existingTotalColumn]) !== null);

  const rawScores = rows.map((row) => {
    if (useRecordedScores) {
      const recorded = parseOptionalNumber(row[existingTotalColumn]);
      if (recorded !== null) {
        return recorded;
      }
    }
    return componentColumns.reduce((sum, col) => sum + toNumber(row[col]), 0);
  });

  const maxRaw = Math.max(...rawScores);
  const minRaw = Math.min(...rawScores);
  const needsNormalization = maxRaw > 100 || minRaw < 0;

  const normalizedScores = needsNormalization
    ? rawScores.map((score) => (maxRaw === 0 ? 0 : (score / maxRaw) * 100))
    : rawScores.slice();

  const mean = average(normalizedScores);
  const med = median(normalizedScores);
  const std = standardDeviation(normalizedScores, mean);
  const highest = Math.max(...normalizedScores);
  const lowest = Math.min(...normalizedScores);
  const passCount = normalizedScores.filter((s) => s >= 60).length;

  const curvedScores = buildBellCurveScores(normalizedScores, mean, std, 80, 10);

  const students = rows.map((row, idx) => {
    const score = round2(clamp(normalizedScores[idx], 0, 100));
    const curvedScore = round2(clamp(curvedScores[idx], 0, 100));

    return {
      student: String(row[idColumn] ?? "").trim() || `Student ${idx + 1}`,
      score,
      letter: letterGrade(score),
      curvedScore,
      curvedLetter: letterGrade(curvedScore),
      curveChange: round2(curvedScore - score),
    };
  });

  students.sort((a, b) => b.score - a.score);

  const gradeDistribution = distribution(students.map((s) => s.letter));
  const curvedDistribution = distribution(students.map((s) => s.curvedLetter));
  const missedQuestions = questionMissInsights(rows, componentColumns);

  return {
    inputMode,
    idColumn,
    totalColumnUsed: useRecordedScores ? existingTotalColumn : "",
    componentColumns,
    students,
    stats: {
      studentCount: students.length,
      mean: round2(mean),
      median: round2(med),
      std: round2(std),
      highest: round2(highest),
      lowest: round2(lowest),
      passRate: round2((passCount / students.length) * 100),
      curvedMean: round2(average(students.map((s) => s.curvedScore))),
      needsNormalization,
      normalizationBase: round2(maxRaw),
    },
    gradeDistribution,
    curvedDistribution,
    missedQuestions,
  };
}

function normalizeInput(raw) {
  const matrix = parseCsv(raw);
  const nonEmptyRows = matrix.filter((row) => row.some((cell) => String(cell).trim() !== ""));
  if (nonEmptyRows.length === 0) {
    throw new Error("No student rows found.");
  }

  const firstRow = nonEmptyRows[0].map((cell) => String(cell).trim());
  if (looksLikeHeaderRow(firstRow)) {
    const normalized = normalizeMatrix(nonEmptyRows);
    return { ...normalized, inputMode: "full_csv" };
  }

  const withDefaultHeader = [DEFAULT_GEMINI_HEADERS, ...nonEmptyRows];
  const normalized = normalizeMatrix(withDefaultHeader);
  return { ...normalized, inputMode: "quick_rows" };
}

function looksLikeHeaderRow(firstRow) {
  const firstCellKey = normalizeHeaderKey(firstRow[0]);
  if (firstCellKey === "studentid") {
    return true;
  }

  const alphabeticCells = firstRow.filter((cell) => /[A-Za-z]/.test(String(cell))).length;
  const numericCells = firstRow.filter((cell) => {
    const text = String(cell).trim();
    return text !== "" && !Number.isNaN(Number(text));
  }).length;

  return alphabeticCells >= 3 && alphabeticCells > numericCells;
}

function normalizeMatrix(matrix) {
  const rawHeaders = matrix[0].map((h) => String(h).trim());
  const activeIndexes = rawHeaders
    .map((h, idx) => (h === "" ? -1 : idx))
    .filter((idx) => idx >= 0);

  if (activeIndexes.length === 0) {
    throw new Error("Header row is empty.");
  }

  const headers = activeIndexes.map((idx) => rawHeaders[idx]);
  const rows = matrix.slice(1)
    .map((row) => activeIndexes.map((idx) => row[idx] ?? ""))
    .filter((row) => row.some((cell) => String(cell).trim() !== ""))
    .map((row) => mapRow(headers, row));

  return { headers, rows };
}

function renderSummary(analysis) {
  const stats = analysis.stats;

  const modeNote = analysis.inputMode === "quick_rows"
    ? "Quick row mode detected: default Gemini columns were applied automatically. "
    : "";
  const sourceNote = analysis.totalColumnUsed
    ? `Using your provided total score column: ${analysis.totalColumnUsed}.`
    : `Using points from ${analysis.componentColumns.length} rubric columns to compute each student score.`;

  const normalizationNote = stats.needsNormalization
    ? ` Raw totals were converted to a 0-100 scale using the class top raw score (${stats.normalizationBase}).`
    : "";

  summaryNote.textContent = `${modeNote}${sourceNote}${normalizationNote}`;

  const kpis = [
    ["Average (Mean)", stats.mean],
    ["Median", stats.median],
    ["Std Dev", stats.std],
    ["Highest", stats.highest],
    ["Lowest", stats.lowest],
    ["Pass Rate", `${stats.passRate}%`],
    ["Bell Curve Avg", stats.curvedMean],
    ["Students", stats.studentCount],
  ];

  kpiGrid.innerHTML = "";
  kpis.forEach(([label, value]) => {
    const card = document.createElement("article");
    card.className = "kpi";
    card.innerHTML = `<div class="label">${label}</div><div class="value">${value}</div>`;
    kpiGrid.appendChild(card);
  });

  const gradeRows = gradeBands().map((band) => {
    const count = analysis.gradeDistribution[band] || 0;
    const curvedCount = analysis.curvedDistribution[band] || 0;
    return {
      Grade: band,
      Count: count,
      Percent: `${round2((count / stats.studentCount) * 100)}%`,
      "Bell Curve Count": curvedCount,
    };
  });
  renderTable(gradeDistTable, gradeRows);

  const missedRows = analysis.missedQuestions.slice(0, 10).map((q) => ({
    Question: q.question,
    "Avg Points": q.avgPoints,
    "Class Accuracy": `${q.accuracy}%`,
    "Miss Rate": `${q.missRate}%`,
  }));

  if (missedRows.length === 0) {
    missedTable.innerHTML = "";
    const fallback = document.createElement("caption");
    fallback.textContent = "Not enough per-question data to compute misses.";
    missedTable.appendChild(fallback);
  } else {
    renderTable(missedTable, missedRows);
  }
}

function renderResults(analysis) {
  const rows = analysis.students.map((student) => ({
    Student: student.student,
    Score: student.score,
    "Letter Grade": student.letter,
    "Bell Curve Score": student.curvedScore,
    "Bell Curve Grade": student.curvedLetter,
    "Curve Change": student.curveChange,
  }));

  renderTable(resultTable, rows, {
    classByColumn: {
      "Letter Grade": letterClass,
      "Bell Curve Grade": letterClass,
    },
  });
}

function renderTable(tableEl, rows, options = {}) {
  const classByColumn = options.classByColumn || {};
  tableEl.innerHTML = "";

  if (!rows || rows.length === 0) {
    return;
  }

  const headers = Object.keys(rows[0]);
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");

  headers.forEach((header) => {
    const th = document.createElement("th");
    th.textContent = header;
    headRow.appendChild(th);
  });

  thead.appendChild(headRow);
  tableEl.appendChild(thead);

  const tbody = document.createElement("tbody");
  rows.forEach((row) => {
    const tr = document.createElement("tr");

    headers.forEach((key) => {
      const td = document.createElement("td");
      const value = row[key];
      td.textContent = value === null || value === undefined ? "" : String(value);

      if (classByColumn[key]) {
        td.className = classByColumn[key](value);
      }

      tr.appendChild(td);
    });

    tbody.appendChild(tr);
  });

  tableEl.appendChild(tbody);
}

function questionMissInsights(rows, componentColumns) {
  const questionColumns = componentColumns.filter((col) => !/(total|score|overall|final|grade)/i.test(col));

  const insights = [];
  questionColumns.forEach((col) => {
    const values = rows.map((row) => toNumber(row[col]));
    const maxValue = Math.max(...values);
    if (maxValue <= 0) {
      return;
    }

    const avgPoints = average(values);
    const accuracy = clamp((avgPoints / maxValue) * 100, 0, 100);
    const missRate = 100 - accuracy;

    insights.push({
      question: col,
      avgPoints: round2(avgPoints),
      accuracy: round2(accuracy),
      missRate: round2(missRate),
    });
  });

  insights.sort((a, b) => b.missRate - a.missRate);
  return insights;
}

function guessIdColumn(headerList) {
  return headerList.find((h) => /^student[_\s-]?id$/i.test(h))
    || headerList.find((h) => /id/i.test(h))
    || headerList[0];
}

function guessExistingTotalColumn(headers, rows) {
  const priorityKeys = [
    "totalscore",
    "finalscore",
    "overallscore",
    "overalltotal",
    "grandtotal",
    "finaltotal",
  ];

  for (const key of priorityKeys) {
    const match = headers.find((h) => normalizeHeaderKey(h) === key);
    if (match && hasAnyNumericValue(rows, match)) {
      return match;
    }
  }

  return "";
}

function isMostlyNumeric(rows, column) {
  let nonEmpty = 0;
  let numeric = 0;

  rows.forEach((row) => {
    const value = String(row[column] ?? "").trim();
    if (value === "") {
      return;
    }
    nonEmpty += 1;
    if (!Number.isNaN(Number(value))) {
      numeric += 1;
    }
  });

  if (nonEmpty === 0) {
    return false;
  }

  return numeric / nonEmpty >= 0.8;
}

function distribution(grades) {
  const dist = {};
  gradeBands().forEach((band) => {
    dist[band] = 0;
  });

  grades.forEach((grade) => {
    if (dist[grade] !== undefined) {
      dist[grade] += 1;
    }
  });

  return dist;
}

function letterGrade(score) {
  if (score >= 90) return "A";
  if (score >= 85) return "B+";
  if (score >= 80) return "B";
  if (score >= 75) return "C+";
  if (score >= 70) return "C";
  if (score >= 65) return "D+";
  if (score >= 60) return "D";
  return "F";
}

function gradeBands() {
  return ["A", "B+", "B", "C+", "C", "D+", "D", "F"];
}

function letterClass(letter) {
  if (letter === "A" || letter === "B+" || letter === "B") return "good";
  if (letter === "C+" || letter === "C" || letter === "D+" || letter === "D") return "warn";
  if (letter === "F") return "bad";
  return "";
}

function buildBellCurveScores(scores, mean, std, targetMean, targetStd) {
  if (std === 0) {
    return scores.slice();
  }

  return scores.map((score) => targetMean + ((score - mean) / std) * targetStd);
}

function normalizeHeaderKey(header) {
  return String(header ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function hasAnyNumericValue(rows, column) {
  return rows.some((row) => parseOptionalNumber(row[column]) !== null);
}

function preprocessCsvInput(rawText) {
  const trimmed = String(rawText ?? "").trim();
  if (!trimmed) {
    return "";
  }

  const withoutFences = trimmed
    .replace(/^```[a-zA-Z]*\n/, "")
    .replace(/\n```$/, "")
    .trim();

  const wrappedInDoubleQuotes = withoutFences.startsWith("\"") && withoutFences.endsWith("\"");
  if (wrappedInDoubleQuotes) {
    const unwrapped = withoutFences.slice(1, -1).trim();
    if (unwrapped.includes(",")) {
      return unwrapped;
    }
  }

  return withoutFences;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      continue;
    }

    if (char === ",") {
      row.push(cell);
      cell = "";
      continue;
    }

    if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }

    if (char === "\r") {
      continue;
    }

    cell += char;
  }

  row.push(cell);
  rows.push(row);

  const width = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => {
    if (r.length < width) {
      return [...r, ...Array(width - r.length).fill("")];
    }
    return r;
  });
}

function mapRow(headers, values) {
  const row = {};
  headers.forEach((header, idx) => {
    row[header] = values[idx] ?? "";
  });
  return row;
}

function toNumber(value) {
  const n = Number(String(value).trim());
  return Number.isFinite(n) ? n : 0;
}

function parseOptionalNumber(value) {
  const text = String(value ?? "").trim();
  if (text === "") {
    return null;
  }
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

function average(values) {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function median(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }

  return sorted[mid];
}

function standardDeviation(values, mean) {
  if (values.length === 0) return 0;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function toCsv(rows) {
  const keys = Object.keys(rows[0]);
  const lines = [keys.join(",")];

  rows.forEach((row) => {
    const values = keys.map((key) => escapeCsvCell(row[key]));
    lines.push(values.join(","));
  });

  return `${lines.join("\n")}\n`;
}

function escapeCsvCell(value) {
  if (value === null || value === undefined) {
    return "";
  }

  const text = String(value);
  if (text.includes(",") || text.includes('"') || text.includes("\n")) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}
