(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const STORAGE = {
    rates: "economic3-rates-v1",
    crypto: "economic3-crypto-v1",
    theme: "economic3-theme-v1",
    notes: "economic3-notes-v1"
  };

  const FALLBACK_CURRENCIES = {
    USD: "US Dollar",
    EUR: "Euro",
    GBP: "British Pound",
    IDR: "Indonesian Rupiah",
    AUD: "Australian Dollar",
    CAD: "Canadian Dollar",
    CHF: "Swiss Franc",
    CNY: "Chinese Yuan",
    HKD: "Hong Kong Dollar",
    INR: "Indian Rupee",
    JPY: "Japanese Yen",
    KRW: "South Korean Won",
    MYR: "Malaysian Ringgit",
    NZD: "New Zealand Dollar",
    PHP: "Philippine Peso",
    SGD: "Singapore Dollar",
    THB: "Thai Baht",
    TRY: "Turkish Lira",
    ZAR: "South African Rand"
  };

  const FLAGS = {
    USD: "🇺🇸", EUR: "🇪🇺", GBP: "🇬🇧", IDR: "🇮🇩", AUD: "🇦🇺",
    CAD: "🇨🇦", CHF: "🇨🇭", CNY: "🇨🇳", HKD: "🇭🇰", INR: "🇮🇳",
    JPY: "🇯🇵", KRW: "🇰🇷", MYR: "🇲🇾", NZD: "🇳🇿", PHP: "🇵🇭",
    SGD: "🇸🇬", THB: "🇹🇭", TRY: "🇹🇷", ZAR: "🇿🇦"
  };

  const state = {
    rates: null,
    ratesDate: "",
    ratesBase: "USD",
    currencies: { ...FALLBACK_CURRENCIES },
    crypto: [],
    people: []
  };

  let notes = readStorage(STORAGE.notes) || [];

  function readStorage(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage full/disabled
    }
  }

  function setText(selector, text) {
    const node = $(selector);
    if (node) node.textContent = text;
  }

  function formatNumber(value, maximumFractionDigits = 2) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "—";
    return new Intl.NumberFormat(undefined, {
      maximumFractionDigits,
      minimumFractionDigits: 0
    }).format(number);
  }

  function currencyFormat(value, currency) {
    const amount = Number(value);
    if (!Number.isFinite(amount)) return "—";
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency,
        maximumFractionDigits: currency === "IDR" ? 0 : 2
      }).format(amount);
    } catch {
      return `${formatNumber(amount)} ${currency}`;
    }
  }

  function formatRupiah(value) {
    return currencyFormat(value, "IDR");
  }

  function formatDate(isoString) {
    if (!isoString) return "";
    const d = new Date(isoString);
    return Number.isNaN(d.getTime()) ? isoString : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function setNetworkStatus(online) {
    const pill = $("#net-status");
    if (!pill) return;
    pill.textContent = online ? "Online" : "Offline";
    pill.classList.toggle("is-online", online);
    pill.classList.toggle("is-offline", !online);
  }

  function dateLabel(date) {
    if (!date) return "";
    const parsed = new Date(`${date}T00:00:00`);
    return Number.isNaN(parsed.getTime())
      ? date
      : parsed.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }

  function populateSelect(select, options, selectedValue) {
    if (!select) return;
    const previous = selectedValue || select.value;
    select.replaceChildren();

    Object.entries(options)
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([code, label]) => {
        const option = document.createElement("option");
        option.value = code;
        option.textContent = `${code} — ${label}`;
        select.append(option);
      });

    if (previous && options[previous]) select.value = previous;
  }

  function populateCurrencySelects() {
    const defaults = {
      "#from-currency": "USD",
      "#to-currency": "IDR",
      "#split-base": "IDR",
      "#tax-currency": "USD",
      "#chart-from": "USD",
      "#chart-to": "IDR"
    };

    Object.entries(defaults).forEach(([selector, fallback]) => {
      const select = $(selector);
      if (!select) return;
      const current = select.dataset.userPicked ? select.value : fallback;
      populateSelect(select, state.currencies, current);
      if (!select.dataset.boundTrack) {
        select.dataset.boundTrack = "1";
        select.addEventListener("change", () => { select.dataset.userPicked = "1"; });
      }
    });
  }

  function getRate(from, to) {
    if (from === to) return 1;
    if (!state.rates) return null;

    const fromPerBase = from === state.ratesBase ? 1 : Number(state.rates[from]);
    const toPerBase = to === state.ratesBase ? 1 : Number(state.rates[to]);
    if (!Number.isFinite(fromPerBase) || !Number.isFinite(toPerBase) || fromPerBase === 0) {
      return null;
    }
    return toPerBase / fromPerBase;
  }

  async function requestJSON(url) {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    return response.json();
  }

  function normalizeRatePayload(payload) {
    if (payload?.rates && typeof payload.rates === "object") {
      return {
        base: payload.base || "USD",
        date: payload.date || "",
        rates: { ...payload.rates, [payload.base || "USD"]: 1 }
      };
    }

    if (payload?.conversion_rates && typeof payload.conversion_rates === "object") {
      const base = payload.base_code || "USD";
      return {
        base,
        date: payload.time_last_update_utc ? payload.time_last_update_utc.slice(0, 16) : "",
        rates: { ...payload.conversion_rates, [base]: 1 }
      };
    }

    if (Array.isArray(payload)) {
      const rates = {};
      let base = "USD";
      let date = "";
      payload.forEach((item) => {
        if (item?.base && item?.quote && Number.isFinite(Number(item.rate))) {
          base = item.base;
          date = item.date || date;
          rates[item.quote] = Number(item.rate);
        }
      });
      if (Object.keys(rates).length) {
        rates[base] = 1;
        return { base, date, rates };
      }
    }

    throw new Error("Unexpected rates format.");
  }

  async function loadRates() {
    const cached = readStorage(STORAGE.rates);
    try {
      let payload;
      try {
        payload = await requestJSON("https://api.frankfurter.app/latest?from=USD");
      } catch {
        payload = await requestJSON("https://open.er-api.com/v6/latest/USD");
      }
      const normalized = normalizeRatePayload(payload);
      state.rates = normalized.rates;
      state.ratesBase = normalized.base;
      state.ratesDate = normalized.date;
      writeStorage(STORAGE.rates, normalized);
      setNetworkStatus(navigator.onLine);
      setText("#rates-meta", normalized.date ? `Rates dated ${dateLabel(normalized.date)}` : "Rates loaded");
    } catch {
      if (cached?.rates) {
        state.rates = cached.rates;
        state.ratesBase = cached.base || "USD";
        state.ratesDate = cached.date || "";
        setText("#rates-meta", `Cached rates · ${dateLabel(cached.date)}`);
      } else {
        setText("#rates-meta", "Rates unavailable");
      }
      setNetworkStatus(false);
    }
    populateCurrencySelects();
    updateConverter();
    renderSplit();
    calculateTax();
  }

  function updateFlags() {
    const from = $("#from-currency")?.value || "USD";
    const to = $("#to-currency")?.value || "IDR";
    if ($("#from-flag")) $("#from-flag").textContent = FLAGS[from] || "💱";
    if ($("#to-flag")) $("#to-flag").textContent = FLAGS[to] || "💱";
  }

  function updateConverter() {
    const amountInput = $("#amount");
    const result = $("#result-value");
    const rateText = $("#result-rate");
    const from = $("#from-currency")?.value;
    const to = $("#to-currency")?.value;
    const amount = Number(amountInput?.value);

    updateFlags();
    if (!result || !from || !to || !Number.isFinite(amount) || amount < 0) {
      if (result) result.textContent = "—";
      if (rateText) rateText.textContent = "Enter a valid amount.";
      return;
    }

    const rate = getRate(from, to);
    if (rate == null) {
      result.textContent = "—";
      if (rateText) rateText.textContent = "Rate unavailable.";
      return;
    }

    let converted = amount * rate;
    result.textContent = currencyFormat(converted, to);
    if (rateText) {
      rateText.textContent = `1 ${from} = ${formatNumber(rate, 6)} ${to}` +
        (state.ratesDate ? ` · ${dateLabel(state.ratesDate)}` : "");
    }
  }

  function renderCrypto() {
    const list = $("#crypto-list");
    if (!list) return;
    list.replaceChildren();

    if (!state.crypto.length) {
      const item = document.createElement("li");
      item.className = "coin";
      item.textContent = "Crypto unavailable.";
      list.append(item);
      return;
    }

    state.crypto.forEach((coin) => {
      const item = document.createElement("li");
      item.className = "coin";
      if (coin.image) {
        const image = document.createElement("img");
        image.src = coin.image;
        image.alt = "";
        image.width = 28;
        image.height = 28;
        item.append(image);
      }
      const details = document.createElement("span");
      details.className = "coin-details";
      const name = document.createElement("strong");
      name.textContent = `${coin.name} (${coin.symbol.toUpperCase()})`;
      const price = document.createElement("span");
      price.textContent = currencyFormat(coin.current_price, "USD");
      details.append(name, price);

      const change = document.createElement("span");
      const percent = Number(coin.price_change_percentage_24h);
      change.className = "change";
      change.textContent = Number.isFinite(percent) ? `${percent >= 0 ? "+" : ""}${percent.toFixed(2)}%` : "—";
      change.classList.toggle("up", percent >= 0);
      change.classList.toggle("down", percent < 0);

      item.append(details, change);
      list.append(item);
    });
  }

  async function loadCrypto() {
    const meta = $("#crypto-meta");
    if (meta) meta.textContent = "Loading prices…";
    try {
      const data = await requestJSON("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=bitcoin,ethereum,solana,ripple&order=market_cap_desc&per_page=4&page=1&sparkline=false&price_change_percentage=24h");
      if (!Array.isArray(data)) throw new Error();
      state.crypto = data;
      writeStorage(STORAGE.crypto, { data, fetchedAt: Date.now() });
      if (meta) meta.textContent = `Updated ${new Date().toLocaleTimeString()}`;
    } catch {
      const cached = readStorage(STORAGE.crypto);
      state.crypto = Array.isArray(cached?.data) ? cached.data : [];
      if (meta) meta.textContent = state.crypto.length ? "Showing cached prices" : "Crypto unavailable.";
    }
    renderCrypto();
  }

  function createPerson(name = "", amount = "", currency = "IDR") {
    return { id: `person-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name, amount, currency };
  }

  function addPerson() {
    state.people.push(createPerson("", "", $("#split-base")?.value || "IDR"));
    renderSplit();
  }

  function renderSplit() {
    const root = $("#people");
    if (!root) return;
    root.replaceChildren();

    if (!state.people.length) state.people.push(createPerson("Person 1", "0", $("#split-base")?.value || "IDR"));

    state.people.forEach((person, index) => {
      const row = document.createElement("div");
      row.className = "person-row";
      row.dataset.personId = person.id;

      const nameLabel = document.createElement("label");
      nameLabel.className = "field";
      const nameCaption = document.createElement("span");
      nameCaption.className = "field-label";
      nameCaption.textContent = `Person ${index + 1}`;
      const nameInput = document.createElement("input");
      nameInput.type = "text";
      nameInput.value = person.name;
      nameInput.placeholder = `Person ${index + 1}`;
      nameInput.dataset.field = "name";
      nameLabel.append(nameCaption, nameInput);

      const amountLabel = document.createElement("label");
      amountLabel.className = "field";
      const amountCaption = document.createElement("span");
      amountCaption.className = "field-label";
      amountCaption.textContent = "Amount paid";
      const amountInput = document.createElement("input");
      amountInput.type = "number";
      amountInput.min = "0";
      amountInput.step = "any";
      amountInput.value = person.amount;
      amountInput.dataset.field = "amount";
      amountLabel.append(amountCaption, amountInput);

      const currencyLabel = document.createElement("label");
      currencyLabel.className = "field";
      const currencyCaption = document.createElement("span");
      currencyCaption.className = "field-label";
      currencyCaption.textContent = "Currency";
      const currencySelect = document.createElement("select");
      currencySelect.dataset.field = "currency";
      populateSelect(currencySelect, state.currencies, person.currency);
      currencyLabel.append(currencyCaption, currencySelect);

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-small";
      remove.textContent = "Remove";
      remove.dataset.removePerson = person.id;

      row.append(nameLabel, amountLabel, currencyLabel, remove);
      root.append(row);
    });

    updateSplitSummary();
  }

  function splitResults() {
    const base = $("#split-base")?.value || "IDR";
    const tip = Number($("#tip")?.value || 0);
    const people = state.people.map((person) => ({
      name: person.name || "Person",
      amount: Number(person.amount) || 0,
      currency: person.currency,
      rate: getRate(person.currency, base) ?? 0
    }));

    const converted = people.map((p) => ({ ...p, converted: p.amount * p.rate }));
    const subtotal = converted.reduce((sum, p) => sum + p.converted, 0);
    const tipAmount = subtotal * Math.max(0, tip) / 100;
    const total = subtotal + tipAmount;
    const share = converted.length ? total / converted.length : 0;
    const balances = converted.map((p) => ({ name: p.name, balance: p.converted - share }));

    const owes = balances.filter((i) => i.balance < -0.005).map((i) => ({ name: i.name, amount: -i.balance }));
    const receives = balances.filter((i) => i.balance > 0.005).map((i) => ({ name: i.name, amount: i.balance }));
    const settlements = [];
    let i = 0, j = 0;
    while (i < owes.length && j < receives.length) {
      const amount = Math.min(owes[i].amount, receives[j].amount);
      settlements.push({ from: owes[i].name, to: receives[j].name, amount });
      owes[i].amount -= amount;
      receives[j].amount -= amount;
      if (owes[i].amount < 0.01) i++;
      if (receives[j].amount < 0.01) j++;
    }
    return { base, subtotal, tip: tipAmount, total, share, settlements };
  }

  function updateSplitSummary() {
    const result = splitResults();
    const base = result.base;
    setText("#split-subtotal", currencyFormat(result.subtotal, base));
    setText("#split-tip", currencyFormat(result.tip, base));
    setText("#split-total", currencyFormat(result.total, base));
    setText("#split-share", currencyFormat(result.share, base));

    const list = $("#settlements");
    if (!list) return;
    list.replaceChildren();

    if (!result.settlements.length) {
      const item = document.createElement("li");
      item.textContent = "Everyone is settled.";
      list.append(item);
      return;
    }

    result.settlements.forEach((s) => {
      const item = document.createElement("li");
      item.textContent = `${s.from} pays ${s.to} ${currencyFormat(s.amount, base)}`;
      list.append(item);
    });
  }

  function calculateTax() {
    const cif = Number($("#tax-cif")?.value);
    const currency = $("#tax-currency")?.value || "USD";
    const duty = Number($("#tax-duty")?.value || 0);
    const excise = Number($("#tax-excise")?.value || 0);
    const ppn = Number($("#tax-ppn")?.value || 0);
    const pph = Number($("#tax-pph")?.value || 0);
    const rate = getRate(currency, "IDR");

    const root = $("#tax-results");
    if (!root) return;
    root.replaceChildren();

    if (![cif, duty, excise, ppn, pph].every(Number.isFinite) || cif < 0 || rate == null) {
      return;
    }

    const cifIDR = cif * rate;
    const dutyAmount = cifIDR * duty / 100;
    const dpp = cifIDR + dutyAmount + excise;
    const ppnAmount = dpp * ppn / 100;
    const pphAmount = dpp * pph / 100;
    const totalTax = dutyAmount + excise + ppnAmount + pphAmount;

    const data = {
      "CIF Value (IDR)": cifIDR,
      "Import Duty": dutyAmount,
      "Excise": excise,
      "PPN (VAT)": ppnAmount,
      "PPh 22": pphAmount,
      "Total Tax": totalTax
    };

    Object.entries(data).forEach(([key, value]) => {
      const term = document.createElement("dt");
      term.textContent = key;
      const desc = document.createElement("dd");
      desc.textContent = currencyFormat(value, "IDR");
      root.append(term, desc);
    });
  }

  /* ===== Catatan Keuangan & Export ===== */
  const noteForm = $("#noteForm");
  const noteList = $("#noteList");
  const noteEmpty = $("#noteEmpty");
  const noteCount = $("#noteCount");
  const exportTxtBtn = $("#exportTxtBtn");
  const exportJsonBtn = $("#exportJsonBtn");

  function saveNotes() {
    writeStorage(STORAGE.notes, notes);
  }

  function renderNotes() {
    if (!noteList) return;
    noteList.replaceChildren();
    if (noteCount) noteCount.textContent = notes.length;
    if (noteEmpty) noteEmpty.style.display = notes.length ? "none" : "block";

    if (exportTxtBtn) exportTxtBtn.disabled = notes.length === 0;
    if (exportJsonBtn) exportJsonBtn.disabled = notes.length === 0;

    notes.forEach((note) => {
      const li = document.createElement("li");
      li.className = "note-item";

      const info = document.createElement("div");
      info.className = "note-item__info";
      const title = document.createElement("strong");
      title.textContent = note.title;
      const meta = document.createElement("small");
      let metaText = formatDate(note.createdAt);
      if (note.amount !== null && note.amount !== "") {
        metaText += ` · ${formatRupiah(note.amount)}`;
      }
      meta.textContent = metaText;
      info.append(title, meta);

      if (note.body) {
        const body = document.createElement("p");
        body.textContent = note.body;
        info.append(body);
      }

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-small btn-danger";
      delBtn.textContent = "Hapus";
      delBtn.addEventListener("click", () => {
        notes = notes.filter(n => n.id !== note.id);
        saveNotes();
        renderNotes();
      });

      li.append(info, delBtn);
      noteList.append(li);
    });
  }

  if (noteForm) {
    noteForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const titleInput = $("#noteTitle");
      const amountInput = $("#noteAmount");
      const bodyInput = $("#noteBody");

      const title = titleInput.value.trim();
      if (!title) return;

      const rawAmount = amountInput.value.trim();
      const amount = rawAmount ? Number(rawAmount) : null;
      const body = bodyInput.value.trim();

      const newNote = {
        id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        amount,
        body,
        createdAt: new Date().toISOString()
      };

      notes.unshift(newNote);
      saveNotes();
      renderNotes();
      noteForm.reset();
    });
  }

  function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}


  function getExportStamp() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  }

  function buildNotesText() {
    const separator = '-'.repeat(40);
    const lines = [
      'CATATAN KEUANGAN',
      `Diekspor pada : ${formatDate(new Date().toISOString())}`,
      `Total catatan : ${notes.length}`,
      '='.repeat(40)
    ];

    notes.forEach((note, index) => {
      lines.push('');
      lines.push(`${index + 1}. ${note.title}`);
      if (note.amount !== null) {
        lines.push(`   Nominal : ${formatRupiah(note.amount)}`);
      }
      lines.push(`   Tanggal : ${formatDate(note.createdAt)}`);
      if (note.body) {
        lines.push(`   Isi     : ${note.body.split('\n').join('\n             ')}`);
      }
      lines.push(separator);
    });

    return lines.join('\n');
  }

  if (exportTxtBtn) {
    exportTxtBtn.addEventListener('click', () => {
      if (notes.length === 0) return;
      const content = '\uFEFF' + buildNotesText();
      downloadFile(content, `catatan-keuangan-${getExportStamp()}.txt`, 'text/plain');
    });
  }

  if (exportJsonBtn) {
    exportJsonBtn.addEventListener('click', () => {
      if (notes.length === 0) return;
      const payload = {
        app: 'Catatan Keuangan',
        exportedAt: new Date().toISOString(),
        total: notes.length,
        notes
      };
      downloadFile(
        JSON.stringify(payload, null, 2),
        `catatan-keuangan-${getExportStamp()}.json`,
        'application/json'
      );
    });
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const button = $("#theme-toggle");
    if (button) {
      const isDark = theme === "dark";
      button.setAttribute("aria-pressed", String(isDark));
      button.textContent = isDark ? "☀" : "◐";
    }
  }

  function initializeTheme() {
    const stored = readStorage(STORAGE.theme);
    const preferred = window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    applyTheme(stored === "dark" || stored === "light" ? stored : preferred);
  }

  function bindEvents() {
    ["#amount", "#from-currency", "#to-currency"].forEach((sel) => {
      $(sel)?.addEventListener("input", updateConverter);
      $(sel)?.addEventListener("change", updateConverter);
    });

    $("#swap-btn")?.addEventListener("click", () => {
      const from = $("#from-currency");
      const to = $("#to-currency");
      if (!from || !to) return;
      [from.value, to.value] = [to.value, from.value];
      updateConverter();
    });

    $("#crypto-refresh")?.addEventListener("click", loadCrypto);
    $("#add-person")?.addEventListener("click", addPerson);

    $("#people")?.addEventListener("input", (e) => {
      const field = e.target.dataset.field;
      const row = e.target.closest(".person-row");
      const person = state.people.find((p) => p.id === row?.dataset.personId);
      if (!person || !field) return;
      person[field] = e.target.value;
      updateSplitSummary();
    });

    $("#people")?.addEventListener("change", (e) => {
      const field = e.target.dataset.field;
      const row = e.target.closest(".person-row");
      const person = state.people.find((p) => p.id === row?.dataset.personId);
      if (!person || !field) return;
      person[field] = e.target.value;
      updateSplitSummary();
    });

    $("#people")?.addEventListener("click", (e) => {
      const id = e.target.dataset.removePerson;
      if (!id) return;
      state.people = state.people.filter((p) => p.id !== id);
      renderSplit();
    });

    ["#split-base", "#tip"].forEach((sel) => {
      $(sel)?.addEventListener("input", updateSplitSummary);
      $(sel)?.addEventListener("change", updateSplitSummary);
    });

    ["#tax-cif", "#tax-currency", "#tax-duty", "#tax-excise", "#tax-ppn", "#tax-pph"].forEach((sel) => {
      $(sel)?.addEventListener("input", calculateTax);
      $(sel)?.addEventListener("change", calculateTax);
    });

    $("#theme-toggle")?.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      applyTheme(next);
      writeStorage(STORAGE.theme, next);
    });

    window.addEventListener("online", () => {
      setNetworkStatus(true);
      loadRates();
      loadCrypto();
    });
    window.addEventListener("offline", () => setNetworkStatus(false));
  }

  function initialize() {
    initializeTheme();
    bindEvents();
    state.people = [createPerson("Person 1", "0", "IDR"), createPerson("Person 2", "0", "IDR")];
    populateCurrencySelects();
    renderSplit();
    renderNotes();
    setNetworkStatus(navigator.onLine);
    loadRates();
    loadCrypto();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }
})();

/* ===== Bottom Navigation & Tab Switching ===== */
(function() {
  const SHEET_MENU = [
    { id: 'split', label: 'Split Bill', icon: '🧾', desc: 'Bagi tagihan dengan teman' },
    { id: 'tax', label: 'Simulasi Pajak Impor', icon: '📦', desc: 'Hitung bea dan pajak impor' },
  ];
  
  const TAB_IDS = ['converter', 'crypto', 'split', 'tax', 'note', 'history'];
  const DEFAULT_TAB = 'converter';
  
  let navEl, sheetEl, backdropEl, sheetListEl, menuBtn;
  
  function showTab(tabId, options = {}) {
    const { updateHash = true, scroll = true } = options;
    if (!TAB_IDS.includes(tabId)) return;
    
    TAB_IDS.forEach((id) => {
      const section = document.getElementById(id);
      if (section) section.classList.toggle('tab-hidden', id !== tabId);
    });
    
    document.querySelectorAll('[data-tab]').forEach((btn) => {
      const isActive = btn.dataset.tab === tabId;
      btn.classList.toggle('is-active', isActive);
      if (isActive) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    
    const isMenuTab = SHEET_MENU.some((item) => item.id === tabId);
    if (menuBtn) menuBtn.classList.toggle('is-active', isMenuTab);
    
    if (updateHash && window.location.hash !== '#' + tabId) {
      window.history.replaceState(null, '', '#' + tabId);
    }
    
    if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  
  function renderSheetMenu() {
    if (!sheetListEl) return;
    sheetListEl.innerHTML = '';
    
    SHEET_MENU.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sheet-item';
      btn.dataset.tab = item.id;
      
      const icon = document.createElement('span');
      icon.className = 'sheet-item__icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = item.icon;
      
      const text = document.createElement('span');
      text.className = 'sheet-item__text';
      const title = document.createElement('strong');
      title.textContent = item.label;
      const desc = document.createElement('small');
      desc.textContent = item.desc || '';
      text.append(title, desc);
      
      btn.append(icon, text);
      btn.addEventListener('click', () => {
        closeSheet();
        showTab(item.id);
      });
      sheetListEl.appendChild(btn);
    });
  }
  
  function openSheet() {
    if (!sheetEl) return;
    sheetEl.classList.add('is-open');
    backdropEl.classList.add('is-open');
    menuBtn.setAttribute('aria-expanded', 'true');
  }
  
  function closeSheet() {
    if (!sheetEl) return;
    sheetEl.classList.remove('is-open');
    backdropEl.classList.remove('is-open');
    menuBtn.setAttribute('aria-expanded', 'false');
  }
  
  function isSheetOpen() {
    return sheetEl && sheetEl.classList.contains('is-open');
  }
  
  function initBottomNav() {
    navEl = document.getElementById('bottomNav');
    sheetEl = document.getElementById('bottomSheet');
    backdropEl = document.getElementById('sheetBackdrop');
    sheetListEl = document.getElementById('sheetList');
    menuBtn = document.getElementById('menuToggle');
    
    if (!navEl) return;
    
    renderSheetMenu();
    
    navEl.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => showTab(btn.dataset.tab));
    });
    
    if (menuBtn) {
      menuBtn.addEventListener('click', () => {
        isSheetOpen() ? closeSheet() : openSheet();
      });
    }
    
    if (backdropEl) backdropEl.addEventListener('click', closeSheet);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isSheetOpen()) closeSheet();
    });
    
    window.addEventListener('hashchange', () => {
      const id = window.location.hash.slice(1);
      if (TAB_IDS.includes(id)) showTab(id, { updateHash: false });
    });
    
    const initial = window.location.hash.slice(1);
    showTab(TAB_IDS.includes(initial) ? initial : DEFAULT_TAB, { updateHash: false, scroll: false });
  }
  
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBottomNav);
  } else {
    initBottomNav();
  }
})();
