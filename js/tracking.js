/* Fairmont Shipping Corporation — public shipment tracking page. */
(function () {
  "use strict";

  var form = document.getElementById("trackForm");
  var input = document.getElementById("trackInput");
  var out = document.getElementById("trackResult");
  var dbPromise = null;

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmtDate(d) {
    if (!d) return "—";
    var dt = new Date(d.length === 10 ? d + "T00:00:00" : d);
    return isNaN(dt) ? esc(d) : dt.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }
  function fmtTime(t) {
    if (!t) return "";
    var p = t.split(":"); var dt = new Date(); dt.setHours(+p[0], +p[1] || 0);
    return dt.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  function statusClass(st) {
    var step = FSCData.stepOf(st);
    if (st === "Delivered") return "is-delivered";
    if (step === -1) return "is-alert";
    return "is-moving";
  }

  function loadDb() {
    if (!dbPromise) {
      dbPromise = fetch("data/tracking.json", { cache: "no-store" }).then(function (r) {
        if (!r.ok) throw new Error("Tracking data unavailable (" + r.status + ")");
        return r.json();
      });
      dbPromise.catch(function () { dbPromise = null; });
    }
    return dbPromise;
  }

  function message(kind, title, text) {
    out.innerHTML = '<div class="fsc_track_msg ' + kind + '"><h4>' + esc(title) + "</h4><p>" + text + "</p></div>";
  }

  function render(s) {
    var steps = ["Order Created", "Picked Up", "In Transit", "Out for Delivery", "Delivered"];
    var step = FSCData.stepOf(s.status);
    var events = (s.events || []).slice().sort(function (a, b) {
      return (b.date + " " + (b.time || "")).localeCompare(a.date + " " + (a.time || ""));
    });
    if (step === -1) { // exception: show how far it got before the hold
      step = 0;
      events.forEach(function (e) { step = Math.max(step, FSCData.stepOf(e.status)); });
    }
    var alert = FSCData.stepOf(s.status) === -1;

    var stepper = steps.map(function (label, i) {
      var cls = i < step ? "done" : i === step ? (alert ? "current is-hold" : (s.status === "Delivered" ? "done" : "current")) : "";
      return '<li class="' + cls + '"><span class="dot">' + (i < step || s.status === "Delivered" ? "&#10003;" : i + 1) + "</span><span class=\"lbl\">" + (alert && i === step ? esc(s.status) : label) + "</span></li>";
    }).join("");

    var details = [
      ["Service", s.service], ["Current location", s.currentLocation], ["Ship date", fmtDate(s.shipDate)],
      ["Estimated delivery", fmtDate(s.estDelivery)], ["Weight", s.weight ? s.weight + " kg" : ""],
      ["Pieces", s.pieces], ["Sender", s.sender], ["Receiver", s.receiver], ["Contents", s.description]
    ].filter(function (r) { return r[1] && r[1] !== "—"; }).map(function (r) {
      return "<div><dt>" + r[0] + "</dt><dd>" + esc(r[1]) + "</dd></div>";
    }).join("");

    var timeline = events.length ? events.map(function (e, i) {
      return '<li class="' + (i === 0 ? "latest " : "") + statusClass(e.status) + '"><div class="when">' + fmtDate(e.date) +
        "<small>" + fmtTime(e.time) + '</small></div><div class="what"><strong>' + esc(e.status) + "</strong>" +
        (e.location ? '<span class="where"><i class="fa fa-map-marker"></i> ' + esc(e.location) + "</span>" : "") +
        (e.note ? "<p>" + esc(e.note) + "</p>" : "") + "</div></li>";
    }).join("") : '<li class="empty">No tracking events yet.</li>';

    out.innerHTML =
      '<article class="fsc_track_card">' +
        '<header class="fsc_track_head">' +
          '<div><span class="k">Tracking number</span><h3>' + esc(s.trackingNumber) + "</h3></div>" +
          '<span class="fsc_badge ' + statusClass(s.status) + '">' + esc(s.status) + "</span>" +
        "</header>" +
        '<div class="fsc_route"><div><span class="k">From</span><strong>' + esc(s.origin || "—") + "</strong></div>" +
          '<div class="arrow" aria-hidden="true"><i class="fa fa-long-arrow-right"></i></div>' +
          '<div><span class="k">To</span><strong>' + esc(s.destination || "—") + "</strong></div>" +
          '<div class="eta"><span class="k">' + (s.status === "Delivered" ? "Status" : "Estimated delivery") + "</span><strong>" +
          (s.status === "Delivered" ? "Delivered" : fmtDate(s.estDelivery)) + "</strong></div></div>" +
        '<ol class="fsc_stepper">' + stepper + "</ol>" +
        '<div class="fsc_track_cols"><section><h4>Shipment details</h4><dl class="fsc_details">' + details + "</dl></section>" +
        '<section><h4>Tracking history</h4><ol class="fsc_timeline">' + timeline + "</ol></section></div>" +
        '<footer class="fsc_track_foot"><span>Last updated ' + (s.updatedAt ? new Date(s.updatedAt).toLocaleString() : "—") +
          '</span><button type="button" class="boxed-btn3-line" onclick="window.print()"><i class="fa fa-print"></i> Print</button></footer>' +
      "</article>";
  }

  async function track(id) {
    id = String(id || "").trim();
    if (!id) return;
    if (!FSCData.supported) {
      message("is-alert", "Browser not supported", "Please open this page over https in an up-to-date browser.");
      return;
    }
    out.innerHTML = '<div class="fsc_track_loading"><span></span> Looking up ' + esc(id) + "…</div>";
    try {
      var db = await loadDb();
      var rec = await FSCData.lookup(db, id);
      if (!rec) {
        var phone = (window.FSC_SITE && window.FSC_SITE.phone) || "";
        message("is-alert", "We couldn't find that tracking number",
          "Please check the number and try again. It may take a short while for new shipments to appear." +
          (phone ? " Need help? Call us on <strong>" + esc(phone) + "</strong>." : ""));
        return;
      }
      render(rec);
      var url = new URL(location.href); url.searchParams.set("id", id);
      history.replaceState(null, "", url);
    } catch (err) {
      message("is-alert", "Tracking is temporarily unavailable", esc(err.message || err));
    }
  }

  form.addEventListener("submit", function (e) { e.preventDefault(); track(input.value); });

  var initial = new URLSearchParams(location.search).get("id");
  if (initial) { input.value = initial; track(initial); }
})();
