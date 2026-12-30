// map-engine.js camera(t) and draw(ctx, t) at many times, compared with node.
var M = window.HFMap;
var ctx = makeCtx();
var times = [];
for (var i = 0; i <= 40; i++) times.push(i * 2.5);
times.push(0.016, 33.3333, 99.999, 150, 222.2, 300, 412.5, 560, 700, 820, 943, 1000, 1100);
for (var k = 0; k < times.length; k++) {
  var t = times[k];
  print("camera", t, M.camera(t).join(" "));
  LOG = [];
  M.draw(ctx, t);
  print("draw", t, LOG.length, hash(LOG));
  if (k === 3 || k === 20 || k === 45) print(LOG.join("\n"));
}
print("tiles", M.tilesFor(M.camera(50)).length, M.S.length);
