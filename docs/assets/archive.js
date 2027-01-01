(function () {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function initArchivePage() {
    const page = document.querySelector("[data-archive-page]");
    if (!page) return;

    const years = Array.from(page.querySelectorAll(".archive-content > .archive-year"));
    if (!years.length) return;
    const jumpYearButtons = Array.from(page.querySelectorAll(".archive-jump-year-btn"));

    function monthsOf(yearEl) {
      return Array.from(yearEl.querySelectorAll(".archive-year-body > .archive-month"));
    }

    function latestMonthOf(yearEl) {
      return monthsOf(yearEl)[0] || null;
    }

    function findYear(yearKey) {
      return years.find((yearEl) => yearEl.dataset.archiveYear === yearKey) || null;
    }

    function findMonth(yearEl, monthKey) {
      return monthsOf(yearEl).find((monthEl) => monthEl.dataset.archiveMonth === monthKey) || null;
    }

    function setSidebarYear(yearKey, expanded) {
      for (const button of jumpYearButtons) {
        const isTarget = button.dataset.jumpYear === yearKey;
        const open = isTarget && expanded;
        button.setAttribute("aria-expanded", open ? "true" : "false");
        const panel = button.ownerDocument.getElementById(button.getAttribute("aria-controls") || "");
        if (panel) panel.hidden = !open;
      }
    }

    function syncSidebar(yearKey, monthKey) {
      setSidebarYear(yearKey, true);
      for (const button of page.querySelectorAll(".archive-jump-month")) {
        const active = button.dataset.jumpYear === yearKey && button.dataset.jumpMonth === monthKey;
        button.classList.toggle("is-active", active);
        if (active) button.setAttribute("aria-current", "date");
        else button.removeAttribute("aria-current");
      }
    }

    function selectDate(yearKey, monthKey, options = {}) {
      const targetYear = findYear(yearKey);
      if (!targetYear) return false;
      const targetMonth = findMonth(targetYear, monthKey);
      if (!targetMonth) return false;

      for (const yearEl of years) {
        const shouldOpenYear = yearEl === targetYear;
        if (yearEl.open !== shouldOpenYear) yearEl.open = shouldOpenYear;
        for (const monthEl of monthsOf(yearEl)) {
          const shouldOpenMonth = monthEl === targetMonth;
          if (monthEl.open !== shouldOpenMonth) monthEl.open = shouldOpenMonth;
        }
      }

      syncSidebar(yearKey, monthKey);
      if (options.scroll) {
        targetMonth.scrollIntoView({
          behavior: reduceMotion.matches ? "auto" : "smooth",
          block: "start"
        });
      }
      return true;
    }

    function currentOpenMonth(yearEl) {
      return monthsOf(yearEl).find((monthEl) => monthEl.open) || null;
    }

    function openSelectionOrDefault() {
      const now = new Date();
      const currentYear = String(now.getFullYear());
      const currentMonth = `${currentYear}-${String(now.getMonth() + 1).padStart(2, "0")}`;

      const currentYearEl = findYear(currentYear);
      if (currentYearEl) {
        const currentMonthEl = findMonth(currentYearEl, currentMonth);
        const targetMonth = currentMonthEl || latestMonthOf(currentYearEl);
        if (targetMonth) {
          selectDate(currentYear, targetMonth.dataset.archiveMonth);
          return;
        }
      }

      for (const yearEl of years) {
        if (!/^\d{4}$/.test(yearEl.dataset.archiveYear || "")) continue;
        const targetMonth =
          monthsOf(yearEl).find((monthEl) => /^\d{4}-\d{2}$/.test(monthEl.dataset.archiveMonth || "")) ||
          latestMonthOf(yearEl);
        if (targetMonth) {
          selectDate(yearEl.dataset.archiveYear, targetMonth.dataset.archiveMonth);
          return;
        }
      }

      const firstYear = years[0];
      const firstMonth = latestMonthOf(firstYear);
      if (firstMonth) selectDate(firstYear.dataset.archiveYear, firstMonth.dataset.archiveMonth);
    }

    for (const yearEl of years) {
      yearEl.addEventListener("toggle", () => {
        if (!yearEl.open) return;
        const openMonth = currentOpenMonth(yearEl);
        const targetMonth = openMonth || latestMonthOf(yearEl);
        if (targetMonth) selectDate(yearEl.dataset.archiveYear, targetMonth.dataset.archiveMonth);
      });

      for (const monthEl of monthsOf(yearEl)) {
        monthEl.addEventListener("toggle", () => {
          if (!monthEl.open) return;
          selectDate(yearEl.dataset.archiveYear, monthEl.dataset.archiveMonth);
        });
      }
    }

    for (const button of jumpYearButtons) {
      button.addEventListener("click", () => {
        const yearKey = button.dataset.jumpYear || "";
        const expanded = button.getAttribute("aria-expanded") === "true";
        if (expanded) {
          setSidebarYear(yearKey, false);
          return;
        }

        const yearEl = findYear(yearKey);
        if (!yearEl) return;
        const openMonth = currentOpenMonth(yearEl);
        const activeYear = years.find((item) => item.open) || null;
        if (activeYear === yearEl && openMonth) {
          syncSidebar(yearKey, openMonth.dataset.archiveMonth);
        } else {
          const targetMonth = openMonth || latestMonthOf(yearEl);
          if (targetMonth) selectDate(yearKey, targetMonth.dataset.archiveMonth);
        }
      });
    }

    for (const button of page.querySelectorAll(".archive-jump-month")) {
      button.addEventListener("click", () => {
        selectDate(button.dataset.jumpYear || "", button.dataset.jumpMonth || "", { scroll: true });
      });
    }

    openSelectionOrDefault();
  }

  function initTermJump() {
    const page = document.querySelector("[data-term-page]");
    if (!page) return;

    const folds = Array.from(page.querySelectorAll(".term-folds > .term-fold"));
    if (!folds.length) return;
    const items = Array.from(page.querySelectorAll(".term-jump-item"));

    function syncActive(term) {
      for (const item of items) {
        const active = item.dataset.jumpTerm === term;
        item.classList.toggle("is-active", active);
        if (active) item.setAttribute("aria-current", "true");
        else item.removeAttribute("aria-current");
      }
    }

    function selectTerm(term, options = {}) {
      const target = folds.find((fold) => fold.dataset.termFold === term);
      if (!target) return false;

      for (const fold of folds) {
        const shouldOpen = fold === target;
        if (fold.open !== shouldOpen) fold.open = shouldOpen;
      }

      syncActive(term);
      if (options.scroll) {
        target.scrollIntoView({
          behavior: reduceMotion.matches ? "auto" : "smooth",
          block: "start"
        });
      }
      return true;
    }

    for (const fold of folds) {
      fold.addEventListener("toggle", () => {
        if (!fold.open) return;
        selectTerm(fold.dataset.termFold || "");
      });
    }

    for (const item of items) {
      item.addEventListener("click", () => {
        selectTerm(item.dataset.jumpTerm || "", { scroll: true });
      });
    }

    const initial = folds.find((fold) => fold.open) || folds[0];
    if (initial) syncActive(initial.dataset.termFold || "");
  }

  initArchivePage();
  initTermJump();
})();
