/* Open the service tab named in the address, e.g. service_details.html#air */
(function ($) {
  "use strict";
  function show() {
    var id = (location.hash || "").slice(1);
    var pill = id && document.getElementById("pill-" + id);
    if (pill) { $(pill).tab("show"); }
  }
  $(show);
  $(window).on("hashchange", show);
  $('#v-pills-tab a').on("shown.bs.tab", function () {
    history.replaceState(null, "", "#" + this.getAttribute("aria-controls"));
  });
})(jQuery);
