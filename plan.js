(function () {
  "use strict";

  const get = id => document.getElementById(id);
  const query = new URLSearchParams(window.location.search);
  const param = key => query.getAll(key).length === 1 ? query.get(key) : "";
  const plans = new Map([
    ["seller", {
      button: get("planSeller"), label: "我要賣", service: "稅務規劃", code: "tax",
      offer: "兩個售價各算一次，看還清房貸、扣掉稅費後各剩多少；要準備哪些文件、大概要多少時間"
    }],
    ["buyer", {
      button: get("planBuyer"), label: "我要買", service: "買賣過戶", code: "sale",
      offer: "兩筆公開成交和車位的差異；照你想出的價錢，算自備款和交屋要準備多少現金"
    }]
  ]);
  const sources = new Map([["home", "官網首頁"], ["tower", "3D 看一棟"], ["sell", "賣屋實拿試算"]]);
  const periods = new Map([
    ["上午", "am"], ["下午", "pm"], ["晚上", "evening"], ["時間彈性，請專人協調", "flex"]
  ]);
  const source = param("from");
  const rawPlace = source === "tower" ? param("place") : "";
  const place = /^[\p{Script=Han}A-Za-z0-9０-９ ·．－（）()-]{2,60}$/u.test(rawPlace) &&
    Array.from(rawPlace.trim()).length >= 2 && !rawPlace.includes("HG-ID") ? rawPlace.trim() : "";
  const day = get("planDay");
  const period = get("planPeriod");
  const defaultPeriod = period.value;
  const submit = get("planSubmit");
  const taipei = new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Taipei"
  });
  let selected = null;
  let selectedKey = "";
  // 僅在使用者操作時保存選項。返回、前進時不得把上一張卡的內容寫入目的紀錄。
  const mapId = () => get("mapIntake").hidden ? null : history.state?.homegoMap?.rid;
  function remember() {
    if (!selected) return;
    const last = history.state?.homegoPlanChoice;
    const map = mapId();
    if (last?.plan === selectedKey && last.day === day.value && last.period === period.value && last.map === map) return;
    const homegoPlanChoice = { plan: selectedKey, day: day.value, period: period.value, map };
    history.replaceState({ ...history.state, homegoPlanChoice }, "");
  }

  function validDate() {
    const parts = Object.fromEntries(taipei.formatToParts(new Date()).map(p => [p.type, p.value]));
    day.min = [parts.year, parts.month, parts.day].join("-");
    const value = day.value;
    const parsed = new Date(value + "T00:00:00Z");
    const ok = !day.validity.badInput && (!value || (/^\d{4}-\d{2}-\d{2}$/.test(value) &&
      value >= day.min && Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value));
    get("planDayError").hidden = ok;
    day.setAttribute("aria-invalid", String(!ok));
    return ok;
  }

  // 地圖有自己的詢問編號，只有一般健檢才在這裡建立。
  function addStaffLink(message) {
    let rid = history.state?.homegoPlan;
    if (typeof rid !== "string" || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(rid)) {
      rid = crypto.randomUUID();
      history.replaceState({ ...history.state, homegoPlan: rid }, "");
    }
    const fields = new URLSearchParams({ staffConsult: rid, service: selected.code, advisor: "team" });
    if (day.value) fields.set("day", day.value);
    fields.set("period", periods.get(period.value));
    return [message, "", "承辦開啟｜排預約、開收據",
      "https://homegoestate.github.io/receipts/#" + fields.toString(), "HG-ID " + rid].join("\n");
  }

  function refresh() {
    if (!selected) return false;
    const hasMap = !get("mapIntake").hidden;
    // 門牌使用地圖片段。片段無效時也不得把同網址的社區資料帶進申請。
    const community = source === "tower" && (window.homegoMapIntake?.community ||
      (!window.location.hash && !hasMap && get("mapInvalid").hidden));
    const property = community && place ? "想了解的房子：" + place : "";
    get("planPlaceHint").hidden = !community || !!place;
    get("planPlace").textContent = property;
    get("planPlace").hidden = !property;
    if (!validDate() || !periods.has(period.value)) {
      submit.removeAttribute("href");
      submit.setAttribute("aria-disabled", "true");
      return false;
    }
    submit.removeAttribute("aria-disabled");
    const time = (day.value ? day.value + "　" : "") + period.value;
    const lines = ["【決定前 30 分鐘健檢｜申請】", "我的情況：" + selected.label];
    if (property) lines.push(property);
    lines.push("希望時段：" + time + "（尚未確認）",
      "談的方式：電話或到公司，請專人和我確認", "從哪裡來：" + (sources.get(source) || "預約頁"), "",
      "費用 1,500 元。我了解這只是申請，還沒付款，預約也還沒成立。請專人先和我確認內容、付款方式和時間。");
    const message = lines.join("\n");
    const complete = hasMap ? window.homegoMapIntake.enrich(message, {
      service: selected.service, advisor: "team", day: day.value, period: period.value
    }) : addStaffLink(message);
    submit.href = "https://line.me/R/oaMessage/%40604gpqef/?" + encodeURIComponent(complete);
    return true;
  }

  function choose(key) {
    selectedKey = key;
    selected = plans.get(key);
    plans.forEach(item => {
      item.button.setAttribute("aria-pressed", String(item === selected));
      item.button.setAttribute("aria-expanded", String(!!selected));
    });
    get("planDetails").hidden = !selected;
    const offer = key === "buyer" && window.homegoMapIntake?.single ?
      "核對這筆公開成交和車位資料，照你想出的價錢，算自備款和交屋要準備多少現金" : selected?.offer;
    get("planOffer").textContent = offer ? offer + "。" : "";
    get("planSellHint").hidden = !selected || source !== "sell";
    get("bookingBanner").classList.toggle("plan-compact", !!selected);
    get("mapIntake").classList.toggle("plan-compact", !!selected);
    if (!selected) {
      get("planPlace").textContent = "";
      get("planPlace").hidden = true;
      get("planPlaceHint").hidden = true;
      submit.removeAttribute("href");
      submit.removeAttribute("aria-disabled");
      validDate();
      return;
    }
    refresh();
  }

  function restore() {
    const choice = history.state?.homegoPlanChoice;
    const saved = plans.has(choice?.plan) && choice.map === mapId() ? choice : null;
    day.value = typeof saved?.day === "string" ? saved.day : "";
    period.value = periods.has(saved?.period) ? saved.period : defaultPeriod;
    choose(saved?.plan || param("plan"));
  }

  plans.forEach((item, key) => item.button.addEventListener("click", () => {
    choose(key);
    remember();
  }));
  function edit() {
    remember();
    refresh();
  }
  [day, period].forEach(field => {
    field.addEventListener("input", edit);
    field.addEventListener("change", edit);
  });
  submit.addEventListener("click", event => {
    remember();
    if (!refresh()) {
      event.preventDefault();
      day.focus();
    }
  });
  // map-intake.js 在前一個 script 中先更新來源，返回或換門牌後再重建申請。
  window.addEventListener("popstate", restore);
  window.addEventListener("hashchange", restore);
  window.addEventListener("pageshow", restore);
  restore();
})();
