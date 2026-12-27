(function () {
  "use strict";
  // 台灣不採日光節約時間。日期的加減都在台灣當地午夜換日。
  const offset = 8 * 3600000;
  const local = ms => new Date(ms + offset).toISOString();
  const today = (ms = Date.now()) => local(ms).slice(0, 10);
  const midnight = day => Date.parse(day + "T00:00:00+08:00");
  const shift = (day, n) => today(midnight(day) + n * 86400000);
  const weekday = day => new Date(day + "T00:00:00Z").getUTCDay();
  const days = window.homegoHolidays;
  const known = day => !!days && day <= window.homegoCalendarThrough && Object.hasOwn(days, day.slice(0, 4));
  function isOpen(day) {
    return known(day) && /^\d{4}-\d\d-\d\d$/.test(day) &&
      Number.isFinite(midnight(day)) && shift(day, 0) === day &&
      weekday(day) % 6 !== 0 && !Object.hasOwn(days[day.slice(0, 4)], day.slice(5));
  }
  function deadline(ms = Date.now()) {
    // 上班前送出也會在當天下班前答覆。下班整點起算下一個上班日。
    let day = today(ms);
    if (local(ms).slice(11, 16) >= "17:30") day = shift(day, 1);
    while (known(day) && !isOpen(day)) day = shift(day, 1);
    return known(day) ? day : "";
  }
  function replyDate(day) {
    const [, m, d] = day.split("-");
    return Number(m) + " 月 " + Number(d) + " 日（" + "日一二三四五六"[weekday(day)] + "）";
  }
  const lead = "現在送出，最晚 ", tail = "下班前回覆";
  function reply(ms = Date.now()) {
    const day = deadline(ms);
    return day ? lead + replyDate(day) + tail : "放假日待核，專人會依上班日回覆";
  }
  function refresh() {
    const now = Date.now();
    const text = reply(now);
    const date = deadline(now);
    for (const id of ["planDeadline", "reviewDeadline"]) {
      const label = document.getElementById(id);
      if (label.textContent === text) continue;
      if (date) {
        const time = document.createElement("time");
        time.dateTime = date + "T17:30:00+08:00";
        time.textContent = replyDate(date);
        label.replaceChildren(lead, time, tail);
      } else label.textContent = text;
    }
    const by = date ? Number(date.slice(5,7)) + "/" + Number(date.slice(8)) +
      "（週" + "日一二三四五六"[weekday(date)] + "）17:30 前" : "上班日";
    const follow = document.getElementById("planFollow");
    const next = "專人" + by + "回覆，和你確認內容與費用。";
    if (follow.textContent !== next) follow.textContent = next;
  }
  window.homegoWorkdays = { today, isOpen, known, shift, deadline, reply, refresh };
  window.addEventListener("pageshow", refresh);
  document.addEventListener("visibilitychange", refresh);
  for (const id of ["planDay", "preferredDate"]) {
    const field = document.getElementById(id);
    field.disabled = !days;
    field.max = window.homegoCalendarThrough || "";
  }
  // 按整分鐘更新，跨過下班時間時不沿用舊承諾。
  function tick() {
    refresh();
    setTimeout(tick, 60000 - Date.now() % 60000);
  }
  tick();
})();
