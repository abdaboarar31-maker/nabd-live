// المحادثة مع حفظ السجل — ملف مستقل
(() => {
  const log = document.getElementById("chatLog"), input = document.getElementById("chatInput"), btn = document.getElementById("chatSendBtn");
  const seen = new Set();
  let room = "";
  const key = () => "nabd_chat_" + room;
  const load = () => { try { return JSON.parse(localStorage.getItem(key()) || "[]"); } catch (_) { return []; } };
  function add(m, store) {
    if (seen.has(m.id)) return;
    seen.add(m.id);
    const d = document.createElement("div");
    d.className = "chat-msg" + (m.mine ? " mine" : "");
    const b = document.createElement("b"); b.textContent = m.name + ": ";
    d.append(b, document.createTextNode(m.text));
    log.appendChild(d); log.scrollTop = log.scrollHeight;
    if (store) { const l = load(); l.push(m); try { localStorage.setItem(key(), JSON.stringify(l.slice(-100))); } catch (_) {} }
  }
  function send() {
    const text = input.value.trim().slice(0, 500);
    if (!text) return;
    const m = { type: "chat", id: crypto.randomUUID(), name: myName, text };
    add({ ...m, mine: true }, true);
    sendData(m);
    input.value = "";
  }
  btn.addEventListener("click", send);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });
  const prevHandler = handleIncomingData;
  handleIncomingData = function (d) {
    if (d && d.type === "chat" && typeof d.text === "string" && d.id) { add({ id: d.id, name: String(d.name || "").slice(0, 20), text: d.text.slice(0, 500) }, true); return; }
    prevHandler(d);
  };
  const prevEnter = enterWorkspace;
  enterWorkspace = function (code) {
    prevEnter(code);
    room = code; log.innerHTML = ""; seen.clear();
    load().forEach((m) => add({ ...m, mine: m.mine }, false));
  };
})();
