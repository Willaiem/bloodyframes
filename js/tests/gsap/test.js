// GSAP on plain objects: timelines, fromTo, eases, many seeks. Compare with node.
var gsap = window.gsap;
print(typeof gsap, gsap.version);
var o = { x: 0, y: 10, r: 0, s: "0px" };
var tl = gsap.timeline({ paused: true });
tl.fromTo(o, { x: 0 }, { x: 100, duration: 2, ease: "expo.out" })
  .to(o, { y: 50, duration: 1.5, ease: "power3.in" }, "-=0.5")
  .to(o, { x: 300, r: 45, duration: 1, ease: "elastic.out(1, 0.3)" })
  .to(o, { s: "120px", duration: 0.75, ease: "back.inOut(1.7)" }, "<0.2")
  .fromTo(o, { r: 10 }, { r: -20, duration: 0.6, ease: "sine.inOut", repeat: 2, yoyo: true });
print("duration", tl.duration());
for (var i = 0; i <= 240; i++) {
  tl.seek(i * 0.025);
  print(i, o.x, o.y, o.r, o.s);
}
var times = [3.3, 0.1, 5.9, 2.2, 2.2, 0, 4.75, 1.1111, 6, 0.5];
for (var j = 0; j < times.length; j++) {
  tl.seek(times[j]);
  print("seek", times[j], o.x, o.y, o.r, o.s, tl.progress());
}
var eases = ["none", "power1.out", "power2.inOut", "power3.in", "power4.out", "expo.out", "expo.in", "expo.inOut", "circ.inOut", "sine.in", "back.out(2)", "bounce.out", "elastic.inOut(1.2, 0.4)", "steps(5)"];
for (var k = 0; k < eases.length; k++) {
  var e = gsap.parseEase(eases[k]);
  var row = [];
  for (var t = 0; t <= 10; t++) row.push(e(t / 10));
  print(eases[k], row.join(" "));
}
var u = gsap.utils;
print(u.interpolate(0, 100, 0.25), u.mapRange(0, 10, 100, 200, 3), u.clamp(0, 5, 9), u.snap(5, 13), u.wrap(0, 10, 13), u.normalize(10, 20, 15));
print(u.interpolate("10px", "30px", 0.5), u.splitColor("rgb(10,20,30)"), u.splitColor("#ff8800"));
var o2 = { v: 0 };
var tw = gsap.to(o2, { v: 1, duration: 4, ease: "power2.out", paused: true, onUpdate: function () {} });
tw.progress(0.5); print("tween", o2.v, tw.time());
var stag = [{ a: 0 }, { a: 0 }, { a: 0 }, { a: 0 }];
var tl2 = gsap.timeline({ paused: true });
tl2.to(stag, { a: 10, duration: 1, stagger: 0.2, ease: "power1.inOut" });
tl2.seek(0.7); print(stag.map(function (q) { return q.a; }).join(","));
tl2.seek(1.4); print(stag.map(function (q) { return q.a; }).join(","));
