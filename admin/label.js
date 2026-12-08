/*
 * Fairmont Shipping Corporation — printable shipping labels.
 * Builds a black-and-white label (barcode + QR code to the tracking page)
 * that prints on 4x6" thermal printers, A6, or a normal A4/Letter printer.
 * Uses admin/vendor/JsBarcode.code128.min.js and admin/vendor/qrcode.js (MIT).
 */
(function (global) {
  "use strict";

  var SIZES = {
    "4x6": { label: "4 × 6 in (thermal label printer)", page: "4in 6in", w: "4in", h: "6in", sheet: false },
    "a6":  { label: "A6 (105 × 148 mm)", page: "105mm 148mm", w: "105mm", h: "148mm", sheet: false },
    "a4":  { label: "A4 / Letter paper (cut out)", page: "auto", w: "4in", h: "6in", sheet: true }
  };

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmtDate(d) {
    if (!d) return "—";
    var dt = new Date(d.length === 10 ? d + "T00:00:00" : d);
    return isNaN(dt) ? esc(d) : dt.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
  }
  function lines() {
    return Array.prototype.filter.call(arguments, function (x) { return x && String(x).trim(); }).map(esc).join("<br>");
  }

  function barcodeSvg(text) {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    global.JsBarcode(svg, text, { format: "CODE128", displayValue: false, margin: 0, marginLeft: 22, marginRight: 22, height: 70, width: 2, background: "#ffffff", lineColor: "#000000" });
    svg.setAttribute("preserveAspectRatio", "none");
    var w = svg.getAttribute("width"), h = svg.getAttribute("height");
    svg.setAttribute("viewBox", "0 0 " + parseFloat(w) + " " + parseFloat(h));
    svg.removeAttribute("width"); svg.removeAttribute("height"); svg.removeAttribute("style");
    return svg.outerHTML;
  }
  function qrSvg(url) {
    var qr = global.qrcode(0, "M");
    qr.addData(url);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  }

  function oneLabel(s, site, opts, piece, total) {
    var num = s.trackingNumber;
    var logo = new URL("../img/logo.png", location.href).href;
    return '<section class="label">' +
      '<div class="row head">' +
        '<div class="brand"><img src="' + logo + '" alt=""><div class="co">' + esc(site.phone || "") + (site.email ? " · " + esc(site.email) : "") + "</div></div>" +
        '<div class="svc">' + esc((s.service || "Shipment").toUpperCase()) + "</div>" +
      "</div>" +
      '<div class="row from"><div class="tag">FROM</div><div class="addr">' +
        lines(s.senderName, s.senderAddress, s.origin, s.senderPhone) + "</div></div>" +
      '<div class="row to"><div class="tag">TO</div><div class="addr"><div class="name">' + esc(s.receiverName || "") + "</div>" +
        lines(s.receiverAddress, s.destination, s.receiverPhone) + "</div></div>" +
      '<div class="row route"><span>' + esc(s.origin || "—") + '</span><span class="arr">&#8594;</span><span>' + esc(s.destination || "—") + "</span></div>" +
      '<div class="row facts">' +
        "<div><b>Ship date</b>" + fmtDate(s.shipDate) + "</div>" +
        "<div><b>Est. delivery</b>" + fmtDate(s.estDelivery) + "</div>" +
        "<div><b>Weight</b>" + (s.weight ? esc(s.weight) + " kg" : "—") + "</div>" +
        '<div class="pc"><b>Piece</b>' + piece + " of " + total + "</div>" +
      "</div>" +
      '<div class="row bar">' + barcodeSvg(num) + '<div class="num">' + esc(num) + "</div></div>" +
      '<div class="row foot">' +
        '<div class="contents"><b>Contents</b>' + esc(s.description || "—") +
          (opts.note ? '<div class="note">' + esc(opts.note) + "</div>" : "") + "</div>" +
        '<div class="qr">' + qrSvg(opts.trackingUrl) + "<span>Scan to track</span></div>" +
      "</div>" +
    "</section>";
  }

  function build(s, site, opts) {
    var size = SIZES[opts.size] || SIZES["4x6"];
    var total = Math.max(1, parseInt(s.pieces, 10) || 1);
    var count = opts.perPiece ? Math.min(total, 50) : 1;
    var labels = "";
    for (var i = 1; i <= count; i++) labels += oneLabel(s, site, opts, opts.perPiece ? i : 1, total);

    var css =
      "@page{size:" + size.page + ";margin:" + (size.sheet ? "12mm" : "0") + "}" +
      "*{box-sizing:border-box}html,body{margin:0;padding:0;background:" + (opts.preview ? "#e9eaed" : "#fff") + "}" +
      "body{font:10pt/1.25 Arial,Helvetica,sans-serif;color:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact}" +
      ".label{width:" + size.w + ";height:" + size.h + ";background:#fff;border:" + (size.sheet ? "1px dashed #000" : "0") + ";padding:2.5mm;display:flex;flex-direction:column;overflow:hidden;page-break-after:always;break-after:page;" +
        (opts.preview ? "margin:14px auto;box-shadow:0 4px 18px rgba(0,0,0,.18);" : "margin:0 auto;") + "}" +
      ".label:last-child{page-break-after:auto;break-after:auto}" +
      ".row{border:1.5pt solid #000;border-top:0;padding:1.6mm 2mm}.row:first-child{border-top:1.5pt solid #000}" +
      ".head{display:flex;justify-content:space-between;align-items:center;gap:2mm}" +
      ".brand img{height:9mm;width:auto;display:block;filter:grayscale(1) contrast(1.6)}.co{font-size:6.5pt;margin-top:.6mm}" +
      ".svc{background:#000;color:#fff;font-weight:700;font-size:9pt;padding:1.6mm 2.4mm;text-align:center;letter-spacing:.3pt}" +
      ".from,.to{display:flex;gap:2mm}.tag{font-weight:700;font-size:7pt;writing-mode:vertical-rl;transform:rotate(180deg);text-align:center;border-right:1pt solid #000;padding-left:1mm}" +
      ".from .addr{font-size:8pt}.to{flex:1 1 auto}.to .addr{font-size:10.5pt}.to .name{font-size:15pt;font-weight:700;line-height:1.1;margin-bottom:.8mm;text-transform:uppercase}" +
      ".route{display:flex;align-items:center;justify-content:center;gap:2.5mm;font-weight:700;font-size:11.5pt;text-align:center;text-transform:uppercase}.arr{font-size:14pt}" +
      ".facts{display:grid;grid-template-columns:1fr 1fr 1fr 1fr;padding:0}.facts div{padding:1.2mm 1.6mm;font-size:8pt;border-left:1pt solid #000}.facts div:first-child{border-left:0}" +
      ".facts b{display:block;font-size:6pt;text-transform:uppercase;letter-spacing:.3pt}.facts .pc{font-weight:700;font-size:10pt}" +
      ".bar{text-align:center;padding-top:2mm}.bar svg{width:100%;height:17mm;display:block}.num{font:700 13pt/1.3 'Courier New',monospace;letter-spacing:1.5pt;margin-top:1mm}" +
      ".foot{display:flex;gap:2mm;align-items:stretch}.contents{flex:1;font-size:8pt}.contents b{display:block;font-size:6pt;text-transform:uppercase}" +
      ".note{margin-top:1.2mm;font-weight:700;text-transform:uppercase}" +
      ".qr{width:22mm;text-align:center;font-size:6pt}.qr svg{width:20mm;height:20mm;display:block;margin:0 auto .6mm}" +
      "@media print{body{background:#fff}.label{margin:0 auto;box-shadow:none}}";

    return "<!doctype html><html><head><meta charset='utf-8'><title>Label " + esc(s.trackingNumber) + "</title><style>" + css + "</style></head><body>" + labels + "</body></html>";
  }

  global.FSCLabel = { SIZES: SIZES, build: build };
})(window);
