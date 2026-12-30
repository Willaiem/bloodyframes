// Micro benchmarks; each defines a function run by the bench driver.
function loop_add(n) { var s = 0; for (var i = 0; i < n; i++) { s = (s + i) | 0; } return s; }
function loop_prop(n) { var o = { x: 1, y: 2 }; var s = 0; for (var i = 0; i < n; i++) { s += o.x * o.y; o.x = i & 7; } return s; }
function loop_call(n) { function f(a, b) { return a + b; } var s = 0; for (var i = 0; i < n; i++) { s = f(s, i) % 1000; } return s; }
function loop_array(n) { var a = []; for (var i = 0; i < 1000; i++) a.push(i); var s = 0; for (var k = 0; k < n / 1000; k++) for (var j = 0; j < 1000; j++) s += a[j]; return s; }
function loop_closure(n) { var c = 0; var inc = () => { c++; }; for (var i = 0; i < n; i++) inc(); return c; }
function loop_string(n) { var s = ""; for (var i = 0; i < n; i++) { s += String.fromCharCode(97 + (i % 26)); if (s.length > 100) s = ""; } return s.length; }
function loop_math(n) { var s = 0; for (var i = 0; i < n; i++) s += Math.sin(i) * Math.sqrt(i) + Math.floor(i / 3); return s; }
var nullCtx = (function () {
  var c = {};
  ["save", "restore", "beginPath", "closePath", "moveTo", "lineTo", "arc", "rect", "fill", "stroke", "clip", "fillText", "strokeText",
   "fillRect", "strokeRect", "clearRect", "setTransform", "translate", "scale", "rotate", "drawImage", "setLineDash", "roundRect",
   "bezierCurveTo", "quadraticCurveTo", "ellipse"].forEach(function (m) { c[m] = function () {}; });
  c.measureText = function (s) { return { width: s.length * 10 }; };
  return c;
})();
