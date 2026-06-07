(() => {
  "use strict";

  const STORAGE_KEY = "nareva-hse-checklist-v2-assessment";
  const SCHEMA_VERSION = 1;
  const STATUS_VALUES = ["OBLIGATOIRE", "REQUIS", "CONDITIONNEL"];
  const state = {
    activeStatus: "ALL",
    query: "",
    assessment: {
      version: SCHEMA_VERSION,
      updatedAt: null,
      fields: {},
      items: {},
      decision: null
    }
  };

  const normalize = (value) =>
    String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("fr")
      .replace(/\s+/g, " ")
      .trim();

  const text = (element) => (element ? element.textContent.trim() : "");
  const html = (element) => (element ? element.innerHTML : "");

  function parseChecklist() {
    return [...document.querySelectorAll(".section")].flatMap((section, sectionIndex) => {
      const sectionNumber = text(section.querySelector(".section-num"));
      const sectionTitle = text(section.querySelector(".section-title"));

      return [...section.querySelectorAll("tbody > tr")].map((row, rowIndex) => {
        const cells = [...row.children];
        const id = `s${String(sectionIndex + 1).padStart(2, "0")}-r${String(rowIndex + 1).padStart(2, "0")}`;
        const item = {
          id,
          sectionNumber,
          sectionTitle,
          sectionIndex,
          rowIndex,
          document: text(cells[1]),
          documentHtml: html(cells[1]),
          status: text(cells[2]),
          statusHtml: html(cells[2]),
          timing: text(cells[3]),
          timingHtml: html(cells[3]),
          quote: text(cells[4]),
          quoteHtml: html(cells[4]),
          reference: text(cells[5]),
          referenceHtml: html(cells[5]),
          sourceRowHtml: row.innerHTML,
          searchText: normalize(
            [sectionNumber, sectionTitle, ...cells.slice(1).map((cell) => text(cell))].join(" ")
          ),
          row,
          section
        };

        row.dataset.itemId = id;
        row.classList.add("checklist-row");
        return item;
      });
    });
  }

  const checklist = parseChecklist();
  window.NAREVA_CHECKLIST_DATA = checklist.map(({ row, section, searchText, ...item }) => ({ ...item }));

  function createInterface() {
    const toolbar = document.createElement("div");
    toolbar.className = "app-toolbar no-print";
    toolbar.innerHTML = `
      <div class="app-brand">
        <strong>Évaluation de conformité</strong>
        <span>PR.HSE.05 · FORM-HSE-DC-02 · sauvegarde locale automatique</span>
      </div>
      <div class="app-search-wrap">
        <input class="app-search" id="checklist-search" type="search"
          placeholder="Rechercher un document, délai, extrait, page ou référence…"
          aria-label="Rechercher dans la checklist">
        <button class="search-clear" type="button" aria-label="Effacer la recherche" title="Effacer">×</button>
      </div>
      <div class="app-actions">
        <button class="app-button" type="button" data-action="save">Enregistrer</button>
        <button class="app-button" type="button" data-action="export">Exporter JSON</button>
        <button class="app-button" type="button" data-action="import">Importer JSON</button>
        <button class="app-button primary" type="button" data-action="print">Imprimer</button>
        <input id="assessment-import" type="file" accept="application/json,.json" hidden>
      </div>
    `;

    const dashboard = document.createElement("section");
    dashboard.className = "app-dashboard no-print";
    dashboard.setAttribute("aria-label", "Tableau de bord de conformité");
    dashboard.innerHTML = `
      <div class="dashboard-heading">
        <h2>Tableau de bord interactif</h2>
        <span class="save-state" id="save-state">Prêt</span>
      </div>
      <div class="dashboard-grid">
        <div class="metric-card">
          <span class="metric-label">Total items</span>
          <strong class="metric-value" data-metric="total">0</strong>
        </div>
        <div class="metric-card">
          <span class="metric-label">Completed items</span>
          <strong class="metric-value" data-metric="completed">0</strong>
        </div>
        <div class="metric-card">
          <span class="metric-label">Remaining items</span>
          <strong class="metric-value" data-metric="remaining">0</strong>
        </div>
        <div class="metric-card">
          <span class="metric-label">Completion percentage</span>
          <strong class="metric-value" data-metric="percentage">0%</strong>
        </div>
        <div class="metric-card score">
          <span class="metric-label">Compliance score</span>
          <strong class="metric-value" data-metric="score">0%</strong>
        </div>
      </div>
      <div class="progress-track" aria-hidden="true"><div class="progress-fill"></div></div>
      <div class="status-dashboard"></div>
      <div class="filter-bar" aria-label="Filtres par statut">
        <span class="filter-label">Filtrer</span>
        <button class="filter-button" type="button" data-filter="ALL" aria-pressed="true">TOUS</button>
        ${STATUS_VALUES.map(
          (status) =>
            `<button class="filter-button" type="button" data-filter="${status}" aria-pressed="false">${status}</button>`
        ).join("")}
        <span class="results-count" aria-live="polite"></span>
      </div>
    `;

    const noResults = document.createElement("div");
    noResults.className = "no-results no-print";
    noResults.textContent = "Aucune exigence ne correspond à la recherche et au filtre actifs.";

    const printSummary = document.createElement("section");
    printSummary.className = "print-summary";
    printSummary.setAttribute("aria-label", "Statistiques de réalisation pour impression");

    const toastRegion = document.createElement("div");
    toastRegion.className = "toast-region no-print";
    toastRegion.setAttribute("aria-live", "polite");

    document.body.prepend(toolbar);
    const header = document.querySelector("body > header");
    header.insertAdjacentElement("afterend", dashboard);
    const signatures = document.querySelector(".sig-block");
    signatures.insertAdjacentElement("beforebegin", printSummary);
    printSummary.insertAdjacentElement("beforebegin", noResults);
    document.body.append(toastRegion);

    return { toolbar, dashboard, noResults, printSummary, toastRegion };
  }

  const ui = createInterface();

  function loadAssessment() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved);
      if (!parsed || typeof parsed !== "object") return;
      state.assessment = {
        version: SCHEMA_VERSION,
        updatedAt: parsed.updatedAt || null,
        fields: parsed.fields && typeof parsed.fields === "object" ? parsed.fields : {},
        items: parsed.items && typeof parsed.items === "object" ? parsed.items : {},
        decision: parsed.decision || null
      };
    } catch {
      notify("La sauvegarde locale n’a pas pu être lue.");
    }
  }

  function saveAssessment(showNotice = false) {
    state.assessment.updatedAt = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.assessment));
    updateSaveState();
    if (showNotice) notify("Évaluation enregistrée localement.");
  }

  function updateSaveState() {
    const target = document.querySelector("#save-state");
    if (!state.assessment.updatedAt) {
      target.textContent = "Prêt";
      return;
    }
    const date = new Date(state.assessment.updatedAt);
    target.textContent = `Sauvegardé ${date.toLocaleString("fr-FR")}`;
  }

  function ensureItemState(id) {
    if (!state.assessment.items[id]) {
      state.assessment.items[id] = { completed: false, comment: "" };
    }
    return state.assessment.items[id];
  }

  function enhanceRows() {
    checklist.forEach((item) => {
      const itemState = ensureItemState(item.id);
      const checkbox = item.row.querySelector(".cb-cell .cb");
      checkbox.setAttribute("role", "checkbox");
      checkbox.setAttribute("tabindex", "0");
      checkbox.setAttribute("aria-label", `Valider : ${item.document}`);
      checkbox.setAttribute("aria-checked", String(Boolean(itemState.completed)));

      const tools = document.createElement("div");
      tools.className = "row-tools no-print";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "comment-toggle";
      toggle.textContent = "Commentaire";
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-controls", `${item.id}-comment`);
      tools.append(toggle);
      item.row.children[1].append(tools);

      const commentRow = document.createElement("tr");
      commentRow.className = "comment-row";
      commentRow.dataset.itemId = item.id;
      commentRow.id = `${item.id}-comment`;
      commentRow.innerHTML = `
        <td colspan="6">
          <label for="${item.id}-comment-input">Commentaire — ${escapeHtml(item.document)}</label>
          <textarea class="comment-input" id="${item.id}-comment-input"
            aria-label="Commentaire pour ${escapeHtml(item.document)}"></textarea>
        </td>
      `;
      item.row.insertAdjacentElement("afterend", commentRow);
      const input = commentRow.querySelector("textarea");
      input.value = itemState.comment || "";
      toggle.classList.toggle("has-comment", Boolean(input.value.trim()));
      commentRow.classList.toggle("has-print-comment", Boolean(input.value.trim()));

      const toggleCompleted = () => {
        itemState.completed = !itemState.completed;
        applyItemState(item);
        saveAssessment();
        updateDashboard();
      };

      checkbox.addEventListener("click", toggleCompleted);
      checkbox.addEventListener("keydown", (event) => {
        if (event.key === " " || event.key === "Enter") {
          event.preventDefault();
          toggleCompleted();
        }
      });

      toggle.addEventListener("click", () => {
        const open = !commentRow.classList.contains("is-open");
        commentRow.classList.toggle("is-open", open);
        toggle.setAttribute("aria-expanded", String(open));
        if (open) input.focus();
      });

      input.addEventListener("input", () => {
        itemState.comment = input.value;
        toggle.classList.toggle("has-comment", Boolean(input.value.trim()));
        commentRow.classList.toggle("has-print-comment", Boolean(input.value.trim()));
        saveAssessment();
      });

      item.commentRow = commentRow;
      item.commentInput = input;
      item.commentToggle = toggle;
      applyItemState(item);
    });
  }

  function applyItemState(item) {
    const itemState = ensureItemState(item.id);
    const checkbox = item.row.querySelector(".cb-cell .cb");
    checkbox.setAttribute("aria-checked", String(Boolean(itemState.completed)));
    item.row.classList.toggle("is-complete", Boolean(itemState.completed));
  }

  function enhanceIdentityFields() {
    document.querySelectorAll(".identity-field").forEach((field, index) => {
      const label = text(field.querySelector("label"));
      const line = field.querySelector(".field-line");
      const key = `identity-${index}-${normalize(label).replace(/\s+/g, "-")}`;
      line.contentEditable = "true";
      line.setAttribute("role", "textbox");
      line.setAttribute("aria-label", label);
      line.dataset.fieldKey = key;
      line.textContent = state.assessment.fields[key] || "";
      line.addEventListener("input", () => {
        state.assessment.fields[key] = line.textContent;
        saveAssessment();
      });
      line.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          line.blur();
        }
      });
    });
  }

  function enhanceDecision() {
    const decisionBoxes = [...document.querySelectorAll(".sig-box:last-child .cb")];
    const values = ["authorized", "blocked"];

    decisionBoxes.forEach((checkbox, index) => {
      const value = values[index];
      checkbox.setAttribute("role", "checkbox");
      checkbox.setAttribute("tabindex", "0");
      checkbox.setAttribute("aria-checked", String(state.assessment.decision === value));

      const select = () => {
        state.assessment.decision = state.assessment.decision === value ? null : value;
        decisionBoxes.forEach((box, boxIndex) => {
          box.setAttribute("aria-checked", String(state.assessment.decision === values[boxIndex]));
        });
        saveAssessment();
      };

      checkbox.addEventListener("click", select);
      checkbox.addEventListener("keydown", (event) => {
        if (event.key === " " || event.key === "Enter") {
          event.preventDefault();
          select();
        }
      });
    });
  }

  function updateDashboard() {
    const total = checklist.length;
    const completed = checklist.filter((item) => ensureItemState(item.id).completed).length;
    const remaining = total - completed;
    const percentage = total ? Math.round((completed / total) * 100) : 0;
    const obligatoryItems = checklist.filter((item) => item.status === "OBLIGATOIRE");
    const obligatoryCompleted = obligatoryItems.filter((item) => ensureItemState(item.id).completed).length;
    const complianceScore = obligatoryItems.length
      ? Math.round((obligatoryCompleted / obligatoryItems.length) * 100)
      : percentage;

    setMetric("total", total);
    setMetric("completed", completed);
    setMetric("remaining", remaining);
    setMetric("percentage", `${percentage}%`);
    setMetric("score", `${complianceScore}%`);
    document.querySelector(".progress-fill").style.width = `${percentage}%`;

    const statusDashboard = document.querySelector(".status-dashboard");
    statusDashboard.innerHTML = STATUS_VALUES.map((status) => {
      const statusItems = checklist.filter((item) => item.status === status);
      const done = statusItems.filter((item) => ensureItemState(item.id).completed).length;
      const statusPercentage = statusItems.length ? Math.round((done / statusItems.length) * 100) : 0;
      return `
        <div class="status-card" data-status="${status}">
          <strong>${status}</strong>
          <span>${done} / ${statusItems.length}</span>
          <div class="status-progress" title="${statusPercentage}%"><i style="width:${statusPercentage}%"></i></div>
        </div>
      `;
    }).join("");

    ui.printSummary.innerHTML = `
      <h2>Statistiques de réalisation</h2>
      <div class="print-summary-grid">
        <div class="print-summary-item"><span>Total items</span><strong>${total}</strong></div>
        <div class="print-summary-item"><span>Completed items</span><strong>${completed}</strong></div>
        <div class="print-summary-item"><span>Remaining items</span><strong>${remaining}</strong></div>
        <div class="print-summary-item"><span>Completion percentage</span><strong>${percentage}%</strong></div>
        <div class="print-summary-item"><span>Compliance score</span><strong>${complianceScore}%</strong></div>
      </div>
      <div class="print-status-line">${STATUS_VALUES.map((status) => {
        const items = checklist.filter((item) => item.status === status);
        const done = items.filter((item) => ensureItemState(item.id).completed).length;
        return `${status} : ${done} / ${items.length}`;
      }).join(" · ")}</div>
    `;
  }

  function setMetric(name, value) {
    document.querySelector(`[data-metric="${name}"]`).textContent = value;
  }

  function applyFilters() {
    let visible = 0;
    checklist.forEach((item) => {
      const matchesStatus = state.activeStatus === "ALL" || item.status === state.activeStatus;
      const matchesQuery = !state.query || item.searchText.includes(normalize(state.query));
      const show = matchesStatus && matchesQuery;
      item.row.classList.toggle("is-filtered", !show);
      item.commentRow.classList.toggle("is-filtered", !show);
      if (show) visible += 1;
    });

    document.querySelectorAll(".section").forEach((section) => {
      const hasVisibleRow = [...section.querySelectorAll(".checklist-row")].some(
        (row) => !row.classList.contains("is-filtered")
      );
      section.classList.toggle("is-hidden", !hasVisibleRow);
    });

    document.querySelector(".results-count").textContent = `${visible} résultat${visible > 1 ? "s" : ""} sur ${checklist.length}`;
    ui.noResults.classList.toggle("is-visible", visible === 0);
  }

  function bindInterface() {
    const search = document.querySelector("#checklist-search");
    search.addEventListener("input", () => {
      state.query = search.value;
      applyFilters();
    });

    document.querySelector(".search-clear").addEventListener("click", () => {
      search.value = "";
      state.query = "";
      applyFilters();
      search.focus();
    });

    document.querySelectorAll(".filter-button").forEach((button) => {
      button.addEventListener("click", () => {
        state.activeStatus = button.dataset.filter;
        document.querySelectorAll(".filter-button").forEach((candidate) => {
          candidate.setAttribute("aria-pressed", String(candidate === button));
        });
        applyFilters();
      });
    });

    document.querySelector('[data-action="save"]').addEventListener("click", () => saveAssessment(true));
    document.querySelector('[data-action="export"]').addEventListener("click", exportAssessment);
    document.querySelector('[data-action="import"]').addEventListener("click", () => {
      document.querySelector("#assessment-import").click();
    });
    document.querySelector("#assessment-import").addEventListener("change", importAssessment);
    document.querySelector('[data-action="print"]').addEventListener("click", () => window.print());
  }

  function exportAssessment() {
    saveAssessment();
    const payload = {
      application: "Checklist Documents Contractant — NAREVA HSE v2",
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      assessment: state.assessment,
      statistics: getStatistics(),
      checklist: window.NAREVA_CHECKLIST_DATA.map((item) => ({
        ...item,
        completed: Boolean(ensureItemState(item.id).completed),
        comment: ensureItemState(item.id).comment || ""
      }))
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `evaluation-nareva-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    notify("Évaluation exportée au format JSON.");
  }

  async function importAssessment(event) {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file) return;

    try {
      const payload = JSON.parse(await file.text());
      const imported = payload.assessment || payload;
      if (!imported || typeof imported !== "object" || typeof imported.items !== "object") {
        throw new Error("Format incorrect");
      }
      state.assessment = {
        version: SCHEMA_VERSION,
        updatedAt: new Date().toISOString(),
        fields: imported.fields && typeof imported.fields === "object" ? imported.fields : {},
        items: imported.items,
        decision: imported.decision || null
      };
      saveAssessment();
      applyAssessmentToInterface();
      notify("Évaluation importée avec succès.");
    } catch {
      notify("Import impossible : le fichier JSON n’est pas une évaluation valide.");
    }
  }

  function applyAssessmentToInterface() {
    checklist.forEach((item) => {
      const itemState = ensureItemState(item.id);
      applyItemState(item);
      item.commentInput.value = itemState.comment || "";
      item.commentToggle.classList.toggle("has-comment", Boolean(item.commentInput.value.trim()));
      item.commentRow.classList.toggle("has-print-comment", Boolean(item.commentInput.value.trim()));
    });

    document.querySelectorAll(".identity-field .field-line").forEach((line) => {
      line.textContent = state.assessment.fields[line.dataset.fieldKey] || "";
    });

    const values = ["authorized", "blocked"];
    document.querySelectorAll(".sig-box:last-child .cb").forEach((box, index) => {
      box.setAttribute("aria-checked", String(state.assessment.decision === values[index]));
    });

    updateDashboard();
    updateSaveState();
  }

  function getStatistics() {
    const completed = checklist.filter((item) => ensureItemState(item.id).completed).length;
    const obligatory = checklist.filter((item) => item.status === "OBLIGATOIRE");
    const obligatoryCompleted = obligatory.filter((item) => ensureItemState(item.id).completed).length;
    return {
      total: checklist.length,
      completed,
      remaining: checklist.length - completed,
      completionPercentage: checklist.length ? Math.round((completed / checklist.length) * 100) : 0,
      complianceScore: obligatory.length ? Math.round((obligatoryCompleted / obligatory.length) * 100) : 0,
      byStatus: Object.fromEntries(
        STATUS_VALUES.map((status) => {
          const items = checklist.filter((item) => item.status === status);
          const done = items.filter((item) => ensureItemState(item.id).completed).length;
          return [status, { total: items.length, completed: done, remaining: items.length - done }];
        })
      )
    };
  }

  function notify(message) {
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    ui.toastRegion.append(toast);
    window.setTimeout(() => toast.remove(), 3200);
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  loadAssessment();
  enhanceRows();
  enhanceIdentityFields();
  enhanceDecision();
  bindInterface();
  applyAssessmentToInterface();
  applyFilters();
})();
