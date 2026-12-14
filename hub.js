// اتصال الغرف بالخادم + الموافقة + الحد الأقصى + إشعارات الدخول والخروج — ملف مستقل
// ضع رابط الخادم هنا. اتركه فارغاً لتعطيل الميزة.
const NABD_HUB_URL = "https://nabd-hub.abdcode.workers.dev";

(() => {
  const HUB = NABD_HUB_URL.replace(/\/$/, "");
  if (!HUB) return;
  const DEVICE = localStorage.getItem("nabd_device") || (() => { const d = crypto.randomUUID(); localStorage.setItem("nabd_device", d); return d; })();
  let ws = null, bypass = false, roomType = "group", currentCode = "";

  const bar = document.createElement("div");
  bar.id = "presenceBar";
  bar.style.cssText = "display:none;padding:6px 12px;font-size:.78rem;color:#A5B4FC;background:rgba(19,19,36,.9);border-bottom:1px solid rgba(229,193,88,.18);white-space:nowrap;overflow-x:auto";
  document.getElementById("workspaceScreen").querySelector(".top-bar").after(bar);

  function askConsent() {
    return new Promise((resolve) => {
      const o = document.createElement("div");
      o.style.cssText = "position:fixed;inset:0;z-index:99;background:rgba(5,4,10,.85);display:flex;align-items:center;justify-content:center;padding:18px";
      o.innerHTML = '<div style="max-width:400px;background:#131324;border:1px solid rgba(229,193,88,.35);border-radius:20px;padding:22px;text-align:right;line-height:1.7"><h3 style="color:#E5C158;margin-bottom:8px">إشعار الخصوصية والإشراف</h3><p style="font-size:.92rem;color:#cbd5e1">يحق لمالك التطبيق الاطلاع على نشاط الغرف (النصوص والرسومات وأسماء الملفات والأحداث) وحفظ سجلها لأغراض الإشراف والحماية. لا يتم تسجيل المكالمات الصوتية ولا المرئية. بمتابعتك فإنك توافق على ذلك.</p><div style="display:flex;gap:8px;margin-top:14px"><button id="cOk" class="btn btn-primary" style="flex:1">أوافق وأتابع</button><button id="cNo" class="btn btn-ghost">إلغاء</button></div></div>';
      document.body.appendChild(o);
      const done = (v) => { o.remove(); if (v) localStorage.setItem("nabd_consent", "1"); resolve(v); };
      o.querySelector("#cOk").onclick = () => done(true);
      o.querySelector("#cNo").onclick = () => done(false);
    });
  }
  const selectedType = () => { const b = document.getElementById("typePrivateBtn"); return !b || b.classList.contains("active") ? "private" : "group"; };

  // بوابة الدخول: الحظر، الامتلاء، ثم الموافقة
  document.addEventListener("click", async (e) => {
    const btn = e.target.closest("#createRoomBtn");
    if (!btn || bypass) return;
    e.stopImmediatePropagation(); e.preventDefault();
    const codeEl = document.getElementById("roomCode4Input") || document.getElementById("roomCodeInput");
    const code = codeEl ? (codeEl.value || "").trim() : "";
    const type = selectedType();
    try {
      const r = await (await fetch(`${HUB}/api/check?device=${DEVICE}&room=${encodeURIComponent(code)}&type=${type}`)).json();
      if (r.banned) { alert("هذا الجهاز محظور من استخدام التطبيق."); return; }
      if (r.full && code) { alert(type === "private" ? "الغرفة الخاصة ممتلئة (شخصان)." : "الغرفة ممتلئة حالياً."); return; }
    } catch (_) {}
    if (!localStorage.getItem("nabd_consent") && !(await askConsent())) return;
    bypass = true; btn.click(); bypass = false;
  }, true);

  function closeHub() { if (ws) { ws.onclose = null; try { ws.close(); } catch (_) {} ws = null; } bar.style.display = "none"; }
  function renderPresence(list) {
    bar.textContent = "👥 في الغرفة: " + list.join("، ");
    bar.style.display = list.length ? "block" : "none";
  }
  function openHub(code) {
    closeHub();
    currentCode = code; roomType = selectedType();
    const u = new URL(HUB);
    u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
    u.pathname = "/ws";
    u.search = new URLSearchParams({ room: code, name: myName, device: DEVICE, type: roomType });
    let opened = false;
    ws = new WebSocket(u);
    ws.onopen = () => { opened = true; };
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (m.type === "kick" || m.type === "banned") {
        closeHub(); leaveWorkspace();
        showToast(m.type === "banned" ? "تم حظرك من قبل المالك" : "تم إخراجك من الغرفة بواسطة المالك", 4000);
      } else if (m.type === "presence") {
        renderPresence(m.list || []);
        if (m.who && m.who !== myName) showToast(m.event === "join" ? `${m.who} دخل الغرفة` : `${m.who} طلع من الغرفة`, 2200);
      } else if (m.type === "board") {
        (m.draws || []).forEach((d) => handleIncomingData({ type: "draw", x1: d[0], y1: d[1], x2: d[2], y2: d[3], color: d[4], size: d[5], tool: d[6] }));
      } else if (["draw", "live_text", "react", "nudge", "clear", "hello", "chat"].includes(m.type)) {
        handleIncomingData(m);
      }
    };
    ws.onclose = async () => {
      if (!opened) {
        if (roomType === "private") { showToast("خادم الإشراف غير متاح، الغرفة تعمل مباشرة بين الجهازين", 3500); return; }
        leaveWorkspace(); showToast("تعذّر الدخول إلى الغرفة", 3500);
      }
    };
  }

  const origEnter = enterWorkspace;
  enterWorkspace = function (code) { origEnter(code); if (code !== "DEMO") openHub(code); };
  leaveRoomBtn.addEventListener("click", closeHub);

  // الغرف الجماعية تمر عبر الخادم (توزيع لكل الأعضاء)، والخاصة تبقى مباشرة بين الجهازين
  const origSend = sendData;
  sendData = function (p) {
    if (ws && ws.readyState === 1 && p && p.type !== "sync") ws.send(JSON.stringify(p));
    if (roomType === "private") origSend(p);
  };
})();
