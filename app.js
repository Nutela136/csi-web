/* ==========================================================
   APP CSI — chỉ frontend (dữ liệu giả lập, lưu trong trình duyệt).
   Các màn hình (đổi qua hash trên thanh địa chỉ):
     #/                    Trang chủ
     #/events              Tất cả sự kiện
     #/room/<id>           Chi tiết phòng: thiết bị + Train
     #/room/<id>/train     Train
     #/add  hoặc #/add/<roomId>   Thêm thiết bị (QR / nhập tay -> thông tin -> WiFi -> kết nối)
   ========================================================== */

const STORAGE_KEY = "csi-web-rooms";
const EVENTS_KEY = "csi-web-events";
const HOME_KEY = "csi-web-home-name"; // tên nhà do người dùng tự đặt

// Lấy dữ liệu: ưu tiên bản đã lưu, không có thì dùng dữ liệu mẫu trong data.js
let rooms = load(STORAGE_KEY, MOCK_ROOMS);
let events = load(EVENTS_KEY, MOCK_EVENTS);
// Dữ liệu lưu bị sai cấu trúc (sửa tay, bản cũ...) -> vá cho đủ trường, tránh trắng trang
if (!Array.isArray(rooms)) rooms = structuredClone(MOCK_ROOMS);
rooms = rooms.filter((r) => r && r.id && r.name);
for (const r of rooms) if (!Array.isArray(r.esps)) r.esps = [];
if (!Array.isArray(events)) events = [];
/* Thiết bị thêm từ bản cũ (tên "ESP1", chưa có số seri/WiFi): đổi tên và bổ sung cho đồng nhất */
for (const r of rooms) for (const e of r.esps) {
  e.name = e.name.replace(/^ESP\s*(\d+)$/i, "Cảm biến $1");
  e.sn ||= "CS" + Math.random().toString(16).slice(2, 8).toUpperCase();
  e.model ||= "Cảm biến CSI S1";
  e.wifi ||= HUB.wifi;
  // shortcut: % pin giả lập cho thiết bị cũ; khi bộ trung tâm gửi % pin thật thì bỏ dòng này
  e.battery ??= e.reason === "battery" ? 0 : 40 + Math.floor(Math.random() * 60);
}
save(); // lưu lại để số seri không đổi mỗi lần tải trang
function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || structuredClone(fallback); }
  catch { return structuredClone(fallback); }
}
let homeName = (() => { try { return localStorage.getItem(HOME_KEY) || "Nhà của tôi"; } catch { return "Nhà của tôi"; } })();
function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rooms));
    localStorage.setItem(EVENTS_KEY, JSON.stringify(events));
  } catch {}
}
// Ghi 1 sự kiện mới lên đầu danh sách (giữ tối đa 50)
function logEvent(roomId, text) {
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  events.unshift({ time, ts: now.getTime(), room: roomId, text }); // ts = mốc thời gian đầy đủ để hiện ngày
  events = events.slice(0, 50);
  save();
}

// Hiện giờ kèm ngày: "Hôm nay 07:39", "Hôm qua 22:05", hoặc "24/11 07:39"
// (sự kiện mẫu không có ts thì coi như hôm nay)
function when(e) {
  if (!e.ts) return `Hôm nay ${e.time}`;
  const d = new Date(e.ts), day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(d)) / 864e5);
  const p = (n) => String(n).padStart(2, "0");
  const t = `${p(d.getHours())}:${p(d.getMinutes())}`;
  return diff === 0 ? `Hôm nay ${t}` : diff === 1 ? `Hôm qua ${t}` : `${p(d.getDate())}/${p(d.getMonth() + 1)} ${t}`;
}

// Thông báo chia 2 loại: cảm biến/phòng (events) và train (room.trainLog).
// Sự kiện train cũ còn lưu trong events thì ẩn đi để không lặp.
const sensorEvents = () => events.filter((e) => !/train/i.test(e.text));
// Ngày giờ từ mốc thời gian (ms) -> "Hôm nay 07:39"
const whenTs = (ts, fallback = "") => ts ? when({ ts }) : fallback;

const $app = document.getElementById("app");
const $top = document.getElementById("topbar");

// Chống chèn mã HTML khi hiển thị chữ người dùng nhập
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const makeId = (name) =>
  name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + Math.random().toString(36).slice(2, 6);
// Sắp xếp theo tên, hiểu số: "Cảm biến 2" đứng trước "Cảm biến 10"
const byName = (x, y) => x.name.localeCompare(y.name, "vi", { numeric: true });
const onlineCount = (r) => r.esps.filter((e) => e.online).length;
// Pin yếu: thiết bị còn chạy nhưng pin <= BATTERY_LOW (thiết bị hết pin hẳn đã tính là lỗi)
const lowBattery = (e) => e.online && e.battery != null && e.battery <= BATTERY_LOW;
const lowCount = (r) => r.esps.filter(lowBattery).length;
// Biểu tượng cục pin, phần ruột dài theo %
const battIcon = (pct) => svg(`<rect x="2" y="7" width="18" height="10" rx="2"/><path d="M22 11v2"/><rect x="4" y="9" width="${(14 * Math.max(0, Math.min(100, pct)) / 100).toFixed(1)}" height="6" rx="1" fill="currentColor" stroke="none"/>`, 18);
const roomName = (id) => rooms.find((r) => r.id === id)?.name || "Phòng đã xoá";
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/* ---------- Biểu tượng (SVG vẽ tay) ---------- */
const svg = (d, s = 22) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  chev: svg('<path d="M9 5l7 7-7 7"/>', 20),
  bell: svg('<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
  pencil: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>', 20),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', 20),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  home: svg('<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'),
  x: svg('<path d="M6 6l12 12M18 6L6 18"/>', 18),
  wifi: svg('<path d="M2 9a15 15 0 0 1 20 0M5 13a10 10 0 0 1 14 0M8.5 16.5a5 5 0 0 1 7 0"/><circle cx="12" cy="20" r="1" fill="currentColor"/>', 16),
  sensor: svg('<rect x="6" y="3" width="12" height="18" rx="3"/><path d="M9 8a4 4 0 0 1 6 0M10.5 10.5a1.8 1.8 0 0 1 3 0"/><circle cx="12" cy="16" r="1.2" fill="currentColor"/>', 24),
  devices: svg('<rect x="3" y="4" width="7" height="16" rx="2"/><rect x="14" y="4" width="7" height="16" rx="2"/>'),
  train: svg('<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/><circle cx="12" cy="12" r="3"/>'),
  qr: svg('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v.01M14 21h3M20 18v3"/>', 28),
  keyboard: svg('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>', 28),
};

/* Đường sóng CSI: có người = sóng gợn chạy, không người = đường phẳng */
function wave(on, w = 72, h = 28, step = 20) {
  const mid = h / 2, amp = on ? h * 0.36 : 0;
  let d = `M0 ${mid}`;
  for (let x = 0; x < w + 2 * step; x += step) d += ` Q${x + step / 4} ${mid - amp} ${x + step / 2} ${mid} T${x + step} ${mid}`;
  return `<svg class="wave ${on ? "on" : ""}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`;
}

/* Thanh trên cùng: kiểu "trang chủ" (logo + chuông + nút +) hoặc kiểu "trang con" (nút quay lại + tiêu đề) */
function topHome() {
  $top.innerHTML = `
    <span class="home-badge">${I.home}</span>
    <h1><button class="home-name" id="t-name" aria-label="Đổi tên nhà">${esc(homeName)} ${I.pencil}</button></h1>
    <button class="icon-btn" id="t-bell" aria-label="Sự kiện">${I.bell}${events.length ? '<span class="pip"></span>' : ""}</button>
    <button class="icon-btn" id="t-plus" aria-label="Thêm thiết bị hoặc phòng">${I.plus}</button>`;
  document.getElementById("t-name").onclick = () =>
    ask("Đổi tên nhà", "Tên nhà", (name) => {
      homeName = name;
      try { localStorage.setItem(HOME_KEY, name); } catch {}
      topHome();
    }, homeName, "Lưu");
  document.getElementById("t-bell").onclick = () => go("#/events");
  document.getElementById("t-plus").onclick = openMenu;
}
function topSub(title, backTo = "#/", actions = "", editable = false) {
  const t = editable ? `<button class="home-name" id="rename-room" aria-label="Đổi tên phòng">${esc(title)} ${I.pencil}</button>` : esc(title);
  $top.innerHTML = `<button class="icon-btn" id="t-back" aria-label="Quay lại">${I.back}</button><h1>${t}</h1>${actions}`;
  document.getElementById("t-back").onclick = () => go(backTo);
}
const go = (hash) => { location.hash = hash; };

/* ---------- Bộ định tuyến ---------- */
function router() {
  stopCamera();
  const [, page, id, sub] = location.hash.split("/");
  const room = rooms.find((r) => r.id === id);
  if (page === "room" && room) sub === "train" ? renderTrain(room) : renderRoom(room);
  else if (page === "events") renderEvents(id === "train" ? "train" : "sensor");
  else if (page === "add") renderAdd(id);
  else renderHome();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", router);

/* ---------- Trang chủ ---------- */
function renderHome() {
  topHome();
  const busy = rooms.filter((r) => r.occupied).length;
  const total = rooms.reduce((n, r) => n + r.esps.length, 0);
  const on = rooms.reduce((n, r) => n + onlineCount(r), 0);
  const last = sensorEvents()[0];
  const issues = rooms.reduce((n, r) => n + r.esps.length - onlineCount(r), 0);
  const low = rooms.reduce((n, r) => n + lowCount(r), 0);
  $app.innerHTML = `
    <section class="status-hero">
      <p class="sh-big ${busy ? "on" : ""}">${busy ? `${busy} phòng đang có người` : "Không có ai trong nhà"}</p>
      <p class="sh-sub">${rooms.length} phòng, ${on}/${total} thiết bị hoạt động${issues ? `, <span class="warn">${issues} thiết bị cần xử lý</span>` : ""}${low ? `, <span class="warn">${low} thiết bị pin yếu</span>` : ""}</p>
    </section>

    ${last ? `<button class="event-row" id="ev-all">
      <span class="er-icon">${I.bell}</span>
      <span class="er-text"><b class="${/có người/i.test(last.text) ? "hot" : ""}">${esc(last.text)}</b><small>${esc(roomName(last.room))}, ${esc(when(last).toLowerCase())}</small></span>
      <span class="er-more">Tất cả ${I.chev}</span>
    </button>` : ""}

    <div class="room-grid">${rooms.map(roomCard).join("")}</div>
    <button class="add" id="add-room">${I.plus} Thêm phòng</button>
  `;
  document.getElementById("ev-all")?.addEventListener("click", () => go("#/events"));
  document.getElementById("add-room").onclick = addRoom;
  $app.querySelectorAll("[data-go]").forEach((b) => b.onclick = () => go(b.dataset.go));
}

function eventList(list) {
  if (!list.length) return `<p class="step-sub" style="padding:0 20px 16px">Chưa có sự kiện nào.</p>`;
  return `<ul class="events">${list.map((e) => `
    <li><time>${esc(when(e))}</time>
      <span class="ev-text"><span class="${/có người/i.test(e.text) ? "hot" : ""}">${esc(e.text)}</span><br><span class="ev-room">${esc(roomName(e.room))}</span></span></li>`).join("")}</ul>`;
}

// Thẻ phòng lớn: tên + trạng thái nổi bật, chip thiết bị (báo lỗi nếu có), 2 nút thao tác
function roomCard(r) {
  const last = sensorEvents().find((e) => e.room === r.id);
  const bad = r.esps.length - onlineCount(r);
  const empty = !r.esps.length;
  return `
  <article class="room-card">
    <button class="screen ${r.occupied ? "on" : ""}" data-go="#/room/${r.id}" aria-label="Mở ${esc(r.name)}">
      ${wave(r.occupied && !empty, 320, 70, 40)}
      <span class="s-head">
        <span class="s-name">${esc(r.name)}</span>
        <span class="pill ${empty ? "" : r.occupied ? "on" : ""}">${empty ? "Chưa theo dõi" : r.occupied ? "Có người" : "Trống"}</span>
      </span>
      <span class="s-icons">
        ${empty ? "" : `<span class="chip">${I.wifi} ${r.esps.length} thiết bị</span>`}
        ${bad ? `<span class="chip warn">${bad} lỗi</span>` : ""}
        ${lowCount(r) ? `<span class="chip warn">${battIcon(BATTERY_LOW)} ${lowCount(r)} pin yếu</span>` : ""}
        ${r.training ? `<span class="chip">Đang train</span>` : ""}
      </span>
      ${empty ? `<span class="s-empty">Thêm thiết bị để bắt đầu theo dõi phòng này</span>`
        : last ? `<span class="s-time">Cập nhật ${esc(when(last).toLowerCase())}</span>` : ""}
    </button>
    <div class="actions two">
      <button data-go="#/add/${r.id}">${I.plus}Thêm thiết bị</button>
      <button data-go="#/room/${r.id}/train" ${empty ? "disabled" : ""}>${I.train}Train</button>
    </div>
  </article>`;
}

/* ---------- Tất cả sự kiện ---------- */
function renderEvents(tab) {
  topSub("Thông báo");
  const runs = rooms.flatMap((r) => (r.trainLog || []).map((t) => ({ ...t, room: r.id })))
    .sort((x, y) => (y.endTs || 0) - (x.endTs || 0));
  $app.innerHTML = `
    <div class="tabs" role="tablist">
      <button role="tab" aria-selected="${tab === "sensor"}" data-go="#/events">Cảm biến</button>
      <button role="tab" aria-selected="${tab === "train"}" data-go="#/events/train">Train</button>
    </div>
    ${tab === "sensor"
      ? `<section class="panel"><div style="padding-top:8px">${eventList(sensorEvents())}</div></section>`
      : trainStack(runs, true)}`;
  $app.querySelectorAll("[data-go]").forEach((b) => b.onclick = () => go(b.dataset.go));
}

/* Lịch sử train dạng xếp lớp: dòng cha = kết quả, bấm vào mở các mốc thời gian bên trong.
   showRoom = true khi gộp nhiều phòng (trang Thông báo) */
function trainStack(runs, showRoom = false) {
  if (!runs.length) return `<div class="empty-note">Chưa train lần nào.</div>`;
  return `<div class="stack">${runs.map((t, i) => `
    <details class="run ${t.ok ? "ok" : "bad"}" ${i === 0 ? "open" : ""}>
      <summary>
        <span class="run-mark">${t.ok ? "✓" : "!"}</span>
        <span class="run-title"><b>${t.ok ? "Train thành công" : "Train không thành công"}</b>
          <small>${showRoom ? `${esc(roomName(t.room))}, ` : ""}${esc(whenTs(t.endTs, t.end))}</small></span>
        ${I.chev}
      </summary>
      <ol class="timeline">
        <li><span>Bắt đầu</span><time>${esc(whenTs(t.startTs, t.start))}</time></li>
        ${t.ok
          ? `<li><span>Dừng lấy dữ liệu</span><time>${esc(whenTs(t.endTs, t.end))}</time></li>
             <li class="done"><span>Xong, ${esc(t.note)}</span><time>${esc(whenTs(t.endTs, t.end))}</time></li>`
          : `<li class="fail"><span>Dừng giữa chừng: ${esc(t.note)}</span><time>${esc(whenTs(t.endTs, t.end))}</time></li>`}
      </ol>
    </details>`).join("")}</div>`;
}

/* ---------- Chi tiết phòng ---------- */
function renderRoom(room) {
  topSub(room.name, "#/", `<button class="icon-btn danger" id="delete-room" aria-label="Xoá phòng">${I.trash}</button>`, true);
  $app.innerHTML = `
    <article class="room-card">
      <div class="screen ${room.occupied ? "on" : ""}">
        ${wave(room.occupied && room.esps.length > 0, 320, 70, 40)}
        <span class="s-head"><span class="s-big">${!room.esps.length ? "Chưa theo dõi" : room.occupied ? "Có người" : "Không có người"}</span></span>
        <span class="s-time">${room.esps.length ? `${onlineCount(room)}/${room.esps.length} thiết bị đang đo` : "Chưa có thiết bị"}</span>
      </div>
    </article>
    ${room.esps.length - onlineCount(room) ? `<p class="banner">${room.esps.length - onlineCount(room)} thiết bị cần xử lý, xem bên dưới.</p>` : ""}
    ${lowCount(room) ? `<p class="banner">${lowCount(room)} thiết bị pin yếu. Pin yếu làm kết quả đo kém chính xác, nên sạc sớm.</p>` : ""}

    <h2 class="group-title">Thiết bị trong phòng</h2>
    ${room.esps.length ? `<ul class="list">${[...room.esps].sort(byName).map((e) => `
      <li class="dev">
        <span class="dev-icon ${e.online ? "on" : ""}">${I.sensor}<span class="dot"></span></span>
        <div class="info">
          <div class="name">${esc(e.name)}</div>
          <div class="status ${e.online ? "on" : e.reason === "battery" ? "bad" : ""}">${e.online ? "Đang hoạt động" : e.reason === "battery" ? "Hết pin, cần sạc hoặc thay pin" : "Mất kết nối"}</div>
          ${e.battery != null ? `<div class="batt ${lowBattery(e) ? "low" : ""}">${battIcon(e.battery)} Pin ${e.battery}%${lowBattery(e) ? ", nên sạc sớm" : ""}</div>` : ""}
          <div class="meta">SN ${esc(e.sn)}, WiFi ${esc(e.wifi)}</div>
          ${!e.online && e.reason !== "battery" ? `<button class="btn-reconnect" data-id="${e.id}">Kết nối lại</button>` : ""}
          <div class="dev-acts">
            <button class="btn-text" data-ren="${e.id}">Đổi tên</button>
            ${rooms.length > 1 ? `<button class="btn-text" data-mv="${e.id}">Chuyển phòng</button>` : ""}
          </div>
        </div>
        <button class="del" data-id="${e.id}" aria-label="Xoá ${esc(e.name)}">${I.x}</button>
      </li>`).join("")}</ul>`
      : `<div class="empty-note">Phòng này chưa có thiết bị. Thêm thiết bị để bắt đầu theo dõi.</div>`}
    <button class="add" id="add-dev">${I.plus} Thêm thiết bị</button>

    <div class="dock"><button class="solid" id="go-train">${room.training ? "Xem tiến độ train" : "Train"}</button></div>
  `;
  document.getElementById("go-train").onclick = () => go(`#/room/${room.id}/train`);
  document.getElementById("rename-room").onclick = () =>
    ask("Đổi tên phòng", "Tên mới", (name) => {
      logEvent(room.id, `Đổi tên "${room.name}" thành "${name}"`);
      room.name = name; save(); renderRoom(room);
    }, room.name, "Lưu");
  document.getElementById("delete-room").onclick = () =>
    confirmBox(`Xoá ${room.name}?`, room.esps.length ? `${room.esps.length} thiết bị trong phòng và lịch sử train cũng bị xoá theo.` : "Phòng sẽ bị xoá khỏi danh sách.", "Xoá phòng", () => {
      clearInterval(trainTimers[room.id]);
      rooms = rooms.filter((r) => r !== room);
      logEvent(room.id, `Đã xoá phòng ${room.name}`);
      go("#/");
    });
  document.getElementById("add-dev").onclick = () => go(`#/add/${room.id}`);
  $app.querySelectorAll(".btn-reconnect").forEach((b) => b.onclick = () => {
    b.disabled = true;
    b.textContent = "Đang kết nối...";
    // shortcut: giả lập luôn kết nối thành công sau 1.5s; có backend thì gọi API reconnect thật ở đây
    setTimeout(() => {
      const dev = room.esps.find((e) => e.id === b.dataset.id);
      if (dev) { dev.online = true; delete dev.reason; logEvent(room.id, `${dev.name} đã kết nối lại`); }
      if (location.hash === `#/room/${room.id}`) renderRoom(room);
    }, 1500);
  });
  $app.querySelectorAll("[data-ren]").forEach((b) => b.onclick = () => {
    const dev = room.esps.find((e) => e.id === b.dataset.ren);
    if (dev) ask("Đổi tên thiết bị", "Tên mới", (name) => {
      logEvent(room.id, `Đổi tên thiết bị "${dev.name}" thành "${name}"`);
      dev.name = name; renderRoom(room);
    }, dev.name, "Lưu");
  });
  $app.querySelectorAll("[data-mv]").forEach((b) => b.onclick = () => {
    const dev = room.esps.find((e) => e.id === b.dataset.mv);
    if (dev) pickRoom(`Chuyển "${dev.name}" sang`, rooms.filter((r) => r !== room), (to) => {
      room.esps = room.esps.filter((e) => e !== dev);
      to.esps.push(dev);
      logEvent(to.id, `${dev.name} được chuyển từ ${room.name} sang ${to.name}`);
      renderRoom(room);
    });
  });
  $app.querySelectorAll(".del").forEach((b) => b.onclick = () => {
    const dev = room.esps.find((e) => e.id === b.dataset.id);
    if (!dev) return;
    confirmBox(`Xoá "${dev.name}"?`, `Thiết bị sẽ bị gỡ khỏi ${room.name}. Muốn dùng lại phải thêm lại từ đầu.`, "Xoá thiết bị", () => {
      room.esps = room.esps.filter((e) => e !== dev);
      logEvent(room.id, `Đã gỡ ${dev.name}`);
      renderRoom(room);
    });
  });
}

/* ==========================================================
   THÊM THIẾT BỊ — 4 bước:
   1. Chọn cách: quét QR trên thiết bị / nhập mã thủ công
   2. Thông tin thiết bị: model, số seri, đặt tên, chọn phòng
   3. WiFi: thiết bị phải vào CHUNG mạng với bộ trung tâm (Raspberry Pi)
   4. Kết nối: gửi WiFi -> thiết bị lên mạng -> tìm bộ trung tâm -> thử gửi/nhận dữ liệu
   ========================================================== */
let draft = null;      // thiết bị đang thêm dở
let camStream = null;  // camera đang mở để quét QR

function renderAdd(roomId) {
  const fromRoom = rooms.some((r) => r.id === roomId);
  draft = { roomId: fromRoom ? roomId : rooms[0]?.id, fromRoom, wifi: HUB.wifi };
  if (!rooms.length) { topSub("Thêm thiết bị"); $app.innerHTML = `<div class="empty-note">Tạo một phòng trước rồi mới thêm thiết bị nha.</div><button class="add" id="ar">${I.plus} Thêm phòng</button>`; document.getElementById("ar").onclick = addRoom; return; }
  stepMethod();
}
const stepBar = (n) => `<div class="steps" aria-label="Bước ${n}/3">${[1, 2, 3].map((i) => `<i class="${i <= n ? "done" : ""}"></i>`).join("")}</div>`;
const backTo = () => draft.roomId ? `#/room/${draft.roomId}` : "#/";

// Bước 1: chọn cách thêm
function stepMethod() {
  topSub("Thêm thiết bị", backTo());
  $app.innerHTML = `
    ${stepBar(1)}
    <h2 class="step-title">Bạn muốn thêm bằng cách nào?</h2>
    <p class="step-sub">Mã QR và số seri (SN) in trên nhãn dưới đáy thiết bị.</p>
    <button class="method" id="m-qr"><span class="m-icon">${I.qr}</span><span><b>Quét mã QR</b><small>Dùng camera điện thoại quét mã trên thiết bị</small></span></button>
    <button class="method" id="m-manual"><span class="m-icon">${I.keyboard}</span><span><b>Nhập mã thủ công</b><small>Gõ số seri in trên nhãn thiết bị</small></span></button>
  `;
  document.getElementById("m-qr").onclick = stepScan;
  document.getElementById("m-manual").onclick = () => stepManual();
}

// Bước 1a: quét QR bằng camera.
// Chrome Android có sẵn BarcodeDetector; trình duyệt khác (iPhone, máy tính) dùng thư viện jsQR tải khi cần.
// Lưu ý: camera chỉ mở được trên https (GitHub Pages ok) hoặc localhost.
let jsQRLoad = null;
function loadJsQR() {
  return jsQRLoad ||= new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js";
    s.onload = () => ok(window.jsQR); s.onerror = () => { jsQRLoad = null; fail(); };
    document.head.append(s);
  });
}
async function makeDetector(video) {
  if ("BarcodeDetector" in window) {
    const d = new BarcodeDetector({ formats: ["qr_code"] });
    return async () => (await d.detect(video).catch(() => []))[0]?.rawValue;
  }
  const jsQR = await loadJsQR();
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
  return async () => {
    if (!video.videoWidth) return null;
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    ctx.drawImage(video, 0, 0);
    return jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data;
  };
}
async function stepScan() {
  topSub("Quét mã QR", backTo());
  $app.innerHTML = `
    ${stepBar(1)}
    <h2 class="step-title">Đưa mã QR vào khung</h2>
    <div class="scanner"><video id="cam" playsinline muted></video><div class="frame"></div><div class="laser"></div><div class="msg" id="cam-msg" hidden></div></div>
    <button class="linkish" id="to-manual">Không quét được? Nhập mã thủ công</button>
  `;
  document.getElementById("to-manual").onclick = () => { stopCamera(); stepManual(); };
  // Báo lỗi ngắn ở đáy khung, khung xanh + vạch quét vẫn chạy
  const msg = (t) => { const m = document.getElementById("cam-msg"); if (m) { m.hidden = false; m.textContent = t; } };
  if (!navigator.mediaDevices?.getUserMedia) return msg("Trình duyệt chưa hỗ trợ camera");
  const video = document.getElementById("cam");
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    if (!document.getElementById("cam")) return stopCamera(); // đã rời màn hình
    video.srcObject = camStream; await video.play();
  } catch { return msg("Chưa mở được camera"); }
  let detect;
  try { detect = await makeDetector(video); } catch { stopCamera(); return msg("Không tải được bộ quét QR"); }
  while (camStream) {
    const raw = await detect();
    if (raw) {
      const info = parseCode(raw);
      stopCamera();
      if (info) return stepInfo(info);
      return stepManual("Mã QR này không phải của thiết bị CSI.");
    }
    await sleep(250);
  }
}
function stopCamera() { camStream?.getTracks().forEach((t) => t.stop()); camStream = null; }

// Đọc nội dung mã QR / mã nhập tay -> { sn, model } hoặc null nếu sai
function parseCode(raw) {
  const text = String(raw).trim();
  const sn = (text.match(/SN=([A-Za-z0-9]+)/)?.[1] || text).toUpperCase().replace(/[\s-]/g, "");
  if (!/^CS[A-Z0-9]{4,}$/.test(sn)) return null;
  const model = text.match(/MODEL=([^|]+)/)?.[1]?.trim() || "Cảm biến CSI S1";
  return { sn, model };
}

// Bước 1b: nhập số seri
function stepManual(error = "") {
  topSub("Nhập mã thủ công", backTo());
  $app.innerHTML = `
    ${stepBar(1)}
    <h2 class="step-title">Nhập số seri thiết bị</h2>
    <form class="form" id="f-sn" novalidate>
      <div class="field">
        <label for="sn">Số seri (SN)</label>
        <input id="sn" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="next" placeholder="Ví dụ: CS7F21B9">
        <span class="hint">Bắt đầu bằng CS, in trên nhãn dưới đáy thiết bị.</span>
        <span class="err" id="sn-err" role="alert">${esc(error)}</span>
      </div>
      <button class="solid">Tiếp tục</button>
    </form>
  `;
  const input = document.getElementById("sn");
  input.focus();
  document.getElementById("f-sn").onsubmit = (ev) => {
    ev.preventDefault();
    const info = parseCode(input.value);
    if (!info) { document.getElementById("sn-err").textContent = "Số seri không đúng. Kiểm tra lại mã trên nhãn (bắt đầu bằng CS)."; return; }
    stepInfo(info);
  };
}

// Bước 2: thông tin thiết bị + đặt tên + chọn phòng
async function stepInfo(info) {
  const owner = rooms.find((r) => r.esps.some((e) => e.sn === info.sn));
  if (owner) return stepManual(`Thiết bị ${info.sn} đã có trong ${owner.name}.`);
  Object.assign(draft, info);
  // Tên gợi ý: số nhỏ nhất chưa dùng trong phòng (xoá "Cảm biến 2" thì lần sau gợi ý lại "Cảm biến 2")
  const used = new Set((rooms.find((r) => r.id === draft.roomId)?.esps || []).map((e) => e.name));
  let n = 1; while (used.has(`Cảm biến ${n}`)) n++;
  draft.name ||= `Cảm biến ${n}`;
  stepSetup();
}

// Bước 2 (1 màn): thông tin thiết bị + tên + mật khẩu WiFi của bộ trung tâm
// Vào từ 1 phòng thì không hỏi phòng; WiFi mặc định là mạng của bộ trung tâm, chỉ cần nhập mật khẩu
function stepSetup(error = "", showSsid = draft.wifi !== HUB.wifi) {
  topSub("Thêm thiết bị", backTo());
  $app.innerHTML = `
    ${stepBar(2)}
    <div class="found">
      <span class="dev-icon">${I.sensor}</span>
      <dl><dt>Loại</dt><dd>${esc(draft.model)}</dd><dt>Số seri</dt><dd>${esc(draft.sn)}</dd></dl>
    </div>
    <form class="form" id="f-setup" novalidate>
      <div class="field">
        <label for="dname">Tên thiết bị</label>
        <input id="dname" autocomplete="off" enterkeyhint="next" value="${esc(draft.name)}">
        <span class="err" id="name-err" role="alert"></span>
      </div>
      ${draft.fromRoom ? "" : `<div class="field">
        <label for="droom">Đặt ở phòng</label>
        <select id="droom">${rooms.map((r) => `<option value="${r.id}" ${r.id === draft.roomId ? "selected" : ""}>${esc(r.name)}</option>`).join("")}</select>
      </div>`}
      <div class="field">
        <label for="pass">${showSsid ? "Mật khẩu WiFi" : `Mật khẩu WiFi "${esc(draft.wifi)}"`}</label>
        <div class="pass-wrap"><input id="pass" type="password" autocomplete="off" enterkeyhint="go" autofocus><button type="button" id="peek">Hiện</button></div>
        <span class="hint">Thiết bị sẽ vào chung WiFi với ${esc(HUB.name)} để gửi và nhận dữ liệu (chỉ WiFi 2.4 GHz).</span>
        <span class="err" id="wifi-err" role="alert">${esc(error)}</span>
      </div>
      ${showSsid ? `<div class="field">
        <label for="ssid">Tên WiFi</label>
        <input id="ssid" autocomplete="off" value="${esc(draft.wifi)}">
        <span class="hint">Bộ trung tâm đang dùng mạng "${esc(HUB.wifi)}".</span>
      </div>` : `<button type="button" class="linkish" id="other-net">Dùng mạng WiFi khác</button>`}
      <button class="solid">Kết nối</button>
    </form>
  `;
  const pass = document.getElementById("pass");
  const keep = () => { // giữ lại những gì đã nhập khi vẽ lại màn
    draft.name = document.getElementById("dname").value;
    const room = document.getElementById("droom"); if (room) draft.roomId = room.value;
  };
  document.getElementById("other-net")?.addEventListener("click", () => { keep(); stepSetup("", true); });
  document.getElementById("peek").onclick = (ev) => {
    pass.type = pass.type === "password" ? "text" : "password";
    ev.target.textContent = pass.type === "password" ? "Hiện" : "Ẩn";
  };
  document.getElementById("f-setup").onsubmit = (ev) => {
    ev.preventDefault();
    keep();
    const nameErr = document.getElementById("name-err"), err = document.getElementById("wifi-err");
    nameErr.textContent = err.textContent = "";
    draft.name = draft.name.trim();
    if (!draft.name) return nameErr.textContent = "Đặt tên cho thiết bị nha.";
    const ssid = document.getElementById("ssid")?.value.trim() ?? draft.wifi;
    if (!ssid) return err.textContent = "Nhập tên WiFi.";
    if (pass.value.length < 8) return err.textContent = "Mật khẩu WiFi phải có ít nhất 8 ký tự.";
    draft.wifi = ssid;
    stepConnect(pass.value);
  };
}
const stepWifi = () => stepSetup("", true); // nút "Đổi WiFi" khi kết nối lỗi

// Bước 4: tiến trình kết nối (giả lập từng bước; có backend thì thay mỗi sleep bằng lệnh gọi thật)
async function stepConnect(password) {
  topSub("Đang kết nối", backTo());
  const steps = [
    "Gửi thông tin WiFi tới thiết bị",
    `Thiết bị vào mạng "${draft.wifi}"`,
    `Tìm ${HUB.name} (${HUB.ip})`,
    "Thử gửi và nhận dữ liệu",
  ];
  $app.innerHTML = `
    ${stepBar(3)}
    <h2 class="step-title">Đang kết nối thiết bị</h2>
    <p class="step-sub">Để thiết bị gần bộ phát WiFi và đừng tắt trang này.</p>
    <ol class="progress-list">${steps.map((s, i) => `<li id="ps${i}"><span class="mark">${i + 1}</span>${esc(s)}</li>`).join("")}</ol>
    <div id="cx-result"></div>
  `;
  const here = location.hash;
  for (let i = 0; i < steps.length; i++) {
    const li = document.getElementById(`ps${i}`);
    if (!li) return; // người dùng đã rời trang
    li.className = "doing";
    await sleep(1100);
    if (location.hash !== here) return;
    // shortcut: giả lập; khác mạng Pi thì bước tìm bộ trung tâm báo lỗi
    if (i === 2 && draft.wifi !== HUB.wifi) {
      li.className = "fail"; li.querySelector(".mark").textContent = "!";
      document.getElementById("cx-result").innerHTML = `
        <div class="result"><p><b style="color:var(--danger)">Không tìm thấy bộ trung tâm.</b><br>Thiết bị đang ở mạng "${esc(draft.wifi)}" còn bộ trung tâm ở mạng "${esc(HUB.wifi)}". Chọn đúng mạng rồi thử lại.</p>
        <button class="solid wide" id="retry">Đổi WiFi</button></div>`;
      document.getElementById("retry").onclick = () => stepWifi();
      return;
    }
    li.className = "done"; li.querySelector(".mark").textContent = "✓";
  }
  const room = rooms.find((r) => r.id === draft.roomId);
  room.esps.push({ id: makeId(draft.name), name: draft.name, sn: draft.sn, model: draft.model, wifi: draft.wifi, online: true, battery: 100 }); // shortcut: % pin giả lập, có backend thì lấy từ thiết bị
  logEvent(room.id, `Đã thêm ${draft.name}`);
  document.getElementById("cx-result").innerHTML = `
    <div class="result"><span class="big-check">✓</span><h2 class="step-title">Thêm thành công</h2>
    <p>${esc(draft.name)} đã ở ${esc(room.name)} và đang gửi dữ liệu về bộ trung tâm.</p>
    <button class="solid wide" id="done">Xem phòng</button></div>`;
  document.getElementById("done").onclick = () => go(`#/room/${room.id}`);
}

/* ---------- Train ----------
   - Chưa chạy: chỉ có nút "Bắt đầu train" + khung "Lịch sử train" bên dưới
   - Đang chạy: hiện vòng tiến độ, ẩn nút bắt đầu (tránh bấm chồng lên lần đang chạy)
   - Xong: báo Thành công / Không thành công và ghi vào lịch sử
   Lịch sử lưu ở room.trainLog: { start, end, startTs, endTs, ok, note } */
const stamp = () => {
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())} ${p(d.getDate())}/${p(d.getMonth() + 1)}`;
};
const trainTimers = {}; // mỗi phòng 1 bộ đếm, chạy tiếp cả khi rời màn hình

/* Thu dữ liệu trước khi train: mỗi trạng thái thu 1 lần, đủ hết mới được train.
   Muốn thêm trạng thái (vd "Có người đi lại") thì thêm vào mảng này. */
const STATES = ["Không có người", "Có người"];
const MIN_SEC = 120; // người dùng phải giữ yên trạng thái ít nhất 2 phút

function startCollect(room, state, sec) {
  room.collecting = { state, sec, startTs: Date.now() };
  save(); tickCollect(room);
}
// Giả lập: chỉ đếm ngược. Sau này thay bằng lệnh cho Pi ghi CSI kèm nhãn trạng thái.
function tickCollect(room) {
  clearInterval(trainTimers[room.id]);
  trainTimers[room.id] = setInterval(() => {
    const c = room.collecting;
    if (!c) return clearInterval(trainTimers[room.id]);
    if (Date.now() - c.startTs >= c.sec * 1000) {
      clearInterval(trainTimers[room.id]);
      (room.samples ||= {})[c.state] = { sec: c.sec, at: stamp() };
      room.collecting = null; save();
    }
    if (location.hash === `#/room/${room.id}/train`) renderTrain(room);
  }, 1000);
}
function stopCollect(room) {
  clearInterval(trainTimers[room.id]);
  room.collecting = null; save();
}

function startTrain(room) {
  room.training = true; room.progress = 0; room.lastResult = null;
  room.trainStart = stamp(); room.trainStartTs = Date.now();
  room.trainData = room.samples; room.samples = {}; // dữ liệu đã đẩy lên train, lần sau thu mới
  tickTrain(room);
}
// Giả lập: mỗi giây +5%. Sau này thay bằng gọi API train thật trên Pi.
function tickTrain(room) {
  clearInterval(trainTimers[room.id]);
  trainTimers[room.id] = setInterval(() => {
    room.progress = Math.min(100, (room.progress || 0) + 5);
    // shortcut: giả lập thất bại khi giữa chừng không còn thiết bị nào hoạt động
    const ok = onlineCount(room) > 0;
    if (room.progress >= 100 || !ok) finishTrain(room, ok);
    save();
    if (location.hash === `#/room/${room.id}/train`) renderTrain(room);
  }, 1000);
}
function finishTrain(room, ok) {
  clearInterval(trainTimers[room.id]);
  room.training = false;
  const note = ok ? `${onlineCount(room)} thiết bị, dữ liệu: ${Object.keys(room.trainData || {}).join(", ") || "không rõ"}` : "Không có thiết bị nào hoạt động";
  room.lastResult = { ok, note };
  (room.trainLog ||= []).unshift({ start: room.trainStart, end: stamp(), startTs: room.trainStartTs, endTs: Date.now(), ok, note });
  save();
}

const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

function renderTrain(room) {
  topSub(`Train ${room.name}`, `#/room/${room.id}`);
  const on = room.training, progress = room.progress || 0, res = room.lastResult, col = room.collecting;
  const C = 2 * Math.PI * 80;
  const hasDevice = onlineCount(room) > 0;
  const samples = room.samples || {};
  const done = STATES.filter((st) => samples[st]).length;
  const canTrain = hasDevice && done === STATES.length;
  const log = room.trainLog || [];
  const ring = (pct, label) => `<div class="ring">
        <svg viewBox="0 0 180 180" aria-hidden="true"><circle class="track" cx="90" cy="90" r="80"/><circle class="bar" cx="90" cy="90" r="80" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct / 100)}"/></svg>
        <div class="pct">${label}</div>
      </div>`;
  let main;
  if (on) {
    main = `<section class="train">
      ${ring(progress, progress + "%")}
      <p class="big on">Đang train</p>
      <p class="sub">${onlineCount(room)} thiết bị. Bắt đầu lúc ${esc(room.trainStart)}.</p>
    </section>`;
  } else if (col) {
    const left = Math.max(0, col.sec - Math.floor((Date.now() - col.startTs) / 1000));
    main = `<section class="train">
      ${ring(100 * (1 - left / col.sec), mmss(left))}
      <p class="big on">Đang thu: ${esc(col.state)}</p>
      <div class="guide" role="note">
        <strong>Giữ yên trạng thái "${esc(col.state)}" trong suốt thời gian thu</strong>
        <span>Ít nhất 2 phút. ${col.state === STATES[0] ? "Mọi người ra khỏi phòng, đóng cửa lại." : "Ở trong phòng như bình thường, đừng ra ngoài."} Không di chuyển thiết bị.</span>
      </div>
      <button class="ghost wide" id="stop-col">Dừng thu</button>
    </section>`;
  } else {
    main = `${res ? `<section class="result ${res.ok ? "" : "fail"}">
      <span class="big-check">${res.ok ? "✓" : "!"}</span>
      <h2 class="step-title">${res.ok ? "Train thành công" : "Train không thành công"}</h2>
      <p>${esc(res.note)}</p>
    </section>` : ""}
    <section class="panel collect">
      <div class="collect-head">
        <h2 class="collect-title">Bước 1: Thu dữ liệu</h2>
        <span class="count">${done}/${STATES.length}</span>
      </div>
      <p class="step-sub">Chọn trạng thái của phòng rồi bấm Thu. Trong lúc thu phải giữ yên trạng thái đó ít nhất 2 phút.</p>
      <div class="field">
        <label for="col-sec">Thời gian thu mỗi trạng thái (giây)</label>
        <input id="col-sec" type="number" inputmode="numeric" min="${MIN_SEC}" step="10" value="${room.collectSec || MIN_SEC}">
        <span class="err" id="col-err" role="alert"></span>
      </div>
      <ul class="states">
        ${STATES.map((st, i) => `<li>
          <div><strong>${esc(st)}</strong>
            <small>${samples[st] ? `Đã thu ${mmss(samples[st].sec)}, lúc ${esc(samples[st].at)}` : "Chưa thu"}</small></div>
          <button class="${samples[st] ? "ghost" : "solid"} btn-col" data-i="${i}" ${hasDevice ? "" : "disabled"}>${samples[st] ? "Thu lại" : "Thu dữ liệu"}</button>
        </li>`).join("")}
      </ul>
    </section>
    <h2 class="group-title">Bước 2: Train</h2>
    <button class="solid wide" id="start" ${canTrain ? "" : "disabled"}>Train</button>
    <p class="step-sub">${!hasDevice ? "Cần ít nhất 1 thiết bị đang hoạt động trong phòng." : canTrain ? "Đã đủ dữ liệu, có thể train." : "Thu đủ dữ liệu cho tất cả trạng thái để train."}</p>`;
  }
  $app.innerHTML = `${main}
    <h2 class="group-title">Lịch sử train</h2>
    ${trainStack(log)}
  `;
  document.getElementById("start")?.addEventListener("click", () => { startTrain(room); renderTrain(room); });
  document.getElementById("stop-col")?.addEventListener("click", () => { stopCollect(room); renderTrain(room); });
  $app.querySelectorAll(".btn-col").forEach((b) => b.onclick = () => {
    const input = document.getElementById("col-sec");
    const sec = Math.round(Number(input.value));
    if (!(sec >= MIN_SEC)) { input.value = MIN_SEC; input.focus(); document.getElementById("col-err").textContent = `Ít nhất ${MIN_SEC} giây (2 phút).`; return; }
    room.collectSec = sec;
    startCollect(room, STATES[b.dataset.i], sec); renderTrain(room);
  });
}

/* ---------- Thêm phòng, menu nút + ---------- */
function addRoom() {
  ask("Thêm phòng", "Tên phòng, vd: Phòng bếp", (name) => {
    const r = { id: makeId(name), name, occupied: false, training: false, esps: [] };
    rooms.push(r);
    logEvent(r.id, "Đã tạo phòng");
    router();
  });
}
function openMenu() {
  const m = document.getElementById("menu");
  m.onclose = () => { if (m.returnValue === "device") go("#/add"); if (m.returnValue === "room") addRoom(); };
  m.returnValue = ""; m.showModal();
}
function ask(title, placeholder, onOk, value = "", okText = "Thêm") {
  const dlg = document.getElementById("dlg"), input = document.getElementById("dlg-input");
  document.getElementById("dlg-title").textContent = title;
  dlg.querySelector(".solid").textContent = okText;
  input.placeholder = placeholder; input.value = value;
  dlg.onclose = () => { if (dlg.returnValue === "ok" && input.value.trim()) onOk(input.value.trim()); };
  dlg.showModal(); input.select();
}

/* Hộp chọn phòng (dạng sheet), tạo bằng JS như confirmBox */
function pickRoom(title, list, onPick) {
  let d = document.getElementById("pick");
  if (!d) {
    d = document.createElement("dialog"); d.id = "pick"; d.className = "sheet";
    document.body.append(d);
  }
  d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${list.map((r, i) => `<button value="${i}" class="menu-item"><span><b>${esc(r.name)}</b></span></button>`).join("")}<button value="cancel" class="ghost wide">Đóng</button></form>`;
  d.returnValue = "";
  d.onclose = () => { const r = list[+d.returnValue]; if (d.returnValue !== "cancel" && r) onPick(r); };
  d.showModal();
}

/* Hộp xác nhận theo tông app (thay cho confirm() mặc định của trình duyệt).
   Tạo bằng JS nên không cần sửa index.html. */
function confirmBox(title, text, okText, onOk) {
  let d = document.getElementById("cfm");
  if (!d) {
    d = document.createElement("dialog"); d.id = "cfm";
    d.innerHTML = `<form method="dialog"><h2></h2><p class="cfm-text"></p><div class="row"><button value="cancel" class="ghost">Huỷ</button><button value="ok" class="solid danger"></button></div></form>`;
    document.body.append(d);
  }
  d.querySelector("h2").textContent = title;
  d.querySelector(".cfm-text").textContent = text;
  d.querySelector(".solid").textContent = okText;
  d.returnValue = "";
  d.onclose = () => { if (d.returnValue === "ok") onOk(); };
  d.showModal();
  d.querySelector(".ghost").focus(); // mặc định chọn Huỷ, tránh xoá nhầm khi bấm Enter
}

/* Tự kiểm tra nhỏ cho bộ đọc mã (xem trong Console F12 nếu sai) */
console.assert(parseCode("CSI|SN=cs7f21b9|MODEL=Cảm biến CSI S1")?.sn === "CS7F21B9", "parseCode QR");
console.assert(parseCode("abc") === null, "parseCode sai mã");

// Phòng đang train dở khi tải lại trang -> chạy tiếp
rooms.filter((r) => r.training).forEach(tickTrain);
rooms.filter((r) => r.collecting && !r.training).forEach(tickCollect);
router();
