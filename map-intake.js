(function () {
  "use strict";

  const kinds = new Map([
    ["door", "門牌詢問"], ["adjacent", "相鄰樓層成交"],
    ["repeat", "同戶歷次成交"], ["unit", "同層不同戶成交"]
  ]);
  const serviceCodes = new Map([
    ["買賣過戶", "sale"], ["稅務規劃", "tax"], ["貸款規劃", "loan"],
    ["繼承贈與", "inheritance"], ["土地整合", "land"], ["文件審閱", "document"]
  ]);
  const periodCodes = new Map([
    ["上午", "am"], ["下午", "pm"], ["晚上", "evening"], ["時間彈性，請專人協調", "flex"]
  ]);
  const token = /^[A-Z0-9]{12,36}$/;
  const doorKey = /^(?:door|cmp|raw)-[0-9a-f]{16}$/;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const fixedKeys = (object, names) => object && typeof object === "object" &&
    Object.keys(object).length === names.length && names.every(name => Object.hasOwn(object, name));
  const matches = (value, pattern) => typeof value === "string" && !/[\r\n\u2028\u2029]/.test(value) && pattern.test(value);

  function validSale(sale) {
    if (!fixedKeys(sale, ["id", "date", "label"]) || !matches(sale.id, token) ||
        !matches(sale.date, /^\d{4}-\d{2}-\d{2}$/) ||
        !matches(sale.label, /^(?:地下 *)?\d{1,3} *樓(?:之[\dA-Za-z]{1,8})?$/)) return false;
    const day = new Date(sale.date + "T00:00:00Z");
    return Number.isFinite(day.valueOf()) && day.toISOString().slice(0, 10) === sale.date;
  }

  function read(hash) {
    if (!hash || !hash.startsWith("#map=")) return { state: "none" };
    const invalid = { state: "invalid" };
    if (hash.length > 4096) return invalid;
    const params = new URLSearchParams(hash.slice(1));
    if ([...params].length !== 1) return invalid;
    try {
      const c = JSON.parse(params.get("map"));
      if (!c || c.v !== 1 || !kinds.has(c.kind)) return invalid;
      const keys = ["v", "kind", "doorId", "address", "district"];
      if (c.kind !== "door") keys.push("a", "b");
      if (!fixedKeys(c, keys) || !matches(c.doorId, doorKey) ||
          !matches(c.district, /^[\u3400-\u9fff]{1,4}區$/) ||
          !matches(c.address, /^[\p{Script=Han}A-Za-z0-9０-９ 之－-]{2,80}$/u) ||
          !c.address.startsWith(c.district) || c.address.length <= c.district.length) return invalid;
      if (c.kind !== "door" && (!validSale(c.a) || !validSale(c.b) || c.a.id === c.b.id)) return invalid;
      return { state: "ready", context: c };
    } catch {
      return invalid;
    }
  }

  const byId = id => document.getElementById(id);
  let current = null;
  function summary(c) {
    const rows = [c.address + "｜" + kinds.get(c.kind)];
    if (c.kind !== "door") {
      [c.a, c.b].forEach(sale => rows.push(sale.date + "　" + sale.label + "　" + sale.id));
    }
    return rows.join("\n");
  }

  function attach(c) {
    const marker = new URLSearchParams({ kind: c.kind, door: c.doorId });
    if (c.kind !== "door") {
      marker.set("a", c.a.id);
      marker.set("b", c.b.id);
    }
    const key = marker.toString();
    const saved = history.state?.homegoMap;
    // 切換紀錄時，畫面還可能停在上一筆。只採用目的紀錄內相符的編號。
    let rid = saved?.key === key && uuid.test(saved.rid) ? saved.rid : null;
    if (!rid) {
      rid = crypto.randomUUID();
      history.replaceState({ ...history.state, homegoMap: { key, rid } }, "");
    }
    marker.set("rid", rid);
    return { key, rid, context: c, text: summary(c), marker: "HG-MAP/1 " + marker.toString() };
  }

  function refresh() {
    const result = read(window.location.hash);
    current = result.context ? attach(result.context) : null;
    const ready = Boolean(current);
    byId("mapIntake").hidden = !ready;
    byId("bookingBanner").hidden = ready;
    byId("mapInvalid").hidden = result.state !== "invalid";
    byId("mapReview").hidden = !ready;
    byId("mapCopyBooking").hidden = !ready;
    byId("mapSummary").textContent = ready ? current.text : "";
    byId("sumMap").textContent = ready ? current.text : "";
    byId("mapInquiryId").textContent = ready ? "HG-ID " + current.rid : "";
    byId("mapInquiryLabel").textContent = result.context?.kind === "door" ? "帶此門牌到 LINE 詢問" : "帶這兩筆成交到 LINE 詢問";
    ["mapInquiryFeedback", "mapBookingFeedback"].forEach(id => {
      byId(id).textContent = "";
      byId(id + "Text").hidden = true;
      byId(id + "Text").value = "";
    });
  }

  function staffLink(booking) {
    const c = current.context;
    const params = new URLSearchParams({ staffConsult: current.rid, address: c.address, kind: c.kind });
    if (c.kind !== "door") {
      params.set("floors", [c.a.label, c.b.label].join(","));
      params.set("a", c.a.id);
      params.set("b", c.b.id);
      params.set("aDate", c.a.date);
      params.set("bDate", c.b.date);
    }
    if (booking) {
      if (serviceCodes.has(booking.service)) params.set("service", serviceCodes.get(booking.service));
      if (["yi-cheng", "ming-zong", "team"].includes(booking.advisor)) params.set("advisor", booking.advisor);
      if (matches(booking.day, /^\d{4}-\d{2}-\d{2}$/)) params.set("day", booking.day);
      const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
      if (matches(booking.time, clock)) {
        params.set("time", booking.time);
        if (matches(booking.end, clock)) params.set("end", booking.end);
      } else if (periodCodes.has(booking.period)) params.set("period", periodCodes.get(booking.period));
    }
    return "https://homegoestate.github.io/receipts/#" + params.toString();
  }

  function enrich(message, booking) {
    if (!current) return message;
    return [message, "", "台南房產地圖", current.text, "承辦開啟｜排預約、開收據",
      staffLink(booking), "HG-ID " + current.rid, current.marker].join("\n");
  }

  function openLine(message, feedback) {
    byId(feedback).textContent = "請在官方 LINE 對話按「傳送」，專人才會收到。";
    window.location.href = "https://line.me/R/oaMessage/%40604gpqef/?" + encodeURIComponent(message);
  }

  async function copy(message, feedback) {
    const context = current;
    try {
      await navigator.clipboard.writeText(message);
      if (context === current) byId(feedback).textContent = "已複製。請到官方 LINE 貼上文字並按「傳送」。";
    } catch {
      if (context !== current) return;
      const field = byId(feedback + "Text");
      field.value = message;
      field.hidden = false;
      field.focus();
      field.select();
      byId(feedback).textContent = "請複製下列文字，到官方 LINE 貼上並按「傳送」。";
    }
  }

  const inquiry = () => enrich("【台南房產地圖諮詢】\n我想了解這個門牌的成交情況，請專人與我聯繫。");
  byId("mapInquiryLabel").addEventListener("click", () => { if (current) openLine(inquiry(), "mapInquiryFeedback"); });
  byId("mapCopyInquiry").addEventListener("click", () => { if (current) copy(inquiry(), "mapInquiryFeedback"); });
  window.addEventListener("popstate", refresh);
  window.addEventListener("hashchange", refresh);
  window.addEventListener("pageshow", refresh);
  refresh();
  window.homegoMapIntake = { enrich, openLine, copy };
})();
