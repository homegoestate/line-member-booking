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
  const work = window.homegoWorkdays;
  const calendar = window.homegoSlots;
  const slotsBox = get("planSlots");
  const manual = get("planManual");
  const status = get("planStatus");
  const scrollHint = get("planScrollHint");
  const retry = get("planRetry");
  const controls = get("planControls");
  let options = [], picked = null, checking = false;
  let generation = 0, expires, needsChoice = false, started = false;
  // 只在原本的瀏覽紀錄保留客人點選的起點，不保存行事曆結果。
  // 每次返回須重新查到該起點才能用，查不到時仍記得客人沒有選彈性。
  let requestedStart = "";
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
    if (last?.plan === selectedKey && last.day === day.value && last.period === period.value &&
        last.map === map && (last.start || "") === requestedStart) return;
    const homegoPlanChoice = { plan: selectedKey, day: day.value, period: period.value, map };
    if (requestedStart) homegoPlanChoice.start = requestedStart;
    history.replaceState({ ...history.state, homegoPlanChoice }, "");
  }

  function validDate() {
    const parts = Object.fromEntries(taipei.formatToParts(new Date()).map(p => [p.type, p.value]));
    day.min = [parts.year, parts.month, parts.day].join("-");
    const value = day.value;
    const parsed = new Date(value + "T00:00:00Z");
    const ok = !day.validity.badInput && (!value || (/^\d{4}-\d{2}-\d{2}$/.test(value) &&
      value >= day.min && Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value &&
      (!work || work.isOpen(value))));
    get("planDayError").textContent = value && work && !work.known(value) ?
      "這一年的放假日待核，請把日期留白，由專人協調。" : "請選今天起的上班日，或將日期留白。";
    get("planDayError").hidden = ok;
    day.setAttribute("aria-invalid", String(!ok));
    return ok;
  }

  function refresh() {
    work?.refresh();
    if (!selected) return false;
    const hasMap = !get("mapIntake").hidden;
    // 門牌使用地圖片段。片段無效時也不得把同網址的社區資料帶進申請。
    const community = source === "tower" && (window.homegoMapIntake?.community ||
      (!window.location.hash && !hasMap && get("mapInvalid").hidden));
    const property = community && place ? "想了解的房子：" + place : "";
    get("planPlaceHint").hidden = !community || !!place;
    get("planPlace").textContent = property;
    get("planPlace").hidden = !property;
    const time = picked ? picked.day + "　" + picked.time + "–" + picked.end :
      (day.value ? day.value + "　" : "") + period.value;
    const prepare = selectedKey === "seller" ? "先準備權狀、房貸餘額。" : "先準備想看的物件、自備款。";
    get("planPrepare").textContent = prepare;
    const valid = validDate() && periods.has(period.value);
    get("planChoice").classList.toggle("is-picked", !!picked);
    get("planChoice").textContent = needsChoice ? "請重新選時間，或改請專人協調。" :
      valid ? (picked ? "希望時段，還沒保留　" + time : "希望時段　" + time) : "";
    submit.textContent = checking ? "正在核對希望時段…" : needsChoice ? "請先確認希望時段" : "用 LINE 送出申請";
    if (!valid || needsChoice || checking || (picked && !fresh(picked))) {
      submit.removeAttribute("href");
      submit.setAttribute("aria-disabled", "true");
      return false;
    }
    submit.removeAttribute("aria-disabled");
    const lines = ["【決定前 30 分鐘健檢｜申請】", "我的情況：" + selected.label];
    if (property) lines.push(property);
    lines.push("希望時段：" + time + "（尚未確認）",
      "談的方式：電話或到公司，請專人和我確認", "從哪裡來：" + (sources.get(source) || "預約頁"), "",
      "費用 2,000 元（定價 3,000 元，1/10 前申請的優惠價）。我了解這只是申請，還沒付款，預約也還沒成立。請專人先和我確認內容、付款方式和時間。",
      "希望時段，還沒保留。", ...(work ? [work.reply() + "。"] : []),
      "① 專人回覆並確認內容與費用。② 我同意後才付款。③ 付款且專人確認時間後，預約才成立。", prepare);
    const message = lines.join("\n");
    const booking = { service: selected.service, advisor: "team", day: day.value, period: period.value };
    if (picked) Object.assign(booking, { day: picked.day, time: picked.time, end: picked.end });
    const complete = hasMap ? window.homegoMapIntake.enrich(message, booking) :
      window.homegoMapIntake.withStaffLink(message, booking, "homegoPlan");
    submit.href = "https://line.me/R/oaMessage/%40604gpqef/?" + encodeURIComponent(complete);
    return true;
  }

  // 只用行事曆原有的起點。健檢需要連續 30 分鐘，不能拿空檔自行插入新起點。
  function fresh(slot) { return Date.now() < slot.until; }
  async function readTeam() {
    const advisors = ["ming-zong", "yi-cheng"];
    const replies = await Promise.allSettled(advisors.map(id => calendar.query(id, 30)));
    const byStart = new Map();
    let count = 0;
    for (const [index, result] of replies.entries()) {
      if (result.status !== "fulfilled") continue;
      const { slots, checkedAt } = result.value;
      const expiry = Date.parse(checkedAt) + 180000;
      if (expiry <= Date.now()) continue;
      count++;
      for (const {start, end} of slots) {
        const ms = Date.parse(start);
        const until = Math.min(calendar.noticeLimit(advisors[index], start), expiry);
        if (until <= Date.now() || ms + 1800000 > Date.parse(end) || byStart.get(start)?.until >= until) continue;
        byStart.set(start, { start, until, day: start.slice(0, 10), time: calendar.clock(start),
          end: calendar.clock(ms + 1800000) });
      }
    }
    return { count, times: Array.from(byStart.values()).sort((a, b) => a.start.localeCompare(b.start)) };
  }

  function resetSlots() {
    generation++;
    checking = false;
    picked = null;
    options = [];
    window.clearTimeout(expires);
    slotsBox.replaceChildren();
    slotsBox.hidden = controls.hidden = true;
    manual.hidden = false;
  }
  function fallback(reason, lost = false) {
    resetSlots();
    if (!lost) requestedStart = "";
    status.textContent = reason;
    retry.hidden = false;
    needsChoice = lost;
    // 失效後不可用預設「彈性」悄悄取代客人原本的選擇。
    if (lost) {
      controls.hidden = false;
      scrollHint.hidden = true;
    }
    refresh();
  }
  function draw() {
    slotsBox.replaceChildren();
    const days = [...new Set(options.map(s => s.day))];
    const featured = new Set();
    function rowOf(date, visible) {
      const row = document.createElement("div");
      row.className = "plan-row";
      const label = document.createElement("strong");
      const week = "日一二三四五六"[new Date(date + "T00:00:00Z").getUTCDay()];
      label.textContent = Number(date.slice(5, 7)) + "/" + Number(date.slice(8)) + "（" + week + "）";
      row.appendChild(label);
      for (const slot of visible) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "plan-slot";
        b.textContent = slot.time;
        b.dataset.start = slot.start;
        b.setAttribute("aria-label", label.textContent + " " + slot.time + " 至 " + slot.end);
        b.setAttribute("aria-pressed", String(picked === slot));
        b.addEventListener("click", () => {
          if (checking) return;
          if (!fresh(slot) || !options.includes(slot)) return expire();
          picked = slot;
          requestedStart = slot.start;
          if (needsChoice) status.textContent = "已改選希望時段，還沒保留。";
          needsChoice = false;
          day.value = "";
          period.value = defaultPeriod;
          for (const other of slotsBox.querySelectorAll("button")) other.setAttribute("aria-pressed", String(other === b));
          remember();
          refresh();
          // 若從畫面邊緣點選，將完整的日期、未保留提示與下一步一起帶回可視範圍。
          get("planSendNote").scrollIntoView({ block: "nearest", behavior: "instant" });
        });
        row.appendChild(b);
      }
      slotsBox.appendChild(row);
    }
    for (const date of days.slice(0, 3)) {
      const all = options.filter(slot => slot.day === date);
      const row = all.length <= 3 ? all : [all[0], all[Math.floor(all.length / 2)], all.at(-1)];
      row.forEach(slot => featured.add(slot));
      rowOf(date, row);
    }
    scrollHint.hidden = featured.size === options.length;
    if (!scrollHint.hidden) {
      const separator = document.createElement("div");
      separator.className = "other-times";
      separator.textContent = "其他希望時段";
      slotsBox.appendChild(separator);
      for (const date of days) {
        const rest = options.filter(slot => slot.day === date && !featured.has(slot));
        for (let i = 0; i < rest.length; i += 3) rowOf(date, rest.slice(i, i + 3));
      }
    }
    slotsBox.hidden = controls.hidden = false;
    manual.hidden = true;
    const marked = slotsBox.querySelector('[aria-pressed="true"]');
    if (marked) {
      const diff = marked.getBoundingClientRect().top - slotsBox.getBoundingClientRect().top;
      if (diff < 0 || diff + marked.offsetHeight > slotsBox.clientHeight) {
        slotsBox.scrollTop += diff - (slotsBox.clientHeight - marked.offsetHeight) / 2;
      }
    } else slotsBox.scrollTop = 0;
    refresh();
    window.clearTimeout(expires);
    expires = window.setTimeout(expire, Math.max(0, Math.min(...options.map(s => s.until)) - Date.now()));
  }
  function expire() {
    if (picked && !fresh(picked)) return fallback("原時段已過期，請重新查詢。", true);
    options = options.filter(fresh);
    if (!options.length) return fallback("查詢已過期，請重新查詢或填寫偏好時段。", needsChoice);
    draw();
  }
  async function load() {
    const lost = !!requestedStart;
    resetSlots();
    started = true;
    needsChoice = lost;
    const id = generation;
    retry.hidden = true;
    status.textContent = lost ? "正在重新核對上次選的希望時段…" : "正在查詢空檔，也可以直接請專人協調。";
    if (lost) {
      manual.hidden = true;
      controls.hidden = false;
      scrollHint.hidden = true;
    }
    refresh();
    const { count, times } = await readTeam();
    if (id !== generation || !selected) return;
    if (!count) return fallback("暫時查不到行事曆，請填偏好時段。", lost);
    if (!times.length) return fallback("目前查無合適空檔，請填偏好時段。", lost);
    options = times;
    if (lost) {
      picked = options.find(slot => slot.start === requestedStart && fresh(slot)) || null;
      needsChoice = !picked;
      status.textContent = picked ? "已重新查到上次選的時間，還沒保留。" : "上次選的時間目前無法確認，請重新選擇。";
    } else {
      status.textContent = count === 1 ? "目前只查到一位地政士的空檔（台灣時間）。" : "台灣時間，選一個開始時間，或直接送出。";
    }
    draw();
  }
  retry.addEventListener("click", () => {
    day.value = "";
    period.value = defaultPeriod;
    remember();
    load();
  });
  get("planFlex").addEventListener("click", () => {
    day.value = "";
    period.value = defaultPeriod;
    fallback("已改請專人協調，可直接送出。");
    remember();
  });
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
    if (calendar && work && !started && !day.value && period.value === defaultPeriod) load();
    else refresh();
  }

  function restore(event) {
    if (event?.type === "pageshow" && !event.persisted && started) return;
    if (calendar && work) {
      resetSlots();
      started = needsChoice = false;
      retry.hidden = true;
      status.textContent = "";
    }
    const choice = history.state?.homegoPlanChoice;
    const saved = plans.has(choice?.plan) && choice.map === mapId() ? choice : null;
    requestedStart = typeof saved?.start === "string" ? saved.start : "";
    needsChoice = !!requestedStart;
    day.value = !requestedStart && typeof saved?.day === "string" ? saved.day : "";
    period.value = !requestedStart && periods.has(saved?.period) ? saved.period : defaultPeriod;
    choose(saved?.plan || param("plan"));
  }

  plans.forEach((item, key) => item.button.addEventListener("click", () => {
    choose(key);
    remember();
  }));
  function edit() {
    if (calendar && work) {
      resetSlots();
      if (period.value !== defaultPeriod) requestedStart = "";
      needsChoice = !!requestedStart;
      if (needsChoice) {
        controls.hidden = false;
        scrollHint.hidden = true;
      }
      started = true;
      status.textContent = needsChoice ? "原時段無法確認，請選偏好時段或請專人協調。" : "由專人協調，日期可以留白。";
      retry.hidden = false;
    }
    remember();
    refresh();
  }
  [day, period].forEach(field => {
    field.addEventListener("input", edit);
    field.addEventListener("change", edit);
  });
  submit.addEventListener("click", async event => {
    remember();
    if (picked && !fresh(picked)) {
      event.preventDefault();
      return expire();
    }
    if (!refresh()) {
      event.preventDefault();
      if (!manual.hidden) day.focus();
      return;
    }
    if (!picked) return;
    event.preventDefault();
    const id = generation, original = picked, key = selectedKey, hash = window.location.hash;
    checking = true;
    refresh();
    const { times } = await readTeam();
    if (id !== generation) return;
    checking = false;
    if (selectedKey !== key || window.location.hash !== hash) return refresh();
    if (!fresh(original) || !times.some(slot => slot.start === original.start && fresh(slot))) {
      return fallback("目前無法確認原時段，請重新查詢或改由專人協調。", true);
    }
    if (refresh()) window.location.href = submit.href;
  });
  // map-intake.js 在前一個 script 中先更新來源，返回或換門牌後再重建申請。
  window.addEventListener("popstate", restore);
  window.addEventListener("hashchange", restore);
  window.addEventListener("pageshow", restore);
  restore();
})();
