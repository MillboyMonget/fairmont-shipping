/*
 * Fairmont Shipping Corporation — live site settings.
 * Loads data/site.json (edited from the admin dashboard) and fills every
 * element marked with data-site / data-site-href / data-site-social.
 * The HTML already contains sensible defaults, so the site still works
 * if this file or the JSON can't be loaded.
 */
(function () {
  "use strict";

  function telHref(v) { return "tel:" + String(v).replace(/[^\d+]/g, ""); }

  function apply(site) {
    window.FSC_SITE = site;

    document.querySelectorAll("[data-site]").forEach(function (el) {
      var v = site[el.getAttribute("data-site")];
      if (v === undefined || v === null) return;
      // data-site-empty: an empty setting clears the text (e.g. no "+" after a number)
      if (String(v).trim() !== "" || el.hasAttribute("data-site-empty")) el.textContent = v;
    });

    document.querySelectorAll("[data-site-href]").forEach(function (el) {
      var spec = el.getAttribute("data-site-href").split(":"); // e.g. "tel:phone"
      var v = site[spec[1]];
      if (!v) return;
      el.setAttribute("href", spec[0] === "tel" ? telHref(v) : spec[0] + ":" + v);
    });

    document.querySelectorAll("[data-site-social]").forEach(function (el) {
      var v = site[el.getAttribute("data-site-social")];
      var li = el.closest("li") || el;
      if (v) { el.setAttribute("href", v); li.style.display = ""; }
      else { li.style.display = "none"; }
    });

    if (site.companyName && document.title.indexOf("Fairmont Shipping Corporation") !== -1) {
      document.title = document.title.replace("Fairmont Shipping Corporation", site.companyName);
    }

    if (site.announcement && !document.getElementById("fsc-announcement")) {
      var bar = document.createElement("div");
      bar.id = "fsc-announcement";
      bar.setAttribute("role", "status");
      bar.style.cssText = "background:#ff5e13;color:#fff;text-align:center;padding:8px 16px;font-size:14px;font-family:Poppins,sans-serif;position:relative;z-index:100";
      bar.textContent = site.announcement;
      document.body.insertBefore(bar, document.body.firstChild);
    }

    document.dispatchEvent(new CustomEvent("fsc:site", { detail: site }));
  }

  var base = (document.currentScript && document.currentScript.src) || "";
  var url = base ? new URL("../data/site.json", base).href : "data/site.json";

  fetch(url, { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(apply)
    .catch(function () { window.FSC_SITE = window.FSC_SITE || {}; });
})();
