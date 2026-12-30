// Conformance script: date. Prints one line per check. Compare with node: node date.js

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

// Date behaviour. Only UTC methods and fixed time values, so the output does not depend on the time zone.
var d = new Date(Date.UTC(2024, 1, 29, 13, 45, 30, 123));
p('getTime', d.getTime());
p('UTC parts', [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCDay(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()]);
p('toISOString', d.toISOString());
p('toJSON', d.toJSON());
p('toUTCString', d.toUTCString());
p('valueOf', +d);
p('Date.UTC overflow', [Date.UTC(2024, 12, 1), Date.UTC(2024, 0, 32), Date.UTC(2024, 0, 0), Date.UTC(2024, -1, 1)]);
p('Date.UTC two digit year', [Date.UTC(99, 0, 1), Date.UTC(100, 0, 1), Date.UTC(0, 0, 1)]);
p('Date.UTC fractions', [Date.UTC(2024, 0, 1, 0, 0, 0, 1.9), Date.UTC(2024, 0, 1.5)]);
p('Date.UTC one arg', Date.UTC(2024));
p('epoch', new Date(0).toISOString());
p('negative', new Date(-1).toISOString());
p('far years', [new Date(Date.UTC(-1, 0, 1)).toISOString(), new Date(Date.UTC(10000, 0, 1)).toISOString(), new Date(8.64e15).toISOString()]);
p('invalid', [String(new Date(NaN)), new Date(8.64e15 + 1).getTime(), isNaN(new Date('nope'))]);
p('invalid toISOString throws', function () { return new Date(NaN).toISOString(); });
p('invalid toJSON', new Date(NaN).toJSON());
p('parse ISO', [Date.parse('2024-02-29T13:45:30.123Z'), Date.parse('2024-02-29T13:45:30Z'), Date.parse('2024-02-29T13:45Z'), Date.parse('2024-02-29T13:45:30+02:00')]);
p('parse ISO date only is UTC', [Date.parse('2024-02-29'), Date.parse('2024-02'), Date.parse('2024')]);
p('parse ISO extended year', [Date.parse('+010000-01-01T00:00:00Z'), Date.parse('-000001-01-01T00:00:00Z')]);
p('parse ISO bad', [Date.parse('2024-13-01'), Date.parse('2024-02-30T00:00:00Z'), Date.parse('2024-02-29T24:00:00Z'), Date.parse('2024-02-29T25:00:00Z')]);
p('parse UTC string', [Date.parse('Thu, 29 Feb 2024 13:45:30 GMT'), Date.parse(d.toUTCString())]);
p('parse with offset words', Date.parse('Feb 29 2024 13:45:30 GMT+0100'));
p('setUTC methods', (function () { var x = new Date(0); x.setUTCFullYear(2001, 5, 15); x.setUTCHours(25, 61, 61, 1001); return x.toISOString(); })());
p('setUTCMonth overflow', (function () { var x = new Date(Date.UTC(2024, 0, 31)); x.setUTCMonth(1); return x.toISOString(); })());
p('setTime', (function () { var x = new Date(0); var r = x.setTime(86400000); return [r, x.toISOString()]; })());
p('setTime NaN', (function () { var x = new Date(0); x.setTime(); return x.getTime(); })());
p('setUTCDate negative', (function () { var x = new Date(Date.UTC(2024, 2, 1)); x.setUTCDate(0); return x.toISOString(); })());
p('constructor from ms', new Date(1700000000000).toISOString());
p('constructor from Date', new Date(d).getTime());
p('constructor from ISO string', new Date('2020-05-06T07:08:09.010Z').getTime());
p('time clip fraction', new Date(1.7).getTime());
p('weekday 1970-01-01', new Date(0).getUTCDay());
p('leap years', [2000, 1900, 2024, 2023, 2100].map(function (y) { return new Date(Date.UTC(y, 1, 29)).getUTCMonth() === 1; }));
p('day count', (Date.UTC(2025, 0, 1) - Date.UTC(2024, 0, 1)) / 864e5);
p('date difference', new Date(Date.UTC(2024, 0, 2)) - new Date(Date.UTC(2024, 0, 1)));
p('date comparison', [new Date(1) < new Date(2), new Date(5) == new Date(5), +new Date(5) === +new Date(5)]);
p('Date.now type', typeof Date.now());
p('Date() is string', typeof Date());
p('date + number is string', typeof (new Date(0) + 1));
p('getTimezoneOffset type', typeof new Date(0).getTimezoneOffset());
p('local round trip', (function () { var x = new Date(2024, 1, 29, 13, 45, 30, 123); return [x.getFullYear(), x.getMonth(), x.getDate(), x.getHours(), x.getMinutes(), x.getSeconds(), x.getMilliseconds()]; })());
p('local overflow', (function () { var x = new Date(2024, 0, 31); x.setMonth(1); return [x.getMonth(), x.getDate()]; })());
