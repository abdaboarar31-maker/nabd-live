// نبض لايف - تطبيق رسم وكتابة وصوت مباشر لحظي
// تطوير: abdcode (https://abdcode.pages.dev/)

const PREFIX = "abdcode-nabd-live-";

// عناصر الواجهة
const lobbyScreen = document.getElementById("lobbyScreen");
const workspaceScreen = document.getElementById("workspaceScreen");
const userNameInput = document.getElementById("userNameInput");
const roomCodeInput = document.getElementById("roomCodeInput");
const createRoomBtn = document.getElementById("createRoomBtn");
const joinRoomBtn = document.getElementById("joinRoomBtn");
const demoModeBtn = document.getElementById("demoModeBtn");
const leaveRoomBtn = document.getElementById("leaveRoomBtn");
const displayRoomCode = document.getElementById("displayRoomCode");
const copyCodeBtn = document.getElementById("copyCodeBtn");
const shareRoomBtn = document.getElementById("shareRoomBtn");
const nudgeBtn = document.getElementById("nudgeBtn");
const connectionStatusDot = document.getElementById("connectionStatusDot");
const partnerStatusPill = document.getElementById("partnerStatusPill");
const partnerStatusText = document.getElementById("partnerStatusText");

const liveTextInput = document.getElementById("liveTextInput");
const clearLiveTextBtn = document.getElementById("clearLiveTextBtn");
const partnerLiveBanner = document.getElementById("partnerLiveBanner");
const partnerTypingLabel = document.getElementById("partnerTypingLabel");
const partnerLiveTextDisplay = document.getElementById("partnerLiveTextDisplay");

const canvas = document.getElementById("drawingCanvas");
const ctx = canvas.getContext("2d");
const remoteCursor = document.getElementById("remoteCursor");
const remoteCursorName = document.getElementById("remoteCursorName");
const toastMessage = document.getElementById("toastMessage");

const colorSwatches = document.querySelectorAll(".color-swatch");
const penToolBtn = document.getElementById("penToolBtn");
const neonToolBtn = document.getElementById("neonToolBtn");
const eraserToolBtn = document.getElementById("eraserToolBtn");
const brushSizeInput = document.getElementById("brushSizeInput");
const voiceLiveBtn = document.getElementById("voiceLiveBtn");
const voiceLabel = document.getElementById("voiceLabel");
const saveImageBtn = document.getElementById("saveImageBtn");
const clearBoardBtn = document.getElementById("clearBoardBtn");

const installBanner = document.getElementById("installBanner");
const installAppBtn = document.getElementById("installAppBtn");

// حالة التطبيق
let peer = null;
let dataConn = null;
let mediaCall = null;
let localStream = null;
let remoteAudio = new Audio();
remoteAudio.autoplay = true;

let myName = localStorage.getItem("nabd_username") || "أنا";
let partnerName = "الطرف الثاني";
let currentRoomCode = "";
let isHost = false;
let isDemoMode = false;
let isVoiceActive = false;

// حالة الرسم
let isDrawing = false;
let lastX = 0;
let lastY = 0;
let currentColor = "#E5C158";
let currentTool = "pen"; // pen | neon | eraser
let brushSize = 5;
let cursorHideTimeout = null;
let deferredPrompt = null;

userNameInput.value = localStorage.getItem("nabd_username") || "";

// فحص رابط الغرفة التلقائي (?room=XXXX)
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get("room")) {
  roomCodeInput.value = urlParams.get("room");
}

// تسجيل Service Worker ليعمل التطبيق كـ PWA حقيقي بدون إطار متصفح
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

// التقاط حدث التثبيت على الهاتف والكمبيوتر
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  installBanner.classList.remove("hidden");
});

installAppBtn.addEventListener("click", async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  installBanner.classList.add("hidden");
});

function showToast(msg, duration = 2600) {
  toastMessage.textContent = msg;
  toastMessage.classList.remove("hidden");
  clearTimeout(toastMessage._timer);
  toastMessage._timer = setTimeout(() => {
    toastMessage.classList.add("hidden");
  }, duration);
}

// طلب إذن الإشعارات الفورية لتصل التنبيهات لشاشة القفل
async function requestNotificationPermission() {
  if ("Notification" in window && Notification.permission === "default") {
    try {
      await Notification.requestPermission();
    } catch (_) {}
  }
}

function triggerSystemNotification(title, body) {
  if ("vibrate" in navigator) {
    navigator.vibrate([120, 60, 180]);
  }
  if ("Notification" in window && Notification.permission === "granted") {
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready.then((reg) => {
        reg.showNotification(title, {
          body,
          icon: "./icon.svg",
          badge: "./icon.svg",
          vibrate: [150, 70, 150],
          tag: "nabd-live-nudge",
          renotify: true
        });
      });
    } else {
      new Notification(title, { body, icon: "./icon.svg" });
    }
  }
}

// ضبط أبعاد اللوحة بدقة عالية
function resizeCanvas() {
  const rect = canvas.parentElement.getBoundingClientRect();
  const temp = document.createElement("canvas");
  temp.width = canvas.width;
  temp.height = canvas.height;
  if (canvas.width > 0 && canvas.height > 0) {
    temp.getContext("2d").drawImage(canvas, 0, 0);
  }
  canvas.width = rect.width;
  canvas.height = rect.height;
  if (temp.width > 0 && temp.height > 0) {
    ctx.drawImage(temp, 0, 0, canvas.width, canvas.height);
  }
}

window.addEventListener("resize", resizeCanvas);

function enterWorkspace(code) {
  currentRoomCode = code;
  displayRoomCode.textContent = code;
  lobbyScreen.classList.remove("active");
  workspaceScreen.classList.add("active");
  resizeCanvas();
  requestNotificationPermission();
}

function leaveWorkspace() {
  if (localStream) {
    localStream.getTracks().forEach((t) => t.stop());
    localStream = null;
  }
  if (mediaCall) mediaCall.close();
  if (dataConn) dataConn.close();
  if (peer) peer.destroy();

  isVoiceActive = false;
  voiceLiveBtn.classList.remove("live");
  voiceLabel.textContent = "صوت حي";
  workspaceScreen.classList.remove("active");
  lobbyScreen.classList.add("active");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  partnerLiveBanner.classList.add("hidden");
  liveTextInput.value = "";
}

// إنشاء غرفة جديدة (المضيف)
createRoomBtn.addEventListener("click", () => {
  myName = userNameInput.value.trim() || "الطرف الأول";
  localStorage.setItem("nabd_username", myName);
  isHost = true;
  isDemoMode = false;
  const code = String(Math.floor(1000 + Math.random() * 9000));
  initPeerHost(code);
});

// الانضمام لغرفة موجودة
joinRoomBtn.addEventListener("click", () => {
  const code = roomCodeInput.value.trim();
  if (!code) {
    alert("أدخل رمز الغرفة أولاً");
    return;
  }
  myName = userNameInput.value.trim() || "الطرف الثاني";
  localStorage.setItem("nabd_username", myName);
  isHost = false;
  isDemoMode = false;
  initPeerGuest(code);
});

// وضع المعاينة الفورية بدون حاجة لجهاز ثاني
demoModeBtn.addEventListener("click", () => {
  myName = userNameInput.value.trim() || "عبد";
  isDemoMode = true;
  enterWorkspace("DEMO");
  connectionStatusDot.classList.add("connected");
  partnerStatusPill.classList.add("online");
  partnerStatusText.textContent = "وضع التجربة الحي متصل";
  showToast("جرب الرسم أو الكتابة فوق — ستشاهد المحاكاة الحية فوراً");

  setTimeout(() => {
    simulateRemoteActivity();
  }, 900);
});

function initPeerHost(code) {
  enterWorkspace(code);
  partnerStatusText.textContent = "بانتظار دخول الطرف الثاني...";
  peer = new Peer(PREFIX + code);

  peer.on("open", () => {
    connectionStatusDot.classList.add("connected");
    showToast("تم إنشاء الغرفة! شارك الرمز: " + code);
  });

  peer.on("connection", (conn) => {
    dataConn = conn;
    setupDataConnection();
  });

  peer.on("call", async (call) => {
    mediaCall = call;
    try {
      if (!localStream) {
        localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      call.answer(localStream);
      isVoiceActive = true;
      voiceLiveBtn.classList.add("live");
      voiceLabel.textContent = "الصوت مفتوح";
    } catch (_) {
      call.answer();
    }
    call.on("stream", (remoteStream) => {
      remoteAudio.srcObject = remoteStream;
      showToast("تم فتح الصوت المباشر بينكم");
    });
  });

  peer.on("error", () => {
    showToast("حدث تعارض بالرمز، جرب رمزاً آخر");
  });
}

function initPeerGuest(code) {
  enterWorkspace(code);
  partnerStatusText.textContent = "جاري الاتصال بالغرفة...";
  peer = new Peer();

  peer.on("open", () => {
    connectionStatusDot.classList.add("connected");
    dataConn = peer.connect(PREFIX + code, { reliable: true });
    setupDataConnection();
  });

  peer.on("call", async (call) => {
    mediaCall = call;
    try {
      if (!localStream) {
        localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      call.answer(localStream);
      isVoiceActive = true;
      voiceLiveBtn.classList.add("live");
      voiceLabel.textContent = "الصوت مفتوح";
    } catch (_) {
      call.answer();
    }
    call.on("stream", (remoteStream) => {
      remoteAudio.srcObject = remoteStream;
    });
  });

  peer.on("error", () => {
    partnerStatusText.textContent = "تعذر العثور على الغرفة";
    showToast("تأكد من صحة رمز الغرفة أو أن المضيف متصل");
  });
}

function setupDataConnection() {
  dataConn.on("open", () => {
    partnerStatusPill.classList.add("online");
    partnerStatusText.textContent = "متصل الآن";
    sendData({ type: "hello", name: myName });
    showToast("الطرف الثاني دخل الغرفة الآن!");
  });

  dataConn.on("data", (payload) => {
    handleIncomingData(payload);
  });

  dataConn.on("close", () => {
    partnerStatusPill.classList.remove("online");
    partnerStatusText.textContent = "انقطع اتصال الطرف الثاني";
    remoteCursor.classList.add("hidden");
  });
}

function sendData(payload) {
  if (dataConn && dataConn.open) {
    dataConn.send(payload);
  }
}

function handleIncomingData(data) {
  if (!data || !data.type) return;

  switch (data.type) {
    case "hello":
      partnerName = data.name || "الطرف الثاني";
      partnerStatusText.textContent = partnerName + " متصل";
      remoteCursorName.textContent = partnerName;
      break;

    case "draw": {
      const x1 = data.x1 * canvas.width;
      const y1 = data.y1 * canvas.height;
      const x2 = data.x2 * canvas.width;
      const y2 = data.y2 * canvas.height;
      drawStroke(x1, y1, x2, y2, data.color, data.size, data.tool);
      updateRemoteCursor(x2, y2);
      break;
    }

    case "live_text":
      if (data.text && data.text.trim().length > 0) {
        partnerLiveBanner.classList.remove("hidden");
        partnerTypingLabel.textContent = partnerName + " يكتب الآن:";
        partnerLiveTextDisplay.textContent = data.text;
        if (document.hidden) {
          triggerSystemNotification(partnerName + " يكتب لك الآن", data.text);
        }
      } else {
        partnerLiveBanner.classList.add("hidden");
      }
      break;

    case "clear":
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      showToast("قام " + partnerName + " بمسح اللوحة");
      break;

    case "nudge":
      showToast("وصلتك نبضة شوق/تنبيه من " + (data.name || partnerName));
      triggerSystemNotification("نبضة من " + (data.name || partnerName), data.preview || "ينتظرك الآن على اللوحة الحية");
      break;
  }
}

function updateRemoteCursor(x, y) {
  remoteCursor.style.left = x + "px";
  remoteCursor.style.top = y + "px";
  remoteCursor.classList.remove("hidden");
  clearTimeout(cursorHideTimeout);
  cursorHideTimeout = setTimeout(() => {
    remoteCursor.classList.add("hidden");
  }, 1500);
}

// محاكاة حية في وضع التجربة
function simulateRemoteActivity() {
  if (!isDemoMode) return;
  const msg = "أهلاً! شايف رسمتك وكتابتك مباشر...";
  let idx = 0;
  partnerLiveBanner.classList.remove("hidden");
  partnerTypingLabel.textContent = "الطرف الثاني يكتب:";
  const interval = setInterval(() => {
    if (!isDemoMode || idx >= msg.length) {
      clearInterval(interval);
      return;
    }
    partnerLiveTextDisplay.textContent += msg[idx];
    idx++;
  }, 95);
}

// دالة الرسم الموحدة
function drawStroke(x1, y1, x2, y2, color, size, tool) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = size;

  if (tool === "eraser") {
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "rgba(0,0,0,1)";
    ctx.lineWidth = size * 2.4;
  } else {
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = color;
    if (tool === "neon") {
      ctx.shadowBlur = 16;
      ctx.shadowColor = color;
    }
  }

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

function getCanvasCoords(e) {
  const rect = canvas.getBoundingClientRect();
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const clientY = e.touches ? e.touches[0].clientY : e.clientY;
  return {
    x: clientX - rect.left,
    y: clientY - rect.top
  };
}

function startDrawing(e) {
  e.preventDefault();
  isDrawing = true;
  const pos = getCanvasCoords(e);
  lastX = pos.x;
  lastY = pos.y;
}

function moveDrawing(e) {
  if (!isDrawing) return;
  e.preventDefault();
  const pos = getCanvasCoords(e);
  drawStroke(lastX, lastY, pos.x, pos.y, currentColor, brushSize, currentTool);

  sendData({
    type: "draw",
    x1: lastX / canvas.width,
    y1: lastY / canvas.height,
    x2: pos.x / canvas.width,
    y2: pos.y / canvas.height,
    color: currentColor,
    size: brushSize,
    tool: currentTool
  });

  lastX = pos.x;
  lastY = pos.y;
}

function stopDrawing() {
  isDrawing = false;
}

canvas.addEventListener("mousedown", startDrawing);
canvas.addEventListener("mousemove", moveDrawing);
window.addEventListener("mouseup", stopDrawing);

canvas.addEventListener("touchstart", startDrawing, { passive: false });
canvas.addEventListener("touchmove", moveDrawing, { passive: false });
window.addEventListener("touchend", stopDrawing);

// الكتابة الحية حرف بحرف
liveTextInput.addEventListener("input", () => {
  const text = liveTextInput.value;
  sendData({ type: "live_text", text });
});

clearLiveTextBtn.addEventListener("click", () => {
  liveTextInput.value = "";
  sendData({ type: "live_text", text: "" });
});

// اختيار الألوان والأدوات
colorSwatches.forEach((swatch) => {
  swatch.addEventListener("click", () => {
    colorSwatches.forEach((s) => s.classList.remove("active"));
    swatch.classList.add("active");
    currentColor = swatch.dataset.color;
    if (currentTool === "eraser") {
      setTool("pen");
    }
  });
});

function setTool(tool) {
  currentTool = tool;
  penToolBtn.classList.toggle("active", tool === "pen");
  neonToolBtn.classList.toggle("active", tool === "neon");
  eraserToolBtn.classList.toggle("active", tool === "eraser");
}

penToolBtn.addEventListener("click", () => setTool("pen"));
neonToolBtn.addEventListener("click", () => setTool("neon"));
eraserToolBtn.addEventListener("click", () => setTool("eraser"));

brushSizeInput.addEventListener("input", () => {
  brushSize = Number(brushSizeInput.value);
});

// البث الصوتي المباشر (Live Voice)
voiceLiveBtn.addEventListener("click", async () => {
  if (isVoiceActive) {
    if (localStream) {
      localStream.getTracks().forEach((t) => t.stop());
      localStream = null;
    }
    if (mediaCall) mediaCall.close();
    isVoiceActive = false;
    voiceLiveBtn.classList.remove("live");
    voiceLabel.textContent = "صوت حي";
    showToast("تم إيقاف المايك");
    return;
  }

  try {
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    isVoiceActive = true;
    voiceLiveBtn.classList.add("live");
    voiceLabel.textContent = "الصوت مفتوح";
    showToast("المايك مفتوح — الطرف الثاني يسمعك الآن");

    if (dataConn && dataConn.peer && peer) {
      mediaCall = peer.call(dataConn.peer, localStream);
      mediaCall.on("stream", (remoteStream) => {
        remoteAudio.srcObject = remoteStream;
      });
    }
  } catch (err) {
    showToast("يرجى السماح بالوصول إلى المايكروفون");
  }
});

// إرسال نبضة / تنبيه لشاشة القفل
nudgeBtn.addEventListener("click", () => {
  const preview = liveTextInput.value.trim() || "رسم لك حركة جديدة على اللوحة!";
  sendData({ type: "nudge", name: myName, preview });
  showToast("تم إرسال نبضة تنبيه فورية");
});

// مسح اللوحة
clearBoardBtn.addEventListener("click", () => {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  sendData({ type: "clear" });
});

// حفظ اللوحة كصورة
saveImageBtn.addEventListener("click", () => {
  const link = document.createElement("a");
  link.download = "nabd-live-" + Date.now() + ".png";
  link.href = canvas.toDataURL("image/png");
  link.click();
  showToast("تم حفظ الصورة على جهازك");
});

// نسخ ومشاركة رابط الغرفة
copyCodeBtn.addEventListener("click", () => {
  navigator.clipboard?.writeText(currentRoomCode);
  showToast("تم نسخ رمز الغرفة: " + currentRoomCode);
});

shareRoomBtn.addEventListener("click", async () => {
  const shareUrl = window.location.origin + window.location.pathname + "?room=" + currentRoomCode;
  if (navigator.share) {
    try {
      await navigator.share({
        title: "نبض لايف",
        text: "ادخل معي على اللوحة المباشرة برمز: " + currentRoomCode,
        url: shareUrl
      });
    } catch (_) {}
  } else {
    navigator.clipboard?.writeText(shareUrl);
    showToast("تم نسخ رابط الغرفة المباشر");
  }
});

leaveRoomBtn.addEventListener("click", leaveWorkspace);
