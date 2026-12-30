// Conformance script: map_set. Prints one line per check. Compare with node: node map_set.js

function show(v, depth) {
  depth = depth || 0;
  if (v === null) return 'null';
  if (v === undefined) return 'undefined';
  var t = typeof v;
  if (t === 'number') return Object.is(v, -0) ? '-0' : String(v);
  if (t === 'string') return '"' + v + '"';
  if (t === 'boolean' || t === 'bigint' || t === 'symbol') return String(v);
  if (t === 'function') return 'function ' + (v.name || '');
  if (depth > 3) return '...';
  if (Array.isArray(v)) {
    var parts = [];
    for (var i = 0; i < v.length; i++) parts.push(i in v ? show(v[i], depth + 1) : '<hole>');
    return '[' + parts.join(', ') + ']';
  }
  if (v instanceof Map) { var m = []; v.forEach(function (val, key) { m.push(show(key, depth + 1) + ' => ' + show(val, depth + 1)); }); return 'Map{' + m.join(', ') + '}'; }
  if (v instanceof Set) { var s = []; v.forEach(function (val) { s.push(show(val, depth + 1)); }); return 'Set{' + s.join(', ') + '}'; }
  if (v instanceof Date) return 'Date(' + v.getTime() + ')';
  if (v instanceof Error) return v.name + ': ' + v.message;
  var keys = Object.keys(v), o = [];
  for (var k = 0; k < keys.length; k++) o.push(keys[k] + ': ' + show(v[keys[k]], depth + 1));
  return '{' + o.join(', ') + '}';
}
function p(label, f) {
  var r;
  try { r = show(typeof f === 'function' ? f() : f); } catch (e) { r = 'throws ' + (e && e.name); }
  console.log(label + ' -> ' + r);
}

// Map, Set, WeakMap and object key order.
var m = new Map();
m.set('a', 1).set(2, 'two').set(NaN, 'nan').set(-0, 'zero');
p('size', m.size);
p('get', [m.get('a'), m.get(2), m.get('2'), m.get(NaN), m.get(0), m.get(+0)]);
p('has', [m.has('a'), m.has('b'), m.has(NaN)]);
p('keys order', Array.from(m.keys()));
p('-0 key normalized', Object.is(Array.from(m.keys())[3], 0));
p('set existing keeps order', (function () { var x = new Map([['a', 1], ['b', 2]]); x.set('a', 3); return Array.from(x.entries()); })());
p('delete then re-add moves to end', (function () { var x = new Map([['a', 1], ['b', 2]]); x.delete('a'); x.set('a', 9); return Array.from(x.keys()); })());
p('delete return', [m.delete('a'), m.delete('a')]);
p('object keys identity', (function () { var k1 = {}, k2 = {}; var x = new Map([[k1, 1], [k2, 2]]); return [x.get(k1), x.get(k2), x.get({})]; })());
p('forEach args', (function () { var o = []; new Map([['x', 1]]).forEach(function (v, k, mm) { o.push(v, k, mm.size); }); return o; })());
p('iteration sees added', (function () { var x = new Map([[1, 1]]); var o = []; x.forEach(function (v, k) { o.push(k); if (k < 4) x.set(k + 1, 1); }); return o; })());
p('iteration skips deleted', (function () { var x = new Map([[1, 1], [2, 2], [3, 3]]); var o = []; for (var e of x) { o.push(e[0]); x.delete(2); } return o; })());
p('clear', (function () { var x = new Map([[1, 1]]); x.clear(); return x.size; })());
p('Map from entries', new Map(Object.entries({ b: 1, a: 2 })));
p('Object.fromEntries', Object.fromEntries(new Map([['x', 1], ['y', 2]])));
p('spread map', [...new Map([[1, 'a']])]);
p('Map.groupBy', typeof Map.groupBy === 'function' ? Array.from(Map.groupBy([1, 2, 3, 4], function (x) { return x % 2; })) : 'none');
var s = new Set([3, 1, 3, 2, 1]);
p('Set dedupe', s);
p('Set size', s.size);
p('Set add returns set', s.add(5) === s);
p('Set has', [s.has(3), s.has('3'), new Set([NaN]).has(NaN)]);
p('Set delete', [s.delete(3), s.delete(3), Array.from(s)]);
p('Set from string', new Set('hello'));
p('Set entries', Array.from(new Set(['a']).entries()));
p('Set keys = values', Array.from(new Set([1, 2]).keys()));
p('Set forEach', (function () { var o = []; new Set(['a', 'b']).forEach(function (v, k) { o.push(v + k); }); return o; })());
p('Set re-add keeps position', (function () { var x = new Set([1, 2, 3]); x.add(1); return Array.from(x); })());
p('Set union', typeof Set.prototype.union === 'function' ? new Set([1, 2]).union(new Set([2, 3])) : 'none');
p('Set intersection', typeof Set.prototype.intersection === 'function' ? new Set([1, 2, 3]).intersection(new Set([3, 2, 9])) : 'none');
var wm = new WeakMap(); var key = {};
wm.set(key, 'v');
p('WeakMap', [wm.get(key), wm.has({}), wm.has(key)]);
p('WeakMap primitive key throws', function () { return new WeakMap().set(1, 1); });
var ws = new WeakSet(); ws.add(key);
p('WeakSet', [ws.has(key), ws.has({})]);
p('object key order', Object.keys({ b: 1, 2: 1, a: 1, 1: 1, '-1': 1, '01': 1, 4294967295: 1, 4294967294: 1 }));
p('object key order after delete', (function () { var o = { a: 1, b: 2, c: 3 }; delete o.a; o.a = 4; return Object.keys(o); })());
p('Object.entries', Object.entries({ x: 1, y: [2] }));
p('Object.assign', Object.assign({ a: 1 }, { b: 2 }, null, { a: 3 }));
p('spread object', (function () { var a = { x: 1, y: 2 }; return { ...a, y: 3, z: 4 }; })());
p('in operator', ['a' in { a: undefined }, 'toString' in {}, 0 in [1]]);
p('hasOwnProperty', [{ a: 1 }.hasOwnProperty('a'), {}.hasOwnProperty('toString'), Object.hasOwn({ q: 1 }, 'q')]);
p('getter setter', (function () { var v = 0; var o = { get x() { return v + 1; }, set x(n) { v = n * 2; } }; o.x = 5; return [o.x, v]; })());
p('defineProperty', (function () { var o = {}; Object.defineProperty(o, 'h', { value: 1, enumerable: false }); o.h = 2; return [o.h, Object.keys(o)]; })());
p('freeze', (function () { var o = Object.freeze({ a: 1 }); o.a = 2; return [o.a, Object.isFrozen(o)]; })());
p('freeze strict throws', function () { 'use strict'; var o = Object.freeze({ a: 1 }); o.a = 2; return o; });
p('prototype chain', (function () { var base = { hi: function () { return 'hi ' + this.n; } }; var o = Object.create(base); o.n = 'x'; return [o.hi(), Object.getPrototypeOf(o) === base]; })());
p('class', (function () { class A { constructor(x) { this.x = x; } get d() { return this.x * 2; } static s() { return 's'; } m() { return 'A' + this.x; } } class B extends A { m() { return 'B' + super.m(); } } var b = new B(3); return [b.m(), b.d, B.s(), b instanceof A, Object.keys(b)]; })());
p('class fields', (function () { class C { a = 1; #p = 2; get p() { return this.#p; } static z = 9; } var c = new C(); return [c.a, c.p, C.z, Object.keys(c)]; })());
p('symbol keys hidden', (function () { var k = Symbol('k'); var o = { a: 1 }; o[k] = 2; return [Object.keys(o), o[k], JSON.stringify(o)]; })());
p('optional chaining', (function () { var o = { a: { b: null } }; return [o?.a?.b?.c, o.x?.y, o.a?.['b'], typeof o.f?.()]; })());
p('nullish', [null ?? 'd', 0 ?? 'd', '' || 'd', 0 || null]);
p('logical assignment', (function () { var a = null, b = 1, c = 0; a ??= 5; b &&= 7; c ||= 3; return [a, b, c]; })());
p('object toString', [String({}), Object.prototype.toString.call([]), Object.prototype.toString.call(null)]);
p('object valueOf in arith', (function () { var o = { valueOf: function () { return 4; }, toString: function () { return 'T'; } }; return [o + 1, `${o}`, o * 2, String(o)]; })());
