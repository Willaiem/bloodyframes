// Fake browser pieces for map-engine.js: a recording 2D context, Path2D and Image.
var window = this;
var LOG = [];
function fmt(v) {
  if (typeof v === "number") return String(v);
  if (typeof v === "string") return JSON.stringify(v);
  if (v && v.__path) return "path#" + v.id;
  if (v && v.__img) return "img";
  if (Array.isArray(v)) return "[" + v.map(fmt).join(",") + "]";
  return String(v);
}
var pathCount = 0;
function Path2D() { this.__path = true; this.id = pathCount++; this.ops = []; }
["moveTo", "lineTo", "arc", "rect", "closePath", "bezierCurveTo", "quadraticCurveTo", "roundRect", "ellipse"].forEach(function (m) {
  Path2D.prototype[m] = function () { this.ops.push(m + "(" + Array.prototype.map.call(arguments, fmt).join(",") + ")"); };
});
function Image() { this.__img = true; this.naturalWidth = 0; }
Image.prototype.decode = function () { return Promise.resolve(); };
function makeCtx() {
  var c = { state: {} };
  var methods = ["save", "restore", "beginPath", "closePath", "moveTo", "lineTo", "arc", "rect", "fill", "stroke", "clip",
    "fillText", "strokeText", "fillRect", "strokeRect", "clearRect", "setTransform", "translate", "scale", "rotate",
    "drawImage", "setLineDash", "roundRect", "bezierCurveTo", "quadraticCurveTo", "ellipse", "resetTransform"];
  methods.forEach(function (m) {
    c[m] = function () { LOG.push(m + "(" + Array.prototype.map.call(arguments, fmt).join(",") + ")"); };
  });
  c.measureText = function (s) {
    var px = parseFloat((/(\d+)px/.exec(c.state.font || "") || [0, 10])[1]);
    LOG.push("measureText(" + fmt(s) + ")");
    return { width: s.length * px * 0.55 };
  };
  ["fillStyle", "strokeStyle", "lineWidth", "globalAlpha", "font", "textAlign", "textBaseline", "shadowColor", "shadowBlur",
    "shadowOffsetX", "shadowOffsetY", "lineCap", "lineJoin", "imageSmoothingQuality", "imageSmoothingEnabled", "fontVariantNumeric",
    "globalCompositeOperation", "miterLimit", "lineDashOffset", "letterSpacing", "filter"].forEach(function (p) {
    Object.defineProperty(c, p, {
      get: function () { return c.state[p]; },
      set: function (v) { c.state[p] = v; LOG.push(p + "=" + fmt(v)); }
    });
  });
  return c;
}
function hash(list) {
  var h = 0x811c9dc5;
  for (var i = 0; i < list.length; i++) {
    var s = list[i];
    for (var j = 0; j < s.length; j++) { h ^= s.charCodeAt(j); h = Math.imul(h, 16777619); }
    h ^= 10; h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}
