(function () {
  "use strict";
  // 舊 HTML 若仍引用原版路徑，立即撤下舊方案。新版 HTML 不依賴腳本即可試算。
  const section = document.getElementById("planCheck");
  if (!section || !section.querySelector("#planDetails")) return;
  section.innerHTML = "      <div class=\"plan-intro\">\n        <div>\n          <h2 id=\"planTitle\">買賣房屋免費自助試算</h2>\n          <p id=\"planReply\">不用預約或付款。選擇買方或賣方，另開分頁試算。</p>\n          <p class=\"plan-method\">已預約健檢的客戶，仍依原約定辦理。</p>\n        </div>\n        <div class=\"plan-choices\" role=\"group\" aria-label=\"免費試算，另開分頁\">\n          <a class=\"primary\" href=\"https://homegoestate.github.io/check/?role=buy&amp;from=booking\" target=\"_blank\" rel=\"noopener noreferrer\">買方試算 ↗</a>\n          <a class=\"primary\" href=\"https://homegoestate.github.io/check/?role=sell&amp;from=booking\" target=\"_blank\" rel=\"noopener noreferrer\">賣方試算 ↗</a>\n        </div>\n      </div>\n      <div hidden aria-hidden=\"true\"><span id=\"planDeadline\"></span><span id=\"planFollow\"></span></div>";
  const note = document.querySelector("#mapIntake .plan-map-note");
  if (note) note.textContent = "想詢問這份地圖資料，可以直接傳到 LINE。另開免費試算時，請自行填入數字。";
  const title = document.getElementById("otherBookingTitle");
  if (title) title.textContent = "需要專人協助？申請付費專業諮詢";
})();
