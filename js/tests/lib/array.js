// Conformance script: array. Prints one line per check. Compare with node: node array.js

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

// Array behaviour.
p('literal holes', [1, , 3]);
p('length', [1, 2, 3].length);
p('new Array(3)', new Array(3));
p('new Array(3).length', new Array(3).length);
p('Array(1,2)', Array(1, 2));
p('Array.of', Array.of(7));
p('Array.from string', Array.from('héllo'));
p('Array.from map fn', Array.from({ length: 4 }, function (_, i) { return i * i; }));
p('Array.from Set', Array.from(new Set([3, 1, 3, 2])));
p('isArray', [Array.isArray([]), Array.isArray({ length: 0 }), Array.isArray('a')]);
var a = [1, 2, 3];
p('push returns', a.push(4, 5));
p('after push', a);
p('pop', a.pop());
p('shift', a.shift());
p('unshift', a.unshift(0, 0.5));
p('after unshift', a);
p('splice remove', [1, 2, 3, 4, 5].splice(1, 2));
p('splice insert', (function () { var x = [1, 2, 3]; x.splice(1, 0, 'a', 'b'); return x; })());
p('splice negative', (function () { var x = [1, 2, 3, 4]; var r = x.splice(-2); return [x, r]; })());
p('splice no count', (function () { var x = [1, 2, 3, 4]; var r = x.splice(1); return [x, r]; })());
p('slice', [1, 2, 3, 4, 5].slice(1, -1));
p('slice neg start', [1, 2, 3, 4, 5].slice(-2));
p('concat', [1, 2].concat([3, [4]], 5));
p('join default', [1, null, undefined, 'a', [2, 3]].join());
p('join sep', [1, 2, 3].join(' - '));
p('toString nested', String([1, [2, [3, 4]], 5]));
p('reverse', [1, 2, 3].reverse());
p('indexOf', [1, 2, NaN, 2].indexOf(2));
p('indexOf NaN', [NaN].indexOf(NaN));
p('includes NaN', [NaN].includes(NaN));
p('lastIndexOf', [1, 2, 3, 2, 1].lastIndexOf(2));
p('lastIndexOf from', [1, 2, 3, 2, 1].lastIndexOf(2, 2));
p('indexOf -0', [0].indexOf(-0));
p('find', [5, 12, 8, 130].find(function (x) { return x > 10; }));
p('findIndex', [5, 12, 8].findIndex(function (x) { return x > 100; }));
p('findLast', [5, 12, 8, 130].findLast(function (x) { return x < 100; }));
p('findLastIndex', [5, 12, 8, 130].findLastIndex(function (x) { return x < 10; }));
p('filter', [1, 2, 3, 4, 5, 6].filter(function (x) { return x % 2 === 0; }));
p('map', [1, 2, 3].map(function (x, i) { return x * 10 + i; }));
p('map holes', [1, , 3].map(function (x) { return x * 2; }));
p('forEach order', (function () { var o = []; [3, 1, 2].forEach(function (x, i) { o.push(i + ':' + x); }); return o; })());
p('reduce', [1, 2, 3, 4].reduce(function (s, x) { return s + x; }));
p('reduce init', [1, 2, 3].reduce(function (s, x) { return s + x; }, 10));
p('reduce empty throws', function () { return [].reduce(function (s, x) { return s + x; }); });
p('reduceRight', ['a', 'b', 'c'].reduceRight(function (s, x) { return s + x; }));
p('some', [1, 2, 3].some(function (x) { return x > 2; }));
p('every', [1, 2, 3].every(function (x) { return x > 0; }));
p('every empty', [].every(function () { return false; }));
p('sort default', [10, 9, 1, 100, 25].sort());
p('sort strings', ['b', 'a', 'C', 'B', 'é', 'e'].sort());
p('sort numeric', [10, 9, 1, 100, 25, -3].sort(function (x, y) { return x - y; }));
p('sort stable', [{ k: 1, v: 'a' }, { k: 0, v: 'b' }, { k: 1, v: 'c' }, { k: 0, v: 'd' }].sort(function (x, y) { return x.k - y.k; }).map(function (o) { return o.v; }).join(''));
p('sort undefined last', [3, undefined, 1, undefined, 2].sort());
p('sort holes', (function () { var x = [3, , 1]; x.sort(); return [x, x.length, 2 in x]; })());
p('toSorted', (function () { var x = [3, 1, 2]; var y = x.toSorted(); return [x, y]; })());
p('toReversed', [1, 2, 3].toReversed());
p('with', [1, 2, 3].with(1, 9));
p('at', [[1, 2, 3].at(-1), [1, 2, 3].at(5)]);
p('fill', new Array(4).fill(0, 1, 3));
p('copyWithin', [1, 2, 3, 4, 5].copyWithin(0, 3));
p('flat', [1, [2, [3, [4]]]].flat());
p('flat Infinity', [1, [2, [3, [4]]]].flat(Infinity));
p('flatMap', [1, 2, 3].flatMap(function (x) { return [x, x * 2]; }));
p('keys', Array.from(['a', 'b'].keys()));
p('values', Array.from(['a', 'b'].values()));
p('entries', Array.from(['a', 'b'].entries()));
p('for of', (function () { var o = []; for (var x of [1, 2, 3]) o.push(x); return o; })());
p('for in', (function () { var o = []; var arr = [1, 2]; arr.extra = 1; for (var k in arr) o.push(k); return o; })());
p('spread', [0].concat([...[1, 2], ...'ab']));
p('destructure', (function () { var [x, , y = 5, ...rest] = [1, 2, undefined, 4, 5]; return [x, y, rest]; })());
p('length set shrink', (function () { var x = [1, 2, 3, 4]; x.length = 2; return x; })());
p('length set grow', (function () { var x = [1]; x.length = 3; return [x, x.length]; })());
p('index beyond', (function () { var x = []; x[5] = 1; return [x.length, x]; })());
p('string index key', (function () { var x = []; x['2'] = 'z'; return x.length; })());
p('non index key', (function () { var x = []; x['-1'] = 'z'; x['1.5'] = 'y'; return [x.length, Object.keys(x)]; })());
p('array as object keys', Object.keys(['a', 'b']));
p('array equality', [[] == '', [1] == 1, [1, 2] == '1,2']);
p('array plus', [] + []);
p('array plus object', [1] + {});
p('Math.max spread', Math.max.apply(null, [1, 5, 3]));
p('apply args', (function () { return Array.prototype.slice.call(arguments, 1); })(1, 2, 3));
p('array-like', Array.prototype.map.call({ length: 2, 0: 'x', 1: 'y' }, function (c) { return c + c; }));
p('join holes null', [null, , undefined].join('-'));
p('sort comparator returns bool', [3, 1, 2].sort(function (x, y) { return x > y ? 1 : -1; }));
p('typed Float32Array', Array.from(new Float32Array([1.1, 2.5])));
p('typed Uint8Array clamp', Array.from(new Uint8ClampedArray([300, -5, 1.5, 2.5])));
p('typed Int16 wrap', Array.from(new Int16Array([40000, -40000])));
p('typed subarray', Array.from(new Uint8Array([1, 2, 3, 4]).subarray(1, 3)));
p('typed set', (function () { var t = new Float64Array(4); t.set([1, 2], 1); return Array.from(t); })());
p('Array.prototype.includes fromIndex', [1, 2, 3].includes(1, 1));
p('array toLocaleString', [1234.5, 'a'].toString());
