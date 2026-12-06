/* =========================================================
   Smart Home IoT Dashboard - frontend (vanilla JS)
   Kết nối REST API của backend Flask.
   ========================================================= */

/* ---------------- DATA LAYER ---------------- */
const API_BASE = `${window.location.protocol}//${window.location.hostname}:3000/api`;
const API_POLL_MS = 3000;
const apiFetch = (url, options = {}) => fetch(url, options);

const historyRows = [];
const sensorRows = [];

async function sendDeviceCommand(deviceId, on) {
  const response = await apiFetch(`${API_BASE}/devices/${deviceId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ on }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Không gửi được lệnh");
  await refreshHistory();
}

// Lấy số liệu cảm biến mới nhất qua REST API.
async function fetchLatest() {
  const res = await apiFetch(`${API_BASE}/sensors/latest`);
  if (!res.ok) throw new Error((await res.json()).error || "Không lấy được dữ liệu cảm biến");
  return res.json(); // { temp, hum, light, soil, time }
}

async function refreshSensorRows() {
  const res = await apiFetch(`${API_BASE}/sensors?limit=100`);
  if (!res.ok) throw new Error("Không lấy được lịch sử cảm biến");
  const result = await res.json();
  sensorRows.splice(0, sensorRows.length, ...result.data);
  dataTable.render();
  hydrateChartFromRows(sensorRows);
}

async function refreshHistory() {
  const res = await apiFetch(`${API_BASE}/history?limit=100`);
  if (!res.ok) throw new Error("Không lấy được lịch sử điều khiển");
  const result = await res.json();
  historyRows.splice(0, historyRows.length, ...result.data);
  historyTable.render();
}

/* ---------------- ROUTER ---------------- */
const routes = ["dashboard", "data", "history", "profile"];

function navigate() {
  const hash = location.hash.replace("#/", "") || "dashboard";
  const route = routes.includes(hash) ? hash : "dashboard";
  routes.forEach((r) => document.getElementById(`page-${r}`).classList.toggle("active", r === route));
  document.querySelectorAll(".nav a").forEach((a) => a.classList.toggle("active", a.dataset.route === route));
  if (route === "history") historyTable.render();
  if (route === "data") dataTable.render();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", navigate);

/* ---------------- GENERIC TABLE (lọc + sắp xếp + phân trang) ---------------- */
function createTable({ bodyId, pagerId, headSelector, getRows, filter, renderRow, onRender, defaultSort, sizeEl }) {
  const state = { page: 1, sortKey: defaultSort.key, sortDir: defaultSort.dir };
  const body = document.getElementById(bodyId);
  const pager = document.getElementById(pagerId);
  const heads = document.querySelectorAll(headSelector);

  heads.forEach((th) =>
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      state.sortDir = state.sortKey === key && state.sortDir === "asc" ? "desc" : "asc";
      state.sortKey = key;
      state.page = 1;
      render();
    })
  );

  function render() {
    const all = getRows();
    let rows = all.filter(filter);

    const { sortKey: k, sortDir: dir } = state;
    rows.sort((a, b) => {
      const x = a[k], y = b[k];
      const cmp = typeof x === "number" ? x - y : String(x).localeCompare(String(y), "vi");
      return dir === "asc" ? cmp : -cmp;
    });

    const sizeControl = sizeEl ? document.getElementById(sizeEl) : null;
    const size = sizeControl ? +sizeControl.value : 10;
    const pages = Math.max(1, Math.ceil(rows.length / size));
    state.page = Math.min(state.page, pages);
    const slice = rows.slice((state.page - 1) * size, state.page * size);

    body.innerHTML = slice.length
      ? slice.map(renderRow).join("")
      : `<tr><td class="empty" colspan="5">Không có dữ liệu phù hợp</td></tr>`;

    heads.forEach((th) => {
      th.classList.remove("asc", "desc");
      if (th.dataset.sort === k) th.classList.add(dir);
    });

    renderPager(pages);
    onRender && onRender(rows, all);
  }

  function renderPager(pages) {
    if (pages <= 1) { pager.innerHTML = ""; return; }
    let html = `<button data-p="prev" ${state.page === 1 ? "disabled" : ""}>← Trước</button>`;
    for (let p = 1; p <= pages; p++) {
      html += `<button data-p="${p}" class="${p === state.page ? "active" : ""}">${p}</button>`;
    }
    html += `<button data-p="next" ${state.page === pages ? "disabled" : ""}>Tiếp →</button>`;
    pager.innerHTML = html;
  }

  pager.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    const p = b.dataset.p;
    state.page = p === "prev" ? state.page - 1 : p === "next" ? state.page + 1 : +p;
    render();
  });

  return { render, resetPage: () => (state.page = 1) };
}

const slug = (s) => s.toLowerCase().replace(/\s+/g, "");

/* ---------------- SEARCH TOOLBARS ---------------- */
document.getElementById("data-search").addEventListener("submit", (event) => {
  event.preventDefault();
  appliedDataFilters = {
    query: document.getElementById("d-q").value.trim().toLowerCase(),
    type: document.getElementById("d-type").value,
  };
  dataTable.resetPage();
  dataTable.render();
});
document.getElementById("history-search").addEventListener("submit", (event) => {
  event.preventDefault();
  appliedHistoryFilters = {
    query: document.getElementById("h-q").value.trim().toLowerCase(),
    device: document.getElementById("h-device").value,
    action: document.getElementById("h-action").value,
    status: document.getElementById("h-status").value,
  };
  historyTable.resetPage();
  historyTable.render();
});

let appliedDataFilters = { query: "", type: "" };
let appliedHistoryFilters = { query: "", device: "", action: "", status: "" };

/* ---------------- TRANG DỮ LIỆU ---------------- */
const dataTable = createTable({
  bodyId: "data-body",
  pagerId: "data-pager",
  headSelector: "#page-data thead th",
  sizeEl: "d-size",
  defaultSort: { key: "id", dir: "asc" },
  getRows: () => sensorRows,
  filter: (r) => {
    const { query: q, type } = appliedDataFilters;
    if (type === "time") return !q || r.time.toLowerCase().includes(q);
    if (type) {
      const isSelectedType = r.type === type;
      const valueMatches = !q || `${r.value} ${r.unit}`.toLowerCase().includes(q);
      return isSelectedType && valueMatches;
    }
    const hay = `${r.id} ${r.sensor} ${r.type} ${r.value} ${r.unit} ${r.time}`.toLowerCase();
    return !q || hay.includes(q);
  },
  renderRow: (r) => {
    const color = r.type === "Nhiệt độ" ? "c-orange" : r.type === "Độ ẩm" ? "c-green" : "";
    const lux = r.type === "Ánh sáng" ? 'style="color:#f5a524"' : "";
    return `<tr>
      <td class="id">#${r.id}</td>
      <td><span class="badge b-${slug(r.sensor)}">${r.sensor}</span></td>
      <td>${r.type}</td>
      <td><b class="${color}" ${lux}>${r.value}</b> ${r.unit}</td>
      <td>${r.time}</td>
    </tr>`;
  },
  onRender: (rows, all) => {
    document.getElementById("data-count").textContent = `${rows.length} / ${all.length} bản ghi`;
  },
});

document.getElementById("d-type").addEventListener("change", (event) => {
  const type = event.target.value;
  const labels = { "": "Tìm kiếm chung...", "Nhiệt độ": "Tìm kiếm Nhiệt độ...", "Độ ẩm": "Tìm kiếm Độ ẩm...", "Ánh sáng": "Tìm kiếm Ánh sáng...", "Độ ẩm đất": "Tìm kiếm Độ ẩm đất...", time: "Tìm kiếm Thời gian..." };
  document.getElementById("d-q").placeholder = labels[type] || labels[""];
});

/* ---------------- TRANG LỊCH SỬ ---------------- */
const historyTable = createTable({
  bodyId: "history-body",
  pagerId: "history-pager",
  headSelector: "#page-history thead th",
  sizeEl: "h-size",
  defaultSort: { key: "id", dir: "desc" },
  getRows: () => historyRows,
  filter: (r) => {
    const { query: q, action, device, status } = appliedHistoryFilters;
    const hay = `${r.id} ${r.device} ${r.action} ${r.desc} ${r.status} ${r.time}`.toLowerCase();
    return (!q || hay.includes(q)) && (!action || r.action === action) &&
      (!device || r.device === device) && (!status || r.status === ({ failed: "Thất bại", success: "Thành công", pending: "Đang chờ" })[status]);
  },
  renderRow: (r) => `<tr>
      <td class="id">#${r.id}</td>
      <td><span class="badge b-${slug(r.device)}">${r.device}</span></td>
      <td><span class="badge ${r.action === "BẬT" ? "b-on" : "b-off"}">${r.action}</span></td>
      <td><span class="history-status ${r.status === "Thất bại" ? "failed" : r.status === "Đang chờ" ? "pending" : "success"}">${r.status}</span></td>
      <td>${r.time}</td>
    </tr>`,
  onRender: () => {
    const on = historyRows.filter((r) => r.action === "BẬT").length;
    document.getElementById("h-total").textContent = historyRows.length;
    document.getElementById("h-on").textContent = on;
    document.getElementById("h-off").textContent = historyRows.length - on;
  },
});

["d-size", "h-size"].forEach((id) => {
  document.getElementById(id).addEventListener("change", () => {
    const table = id === "d-size" ? dataTable : historyTable;
    table.resetPage();
    table.render();
  });
});

/* ---------------- DASHBOARD ---------------- */
const devices = [
  { key: "led1", id: 1, name: "LED1", sub: "LED 1", historyName: "LED1", on: false, pending: false },
  { key: "led2", id: 2, name: "LED2", sub: "LED 2", historyName: "LED2", on: false, pending: false },
  { key: "led3", id: 3, name: "LED3", sub: "LED 3", historyName: "LED3", on: false, pending: false },
  { key: "led4", id: 4, name: "LED4", sub: "LED 4", historyName: "LED4", on: false, pending: false },
];

function renderDevices() {
  const wrap = document.getElementById("devices");
  wrap.innerHTML = devices
    .map(
      (d) => `<div class="device ${d.on ? "is-on" : ""}">
        <div><strong>Bóng đèn LED ${d.id}</strong></div>
        <div class="right">
          <span class="state ${d.on ? "on" : ""} ${d.pending ? "pending" : ""}" id="state-${d.key}">${d.pending ? "Đang chờ" : d.on ? "Đang bật" : "Đang tắt"}</span>
          <label class="switch" aria-label="${d.on ? "Tắt" : "Bật"} ${d.name}">
            <input type="checkbox" data-key="${d.key}" ${d.on ? "checked" : ""} ${d.pending || !espOnline ? "disabled" : ""} />
            <span class="slider"></span>
          </label>
        </div>
      </div>`
    )
    .join("");

  wrap.querySelectorAll("input[data-key]").forEach((input) => {
    input.addEventListener("change", async () => {
      const device = devices.find((item) => item.key === input.dataset.key);
      const previous = device.on;
      const desired = input.checked;
      device.pending = true;
      device.requested = desired;
      device.pendingUntil = Date.now() + 10000;
      renderDevices();
      try {
        await sendDeviceCommand(device.id, desired);
        setTimeout(loadDevices, 1000);
      } catch (error) {
        device.pending = false;
        device.on = previous;
        renderDevices();
        if (error.message !== "Đã hủy thao tác.") alert(error.message);
      }
    });
  });
}

// Dashboard charts: live DHT11/LDR values plus simulated soil moisture from the API.
const MAX_POINTS = 15;
const chartLabels = [];
const series = { temp: [], light: [], hum: [], soil: [] };
let environmentChart;
let moistureChart;
let espOnline = false;
const pad = (value) => String(value).padStart(2, "0");

function chartOptions({ sharedPercentAxis = false } = {}) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 180 },
    interaction: { mode: "index", intersect: false },
    plugins: {
      legend: { position: "bottom", labels: { usePointStyle: true, boxWidth: 8, padding: 14, font: { size: 11 } } },
      tooltip: { callbacks: { label: (item) => `${item.dataset.label}: ${item.formattedValue} ${item.dataset.unit}` } },
    },
    scales: {
      x: { ticks: { maxTicksLimit: 8, maxRotation: 0, font: { size: 10 } }, grid: { display: false } },
      y: { position: "left", min: sharedPercentAxis ? 0 : undefined, max: sharedPercentAxis ? 100 : undefined,
        title: { display: true, text: sharedPercentAxis ? "%" : "°C" }, ticks: { maxTicksLimit: 5 }, grid: { color: "#e5e7eb" } },
      ...(sharedPercentAxis ? {} : { yLight: { position: "right", title: { display: true, text: "ADC" },
        ticks: { maxTicksLimit: 5 }, grid: { drawOnChartArea: false } } }),
    },
  };
}

function makeDataset(label, key, color, unit, axis = "y") {
  return { label, unit, data: series[key], yAxisID: axis, borderColor: color, backgroundColor: `${color}18`,
    borderWidth: 2, tension: 0.32, pointRadius: 2, pointHoverRadius: 4, fill: false, spanGaps: false };
}

function fitAxis(axis, values) {
  const finite = values.filter(Number.isFinite);
  if (!finite.length) return;
  const low = Math.min(...finite);
  const high = Math.max(...finite);
  const padding = Math.max((high - low) * 0.12, high === low ? Math.max(Math.abs(high) * 0.04, 1) : 0.5);
  axis.min = low - padding;
  axis.max = high + padding;
}

function updateChartScales() {
  if (!environmentChart || !moistureChart) return;
  fitAxis(environmentChart.options.scales.y, series.temp);
  fitAxis(environmentChart.options.scales.yLight, series.light);
  environmentChart.update("none");
  moistureChart.update("none");
}

function initChart() {
  environmentChart = new Chart(document.getElementById("chart-environment"), {
    type: "line", data: { labels: chartLabels, datasets: [
      makeDataset("Nhiệt độ (DHT11)", "temp", "#2563eb", "°C"),
      makeDataset("Ánh sáng (LDR)", "light", "#f97316", "ADC", "yLight"),
    ] }, options: chartOptions(),
  });
  moistureChart = new Chart(document.getElementById("chart-moisture"), {
    type: "line", data: { labels: chartLabels, datasets: [
      makeDataset("Độ ẩm không khí (DHT11)", "hum", "#16a34a", "%"),
      makeDataset("Độ ẩm đất (mô phỏng)", "soil", "#7c3aed", "%"),
    ] }, options: chartOptions({ sharedPercentAxis: true }),
  });
}

function updateMetricCards(reading, recordedAt) {
  const time = recordedAt ? new Date(recordedAt.replace(" ", "T")) : new Date();
  const timeLabel = `${pad(time.getHours())}:${pad(time.getMinutes())}:${pad(time.getSeconds())}`;
  [["temp", reading.temp], ["hum", reading.hum], ["light", reading.light]].forEach(([key, value]) => {
    document.getElementById(`val-${key}`).textContent = value;
    document.getElementById(`time-${key}`).textContent = timeLabel;
  });
}

function pushPoint(reading, recordedAt) {
  const time = new Date(recordedAt.replace(" ", "T"));
  chartLabels.push(`${pad(time.getHours())}:${pad(time.getMinutes())}:${pad(time.getSeconds())}`);
  series.temp.push(Number(reading.temp));
  series.light.push(Number(reading.light));
  series.hum.push(Number(reading.hum));
  const apiSoil = reading.soil === undefined || reading.soil === null ? NaN : Number(reading.soil);
  const soilValue = Number.isFinite(apiSoil) && apiSoil >= 0 && apiSoil <= 100
    ? apiSoil
    : Math.round(Math.random() * 100);
  series.soil.push(soilValue);
  if (chartLabels.length > MAX_POINTS) {
    chartLabels.shift();
    Object.values(series).forEach((values) => values.shift());
  }
  document.getElementById("val-soil").textContent = series.soil.at(-1);
  document.getElementById("time-soil").textContent = chartLabels.at(-1);
  updateChartScales();
}

function hydrateChartFromRows(rows) {
  if (!environmentChart || !moistureChart || !rows.length) return;
  const typeKeys = { "Nhiệt độ": "temp", "Độ ẩm": "hum", "Ánh sáng": "light", "Độ ẩm đất": "soil" };
  const samplesByTime = new Map();
  rows.forEach((row) => {
    const key = typeKeys[row.type];
    if (!key) return;
    const sample = samplesByTime.get(row.time) || { time: row.time };
    sample[key] = Number(row.value);
    samplesByTime.set(row.time, sample);
  });
  const samples = [...samplesByTime.values()]
    .filter((sample) => Number.isFinite(sample.temp) && Number.isFinite(sample.hum) && Number.isFinite(sample.light) && Number.isFinite(sample.soil))
    .sort((a, b) => new Date(a.time.replace(" ", "T")) - new Date(b.time.replace(" ", "T")))
    .slice(-MAX_POINTS);
  if (!samples.length) return;
  chartLabels.splice(0, chartLabels.length, ...samples.map((sample) => {
    const time = new Date(sample.time.replace(" ", "T"));
    return `${pad(time.getHours())}:${pad(time.getMinutes())}:${pad(time.getSeconds())}`;
  }));
  series.temp.splice(0, series.temp.length, ...samples.map((sample) => sample.temp));
  series.hum.splice(0, series.hum.length, ...samples.map((sample) => sample.hum));
  series.light.splice(0, series.light.length, ...samples.map((sample) => sample.light));
  series.soil.splice(0, series.soil.length, ...samples.map((sample) => sample.soil));
  document.getElementById("val-soil").textContent = series.soil.at(-1);
  document.getElementById("time-soil").textContent = chartLabels.at(-1);
  updateChartScales();
}

async function tick() {
  try {
    const d = await fetchLatest();
    updateMetricCards(d, d.time);
    if (d.time !== lastChartReading) {
      pushPoint(d, d.time);
      lastChartReading = d.time;
    }
  } catch (err) {
    console.error("Không lấy được dữ liệu cảm biến:", err);
  }
  // Refresh the table on every poll so a temporary API failure does not leave it empty.
  try {
    await refreshSensorRows();
  } catch (err) {
    console.error("Không tải được bảng dữ liệu cảm biến:", err);
  }
}

let lastChartReading = null;

function setSystemStatus(status) {
  const set = (id, online, onText, offText) => {
    const el = document.getElementById(id);
    el.textContent = online ? onText : offText;
    el.classList.toggle("offline", !online);
  };
  if (typeof status.mqttConnected === "boolean") set("mqtt-status", status.mqttConnected, "Connected", "Disconnected");
  if (typeof status.sensorOnline === "boolean") {
    espOnline = status.sensorOnline;
    set("esp-status", espOnline, "Online", "Offline");
    document.getElementById("esp-dot").classList.toggle("offline-dot", !espOnline);
    renderDevices();
  }
}

async function refreshHealth() {
  try {
    const response = await apiFetch(`${API_BASE}/health`);
    const status = await response.json();
    setSystemStatus(status);
  } catch (error) {
    console.error("Không gọi được API health:", error);
    setSystemStatus({ mqttConnected: false, sensorOnline: false });
  }
}

/* ---------------- KHỞI TẠO ---------------- */
async function loadDevices() {
  try {
    const response = await apiFetch(`${API_BASE}/devices`);
    if (!response.ok) throw new Error("Không lấy được trạng thái thiết bị");
    const rows = await response.json();
    rows.forEach((row) => {
      const device = devices.find((d) => d.id === row.id);
      if (!device) return;
      if (device.pending) {
        if (row.on === device.requested || Date.now() >= device.pendingUntil) {
          device.pending = false;
          device.on = row.on;
        }
      } else {
        device.on = row.on;
      }
    });
    renderDevices();
  } catch (error) {
    console.error("Không lấy được trạng thái thiết bị:", error);
  }
}

renderDevices();
loadDevices();
refreshHistory().catch(err => console.error(err));
initChart();
tick();
refreshHealth();
setInterval(tick, API_POLL_MS);
setInterval(refreshHealth, API_POLL_MS);
setInterval(loadDevices, API_POLL_MS);
navigate();
