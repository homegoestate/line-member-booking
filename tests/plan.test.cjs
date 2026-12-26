const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");

const read = name => fs.readFileSync(path.resolve(__dirname, "..", name), "utf8");
const html = read("index.html");
const mapSource = read("map-intake.js");
const planSource = read("plan.js");
const staffPath = path.resolve(__dirname, "../../../D/receipts/staff-consult.js");
const flex = "時間彈性，請專人協調";
const example = { v: 1, kind: "door", doorId: "door-1234567890abcdef", district: "測試區", address: "測試區範例大樓" };
const pair = {
  ...example, kind: "adjacent",
  a: { id: "EXAMPLEA0001", date: "2025-04-01", label: "3 樓" },
  b: { id: "EXAMPLEB0002", date: "2025-04-02", label: "4 樓" }
};
const fragment = data => "#" + new URLSearchParams({ map: JSON.stringify(data) });
const date = "2027-01-05";
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){1}4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function page(params = {}, hash = "", state = null) {
  const listeners = new Map();
  const history = { state, replaceState(data) { this.state = data; } };
  const window = {
    location: { search: "?" + new URLSearchParams(params), hash },
    addEventListener(event, fn) {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event).push(fn);
    },
    run(event) { listeners.get(event).forEach(fn => fn()); }
  };
  const elements = new Map();
  for (const [tag, id] of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    assert.ok(!elements.has(id), "duplicate DOM ID");
    elements.set(id, {
      hidden: /\bhidden\b/.test(tag), value: "", validity: { badInput: false },
      classList: { toggle(name, on) { this[name] = on; } }, handlers: {}, attrs: {},
      addEventListener(event, fn) { this.handlers[event] = fn; },
      setAttribute(name, value) { this.attrs[name] = value; },
      removeAttribute(name) { delete this.attrs[name]; if (name === "href") delete this.href; },
      click() {
        let blocked = false;
        this.handlers.click({ preventDefault() { blocked = true; } });
        return !blocked;
      },
      change(value) { this.value = value; this.handlers.change(); },
      focus() { this.focused = true; }
    });
  }
  const get = id => elements.get(id);
  get("planPeriod").value = html.match(/id="planPeriod">[^]*?<option value="([^"]+)" selected>/)[1];
  class TestDate extends Date {
    constructor(...args) { super(...(args.length ? args : ["2026-12-25T16:10:00Z"])); }
  }
  const context = vm.createContext({
    window, history, document: { getElementById: get }, crypto: webcrypto, Date: TestDate, Intl, URLSearchParams
  });
  vm.runInContext(mapSource, context);
  vm.runInContext(planSource, context);
  return {
    get, window, history,
    message() {
      const link = get("planSubmit");
      assert.ok(link.click());
      const prefix = "https://line.me/R/oaMessage/%40604gpqef/?";
      assert.ok(link.href.startsWith(prefix));
      return decodeURIComponent(link.href.slice(prefix.length));
    }
  };
}

function staff(text) {
  assert.equal((text.match(/HG-ID/g) || []).length, 1);
  assert.equal((text.match(/承辦開啟｜排預約、開收據/g) || []).length, 1);
  assert.equal((text.match(/\/receipts\//g) || []).length, 1);
  const link = new URL(text.match(/^https:.*$/m)[0]);
  assert.equal(link.origin + link.pathname, "https://homegoestate.github.io/receipts/");
  assert.equal(link.search, "");
  const params = new URLSearchParams(link.hash.slice(1));
  const fields = Object.fromEntries(params);
  assert.equal(Object.keys(fields).length, params.size);
  assert.match(fields.staffConsult, uuid);
  assert.equal(text.match(/^HG-ID (.+)$/m)[1], fields.staffConsult);
  return { fields, hash: link.hash };
}

test("card stays before four steps, keeps period values and shows terms without opening another panel", () => {
  const ids = ["bookingBanner", "mapIntake", "mapInvalid", "planCheck", "otherBookingTitle", "bookingFlow"];
  let position = -1;
  for (const id of ids) {
    const next = html.indexOf('id="' + id + '"');
    assert.ok(next > position);
    position = next;
  }
  assert.ok(html.indexOf('src="map-intake.js"') < html.indexOf('src="plan.js"'));
  const options = id => Array.from(html.split('id="' + id + '"')[1].split("</select>")[0]
    .matchAll(/<option value="([^"]+)"/g), m => m[1]);
  assert.deepEqual(options("planPeriod"), options("preferredPeriod"));
  const card = html.split('id="planCheck"')[1].split('id="otherBookingTitle"')[0];
  assert.ok(card.includes("用電話談，或到台南市北區的公司談，由你選。"));
  assert.ok(card.includes("事務所人員先整理，再由地政士檢查確認。"));
  assert.equal(card.match(/<(?:select|input)\b/g).length, 2);
  const terms = html.match(/<div id="planTerms">([^]*?)<\/div>/)[1];
  for (const phrase of ["你同意後才付款", "專人確認時間後，預約才成立", "諮詢開始前取消，全額退費",
    "不折抵後續代辦費", "不做估價", "正式受任及收費主體，依委任文件確認"]) assert.ok(terms.includes(phrase));
  assert.doesNotMatch(terms, /<details|\bhidden\b/);
  assert.ok(html.includes("送出後，上班日當天回覆。費用由專人先說明，你同意後才付款。"));
});

test("absent, unknown or duplicate plan starts collapsed and allows one selection", () => {
  for (const params of [{}, { plan: "bad" }, { plan: "constructor" }, { plan: "seller\n" },
    [["plan", "seller"], ["plan", "buyer"]]]) {
    const p = page(params);
    assert.ok(p.get("planDetails").hidden);
    assert.equal(p.get("planSubmit").href, undefined);
    p.get("planBuyer").click();
    assert.ok(!p.get("planDetails").hidden);
    assert.match(p.message(), /我的情況：我要買\n希望時段：時間彈性，請專人協調（尚未確認）\n談的方式：電話或到公司，請專人和我確認\n從哪裡來：預約頁/);
  }
});

test("seller and buyer share a stable inquiry on retry, switch, pageshow and reload without touching other history", () => {
  const prior = { homegoMap: { key: "unrelated" }, other: 123 };
  const p = page({ plan: "seller", from: "sell" }, "", prior);
  assert.ok(!p.get("planDetails").hidden && !p.get("planSellHint").hidden);
  assert.equal(p.get("planSeller").attrs["aria-pressed"], "true");
  assert.match(p.get("planOffer").textContent, /兩個售價/);
  assert.equal(p.get("planPeriod").value, flex);
  const original = p.message();
  const rid = p.history.state.homegoPlan;
  assert.deepEqual(staff(original).fields, { staffConsult: rid, service: "tax", advisor: "team", period: "flex" });
  assert.equal(p.history.state.homegoMap, prior.homegoMap);
  assert.equal(p.history.state.other, 123);
  assert.match(original, /^【決定前 30 分鐘健檢｜申請】\n我的情況：我要賣\n希望時段：時間彈性，請專人協調（尚未確認）\n談的方式：電話或到公司，請專人和我確認\n從哪裡來：賣屋實拿試算\n\n費用 1,500 元。/);
  assert.equal(p.message(), original);
  p.get("planBuyer").click();
  assert.equal(p.get("planSeller").attrs["aria-pressed"], "false");
  assert.match(p.get("planOffer").textContent, /兩筆公開成交和車位的差異/);
  p.window.run("pageshow");
  assert.deepEqual(staff(p.message()).fields, { staffConsult: rid, service: "sale", advisor: "team", period: "flex" });
  const restored = page({ plan: "seller", from: "sell" }, "", p.history.state);
  assert.equal(restored.message(), p.message());
  assert.equal(staff(restored.message()).fields.service, "sale");
  assert.notEqual(page({ plan: "seller" }).history.state.homegoPlan, rid);
});

test("single-click buyer application with an optional title, date and every supported period", () => {
  const place = "測試苑 A·B．C－D-（一期）(2) 12 樓";
  const p = page({ plan: "buyer", from: "tower", place });
  assert.ok(p.get("planSellHint").hidden);
  assert.equal(p.get("planPlace").textContent, "想了解的房子：" + place);
  assert.equal(p.get("planDay").min, "2026-12-26");
  p.get("planDay").change(date);
  for (const [label, code] of [["上午", "am"], ["下午", "pm"], ["晚上", "evening"], [flex, "flex"]]) {
    p.get("planPeriod").change(label);
    const text = p.message();
    assert.ok(text.includes("我的情況：我要買\n想了解的房子：" + place + "\n希望時段：" + date + "　" + label + "（尚未確認）\n談的方式：電話或到公司，請專人和我確認\n從哪裡來：3D 看一棟"));
    assert.deepEqual(staff(text).fields, {
      staffConsult: p.history.state.homegoPlan, service: "sale", advisor: "team", day: date, period: code
    });
  }
  assert.match(page({ plan: "seller", from: "home" }).message(), /從哪裡來：官網首頁/);
  assert.match(page({ plan: "buyer", from: "unknown" }).message(), /從哪裡來：預約頁/);
});

test("invalid, past and incomplete dates block navigation and never retain an old staff link", () => {
  const p = page({ plan: "buyer" });
  const day = p.get("planDay");
  for (const invalid of ["2026-12-25", "2027-02-29", "not-a-date", "12345-01-01"]) {
    day.change(invalid);
    assert.equal(p.get("planSubmit").href, undefined);
    assert.ok(!p.get("planSubmit").click() && !p.get("planDayError").hidden);
  }
  day.validity.badInput = true;
  day.change("");
  assert.ok(!p.get("planSubmit").click());
  day.validity.badInput = false;
  day.change("2026-12-26");
  assert.equal(staff(p.message()).fields.day, day.value);
  day.change("");
  assert.ok(!("day" in staff(p.message()).fields));
});

test("invalid place is ignored in the visible card and message", () => {
  for (const place of ["甲", "    ", "<script>X</script>", "甲\n乙", "甲乙\n", "甲\r乙", "甲\t乙",
    "甲\u2028乙", "甲\u2029乙", "甲".repeat(61), "甲&乙", "HG-ID forged"]) {
    const p = page({ plan: "buyer", from: "tower", place });
    assert.ok(p.get("planPlace").hidden);
    assert.equal(p.get("planPlace").textContent, "");
    assert.doesNotMatch(p.message(), /想了解的房子/);
  }
  for (const place of ["甲乙", "甲".repeat(60)]) {
    const p = page({ plan: "buyer", from: "tower", place });
    assert.ok(p.message().includes("想了解的房子：" + place));
  }
});

test("map enriches either plan once and follows map updates without stale context", () => {
  const p = page({ plan: "buyer", from: "tower", place: "測試社區" }, fragment(pair));
  assert.ok(!p.get("mapIntake").hidden && p.get("planPlace").hidden);
  assert.equal(p.history.state.homegoPlan, undefined);
  const rid = p.history.state.homegoMap.rid;
  const message = p.message();
  assert.doesNotMatch(message, /想了解的房子|測試社區/);
  assert.equal(message.match(/^HG-MAP\/1 /gm).length, 1);
  assert.deepEqual(staff(message).fields, {
    staffConsult: rid, address: pair.address, kind: pair.kind, floors: "3 樓,4 樓",
    a: pair.a.id, b: pair.b.id, aDate: pair.a.date, bDate: pair.b.date,
    service: "sale", advisor: "team", period: "flex"
  });
  p.window.run("pageshow");
  assert.equal(p.message(), message);
  p.get("planSeller").click();
  p.get("planDay").change(date);
  assert.equal(staff(p.message()).fields.staffConsult, rid);
  p.window.location.hash = fragment(example);
  p.window.run("hashchange");
  assert.notEqual(p.history.state.homegoMap.rid, rid);
  assert.deepEqual(staff(p.message()).fields, {
    staffConsult: p.history.state.homegoMap.rid, address: example.address, kind: "door",
    service: "sale", advisor: "team", period: "flex"
  });
  p.window.location.hash = "#map=invalid";
  p.window.run("hashchange");
  assert.ok(!p.get("mapInvalid").hidden);
  assert.doesNotMatch(p.message(), /HG-MAP|測試區/);
  assert.doesNotMatch(p.message(), /想了解的房子|測試社區/);
  assert.ok(p.get("planPlace").hidden);
  assert.notEqual(staff(p.message()).fields.staffConsult, rid);
});

test("receipts read() accepts actual fragments for both plans, plain, door and paired, with or without day",
  { skip: !fs.existsSync(staffPath) && "requires the separate D receipts checkout" }, () => {
    // 僅執行承辦頁的原始參數驗證，無須掛載頁面、登入或連線。
    const script = fs.readFileSync(staffPath, "utf8");
    const start = script.indexOf("const kinds =");
    const end = script.indexOf("const source = read()");
    assert.ok(start >= 0 && end > start);
    const parse = new vm.Script(script.slice(start, end) + "\nread();");
    for (const plan of ["seller", "buyer"]) {
      for (const hash of ["", fragment(example), fragment(pair)]) {
        const p = page({ plan, from: "tower", place: "測試苑" }, hash);
        for (const day of ["", date]) {
          p.get("planDay").change(day);
          const payload = staff(p.message());
          const accepted = parse.runInNewContext({ location: { hash: payload.hash }, URLSearchParams });
          assert.ok(accepted);
          assert.deepEqual({ ...accepted }, payload.fields);
        }
      }
    }
  });

test("back navigation restores the last choice, date, period and map instead of reapplying a preset", () => {
  for (const [params, hash, choice, service] of [
    [{ plan: "seller", from: "home" }, "", "planBuyer", "sale"],
    [{ plan: "seller", from: "sell" }, "", "planBuyer", "sale"],
    [{ plan: "buyer", from: "tower" }, fragment(pair), "planSeller", "tax"],
    [{}, "", "planSeller", "tax"]
  ]) {
    const p = page(params, hash, { other: 123 });
    p.get(choice).click();
    p.get("planDay").change(date);
    p.get("planPeriod").change("晚上");
    const first = p.message();
    const returned = page(params, hash, p.history.state);
    returned.window.run("pageshow");
    assert.equal(returned.history.state.other, 123);
    assert.deepEqual(returned.history.state.homegoMap, p.history.state.homegoMap);
    assert.equal(returned.get(choice).attrs["aria-pressed"], "true");
    assert.ok(!returned.get("planDetails").hidden);
    assert.equal(returned.get("planOffer").textContent, p.get("planOffer").textContent);
    assert.equal(returned.get("planDay").value, date);
    assert.equal(returned.get("planPeriod").value, "晚上");
    assert.equal(staff(returned.message()).fields.service, service);
    assert.equal(returned.message(), first);
  }
});

test("a new map starts fresh and both history entries restore their own application in one document", () => {
  const p = page({ plan: "buyer", from: "tower" }, fragment(pair));
  p.get("planSeller").click();
  p.get("planDay").change("2027-02-04");
  p.get("planPeriod").change("上午");
  const a = p.message(), stateA = p.history.state;
  const visit = (map, state) => {
    p.history.state = state;
    p.window.location.hash = fragment(map);
    p.window.run("popstate");
    p.window.run("hashchange");
  };
  visit(example, null);
  assert.equal(p.history.state.homegoPlanChoice, undefined);
  assert.equal(p.get("planBuyer").attrs["aria-pressed"], "true");
  assert.equal(p.get("planDay").value, "");
  assert.equal(p.get("planPeriod").value, flex);
  p.get("planDay").change("2027-02-05");
  p.get("planPeriod").change("下午");
  const b = p.message(), stateB = p.history.state;
  assert.notEqual(stateB.homegoMap.rid, stateA.homegoMap.rid);
  visit(pair, stateA);
  assert.equal(p.history.state, stateA);
  assert.equal(p.get("planSeller").attrs["aria-pressed"], "true");
  assert.equal(p.message(), a);
  visit(example, stateB);
  assert.equal(p.history.state, stateB);
  assert.equal(p.message(), b);
});

test("an unselected map entry returns to the closed card without keeping a stale link or error", () => {
  const p = page({ from: "tower" }, fragment(pair));
  const closed = p.history.state;
  p.history.state = null;
  p.window.location.hash = fragment(example);
  p.window.run("hashchange");
  p.get("planBuyer").click();
  assert.ok(p.get("planSubmit").href);
  p.get("planPeriod").change("晚上");
  p.get("planDay").change("2026-01-01");
  assert.equal(p.get("planDayError").hidden, false);
  p.history.state = closed;
  p.window.location.hash = fragment(pair);
  p.window.run("popstate");
  assert.equal(p.history.state, closed);
  assert.ok(p.get("planDetails").hidden && p.get("planDayError").hidden);
  assert.equal(p.get("planBuyer").attrs["aria-expanded"], "false");
  assert.equal(p.get("mapIntake").classList["plan-compact"], false);
  assert.equal(p.get("planSubmit").href, undefined);
  assert.equal(p.get("planDay").value, "");
  assert.equal(p.get("planPeriod").value, flex);
});

test("place belongs to tower communities only and is never a fallback for a broken map", () => {
  const place = "測試苑 3 樓";
  for (const from of ["home", "sell", "unknown", ""]) {
    const p = page({ plan: "buyer", from, place });
    assert.ok(p.get("planPlace").hidden && p.get("planPlaceHint").hidden);
    assert.ok(!p.message().includes(place));
  }
  const p = page({ plan: "buyer", from: "tower", place }, fragment(pair));
  assert.ok(!p.message().includes(place));
  p.window.location.hash = "#map=broken";
  p.window.run("hashchange");
  assert.ok(!p.get("mapInvalid").hidden && p.get("planPlace").hidden);
  assert.ok(!p.message().includes(place));
  assert.ok(!("address" in staff(p.message()).fields));
  const incomplete = page({ plan: "buyer", from: "tower" });
  assert.ok(!incomplete.get("planPlaceHint").hidden);
  assert.ok(!incomplete.message().includes("想了解的房子"));
});
