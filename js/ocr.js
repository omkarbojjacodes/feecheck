
"use strict";

/*
  FeeCheck OCR
  Version: 0.8.0

  Screenshot OCR is intentionally disabled in this version.
  No external libraries, workers, or downloads are used.
*/

window.FeeOCR = Object.freeze({
  available: false,

  read: async function () {
    throw new Error(
      "Screenshot OCR is temporarily unavailable. Please use manual entry."
    );
  },

  parse: function () {
    throw new Error(
      "Screenshot OCR is temporarily unavailable. Please use manual entry."
    );
  }
});
