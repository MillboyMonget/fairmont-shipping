/*
 * Fairmont Shipping Corporation — data helpers shared by the public
 * tracking page and the admin dashboard.
 *
 * Why encryption?  The site is fully static (GitHub Pages, Netlify, any
 * web host), so shipment data lives in plain JSON files that anyone could
 * download. To keep customer details private:
 *   - data/tracking.json  holds one record per shipment, keyed by a hash of
 *     the tracking number and encrypted with a key derived from that same
 *     tracking number. You can only read a shipment if you know its number.
 *   - data/admin.db.json  holds the full admin database, encrypted with the
 *     admin password. Only someone with the password can open the dashboard.
 */
(function (global) {
  "use strict";

  var enc = new TextEncoder();
  var dec = new TextDecoder();
  var subtle = global.crypto && global.crypto.subtle;

  var TRACK_SALT = "fsc-track-salt-v1";
  var TRACK_ITER = 20000;

  function b64(buf) {
    var bytes = new Uint8Array(buf), s = "";
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function unb64(str) {
    var s = atob(str), out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function hex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
  }
  function randomBytes(n) { var a = new Uint8Array(n); global.crypto.getRandomValues(a); return a; }

  function normalize(id) { return String(id || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }

  async function pbkdf2Key(secret, saltBytes, iterations) {
    var base = await subtle.importKey("raw", enc.encode(secret), "PBKDF2", false, ["deriveKey"]);
    return subtle.deriveKey(
      { name: "PBKDF2", salt: saltBytes, iterations: iterations, hash: "SHA-256" },
      base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }

  async function encryptJSON(key, obj) {
    var iv = randomBytes(12);
    var ct = await subtle.encrypt({ name: "AES-GCM", iv: iv }, key, enc.encode(JSON.stringify(obj)));
    return { iv: b64(iv), ct: b64(ct) };
  }
  async function decryptJSON(key, box) {
    var pt = await subtle.decrypt({ name: "AES-GCM", iv: unb64(box.iv) }, key, unb64(box.ct));
    return JSON.parse(dec.decode(pt));
  }

  async function trackingHash(id) {
    return hex(await subtle.digest("SHA-256", enc.encode("fsc-track-v1:" + normalize(id))));
  }
  function trackingKey(id) { return pbkdf2Key(normalize(id), enc.encode(TRACK_SALT), TRACK_ITER); }

  var ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I to avoid confusion
  function newTrackingNumber(prefix) {
    var r = randomBytes(10), s = "";
    for (var i = 0; i < r.length; i++) s += ALPHABET[r[i] % ALPHABET.length];
    return (normalize(prefix) || "FSC") + s;
  }

  global.FSCData = {
    supported: !!subtle,
    normalize: normalize,
    newTrackingNumber: newTrackingNumber,
    trackingHash: trackingHash,
    trackingKey: trackingKey,
    encryptJSON: encryptJSON,
    decryptJSON: decryptJSON,
    passwordKey: function (pw, saltB64, iter) { return pbkdf2Key(pw, unb64(saltB64), iter); },
    newSalt: function () { return b64(randomBytes(16)); },
    ADMIN_ITER: 250000,
    STATUSES: ["Order Created", "Picked Up", "In Transit", "Customs Clearance", "Arrived at Facility",
               "Out for Delivery", "Delivered", "On Hold", "Returned", "Cancelled"],
    SERVICES: ["Ocean Freight", "Air Freight", "Land Transport", "Express Courier", "Warehousing"],
    /** Progress step 0-4 for a status, or -1 for exceptions (on hold, returned, cancelled). */
    stepOf: function (status) {
      return ({ "Order Created": 0, "Picked Up": 1, "In Transit": 2, "Customs Clearance": 2, "Arrived at Facility": 2,
                "Out for Delivery": 3, "Delivered": 4 })[status] ?? -1;
    },

    /** Public record shown on the tracking page — no phone numbers or full addresses. */
    publicRecord: function (s) {
      function first(name) { var p = String(name || "").trim().split(/\s+/); return p[0] ? p[0] + (p[1] ? " " + p[1][0] + "." : "") : ""; }
      return {
        trackingNumber: s.trackingNumber, status: s.status, service: s.service,
        origin: s.origin, destination: s.destination, currentLocation: s.currentLocation,
        shipDate: s.shipDate, estDelivery: s.estDelivery, weight: s.weight, pieces: s.pieces,
        description: s.description, sender: first(s.senderName), receiver: first(s.receiverName),
        events: (s.events || []).slice(), updatedAt: s.updatedAt
      };
    },

    /** Look up a tracking number in a loaded tracking.json object. */
    lookup: async function (trackingDb, id) {
      var h = await trackingHash(id);
      var box = trackingDb && trackingDb.records && trackingDb.records[h];
      if (!box) return null;
      return decryptJSON(await trackingKey(id), box);
    }
  };

})(window);
