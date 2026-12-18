// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// Utility tools — converters, calculators, ZIP. Fully client-side.
(function () {
  const groups = {
    Length: { base: "meter", units: { meter: 1, kilometer: 1000, mile: 1609.344, yard: 0.9144, foot: 0.3048, inch: 0.0254, centimeter: 0.01 } },
    Weight: { base: "kg", units: { kilogram: 1, gram: 0.001, pound: 0.45359237, ounce: 0.0283495231, ton: 1000 } },
    Data: { base: "byte", units: { byte: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4 } },
  };
  const temperatureUnits = ["Celsius", "Fahrenheit", "Kelvin"];
  const allUnits = [...Object.values(groups).flatMap((g) => Object.keys(g.units)), ...temperatureUnits];
  function unitGroup(unit) {
    if (temperatureUnits.includes(unit)) return "Temperature";
    for (const name of Object.keys(groups)) if (unit in groups[name].units) return name;
    return null;
  }

  ToolCores["unit-converter"] = function (value, fromUnit, toUnit) {
    const fromGroup = unitGroup(fromUnit);
    if (!fromGroup) throw new Error("Unknown unit: " + fromUnit);
    const toGroup = unitGroup(toUnit);
    if (!toGroup) throw new Error("Unknown unit: " + toUnit);
    if (fromGroup !== toGroup) throw new Error(fromUnit + " and " + toUnit + " are not in the same group — both must be Length, Weight, Data or Temperature units");
    let result;
    if (fromGroup === "Temperature") {
      let celsius = value;
      if (fromUnit === "Fahrenheit") celsius = (value - 32) * 5 / 9;
      if (fromUnit === "Kelvin") celsius = value - 273.15;
      result = celsius;
      if (toUnit === "Fahrenheit") result = celsius * 9 / 5 + 32;
      if (toUnit === "Kelvin") result = celsius + 273.15;
    } else {
      const u = groups[fromGroup].units;
      result = value * u[fromUnit] / u[toUnit];
    }
    result = Math.round(result * 1e6) / 1e6;
    return { result, group: fromGroup, text: value + " " + fromUnit + " = " + result + " " + toUnit };
  };

  ToolRegistry.register({
    id: "unit-converter", name: "Unit Converter", category: "Utilities", icon: "⚖️",
    description: "Length, weight, temperature and data-size conversions.",
    keywords: "unit convert length weight temperature miles km pounds kg fahrenheit celsius gb mb",
    cli: {
      mcp: true,
      inputs: "text", take: "args", args: [{ name: "value" }, { name: "from" }, { name: "to" }],
      options: [],
      examples: ["toolcrate unit-converter 1 mile kilometer"],
      smoke: { argv: ["1", "mile", "kilometer"] },
      run(ctx) {
        const [valueStr, from, to] = ctx.entries[0].args;
        const value = Number(valueStr);
        if (valueStr.trim() === "" || !Number.isFinite(value)) return { usageError: "value must be a number, got: " + valueStr };
        const fromGroup = unitGroup(from);
        if (!fromGroup) return { usageError: "Unknown unit: " + from + " (valid units: " + allUnits.join(", ") + ")" };
        const toGroup = unitGroup(to);
        if (!toGroup) return { usageError: "Unknown unit: " + to + " (valid units: " + allUnits.join(", ") + ")" };
        if (fromGroup !== toGroup) return { usageError: from + " and " + to + " are not in the same group — both must be Length, Weight, Data or Temperature units" };
        const r = ToolCores["unit-converter"](value, from, to);
        return { text: r.text, data: { value, from, to, result: r.result, group: r.group } };
      },
    },
    render(c, H) {
      const groupSel = document.createElement("select");
      groupSel.innerHTML = Object.keys(groups).concat(["Temperature"]).map((g) => '<option>' + g + "</option>").join("");
      const fromSel = document.createElement("select");
      const toSel = document.createElement("select");
      const val = document.createElement("input"); val.type = "number"; val.value = 1;
      const out = H.resultArea();
      function fillUnits() {
        const g = groupSel.value;
        const units = g === "Temperature" ? ["Celsius", "Fahrenheit", "Kelvin"] : Object.keys(groups[g].units);
        fromSel.innerHTML = units.map((u) => "<option>" + u + "</option>").join("");
        toSel.innerHTML = units.map((u) => "<option>" + u + "</option>").join("");
        toSel.selectedIndex = Math.min(1, units.length - 1);
        convert();
      }
      function convert() {
        out.innerHTML = "";
        const v = parseFloat(val.value);
        if (isNaN(v)) return;
        const r = ToolCores["unit-converter"](v, fromSel.value, toSel.value);
        out.append(H.el("p", null, r.text));
      }
      [groupSel, fromSel, toSel].forEach((s) => s.addEventListener("change", s === groupSel ? fillUnits : convert));
      val.addEventListener("input", convert);
      c.append(H.row(groupSel), H.row(val, fromSel, H.el("span", null, "→"), toSel), out);
      fillUnits();
    },
  });

  ToolCores["zip-creator"] = async function (items) {
    if (!items.length) throw new Error("Choose at least one file.");
    const zip = new JSZip();
    items.forEach((it) => zip.file(it.name, it.bytes));
    return zip.generateAsync({ type: "uint8array" });
  };

  ToolRegistry.register({
    id: "zip-creator", name: "ZIP Creator", category: "Utilities", icon: "🗜️",
    description: "Bundle any files into a single ZIP archive.",
    keywords: "zip archive compress bundle files folder",
    cli: {
      mcp: true,
      inputs: "combine", outputKind: "files",
      examples: ["toolcrate zip-creator report.pdf photo.jpg notes.txt", "toolcrate zip-creator docs/ -o docs.zip"],
      smoke: { argv: ["{DATA}/notes.txt", "{DATA}/data.csv"] },
      async run(ctx) {
        const items = ctx.entries.map((e) => ({ name: e.name.split(/[\\/]/).pop(), bytes: e.bytes }));
        const bytes = await ToolCores["zip-creator"](items);
        return { artifacts: [{ name: "archive.zip", bytes }] };
      },
    },
    render(c, H) {
      let files = [];
      const out = H.resultArea();
      c.append(
        H.dropzone({ multiple: true, label: "Drop any files here or click to choose (multiple)", onFiles: (f) => { files = f; } }),
        H.row(H.button("Create ZIP", async (b) => {
          b.disabled = true; out.innerHTML = "";
          try {
            if (!files.length) throw new Error("Choose at least one file.");
            const items = await Promise.all(files.map(async (f) => ({ name: f.name, bytes: await f.arrayBuffer() })));
            const bytes = await ToolCores["zip-creator"](items);
            out.append(H.download(new Blob([bytes], { type: "application/zip" }), "archive.zip"));
          } catch (e) { out.append(H.el("div", "error", e.message)); }
          b.disabled = false;
        })),
        out
      );
    },
  });

  ToolCores["age-calculator"] = function (birth, now) {
    if (birth > now) throw new Error("That date is in the future.");
    let y = now.getFullYear() - birth.getFullYear();
    let m = now.getMonth() - birth.getMonth();
    let d = now.getDate() - birth.getDate();
    if (d < 0) { m--; d += new Date(now.getFullYear(), now.getMonth(), 0).getDate(); }
    if (m < 0) { y--; m += 12; }
    const days = Math.floor((now - birth) / 86400000);
    const rows = [["Age", y + " years, " + m + " months, " + d + " days"], ["Total days", days.toLocaleString()], ["Total weeks", Math.floor(days / 7).toLocaleString()]];
    const data = { years: y, months: m, days: d, totalDays: days, totalWeeks: Math.floor(days / 7) };
    return { rows, data };
  };

  ToolRegistry.register({
    id: "age-calculator", name: "Age Calculator", category: "Utilities", icon: "🎂",
    description: "Exact age from a date of birth — years, months, days, and total days lived.",
    keywords: "age calculator birthday dob years old",
    cli: {
      mcp: true,
      inputs: "text", take: "args", args: [{ name: "dob" }],
      options: [
        { name: "today", kind: "tool", type: "string", help: "Override 'today' (YYYY-MM-DD) — for reproducible results" },
      ],
      examples: ["toolcrate age-calculator 1969-02-15", "toolcrate age-calculator 1969-02-15 --today 2026-12-05"],
      smoke: { argv: ["1969-02-15", "--today", "2026-12-05"] },
      run(ctx) {
        const parseDate = (s) => {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return { formatError: true };
          const [y0, m0, d0] = s.split("-").map((p) => parseInt(p, 10));
          const date = new Date(y0, m0 - 1, d0);
          if (date.getFullYear() !== y0 || date.getMonth() !== m0 - 1 || date.getDate() !== d0) return { unreal: true };
          return { date };
        };
        const dobStr = ctx.entries[0].args[0];
        const parsedBirth = parseDate(dobStr);
        if (parsedBirth.formatError) return { usageError: "expected a date of birth like 1969-02-15 (YYYY-MM-DD)" };
        if (parsedBirth.unreal) return { usageError: "That is not a real calendar date — check the month and day." };
        let now = new Date();
        if (ctx.opts.today !== undefined) {
          const parsedToday = parseDate(ctx.opts.today);
          if (parsedToday.formatError) return { usageError: "expected a date of birth like 1969-02-15 (YYYY-MM-DD)" };
          if (parsedToday.unreal) return { usageError: "That is not a real calendar date — check the month and day." };
          now = parsedToday.date;
        }
        let r;
        try { r = ToolCores["age-calculator"](parsedBirth.date, now); }
        catch (e) { return { usageError: e.message }; }
        return { text: r.rows.map(([k, v]) => k + ": " + v).join("\n"), data: r.data };
      },
    },
    render(c, H) {
      // Typed month/day/year fields instead of <input type="date">: the native
      // date picker gives no text entry on Android and makes far-past years
      // (e.g. 1919) practically unreachable. Typing works the same everywhere.
      const mk = (label, ph, max) => {
        const i = document.createElement("input");
        i.type = "text"; i.inputMode = "numeric"; i.placeholder = ph; i.maxLength = max;
        i.setAttribute("aria-label", label);
        const w = H.el("div", null); w.style.flex = "1";
        const l = H.el("label", null, label); l.style.display = "block";
        w.append(l, i); return { w, i };
      };
      const mo = mk("Month", "MM", 2), dy = mk("Day", "DD", 2), yr = mk("Year", "YYYY", 4);
      const fields = H.el("div", null); fields.style.display = "flex"; fields.style.gap = "8px";
      fields.append(mo.w, dy.w, yr.w);
      const out = H.resultArea();
      c.append(H.row(H.el("label", null, "Date of birth:"), fields), H.row(H.button("Calculate Age", () => {
        out.innerHTML = "";
        const m0 = parseInt(mo.i.value, 10), d0 = parseInt(dy.i.value, 10), y0 = parseInt(yr.i.value, 10);
        if (!m0 || !d0 || !y0) return out.append(H.el("div", "error", "Type the full date of birth — month, day and year (e.g. 2 / 15 / 1919)."));
        const birth = new Date(y0, m0 - 1, d0);
        if (birth.getFullYear() !== y0 || birth.getMonth() !== m0 - 1 || birth.getDate() !== d0)
          return out.append(H.el("div", "error", "That is not a real calendar date — check the month and day."));
        const now = new Date();
        if (birth > now) return out.append(H.el("div", "error", "That date is in the future."));
        const { rows } = ToolCores["age-calculator"](birth, now);
        const t = H.el("table", "kv"); t.innerHTML = "";
        rows.forEach(([k, v]) => { const tr = document.createElement("tr"); tr.append(H.el("td", null, k), H.el("td", null, v)); t.append(tr); });
        out.append(t);
      })), out);
    },
  });

  ToolCores["bmi-calculator"] = function (totalInches, pounds) {
    const bmiRaw = 703 * pounds / (totalInches * totalInches);
    const bmi = bmiRaw.toFixed(1);
    const category = bmiRaw < 18.5 ? "Underweight" : bmiRaw < 25 ? "Healthy range" : bmiRaw < 30 ? "Overweight" : "Obese range";
    const data = { bmi: Number(bmi), category, heightInches: totalInches, weightLb: pounds };
    return { bmi, category, data };
  };

  ToolRegistry.register({
    id: "bmi-calculator", name: "BMI Calculator", category: "Utilities", icon: "🧍",
    description: "Body Mass Index from height and weight (metric or US units).",
    keywords: "bmi body mass index weight height health",
    cli: {
      mcp: true,
      inputs: "text", take: "args", args: [{ name: "feet" }, { name: "inches" }, { name: "pounds" }],
      options: [],
      examples: ["toolcrate bmi-calculator 5 9 170"],
      smoke: { argv: ["5", "9", "170"] },
      run(ctx) {
        const [feetStr, inchesStr, poundsStr] = ctx.entries[0].args;
        const feet = Number(feetStr), inches = Number(inchesStr), pounds = Number(poundsStr);
        const totalInches = feet * 12 + inches;
        if (!Number.isFinite(feet) || !Number.isFinite(inches) || !Number.isFinite(pounds) || !(totalInches > 0) || !(pounds > 0))
          return { usageError: "Enter height and weight (feet, inches, pounds)." };
        const r = ToolCores["bmi-calculator"](totalInches, pounds);
        return { text: "BMI: " + r.bmi + " — " + r.category + "\nGeneral information only, not medical advice.", data: r.data };
      },
    },
    render(c, H) {
      const hFt = document.createElement("input"); hFt.type = "number"; hFt.placeholder = "Feet"; hFt.value = 5;
      const hIn = document.createElement("input"); hIn.type = "number"; hIn.placeholder = "Inches"; hIn.value = 9;
      const wt = document.createElement("input"); wt.type = "number"; wt.placeholder = "Pounds"; wt.value = 170;
      const out = H.resultArea();
      c.append(
        H.row(H.el("label", null, "Height:"), hFt, H.el("span", null, "ft"), hIn, H.el("span", null, "in")),
        H.row(H.el("label", null, "Weight (lb):"), wt),
        H.row(H.button("Calculate BMI", () => {
          out.innerHTML = "";
          const inches = (+hFt.value || 0) * 12 + (+hIn.value || 0);
          const lb = +wt.value || 0;
          if (!inches || !lb) return out.append(H.el("div", "error", "Enter height and weight."));
          const { bmi, category } = ToolCores["bmi-calculator"](inches, lb);
          out.append(H.el("p", null, "BMI: " + bmi + " — " + category));
          out.append(H.el("p", "note", "General information only, not medical advice."));
        })),
        out
      );
    },
  });

  const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString();

  ToolCores["percentage-calculator"] = function (mode, xStr, yStr) {
    if (mode === "of") {
      const value = +xStr / 100 * +yStr;
      return { text: xStr + "% of " + yStr + " = " + fmt(value), value };
    }
    if (mode === "what-percent") {
      const value = +xStr / +yStr * 100;
      return { text: xStr + " is " + fmt(value) + "% of " + yStr, value };
    }
    if (mode === "change") {
      const value = (+yStr - +xStr) / +xStr * 100;
      return { text: "Change from " + xStr + " to " + yStr + ": " + fmt(value) + "%", value };
    }
    throw new Error("Unknown mode: " + mode);
  };

  ToolRegistry.register({
    id: "percentage-calculator", name: "Percentage Calculator", category: "Utilities", icon: "💯",
    description: "What is X% of Y? X is what % of Y? Percentage change between two numbers.",
    keywords: "percentage percent calculator change discount tip math",
    cli: {
      mcp: true,
      inputs: "text", take: "args", args: [{ name: "x" }, { name: "y" }],
      options: [
        { name: "mode", kind: "shared", values: ["of", "what-percent", "change"], required: true, help: "Which operation to perform." },
      ],
      examples: ["toolcrate percentage-calculator 20 50 --mode of"],
      smoke: { argv: ["20", "50", "--mode", "of"] },
      run(ctx) {
        const [xStr, yStr] = ctx.entries[0].args;
        const x = Number(xStr), y = Number(yStr);
        if (xStr.trim() === "" || yStr.trim() === "" || !Number.isFinite(x) || !Number.isFinite(y))
          return { usageError: "x and y must be numbers, got: " + xStr + ", " + yStr };
        const r = ToolCores["percentage-calculator"](ctx.opts.mode, xStr, yStr);
        return { text: r.text, data: { mode: ctx.opts.mode, x, y, result: r.value } };
      },
    },
    render(c, H) {
      const a = document.createElement("input"); a.type = "number"; a.placeholder = "X";
      const b = document.createElement("input"); b.type = "number"; b.placeholder = "Y";
      const out = H.resultArea();
      c.append(H.row(a, b), H.row(
        H.button("X% of Y", () => { out.innerHTML = ""; out.append(H.el("p", null, ToolCores["percentage-calculator"]("of", a.value, b.value).text)); }),
        H.button("X is what % of Y", () => { out.innerHTML = ""; out.append(H.el("p", null, ToolCores["percentage-calculator"]("what-percent", a.value, b.value).text)); }, true),
        H.button("% change X→Y", () => { out.innerHTML = ""; out.append(H.el("p", null, ToolCores["percentage-calculator"]("change", a.value, b.value).text)); }, true)
      ), out);
    },
  });
})();
