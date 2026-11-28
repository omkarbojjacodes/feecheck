
"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const $ = (id) => document.getElementById(id);
  const HISTORY_KEY = "feecheck_history_v0_9";
  const MAX_AMOUNT_PAISE = 10000000000;
  const MAX_HISTORY = 10;

  const fields = {
    itemPrice: $("itemPrice"),
    deliveryFee: $("deliveryFee"),
    platformFee: $("platformFee"),
    handlingFee: $("handlingFee"),
    otherFee: $("otherFee"),
    taxFee: $("taxFee"),
    discount: $("discount"),
    checkoutTotal: $("checkoutTotal")
  };

  const feeForm = $("feeForm");
  const formError = $("formError");
  const manualTab = $("manualTab");
  const screenshotTab = $("screenshotTab");
  const manualPanel = $("manualPanel");
  const screenshotPanel = $("screenshotPanel");
  const resultPanel = $("resultPanel");

  let latestResult = null;
  let history = loadHistory();

  function money(paise) {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(paise / 100);
  }

  function readPaise(input) {
    const raw = input.value.trim();

    if (raw === "") return 0;

    const value = Number(raw);

    if (!Number.isFinite(value) || value < 0) return null;

    // Reject values with more than two decimal places.
    if (Math.abs(value * 100 - Math.round(value * 100)) > 0.000001) {
      return null;
    }

    const paise = Math.round(value * 100);

    if (!Number.isSafeInteger(paise) || paise > MAX_AMOUNT_PAISE) {
      return null;
    }

    return paise;
  }

  function showError(message) {
    formError.textContent = message;
    formError.hidden = false;
  }

  function clearError() {
    formError.textContent = "";
    formError.hidden = true;
  }

  Object.values(fields).forEach((input) => {
    input.addEventListener("input", clearError);
  });

  function switchTab(tab) {
    const showManual = tab === "manual";

    manualTab.classList.toggle("active", showManual);
    screenshotTab.classList.toggle("active", !showManual);
    manualPanel.classList.toggle("hidden", !showManual);
    screenshotPanel.classList.toggle("hidden", showManual);

    if (!showManual) resultPanel.classList.add("hidden");
  }

  manualTab.addEventListener("click", () => switchTab("manual"));
  screenshotTab.addEventListener("click", () => switchTab("screenshot"));
  $("goManualButton").addEventListener("click", () => switchTab("manual"));

  function calculate() {
    clearError();

    const values = {};

    for (const [key, input] of Object.entries(fields)) {
      values[key] = readPaise(input);

      if (values[key] === null) {
        input.focus();
        showError(
          "Enter a valid non-negative amount with up to two decimal places. Maximum: ₹10 crore."
        );
        return;
      }
    }

    const price = values.itemPrice;

    if (price <= 0) {
      fields.itemPrice.focus();
      showError("Please enter a product price greater than zero.");
      return;
    }

    const charges = {
      "Delivery fee": values.deliveryFee,
      "Platform fee": values.platformFee,
      "Handling fee": values.handlingFee,
      "Other charges": values.otherFee,
      "Tax": values.taxFee
    };

    const grossCharges = Object.values(charges)
      .reduce((sum, amount) => sum + amount, 0);

    const discount = values.discount;
    const netExtra = grossCharges - discount;
    const estimatedTotal = price + netExtra;

    if (
      !Number.isSafeInteger(grossCharges) ||
      !Number.isSafeInteger(estimatedTotal) ||
      estimatedTotal < 0
    ) {
      showError("These amounts exceed the supported calculation range.");
      return;
    }

    const checkoutEntered =
      fields.checkoutTotal.value.trim() !== "";

    const result = {
      id: Date.now().toString() + "-" + Math.random().toString(36).slice(2, 7),
      createdAt: new Date().toISOString(),
      price,
      charges,
      grossCharges,
      discount,
      netExtra,
      estimatedTotal,
      checkoutEntered,
      checkoutTotal: values.checkoutTotal
    };

    latestResult = result;
    saveToHistory(result);
    renderResult(result);
    renderHistory();
  }

  function addBreakdownRow(container, label, amount, negative = false) {
    const row = document.createElement("div");
    row.className = "breakdown-row";

    const name = document.createElement("span");
    name.textContent = label;

    const value = document.createElement("strong");

    value.textContent =
      negative && amount > 0
        ? "−" + money(amount)
        : money(amount);

    row.append(name, value);
    container.appendChild(row);
  }

  function renderChargeInsight(data, percentage) {
    const insight = $("chargeInsight");
    const status = $("resultStatus");

    insight.classList.remove("hidden", "high", "normal");
    status.classList.remove("high", "normal");

    if (percentage >= 20) {
      insight.classList.add("high");
      status.classList.add("high");

      $("chargeInsightTitle").textContent = "Higher extra-cost rate";
      $("chargeInsightText").textContent =
        "Your net extra cost is " + percentage.toFixed(2) +
        "% of the product price. Review the listed charges.";

      status.textContent = "Higher charges";
    } else if (percentage > 0) {
      insight.classList.add("normal");
      status.classList.add("normal");

      $("chargeInsightTitle").textContent = "Extra charges calculated";
      $("chargeInsightText").textContent =
        "Your net extra cost is " + percentage.toFixed(2) +
        "% of the product price.";

      status.textContent = "Calculated";
    } else if (percentage < 0) {
      insight.classList.add("normal");
      status.classList.add("normal");

      $("chargeInsightTitle").textContent = "Net discount benefit";
      $("chargeInsightText").textContent =
        "Your discount is greater than the listed charges.";

      status.textContent = "Discount benefit";
    } else {
      insight.classList.add("normal");
      status.classList.add("normal");

      $("chargeInsightTitle").textContent = "No net extra cost";
      $("chargeInsightText").textContent =
        "Your entered charges and discount result in no net extra cost.";

      status.textContent = "No extra cost";
    }
  }

  function renderContributions(data) {
    const container = $("chargeContribution");
    container.replaceChildren();

    const entries = Object.entries(data.charges)
      .filter(([, amount]) => amount > 0)
      .sort((a, b) => b[1] - a[1]);

    if (entries.length === 0 || data.grossCharges === 0) {
      const message = document.createElement("p");
      message.className = "insight-footnote";
      message.textContent = "There are no additional charges to compare.";
      container.appendChild(message);
      return;
    }

    entries.forEach(([label, amount]) => {
      const percentage = (amount / data.grossCharges) * 100;

      const row = document.createElement("div");
      row.className = "contribution-row";

      const heading = document.createElement("div");
      heading.className = "contribution-label";

      const name = document.createElement("span");
      name.textContent = label;

      const value = document.createElement("strong");
      value.textContent = money(amount) + " · " + percentage.toFixed(1) + "%";

      heading.append(name, value);

      const track = document.createElement("div");
      track.className = "contribution-track";

      const fill = document.createElement("div");
      fill.className = "contribution-fill";
      fill.style.width = Math.min(100, percentage) + "%";

      track.appendChild(fill);
      row.append(heading, track);
      container.appendChild(row);
    });

    const note = document.createElement("p");
    note.className = "insight-footnote";
    note.textContent =
      "Percentages show each charge's share of total charges before discount.";
    container.appendChild(note);
  }

  function renderResult(data) {
    $("estimatedTotal").textContent = money(data.estimatedTotal);
    $("resultPrice").textContent = money(data.price);
    $("resultExtra").textContent = money(data.netExtra);
    $("resultDiscount").textContent = money(data.discount);

    const percentage = (data.netExtra / data.price) * 100;
    $("resultPercentage").textContent = percentage.toFixed(2) + "%";

    $("totalCaption").textContent =
      "Product price + charges + tax − discount";

    renderChargeInsight(data, percentage);
    renderContributions(data);

    const breakdown = $("breakdownList");
    breakdown.replaceChildren();

    addBreakdownRow(breakdown, "Product price", data.price);

    Object.entries(data.charges).forEach(([label, amount]) => {
      addBreakdownRow(breakdown, label, amount);
    });

    addBreakdownRow(
      breakdown,
      "Total charges before discount",
      data.grossCharges
    );

    addBreakdownRow(
      breakdown,
      "Discount",
      data.discount,
      true
    );

    addBreakdownRow(
      breakdown,
      "Estimated checkout total",
      data.estimatedTotal
    );

    const comparison = $("comparisonBox");
    comparison.classList.add("hidden");
    comparison.classList.remove("match", "mismatch");

    if (data.checkoutEntered) {
      const difference = data.checkoutTotal - data.estimatedTotal;
      comparison.classList.remove("hidden");

      if (Math.abs(difference) <= 1) {
        comparison.classList.add("match");
        $("comparisonTitle").textContent = "Totals match";
        $("comparisonMessage").textContent =
          "The checkout total matches your calculated total.";
      } else {
        comparison.classList.add("mismatch");
        $("comparisonTitle").textContent = "Difference detected";

        $("comparisonMessage").textContent =
          difference > 0
            ? "The checkout total is " + money(difference) +
              " higher than your calculated total. Recheck the amounts."
            : "The checkout total is " + money(Math.abs(difference)) +
              " lower than your calculated total. Recheck the amounts.";
      }
    }

    resultPanel.classList.remove("hidden");
    resultPanel.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function loadHistory() {
    try {
      const stored = localStorage.getItem(HISTORY_KEY);
      if (!stored) return [];

      const parsed = JSON.parse(stored);
      if (!Array.isArray(parsed)) return [];

      return parsed.slice(0, MAX_HISTORY).filter((item) =>
        item &&
        typeof item.id === "string" &&
        Number.isSafeInteger(item.price) &&
        Number.isSafeInteger(item.estimatedTotal) &&
        item.charges &&
        typeof item.charges === "object"
      );
    } catch (error) {
      console.warn("Could not read FeeCheck history:", error);
      return [];
    }
  }

  function persistHistory() {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
      $("historyMessage").textContent = "History saved on this device.";
      return true;
    } catch (error) {
      console.warn("Could not save FeeCheck history:", error);
      $("historyMessage").textContent =
        "Device storage is unavailable. This calculation may not be saved.";
      return false;
    }
  }

  function saveToHistory(result) {
    history = [
      result,
      ...history.filter((item) => item.id !== result.id)
    ].slice(0, MAX_HISTORY);

    persistHistory();
  }

  function renderHistory() {
    const list = $("historyList");
    list.replaceChildren();

    $("historyCount").textContent =
      history.length + (history.length === 1 ? " saved" : " saved");

    $("clearHistoryButton").disabled = history.length === 0;

    if (history.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty-history";
      empty.textContent =
        "Your calculations will appear here after you use FeeCheck.";
      list.appendChild(empty);
      return;
    }

    history.forEach((item) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "history-item";
      button.dataset.historyId = item.id;

      const main = document.createElement("div");
      main.className = "history-item-main";

      const title = document.createElement("strong");
      title.textContent = "Product " + money(item.price);

      const date = document.createElement("span");
      const parsedDate = new Date(item.createdAt);
      date.textContent = Number.isNaN(parsedDate.getTime())
        ? "Saved calculation"
        : parsedDate.toLocaleString("en-IN");

      main.append(title, date);

      const total = document.createElement("div");
      total.className = "history-item-total";

      const amount = document.createElement("strong");
      amount.textContent = money(item.estimatedTotal);

      const label = document.createElement("span");
      label.textContent = "View result";

      total.append(amount, label);
      button.append(main, total);
      list.appendChild(button);
    });
  }

  $("historyList").addEventListener("click", (event) => {
    const button = event.target.closest("[data-history-id]");
    if (!button) return;

    const item = history.find(
      (entry) => entry.id === button.dataset.historyId
    );

    if (!item) return;

    latestResult = item;
    renderResult(item);
  });

  $("clearHistoryButton").addEventListener("click", () => {
    if (history.length === 0) return;

    const confirmed = window.confirm(
      "Clear all saved FeeCheck calculations from this device?"
    );

    if (!confirmed) return;

    history = [];

    try {
      localStorage.removeItem(HISTORY_KEY);
      $("historyMessage").textContent = "Calculation history cleared.";
    } catch (error) {
      $("historyMessage").textContent =
        "Could not clear device storage.";
    }

    renderHistory();
  });

  feeForm.addEventListener("submit", (event) => {
    event.preventDefault();
    calculate();
  });

  function resetCalculator() {
    feeForm.reset();
    clearError();
    latestResult = null;
    resultPanel.classList.add("hidden");
    fields.itemPrice.focus();

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  $("resetButton").addEventListener("click", resetCalculator);
  $("newCalculationButton").addEventListener("click", resetCalculator);

  $("shareButton").addEventListener("click", async () => {
    if (!latestResult) return;

    const data = latestResult;
    const percentage = (data.netExtra / data.price) * 100;

    const text = [
      "FeeCheck – Checkout breakdown",
      "",
      "Product price: " + money(data.price),
      "Total charges: " + money(data.grossCharges),
      "Discount: " + money(data.discount),
      "Net extra cost: " + money(data.netExtra),
      "Extra cost rate: " + percentage.toFixed(2) + "%",
      "Estimated checkout total: " + money(data.estimatedTotal),
      "",
      "Calculated using manually entered amounts."
    ].join("\n");

    if (navigator.share) {
      try {
        await navigator.share({
          title: "FeeCheck result",
          text
        });
        return;
      } catch (error) {
        if (error.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(text);
      $("shareButton").textContent = "Copied!";

      setTimeout(() => {
        $("shareButton").textContent = "Share result";
      }, 1800);
    } catch {
      window.prompt("Copy your FeeCheck result:", text);
    }
  });

  renderHistory();

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./service-worker.js")
        .catch((error) => {
          console.warn("Offline support could not be enabled:", error);
        });
    });
  }
});
