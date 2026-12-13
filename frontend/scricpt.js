(() => {
  "use strict";

  const API_URL = "https://mental-health-score-ssqi.onrender.com/predict";
  const HISTORY_KEY = "mindmetric_prediction_history_v1";
  const MAX_HISTORY = 25;
  const FIELD_LABELS = {
    age: "Age",
    gender: "Gender",
    country: "Country",
    academic_level: "Academic level",
    most_used_platform: "Most used platform",
    purpose_of_use: "Purpose of use",
    avg_daily_usage_hours: "Average daily usage",
    daily_unlocks: "Daily unlocks",
    study_hours: "Study hours",
    physical_activity_hours: "Physical activity",
    sleep_hours_per_night: "Sleep per night",
    stress_level: "Stress level",
  };
  const STRING_FIELDS = [
    "gender", "country", "academic_level", "most_used_platform", "purpose_of_use", "stress_level",
  ];
  const NUMERIC_FIELDS = [
    "age", "avg_daily_usage_hours", "daily_unlocks", "study_hours",
    "physical_activity_hours", "sleep_hours_per_night",
  ];
  const ALLOWED_VALUES = {
    gender: ["Male", "Female"],
    academic_level: ["Undergraduate", "Graduate", "High School"],
    most_used_platform: ["Facebook", "LinkedIn", "Instagram", "Snapchat", "Twitter", "YouTube", "TikTok", "LINE", "KakaoTalk", "VKontakte", "WhatsApp", "WeChat"],
    purpose_of_use: ["Networking", "Education", "Entertainment", "News"],
    stress_level: ["Medium", "Low", "Very High", "High"],
  };

  const menuButton = document.querySelector(".menu-toggle");
  const primaryNav = document.getElementById("primary-nav");
  if (menuButton && primaryNav) {
    menuButton.addEventListener("click", () => {
      const open = menuButton.getAttribute("aria-expanded") !== "true";
      menuButton.setAttribute("aria-expanded", String(open));
      menuButton.setAttribute("aria-label", open ? "Close navigation menu" : "Open navigation menu");
      primaryNav.classList.toggle("is-open", open);
    });
    primaryNav.addEventListener("click", (event) => {
      if (event.target.closest("a")) {
        menuButton.setAttribute("aria-expanded", "false");
        menuButton.setAttribute("aria-label", "Open navigation menu");
        primaryNav.classList.remove("is-open");
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && primaryNav.classList.contains("is-open")) {
        menuButton.setAttribute("aria-expanded", "false");
        menuButton.setAttribute("aria-label", "Open navigation menu");
        primaryNav.classList.remove("is-open");
        menuButton.focus();
      }
    });
  }

  const yearNode = document.querySelector("[data-current-year]");
  if (yearNode) yearNode.textContent = String(new Date().getFullYear());

  if (document.body.dataset.page !== "dashboard") return;

  const form = document.getElementById("predict-form");
  const submitButton = document.getElementById("submit-btn");
  const resetButton = document.getElementById("reset-btn");
  const notice = document.getElementById("notice-banner");
  const scoreNumber = document.getElementById("score-number");
  const resultCaption = document.getElementById("result-caption");
  const resultStateLabel = document.getElementById("result-state-label");
  const resultTime = document.getElementById("result-time");
  const resultCard = document.querySelector(".result-card");
  const chartCanvas = document.getElementById("input-chart");
  const chartEmpty = document.getElementById("chart-empty");
  const profileSummary = document.getElementById("profile-summary");
  const historyRows = document.getElementById("history-rows");
  const historyEmpty = document.getElementById("history-empty");
  const historyCount = document.getElementById("history-count");
  const clearHistoryButton = document.getElementById("clear-history-btn");
  const detailsDialog = document.getElementById("history-dialog");
  const closeDialogButton = document.getElementById("dialog-close-btn");
  let isSubmitting = false;
  let chart = null;
  let history = readHistory();

  const setNotice = (message, kind = "error") => {
    notice.textContent = message;
    notice.dataset.kind = kind;
    notice.hidden = false;
    notice.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  const clearNotice = () => {
    notice.hidden = true;
    notice.textContent = "";
    delete notice.dataset.kind;
  };

  function readHistory() {
    try {
      const parsed = JSON.parse(window.localStorage.getItem(HISTORY_KEY) || "[]");
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(isValidRecord).slice(0, MAX_HISTORY);
    } catch {
      return [];
    }
  }

  function isValidRecord(record) {
    if (!record || typeof record !== "object") return false;
    if (typeof record.id !== "string" || typeof record.createdAt !== "string") return false;
    if (!Number.isFinite(Date.parse(record.createdAt)) || !Number.isFinite(record.score)) return false;
    const inputs = record.inputs;
    if (!inputs || typeof inputs !== "object") return false;
    return [...STRING_FIELDS].every((key) => typeof inputs[key] === "string")
      && [...NUMERIC_FIELDS].every((key) => typeof inputs[key] === "number" && Number.isFinite(inputs[key]));
  }

  function persistHistory() {
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, MAX_HISTORY)));
      return true;
    } catch {
      return false;
    }
  }

  function getField(name) {
    return form.elements.namedItem(name);
  }

  function showFieldError(name, message) {
    const field = form.querySelector(`[data-field="${name}"]`);
    const error = document.getElementById(`${name}-error`);
    const input = getField(name);
    if (!field || !error || !input) return;
    field.classList.add("has-error");
    input.setAttribute("aria-invalid", "true");
    error.textContent = message;
  }

  function clearFieldError(name) {
    const field = form.querySelector(`[data-field="${name}"]`);
    const error = document.getElementById(`${name}-error`);
    const input = getField(name);
    if (!field || !error || !input) return;
    field.classList.remove("has-error");
    input.removeAttribute("aria-invalid");
    error.textContent = "";
  }

  function clearAllErrors() {
    [...STRING_FIELDS, ...NUMERIC_FIELDS].forEach(clearFieldError);
  }

  function collectPayload() {
    const readNumber = (name) => getField(name).value === "" ? NaN : Number(getField(name).value);
    return {
      age: readNumber("age"),
      gender: getField("gender").value,
      // Preserve the country exactly as entered; the backend handles grouping.
      country: getField("country").value,
      academic_level: getField("academic_level").value,
      most_used_platform: getField("most_used_platform").value,
      purpose_of_use: getField("purpose_of_use").value,
      avg_daily_usage_hours: readNumber("avg_daily_usage_hours"),
      daily_unlocks: readNumber("daily_unlocks"),
      study_hours: readNumber("study_hours"),
      physical_activity_hours: readNumber("physical_activity_hours"),
      sleep_hours_per_night: readNumber("sleep_hours_per_night"),
      stress_level: getField("stress_level").value,
    };
  }

  function validatePayload(payload) {
    const errors = [];
    const requiredStrings = ["gender", "country", "academic_level", "most_used_platform", "purpose_of_use", "stress_level"];
    requiredStrings.forEach((name) => {
      const value = payload[name];
      if (typeof value !== "string" || value.trim() === "") {
        errors.push([name, "This field is required."]);
      } else if (ALLOWED_VALUES[name] && !ALLOWED_VALUES[name].includes(value)) {
        errors.push([name, "Choose one of the values listed by the API."]);
      }
    });

    const numericRules = {
      age: { min: 10, max: 100, integer: true, range: "Enter a whole number from 10 to 100." },
      avg_daily_usage_hours: { min: 0, max: 24, range: "Enter a value from 0 to 24 hours." },
      daily_unlocks: { min: 0, integer: true, range: "Enter a whole number of 0 or more." },
      study_hours: { min: 0, max: 24, range: "Enter a value from 0 to 24 hours." },
      physical_activity_hours: { min: 0, max: 24, range: "Enter a value from 0 to 24 hours." },
      sleep_hours_per_night: { min: 0, max: 24, range: "Enter a value from 0 to 24 hours." },
    };
    Object.entries(numericRules).forEach(([name, rule]) => {
      const value = payload[name];
      if (!Number.isFinite(value)) {
        errors.push([name, "This field is required and must be a valid number."]);
      } else if (value < rule.min || (rule.max !== undefined && value > rule.max) || (rule.integer && !Number.isInteger(value))) {
        errors.push([name, rule.range]);
      }
    });
    return errors;
  }

  function applyServerErrors(detail) {
    if (!Array.isArray(detail)) return false;
    let found = false;
    detail.forEach((item) => {
      const fieldName = Array.isArray(item?.loc) ? item.loc[item.loc.length - 1] : "";
      if ([...STRING_FIELDS, ...NUMERIC_FIELDS].includes(fieldName)) {
        showFieldError(fieldName, typeof item.msg === "string" ? item.msg : "The API rejected this value.");
        found = true;
      }
    });
    return found;
  }

  function setLoading(loading) {
    isSubmitting = loading;
    submitButton.disabled = loading;
    submitButton.classList.toggle("is-loading", loading);
    submitButton.setAttribute("aria-busy", String(loading));
    submitButton.querySelector(".button-label").textContent = loading ? "Requesting prediction…" : "Submit prediction";
  }

  function formatScore(score) {
    return Number.isInteger(score) ? String(score) : String(Number(score.toFixed(2)));
  }

  function animateScore(score) {
    const targetText = formatScore(score);
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion || !Number.isFinite(score) || score === 0) {
      scoreNumber.textContent = targetText;
      return;
    }
    const startedAt = performance.now();
    const duration = 620;
    const renderFrame = (now) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = score * eased;
      scoreNumber.textContent = progress === 1 ? targetText : formatScore(current);
      if (progress < 1) requestAnimationFrame(renderFrame);
    };
    requestAnimationFrame(renderFrame);
  }

  function formatDate(dateString, options = { dateStyle: "medium", timeStyle: "short" }) {
    const date = new Date(dateString);
    return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(undefined, options).format(date) : "Date unavailable";
  }

  function renderResult(score, createdAt) {
    resultCard.classList.add("has-result");
    animateScore(score);
    resultCaption.textContent = "Numerical value returned by the prediction API. No score range or health category is assumed.";
    resultStateLabel.textContent = "Prediction received";
    resultStateLabel.previousElementSibling?.classList.add("meta-dot-success");
    resultTime.textContent = formatDate(createdAt, { dateStyle: "medium" });
  }

  function renderSummary(inputs) {
    const fragment = document.createDocumentFragment();
    const list = document.createElement("dl");
    list.className = "summary-grid";
    Object.entries(FIELD_LABELS).forEach(([key, label]) => {
      const item = document.createElement("div");
      item.className = "summary-item";
      const term = document.createElement("dt");
      term.textContent = label;
      const value = document.createElement("dd");
      value.textContent = String(inputs[key]);
      item.append(term, value);
      list.append(item);
    });
    fragment.append(list);
    profileSummary.replaceChildren(fragment);
  }

  function renderChart(inputs) {
    const chartValues = [
      inputs.avg_daily_usage_hours,
      inputs.study_hours,
      inputs.physical_activity_hours,
      inputs.sleep_hours_per_night,
    ];
    chartEmpty.hidden = true;
    if (typeof window.Chart !== "function") {
      chartEmpty.hidden = false;
      chartEmpty.textContent = "The chart library could not be loaded. The submitted values are still available in the profile summary.";
      return;
    }
    if (chart) {
      chart.data.datasets[0].data = chartValues;
      chart.update();
      return;
    }
    chart = new window.Chart(chartCanvas, {
      type: "bar",
      data: {
        labels: ["Platform use", "Study", "Activity", "Sleep"],
        datasets: [{
          label: "Entered hours",
          data: chartValues,
          backgroundColor: ["#3c8067", "#78a88a", "#accd9a", "#597b70"],
          borderRadius: 5,
          borderSkipped: false,
          barThickness: 17,
        }],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 550 },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (context) => ` ${context.parsed.x} hours` } },
        },
        scales: {
          x: { beginAtZero: true, max: 24, grid: { color: "#edf1ed" }, border: { display: false }, ticks: { color: "#849188", font: { size: 9 }, stepSize: 6 } },
          y: { grid: { display: false }, border: { display: false }, ticks: { color: "#64746b", font: { size: 9 } } },
        },
      },
    });
  }

  function profileDescription(inputs) {
    return `${inputs.age} years · ${inputs.academic_level} · ${inputs.most_used_platform} · ${inputs.stress_level} stress`;
  }

  function renderHistory() {
    const fragment = document.createDocumentFragment();
    history.forEach((record) => {
      const row = document.createElement("tr");
      const dateCell = document.createElement("td");
      dateCell.textContent = formatDate(record.createdAt);
      const scoreCell = document.createElement("td");
      scoreCell.textContent = formatScore(record.score);
      const summaryCell = document.createElement("td");
      summaryCell.textContent = profileDescription(record.inputs);
      const actionCell = document.createElement("td");
      const viewButton = document.createElement("button");
      viewButton.className = "history-action";
      viewButton.type = "button";
      viewButton.textContent = "View details";
      viewButton.dataset.historyId = record.id;
      viewButton.setAttribute("aria-label", `View prediction details from ${formatDate(record.createdAt)}`);
      actionCell.append(viewButton);
      row.append(dateCell, scoreCell, summaryCell, actionCell);
      fragment.append(row);
    });
    historyRows.replaceChildren(fragment);
    historyEmpty.hidden = history.length > 0;
    clearHistoryButton.disabled = history.length === 0;
    historyCount.textContent = `${history.length} ${history.length === 1 ? "record" : "records"} saved`;
  }

  function openDetails(record) {
    if (!record) return;
    document.getElementById("dialog-score").textContent = formatScore(record.score);
    document.getElementById("dialog-date").textContent = formatDate(record.createdAt);
    const fields = document.getElementById("dialog-fields");
    const fragment = document.createDocumentFragment();
    Object.entries(FIELD_LABELS).forEach(([key, label]) => {
      const wrapper = document.createElement("div");
      const term = document.createElement("dt");
      const value = document.createElement("dd");
      term.textContent = label;
      value.textContent = String(record.inputs[key]);
      wrapper.append(term, value);
      fragment.append(wrapper);
    });
    fields.replaceChildren(fragment);
    if (typeof detailsDialog.showModal === "function") detailsDialog.showModal();
    else detailsDialog.setAttribute("open", "");
  }

  function addHistory(inputs, score) {
    const record = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      createdAt: new Date().toISOString(),
      inputs: { ...inputs },
      score,
    };
    history = [record, ...history].slice(0, MAX_HISTORY);
    const saved = persistHistory();
    renderHistory();
    return { record, saved };
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    clearAllErrors();
    clearNotice();

    const payload = collectPayload();
    const validationErrors = validatePayload(payload);
    if (validationErrors.length) {
      validationErrors.forEach(([name, message]) => showFieldError(name, message));
      const firstInvalid = getField(validationErrors[0][0]);
      firstInvalid?.focus();
      setNotice("Review the marked fields and correct them before submitting.", "error");
      return;
    }

    setLoading(true);
    resultStateLabel.textContent = "Contacting prediction API";
    resultCaption.textContent = "Waiting for the model server to return a score.";
    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const responseBody = await response.json().catch(() => null);
      if (response.status === 422) {
        const matched = responseBody && applyServerErrors(responseBody.detail);
        setNotice(matched
          ? "The FastAPI validation rejected one or more fields. Review the messages beside the marked inputs."
          : "The API rejected this submission. Review the inputs and try again.", "error");
        resultStateLabel.textContent = "Input needs review";
        resultCaption.textContent = "The server did not return a prediction.";
        return;
      }
      if (!response.ok) {
        resultStateLabel.textContent = "Prediction failed";
        resultCaption.textContent = "The server did not return a prediction.";
        setNotice(`Prediction request failed (HTTP ${response.status}). The server could not generate a score; check the FastAPI logs for details.`, "error");
        return;
      }

      const score = responseBody?.predicted_mental_health_score;
      if (typeof score !== "number" || !Number.isFinite(score)) {
        resultStateLabel.textContent = "Invalid API response";
        resultCaption.textContent = "The response did not contain a valid numerical score.";
        setNotice("The API response did not include a valid predicted_mental_health_score value.", "error");
        return;
      }

      const createdAt = new Date().toISOString();
      renderResult(score, createdAt);
      renderSummary(payload);
      renderChart(payload);
      const { saved } = addHistory(payload, score);
      setNotice(saved
        ? "Prediction received from the API and saved to this browser’s local history."
        : "Prediction received from the API. Browser storage is unavailable, so this result was not saved to history.", saved ? "success" : "info");
    } catch {
      resultStateLabel.textContent = "Server unavailable";
      resultCaption.textContent = "No prediction was received. Start the FastAPI server and try again.";
      setNotice("Unable to connect to the prediction server. Please ensure the FastAPI backend is running.", "error");
    } finally {
      setLoading(false);
    }
  });

  form.addEventListener("input", (event) => {
    const name = event.target?.name;
    if (name && FIELD_LABELS[name]) clearFieldError(name);
  });
  form.addEventListener("change", (event) => {
    const name = event.target?.name;
    if (name && FIELD_LABELS[name]) clearFieldError(name);
  });

  resetButton.addEventListener("click", () => {
    window.setTimeout(() => {
      clearAllErrors();
      clearNotice();
      resultCard.classList.remove("has-result");
      scoreNumber.textContent = "—";
      resultCaption.textContent = "Your returned score will appear here after a successful prediction.";
      resultStateLabel.textContent = "Waiting for input";
      resultStateLabel.previousElementSibling?.classList.remove("meta-dot-success");
      resultTime.textContent = "";
      profileSummary.innerHTML = "<div class=\"summary-empty\"><span class=\"summary-empty-icon\" aria-hidden=\"true\">＋</span><p>Your submitted values will be summarized here.</p></div>";
      if (chart) {
        chart.destroy();
        chart = null;
      }
      chartEmpty.textContent = "Submit a valid profile to view its input summary.";
      chartEmpty.hidden = false;
    }, 0);
  });

  historyRows.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-history-id]");
    if (!button) return;
    const record = history.find((item) => item.id === button.dataset.historyId);
    openDetails(record);
  });

  clearHistoryButton.addEventListener("click", () => {
    if (!history.length || !window.confirm("Clear all locally saved prediction history from this browser?")) return;
    history = [];
    try {
      window.localStorage.removeItem(HISTORY_KEY);
      clearNotice();
    } catch {
      setNotice("History was cleared from this page, but browser storage could not be updated.", "info");
    }
    renderHistory();
  });

  closeDialogButton.addEventListener("click", () => detailsDialog.close?.());
  detailsDialog.addEventListener("click", (event) => {
    if (event.target === detailsDialog) detailsDialog.close?.();
  });
  detailsDialog.addEventListener("close", () => closeDialogButton.focus());

  renderHistory();
})();
