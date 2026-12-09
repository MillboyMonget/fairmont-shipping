/* Fairmont Shipping Corporation — "Get a Free Quote" form.
 * Sends the request the same way as the contact form: to the form service set
 * in Admin > Website (e.g. Formspree), else contact_process.php on PHP hosting,
 * else opens the visitor's email app with the request filled in. */
(function () {
  "use strict";
  var form = document.getElementById("quoteForm");
  if (!form) return;
  var status = form.querySelector(".quote_status");
  var btn = form.querySelector("button[type=submit]");

  function say(msg, ok) {
    status.textContent = msg;
    status.className = "quote_status " + (ok ? "is-ok" : "is-err");
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var f = form.elements;
    var required = ["name", "email", "origin", "destination"];
    for (var i = 0; i < required.length; i++) {
      if (!f[required[i]].value.trim()) { say("Please fill in your name, email, and where you're shipping from and to."); f[required[i]].focus(); return; }
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.value.trim())) { say("Please enter a valid email address."); f.email.focus(); return; }

    var site = window.FSC_SITE || {};
    var service = f.service.value || "Not specified";
    var subject = "Quote request: " + service + " — " + f.origin.value.trim() + " to " + f.destination.value.trim();
    var message = [
      "Service: " + service,
      "From: " + f.origin.value.trim(),
      "To: " + f.destination.value.trim(),
      "Phone: " + (f.phone.value.trim() || "—"),
      "",
      "Details:",
      f.details.value.trim() || "—"
    ].join("\n");
    var data = new URLSearchParams({ name: f.name.value.trim(), email: f.email.value.trim(), subject: subject, message: message, number: f.phone.value.trim() });

    function done() {
      form.reset();
      if (window.jQuery && jQuery.fn.niceSelect) jQuery(f.service).niceSelect("update");
      say("Thank you! Your quote request has been sent. We'll be in touch soon.", true);
    }
    function mailFallback() {
      var to = site.email || "info@fairmontshipping.com";
      window.location.href = "mailto:" + to + "?subject=" + encodeURIComponent(subject) +
        "&body=" + encodeURIComponent(message + "\n\n" + f.name.value.trim() + "\n" + f.email.value.trim());
      say("Your email app should open with the request filled in. Press send to finish.", true);
    }

    btn.disabled = true;
    fetch(site.formEndpoint || "contact_process.php", { method: "POST", body: data, headers: { "Accept": "application/json" } })
      .then(function (r) {
        var type = r.headers.get("Content-Type") || "";
        return r.text().then(function (t) {
          if (!r.ok) throw new Error(r.status);
          if (!site.formEndpoint && /<\?php/.test(t) && !/json/.test(type)) return mailFallback(); // static host: PHP not run
          done();
        });
      })
      .catch(function () {
        if (!site.formEndpoint) return mailFallback();
        say("Sorry, your request couldn't be sent. Please call or email us instead.");
      })
      .then(function () { btn.disabled = false; });
  });
})();
