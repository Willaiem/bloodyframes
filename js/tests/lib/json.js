// Conformance script: json. Prints one line per check. Compare with node: node json.js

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

// JSON behaviour.
p('stringify primitives', [JSON.stringify(1), JSON.stringify('a"b\\c\n'), JSON.stringify(null), JSON.stringify(true), JSON.stringify(undefined)]);
p('stringify numbers', JSON.stringify([0.1, -0, 1e21, 1e-7, NaN, Infinity, -Infinity, 5e-324, 2 ** 53]));
p('stringify object', JSON.stringify({ b: 1, a: [1, 'x', null], c: { d: undefined, e: function () { } } }));
p('stringify array with undefined', JSON.stringify([undefined, function () { }, Symbol('s')]));
p('stringify indent number', JSON.stringify({ a: [1, { b: 2 }], c: [] , d: {} }, null, 2));
p('stringify indent string', JSON.stringify([1, [2]], null, '--'));
p('stringify indent clamp', JSON.stringify({ a: 1 }, null, 20));
p('stringify replacer array', JSON.stringify({ a: 1, b: 2, c: { a: 3, z: 4 } }, ['a', 'c']));
p('stringify replacer fn', JSON.stringify({ a: 1, b: 'x', c: [1, 2] }, function (k, v) { return typeof v === 'number' ? v * 10 : v; }));
p('stringify replacer this', JSON.stringify({ a: 1 }, function (k, v) { return k === '' ? v : typeof this; }));
p('stringify toJSON', JSON.stringify({ t: { toJSON: function (k) { return 'key:' + k; } } }));
p('stringify Date', JSON.stringify(new Date(Date.UTC(2020, 0, 2, 3, 4, 5, 6))));
p('stringify unicode', JSON.stringify('é😀\u2028\u0007\uD800'));
p('stringify control', JSON.stringify('\b\f\n\r\t\u0000\u001f'));
p('stringify key escapes', JSON.stringify({ 'a"b': 1, 'é': 2 }));
p('stringify Map Set', JSON.stringify([new Map([[1, 2]]), new Set([1])]));
p('stringify boxed', JSON.stringify([new Number(3), new String('s'), new Boolean(false)]));
p('stringify cycle throws', function () { var a = []; a.push(a); return JSON.stringify(a); });
p('stringify BigInt throws', function () { return JSON.stringify({ x: 1n }); });
p('stringify integer keys order', JSON.stringify({ b: 1, 1: 2, a: 3, 0: 4 }));
p('stringify nested empty', JSON.stringify({ a: [[], {}], b: [{}] }, null, 1));
p('stringify sparse', JSON.stringify([1, , 3]));
p('stringify getter', JSON.stringify({ get g() { return 7; } }));
p('stringify negative zero key', JSON.stringify({ [-0]: 1 }));
p('parse basic', JSON.parse('{"a":[1,2,{"b":null}],"c":"x\\u0041\\n","d":-1.5e3,"e":true}'));
p('parse whitespace', JSON.parse(' \t\n\r[ 1 , 2 ] '));
p('parse duplicate key last wins', JSON.parse('{"a":1,"a":2}'));
p('parse key order', Object.keys(JSON.parse('{"b":1,"2":1,"a":1,"1":1}')));
p('parse numbers', JSON.parse('[0, -0, 1e400, 123456789012345678901234567890, 0.1, 1E-2, 5e-324]'));
p('parse string escapes', JSON.parse('"\\"\\\\\\/\\b\\f\\n\\r\\t\\u00e9\\ud83d\\ude00"'));
p('parse reviver', JSON.parse('{"a":1,"b":{"c":2}}', function (k, v) { return typeof v === 'number' ? v + 100 : v; }));
p('parse reviver delete', JSON.parse('{"a":1,"b":2}', function (k, v) { return k === 'a' ? undefined : v; }));
p('parse reviver order', (function () { var o = []; JSON.parse('{"a":[1,{"b":2}],"c":3}', function (k, v) { o.push(k); return v; }); return o; })());
var bad = ['', '{', '[1,]', '{"a":1,}', "{'a':1}", '01', '1.', '.5', '+1', 'NaN', 'undefined', '"\t"', '"\\x41"', '[1 2]', '{"a" 1}', 'tru', 'nul', '"abc', '1 2', '\u00a01', '-', '1e', '"\\u12"'];
for (var i = 0; i < bad.length; i++) p('parse bad ' + JSON.stringify(bad[i]), (function (t) { return function () { return JSON.parse(t); }; })(bad[i]));
p('parse proto key', (function () { var o = JSON.parse('{"__proto__":{"x":1}}'); return [Object.keys(o), o.x]; })());
p('round trip float', (function () { var xs = [0.1, 1 / 3, 123.456, 1e-10, 9007199254740993]; return JSON.parse(JSON.stringify(xs)); })());
p('round trip deep', (function () { var o = { a: [{ b: [{ c: 'd' }] }] }; return JSON.stringify(JSON.parse(JSON.stringify(o))) === JSON.stringify(o); })());
p('stringify big array', JSON.stringify(Array.from({ length: 20 }, function (_, i) { return i * 0.5; })));
