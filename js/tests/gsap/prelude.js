// Minimal fake browser globals for loading gsap.min.js without a DOM.
var window = this;
var self = this;
window.requestAnimationFrame = function () { return 0; };
window.cancelAnimationFrame = function () {};
var navigator = { userAgent: "test" };
