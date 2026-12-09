/*
 * Fairmont Shipping Corporation — admin dashboard.
 *
 * Works on any static host. Everything is edited in the browser, saved as a
 * private encrypted draft on this device, and goes live when you Publish:
 *   - straight to your GitHub repository (GitHub Pages), or
 *   - by downloading the data files and uploading them to your host.
 */
(function () {
  "use strict";

  var D = window.FSCData;
  var DATA = "../data/";
  var DRAFT_KEY = "fsc_admin_draft_v1";
  var GH_KEY = "fsc_admin_github_v1";
  var DEFAULT_PASSWORD_HINT = "FairmontAdmin2026";

  var S = {
    key: null, salt: null, iter: D.ADMIN_ITER,
    db: { version: 1, shipments: [], meta: {} },
    site: {}, publishedAt: null,
    dirty: { db: false, site: false },
    filter: { q: "", status: "" }
  };

  // ---------- helpers ----------
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function today() { var d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function nowTime() { var d = new Date(); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function fmtDate(d) {
    if (!d) return "—";
    var dt = new Date(d.length === 10 ? d + "T00:00:00" : d);
    return isNaN(dt) ? esc(d) : dt.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }
  function ago(iso) {
    if (!iso) return "—";
    var s = (Date.now() - new Date(iso)) / 1000;
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + " min ago";
    if (s < 86400) return Math.floor(s / 3600) + " h ago";
    return fmtDate(iso);
  }
  function uid() { return (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()); }
  function badgeClass(st) { return st === "Delivered" ? "ok" : D.stepOf(st) === -1 ? "bad" : st === "Order Created" ? "idle" : "go"; }
  function badge(st) { return '<span class="badge ' + badgeClass(st) + '">' + esc(st) + "</span>"; }
  // Base address of the public website. Uses the "Website address" setting when set
  // (so labels point to your real domain wherever you print from), else this site.
  function siteBase() {
    var u = (S.site.siteUrl || "").trim();
    if (/^https?:\/\/[^\s\/]+/i.test(u)) return u.replace(/\/*$/, "/");
    return new URL("../", location.href).href;
  }
  function trackingUrl(num) { return new URL("tracking.html?id=" + encodeURIComponent(num), siteBase()).href; }
  function options(list, sel) { return list.map(function (o) { return "<option" + (o === sel ? " selected" : "") + ">" + esc(o) + "</option>"; }).join(""); }

  function toast(msg, kind) {
    var t = document.createElement("div");
    t.className = "toast " + (kind || "");
    t.textContent = msg;
    $("#toasts").appendChild(t);
    setTimeout(function () { t.classList.add("out"); setTimeout(function () { t.remove(); }, 400); }, 3600);
  }

  async function loadJSON(name) {
    var r = await fetch(DATA + name, { cache: "no-store" });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(name + ": HTTP " + r.status);
    var txt = await r.text();
    return txt.trim() ? JSON.parse(txt) : null;
  }

  // ---------- auth ----------
  var dbFile = null;

  async function boot() {
    if (!D.supported) {
      showAuth("unsupported");
      return;
    }
    try { dbFile = await loadJSON("admin.db.json"); } catch (e) { dbFile = null; console.warn(e); }
    try { S.site = (await loadJSON("site.json")) || {}; } catch (e) { S.site = {}; }
    showAuth(dbFile && dbFile.ct ? "login" : (localDraft() ? "login" : "setup"));
  }

  function showAuth(mode) {
    $("#app").hidden = true;
    $("#auth").hidden = false;
    var setup = mode === "setup";
    $("#authTitle").textContent = setup ? "Set up your admin password" : mode === "unsupported" ? "Secure connection needed" : "Admin sign in";
    $("#authIntro").textContent = setup
      ? "No admin data was found, so this is a fresh start. Choose a strong password (at least 10 characters). You will need it every time you sign in."
      : mode === "unsupported"
        ? "Open the dashboard over https (or http://localhost) in an up-to-date browser."
        : "Enter the admin password to manage shipments and the website.";
    $("#authPw2Wrap").hidden = !setup;
    $("#authPw2").required = setup;
    $("#authPw").autocomplete = setup ? "new-password" : "current-password";
    $("#authBtn").textContent = setup ? "Create admin" : "Sign in";
    $("#authBtn").disabled = mode === "unsupported";
    $("#authForm").dataset.mode = mode;
    $("#authPw").focus();
  }

  function localDraft() {
    try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || "null"); } catch (e) { return null; }
  }

  async function tryDecrypt(box, pw) {
    var key = await D.passwordKey(pw, box.salt, box.iter || D.ADMIN_ITER);
    var data = await D.decryptJSON(key, box);
    return { key: key, data: data };
  }

  $("#authForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    var mode = this.dataset.mode, pw = $("#authPw").value, err = $("#authError"), btn = $("#authBtn");
    err.textContent = "";
    btn.disabled = true; btn.innerHTML = '<i class="fa fa-spinner fa-spin"></i> Please wait…';
    try {
      if (mode === "setup") {
        if (pw.length < 10) throw new Error("Use at least 10 characters.");
        if (pw !== $("#authPw2").value) throw new Error("The passwords don't match.");
        S.salt = D.newSalt(); S.iter = D.ADMIN_ITER;
        S.key = await D.passwordKey(pw, S.salt, S.iter);
        S.db = { version: 1, shipments: [], meta: { created: new Date().toISOString() } };
        S.dirty = { db: true, site: true };
        await saveDraft();
        enterApp();
        toast("Admin created. Publish once to save it to the website.", "ok");
        return;
      }
      // Sign in: try the published database first, then an unpublished draft on this device.
      var published = null, draft = localDraft(), draftData = null;
      if (dbFile && dbFile.ct) { try { published = await tryDecrypt(dbFile, pw); } catch (x) { published = null; } }
      if (draft && draft.ct) { try { draftData = await tryDecrypt(draft, pw); } catch (x) { draftData = null; } }
      if (!published && !draftData) throw new Error("Incorrect password.");

      // Use this device's copy if it is newer than what's on the website (e.g. unpublished
      // edits, or a publish that the host hasn't finished deploying yet).
      var useDraft = !!draftData && (!published || (draft.updated || "") > (dbFile.updated || ""));
      var src = useDraft ? draftData : published;
      var box = useDraft ? draft : dbFile;
      S.key = src.key; S.salt = box.salt; S.iter = box.iter || D.ADMIN_ITER;
      S.publishedAt = dbFile ? dbFile.updated : null;
      if (useDraft) {
        S.db = src.data.db; S.site = src.data.site || S.site; S.dirty = src.data.dirty;
      } else {
        S.db = src.data; S.dirty = { db: false, site: false };
        if (draft) localStorage.removeItem(DRAFT_KEY); // stale draft — published copy is newer
      }
      S.db.shipments = S.db.shipments || []; S.db.meta = S.db.meta || {};
      enterApp();
      if (useDraft && (S.dirty.db || S.dirty.site)) toast("Restored your unpublished changes from " + ago(draft.updated) + ".");
      if (S.db.meta.defaultPassword) toast("You're using the starter password. Change it under Account.", "warn");
    } catch (x) {
      err.textContent = x.message || String(x);
    } finally {
      btn.disabled = false; btn.textContent = mode === "setup" ? "Create admin" : "Sign in";
    }
  });

  function enterApp() {
    $("#authPw").value = ""; $("#authPw2").value = "";
    $("#auth").hidden = true; $("#app").hidden = false;
    route();
  }

  $("#logoutBtn").addEventListener("click", function (e) {
    e.preventDefault();
    S.key = null; S.db = { version: 1, shipments: [], meta: {} };
    location.hash = "";
    boot();
  });

  // ---------- drafts & dirty state ----------
  var draftTimer = null;
  async function saveDraft() {
    if (!S.key) return;
    var box = await D.encryptJSON(S.key, { db: S.db, site: S.site, dirty: S.dirty });
    box.salt = S.salt; box.iter = S.iter; box.updated = new Date().toISOString();
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(box)); } catch (e) { console.warn("Draft not saved", e); }
  }
  function changed(kind) {
    S.dirty[kind] = true;
    updatePending();
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraft, 300);
  }
  function updatePending() {
    var p = S.dirty.db || S.dirty.site;
    $("#pendingDot").hidden = !p;
    $("#pendingBar").hidden = !p || currentView() === "publish";
  }
  window.addEventListener("beforeunload", function () { if (S.key) { clearTimeout(draftTimer); saveDraft(); } });

  // ---------- routing ----------
  function currentView() { return (location.hash || "#dashboard").slice(1).split("/")[0] || "dashboard"; }
  function route() {
    if (!S.key) return;
    var v = currentView();
    var views = { dashboard: renderDashboard, shipments: renderShipments, website: renderWebsite, publish: renderPublish, account: renderAccount };
    if (!views[v]) v = "dashboard";
    $$("#nav a").forEach(function (a) { a.classList.toggle("active", a.dataset.view === v); });
    views[v]();
    updatePending();
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);

  // ---------- dashboard ----------
  function counts() {
    var c = { total: 0, moving: 0, delivered: 0, alert: 0, created: 0, byStatus: {} };
    S.db.shipments.forEach(function (s) {
      c.total++;
      c.byStatus[s.status] = (c.byStatus[s.status] || 0) + 1;
      var st = D.stepOf(s.status);
      if (s.status === "Delivered") c.delivered++;
      else if (st === -1) c.alert++;
      else if (st === 0) c.created++;
      else c.moving++;
    });
    return c;
  }

  function renderDashboard() {
    var c = counts();
    var recent = S.db.shipments.slice().sort(function (a, b) { return (b.updatedAt || "").localeCompare(a.updatedAt || ""); }).slice(0, 6);
    var dueSoon = S.db.shipments.filter(function (s) {
      return s.status !== "Delivered" && D.stepOf(s.status) !== -1 && s.estDelivery && s.estDelivery <= addDays(today(), 3);
    }).sort(function (a, b) { return a.estDelivery.localeCompare(b.estDelivery); }).slice(0, 5);
    var max = Math.max.apply(null, [1].concat(Object.keys(c.byStatus).map(function (k) { return c.byStatus[k]; })));

    $("#view").innerHTML =
      '<header class="view_head"><div><h1>Dashboard</h1><p class="muted">' + new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + '</p></div>' +
      '<a class="btn btn_primary" href="#shipments/new"><i class="fa fa-plus"></i> New shipment</a></header>' +
      '<section class="stats">' +
        stat("Total shipments", c.total, "fa-cubes", "") +
        stat("In transit", c.moving, "fa-truck", "go") +
        stat("Delivered", c.delivered, "fa-check-circle", "ok") +
        stat("Need attention", c.alert, "fa-exclamation-triangle", "bad") +
      "</section>" +
      '<div class="grid2">' +
        '<section class="panel"><div class="panel_head"><h2>Recently updated</h2><a href="#shipments">View all</a></div>' +
        (recent.length ? '<table class="table compact"><tbody>' + recent.map(function (s) {
          return '<tr data-id="' + esc(s.id) + '" class="clickable"><td><strong class="mono">' + esc(s.trackingNumber) + '</strong><small>' + esc(s.receiverName || "—") + "</small></td><td>" + esc(s.origin || "—") + ' <i class="fa fa-long-arrow-right muted"></i> ' + esc(s.destination || "—") + "</td><td>" + badge(s.status) + '</td><td class="muted nowrap">' + ago(s.updatedAt) + "</td></tr>";
        }).join("") + "</tbody></table>" : empty("No shipments yet", "Create your first shipment to start tracking.", '<a class="btn btn_primary" href="#shipments/new"><i class="fa fa-plus"></i> New shipment</a>')) +
        "</section>" +
        '<div class="stack">' +
          '<section class="panel"><div class="panel_head"><h2>By status</h2></div>' +
          (c.total ? '<ul class="bars">' + D.STATUSES.filter(function (k) { return c.byStatus[k]; }).map(function (k) {
            return '<li><span>' + esc(k) + '</span><div class="bar"><i class="' + badgeClass(k) + '" style="width:' + (c.byStatus[k] / max * 100) + '%"></i></div><b>' + c.byStatus[k] + "</b></li>";
          }).join("") + "</ul>" : '<p class="muted pad">Nothing to show yet.</p>') + "</section>" +
          '<section class="panel"><div class="panel_head"><h2>Due in the next 3 days</h2></div>' +
          (dueSoon.length ? '<ul class="list">' + dueSoon.map(function (s) {
            var late = s.estDelivery < today();
            return '<li data-id="' + esc(s.id) + '" class="clickable"><span class="mono">' + esc(s.trackingNumber) + '</span><span class="' + (late ? "txt_bad" : "muted") + '">' + (late ? "Overdue · " : "") + fmtDate(s.estDelivery) + "</span></li>";
          }).join("") + "</ul>" : '<p class="muted pad">Nothing due soon.</p>') + "</section>" +
        "</div>" +
      "</div>";
    $$("[data-id].clickable", $("#view")).forEach(function (el) { el.addEventListener("click", function () { openShipment(el.dataset.id); }); });
  }
  function stat(label, n, icon, cls) {
    return '<div class="stat ' + cls + '"><i class="fa ' + icon + '"></i><div><b>' + n + "</b><span>" + label + "</span></div></div>";
  }
  function empty(title, text, action) {
    return '<div class="empty"><i class="fa fa-inbox"></i><h3>' + title + "</h3><p>" + text + "</p>" + (action || "") + "</div>";
  }
  function addDays(iso, n) { var d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }

  // ---------- shipments list ----------
  function renderShipments() {
    var parts = location.hash.split("/");
    $("#view").innerHTML =
      '<header class="view_head"><div><h1>Shipments</h1><p class="muted">Create shipments, post tracking updates and share tracking links.</p></div>' +
      '<button class="btn btn_primary" id="newShipment"><i class="fa fa-plus"></i> New shipment</button></header>' +
      '<div class="toolbar"><div class="search"><i class="fa fa-search"></i><input type="search" id="q" placeholder="Search tracking number, name, city…" value="' + esc(S.filter.q) + '"></div>' +
      '<select id="statusFilter"><option value="">All statuses</option>' + options(D.STATUSES, S.filter.status) + "</select></div>" +
      '<section class="panel" id="shipTable"></section>';
    $("#newShipment").addEventListener("click", function () { openShipment(null); });
    $("#q").addEventListener("input", function () { S.filter.q = this.value; drawTable(); });
    $("#statusFilter").addEventListener("change", function () { S.filter.status = this.value; drawTable(); });
    drawTable();
    if (parts[1] === "new") { history.replaceState(null, "", "#shipments"); openShipment(null); }
  }

  function drawTable() {
    var q = S.filter.q.trim().toLowerCase(), nq = D.normalize(q);
    var rows = S.db.shipments.filter(function (s) {
      if (S.filter.status && s.status !== S.filter.status) return false;
      if (!q) return true;
      if (nq && D.normalize(s.trackingNumber).indexOf(nq) !== -1) return true;
      return [s.senderName, s.receiverName, s.origin, s.destination, s.currentLocation, s.description, s.receiverPhone]
        .join(" ").toLowerCase().indexOf(q) !== -1;
    }).sort(function (a, b) { return (b.updatedAt || "").localeCompare(a.updatedAt || ""); });

    var box = $("#shipTable");
    if (!S.db.shipments.length) {
      box.innerHTML = empty("No shipments yet", "Create a shipment and the customer can track it on the website once you publish.",
        '<button class="btn btn_primary" data-act="new"><i class="fa fa-plus"></i> New shipment</button>');
      $("[data-act=new]", box).addEventListener("click", function () { openShipment(null); });
      return;
    }
    if (!rows.length) { box.innerHTML = '<p class="muted pad">No shipments match your search.</p>'; return; }

    box.innerHTML = '<div class="table_wrap"><table class="table"><thead><tr><th>Tracking #</th><th>Customer</th><th>Route</th><th>Service</th><th>Status</th><th>Updated</th><th></th></tr></thead><tbody>' +
      rows.map(function (s) {
        return '<tr data-id="' + esc(s.id) + '">' +
          '<td><a href="#" data-act="edit" class="mono strong">' + esc(s.trackingNumber) + "</a></td>" +
          "<td>" + esc(s.receiverName || "—") + "<small>from " + esc(s.senderName || "—") + "</small></td>" +
          "<td>" + esc(s.origin || "—") + ' <i class="fa fa-long-arrow-right muted"></i> ' + esc(s.destination || "—") + "<small>" + esc(s.currentLocation ? "Now: " + s.currentLocation : "") + "</small></td>" +
          "<td>" + esc(s.service || "—") + "</td>" +
          "<td>" + badge(s.status) + "</td>" +
          '<td class="muted nowrap">' + ago(s.updatedAt) + "</td>" +
          '<td class="actions nowrap">' +
            '<button class="btn btn_small btn_primary" data-act="update" title="Post a tracking update"><i class="fa fa-map-marker"></i> Update</button>' +
            '<button class="icon_btn" data-act="label" title="Print shipping label"><i class="fa fa-print"></i></button>' +
            '<button class="icon_btn" data-act="copy" title="Copy tracking link"><i class="fa fa-link"></i></button>' +
            '<button class="icon_btn" data-act="edit" title="Edit"><i class="fa fa-pencil"></i></button>' +
            '<button class="icon_btn danger" data-act="delete" title="Delete"><i class="fa fa-trash"></i></button>' +
          "</td></tr>";
      }).join("") + "</tbody></table></div>";

    $$("[data-act]", box).forEach(function (b) {
      b.addEventListener("click", function (e) {
        e.preventDefault();
        var id = b.closest("tr").dataset.id, s = find(id);
        if (!s) return;
        if (b.dataset.act === "edit") openShipment(id);
        if (b.dataset.act === "update") openQuickUpdate(id);
        if (b.dataset.act === "label") openLabel(id);
        if (b.dataset.act === "copy") copy(trackingUrl(s.trackingNumber), "Tracking link copied");
        if (b.dataset.act === "delete") confirmDelete(s);
      });
    });
  }

  function find(id) { return S.db.shipments.filter(function (s) { return s.id === id; })[0]; }
  function copy(text, msg) {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast(msg, "ok"); }, function () { prompt("Copy this:", text); });
  }

  // ---------- modal ----------
  function openModal(html, wide) {
    var m = $("#modal");
    m.className = "modal" + (wide ? " wide" : "");
    m.innerHTML = html;
    if (!m.open) m.showModal();
    $$("[data-close]", m).forEach(function (b) { b.addEventListener("click", function (e) { e.preventDefault(); m.close(); }); });
    var first = $("input:not([type=hidden]):not([readonly]), select, textarea", m);
    if (first) setTimeout(function () { first.focus(); }, 30);
    return m;
  }
  $("#modal").addEventListener("click", function (e) { if (e.target === this) this.close(); });

  function confirmDelete(s) {
    var m = openModal('<div class="modal_head"><h2>Delete shipment?</h2><button class="icon_btn" data-close><i class="fa fa-times"></i></button></div>' +
      '<div class="modal_body"><p><strong class="mono">' + esc(s.trackingNumber) + "</strong> for " + esc(s.receiverName || "this customer") +
      " will be removed. Customers will no longer be able to track it after you publish.</p></div>" +
      '<div class="modal_foot"><button class="btn btn_light" data-close>Cancel</button><button class="btn btn_danger" id="yesDelete">Delete shipment</button></div>');
    $("#yesDelete", m).addEventListener("click", function () {
      S.db.shipments = S.db.shipments.filter(function (x) { return x.id !== s.id; });
      changed("db"); m.close(); route(); toast("Shipment deleted");
    });
  }

  // ---------- quick tracking update ----------
  function openQuickUpdate(id) {
    var s = find(id);
    var m = openModal('<form id="quForm"><div class="modal_head"><div><h2>Post tracking update</h2><p class="muted mono">' + esc(s.trackingNumber) + " · currently " + esc(s.status) + '</p></div><button class="icon_btn" data-close><i class="fa fa-times"></i></button></div>' +
      '<div class="modal_body form_grid">' +
        '<label>New status<select name="status">' + options(D.STATUSES, nextStatus(s.status)) + "</select></label>" +
        '<label>Location<input name="location" value="' + esc(s.currentLocation || "") + '" placeholder="e.g. Port of Rotterdam"></label>' +
        '<label>Date<input type="date" name="date" value="' + today() + '" required></label>' +
        '<label>Time<input type="time" name="time" value="' + nowTime() + '"></label>' +
        '<label class="span2">Note for the customer (optional)<textarea name="note" rows="2" placeholder="e.g. Container loaded onto vessel MSC Aurora"></textarea></label>' +
      "</div>" +
      '<div class="modal_foot"><button type="button" class="btn btn_light" data-close>Cancel</button><button class="btn btn_primary">Add update</button></div></form>');
    $("#quForm", m).addEventListener("submit", function (e) {
      e.preventDefault();
      var f = Object.fromEntries(new FormData(this));
      addEvent(s, f, true);
      changed("db"); m.close(); route();
      toast("Update added — publish to show it on the website", "ok");
    });
  }
  function nextStatus(st) {
    var flow = ["Order Created", "Picked Up", "In Transit", "Arrived at Facility", "Out for Delivery", "Delivered"];
    var i = flow.indexOf(st);
    return i === -1 ? st : flow[Math.min(i + 1, flow.length - 1)];
  }
  function addEvent(s, f, applyToShipment) {
    s.events = s.events || [];
    s.events.push({ id: uid(), date: f.date || today(), time: f.time || "", status: f.status, location: (f.location || "").trim(), note: (f.note || "").trim() });
    if (applyToShipment) {
      s.status = f.status;
      if ((f.location || "").trim()) s.currentLocation = f.location.trim();
    }
    s.updatedAt = new Date().toISOString();
  }

  // ---------- shipping label ----------
  var LABEL_KEY = "fsc_admin_label_v1";
  function openLabel(id) {
    var s = find(id);
    if (!s) return;
    if (!window.FSCLabel || !window.JsBarcode || !window.qrcode) { toast("Label tools didn't load. Refresh the page and try again.", "bad"); return; }
    var pref = {};
    try { pref = JSON.parse(localStorage.getItem(LABEL_KEY) || "{}"); } catch (e) { pref = {}; }
    var pieces = Math.max(1, parseInt(s.pieces, 10) || 1);
    var sizeOpts = Object.keys(FSCLabel.SIZES).map(function (k) {
      return '<option value="' + k + '"' + (k === (pref.size || "4x6") ? " selected" : "") + ">" + esc(FSCLabel.SIZES[k].label) + "</option>";
    }).join("");
    var m = openModal('<div class="label_modal"><div class="modal_head"><div><h2>Shipping label</h2><p class="muted mono">' + esc(s.trackingNumber) + " · " + esc(s.receiverName || "") + '</p></div><button class="icon_btn" data-close><i class="fa fa-times"></i></button></div>' +
      '<div class="modal_body label_body"><div class="label_opts">' +
        '<label>Label size<select id="lblSize">' + sizeOpts + "</select></label>" +
        (pieces > 1 ? '<label class="check"><input type="checkbox" id="lblPieces"' + (pref.perPiece !== false ? " checked" : "") + "> One label per piece (" + pieces + " labels)</label>" : "") +
        '<label>Handling note <small class="muted">(optional)</small><input id="lblNote" maxlength="40" placeholder="e.g. FRAGILE · THIS WAY UP"></label>' +
        '<p class="muted small">QR code opens:<br><span class="mono qr_target">' + esc(trackingUrl(s.trackingNumber)) + "</span></p>" +
        '<p class="muted small">Check the receiver\'s address and phone in the shipment before printing. In the print window, set scale to 100% / "Actual size" and turn off headers and footers.</p>' +
      '</div><iframe id="lblFrame" class="label_frame" title="Label preview"></iframe></div>' +
      '<div class="modal_foot"><button type="button" class="btn btn_light" data-close>Close</button><button type="button" class="btn btn_primary" id="lblPrint"><i class="fa fa-print"></i> Print</button></div></div>', true);
    function opts(preview) {
      return { size: $("#lblSize", m).value, perPiece: $("#lblPieces", m) ? $("#lblPieces", m).checked : false,
               note: $("#lblNote", m).value.trim(), trackingUrl: trackingUrl(s.trackingNumber), preview: preview };
    }
    function draw() { $("#lblFrame", m).srcdoc = FSCLabel.build(s, S.site, opts(true)); }
    ["#lblSize", "#lblPieces"].forEach(function (sel) { if ($(sel, m)) $(sel, m).addEventListener("change", draw); });
    $("#lblNote", m).addEventListener("input", draw);
    $("#lblPrint", m).addEventListener("click", function () {
      var o = opts(false);
      try { localStorage.setItem(LABEL_KEY, JSON.stringify({ size: o.size, perPiece: o.perPiece })); } catch (e) {}
      var f = $("#lblFrame", m);
      f.onload = function () { f.onload = null; setTimeout(function () { f.contentWindow.focus(); f.contentWindow.print(); }, 250); };
      f.srcdoc = FSCLabel.build(s, S.site, o);
    });
    draw();
  }

  // ---------- shipment editor ----------
  var FIELDS = {
    shipment: [
      ["service", "Service", "select:SERVICES"], ["status", "Status", "select:STATUSES"],
      ["origin", "Origin", "text", "City, Country"], ["destination", "Destination", "text", "City, Country"],
      ["currentLocation", "Current location", "text", "Where it is right now"], ["description", "Contents", "text", "e.g. 2 pallets of auto parts"],
      ["shipDate", "Ship date", "date"], ["estDelivery", "Estimated delivery", "date"],
      ["weight", "Weight (kg)", "number"], ["pieces", "Pieces", "number"]
    ],
    sender: [["senderName", "Name / company", "text"], ["senderPhone", "Phone", "tel"], ["senderEmail", "Email", "email"], ["senderAddress", "Address", "text"]],
    receiver: [["receiverName", "Name / company", "text"], ["receiverPhone", "Phone", "tel"], ["receiverEmail", "Email", "email"], ["receiverAddress", "Address", "text"]]
  };
  function field(def, s) {
    var name = def[0], label = def[1], type = def[2], ph = def[3] || "", v = s[name] == null ? "" : s[name];
    if (type.indexOf("select:") === 0) return "<label>" + label + '<select name="' + name + '">' + options(D[type.slice(7)], v) + "</select></label>";
    return "<label>" + label + '<input type="' + type + '" name="' + name + '" value="' + esc(v) + '" placeholder="' + esc(ph) + '"' + (type === "number" ? ' min="0" step="any"' : "") + "></label>";
  }

  function openShipment(id) {
    var existing = id ? find(id) : null;
    var s = existing ? JSON.parse(JSON.stringify(existing)) : {
      id: uid(), trackingNumber: D.newTrackingNumber(S.site.trackingPrefix || "FSC"), status: "Order Created",
      service: D.SERVICES[0], shipDate: today(), pieces: 1, events: []
    };
    var isNew = !existing;

    var m = openModal('<form id="shipForm" novalidate>' +
      '<div class="modal_head"><div><h2>' + (isNew ? "New shipment" : "Edit shipment") + "</h2>" +
      (isNew ? '<p class="muted">The customer uses the tracking number on the website.</p>' : '<p class="muted">Created ' + fmtDate(s.createdAt) + "</p>") +
      '</div><button class="icon_btn" data-close><i class="fa fa-times"></i></button></div>' +
      '<div class="modal_body">' +
        '<div class="track_no"><label>Tracking number<div class="input_group"><input name="trackingNumber" class="mono" value="' + esc(s.trackingNumber) + '" required>' +
        '<button type="button" class="btn btn_light" id="regen" title="Generate a new number"><i class="fa fa-refresh"></i></button>' +
        (isNew ? "" : '<button type="button" class="btn btn_light" id="copyLink" title="Copy tracking link"><i class="fa fa-link"></i></button>') +
        "</div></label></div>" +
        '<h3 class="section_title">Shipment</h3><div class="form_grid">' + FIELDS.shipment.map(function (d) { return field(d, s); }).join("") + "</div>" +
        '<div class="two_col"><div><h3 class="section_title">Sender</h3><div class="form_grid one">' + FIELDS.sender.map(function (d) { return field(d, s); }).join("") + "</div></div>" +
        '<div><h3 class="section_title">Receiver</h3><div class="form_grid one">' + FIELDS.receiver.map(function (d) { return field(d, s); }).join("") + "</div></div></div>" +
        '<label class="block">Internal notes <small class="muted">(never shown to customers)</small><textarea name="internalNotes" rows="2">' + esc(s.internalNotes || "") + "</textarea></label>" +
        '<h3 class="section_title">Tracking history <small class="muted">— customers see these, newest first</small></h3>' +
        '<div id="events"></div>' +
        '<div class="event_add form_grid four">' +
          '<label>Status<select id="evStatus">' + options(D.STATUSES, isNew ? "Order Created" : nextStatus(s.status)) + "</select></label>" +
          '<label>Location<input id="evLocation" placeholder="City / facility"></label>' +
          '<label>Date<input type="date" id="evDate" value="' + today() + '"></label>' +
          '<label>Time<input type="time" id="evTime" value="' + nowTime() + '"></label>' +
          '<label class="span3">Note (optional)<input id="evNote" placeholder="Shown to the customer"></label>' +
          '<div class="end"><button type="button" class="btn btn_light" id="evAdd"><i class="fa fa-plus"></i> Add event</button></div>' +
        "</div>" +
        '<p class="auth_error" id="shipErr" role="alert"></p>' +
      "</div>" +
      '<div class="modal_foot">' + (isNew ? "" : '<button type="button" class="btn btn_link danger" id="delShip"><i class="fa fa-trash"></i> Delete</button><button type="button" class="btn btn_light" id="labelShip"><i class="fa fa-print"></i> Print label</button>') +
      '<span class="grow"></span><button type="button" class="btn btn_light" data-close>Cancel</button><button class="btn btn_primary">' + (isNew ? "Create shipment" : "Save changes") + "</button></div>" +
      "</form>", true);

    function drawEvents() {
      var list = (s.events || []).slice().sort(function (a, b) { return (b.date + (b.time || "")).localeCompare(a.date + (a.time || "")); });
      $("#events", m).innerHTML = list.length ? '<ol class="events">' + list.map(function (ev) {
        return '<li><span class="when">' + fmtDate(ev.date) + " " + esc(ev.time || "") + "</span>" + badge(ev.status) +
          '<span class="where">' + esc(ev.location || "") + (ev.note ? ' <span class="muted">— ' + esc(ev.note) + "</span>" : "") + "</span>" +
          '<button type="button" class="icon_btn danger" data-ev="' + esc(ev.id) + '" title="Remove event"><i class="fa fa-times"></i></button></li>';
      }).join("") + "</ol>" : '<p class="muted">No events yet. ' + (isNew ? "An “Order Created” event is added automatically." : "") + "</p>";
      $$("[data-ev]", m).forEach(function (b) {
        b.addEventListener("click", function () {
          s.events = s.events.filter(function (e) { return e.id !== b.dataset.ev; });
          drawEvents();
        });
      });
    }
    drawEvents();

    $("#regen", m).addEventListener("click", function () { $("[name=trackingNumber]", m).value = D.newTrackingNumber(S.site.trackingPrefix || "FSC"); });
    if ($("#copyLink", m)) $("#copyLink", m).addEventListener("click", function () { copy(trackingUrl(s.trackingNumber), "Tracking link copied"); });
    if ($("#labelShip", m)) $("#labelShip", m).addEventListener("click", function () { openLabel(existing.id); });
    if ($("#delShip", m)) $("#delShip", m).addEventListener("click", function () { confirmDelete(existing); });
    $("#evAdd", m).addEventListener("click", function () {
      var st = $("#evStatus", m).value, loc = $("#evLocation", m).value;
      addEvent(s, { status: st, location: loc, date: $("#evDate", m).value, time: $("#evTime", m).value, note: $("#evNote", m).value }, false);
      // keep the form's status/location in step with the newest event
      $("[name=status]", m).value = st;
      if (loc.trim()) $("[name=currentLocation]", m).value = loc.trim();
      $("#evLocation", m).value = ""; $("#evNote", m).value = "";
      $("#evStatus", m).value = nextStatus(st);
      drawEvents();
    });

    $("#shipForm", m).addEventListener("submit", function (e) {
      e.preventDefault();
      var f = Object.fromEntries(new FormData(this));
      var num = D.normalize(f.trackingNumber);
      var err = $("#shipErr", m);
      if (num.length < 6) { err.textContent = "The tracking number needs at least 6 letters or digits."; return; }
      var clash = S.db.shipments.some(function (x) { return x.id !== s.id && D.normalize(x.trackingNumber) === num; });
      if (clash) { err.textContent = "Another shipment already uses that tracking number."; return; }
      if (!f.receiverName.trim()) { err.textContent = "Please enter the receiver's name."; $("[name=receiverName]", m).focus(); return; }

      Object.keys(f).forEach(function (k) { s[k] = typeof f[k] === "string" ? f[k].trim() : f[k]; });
      s.trackingNumber = num;
      var now = new Date().toISOString();
      if (isNew) {
        s.createdAt = now;
        if (!s.events.length) s.events.push({ id: uid(), date: s.shipDate || today(), time: nowTime(), status: "Order Created", location: s.origin || "", note: "Shipment information received" });
        S.db.shipments.push(s);
      } else {
        S.db.shipments[S.db.shipments.indexOf(existing)] = s;
      }
      s.updatedAt = now;
      changed("db"); m.close();
      if (currentView() !== "shipments") location.hash = "#shipments"; else route();
      toast(isNew ? "Shipment " + s.trackingNumber + " created" : "Shipment saved", "ok");
    });
  }

  // ---------- website settings ----------
  var SITE_FIELDS = [
    ["Company", [["companyName", "Company name"], ["heroKicker", "Homepage small heading"], ["heroTitle", "Homepage main heading"], ["announcement", "Announcement bar (leave empty to hide)", "textarea"]]],
    ["Contact details", [["email", "Main email", "email"], ["supportEmail", "Support email", "email"], ["phone", "Phone"], ["hours", "Opening hours"], ["address", "Address"], ["city", "Address caption (e.g. Head Office)"]]],
    ["Homepage numbers", [
      ["stat1Value", "Number 1", "number"], ["stat1Suffix", "After number 1 (e.g. +)"], ["stat1Label", "Label 1", "text", "span2"],
      ["stat2Value", "Number 2", "number"], ["stat2Suffix", "After number 2"], ["stat2Label", "Label 2", "text", "span2"],
      ["stat3Value", "Number 3", "number"], ["stat3Suffix", "After number 3"], ["stat3Label", "Label 3", "text", "span2"],
      ["stat4Value", "Number 4", "number"], ["stat4Suffix", "After number 4"], ["stat4Label", "Label 4", "text", "span2"]]],
    ["Social media", [["facebook", "Facebook URL", "url"], ["twitter", "Twitter / X URL", "url"], ["instagram", "Instagram URL", "url"], ["linkedin", "LinkedIn URL", "url"], ["youtube", "YouTube URL", "url"]]],
    ["Advanced", [["siteUrl", "Website address for labels & tracking links (e.g. https://fairmontshipping.com)", "url"], ["trackingPrefix", "Tracking number prefix"], ["formEndpoint", "Contact form service URL (e.g. Formspree) — optional", "url"]]]
  ];
  // What the website shows when a setting has never been saved
  var SITE_DEFAULTS = {
    stat1Value: "42", stat1Suffix: "+", stat1Label: "Countries Covered",
    stat2Value: "97", stat2Suffix: "+", stat2Label: "Business Success",
    stat3Value: "2342", stat3Suffix: "", stat3Label: "Happy Clients",
    stat4Value: "3245", stat4Suffix: "", stat4Label: "Business Done"
  };
  function renderWebsite() {
    $("#view").innerHTML =
      '<header class="view_head"><div><h1>Website</h1><p class="muted">These details appear across every page of the website.</p></div></header>' +
      '<form id="siteForm" class="panel pad_lg">' + SITE_FIELDS.map(function (g) {
        return '<h3 class="section_title">' + g[0] + '</h3><div class="form_grid">' + g[1].map(function (d) {
          var v = S.site[d[0]] == null ? (SITE_DEFAULTS[d[0]] == null ? "" : SITE_DEFAULTS[d[0]]) : S.site[d[0]];
          return d[2] === "textarea"
            ? '<label class="span2">' + d[1] + '<textarea name="' + d[0] + '" rows="2">' + esc(v) + "</textarea></label>"
            : "<label" + (d[3] === "span2" ? ' class="span2"' : "") + ">" + d[1] + '<input type="' + (d[2] || "text") + '" name="' + d[0] + '" value="' + esc(v) + '"' + (d[2] === "number" ? ' min="0" step="1"' : "") + "></label>";
        }).join("") + "</div>";
      }).join("") +
      '<p class="muted small">Website address: leave it empty to use the address this admin is opened on. Set it once your own domain is live, so label QR codes and copied tracking links always point there.</p>' +
      '<p class="muted small">Leave a social link empty to hide that icon. Without a contact form service, the contact form opens the visitor\'s email app (on PHP hosting, contact_process.php is used).</p>' +
      '<div class="form_actions"><button class="btn btn_primary"><i class="fa fa-check"></i> Save settings</button></div></form>';
    $("#siteForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var f = Object.fromEntries(new FormData(this));
      Object.keys(f).forEach(function (k) { S.site[k] = f[k].trim(); });
      S.site.trackingPrefix = D.normalize(S.site.trackingPrefix) || "FSC";
      if (S.site.siteUrl && !/^https?:\/\/[^\s\/]+/i.test(S.site.siteUrl)) {
        toast("Website address must start with https:// (e.g. https://fairmontshipping.com)", "bad");
        $("[name=siteUrl]").focus(); return;
      }
      if (S.site.siteUrl) S.site.siteUrl = S.site.siteUrl.replace(/\/*$/, "");
      changed("site");
      toast("Settings saved — publish to update the website", "ok");
    });
  }

  // ---------- publishing ----------
  function ghConfig() {
    var c = {};
    try { c = JSON.parse(localStorage.getItem(GH_KEY) || sessionStorage.getItem(GH_KEY) || "{}"); } catch (e) { c = {}; }
    if (!c.owner && /\.github\.io$/i.test(location.hostname)) {
      c.owner = location.hostname.split(".")[0];
      var seg = location.pathname.split("/").filter(Boolean)[0];
      c.repo = seg && seg !== "admin" ? seg : location.hostname;
    }
    c.branch = c.branch || "main"; c.folder = c.folder || "";
    return c;
  }
  function saveGh(c, remember) {
    localStorage.removeItem(GH_KEY); sessionStorage.removeItem(GH_KEY);
    (remember ? localStorage : sessionStorage).setItem(GH_KEY, JSON.stringify(c));
  }

  async function buildFiles() {
    var updated = new Date().toISOString();
    var records = {};
    for (var i = 0; i < S.db.shipments.length; i++) {
      var s = S.db.shipments[i];
      records[await D.trackingHash(s.trackingNumber)] = await D.encryptJSON(await D.trackingKey(s.trackingNumber), D.publicRecord(s));
    }
    var dbBox = await D.encryptJSON(S.key, S.db);
    return {
      updated: updated,
      files: {
        "site.json": JSON.stringify(S.site, null, 2) + "\n",
        "tracking.json": JSON.stringify({ version: 1, updated: updated, records: records }) + "\n",
        "admin.db.json": JSON.stringify({ version: 1, kdf: "PBKDF2-SHA256", iter: S.iter, salt: S.salt, iv: dbBox.iv, ct: dbBox.ct, updated: updated }) + "\n"
      }
    };
  }
  function afterPublish(updated) {
    S.dirty = { db: false, site: false }; S.publishedAt = updated;
    updatePending();
    saveDraft();
  }
  function utf8b64(str) {
    var bytes = new TextEncoder().encode(str), s = "";
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  async function gh(c, method, path, body) {
    var r = await fetch("https://api.github.com/repos/" + encodeURIComponent(c.owner) + "/" + encodeURIComponent(c.repo) + path, {
      method: method,
      headers: { "Accept": "application/vnd.github+json", "Authorization": "Bearer " + c.token, "X-GitHub-Api-Version": "2022-11-28" },
      body: body ? JSON.stringify(body) : undefined
    });
    if (r.status === 404 && method === "GET") return null;
    var data = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error((data.message || ("GitHub error " + r.status)) + (r.status === 401 ? " — check the access token." : r.status === 404 ? " — check the owner, repository and token permissions." : ""));
    return data;
  }
  function repoPath(c, name) { return [c.folder.replace(/^\/+|\/+$/g, ""), "data", name].filter(Boolean).join("/"); }

  function renderPublish() {
    var c = ghConfig(), pending = S.dirty.db || S.dirty.site;
    var remembered = !!localStorage.getItem(GH_KEY);
    $("#view").innerHTML =
      '<header class="view_head"><div><h1>Publish</h1><p class="muted">Push your changes to the live website.</p></div></header>' +
      '<section class="panel pad_lg status_panel ' + (pending ? "warn" : "ok") + '"><i class="fa ' + (pending ? "fa-clock-o" : "fa-check-circle") + '"></i><div><h3>' +
        (pending ? "You have unpublished changes" : "Everything is published") + "</h3><p class=\"muted\">" +
        (pending ? [S.dirty.db ? "shipments" : "", S.dirty.site ? "website settings" : ""].filter(Boolean).join(" and ") + " changed. They are saved privately on this device until you publish." :
          "Last published " + (S.publishedAt ? new Date(S.publishedAt).toLocaleString() : "—") + ".") + "</p></div></section>" +
      '<div class="grid2">' +
        '<form id="ghForm" class="panel pad_lg"><h2><i class="fa fa-github"></i> Publish to GitHub</h2>' +
          '<p class="muted small">For sites hosted on GitHub Pages. Changes go live about a minute after publishing.</p>' +
          '<div class="form_grid">' +
            '<label>Owner (user or organisation)<input name="owner" value="' + esc(c.owner || "") + '" required></label>' +
            '<label>Repository<input name="repo" value="' + esc(c.repo || "") + '" required></label>' +
            '<label>Branch<input name="branch" value="' + esc(c.branch) + '" required></label>' +
            '<label>Site folder in repo <small class="muted">(empty if at root)</small><input name="folder" value="' + esc(c.folder) + '" placeholder="e.g. docs"></label>' +
            '<label class="span2">Access token<input type="password" name="token" value="' + esc(c.token || "") + '" required autocomplete="off" placeholder="github_pat_…"></label>' +
          "</div>" +
          '<label class="check"><input type="checkbox" name="remember"' + (remembered ? " checked" : "") + "> Remember on this device</label>" +
          '<details class="help"><summary>How do I get an access token?</summary><ol>' +
            "<li>On GitHub go to <b>Settings → Developer settings → Personal access tokens → Fine-grained tokens</b>.</li>" +
            "<li>Click <b>Generate new token</b>, choose <b>Only select repositories</b> and pick this website's repository.</li>" +
            "<li>Under <b>Repository permissions</b> set <b>Contents</b> to <b>Read and write</b>.</li>" +
            "<li>Generate, copy the token and paste it here. It is only stored in this browser.</li></ol></details>" +
          '<div class="form_actions"><button type="button" class="btn btn_light" id="ghTest">Test connection</button><button class="btn btn_primary" id="ghGo"><i class="fa fa-cloud-upload"></i> Publish to GitHub</button></div>' +
          '<div id="ghLog" class="log" hidden></div>' +
        "</form>" +
        '<section class="panel pad_lg"><h2><i class="fa fa-download"></i> Any other host</h2>' +
          '<p class="muted small">Netlify, cPanel, shared hosting, etc. Download the three data files, then upload them into the website\'s <b>data</b> folder, replacing the old ones.</p>' +
          '<ul class="files"><li><i class="fa fa-file-code-o"></i> site.json <span class="muted">— website settings</span></li>' +
          '<li><i class="fa fa-file-code-o"></i> tracking.json <span class="muted">— encrypted tracking records</span></li>' +
          '<li><i class="fa fa-file-code-o"></i> admin.db.json <span class="muted">— encrypted admin database</span></li></ul>' +
          '<div class="form_actions"><button class="btn btn_primary" id="dlFiles"><i class="fa fa-download"></i> Download data files</button></div>' +
          '<p class="muted small">After uploading, click <b>Mark as published</b> so this device stops showing the reminder.</p>' +
          '<div class="form_actions"><button class="btn btn_light" id="markPub">Mark as published</button></div>' +
        "</section>" +
      "</div>";

    var form = $("#ghForm"), log = $("#ghLog");
    function cfgFromForm() {
      var f = Object.fromEntries(new FormData(form));
      var cfg = { owner: f.owner.trim(), repo: f.repo.trim(), branch: f.branch.trim() || "main", folder: f.folder.trim(), token: f.token.trim() };
      saveGh(cfg, !!f.remember);
      return cfg;
    }
    function say(msg, cls) { log.hidden = false; log.insertAdjacentHTML("beforeend", '<div class="' + (cls || "") + '">' + msg + "</div>"); }

    $("#ghTest").addEventListener("click", async function () {
      if (!form.reportValidity()) return;
      var cfg = cfgFromForm(); log.innerHTML = "";
      try {
        var repo = await gh(cfg, "GET", "");
        if (!repo) throw new Error("Repository not found — check the owner, name and token access.");
        var canPush = repo.permissions ? repo.permissions.push : true;
        say('<i class="fa fa-check"></i> Connected to ' + esc(repo.full_name) + (canPush ? " with write access." : " but the token can't write. Give it Contents: Read and write."), canPush ? "ok" : "bad");
      } catch (x) { say('<i class="fa fa-times"></i> ' + esc(x.message), "bad"); }
    });

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var cfg = cfgFromForm(), btn = $("#ghGo");
      log.innerHTML = ""; btn.disabled = true; btn.innerHTML = '<i class="fa fa-spinner fa-spin"></i> Publishing…';
      try {
        say("Encrypting " + S.db.shipments.length + " shipment" + (S.db.shipments.length === 1 ? "" : "s") + "…");
        var built = await buildFiles();
        var names = ["site.json", "tracking.json", "admin.db.json"];
        for (var i = 0; i < names.length; i++) {
          var path = repoPath(cfg, names[i]);
          var cur = await gh(cfg, "GET", "/contents/" + path.split("/").map(encodeURIComponent).join("/") + "?ref=" + encodeURIComponent(cfg.branch));
          await gh(cfg, "PUT", "/contents/" + path.split("/").map(encodeURIComponent).join("/"), {
            message: "Admin update: " + names[i], content: utf8b64(built.files[names[i]]), branch: cfg.branch, sha: cur && cur.sha ? cur.sha : undefined
          });
          say('<i class="fa fa-check"></i> Updated ' + esc(path), "ok");
        }
        afterPublish(built.updated);
        say("<b>Published.</b> The website updates in about a minute.", "ok");
        toast("Published to GitHub", "ok");
        setTimeout(renderPublish, 1500);
      } catch (x) {
        say('<i class="fa fa-times"></i> ' + esc(x.message), "bad");
      } finally { btn.disabled = false; btn.innerHTML = '<i class="fa fa-cloud-upload"></i> Publish to GitHub'; }
    });

    $("#dlFiles").addEventListener("click", async function () {
      var built = await buildFiles();
      Object.keys(built.files).forEach(function (name, i) {
        setTimeout(function () {
          var a = document.createElement("a");
          a.href = URL.createObjectURL(new Blob([built.files[name]], { type: "application/json" }));
          a.download = name; document.body.appendChild(a); a.click(); a.remove();
        }, i * 400);
      });
      toast("Downloading 3 files — upload them to your data folder", "ok");
    });
    $("#markPub").addEventListener("click", function () { afterPublish(new Date().toISOString()); renderPublish(); toast("Marked as published"); });
  }

  // ---------- account ----------
  function renderAccount() {
    $("#view").innerHTML =
      '<header class="view_head"><div><h1>Account</h1><p class="muted">Password and backups.</p></div></header>' +
      (S.db.meta.defaultPassword ? '<div class="notice warn"><i class="fa fa-exclamation-triangle"></i> You are still using the starter password. Change it now, then publish.</div>' : "") +
      '<div class="grid2">' +
        '<form id="pwForm" class="panel pad_lg"><h2>Change password</h2><div class="form_grid one">' +
          '<label>New password<input type="password" name="pw" minlength="10" required autocomplete="new-password"></label>' +
          '<label>Confirm new password<input type="password" name="pw2" required autocomplete="new-password"></label></div>' +
          '<p class="muted small">Takes effect on the website after you publish. Keep it safe — there is no "forgot password" because the data is encrypted with it. Download a backup first.</p>' +
          '<p class="auth_error" id="pwErr"></p><div class="form_actions"><button class="btn btn_primary">Change password</button></div></form>' +
        '<section class="panel pad_lg"><h2>Backup &amp; restore</h2>' +
          '<p class="muted small">A backup is a plain (unencrypted) file with all shipments and settings. Keep it somewhere private.</p>' +
          '<div class="form_actions"><button class="btn btn_light" id="exportBtn"><i class="fa fa-download"></i> Download backup</button>' +
          '<label class="btn btn_light"><i class="fa fa-upload"></i> Restore backup<input type="file" id="importFile" accept="application/json,.json" hidden></label></div>' +
          '<hr><h2>Export shipments</h2><p class="muted small">A spreadsheet (CSV) of all shipments.</p>' +
          '<div class="form_actions"><button class="btn btn_light" id="csvBtn"><i class="fa fa-table"></i> Download CSV</button></div>' +
        "</section></div>";

    $("#pwForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      var f = Object.fromEntries(new FormData(this)), err = $("#pwErr");
      if (f.pw.length < 10) { err.textContent = "Use at least 10 characters."; return; }
      if (f.pw !== f.pw2) { err.textContent = "The passwords don't match."; return; }
      if (f.pw === DEFAULT_PASSWORD_HINT) { err.textContent = "Choose a password other than the starter one."; return; }
      S.salt = D.newSalt(); S.iter = D.ADMIN_ITER;
      S.key = await D.passwordKey(f.pw, S.salt, S.iter);
      delete S.db.meta.defaultPassword;
      changed("db"); await saveDraft();
      this.reset(); err.textContent = "";
      toast("Password changed. Publish to apply it on the website.", "ok");
      renderAccount();
    });
    $("#exportBtn").addEventListener("click", function () {
      download("fairmont-backup-" + today() + ".json", JSON.stringify({ backup: "fairmont-shipping", exported: new Date().toISOString(), db: S.db, site: S.site }, null, 2), "application/json");
    });
    $("#importFile").addEventListener("change", function () {
      var file = this.files[0]; if (!file) return;
      file.text().then(function (txt) {
        var b = JSON.parse(txt);
        if (b.backup !== "fairmont-shipping" || !b.db || !Array.isArray(b.db.shipments)) throw new Error("That isn't a Fairmont backup file.");
        if (!confirm("Replace all current shipments and settings with this backup (" + b.db.shipments.length + " shipments)?")) return;
        var meta = S.db.meta; S.db = b.db; S.db.meta = meta; S.site = b.site || S.site;
        changed("db"); changed("site"); toast("Backup restored — publish to apply it", "ok");
      }).catch(function (x) { toast(x.message || "Could not read that file", "bad"); });
      this.value = "";
    });
    $("#csvBtn").addEventListener("click", function () {
      var cols = ["trackingNumber", "status", "service", "origin", "destination", "currentLocation", "shipDate", "estDelivery", "weight", "pieces", "description",
                  "senderName", "senderPhone", "senderEmail", "senderAddress", "receiverName", "receiverPhone", "receiverEmail", "receiverAddress", "createdAt", "updatedAt"];
      var q = function (v) { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      var csv = [cols.join(",")].concat(S.db.shipments.map(function (s) { return cols.map(function (c) { return q(s[c]); }).join(","); })).join("\n");
      download("fairmont-shipments-" + today() + ".csv", csv, "text/csv");
    });
  }
  function download(name, text, type) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: type }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }

  boot();
})();
