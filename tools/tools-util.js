// Utility tools — converters, calculators, ZIP. Fully client-side.
(function () {
  ToolRegistry.register({
    id: "unit-converter", name: "Unit Converter", category: "Utilities", icon: "⚖️",
    description: "Length, weight, temperature and data-size conversions.",
    keywords: "unit convert length weight temperature miles km pounds kg fahrenheit celsius gb mb",
    render(c, H) {
      const groups = {
        Length: { base: "meter", units: { meter: 1, kilometer: 1000, mile: 1609.344, yard: 0.9144, foot: 0.3048, inch: 0.0254, centimeter: 0.01 } },
        Weight: { base: "kg", units: { kilogram: 1, gram: 0.001, pound: 0.45359237, ounce: 0.0283495231, ton: 1000 } },
        Data: { base: "byte", units: { byte: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4 } },
      };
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
        let result;
        if (groupSel.value === "Temperature") {
          let celsius = v;
          if (fromSel.value === "Fahrenheit") celsius = (v - 32) * 5 / 9;
          if (fromSel.value === "Kelvin") celsius = v - 273.15;
          result = celsius;
          if (toSel.value === "Fahrenheit") result = celsius * 9 / 5 + 32;
          if (toSel.value === "Kelvin") result = celsius + 273.15;
        } else {
          const u = groups[groupSel.value].units;
          result = v * u[fromSel.value] / u[toSel.value];
        }
        out.append(H.el("p", null, v + " " + fromSel.value + " = " + (Math.round(result * 1e6) / 1e6) + " " + toSel.value));
      }
      [groupSel, fromSel, toSel].forEach((s) => s.addEventListener("change", s === groupSel ? fillUnits : convert));
      val.addEventListener("input", convert);
      c.append(H.row(groupSel), H.row(val, fromSel, H.el("span", null, "→"), toSel), out);
      fillUnits();
    },
  });

  ToolRegistry.register({
    id: "zip-creator", name: "ZIP Creator", category: "Utilities", icon: "🗜️",
    description: "Bundle any files into a single ZIP archive.",
    keywords: "zip archive compress bundle files folder",
    render(c, H) {
      let files = [];
      const out = H.resultArea();
      c.append(
        H.dropzone({ multiple: true, label: "Drop any files here or click to choose (multiple)", onFiles: (f) => { files = f; } }),
        H.row(H.button("Create ZIP", async (b) => {
          b.disabled = true; out.innerHTML = "";
          try {
            if (!files.length) throw new Error("Choose at least one file.");
            const zip = new JSZip();
            files.forEach((f) => zip.file(f.name, f));
            out.append(H.download(await zip.generateAsync({ type: "blob" }), "archive.zip"));
          } catch (e) { out.append(H.el("div", "error", e.message)); }
          b.disabled = false;
        })),
        out
      );
    },
  });

  ToolRegistry.register({
    id: "age-calculator", name: "Age Calculator", category: "Utilities", icon: "🎂",
    description: "Exact age from a date of birth — years, months, days, and total days lived.",
    keywords: "age calculator birthday dob years old",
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
        let y = now.getFullYear() - birth.getFullYear();
        let m = now.getMonth() - birth.getMonth();
        let d = now.getDate() - birth.getDate();
        if (d < 0) { m--; d += new Date(now.getFullYear(), now.getMonth(), 0).getDate(); }
        if (m < 0) { y--; m += 12; }
        const days = Math.floor((now - birth) / 86400000);
        const t = H.el("table", "kv"); t.innerHTML = "";
        [["Age", y + " years, " + m + " months, " + d + " days"], ["Total days", days.toLocaleString()], ["Total weeks", Math.floor(days / 7).toLocaleString()]]
          .forEach(([k, v]) => { const tr = document.createElement("tr"); tr.append(H.el("td", null, k), H.el("td", null, v)); t.append(tr); });
        out.append(t);
      })), out);
    },
  });

  ToolRegistry.register({
    id: "bmi-calculator", name: "BMI Calculator", category: "Utilities", icon: "🧍",
    description: "Body Mass Index from height and weight (metric or US units).",
    keywords: "bmi body mass index weight height health",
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
          const bmi = 703 * lb / (inches * inches);
          const cat = bmi < 18.5 ? "Underweight" : bmi < 25 ? "Healthy range" : bmi < 30 ? "Overweight" : "Obese range";
          out.append(H.el("p", null, "BMI: " + bmi.toFixed(1) + " — " + cat));
          out.append(H.el("p", "note", "General information only, not medical advice."));
        })),
        out
      );
    },
  });

  ToolRegistry.register({
    id: "percentage-calculator", name: "Percentage Calculator", category: "Utilities", icon: "💯",
    description: "What is X% of Y? X is what % of Y? Percentage change between two numbers.",
    keywords: "percentage percent calculator change discount tip math",
    render(c, H) {
      const a = document.createElement("input"); a.type = "number"; a.placeholder = "X";
      const b = document.createElement("input"); b.type = "number"; b.placeholder = "Y";
      const out = H.resultArea();
      const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString();
      c.append(H.row(a, b), H.row(
        H.button("X% of Y", () => { out.innerHTML = ""; out.append(H.el("p", null, a.value + "% of " + b.value + " = " + fmt(+a.value / 100 * +b.value))); }),
        H.button("X is what % of Y", () => { out.innerHTML = ""; out.append(H.el("p", null, a.value + " is " + fmt(+a.value / +b.value * 100) + "% of " + b.value)); }, true),
        H.button("% change X→Y", () => { out.innerHTML = ""; out.append(H.el("p", null, "Change from " + a.value + " to " + b.value + ": " + fmt((+b.value - +a.value) / +a.value * 100) + "%")); }, true)
      ), out);
    },
  });
})();
