// Save data for an approved update without copying the calculation engine.
// Menus and data-entry workflows contain callbacks, so finish those first.
globalThis.InfiniCalcSession = {
  capture() {
    if (AdvancedTools.phase !== "expression") {
      throw new Error("Finish the current scientific menu or data entry and return to an expression before updating.");
    }
    const snapshot = {
      schema: INFINICALC_RELEASE.stateSchema,
      expression: expressionInput.value,
      selection: [expressionInput.selectionStart, expressionInput.selectionEnd],
      angleMode, lastAnswer, previousAnswer, currentResult, calculationCompleted,
      errorMessage, displayFormat, overwriteMode, poweredOff,
      editHistory, editHistoryIndex, calculationHistory, calculationHistoryIndex,
      variables: calculatorVariables,
      tools: {
        activeMode: AdvancedTools.activeMode,
        base: AdvancedTools.base,
        matrices: AdvancedTools.matrices,
        vectors: AdvancedTools.vectors,
        sheet: AdvancedTools.sheet,
        statRows: AdvancedTools.statRows,
        regression: AdvancedTools.regression,
        savedExpression: AdvancedTools.savedExpression,
        lastScalar: AdvancedTools.lastScalar
      }
    };
    // A detached copy cannot change while the worker considers the update.
    return JSON.parse(JSON.stringify(snapshot, (key, value) => {
      if (typeof value === "number" && !Number.isFinite(value)) {
        throw new Error("The current calculation cannot be saved safely yet.");
      }
      return value;
    }));
  },

  restore(snapshot) {
    // Validate before assigning stored values to the running calculator.
    function isRecord(value) {
      return value !== null && typeof value === "object" && !Array.isArray(value);
    }
    function isText(value) {
      return typeof value === "string" && value.length <= MAX_EXPRESSION_LENGTH;
    }
    function isVector(value) {
      return Array.isArray(value) && [2, 3].includes(value.length) && value.every(Number.isFinite);
    }
    function isMatrix(value) {
      try {
        // Reuse the numerical engine's shape/range rules, without calculating.
        validateMatrix(value);
        return true;
      } catch (error) {
        return false;
      }
    }
    function isMathValue(value) {
      if (typeof value === "number") return Number.isFinite(value);
      if (!isRecord(value)) return false;
      if (value.kind === "complex") return Number.isFinite(value.re) && Number.isFinite(value.im);
      if (value.kind === "polar") return Number.isFinite(value.magnitude) && value.magnitude >= 0 && Number.isFinite(value.angle);
      if (value.kind === "matrix") return isMatrix(value.data);
      if (value.kind === "vector") return isVector(value.data);
      return false;
    }
    function isNamedDataset(value, validate) {
      return isRecord(value) && Object.entries(value).every(([name, data]) =>
        /^[A-D]$/.test(name) && validate(data));
    }
    function isSavedData(value, depth = 0) {
      if (depth > 12) return false;
      if (value === null || typeof value === "string" || typeof value === "boolean") return true;
      if (typeof value === "number") return Number.isFinite(value);
      if (Array.isArray(value)) return value.every(item => isSavedData(item, depth + 1));
      if (typeof value === "object") return Object.entries(value).every(([key, item]) =>
        !["__proto__", "constructor", "prototype"].includes(key) && isSavedData(item, depth + 1));
      return false;
    }
    if (!isSavedData(snapshot)) return false;
    // Detach first so validation checks exactly the JSON data we will apply.
    // In particular, JSON turns sparse array slots into explicit null values.
    snapshot = JSON.parse(JSON.stringify(snapshot));
    if (!isRecord(snapshot) || snapshot.schema !== INFINICALC_RELEASE.stateSchema ||
        !isText(snapshot.expression) ||
        !["degrees", "radians", "gradians"].includes(snapshot.angleMode) ||
        !["decimal", "engineering", "fraction", "mixed", "dms", "factorized"].includes(snapshot.displayFormat) ||
        !Array.isArray(snapshot.selection) || snapshot.selection.length !== 2 ||
        !snapshot.selection.every(value => Number.isInteger(value) && value >= 0 && value <= snapshot.expression.length) ||
        snapshot.selection[0] > snapshot.selection[1] ||
        !Array.isArray(snapshot.editHistory) || snapshot.editHistory.length > 100 || !snapshot.editHistory.every(isText) ||
        !Array.isArray(snapshot.calculationHistory) || snapshot.calculationHistory.length > 50 || !snapshot.calculationHistory.every(isText) ||
        !Number.isInteger(snapshot.editHistoryIndex) || !Number.isInteger(snapshot.calculationHistoryIndex) ||
        !isRecord(snapshot.variables) || !isRecord(snapshot.tools) || !Object.hasOwn(TOOL_MODES, snapshot.tools.activeMode) ||
        ![2, 8, 10, 16].includes(snapshot.tools.base) ||
        !Array.isArray(snapshot.tools.statRows) || snapshot.tools.statRows.length > 1000 ||
        !snapshot.tools.statRows.every(row => Array.isArray(row) && row.length === 2 && row.every(isText)) ||
        !isNamedDataset(snapshot.tools.matrices, isMatrix) || !isNamedDataset(snapshot.tools.vectors, isVector) ||
        !isRecord(snapshot.tools.sheet) || !Object.entries(snapshot.tools.sheet).every(([address, value]) =>
          /^[A-E](?:[1-9]|[1-3][0-9]|4[0-5])$/.test(address) && isText(value)) ||
        !["one", "linear", "quadratic", "log", "exponential", "exponential-base", "power", "inverse"].includes(snapshot.tools.regression) ||
        !isText(snapshot.tools.savedExpression) ||
        !(snapshot.tools.lastScalar === null || Number.isFinite(snapshot.tools.lastScalar)) ||
        !isMathValue(snapshot.lastAnswer) || !isMathValue(snapshot.previousAnswer) ||
        !(snapshot.currentResult === null || isMathValue(snapshot.currentResult)) ||
        (snapshot.calculationCompleted && snapshot.currentResult === null) ||
        snapshot.editHistoryIndex < 0 || snapshot.editHistoryIndex >= snapshot.editHistory.length ||
        snapshot.calculationHistoryIndex < 0 || snapshot.calculationHistoryIndex > snapshot.calculationHistory.length) {
      return false;
    }
    for (const field of ["calculationCompleted", "overwriteMode", "poweredOff"]) {
      if (typeof snapshot[field] !== "boolean") return false;
    }
    if (typeof snapshot.errorMessage !== "string") return false;
    for (const name of Object.keys(calculatorVariables)) {
      if (typeof snapshot.variables[name] !== "number" || !Number.isFinite(snapshot.variables[name])) return false;
    }

    // A valid numeric value must also be safe for its selected display format.
    if (snapshot.calculationCompleted && !snapshot.errorMessage) {
      const value = snapshot.currentResult;
      if (snapshot.tools.activeMode === "base" &&
          (!Number.isInteger(value) || value < -2147483648 || value > 2147483647)) return false;
      if (typeof value === "number" && snapshot.displayFormat === "factorized" &&
          (!Number.isInteger(value) || value < 2 || value > 1e9)) return false;
      if (typeof value === "number" && snapshot.displayFormat === "dms" &&
          !Number.isFinite(Math.abs(value) * 3600 * 1e6)) return false;
    }

    // Restore the scientific datasets through the existing expression view.
    for (const field of ["base", "matrices", "vectors", "sheet", "statRows", "regression", "savedExpression", "lastScalar"]) {
      AdvancedTools[field] = snapshot.tools[field];
    }
    AdvancedTools.expressionMode(snapshot.tools.activeMode, false);
    expressionInput.value = snapshot.expression;
    expressionInput.setSelectionRange(snapshot.selection[0], snapshot.selection[1]);
    angleMode = snapshot.angleMode;
    lastAnswer = snapshot.lastAnswer;
    previousAnswer = snapshot.previousAnswer;
    currentResult = snapshot.currentResult;
    calculationCompleted = snapshot.calculationCompleted;
    errorMessage = snapshot.errorMessage;
    displayFormat = snapshot.displayFormat;
    overwriteMode = snapshot.overwriteMode;
    editHistory = snapshot.editHistory;
    editHistoryIndex = snapshot.editHistoryIndex;
    calculationHistory = snapshot.calculationHistory;
    calculationHistoryIndex = snapshot.calculationHistoryIndex;
    for (const name of Object.keys(calculatorVariables)) calculatorVariables[name] = snapshot.variables[name];
    setPoweredOff(snapshot.poweredOff);
    updateDisplay();
    AdvancedTools.updateOptions();
    AdvancedTools.decorateScreen();
    if (snapshot.poweredOff) {
      // Redraw the OFF view without running the clear/reset action again.
      display.textContent = "OFF";
      operationDisplay.textContent = "Press ON to return to the calculator.";
    }
    return true;
  }
};
