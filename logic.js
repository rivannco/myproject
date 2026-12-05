// logic.js - Pure Vanilla JavaScript Financial Logic Module (ES6+)
(() => {
  'use strict';

  // ============================================================================
  // 1. smartParseAndCalc(inputString)
  // ============================================================================
  function smartParseAndCalc(inputString) {
    if (typeof inputString !== 'string' || inputString.trim() === '') {
      return { amount: 0, currency: null };
    }

    const str = inputString.trim();

    // Extract currency code (last 3 letters, uppercase)
    const currencyMatch = str.match(/([A-Z]{3})\b/);
    const currency = currencyMatch ? currencyMatch[1] : null;

    // Remove currency code and clean the string
    let cleanStr = str.replace(/[A-Z]{3}/gi, '').trim();

    // Replace common thousand separators with nothing, decimal separators with dot
    cleanStr = cleanStr
      .replace(/[.,]/g, (match, index, string) => {
        if (index === string.length - 1) return match;
        if (index === string.length - 2 && /\d/.test(string[index + 1])) return '.';
        return '';
      });

    // Extract numbers and operators
    const tokens = cleanStr.match(/(-?\d+\.?\d*|[\+\-\*\/])/g) || [];
    if (tokens.length === 0) {
      return { amount: 0, currency };
    }

    // Validate tokens
    for (const token of tokens) {
      if (!/^-?\d+\.?\d*$/.test(token) && !/^[\+\-\*\/]$/.test(token)) {
        return { amount: 0, currency };
      }
    }

    // Convert tokens to numbers
    const numbers = tokens.filter(t => /^-?\d+\.?\d*$/.test(t)).map(Number);

    if (numbers.length === 0) {
      return { amount: 0, currency };
    }

    // Calculate result safely without eval()
    let result = numbers[0];
    for (let i = 1; i < numbers.length; i++) {
      const op = tokens.find(t => /^[\+\-\*\/]$/.test(t));
      if (!op) break;

      const nextNum = numbers[i];
      switch (op) {
        case '+':
          result += nextNum;
          break;
        case '-':
          result -= nextNum;
          break;
        case '*':
          result *= nextNum;
          break;
        case '/':
          if (nextNum === 0) {
            return { amount: 0, currency };
          }
          result /= nextNum;
          break;
      }
    }

    result = Math.round(result * 100) / 100;

    return { amount: result, currency };
  }

  // ============================================================================
  // 2. numberToWords(amount, lang)
  // ============================================================================
  function numberToWords(amount, lang = 'en') {
    if (typeof amount !== 'number' || isNaN(amount) || amount < 0 || amount > 999999999999) {
      return '';
    }

    const isIndonesian = lang === 'id';

    const units = isIndonesian
      ? ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan']
      : ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

    const teens = isIndonesian
      ? ['sepuluh', 'sebelas', 'dua belas', 'tiga belas', 'empat belas', 'lima belas', 'enam belas', 'tujuh belas', 'delapan belas', 'sembilan belas']
      : ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];

    const tens = isIndonesian
      ? ['', 'sepuluh', 'dua puluh', 'tiga puluh', 'empat puluh', 'lima puluh', 'enam puluh', 'tujuh puluh', 'delapan puluh', 'sembilan puluh']
      : ['', 'ten', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

    const scales = isIndonesian
      ? ['', 'ribu', 'juta', 'miliar', 'triliun']
      : ['', 'thousand', 'million', 'billion', 'trillion'];

    const decimalWords = isIndonesian ? 'koma' : 'point';

    if (amount === 0) {
      return isIndonesian ? 'nol' : 'zero';
    }

    const parts = amount.toString().split('.');
    const integerPart = parseInt(parts[0], 10) || 0;
    const decimalPart = parts[1] ? parseInt(parts[1].substring(0, 2), 10) : 0;

    let result = '';

    if (integerPart > 0) {
      let num = integerPart;
      let scaleIndex = 0;

      while (num > 0) {
        const chunk = num % 1000;
        num = Math.floor(num / 1000);

        if (chunk !== 0) {
          let chunkWords = '';

          const hundreds = Math.floor(chunk / 100);
          const remainder = chunk % 100;

          if (hundreds > 0) {
            chunkWords += units[hundreds] + ' ratus';
          }

          if (remainder > 0) {
            if (hundreds > 0) chunkWords += ' ';
            if (remainder < 10) {
              chunkWords += units[remainder];
            } else if (remainder < 20) {
              chunkWords += teens[remainder - 10];
            } else {
              const ten = Math.floor(remainder / 10);
              const unit = remainder % 10;
              chunkWords += tens[ten];
              if (unit > 0) {
                chunkWords += ' ' + units[unit];
              }
            }
          }

          if (scaleIndex > 0) {
            chunkWords += ' ' + scales[scaleIndex];
          }

          if (result) {
            result = chunkWords + ' ' + result;
          } else {
            result = chunkWords;
          }
        }

        scaleIndex++;
      }
    }

    if (decimalPart > 0) {
      result += ' ' + decimalWords + ' ';
      const decimalStr = decimalPart.toString().padStart(2, '0');

      for (let i = 0; i < decimalStr.length; i++) {
        const digit = parseInt(decimalStr[i], 10);
        if (i > 0 || digit > 0) {
          result += units[digit] + ' ';
        }
      }
    }

    result = result.trim();
    if (result) {
      result = result.charAt(0).toUpperCase() + result.slice(1);
    }

    return result;
  }

  // ============================================================================
  // 3. calculateImportTax(cifAmount, exchangeRate, bmPercent, ppnPercent, pphPercent)
  // ============================================================================
  function calculateImportTax(cifAmount, exchangeRate, bmPercent, ppnPercent, pphPercent) {
    if (typeof cifAmount !== 'number' || cifAmount < 0 ||
        typeof exchangeRate !== 'number' || exchangeRate <= 0 ||
        typeof bmPercent !== 'number' || bmPercent < 0 ||
        typeof ppnPercent !== 'number' || ppnPercent < 0 ||
        typeof pphPercent !== 'number' || pphPercent < 0) {
      return {
        customsValue: 0,
        bm: 0,
        importValue: 0,
        ppn: 0,
        pph: 0,
        total: 0,
        error: 'Invalid input: all parameters must be non-negative numbers and exchangeRate must be positive'
      };
    }

    const customsValue = Math.round(cifAmount * exchangeRate * 100) / 100;
    const bm = Math.round(customsValue * bmPercent / 100 * 100) / 100;
    const importValue = Math.round((customsValue + bm) * 100) / 100;
    const ppn = Math.round(importValue * ppnPercent / 100 * 100) / 100;
    const pph = Math.round(importValue * pphPercent / 100 * 100) / 100;
    const total = Math.round((customsValue + bm + ppn + pph) * 100) / 100;

    return {
      customsValue,
      bm,
      importValue,
      ppn,
      pph,
      total
    };
  }

  // ============================================================================
  // 4. analyzeRateTrend(ratesArray)
  // ============================================================================
  function analyzeRateTrend(ratesArray) {
    if (!Array.isArray(ratesArray) || ratesArray.length === 0) {
      return {
        sma: 0,
        highest: 0,
        lowest: 0,
        percentageChange: 0,
        trend: 'stable',
        error: 'Invalid input: ratesArray must be a non-empty array'
      };
    }

    for (const item of ratesArray) {
      if (typeof item !== 'object' || item === null ||
          typeof item.date !== 'string' || typeof item.rate !== 'number' || item.rate <= 0) {
        return {
          sma: 0,
          highest: 0,
          lowest: 0,
          percentageChange: 0,
          trend: 'stable',
          error: 'Invalid input: each item must have date (string) and rate (positive number)'
        };
      }
    }

    const sortedRates = [...ratesArray].sort((a, b) => new Date(a.date) - new Date(b.date));
    const rates = sortedRates.map(item => item.rate);

    const smaDays = Math.min(7, rates.length);
    const sma = rates.slice(-smaDays).reduce((sum, rate) => sum + rate, 0) / smaDays;
    const smaRounded = Math.round(sma * 10000) / 10000;

    const highest = Math.max(...rates);
    const lowest = Math.min(...rates);

    let percentageChange = 0;
    if (rates.length > 1) {
      const latestRate = rates[rates.length - 1];
      const previousRate = rates[rates.length - 2];
      percentageChange = Math.round(((latestRate - previousRate) / previousRate) * 100 * 100) / 100;
    }

    let trend = 'stable';
    if (percentageChange > 0.5) {
      trend = 'up';
    } else if (percentageChange < -0.5) {
      trend = 'down';
    }

    return {
      sma: smaRounded,
      highest,
      lowest,
      percentageChange,
      trend
    };
  }

  // ============================================================================
  // 5. calculateSplitBill(expenses, ratesToBase, baseCurrency)
  // ============================================================================
  function calculateSplitBill(expenses, ratesToBase, baseCurrency = 'USD') {
    if (!Array.isArray(expenses) || expenses.length === 0) {
      return { settlements: [], total: 0, error: 'Invalid input: expenses must be a non-empty array' };
    }

    if (typeof ratesToBase !== 'object' || ratesToBase === null) {
      return { settlements: [], total: 0, error: 'Invalid input: ratesToBase must be an object' };
    }

    if (typeof baseCurrency !== 'string' || baseCurrency.trim() === '') {
      return { settlements: [], total: 0, error: 'Invalid input: baseCurrency must be a non-empty string' };
    }

    for (const expense of expenses) {
      if (typeof expense !== 'object' || expense === null ||
          typeof expense.payer !== 'string' || expense.payer.trim() === '' ||
          typeof expense.amount !== 'number' || expense.amount <= 0 ||
          typeof expense.currency !== 'string' || expense.currency.trim() === '') {
        return { settlements: [], total: 0, error: 'Invalid expense item' };
      }
    }

    for (const [currency, rate] of Object.entries(ratesToBase)) {
      if (typeof currency !== 'string' || typeof rate !== 'number' || rate <= 0) {
        return { settlements: [], total: 0, error: 'Invalid currency rate in ratesToBase' };
      }
    }

    const convertedExpenses = expenses.map(expense => {
      const rate = ratesToBase[expense.currency] || 1;
      const amountInBase = Math.round(expense.amount * rate * 100) / 100;
      return {
        payer: expense.payer.trim(),
        amount: amountInBase
      };
    });

    const total = convertedExpenses.reduce((sum, expense) => sum + expense.amount, 0);
    const average = Math.round((total / convertedExpenses.length) * 100) / 100;

    const netAmounts = {};
    for (const expense of convertedExpenses) {
      netAmounts[expense.payer] = (netAmounts[expense.payer] || 0) + expense.amount;
    }

    const debtors = [];
    const creditors = [];

    for (const [payer, amount] of Object.entries(netAmounts)) {
      if (amount > average) {
        debtors.push({ payer, amount: Math.round((amount - average) * 100) / 100 });
      } else if (amount < average) {
        creditors.push({ payer, amount: Math.round((average - amount) * 100) / 100 });
      }
    }

    const settlements = [];
    let debtorIndex = 0;
    let creditorIndex = 0;

    while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
      const debtor = debtors[debtorIndex];
      const creditor = creditors[creditorIndex];

      const amountToSettle = Math.min(debtor.amount, creditor.amount);

      if (amountToSettle > 0) {
        settlements.push({
          from: debtor.payer,
          to: creditor.payer,
          amount: amountToSettle
        });
      }

      debtor.amount -= amountToSettle;
      creditor.amount -= amountToSettle;

      if (debtor.amount <= 0) debtorIndex++;
      if (creditor.amount <= 0) creditorIndex++;
    }

    return {
      settlements,
      total,
      average
    };
  }

  // Expose globally for app.js
  window.EconomicLogic = {
    smartParseAndCalc,
    numberToWords,
    calculateImportTax,
    analyzeRateTrend,
    calculateSplitBill
  };
  Object.assign(window, window.EconomicLogic);
})();
