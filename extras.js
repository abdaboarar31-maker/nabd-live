// إضافات نبض لايف — ملف مستقل يعمل فوق app.js دون تعديله
// 1) زر تراجع  2) مزامنة اللوحة للطرف الذي يدخل متأخراً  3) تفاعلات عائمة
(() => {
  const MAX_UNDO = 10;
  const history = [];
  let pending = null;

  // ---- زر التراجع ----
  const undoBtn = document.createElement("button");
  undoBtn.className = "tool-btn";
  undoBtn.title = "تراجع عن آخر خط";
  undoBtn.disabled = true;
  undoBtn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>';
  saveImageBtn.before(undoBtn);

  const snapshot = () => (canvas.width && canvas.height ? ctx.getImageData(0, 0, canvas.width, canvas.height) : null);
  const commit = (s) => {
    if (!s) return;
    history.push(s);
    if (history.length > MAX_UNDO) history.shift();
    undoBtn.disabled = false;
  };
  const begin = () => { pending = snapshot(); };
  const firstMove = () => { if (pending) { commit(pending); pending = null; } };
  canvas.addEventListener("mousedown", begin);
  canvas.addEventListener("touchstart", begin, { passive: true });
  canvas.addEventListener("mousemove", () => { if (isDrawing) firstMove(); });
  canvas.addEventListener("touchmove", () => { if (isDrawing) firstMove(); }, { passive: true });
  // حفظ نسخة قبل مسح اللوحة ليمكن استرجاعها
  clearBoardBtn.parentElement.addEventListener("click", (e) => {
    if (e.target.closest("#clearBoardBtn")) commit(snapshot());
  }, true);

  function sendSync() {
    try { sendData({ type: "sync", img: canvas.toDataURL("image/png") }); } catch (_) {}
  }
  function undo() {
    const s = history.pop();
    if (!s) { showToast("لا يوجد ما يمكن التراجع عنه"); return; }
    if (s.width !== canvas.width || s.height !== canvas.height) {
      history.length = 0; undoBtn.disabled = true;
      showToast("تغيّر حجم اللوحة، تعذّر التراجع");
      return;
    }
    ctx.putImageData(s, 0, 0);
    sendSync();
    undoBtn.disabled = history.length === 0;
    showToast("تم التراجع عن آخر خط");
  }
  undoBtn.addEventListener("click", undo);
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && document.activeElement !== liveTextInput) {
      e.preventDefault(); undo();
    }
  });

  // ---- التفاعلات العائمة ----
  const EMOJIS = ["❤️", "👏", "😂", "🔥", "🎉"];
  const wrapper = document.getElementById("canvasWrapper");
  const bar = document.createElement("div");
  bar.className = "reaction-bar";
  EMOJIS.forEach((em) => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = em; b.setAttribute("aria-label", em);
    b.addEventListener("click", () => { floatEmoji(em); sendData({ type: "react", emoji: em }); });
    bar.appendChild(b);
  });
  wrapper.appendChild(bar);
  function floatEmoji(em) {
    const s = document.createElement("span");
    s.className = "float-emoji"; s.textContent = em;
    s.style.left = 10 + Math.random() * 70 + "%";
    wrapper.appendChild(s);
    setTimeout(() => s.remove(), 2200);
  }

  // ---- ربط الرسائل الواردة دون تعديل app.js ----
  const originalHandler = handleIncomingData;
  handleIncomingData = function (data) {
    if (data && data.type === "react") {
      if (EMOJIS.includes(data.emoji)) floatEmoji(data.emoji);
      return;
    }
    if (data && data.type === "sync") {
      if (typeof data.img === "string" && data.img.startsWith("data:image/png;base64,")) {
        const im = new Image();
        im.onload = () => {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(im, 0, 0, canvas.width, canvas.height);
          history.length = 0; undoBtn.disabled = true;
        };
        im.src = data.img;
      }
      return;
    }
    originalHandler(data);
    // المضيف يرسل اللوحة الحالية للطرف الذي دخل للتو
    if (data && data.type === "hello" && isHost && !isDemoMode) sendSync();
  };
})();
