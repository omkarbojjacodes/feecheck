
"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const $ = (id) => document.getElementById(id);

  // ==========================================
  // SUPABASE CONFIGURATION
  // ==========================================

  const SUPABASE_URL =
    "https://kypdvsqfegehxgdgtzua.supabase.co";

  const SUPABASE_PUBLISHABLE_KEY =
    "sb_publishable_TBbNcr_Q8cy2vpzomszfCw_iEJL2tN2";

  // Guest history remains separate from account histories.
  const GUEST_HISTORY_KEY = "feecheck_history_v0_9";
  const ACCOUNT_HISTORY_PREFIX = "feecheck_history_user_";

  const MAX_AMOUNT_PAISE = 10000000000;
  const MAX_HISTORY = 10;

  let supabaseClient = null;
  let currentUser = null;
  let authMode = "signin";
  let latestResult = null;
  let history = [];
  let isSyncing = false;
  let syncRunId = 0;

  // ==========================================
  // HTML ELEMENTS
  // ==========================================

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

  const accountForm = $("accountForm");
  const accountDetails = $("accountDetails");
  const authEmail = $("authEmail");
  const authPassword = $("authPassword");

  // ==========================================
  // ACCOUNT-SPECIFIC STORAGE
  // ==========================================

  function historyStorageKey(user = currentUser) {
    return user
      ? ACCOUNT_HISTORY_PREFIX + user.id
      : GUEST_HISTORY_KEY;
  }

  function loadHistoryForCurrentAccount() {
    history = loadHistory(historyStorageKey());
    latestResult = null;

    resultPanel.classList.add("hidden");

    renderHistory();

    $("historyDescription").textContent = currentUser
      ? "Your recent calculations are stored separately for your account."
      : "Your calculations are saved locally on this device.";
  }

  // ==========================================
  // SUPABASE INITIALIZATION
  // ==========================================

  function initializeSupabase() {
    if (!window.supabase || !window.supabase.createClient) {
      showAuthMessage(
        "The account service could not load. Check your internet connection.",
        "error"
      );

      setSyncStatus(
        "Account service unavailable. Manual calculations still work.",
        "error"
      );

      return false;
    }

    try {
      supabaseClient = window.supabase.createClient(
        SUPABASE_URL,
        SUPABASE_PUBLISHABLE_KEY,
        {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
          }
        }
      );

      return true;
    } catch (error) {
      console.error("Supabase initialization failed:", error);

      showAuthMessage(
        "Could not initialize account services.",
        "error"
      );

      return false;
    }
  }

  // ==========================================
  // MONEY AND VALIDATION
  // ==========================================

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

    if (!Number.isFinite(value) || value < 0) {
      return null;
    }

    if (
      Math.abs(value * 100 - Math.round(value * 100)) >
      0.000001
    ) {
      return null;
    }

    const paise = Math.round(value * 100);

    if (
      !Number.isSafeInteger(paise) ||
      paise > MAX_AMOUNT_PAISE
    ) {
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

  // ==========================================
  // AUTHENTICATION MESSAGES
  // ==========================================

  function showAuthMessage(message, type = "") {
    const element = $("authMessage");

    element.textContent = message;
    element.className = "auth-message";

    if (type) {
      element.classList.add(type);
    }
  }

  function setSyncStatus(message, type = "") {
    $("syncStatus").textContent = message;

    const indicator = document.querySelector(
      ".sync-indicator"
    );

    if (!indicator) return;

    indicator.classList.remove("online", "error");

    if (type) {
      indicator.classList.add(type);
    }
  }

  function setAccountMode(mode) {
    authMode = mode;

    const isSignup = mode === "signup";

    $("authTitle").textContent = isSignup
      ? "Create your account"
      : "Welcome to FeeCheck";

    $("authDescription").textContent = isSignup
      ? "Create an account to sync your calculation history."
      : "Sign in to access your calculations across devices.";

    $("authSubmitButton").textContent = isSignup
      ? "Create account"
      : "Sign in";

    $("authToggleButton").textContent = isSignup
      ? "Already have an account? Sign in"
      : "Create a new account";

    authPassword.autocomplete = isSignup
      ? "new-password"
      : "current-password";

    authPassword.minLength = 8;

    showAuthMessage("");
  }

  function renderAccount(user) {
    const previousUserId = currentUser?.id || null;
    const nextUserId = user?.id || null;

    // Invalidate an in-progress sync if the account changes.
    if (previousUserId !== nextUserId) {
      syncRunId++;
      isSyncing = false;

      $("syncButton").disabled = false;
      $("syncButton").textContent =
        "Sync calculation history";
    }

    currentUser = user || null;

    // Load the correct history whenever the account changes.
    if (previousUserId !== nextUserId) {
      loadHistoryForCurrentAccount();
    }

    if (currentUser) {
      accountForm.classList.add("hidden");
      accountDetails.classList.remove("hidden");

      $("accountEmail").textContent =
        currentUser.email || "Signed-in user";

      $("authTitle").textContent = "Your account";

      $("authDescription").textContent =
        "Your FeeCheck account is active.";

      setSyncStatus(
        navigator.onLine
          ? "Signed in. Cloud sync is available."
          : "Signed in. Currently offline.",
        navigator.onLine ? "online" : ""
      );

      return;
    }

    accountForm.classList.remove("hidden");
    accountDetails.classList.add("hidden");

    $("authTitle").textContent = "Welcome to FeeCheck";

    $("authDescription").textContent =
      "Sign in to access your calculations across devices.";

    setSyncStatus(
      "Using local device history.",
      ""
    );
  }

  // ==========================================
  // EMAIL SIGNUP AND LOGIN
  // ==========================================

  accountForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!supabaseClient) {
      showAuthMessage(
        "Account service is unavailable. Check your connection.",
        "error"
      );
      return;
    }

    const email = authEmail.value.trim();
    const password = authPassword.value;

    if (!email || !password) {
      showAuthMessage(
        "Enter your email address and password.",
        "error"
      );
      return;
    }

    if (password.length < 8) {
      showAuthMessage(
        "Your password must contain at least 8 characters.",
        "error"
      );
      return;
    }

    const submitButton = $("authSubmitButton");

    submitButton.disabled = true;
    submitButton.textContent = "Please wait...";

    showAuthMessage("");

    try {
      if (authMode === "signup") {
        const { data, error } =
          await supabaseClient.auth.signUp({
            email,
            password
          });

        if (error) throw error;

        if (data.session) {
          showAuthMessage(
            "Account created successfully.",
            "success"
          );
        } else {
          showAuthMessage(
            "Account created. Check your email and confirm your address before signing in.",
            "success"
          );
        }

        authPassword.value = "";

      } else {
        const { error } =
          await supabaseClient.auth.signInWithPassword({
            email,
            password
          });

        if (error) throw error;

        showAuthMessage(
          "Signed in successfully.",
          "success"
        );

        authPassword.value = "";
      }

    } catch (error) {
      console.error("Authentication error:", error);

      showAuthMessage(
        error.message || "Authentication failed. Please try again.",
        "error"
      );

    } finally {
      submitButton.disabled = false;

      submitButton.textContent =
        authMode === "signup"
          ? "Create account"
          : "Sign in";
    }
  });

  $("authToggleButton").addEventListener("click", () => {
    setAccountMode(
      authMode === "signin" ? "signup" : "signin"
    );
  });

  $("logoutButton").addEventListener("click", async () => {
    if (!supabaseClient) return;

    const confirmed = window.confirm(
      "Are you sure you want to sign out of FeeCheck?"
    );

    if (!confirmed) return;

    try {
      const { error } =
        await supabaseClient.auth.signOut();

      if (error) throw error;

      showAuthMessage(
        "You have signed out.",
        "success"
      );

    } catch (error) {
      console.error("Sign-out error:", error);

      showAuthMessage(
        error.message || "Could not sign out.",
        "error"
      );
    }
  });

  // ==========================================
  // CALCULATOR TAB SWITCHING
  // ==========================================

  function switchTab(tab) {
    const showManual = tab === "manual";

    manualTab.classList.toggle("active", showManual);
    screenshotTab.classList.toggle("active", !showManual);

    manualPanel.classList.toggle("hidden", !showManual);
    screenshotPanel.classList.toggle("hidden", showManual);

    if (!showManual) {
      resultPanel.classList.add("hidden");
    }
  }

  manualTab.addEventListener("click", () => {
    switchTab("manual");
  });

  screenshotTab.addEventListener("click", () => {
    switchTab("screenshot");
  });

  $("goManualButton").addEventListener("click", () => {
    switchTab("manual");
  });

  // ==========================================
  // CALCULATOR
  // ==========================================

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

      showError(
        "Please enter a product price greater than zero."
      );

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
      showError(
        "These amounts exceed the supported calculation range."
      );

      return;
    }

    const checkoutEntered =
      fields.checkoutTotal.value.trim() !== "";

    const result = {
      id:
        Date.now().toString() +
        "-" +
        Math.random().toString(36).slice(2, 7),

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

    if (currentUser && navigator.onLine) {
      syncHistory();
    }
  }

  function addBreakdownRow(
    container,
    label,
    amount,
    negative = false
  ) {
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

  // ==========================================
  // CHARGE INSIGHTS
  // ==========================================

  function renderChargeInsight(data, percentage) {
    const insight = $("chargeInsight");
    const status = $("resultStatus");

    insight.classList.remove(
      "hidden",
      "high",
      "normal"
    );

    status.classList.remove("high", "normal");

    if (percentage >= 20) {
      insight.classList.add("high");
      status.classList.add("high");

      $("chargeInsightTitle").textContent =
        "Higher extra-cost rate";

      $("chargeInsightText").textContent =
        "Your net extra cost is " +
        percentage.toFixed(2) +
        "% of the product price. Review the listed charges.";

      status.textContent = "Higher charges";

    } else if (percentage > 0) {
      insight.classList.add("normal");
      status.classList.add("normal");

      $("chargeInsightTitle").textContent =
        "Extra charges calculated";

      $("chargeInsightText").textContent =
        "Your net extra cost is " +
        percentage.toFixed(2) +
        "% of the product price.";

      status.textContent = "Calculated";

    } else if (percentage < 0) {
      insight.classList.add("normal");
      status.classList.add("normal");

      $("chargeInsightTitle").textContent =
        "Net discount benefit";

      $("chargeInsightText").textContent =
        "Your discount is greater than the listed charges.";

      status.textContent = "Discount benefit";

    } else {
      insight.classList.add("normal");
      status.classList.add("normal");

      $("chargeInsightTitle").textContent =
        "No net extra cost";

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

    if (
      entries.length === 0 ||
      data.grossCharges === 0
    ) {
      const message = document.createElement("p");

      message.className = "insight-footnote";
      message.textContent =
        "There are no additional charges to compare.";

      container.appendChild(message);
      return;
    }

    entries.forEach(([label, amount]) => {
      const percentage =
        (amount / data.grossCharges) * 100;

      const row = document.createElement("div");
      row.className = "contribution-row";

      const heading = document.createElement("div");
      heading.className = "contribution-label";

      const name = document.createElement("span");
      name.textContent = label;

      const value = document.createElement("strong");

      value.textContent =
        money(amount) +
        " · " +
        percentage.toFixed(1) +
        "%";

      heading.append(name, value);

      const track = document.createElement("div");
      track.className = "contribution-track";

      const fill = document.createElement("div");
      fill.className = "contribution-fill";

      fill.style.width =
        Math.min(100, percentage) + "%";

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

  // ==========================================
  // RESULT RENDERING
  // ==========================================

  function renderResult(data) {
    $("estimatedTotal").textContent =
      money(data.estimatedTotal);

    $("resultPrice").textContent =
      money(data.price);

    $("resultExtra").textContent =
      money(data.netExtra);

    $("resultDiscount").textContent =
      money(data.discount);

    const percentage =
      (data.netExtra / data.price) * 100;

    $("resultPercentage").textContent =
      percentage.toFixed(2) + "%";

    $("totalCaption").textContent =
      "Product price + charges + tax − discount";

    renderChargeInsight(data, percentage);
    renderContributions(data);

    const breakdown = $("breakdownList");

    breakdown.replaceChildren();

    addBreakdownRow(
      breakdown,
      "Product price",
      data.price
    );

    Object.entries(data.charges).forEach(
      ([label, amount]) => {
        addBreakdownRow(
          breakdown,
          label,
          amount
        );
      }
    );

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

    comparison.classList.remove(
      "match",
      "mismatch"
    );

    if (data.checkoutEntered) {
      const difference =
        data.checkoutTotal - data.estimatedTotal;

      comparison.classList.remove("hidden");

      if (Math.abs(difference) <= 1) {
        comparison.classList.add("match");

        $("comparisonTitle").textContent =
          "Totals match";

        $("comparisonMessage").textContent =
          "The checkout total matches your calculated total.";

      } else {
        comparison.classList.add("mismatch");

        $("comparisonTitle").textContent =
          "Difference detected";

        $("comparisonMessage").textContent =
          difference > 0
            ? "The checkout total is " +
              money(difference) +
              " higher than your calculated total. Recheck the amounts."
            : "The checkout total is " +
              money(Math.abs(difference)) +
              " lower than your calculated total. Recheck the amounts.";
      }
    }

    resultPanel.classList.remove("hidden");

    resultPanel.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }

  // ==========================================
  // LOCAL HISTORY
  // ==========================================

  function loadHistory(storageKey) {
    try {
      const stored = localStorage.getItem(storageKey);

      if (!stored) return [];

      const parsed = JSON.parse(stored);

      if (!Array.isArray(parsed)) return [];

      return parsed
        .slice(0, MAX_HISTORY)
        .filter((item) =>
          item &&
          typeof item.id === "string" &&
          Number.isSafeInteger(item.price) &&
          Number.isSafeInteger(item.estimatedTotal) &&
          item.charges &&
          typeof item.charges === "object"
        );

    } catch (error) {
      console.warn(
        "Could not read FeeCheck history:",
        error
      );

      return [];
    }
  }

  function persistHistory() {
    try {
      localStorage.setItem(
        historyStorageKey(),
        JSON.stringify(history)
      );

      $("historyMessage").textContent =
        "History saved on this device.";

      return true;

    } catch (error) {
      console.warn(
        "Could not save FeeCheck history:",
        error
      );

      $("historyMessage").textContent =
        "Device storage is unavailable. This calculation may not be saved.";

      return false;
    }
  }

  function saveToHistory(result) {
    history = [
      result,
      ...history.filter(
        (item) => item.id !== result.id
      )
    ].slice(0, MAX_HISTORY);

    persistHistory();
  }

  // ==========================================
  // HISTORY DISPLAY
  // ==========================================

  function renderHistory() {
    const list = $("historyList");

    list.replaceChildren();

    $("historyCount").textContent =
      history.length + " saved";

    $("clearHistoryButton").disabled =
      history.length === 0;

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

      title.textContent =
        "Product " + money(item.price);

      const date = document.createElement("span");

      const parsedDate = new Date(item.createdAt);

      date.textContent =
        Number.isNaN(parsedDate.getTime())
          ? "Saved calculation"
          : parsedDate.toLocaleString("en-IN");

      main.append(title, date);

      const total = document.createElement("div");

      total.className = "history-item-total";

      const amount = document.createElement("strong");

      amount.textContent =
        money(item.estimatedTotal);

      const label = document.createElement("span");

      label.textContent = "View result";

      total.append(amount, label);

      button.append(main, total);

      list.appendChild(button);
    });
  }

  $("historyList").addEventListener("click", (event) => {
    const button = event.target.closest(
      "[data-history-id]"
    );

    if (!button) return;

    const item = history.find(
      (entry) => entry.id === button.dataset.historyId
    );

    if (!item) return;

    latestResult = item;

    renderResult(item);
  });

  // ==========================================
  // CLOUD HISTORY SYNCHRONIZATION
  // ==========================================

  function validCloudCalculation(item) {
    return (
      item &&
      typeof item.id === "string" &&
      Number.isSafeInteger(item.price) &&
      Number.isSafeInteger(item.estimatedTotal) &&
      item.charges &&
      typeof item.charges === "object" &&
      Number.isSafeInteger(item.grossCharges) &&
      Number.isSafeInteger(item.discount) &&
      Number.isSafeInteger(item.netExtra)
    );
  }

  async function syncHistory() {
    if (!supabaseClient || !currentUser) {
      setSyncStatus(
        "Sign in to synchronize your history."
      );
      return;
    }

    if (!navigator.onLine) {
      setSyncStatus(
        "Offline. Your calculations remain saved on this device."
      );
      return;
    }

    if (isSyncing) return;

    const userId = currentUser.id;
    const runId = ++syncRunId;

    // Capture this account's history before starting network requests.
    const localHistory = [...history];

    isSyncing = true;

    $("syncButton").disabled = true;
    $("syncButton").textContent = "Synchronizing...";

    setSyncStatus("Synchronizing calculation history...");

    try {
      // Step 1: Upload only this account's local calculations.

      const records = localHistory.map((item) => ({
        user_id: userId,
        client_id: item.id,
        calculation_data: item,
        created_at: item.createdAt || new Date().toISOString()
      }));

      if (records.length > 0) {
        const { error: uploadError } =
          await supabaseClient
            .from("calculations")
            .upsert(records, {
              onConflict: "user_id,client_id"
            });

        if (uploadError) throw uploadError;
      }

      // Do not continue applying results after an account switch.
      if (
        runId !== syncRunId ||
        !currentUser ||
        currentUser.id !== userId
      ) {
        return;
      }

      // Step 2: Retrieve the user's cloud history.

      const { data: cloudRecords, error: fetchError } =
        await supabaseClient
          .from("calculations")
          .select("client_id, calculation_data, created_at")
          .eq("user_id", userId)
          .order("created_at", {
            ascending: false
          })
          .limit(MAX_HISTORY);

      if (fetchError) throw fetchError;

      if (
        runId !== syncRunId ||
        !currentUser ||
        currentUser.id !== userId
      ) {
        return;
      }

      // Step 3: Merge local and cloud calculations.

      const merged = new Map();

      localHistory.forEach((item) => {
        merged.set(item.id, item);
      });

      (cloudRecords || []).forEach((record) => {
        const item = record.calculation_data;

        if (!validCloudCalculation(item)) return;

        const clientId =
          record.client_id || item.id;

        if (!clientId) return;

        merged.set(clientId, {
          ...item,
          id: clientId,
          createdAt:
            item.createdAt || record.created_at
        });
      });

      history = Array.from(merged.values())
        .sort((a, b) =>
          new Date(b.createdAt).getTime() -
          new Date(a.createdAt).getTime()
        )
        .slice(0, MAX_HISTORY);

      persistHistory();
      renderHistory();

      setSyncStatus(
        "History synchronized successfully.",
        "online"
      );

      $("historyDescription").textContent =
        "Your recent calculations are synchronized with your account.";

      $("historyMessage").textContent =
        "Your history is saved on this device and in your FeeCheck account.";

    } catch (error) {
      console.error(
        "FeeCheck synchronization failed:",
        error
      );

      if (
        runId === syncRunId &&
        currentUser &&
        currentUser.id === userId
      ) {
        setSyncStatus(
          "Sync failed. Your local history is still available.",
          "error"
        );

        $("historyMessage").textContent =
          "Cloud synchronization failed. Your device history is preserved.";
      }

    } finally {
      // An older sync must not reset a newer account's sync state.
      if (runId === syncRunId) {
        isSyncing = false;

        $("syncButton").disabled = false;

        $("syncButton").textContent =
          "Sync calculation history";
      }
    }
  }

  $("syncButton").addEventListener(
    "click",
    syncHistory
  );

  // ==========================================
  // CLEAR LOCAL AND CLOUD HISTORY
  // ==========================================

  $("clearHistoryButton").addEventListener(
    "click",
    async () => {
      if (history.length === 0) return;

      // Prevent offline cloud deletion from being undone by a later sync.
      if (currentUser && !navigator.onLine) {
        $("historyMessage").textContent =
          "You are offline. Connect to the internet before clearing account history.";

        return;
      }

      if (currentUser && !supabaseClient) {
        $("historyMessage").textContent =
          "Account service is unavailable. Your history has not been deleted.";

        return;
      }

      const confirmed = window.confirm(
        currentUser
          ? "Clear all saved calculations from this device and your FeeCheck cloud account?"
          : "Clear all saved FeeCheck calculations from this device?"
      );

      if (!confirmed) return;

      if (currentUser) {
        const userId = currentUser.id;

        try {
          const { error } = await supabaseClient
            .from("calculations")
            .delete()
            .eq("user_id", userId);

          if (error) throw error;

          // Do not clear another account's history if the account changed.
          if (
            !currentUser ||
            currentUser.id !== userId
          ) {
            return;
          }

        } catch (error) {
          console.error(
            "Could not clear cloud history:",
            error
          );

          $("historyMessage").textContent =
            "Could not clear cloud history. Local history has not been deleted.";

          return;
        }
      }

      history = [];
      latestResult = null;

      const storageKey = historyStorageKey();

      try {
        localStorage.removeItem(storageKey);

        $("historyMessage").textContent =
          "Calculation history cleared.";

      } catch (error) {
        console.error(
          "Could not clear local history:",
          error
        );

        $("historyMessage").textContent =
          "Could not clear device storage.";
      }

      resultPanel.classList.add("hidden");

      renderHistory();

      if (currentUser && navigator.onLine) {
        setSyncStatus(
          "Cloud history cleared.",
          "online"
        );
      }
    }
  );

  // ==========================================
  // FORM SUBMISSION AND RESET
  // ==========================================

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

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  }

  $("resetButton").addEventListener(
    "click",
    resetCalculator
  );

  $("newCalculationButton").addEventListener(
    "click",
    resetCalculator
  );

  // ==========================================
  // SHARE RESULT
  // ==========================================

  $("shareButton").addEventListener(
    "click",
    async () => {
      if (!latestResult) return;

      const data = latestResult;

      const percentage =
        (data.netExtra / data.price) * 100;

      const shareText = [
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
            text: shareText
          });

          return;

        } catch (error) {
          if (error.name === "AbortError") return;
        }
      }

      try {
        await navigator.clipboard.writeText(
          shareText
        );

        $("shareButton").textContent = "Copied!";

        setTimeout(() => {
          $("shareButton").textContent =
            "Share result";
        }, 1800);

      } catch {
        window.prompt(
          "Copy your FeeCheck result:",
          shareText
        );
      }
    }
  );

  // ==========================================
  // ONLINE / OFFLINE STATUS
  // ==========================================

  window.addEventListener("online", () => {
    if (currentUser) {
      syncHistory();
    } else {
      setSyncStatus(
        "Online. Sign in to synchronize your history."
      );
    }
  });

  window.addEventListener("offline", () => {
    setSyncStatus(
      "Offline. Local calculations are still available."
    );
  });

  // ==========================================
  // INITIALIZE APPLICATION
  // ==========================================

  loadHistoryForCurrentAccount();

  setAccountMode("signin");
  renderAccount(null);

  if (initializeSupabase()) {
    // Subscribe to authentication changes.

    supabaseClient.auth.onAuthStateChange(
      (event, session) => {
        const user = session?.user || null;

        renderAccount(user);

        if (event === "SIGNED_IN" && user) {
          // Start synchronization after the auth callback completes.
          setTimeout(() => {
            if (
              currentUser &&
              currentUser.id === user.id
            ) {
              syncHistory();
            }
          }, 0);
        }
      }
    );

    // Restore an existing login session.

    supabaseClient.auth.getSession()
      .then(({ data, error }) => {
        if (error) throw error;

        const user = data.session?.user || null;

        renderAccount(user);

        if (user) {
          syncHistory();
        }
      })
      .catch((error) => {
        console.error(
          "Could not restore authentication session:",
          error
        );

        setSyncStatus(
          "Could not check account session. Local history remains available.",
          "error"
        );
      });
  }

  // ==========================================
  // OFFLINE SUPPORT
  // ==========================================

  if (
    "serviceWorker" in navigator &&
    location.protocol !== "file:"
  ) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register(
        "./service-worker.js"
      ).catch((error) => {
        console.warn(
          "Offline support could not be enabled:",
          error
        );
      });
    });
  }
});
