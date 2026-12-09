/* Point the contact page map at the address set in Admin > Website. */
document.addEventListener("fsc:site", function (e) {
  var map = document.getElementById("fscMap");
  var addr = e.detail && e.detail.address;
  if (map && addr) map.src = "https://maps.google.com/maps?q=" + encodeURIComponent(addr) + "&z=15&output=embed";
});
